import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { horaCurta } from '../lib/util';

interface Suporte {
  academia_id: string;
  academia: string;
  motivo: string;
  somente_leitura: boolean;
  vale_ate: string;
}

/**
 * Enquanto a Medeiros Labs está dentro da conta de uma academia, esta barra
 * fica no alto da tela. Ninguém deve esquecer que está na conta de outra
 * pessoa, nem por um minuto.
 */
export function BarraSuporte() {
  const [s, setS] = useState<Suporte | null>(null);

  const conferir = useCallback(async () => {
    const { data } = await supabase.rpc('meu_suporte');
    setS((data as Suporte) ?? null);
  }, []);

  useEffect(() => {
    void conferir();
    const t = setInterval(() => void conferir(), 60000);
    return () => clearInterval(t);
  }, [conferir]);

  async function sair() {
    await supabase.rpc('sair_do_suporte');
    window.location.assign('/plataforma/academias');
  }

  if (!s) return null;

  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 bg-amber-900 px-4 py-2 text-sm text-white">
      <span className="flex items-center gap-2">
        <LifeBuoy className="h-4 w-4" aria-hidden="true" />
        <span>
          Você está dentro da <strong>{s.academia}</strong> como suporte
          {s.somente_leitura ? ', só para ver' : ', com permissão de alterar'} · {s.motivo} · até{' '}
          {horaCurta(s.vale_ate)}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void sair()}
        className="flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1 font-semibold hover:bg-white/25"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" /> Sair do suporte
      </button>
    </div>
  );
}
