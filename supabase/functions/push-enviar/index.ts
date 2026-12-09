// Envia os avisos que estão na fila para os celulares inscritos.
// Chame de tempos em tempos (a cada 5 ou 10 minutos) por um agendador:
//   curl -X POST "$URL/functions/v1/push-enviar" -H "Authorization: Bearer $CHAVE_ROTINA"
// Também aceita um aviso avulso no corpo: { usuario_id, titulo, texto, url }.
import webpush from 'npm:web-push@3.6.7';
import { admin, env, ErroHttp, json, lerCorpo, servir, usuarioDaRequisicao } from '../_shared/comum.ts';

interface Aparelho {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  falhas: number;
}

interface Aviso {
  id: string;
  usuario_id: string;
  titulo: string;
  texto: string;
  url: string | null;
  tipo: string;
}

const LOTE = 200;

servir(async (req) => {
  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');

  const publica = env('VAPID_PUBLICA', '');
  const privada = env('VAPID_PRIVADA', '');
  const contato = env('VAPID_CONTATO', 'mailto:contato@medeiroslabsdigital.com.br');
  if (!publica || !privada) {
    throw new ErroHttp(500, 'As chaves de aviso não foram configuradas. Rode scripts/gerar-chaves-push.js e salve VAPID_PUBLICA e VAPID_PRIVADA nos segredos.');
  }
  webpush.setVapidDetails(contato, publica, privada);

  const adm = admin();
  const corpo = await lerCorpo<{ usuario_id?: string; titulo?: string; texto?: string; url?: string; teste?: boolean }>(req);

  // Aviso avulso: só para o próprio usuário, para testar no celular dele
  if (corpo.teste) {
    const { usuario } = await usuarioDaRequisicao(req);
    await adm.from('fila_push').insert({
      usuario_id: usuario.id,
      tipo: 'livre',
      titulo: corpo.titulo ?? 'Tudo certo!',
      texto: corpo.texto ?? 'Os avisos do Gymbra estão funcionando neste celular.',
      url: corpo.url ?? '/meu',
      chave: `teste:${usuario.id}:${Date.now()}`,
    });
  } else {
    // a rotina só roda com a chave de serviço
    const chave = req.headers.get('x-chave-rotina') ?? '';
    const esperada = env('CHAVE_ROTINA', '');
    const autorizado = esperada && chave === esperada;
    if (!autorizado) {
      // deixa passar quem veio com o token de serviço do Supabase
      const bearer = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
      if (bearer !== env('SUPABASE_SERVICE_ROLE_KEY', '\u0000')) {
        throw new ErroHttp(401, 'Esta rotina precisa da chave de serviço.');
      }
    }
    await adm.rpc('montar_avisos_do_dia');
  }

  const { data: avisos } = await adm
    .from('fila_push')
    .select('id, usuario_id, titulo, texto, url, tipo')
    .is('enviado_em', null)
    .lte('enviar_apos', new Date().toISOString())
    .order('criado_em')
    .limit(LOTE)
    .returns<Aviso[]>();

  if (!avisos?.length) return json({ enviados: 0, aparelhos: 0 });

  const usuarios = [...new Set(avisos.map((a) => a.usuario_id))];
  const { data: aparelhos } = await adm
    .from('aparelhos_push')
    .select('id, usuario_id, endpoint, p256dh, auth, falhas')
    .in('usuario_id', usuarios)
    .eq('ativo', true)
    .returns<(Aparelho & { usuario_id: string })[]>();

  let enviados = 0;
  let entregas = 0;
  const desativar: string[] = [];

  for (const aviso of avisos) {
    const meus = (aparelhos ?? []).filter((a) => a.usuario_id === aviso.usuario_id);
    let algum = false;
    for (const ap of meus) {
      try {
        await webpush.sendNotification(
          { endpoint: ap.endpoint, keys: { p256dh: ap.p256dh, auth: ap.auth } },
          JSON.stringify({
            titulo: aviso.titulo,
            texto: aviso.texto,
            url: aviso.url ?? '/meu',
            tipo: aviso.tipo,
            marca: aviso.id,
          }),
          { TTL: 60 * 60 * 6, urgency: aviso.tipo === 'aula_chegando' ? 'high' : 'normal' },
        );
        algum = true;
        entregas++;
        await adm.from('aparelhos_push').update({ usado_em: new Date().toISOString(), falhas: 0 }).eq('id', ap.id);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode ?? 0;
        // 404 e 410: o aparelho desinstalou ou trocou de inscrição
        if (status === 404 || status === 410) desativar.push(ap.id);
        else await adm.from('aparelhos_push').update({ falhas: ap.falhas + 1 }).eq('id', ap.id);
      }
    }
    await adm
      .from('fila_push')
      .update({ enviado_em: new Date().toISOString(), erro: algum ? null : 'nenhum aparelho recebeu' })
      .eq('id', aviso.id);
    if (algum) enviados++;
  }

  if (desativar.length) {
    await adm.from('aparelhos_push').update({ ativo: false }).in('id', desativar);
  }

  // limpa o histórico velho para a fila não crescer sem fim
  await adm.from('fila_push').delete().lt('criado_em', new Date(Date.now() - 30 * 86400000).toISOString());

  return json({ avisos: avisos.length, enviados, entregas, aparelhos_desativados: desativar.length });
});
