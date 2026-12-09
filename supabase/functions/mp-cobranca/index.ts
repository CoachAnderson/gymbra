// Gera o link de pagamento (Pix, cartão ou boleto, à escolha do aluno) ou o Pix copia e cola de uma cobrança.
import { admin, dataBrasil, env, ErroHttp, exigirAcademiaAtiva, json, lerCorpo, mp, servir, tokenDaAcademia, urlWebhookAcademia, usuarioDaRequisicao } from '../_shared/comum.ts';

interface Cobranca {
  id: string;
  academia_id: string;
  descricao: string;
  status: string;
  valor_atualizado: number;
  aluno_nome: string;
  aluno_email: string | null;
}

interface PagamentoPix {
  id: number;
  point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string } };
}

servir(async (req) => {
  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');
  const { cliente } = await usuarioDaRequisicao(req);
  const { cobranca_id, modo } = await lerCorpo<{ cobranca_id?: string; modo?: 'link' | 'pix' }>(req);
  if (!cobranca_id || (modo !== 'link' && modo !== 'pix')) throw new ErroHttp(400, 'Pedido inválido.');

  // Lida com as permissões do próprio usuário: só quem atende enxerga a cobrança
  const { data: c } = await cliente
    .from('v_cobrancas')
    .select('id, academia_id, descricao, status, valor_atualizado, aluno_nome, aluno_email')
    .eq('id', cobranca_id)
    .maybeSingle<Cobranca>();
  if (!c) throw new ErroHttp(404, 'Cobrança não encontrada.');
  if (c.status !== 'aberta') throw new ErroHttp(400, 'Esta cobrança não está em aberto.');

  const adm = admin();
  await exigirAcademiaAtiva(adm, c.academia_id);
  const token = await tokenDaAcademia(adm, c.academia_id);
  const valor = Number(c.valor_atualizado);
  const { data: acad } = await adm.from('academias').select('nome').eq('id', c.academia_id).single();
  const titulo = `${c.descricao} — ${acad?.nome ?? 'Academia'}`.slice(0, 250);
  const [primeiroNome, ...resto] = c.aluno_nome.trim().split(/\s+/);

  if (modo === 'link') {
    const pref = await mp<{ id: string; init_point: string }>(token, 'POST', '/checkout/preferences', {
      items: [{ id: c.id, title: titulo, quantity: 1, unit_price: valor, currency_id: 'BRL' }],
      payer: { name: primeiroNome, surname: resto.join(' ') || undefined, email: c.aluno_email ?? undefined },
      external_reference: c.id,
      notification_url: urlWebhookAcademia(c.academia_id),
      back_urls: { success: `${env('APP_URL')}/pagamento-concluido` },
      statement_descriptor: (acad?.nome ?? 'ACADEMIA').normalize('NFD').replace(/[^\w ]/g, '').slice(0, 13).toUpperCase(),
    });
    const { error } = await adm
      .from('cobrancas')
      .update({ mp_preference_id: pref.id, link_pagamento: pref.init_point })
      .eq('id', c.id);
    if (error) throw error;
    return json({ link: pref.init_point, valor });
  }

  if (!c.aluno_email) throw new ErroHttp(400, 'Para gerar Pix pelo Mercado Pago, cadastre o e-mail do aluno. Ou use o link de pagamento.');
  const expira = new Date(Date.now() + 24 * 3600 * 1000);
  const pg = await mp<PagamentoPix>(
    token,
    'POST',
    '/v1/payments',
    {
      transaction_amount: valor,
      description: titulo,
      payment_method_id: 'pix',
      payer: { email: c.aluno_email, first_name: primeiroNome, last_name: resto.join(' ') || undefined },
      external_reference: c.id,
      notification_url: urlWebhookAcademia(c.academia_id),
      date_of_expiration: expira.toISOString().replace('Z', '+00:00'),
    },
    `pix-${c.id}-${valor.toFixed(2)}-${dataBrasil()}`,
  );
  const dados = pg.point_of_interaction?.transaction_data;
  if (!dados?.qr_code) throw new ErroHttp(502, 'O Mercado Pago não devolveu o Pix. Confira se a conta tem uma chave Pix cadastrada.');
  const { error } = await adm
    .from('cobrancas')
    .update({ pix_copia_cola: dados.qr_code, pix_qr_base64: dados.qr_code_base64 ?? null, pix_expira_em: expira.toISOString() })
    .eq('id', c.id);
  if (error) throw error;
  return json({ pix_copia_cola: dados.qr_code, pix_qr_base64: dados.qr_code_base64, expira_em: expira.toISOString(), valor });
});
