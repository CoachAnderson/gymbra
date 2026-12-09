import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { MinhaAcademia, Perfil } from '../lib/tipos';
import { academiaAtiva } from '../lib/util';

interface SessaoValor {
  carregando: boolean;
  dadosProntos: boolean;
  sessao: Session | null;
  perfil: Perfil | null;
  academias: MinhaAcademia[];
  atual: MinhaAcademia | null;
  podeGravar: boolean;
  escolherAcademia: (id: string) => void;
  recarregar: () => Promise<void>;
  sair: () => Promise<void>;
}

const Ctx = createContext<SessaoValor | null>(null);
const CHAVE_ACADEMIA = 'gymbra.academia';

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [academias, setAcademias] = useState<MinhaAcademia[]>([]);
  const [atualId, setAtualId] = useState<string | null>(() => localStorage.getItem(CHAVE_ACADEMIA));
  const [carregando, setCarregando] = useState(true);
  const [carregadoPara, setCarregadoPara] = useState<string | null>(null);

  const carregarDados = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null);
      setAcademias([]);
      setCarregadoPara(null);
      return;
    }
    const [{ data: p }, { data: m }] = await Promise.all([
      supabase.from('perfis').select('id, nome, email, telefone').eq('id', s.user.id).maybeSingle(),
      supabase
        .from('membros')
        .select('papel, academia:academias(*)')
        .eq('usuario_id', s.user.id)
        .eq('ativo', true)
        .order('criado_em'),
    ]);
    setPerfil(p ?? null);
    const lista = ((m ?? []) as unknown as MinhaAcademia[]).filter((x) => x.academia);
    setAcademias(lista);
    setCarregadoPara(s.user.id);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSessao(data.session);
      await carregarDados(data.session);
      setCarregando(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSessao(s);
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED') {
        void carregarDados(s);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [carregarDados]);

  const atual = useMemo(() => {
    if (academias.length === 0) return null;
    return academias.find((a) => a.academia.id === atualId) ?? academias[0];
  }, [academias, atualId]);

  const escolherAcademia = useCallback((id: string) => {
    localStorage.setItem(CHAVE_ACADEMIA, id);
    setAtualId(id);
  }, []);

  const valor: SessaoValor = {
    carregando,
    dadosProntos: Boolean(sessao && carregadoPara === sessao.user.id),
    sessao,
    perfil,
    academias,
    atual,
    podeGravar: atual ? academiaAtiva(atual.academia) : false,
    escolherAcademia,
    recarregar: () => carregarDados(sessao),
    sair: async () => {
      await supabase.auth.signOut();
      localStorage.removeItem(CHAVE_ACADEMIA);
    },
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSessao() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSessao fora do SessaoProvider');
  return v;
}
