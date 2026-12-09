/** Registra o service worker e guarda o convite do navegador para instalar o aplicativo. */
let pedido: BeforeInstallPromptEvent | null = null;
const ouvintes = new Set<(pode: boolean) => void>();

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function prepararInstalacao() {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register('/sw.js').catch(() => {
        /* sem service worker o aplicativo continua funcionando normalmente */
      });
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e as BeforeInstallPromptEvent;
    ouvintes.forEach((f) => f(true));
  });
  window.addEventListener('appinstalled', () => {
    pedido = null;
    ouvintes.forEach((f) => f(false));
  });
}

export function podeInstalar() {
  return pedido !== null;
}

export function aoMudarInstalacao(f: (pode: boolean) => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

export async function instalar() {
  if (!pedido) return false;
  await pedido.prompt();
  const { outcome } = await pedido.userChoice;
  pedido = null;
  ouvintes.forEach((f) => f(false));
  return outcome === 'accepted';
}

/** Já está rodando como aplicativo instalado? */
export function rodandoInstalado() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
