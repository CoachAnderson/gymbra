import { useCallback, useEffect, useState } from 'react';
import { Cake, CalendarClock, HeartHandshake, UserMinus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Aviso as LinhaAviso } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { ContatoAluno } from '../../components/ContatoAluno';
import { Aviso, Cartao } from '../../components/ui';

const GRUPOS: { tipo: LinhaAviso['tipo']; titulo: string; icone: typeof Cake; vazio: string }[] = [
  { tipo: 'aniversario', titulo: 'Aniversariantes de hoje', icone: Cake, vazio: 'Ninguém faz aniversário hoje.' },
  { tipo: 'ausencia', titulo: 'Sumiram', icone: UserMinus, vazio: 'Ninguém sumiu nos últimos dias.' },
  { tipo: 'vencimento', titulo: 'Vencem hoje ou amanhã', icone: CalendarClock, vazio: 'Nada vencendo agora.' },
  { tipo: 'renovacao', titulo: 'Planos terminando', icone: HeartHandshake, vazio: 'Nenhum plano terminando nos próximos 15 dias.' },
];

export function Avisos() {
  const { atual } = useSessao();
  const [linhas, setLinhas] = useState<LinhaAviso[] | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('avisos_de_hoje', { p_academia: atual!.academia.id });
    if (error) setErro(mensagemErro(error));
    setLinhas((data as LinhaAviso[]) ?? []);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (linhas === null) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <div className="flex flex-col gap-4">
      {GRUPOS.map((g) => {
        const lista = linhas.filter((l) => l.tipo === g.tipo);
        return (
          <Cartao
            key={g.tipo}
            titulo={
              <span className="flex items-center gap-2">
                <g.icone className="h-4 w-4" aria-hidden="true" /> {g.titulo} ({lista.length})
              </span>
            }
          >
            {lista.length === 0 ? (
              <p className="text-sm text-grafite-600">{g.vazio}</p>
            ) : (
              <ul className="divide-y divide-grafite-200">
                {lista.map((l) => (
                  <li key={`${l.tipo}-${l.aluno_id}`} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-semibold">{l.aluno}</p>
                      <p className="text-sm text-grafite-600">{l.detalhe}</p>
                    </div>
                    <ContatoAluno
                      alunoId={l.aluno_id}
                      nome={l.aluno}
                      telefone={l.telefone}
                      chave={l.chave}
                      motivo={l.detalhe}
                      aoRegistrar={() => void carregar()}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        );
      })}
    </div>
  );
}
