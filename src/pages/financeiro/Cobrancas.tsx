import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Cobranca } from '../../lib/tipos';
import { hojeISO, primeiroDiaDoMes, reais, somarDiasISO } from '../../lib/util';
import { Cartao } from '../../components/ui';
import { LinhaCobranca } from '../../components/AcoesCobranca';

type Filtro = 'atrasadas' | 'hoje' | 'semana' | 'abertas' | 'pagas';
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'atrasadas', rotulo: 'Atrasadas' },
  { id: 'hoje', rotulo: 'Vencem hoje' },
  { id: 'semana', rotulo: 'Próximos 7 dias' },
  { id: 'abertas', rotulo: 'Todas em aberto' },
  { id: 'pagas', rotulo: 'Recebidas no mês' },
];

export function Cobrancas() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [filtro, setFiltro] = useState<Filtro>('atrasadas');
  const [lista, setLista] = useState<Cobranca[] | null>(null);
  const [busca, setBusca] = useState('');
  const [totais, setTotais] = useState<{ atrasado: number; hoje: number; semana: number; recebidoMes: number } | null>(null);

  const carregar = useCallback(async () => {
    const hoje = hojeISO();
    let q = supabase.from('v_cobrancas').select('*').eq('academia_id', academiaId);
    if (filtro === 'atrasadas') q = q.eq('status', 'aberta').lt('vencimento', hoje).order('vencimento');
    if (filtro === 'hoje') q = q.eq('status', 'aberta').eq('vencimento', hoje).order('aluno_nome');
    if (filtro === 'semana') q = q.eq('status', 'aberta').gt('vencimento', hoje).lte('vencimento', somarDiasISO(hoje, 7)).order('vencimento');
    if (filtro === 'abertas') q = q.eq('status', 'aberta').order('vencimento').limit(500);
    if (filtro === 'pagas') q = q.eq('status', 'paga').gte('pago_em', primeiroDiaDoMes(hoje)).order('pago_em', { ascending: false }).limit(500);
    const { data } = await q;
    setLista((data as Cobranca[]) ?? []);

    const [{ data: abertas }, { data: pagas }] = await Promise.all([
      supabase.from('v_cobrancas').select('vencimento, valor').eq('academia_id', academiaId).eq('status', 'aberta').lte('vencimento', somarDiasISO(hoje, 7)),
      supabase.from('lancamentos').select('valor').eq('academia_id', academiaId).eq('tipo', 'entrada').is('estornado_em', null).gte('data', primeiroDiaDoMes(hoje)),
    ]);
    const ab = (abertas as { vencimento: string; valor: number }[]) ?? [];
    setTotais({
      atrasado: ab.filter((x) => x.vencimento < hoje).reduce((s, x) => s + Number(x.valor), 0),
      hoje: ab.filter((x) => x.vencimento === hoje).reduce((s, x) => s + Number(x.valor), 0),
      semana: ab.filter((x) => x.vencimento > hoje).reduce((s, x) => s + Number(x.valor), 0),
      recebidoMes: ((pagas as { valor: number }[]) ?? []).reduce((s, x) => s + Number(x.valor), 0),
    });
  }, [academiaId, filtro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (lista ?? []).filter((c) => !t || c.aluno_nome.toLowerCase().includes(t) || c.descricao.toLowerCase().includes(t));
  }, [lista, busca]);
  const somaVisiveis = visiveis.reduce((s, c) => s + Number(c.status === 'paga' ? c.valor_pago ?? 0 : c.valor_atualizado), 0);

  return (
    <div className="flex flex-col gap-4">
      {totais && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Em atraso', totais.atrasado, 'text-red-700', 'atrasadas'],
            ['Vence hoje', totais.hoje, 'text-amber-800', 'hoje'],
            ['Próximos 7 dias', totais.semana, 'text-grafite', 'semana'],
            ['Recebido no mês', totais.recebidoMes, 'text-green-800', 'pagas'],
          ].map(([rotulo, v, cor, f]) => (
            <button
              key={rotulo as string}
              type="button"
              onClick={() => setFiltro(f as Filtro)}
              className={`rounded-2xl border bg-white p-4 text-left hover:border-brand ${filtro === f ? 'border-brand' : 'border-grafite-200'}`}
            >
              <p className={`text-xl font-extrabold sm:text-2xl ${cor}`}>{reais(v as number)}</p>
              <p className="text-sm text-grafite-600">{rotulo}</p>
            </button>
          ))}
        </div>
      )}

      <Cartao>
        <div className="mb-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar cobranças">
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
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
            <label htmlFor="busca-cob" className="sr-only">
              Buscar
            </label>
            <input
              id="busca-cob"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por aluno ou descrição"
              className="min-h-11 w-full rounded-xl border border-grafite-200 pl-10 pr-3 outline-none focus:border-brand"
            />
          </div>
        </div>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : visiveis.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma cobrança aqui.</p>
        ) : (
          <>
            <p className="text-sm text-grafite-600">
              {visiveis.length} {visiveis.length === 1 ? 'cobrança' : 'cobranças'} · {reais(somaVisiveis)}
            </p>
            <ul className="divide-y divide-grafite-200">
              {visiveis.map((c) => (
                <LinhaCobranca key={c.id} c={c} aoMudar={() => void carregar()} />
              ))}
            </ul>
          </>
        )}
      </Cartao>
    </div>
  );
}
