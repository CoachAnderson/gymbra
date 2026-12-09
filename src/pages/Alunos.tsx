import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { NOMES_SITUACAO, type AlunoLista, type Situacao } from '../lib/tipos';
import { apenasDigitos, dataCurta, reais } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { Cartao } from '../components/ui';

export const COR_SITUACAO: Record<Situacao, string> = {
  ativo: 'bg-green-50 text-green-800',
  vencido: 'bg-red-50 text-red-800',
  trancado: 'bg-amber-50 text-amber-900',
  cancelado: 'bg-grafite-100 text-grafite-600',
  sem_matricula: 'bg-grafite-100 text-grafite-600',
};

export function SeloSituacao({ s }: { s: Situacao }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${COR_SITUACAO[s]}`}>{NOMES_SITUACAO[s]}</span>;
}

const FILTROS: (Situacao | 'todos')[] = ['todos', 'ativo', 'vencido', 'trancado', 'sem_matricula', 'cancelado'];

export function Alunos() {
  const { atual, podeGravar } = useSessao();
  const podeCadastrar = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [alunos, setAlunos] = useState<AlunoLista[] | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Situacao | 'todos'>('todos');

  useEffect(() => {
    supabase
      .from('v_alunos')
      .select('*')
      .eq('academia_id', atual!.academia.id)
      .order('nome')
      .then(({ data }) => setAlunos((data as AlunoLista[]) ?? []));
  }, [atual]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todos: alunos?.length ?? 0 };
    for (const a of alunos ?? []) c[a.situacao] = (c[a.situacao] ?? 0) + 1;
    return c;
  }, [alunos]);

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const termoDig = apenasDigitos(busca);
    return (alunos ?? []).filter((a) => {
      if (filtro !== 'todos' && a.situacao !== filtro) return false;
      if (!termo) return true;
      return (
        a.nome.toLowerCase().includes(termo) ||
        (a.email ?? '').toLowerCase().includes(termo) ||
        (termoDig.length >= 3 && (apenasDigitos(a.cpf ?? '').includes(termoDig) || apenasDigitos(a.telefone ?? '').includes(termoDig)))
      );
    });
  }, [alunos, busca, filtro]);

  return (
    <>
      <Cabecalho
        titulo="Alunos"
        descricao={alunos ? `${contagem.ativo ?? 0} ${(contagem.ativo ?? 0) === 1 ? 'ativo' : 'ativos'} de ${alunos.length} ${alunos.length === 1 ? 'cadastrado' : 'cadastrados'}` : undefined}
        acao={
          podeCadastrar ? (
            <Link to="/app/alunos/novo" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
              <Plus className="h-4 w-4" aria-hidden="true" /> Novo aluno
            </Link>
          ) : undefined
        }
      />
      <Cartao>
        <div className="mb-4 flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
            <label htmlFor="busca" className="sr-only">
              Buscar aluno
            </label>
            <input
              id="busca"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, CPF, telefone ou e-mail"
              className="min-h-11 w-full rounded-xl border border-grafite-200 pl-10 pr-3 outline-none focus:border-brand"
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
            {FILTROS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                onClick={() => setFiltro(f)}
                className={`min-h-9 rounded-full px-3 text-sm font-semibold ${filtro === f ? 'bg-grafite text-white' : 'bg-grafite-100 text-grafite-600 hover:bg-grafite-200'}`}
              >
                {f === 'todos' ? 'Todos' : NOMES_SITUACAO[f]} ({contagem[f] ?? 0})
              </button>
            ))}
          </div>
        </div>

        {alunos === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">{alunos.length === 0 ? 'Nenhum aluno cadastrado ainda.' : 'Nenhum aluno encontrado com esse filtro.'}</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((a) => (
              <li key={a.id}>
                <Link to={`/app/alunos/${a.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 hover:bg-grafite-100">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{a.nome}</p>
                    <p className="truncate text-sm text-grafite-600">
                      {a.plano_atual ? `${a.plano_atual} · até ${dataCurta(a.vence_em)}` : a.telefone || a.email || 'Sem contato'}
                    </p>
                  </div>
                  <span className="flex flex-wrap items-center gap-2">
                    {a.cobrancas_atrasadas > 0 && (
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">Em atraso {reais(a.valor_em_atraso)}</span>
                    )}
                    <SeloSituacao s={a.situacao} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </>
  );
}
