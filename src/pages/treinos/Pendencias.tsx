import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { PendenciaTecnica, ResumoTecnico } from '../../lib/tipos';
import { dataCurta, linkWhatsApp } from '../../lib/util';
import { Cartao } from '../../components/ui';

type Filtro = 'todos' | 'sem_ficha' | 'ficha_vencida' | 'sem_avaliacao' | 'avaliacao_vencida' | 'sem_anamnese' | 'liberacao_vencida';

const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos os ativos' },
  { id: 'sem_ficha', rotulo: 'Sem ficha' },
  { id: 'ficha_vencida', rotulo: 'Ficha vencida' },
  { id: 'sem_avaliacao', rotulo: 'Sem avaliação' },
  { id: 'avaliacao_vencida', rotulo: 'Reavaliação atrasada' },
  { id: 'sem_anamnese', rotulo: 'Sem anamnese' },
  { id: 'liberacao_vencida', rotulo: 'Liberação médica vencida' },
];

export function Pendencias() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [lista, setLista] = useState<PendenciaTecnica[] | null>(null);
  const [resumo, setResumo] = useState<ResumoTecnico | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');

  const carregar = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('v_pendencias_tecnicas').select('*').eq('academia_id', academiaId).order('nome'),
      supabase.rpc('resumo_tecnico', { p_academia: academiaId }),
    ]);
    setLista((p.data as PendenciaTecnica[]) ?? []);
    setResumo(r.data as ResumoTecnico);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(
    () => (lista ?? []).filter((p) => filtro === 'todos' || p[filtro]),
    [lista, filtro],
  );

  return (
    <div className="flex flex-col gap-4">
      {resumo && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Alunos ativos', resumo.alunos_ativos, 'text-grafite', 'todos'],
            ['Sem ficha', resumo.sem_ficha, resumo.sem_ficha ? 'text-red-700' : 'text-green-800', 'sem_ficha'],
            ['Ficha vencida', resumo.ficha_vencida, resumo.ficha_vencida ? 'text-amber-800' : 'text-green-800', 'ficha_vencida'],
            ['Reavaliação atrasada', resumo.avaliacao_vencida, resumo.avaliacao_vencida ? 'text-amber-800' : 'text-green-800', 'avaliacao_vencida'],
          ].map(([rot, v, cor, f]) => (
            <button
              key={rot as string}
              type="button"
              onClick={() => setFiltro(f as Filtro)}
              className={`rounded-2xl border bg-white p-4 text-left hover:border-brand ${filtro === f ? 'border-brand' : 'border-grafite-200'}`}
            >
              <p className={`text-2xl font-extrabold ${cor}`}>{v as number}</p>
              <p className="text-sm text-grafite-600">{rot as string}</p>
            </button>
          ))}
        </div>
      )}

      <Cartao>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar alunos">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={`min-h-9 rounded-full px-3 text-sm font-semibold ${filtro === f.id ? 'bg-grafite text-white' : 'bg-grafite-100 text-grafite-600 hover:bg-grafite-200'}`}
            >
              {f.rotulo}
            </button>
          ))}
        </div>

        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : visiveis.length === 0 ? (
          <p className="text-sm text-grafite-600">
            {filtro === 'todos' ? 'Nenhum aluno ativo no momento.' : 'Ninguém nesta situação. Equipe em dia.'}
          </p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {visiveis.map((p) => (
              <li key={p.aluno_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link to={`/app/alunos/${p.aluno_id}`} className="font-semibold hover:underline">
                    {p.nome}
                  </Link>
                  {p.objetivo && <p className="text-sm text-grafite-600">{p.objetivo}</p>}
                  <p className="text-sm text-grafite-600">
                    {p.sem_ficha ? 'Sem ficha' : `Ficha até ${dataCurta(p.ficha_ate)}`}
                    {' · '}
                    {p.sem_avaliacao ? 'Sem avaliação' : `Avaliado em ${dataCurta(p.ultima_avaliacao)}`}
                    {p.avaliacao_prevista && !p.sem_avaliacao && ` · reavaliar em ${dataCurta(p.avaliacao_prevista)}`}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {p.sem_ficha && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Sem ficha</span>}
                    {p.ficha_vencida && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Ficha vencida</span>}
                    {p.sem_avaliacao && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Sem avaliação</span>}
                    {p.avaliacao_vencida && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Reavaliação atrasada</span>}
                    {p.sem_anamnese && <span className="rounded-full bg-grafite-100 px-2 py-0.5 text-xs font-semibold text-grafite-600">Sem anamnese</span>}
                    {p.liberacao_vencida && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Liberação médica vencida</span>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/app/alunos/${p.aluno_id}/treino`} className="inline-flex min-h-10 items-center rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100">
                    Treino
                  </Link>
                  <Link to={`/app/alunos/${p.aluno_id}/avaliacao`} className="inline-flex min-h-10 items-center rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100">
                    Avaliação
                  </Link>
                  {p.telefone && (
                    <a
                      href={linkWhatsApp(p.telefone, `Oi, ${p.nome.split(' ')[0]}! Aqui é da ${atual!.academia.nome}. Vamos marcar sua reavaliação e atualizar seu treino?`)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100"
                    >
                      Chamar
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
