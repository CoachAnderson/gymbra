import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { useSessao } from './Sessao';

export interface MinhaMatricula {
  academia_id: string;
  academia: string;
  aluno_id: string;
  aluno: string;
  status: string;
}

interface AlunoValor {
  carregando: boolean;
  academias: MinhaMatricula[];
  atual: MinhaMatricula | null;
  escolher: (id: string) => void;
  recarregar: () => Promise<void>;
}

const Ctx = createContext<AlunoValor | null>(null);
const CHAVE = 'gymbra.aluno.academia';

export function AlunoProvider({ children }: { children: ReactNode }) {
  const { sessao } = useSessao();
  const [academias, setAcademias] = useState<MinhaMatricula[]>([]);
  const [atualId, setAtualId] = useState<string | null>(() => localStorage.getItem(CHAVE));
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    if (!sessao) {
      setAcademias([]);
      setCarregando(false);
      return;
    }
    const { data } = await supabase.rpc('minhas_academias');
    setAcademias((data as MinhaMatricula[]) ?? []);
    setCarregando(false);
  }, [sessao]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const atual = useMemo(() => {
    if (academias.length === 0) return null;
    return academias.find((a) => a.academia_id === atualId) ?? academias[0];
  }, [academias, atualId]);

  const valor: AlunoValor = {
    carregando,
    academias,
    atual,
    escolher: (id) => {
      localStorage.setItem(CHAVE, id);
      setAtualId(id);
    },
    recarregar: carregar,
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAluno() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAluno fora do AlunoProvider');
  return v;
}
