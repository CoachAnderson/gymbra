// Sincronização da Ponte de Acesso (publicar com --no-verify-jwt).
// A ponte se identifica pelo token gerado no painel; o banco guarda só o resumo (SHA-256) dele.
// Em cada chamada a ponte manda as passagens que guardou e recebe a lista de quem pode entrar.
import { admin, json } from '../_shared/comum.ts';

interface Passagem {
  chave: string;                 // id da passagem na ponte, para não duplicar
  valor?: string;                // o que foi lido (QR, cartão)
  tipo?: 'qrcode' | 'cartao' | 'biometria' | 'facial' | 'pin';
  dispositivo?: string | null;
  sentido?: 'entrada' | 'saida';
  momento?: string;
  aluno?: string | null;         // quando a ponte já sabe de quem é
}

function resumo(texto: string) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)).then((b) =>
    [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''),
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const cabecalho = req.headers.get('authorization') ?? '';
  const token = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7).trim() : '';
  if (!token.startsWith('gpa_')) return json({ erro: 'Token da ponte ausente ou inválido.' }, 401);

  const adm = admin();
  const { data: ponte } = await adm
    .from('pontes')
    .select('id, academia_id, nome, unidade_id, ativa')
    .eq('token_hash', await resumo(token))
    .maybeSingle();
  if (!ponte || !ponte.ativa) return json({ erro: 'Ponte não encontrada ou desativada. Gere um novo token no painel.' }, 401);

  let corpo: { versao?: string; passagens?: Passagem[]; liberacoes_usadas?: string[] } = {};
  try {
    corpo = await req.json();
  } catch {
    // sincronização sem corpo é válida
  }

  // 1) guarda as passagens que a ponte acumulou (inclusive as de quando a internet caiu)
  const passagens = Array.isArray(corpo.passagens) ? corpo.passagens.slice(0, 500) : [];
  let gravadas = 0;
  const vistos = new Set<string>();
  for (const p of passagens) {
    if (!p?.chave) continue;
    try {
      if (p.aluno) {
        await adm.rpc('registrar_acesso', {
          p_aluno: p.aluno, p_dispositivo: p.dispositivo ?? null, p_sentido: p.sentido ?? 'entrada',
          p_origem: 'catraca', p_momento: p.momento ?? new Date().toISOString(),
          p_credencial: p.tipo ?? null, p_chave: p.chave, p_academia: ponte.academia_id,
        });
      } else {
        await adm.rpc('acesso_por_credencial', {
          p_academia: ponte.academia_id, p_valor: p.valor ?? '', p_tipo: p.tipo ?? 'cartao',
          p_dispositivo: p.dispositivo ?? null, p_sentido: p.sentido ?? 'entrada',
          p_origem: 'catraca', p_momento: p.momento ?? new Date().toISOString(), p_chave: p.chave,
        });
      }
      gravadas++;
      if (p.dispositivo) vistos.add(p.dispositivo);
    } catch (e) {
      console.error('passagem', p.chave, e);
    }
  }

  // 1b) marca como usadas as liberações de aplicativo que já giraram a catraca
  const usadas = Array.isArray(corpo.liberacoes_usadas) ? corpo.liberacoes_usadas.slice(0, 100) : [];
  if (usadas.length) {
    await adm.from('liberacoes_app').update({ usado_em: new Date().toISOString() })
      .in('id', usadas).is('usado_em', null);
  }

  // 2) devolve a lista de quem pode entrar, para a ponte funcionar sem internet
  const agora = new Date().toISOString();
  const [{ data: alunos }, { data: dispositivos }, { data: academia }, { data: liberacoes }] = await Promise.all([
    adm.rpc('lista_acesso', { p_ponte: ponte.id }),
    adm.from('dispositivos').select('id, nome, fabricante, modelo, endereco, sentido, ativo').eq('academia_id', ponte.academia_id).eq('ativo', true),
    adm.from('academias').select('nome').eq('id', ponte.academia_id).single(),
    adm.rpc('liberacoes_pendentes', { p_academia: ponte.academia_id }),
  ]);

  await adm.from('pontes').update({ ultimo_contato: agora, ultima_sincronizacao: agora, versao: corpo.versao ?? null }).eq('id', ponte.id);
  if (vistos.size) await adm.from('dispositivos').update({ ultimo_contato: agora }).in('id', [...vistos]);

  return json({
    agora,
    recebidas: gravadas,
    academia: { id: ponte.academia_id, nome: academia?.nome ?? '' },
    ponte: { id: ponte.id, nome: ponte.nome },
    dispositivos: dispositivos ?? [],
    alunos: alunos ?? [],
    // quem apertou "entrar" no aplicativo e está esperando a catraca girar
    liberacoes: liberacoes ?? [],
  });
});
