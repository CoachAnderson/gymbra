// Utilitários compartilhados pelas funções do Gymbra (Supabase Edge Functions, Deno)
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class ErroHttp extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

export function json(dados: unknown, status = 200) {
  return new Response(JSON.stringify(dados), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

export function env(nome: string, obrigatoria = true): string {
  const v = Deno.env.get(nome) ?? '';
  if (!v && obrigatoria) throw new ErroHttp(500, `Configuração ausente no servidor: ${nome}.`);
  return v;
}

/** Envolve o handler: CORS, erros em português e JSON. */
export function servir(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof ErroHttp) return json({ erro: e.message }, e.status);
      console.error(e);
      return json({ erro: 'Erro inesperado no servidor. Tente de novo em instantes.' }, 500);
    }
  });
}

export function admin(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
}

/** Cliente com as permissões do usuário logado (as regras do banco valem). */
export async function usuarioDaRequisicao(req: Request): Promise<{ usuario: User; cliente: SupabaseClient }> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) throw new ErroHttp(401, 'Faça login novamente.');
  const cliente = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data, error } = await cliente.auth.getUser(auth.slice(7));
  if (error || !data.user) throw new ErroHttp(401, 'Faça login novamente.');
  return { usuario: data.user, cliente };
}

export async function papelNaAcademia(adm: SupabaseClient, academiaId: string, usuarioId: string) {
  const { data } = await adm
    .from('membros')
    .select('papel')
    .eq('academia_id', academiaId)
    .eq('usuario_id', usuarioId)
    .eq('ativo', true)
    .maybeSingle();
  return (data?.papel as string | undefined) ?? null;
}

export async function exigirAcademiaAtiva(adm: SupabaseClient, academiaId: string) {
  const { data } = await adm.rpc('academia_ativa', { p_academia: academiaId });
  if (!data) throw new ErroHttp(403, 'O período de teste terminou. A conta está em modo somente leitura.');
}

// ---------------------------------------------------------------------------
// Criptografia do token do Mercado Pago (AES-GCM, chave de 32 bytes em base64)
// ---------------------------------------------------------------------------
const b64 = {
  de: (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
  para: (b: Uint8Array) => btoa(String.fromCharCode(...b)),
};

async function chave() {
  const bruta = b64.de(env('GYMBRA_CHAVE_CRIPTO'));
  if (bruta.length !== 32) throw new ErroHttp(500, 'GYMBRA_CHAVE_CRIPTO deve ter 32 bytes em base64.');
  return crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function cifrar(texto: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cif = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(), new TextEncoder().encode(texto)));
  const tudo = new Uint8Array(iv.length + cif.length);
  tudo.set(iv);
  tudo.set(cif, iv.length);
  return b64.para(tudo);
}

export async function decifrar(base64: string) {
  const tudo = b64.de(base64);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: tudo.slice(0, 12) }, await chave(), tudo.slice(12));
  return new TextDecoder().decode(claro);
}

// ---------------------------------------------------------------------------
// Mercado Pago
// ---------------------------------------------------------------------------
export async function mp<T = Record<string, unknown>>(
  token: string,
  metodo: 'GET' | 'POST' | 'PUT',
  caminho: string,
  corpo?: unknown,
  idempotencia?: string,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (idempotencia) headers['X-Idempotency-Key'] = idempotencia;
  const r = await fetch(`https://api.mercadopago.com${caminho}`, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : {};
  if (!r.ok) {
    console.error('Mercado Pago', metodo, caminho, r.status, texto);
    if (r.status === 401) throw new ErroHttp(400, 'O Mercado Pago recusou o token de acesso. Reconecte a conta em Financeiro → Configurações.');
    throw new ErroHttp(502, `O Mercado Pago não aceitou o pedido: ${dados.message ?? r.status}.`);
  }
  return dados as T;
}

export async function tokenDaAcademia(adm: SupabaseClient, academiaId: string) {
  const { data } = await adm.from('integracoes_mp').select('token_cifrado').eq('academia_id', academiaId).maybeSingle();
  if (!data) throw new ErroHttp(400, 'Conecte a conta do Mercado Pago da academia em Financeiro → Configurações.');
  return decifrar(data.token_cifrado as string);
}

export function urlWebhookAcademia(academiaId: string) {
  return `${env('SUPABASE_URL')}/functions/v1/mp-webhook?academia=${academiaId}`;
}

/** Data (aaaa-mm-dd) no fuso de Brasília. */
export function dataBrasil(iso?: string | null) {
  return new Date(iso ?? Date.now()).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export function formaDoMercadoPago(tipo?: string, metodo?: string) {
  if (metodo === 'pix' || tipo === 'bank_transfer') return 'pix';
  if (tipo === 'credit_card') return 'cartao_credito';
  if (tipo === 'debit_card' || tipo === 'prepaid_card') return 'cartao_debito';
  if (tipo === 'ticket') return 'boleto';
  return 'mercado_pago';
}

export async function lerCorpo<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ErroHttp(400, 'Pedido inválido.');
  }
}

// ---------------------------------------------------------------------------
// Assinatura dos avisos (webhooks) do Mercado Pago
// ---------------------------------------------------------------------------
export async function hmacHex(segredo: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Assinatura x-signature do Mercado Pago: HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" */
export async function assinaturaValida(req: Request, url: URL, segredo: string) {
  const cabecalho = req.headers.get('x-signature') ?? '';
  const partes = Object.fromEntries(cabecalho.split(',').map((p) => p.trim().split('=') as [string, string]));
  if (!partes.ts || !partes.v1) return false;
  let dataId = url.searchParams.get('data.id') ?? '';
  if (/^[a-z0-9]+$/i.test(dataId)) dataId = dataId.toLowerCase();
  const requestId = req.headers.get('x-request-id');
  let manifesto = '';
  if (dataId) manifesto += `id:${dataId};`;
  if (requestId) manifesto += `request-id:${requestId};`;
  manifesto += `ts:${partes.ts};`;
  const esperado = await hmacHex(segredo, manifesto);
  if (esperado.length !== partes.v1.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i++) dif |= esperado.charCodeAt(i) ^ partes.v1.charCodeAt(i);
  return dif === 0;
}

