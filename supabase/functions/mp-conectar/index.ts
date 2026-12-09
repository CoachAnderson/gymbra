// Conecta a conta Mercado Pago da academia (só o dono). O token é guardado cifrado e nunca volta ao navegador.
import { admin, cifrar, ErroHttp, exigirAcademiaAtiva, json, lerCorpo, mp, papelNaAcademia, servir, urlWebhookAcademia, usuarioDaRequisicao } from '../_shared/comum.ts';

servir(async (req) => {
  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');
  const { usuario } = await usuarioDaRequisicao(req);
  const { academia_id, access_token } = await lerCorpo<{ academia_id?: string; access_token?: string }>(req);
  if (!academia_id) throw new ErroHttp(400, 'Academia não informada.');

  const adm = admin();
  if ((await papelNaAcademia(adm, academia_id, usuario.id)) !== 'dono') {
    throw new ErroHttp(403, 'Só o dono pode conectar a conta do Mercado Pago.');
  }
  await exigirAcademiaAtiva(adm, academia_id);

  const token = (access_token ?? '').trim();
  if (!/^(APP_USR|TEST)-[\w-]{20,}$/.test(token)) {
    throw new ErroHttp(400, 'Token inválido. Copie o "Access Token" de produção (começa com APP_USR-) no painel do Mercado Pago.');
  }

  const eu = await mp<{ id: number; nickname?: string; email?: string }>(token, 'GET', '/users/me');
  const { error } = await adm.from('integracoes_mp').upsert({
    academia_id,
    token_cifrado: await cifrar(token),
    mp_user_id: String(eu.id),
    mp_apelido: eu.nickname ?? eu.email ?? String(eu.id),
    conectado_em: new Date().toISOString(),
    conectado_por: usuario.id,
  });
  if (error) throw error;

  return json({ apelido: eu.nickname ?? eu.email ?? String(eu.id), teste: token.startsWith('TEST-'), webhook: urlWebhookAcademia(academia_id) });
});
