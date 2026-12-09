// Débito automático no cartão do aluno (assinatura do Mercado Pago na conta da academia).
import { admin, env, ErroHttp, exigirAcademiaAtiva, json, lerCorpo, mp, papelNaAcademia, servir, tokenDaAcademia, usuarioDaRequisicao } from '../_shared/comum.ts';

interface Preapproval {
  id: string;
  status: string;
  init_point?: string;
}

const STATUS: Record<string, string> = { pending: 'pendente', authorized: 'ativo', paused: 'pausado', cancelled: 'cancelado' };

servir(async (req) => {
  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');
  const { usuario } = await usuarioDaRequisicao(req);
  const { matricula_id, acao } = await lerCorpo<{ matricula_id?: string; acao?: 'ativar' | 'cancelar' | 'atualizar' }>(req);
  if (!matricula_id || !acao) throw new ErroHttp(400, 'Pedido inválido.');

  const adm = admin();
  const { data: m } = await adm
    .from('matriculas')
    .select('id, academia_id, aluno_id, plano_nome, status, data_fim, mp_preapproval_id, debito_automatico')
    .eq('id', matricula_id)
    .maybeSingle();
  if (!m) throw new ErroHttp(404, 'Matrícula não encontrada.');
  const papel = await papelNaAcademia(adm, m.academia_id, usuario.id);
  if (!papel || !['dono', 'coordenador', 'recepcao'].includes(papel)) throw new ErroHttp(403, 'Você não tem permissão para esta ação.');
  const token = await tokenDaAcademia(adm, m.academia_id);

  if (acao === 'atualizar' || acao === 'cancelar') {
    if (!m.mp_preapproval_id) throw new ErroHttp(400, 'Esta matrícula não tem débito automático.');
    const pre =
      acao === 'cancelar'
        ? await mp<Preapproval>(token, 'PUT', `/preapproval/${m.mp_preapproval_id}`, { status: 'cancelled' })
        : await mp<Preapproval>(token, 'GET', `/preapproval/${m.mp_preapproval_id}`);
    const situacao = STATUS[pre.status] ?? m.debito_automatico;
    await adm.from('matriculas').update({ debito_automatico: situacao }).eq('id', m.id);
    return json({ debito_automatico: situacao });
  }

  await exigirAcademiaAtiva(adm, m.academia_id);
  if (m.status === 'cancelada') throw new ErroHttp(400, 'A matrícula está cancelada.');
  if (m.debito_automatico === 'ativo') throw new ErroHttp(400, 'O débito automático já está ativo.');

  const [{ data: aluno }, { data: parcelas }, { data: acad }] = await Promise.all([
    adm.from('alunos').select('nome, email').eq('id', m.aluno_id).single(),
    adm.from('cobrancas').select('valor').eq('matricula_id', m.id).eq('tipo', 'mensalidade').eq('status', 'aberta').order('vencimento'),
    adm.from('academias').select('nome').eq('id', m.academia_id).single(),
  ]);
  if (!aluno?.email) throw new ErroHttp(400, 'Cadastre o e-mail do aluno: é com ele que o aluno entra no Mercado Pago para cadastrar o cartão.');
  if (!parcelas?.length) throw new ErroHttp(400, 'Não há mensalidades em aberto nesta matrícula.');

  const valor = Number(parcelas[0].valor);
  // Uma cobrança por mensalidade em aberto: a primeira na autorização, as demais mês a mês
  const fim = new Date();
  fim.setMonth(fim.getMonth() + parcelas.length - 1);
  fim.setDate(fim.getDate() + 15);
  const pre = await mp<Preapproval>(token, 'POST', '/preapproval', {
    reason: `${m.plano_nome} — ${acad?.nome ?? 'Academia'}`.slice(0, 250),
    external_reference: m.id,
    payer_email: aluno.email,
    back_url: `${env('APP_URL')}/pagamento-concluido`,
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      transaction_amount: valor,
      currency_id: 'BRL',
      end_date: fim.toISOString(),
    },
    status: 'pending',
  });
  await adm
    .from('matriculas')
    .update({ mp_preapproval_id: pre.id, debito_automatico: STATUS[pre.status] ?? 'pendente', debito_link: pre.init_point ?? null })
    .eq('id', m.id);
  return json({ link: pre.init_point, debito_automatico: STATUS[pre.status] ?? 'pendente', valor, parcelas: parcelas.length });
});
