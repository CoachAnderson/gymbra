import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_CENTRO, NOMES_FORMA, type FormaPagamento, type RelatorioFinanceiro } from '../../lib/tipos';
import { hojeISO, nomeDoMes, primeiroDiaDoMes, reais, somarMesesISO, ultimoDiaDoMes } from '../../lib/util';
import { BotaoPdf } from '../../components/BotaoPdf';
import { Botao, Cartao } from '../../components/ui';
import { SoGestao } from './FinanceiroLayout';

const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace('.', ',')}%` : '—');

function Indicador({ titulo, valor, detalhe, cor = 'text-grafite' }: { titulo: string; valor: string; detalhe?: string; cor?: string }) {
  return (
    <div className="rounded-2xl border border-grafite-200 bg-white p-4">
      <p className={`text-xl font-extrabold sm:text-2xl ${cor}`}>{valor}</p>
      <p className="text-sm font-semibold">{titulo}</p>
      {detalhe && <p className="mt-1 text-xs text-grafite-600">{detalhe}</p>}
    </div>
  );
}

export function Relatorio() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [mes, setMes] = useState(primeiroDiaDoMes());
  const [r, setR] = useState<RelatorioFinanceiro | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    setR(null);
    supabase.rpc('relatorio_financeiro', { p_academia: academiaId, p_inicio: mes, p_fim: ultimoDiaDoMes(mes) }).then(({ data, error }) => {
      if (error) setErro(error.message);
      else setR(data as RelatorioFinanceiro);
    });
  }, [academiaId, mes]);

  const resultado = r ? Number(r.entradas) - Number(r.saidas) : 0;
  const maiorCentro = r ? Math.max(1, ...r.centros.map((c) => Math.max(Number(c.entradas), Number(c.saidas)))) : 1;

  return (
    <SoGestao>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Botao variante="secundario" aria-label="Mês anterior" onClick={() => setMes(somarMesesISO(mes, -1))}>
            ‹
          </Botao>
          <h2 className="min-w-44 text-center text-lg font-semibold">{nomeDoMes(mes)}</h2>
          <Botao variante="secundario" aria-label="Mês seguinte" disabled={mes >= primeiroDiaDoMes(hojeISO())} onClick={() => setMes(somarMesesISO(mes, 1))}>
            ›
          </Botao>
          <BotaoPdf
            montar={() =>
              r && {
                titulo: 'Relatório financeiro',
                subtitulo: nomeDoMes(mes),
                arquivo: `financeiro-${mes.slice(0, 7)}`,
                resumo: [
                  { rotulo: 'Entradas', valor: reais(r.entradas) },
                  { rotulo: 'Saídas', valor: reais(r.saidas) },
                  { rotulo: 'Resultado', valor: reais(resultado) },
                  { rotulo: 'Previsto', valor: reais(r.previsto) },
                  { rotulo: 'Em atraso', valor: reais(r.atrasado_total) },
                  { rotulo: 'Alunos pagantes', valor: String(r.alunos_pagantes) },
                ],
                secoes: [
                  {
                    titulo: 'Por centro de custo',
                    colunas: ['Centro', 'Entradas', 'Saídas', 'Resultado'],
                    alinharDireita: [1, 2, 3],
                    linhas: r.centros.map((c) => [
                      NOMES_CENTRO[c.centro as keyof typeof NOMES_CENTRO] ?? c.centro ?? 'Geral',
                      reais(c.entradas),
                      reais(c.saidas),
                      reais(Number(c.entradas) - Number(c.saidas)),
                    ]),
                  },
                  {
                    titulo: 'Por categoria',
                    colunas: ['Categoria', 'Tipo', 'Valor'],
                    alinharDireita: [2],
                    linhas: r.categorias.map((c) => [c.categoria, c.tipo === 'entrada' ? 'Entrada' : 'Saída', reais(c.valor)]),
                  },
                  {
                    titulo: 'Por forma de pagamento',
                    colunas: ['Forma', 'Valor'],
                    alinharDireita: [1],
                    linhas: r.formas.map((f) => [NOMES_FORMA[f.forma as FormaPagamento] ?? f.forma, reais(f.valor)]),
                  },
                ],
              }
            }
          />
        </div>
        {erro && <p className="text-sm text-red-700">{erro}</p>}
        {!r ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Indicador titulo="Entradas" valor={reais(r.entradas)} cor="text-green-800" />
              <Indicador titulo="Saídas" valor={reais(r.saidas)} cor="text-red-700" />
              <Indicador titulo="Resultado" valor={reais(resultado)} cor={resultado >= 0 ? 'text-green-800' : 'text-red-700'} detalhe={`Margem ${pct(resultado, Number(r.entradas))}`} />
              <Indicador
                titulo="Ticket médio"
                valor={r.alunos_pagantes > 0 ? reais(Number(r.receita_mensalidades) / r.alunos_pagantes) : '—'}
                detalhe={`${r.alunos_pagantes} ${r.alunos_pagantes === 1 ? 'aluno pagou' : 'alunos pagaram'} mensalidade`}
              />
              <Indicador
                titulo="Inadimplência do mês"
                valor={pct(Number(r.previsto_atrasado), Number(r.previsto))}
                cor={Number(r.previsto_atrasado) > 0 ? 'text-red-700' : 'text-green-800'}
                detalhe={`${reais(r.previsto_atrasado)} vencidos e não pagos de ${reais(r.previsto)} previstos`}
              />
              <Indicador titulo="Recebido do previsto" valor={pct(Number(r.previsto_recebido), Number(r.previsto))} detalhe={`${reais(r.previsto_recebido)} de ${reais(r.previsto)}`} />
              <Indicador titulo="Em atraso hoje" valor={reais(r.atrasado_total)} cor="text-red-700" detalhe={`${r.alunos_em_atraso} ${r.alunos_em_atraso === 1 ? 'aluno' : 'alunos'}, todos os meses`} />
            </div>

            <Cartao titulo="Centros de custo">
              <p className="-mt-2 mb-4 text-sm text-grafite-600">Cada área com sua receita e sua despesa. Planos combo dividem a receita igualmente entre as áreas.</p>
              {r.centros.length === 0 ? (
                <p className="text-sm text-grafite-600">Sem movimento neste mês.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {r.centros.map((c) => {
                    const res = Number(c.entradas) - Number(c.saidas);
                    return (
                      <li key={c.centro}>
                        <div className="mb-1 flex flex-wrap justify-between gap-2 text-sm">
                          <span className="font-semibold">{NOMES_CENTRO[c.centro]}</span>
                          <span className={res >= 0 ? 'font-semibold text-green-800' : 'font-semibold text-red-700'}>{reais(res)}</span>
                        </div>
                        <div className="flex flex-col gap-1" aria-hidden="true">
                          <div className="h-2.5 rounded-full bg-green-600" style={{ width: `${(Number(c.entradas) / maiorCentro) * 100}%` }} />
                          <div className="h-2.5 rounded-full bg-red-500" style={{ width: `${(Number(c.saidas) / maiorCentro) * 100}%` }} />
                        </div>
                        <p className="mt-1 text-xs text-grafite-600">
                          Entradas {reais(c.entradas)} · Saídas {reais(c.saidas)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Cartao>

            <div className="grid gap-4 md:grid-cols-2">
              <Cartao titulo="Por categoria">
                {r.categorias.length === 0 ? (
                  <p className="text-sm text-grafite-600">Sem movimento.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200 text-sm">
                    {r.categorias.map((c) => (
                      <li key={`${c.tipo}-${c.categoria}`} className="flex justify-between gap-2 py-2">
                        <span>{c.categoria}</span>
                        <span className={c.tipo === 'entrada' ? 'font-semibold text-green-800' : 'font-semibold text-red-700'}>
                          {c.tipo === 'entrada' ? '+' : '−'} {reais(c.valor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
              <Cartao titulo="Entradas por forma de pagamento">
                {r.formas.length === 0 ? (
                  <p className="text-sm text-grafite-600">Sem entradas.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200 text-sm">
                    {r.formas.map((f) => (
                      <li key={f.forma} className="flex justify-between gap-2 py-2">
                        <span>{NOMES_FORMA[f.forma]}</span>
                        <span className="font-semibold">
                          {reais(f.valor)} <span className="font-normal text-grafite-600">({pct(Number(f.valor), Number(r.entradas))})</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            </div>
          </>
        )}
      </div>
    </SoGestao>
  );
}
