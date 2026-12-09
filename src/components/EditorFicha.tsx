import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { NOMES_GRUPO, type Exercicio, type GrupoMuscular, type ItemFicha } from '../lib/tipos';
import { Botao, Campo } from './ui';
import { Ilustracao } from './ilustracoes';

export interface LinhaTreino {
  dia: string;
  ordem: number;
  exercicio: string | null;
  nome: string;
  series: number;
  repeticoes: string;
  carga: string;
  descanso: string;
  observacao: string;
}

export function itensParaLinhas(itens: ItemFicha[]): LinhaTreino[] {
  return itens.map((i) => ({
    dia: i.dia,
    ordem: i.ordem,
    exercicio: i.exercicio_id,
    nome: i.nome,
    series: i.series,
    repeticoes: i.repeticoes,
    carga: i.carga ?? '',
    descanso: i.descanso_seg ? String(i.descanso_seg) : '',
    observacao: i.observacao ?? '',
  }));
}

/** Montagem dos exercícios de uma ficha ou de um modelo, dia a dia. */
export function EditorFicha({ linhas, setLinhas, dias, setDias }: {
  linhas: LinhaTreino[];
  setLinhas: (l: LinhaTreino[]) => void;
  dias: string[];
  setDias: (d: string[]) => void;
}) {
  const { atual } = useSessao();
  const [exercicios, setExercicios] = useState<Exercicio[]>([]);
  const [dia, setDia] = useState(dias[0] ?? 'A');
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<GrupoMuscular | ''>('');

  useEffect(() => {
    supabase
      .from('exercicios')
      .select('*')
      .eq('academia_id', atual!.academia.id)
      .eq('ativo', true)
      .order('nome')
      .then(({ data }) => setExercicios((data as Exercicio[]) ?? []));
  }, [atual]);

  useEffect(() => {
    if (!dias.includes(dia)) setDia(dias[0] ?? 'A');
  }, [dias, dia]);

  const doDia = useMemo(() => linhas.filter((l) => l.dia === dia).sort((a, b) => a.ordem - b.ordem), [linhas, dia]);
  const encontrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return exercicios.filter((e) => (!grupo || e.grupo === grupo) && (!t || e.nome.toLowerCase().includes(t))).slice(0, 24);
  }, [exercicios, busca, grupo]);

  function adicionar(e: Exercicio) {
    setLinhas([
      ...linhas,
      { dia, ordem: doDia.length + 1, exercicio: e.id, nome: e.nome, series: 3, repeticoes: '12', carga: '', descanso: '60', observacao: '' },
    ]);
  }

  function mudar(l: LinhaTreino, campo: keyof LinhaTreino, valor: string | number) {
    setLinhas(linhas.map((x) => (x === l ? { ...x, [campo]: valor } : x)));
  }

  function mover(l: LinhaTreino, delta: number) {
    const lista = [...doDia];
    const i = lista.indexOf(l);
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    const renumerado = lista.map((x, k) => ({ ...x, ordem: k + 1 }));
    setLinhas([...linhas.filter((x) => x.dia !== dia), ...renumerado]);
  }

  const proximoDia = String.fromCharCode(65 + dias.length);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {dias.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={dia === d}
              onClick={() => setDia(d)}
              className={`h-10 min-w-10 rounded-xl px-3 text-sm font-bold ${dia === d ? 'bg-grafite text-white' : 'bg-grafite-100 text-grafite-600 hover:bg-grafite-200'}`}
            >
              {d}
            </button>
          ))}
          {dias.length < 7 && (
            <Botao variante="fantasma" onClick={() => setDias([...dias, proximoDia])}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Dia {proximoDia}
            </Botao>
          )}
          {dias.length > 1 && doDia.length === 0 && (
            <Botao variante="fantasma" onClick={() => setDias(dias.filter((d) => d !== dia))}>
              Remover dia {dia}
            </Botao>
          )}
        </div>

        {doDia.length === 0 ? (
          <p className="rounded-xl border border-dashed border-grafite-200 p-4 text-sm text-grafite-600">
            Treino {dia} vazio. Escolha os exercícios na lista ao lado.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {doDia.map((l) => (
              <li key={`${l.dia}-${l.ordem}-${l.nome}`} className="rounded-xl border border-grafite-200 bg-white p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-2 font-semibold">
                    <Ilustracao nome={exercicios.find((e) => e.id === l.exercicio)?.ilustracao} tamanho={40} titulo="" />
                    {l.ordem}. {l.nome}
                  </p>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label="Subir" onClick={() => mover(l, -1)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-grafite-100">
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" aria-label="Descer" onClick={() => mover(l, 1)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-grafite-100">
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Tirar ${l.nome}`}
                      onClick={() => setLinhas(linhas.filter((x) => x !== l).map((x) => (x.dia === l.dia && x.ordem > l.ordem ? { ...x, ordem: x.ordem - 1 } : x)))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="text-xs font-semibold text-grafite-600">
                    Séries
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={l.series}
                      onChange={(e) => mudar(l, 'series', Number(e.target.value))}
                      className="mt-1 min-h-10 w-full rounded-lg border border-grafite-200 px-2 text-sm text-grafite outline-none focus:border-brand"
                    />
                  </label>
                  <label className="text-xs font-semibold text-grafite-600">
                    Repetições
                    <input
                      value={l.repeticoes}
                      onChange={(e) => mudar(l, 'repeticoes', e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-grafite-200 px-2 text-sm text-grafite outline-none focus:border-brand"
                    />
                  </label>
                  <label className="text-xs font-semibold text-grafite-600">
                    Carga
                    <input
                      value={l.carga}
                      onChange={(e) => mudar(l, 'carga', e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-grafite-200 px-2 text-sm text-grafite outline-none focus:border-brand"
                    />
                  </label>
                  <label className="text-xs font-semibold text-grafite-600">
                    Descanso (s)
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={l.descanso}
                      onChange={(e) => mudar(l, 'descanso', e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-grafite-200 px-2 text-sm text-grafite outline-none focus:border-brand"
                    />
                  </label>
                  <div className="col-span-2 sm:col-span-4">
                    <input
                      value={l.observacao}
                      onChange={(e) => mudar(l, 'observacao', e.target.value)}
                      placeholder="Observação para o aluno (técnica, cuidado, método)"
                      className="min-h-10 w-full rounded-lg border border-grafite-200 px-2 text-sm outline-none focus:border-brand"
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl bg-grafite-100 p-3">
        <p className="mb-2 text-sm font-bold">Exercícios</p>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grafite-400" aria-hidden="true" />
          <label htmlFor="ex-busca" className="sr-only">
            Buscar exercício
          </label>
          <input
            id="ex-busca"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar"
            className="min-h-10 w-full rounded-xl border border-grafite-200 bg-white pl-9 pr-2 text-sm outline-none focus:border-brand"
          />
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          <button type="button" onClick={() => setGrupo('')} className={`rounded-full px-2 py-1 text-xs font-semibold ${!grupo ? 'bg-grafite text-white' : 'bg-white'}`}>
            Todos
          </button>
          {(Object.keys(NOMES_GRUPO) as GrupoMuscular[]).map((g) => (
            <button key={g} type="button" onClick={() => setGrupo(g)} className={`rounded-full px-2 py-1 text-xs font-semibold ${grupo === g ? 'bg-grafite text-white' : 'bg-white'}`}>
              {NOMES_GRUPO[g]}
            </button>
          ))}
        </div>
        {exercicios.length === 0 ? (
          <p className="text-sm text-grafite-600">A biblioteca está vazia. Crie os exercícios em Treinos → Exercícios.</p>
        ) : (
          <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {encontrados.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => adicionar(e)} className="flex w-full items-center gap-2 rounded-lg bg-white px-2 py-2 text-left text-sm hover:bg-brand-soft">
                  <Ilustracao nome={e.ilustracao} tamanho={36} titulo="" />
                  <span className="min-w-0">
                  <span className="font-semibold">{e.nome}</span>
                  <span className="block text-xs text-grafite-600">
                    {NOMES_GRUPO[e.grupo]}
                    {e.equipamento && ` · ${e.equipamento}`}
                  </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 border-t border-grafite-200 pt-3">
          <Campo
            id="ex-livre"
            rotulo="Ou escreva um exercício"
            placeholder="Nome e Enter"
            onKeyDown={(ev) => {
              if (ev.key !== 'Enter') return;
              ev.preventDefault();
              const nome = (ev.target as HTMLInputElement).value.trim();
              if (!nome) return;
              setLinhas([...linhas, { dia, ordem: doDia.length + 1, exercicio: null, nome, series: 3, repeticoes: '12', carga: '', descanso: '60', observacao: '' }]);
              (ev.target as HTMLInputElement).value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
