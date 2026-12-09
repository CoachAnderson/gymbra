import { supabase } from './supabase';

const CHAVE_PUBLICA = (import.meta.env.VITE_VAPID_PUBLICA as string | undefined) ?? '';

export function avisosDisponiveis() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    Boolean(CHAVE_PUBLICA)
  );
}

export function situacaoDosAvisos(): NotificationPermission | 'indisponivel' {
  if (!avisosDisponiveis()) return 'indisponivel';
  return Notification.permission;
}

function paraBytes(base64url: string) {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(base64);
  return Uint8Array.from([...bruto].map((c) => c.charCodeAt(0)));
}

function paraTexto(buffer: ArrayBuffer | null) {
  if (!buffer) return '';
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function nomeDoAparelho() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Navegador';
}

/** Pede a permissão e inscreve este celular para receber avisos. */
export async function ligarAvisos(academiaId?: string) {
  if (!avisosDisponiveis()) return { ok: false, erro: 'Este aparelho não aceita avisos.' };
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') {
    return {
      ok: false,
      erro:
        permissao === 'denied'
          ? 'Os avisos estão bloqueados para este site. Libere nas configurações do navegador e tente de novo.'
          : 'Você não permitiu os avisos.',
    };
  }
  const registro = await navigator.serviceWorker.ready;
  const inscricao =
    (await registro.pushManager.getSubscription()) ??
    (await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: paraBytes(CHAVE_PUBLICA),
    }));
  const { error } = await supabase.rpc('inscrever_aparelho', {
    p_endpoint: inscricao.endpoint,
    p_p256dh: paraTexto(inscricao.getKey('p256dh')),
    p_auth: paraTexto(inscricao.getKey('auth')),
    p_academia: academiaId ?? null,
    p_aparelho: nomeDoAparelho(),
  });
  if (error) return { ok: false, erro: error.message };
  return { ok: true };
}

export async function desligarAvisos() {
  if (!avisosDisponiveis()) return;
  const registro = await navigator.serviceWorker.ready;
  const inscricao = await registro.pushManager.getSubscription();
  if (!inscricao) return;
  await supabase.rpc('desinscrever_aparelho', { p_endpoint: inscricao.endpoint });
  await inscricao.unsubscribe();
}

export async function esteAparelhoRecebe() {
  if (!avisosDisponiveis() || Notification.permission !== 'granted') return false;
  const registro = await navigator.serviceWorker.ready;
  return Boolean(await registro.pushManager.getSubscription());
}

/** Manda um aviso de teste para o próprio celular. */
export async function avisoDeTeste() {
  const { data, error } = await supabase.functions.invoke('push-enviar', {
    body: { teste: true },
  });
  if (error) return { ok: false, erro: error.message };
  return { ok: true, dados: data };
}
