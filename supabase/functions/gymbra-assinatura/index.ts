// Assinatura mensal do Gymbra (cobrada na conta Mercado Pago da Medeiros Labs).
import { admin, env, ErroHttp, json, lerCorpo, mp, papelNaAcademia, servir, usuarioDaRequisicao } from '../_shared/comum.ts';

interface Preapproval {
  id: string;
  status: string;
  init_point?: string;
}

servir(async (req) => {
  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');
  const { usuario } = await usuarioDaRequisicao(req);
  const { academia_id, acao = 'assinar' } = await lerCorpo<{ academia_id?: string; acao?: 'assinar' | 'atualizar' | 'cancelar' }>(req);
  if (!academia_id) throw new ErroHttp(400, 'Academia não informada.');

  const adm = admin();
  if ((await papelNaAcademia(adm, academia_id, usuario.id)) !== 'dono') throw new ErroHttp(403, 'Só o dono cuida da assinatura.');
  const token = env('MP_ACCESS_TOKEN_GYMBRA');
  const { data: acad } = await adm.from('academias').select('nome, mp_assinatura_id, mp_assinatura_status').eq('id', academia_id).single();
  if (!acad) throw new ErroHttp(404, 'Academia não encontrada.');

  if (acao === 'atualizar' || acao === 'cancelar') {
    if (!acad.mp_assinatura_id) throw new ErroHttp(400, 'Esta academia ainda não tem assinatura.');
    const pre =
      acao === 'cancelar'
        ? await mp<Preapproval>(token, 'PUT', `/preapproval/${acad.mp_assinatura_id}`, { status: 'cancelled' })
        : await mp<Preapproval>(token, 'GET', `/preapproval/${acad.mp_assinatura_id}`);
    await adm.rpc('aplicar_assinatura_gymbra', { p_academia: academia_id, p_preapproval: pre.id, p_status: pre.status, p_pago_ate: null });
    return json({ status: pre.status });
  }

  if (acad.mp_assinatura_status === 'authorized') throw new ErroHttp(400, 'A assinatura já está ativa.');
  const { data: preco } = await adm.rpc('preco_assinatura');
  if (!preco) throw new ErroHttp(400, 'O preço da assinatura ainda não foi definido. Fale com a Medeiros Labs.');

  const pre = await mp<Preapproval>(token, 'POST', '/preapproval', {
    reason: `Gymbra — assinatura mensal — ${acad.nome}`.slice(0, 250),
    external_reference: academia_id,
    payer_email: usuario.email,
    back_url: `${env('APP_URL')}/app/assinatura`,
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: Number(preco), currency_id: 'BRL' },
    status: 'pending',
  });
  await adm.rpc('aplicar_assinatura_gymbra', { p_academia: academia_id, p_preapproval: pre.id, p_status: pre.status, p_pago_ate: null });
  return json({ link: pre.init_point });
});
