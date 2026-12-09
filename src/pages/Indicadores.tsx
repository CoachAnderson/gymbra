import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import type { Indicadores as Dados, MesIndicador } from '../lib/tipos';
import { dataCurta, mensagemErro, nomeDoMes, primeiroDiaDoMes, reais } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { BotaoPdf } from '../components/BotaoPdf';
import { Aviso, Botao, Cartao } from '../components/ui';

interface Cartela {
  chave: keyof Dados;
  titulo: string;
  formato: 'numero' | 'reais' | 'pct' | 'texto';
  explica: string;
  oQueFazer: (d: Dados) => string | null;
  capitulo?: string;
  sufixo?: string;
}

const CARTELAS: Cartela[] = [
  {
    chave: 'alunos_ativos',
    titulo: 'Alunos ativos',
    formato: 'numero',
    explica: 'Quantas pessoas têm matrícula válida hoje. É o número que sustenta todos os outros.',
    oQueFazer: () => null,
  },
  {
    chave: 'evasao_pct',
    titulo: 'Evasão no período',
    formato: 'pct',
    explica: 'De cada 100 alunos que você tinha no começo do período, quantos saíram.',
    oQueFazer: (d) => (d.evasao_pct !== null && d.evasao_pct > 5 ? 'Acima de 5% ao mês é alto. Olhe o radar de evasão e o plano dos 90 dias.' : null),
    capitulo: '24 e 25',
  },
  {
    chave: 'ticket_medio',
    titulo: 'Ticket médio',
    formato: 'reais',
    explica: 'Quanto cada aluno paga por mês, em média. Subir o ticket é mais barato do que trazer aluno novo.',
    oQueFazer: () => null,
    capitulo: '19',
  },
  {
    chave: 'mrr',
    titulo: 'Receita recorrente',
    formato: 'reais',
    explica: 'O que entra todo mês se ninguém sair: ticket médio vezes alunos ativos.',
    oQueFazer: () => null,
  },
  {
    chave: 'cac',
    titulo: 'Custo por aluno novo',
    formato: 'reais',
    explica: 'Quanto você gastou em divulgação dividido pelos alunos novos do período (CAC).',
    oQueFazer: (d) => (d.cac === null ? 'Lance as despesas de divulgação na categoria "Marketing" para o sistema calcular.' : null),
    capitulo: '19',
  },
  {
    chave: 'ltv',
    titulo: 'Valor do aluno',
    formato: 'reais',
    explica: 'Quanto um aluno deixa no caixa durante o tempo em que fica (LTV): ticket médio vezes a permanência.',
    oQueFazer: (d) => (d.ltv_cac !== null && d.ltv_cac < 3 ? 'O ideal é o aluno valer pelo menos 3 vezes o que custou trazer. Hoje está em ' + d.ltv_cac + '.' : null),
    capitulo: '19',
  },
  {
    chave: 'permanencia_meses',
    titulo: 'Permanência média',
    formato: 'numero',
    sufixo: ' meses',
    explica: 'Quantos meses o aluno fica, em média, antes de cancelar.',
    oQueFazer: (d) => (d.permanencia_meses > 0 && d.permanencia_meses < 6 ? 'Menos de seis meses. O plano dos primeiros 90 dias é o que mais muda esse número.' : null),
    capitulo: '12',
  },
  {
    chave: 'inadimplencia_pct',
    titulo: 'Inadimplência',
    formato: 'pct',
    explica: 'Dos alunos ativos, quantos estão com pagamento atrasado.',
    oQueFazer: (d) => (d.inadimplencia_pct > 5 ? `São ${d.inadimplentes} aluno(s) e ${reais(d.valor_em_atraso)} parados. Use a régua de cobrança.` : null),
  },
  {
    chave: 'ponto_equilibrio_alunos',
    titulo: 'Ponto de equilíbrio',
    formato: 'numero',
    sufixo: ' alunos',
    explica: 'Quantos alunos pagam a conta do mês: custo fixo dividido pelo ticket médio.',
    oQueFazer: (d) =>
      d.ponto_equilibrio_alunos === null
        ? 'Informe o custo fixo mensal no cadastro da academia para o sistema calcular.'
        : d.alunos_ativos >= d.ponto_equilibrio_alunos
          ? `Você está ${d.alunos_ativos - d.ponto_equilibrio_alunos} aluno(s) acima do equilíbrio.`
          : `Faltam ${d.ponto_equilibrio_alunos - d.alunos_ativos} aluno(s) para fechar a conta.`,
    capitulo: '19',
  },
  {
    chave: 'frequencia_media_semanal',
    titulo: 'Frequência semanal',
    formato: 'numero',
    sufixo: '× por semana',
    explica: 'Quantas vezes por semana o aluno aparece, em média. Quem vem duas vezes ou mais fica muito mais tempo.',
    oQueFazer: (d) => (d.frequencia_media_semanal < 2 ? 'Abaixo de duas vezes por semana, o risco de sumir cresce. Convide para as aulas.' : null),
    capitulo: '14',
  },
  {
    chave: 'ocupacao_aulas_pct',
    titulo: 'Ocupação das aulas',
    formato: 'pct',
    explica: 'Quanto as aulas encheram no período, em média.',
    oQueFazer: (d) => (d.ocupacao_aulas_pct > 0 && d.ocupacao_aulas_pct < 50 ? 'Aulas com menos da metade cheia: olhe a aba de ocupação e mude horário ou professor.' : null),
    capitulo: '14',
  },
  {
    chave: 'alunos_em_risco',
    titulo: 'Alunos em risco',
    formato: 'numero',
    explica: 'Quantos estão com sinais de que vão sumir. O radar de evasão mostra quem são.',
    oQueFazer: (d) => (d.alunos_em_risco > 0 ? 'Abra o radar de evasão e comece pelos de cima da lista.' : null),
    capitulo: '24',
  },
];

function mostrar(valor: unknown, formato: Cartela['formato'], sufixo?: string) {
  if (valor === null || valor === undefined) return '—';
  if (formato === 'reais') return reais(Number(valor));
  if (formato === 'pct') return `${String(valor).replace('.', ',')}%`;
  return `${String(valor).replace('.', ',')}${sufixo ?? ''}`;
}

export function Indicadores() {
  const { atual } = useSessao();
  const [d, setD] = useState<Dados | null>(null);
  const [meses, setMeses] = useState<MesIndicador[]>([]);
  const [de, setDe] = useState(primeiroDiaDoMes());
  const [ate, setAte] = useState(new Date().toISOString().slice(0, 10));
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [{ data, error }, { data: m }] = await Promise.all([
      supabase.rpc('indicadores', { p_academia: atual!.academia.id, p_de: de, p_ate: ate }),
      supabase.rpc('indicadores_mensais', { p_academia: atual!.academia.id, p_meses: 12 }),
    ]);
    if (error) setErro(mensagemErro(error));
    setD((data as Dados) ?? null);
    setMeses((m as MesIndicador[]) ?? []);
  }, [atual, de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const maior = Math.max(1, ...meses.map((m) => Math.max(Number(m.receita), Number(m.despesa))));

  return (
    <>
      <Cabecalho titulo="Indicadores de ouro" descricao="Os números que dizem como a academia está indo — e o que fazer com cada um." />

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">
          De
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-grafite-300 px-3 text-sm" />
        </label>
        <label className="text-sm font-semibold">
          até
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-grafite-300 px-3 text-sm" />
        </label>
        <BotaoPdf
          montar={() =>
            d && {
              titulo: 'Indicadores de ouro',
              subtitulo: `De ${dataCurta(de)} a ${dataCurta(ate)}`,
              arquivo: `indicadores-${de}-a-${ate}`,
              resumo: CARTELAS.map((c) => ({ rotulo: c.titulo, valor: mostrar(d[c.chave], c.formato, c.sufixo) })),
              secoes: [
                {
                  titulo: 'Dinheiro no período',
                  colunas: ['Item', 'Valor'],
                  alinharDireita: [1],
                  linhas: [
                    ['Entrou', reais(d.receita)],
                    ['Saiu', reais(d.despesa)],
                    ['Sobrou', reais(d.resultado)],
                    ['Custo fixo informado', reais(d.custo_fixo)],
                    ['Investido em divulgação', reais(d.investimento_marketing)],
                  ],
                },
                {
                  titulo: 'Os últimos 12 meses',
                  colunas: ['Mês', 'Alunos', 'Novos', 'Saíram', 'Entrou', 'Saiu', 'Sobrou'],
                  alinharDireita: [1, 2, 3, 4, 5, 6],
                  linhas: meses.map((m) => [
                    nomeDoMes(m.mes),
                    m.alunos_ativos,
                    m.novos,
                    m.cancelamentos,
                    reais(m.receita),
                    reais(m.despesa),
                    reais(m.resultado),
                  ]),
                },
              ],
            }
          }
        />
      </div>

      {!d ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CARTELAS.map((c) => {
              const acao = c.oQueFazer(d);
              return (
                <Cartao key={String(c.chave)}>
                  <button type="button" onClick={() => setAberta(aberta === c.chave ? null : String(c.chave))} className="w-full text-left">
                    <p className="text-sm text-grafite-600">{c.titulo}</p>
                    <p className="text-3xl font-bold">{mostrar(d[c.chave], c.formato, c.sufixo)}</p>
                    {acao && <p className="mt-1 text-xs font-semibold text-brand-dark">{acao}</p>}
                  </button>
                  {aberta === c.chave && (
                    <p className="mt-2 border-t border-grafite-200 pt-2 text-sm text-grafite-600">
                      {c.explica}
                      {c.capitulo && <span className="block text-xs">Capítulo {c.capitulo} do livro.</span>}
                    </p>
                  )}
                </Cartao>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Cartao>
              <p className="text-sm text-grafite-600">Entrou no período</p>
              <p className="text-2xl font-bold">{reais(d.receita)}</p>
            </Cartao>
            <Cartao>
              <p className="text-sm text-grafite-600">Saiu no período</p>
              <p className="text-2xl font-bold">{reais(d.despesa)}</p>
            </Cartao>
            <Cartao>
              <p className="text-sm text-grafite-600">Sobrou</p>
              <p className={`text-2xl font-bold ${d.resultado < 0 ? 'text-brand-dark' : ''}`}>{reais(d.resultado)}</p>
            </Cartao>
          </div>

          <Cartao titulo="Os últimos 12 meses">
            {meses.length === 0 ? (
              <p className="text-sm text-grafite-600">Sem histórico ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-grafite-200 text-left">
                      <th className="py-2 pr-3">Mês</th>
                      <th className="py-2 pr-3 text-right">Alunos</th>
                      <th className="py-2 pr-3 text-right">Novos</th>
                      <th className="py-2 pr-3 text-right">Saíram</th>
                      <th className="py-2 pr-3 text-right">Entrou</th>
                      <th className="py-2 pr-3 text-right">Saiu</th>
                      <th className="py-2 pr-3 text-right">Sobrou</th>
                      <th className="py-2 w-32">Caixa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meses.map((m) => (
                      <tr key={m.mes} className="border-b border-grafite-100">
                        <td className="py-2 pr-3 font-semibold">{nomeDoMes(m.mes)}</td>
                        <td className="py-2 pr-3 text-right">{m.alunos_ativos}</td>
                        <td className="py-2 pr-3 text-right">{m.novos}</td>
                        <td className="py-2 pr-3 text-right">{m.cancelamentos}</td>
                        <td className="py-2 pr-3 text-right">{reais(m.receita)}</td>
                        <td className="py-2 pr-3 text-right">{reais(m.despesa)}</td>
                        <td className={`py-2 pr-3 text-right font-semibold ${Number(m.resultado) < 0 ? 'text-brand-dark' : ''}`}>
                          {reais(m.resultado)}
                        </td>
                        <td className="py-2">
                          <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
                            <span className="h-3 rounded-sm bg-grafite-400" style={{ width: `${(Number(m.receita) / maior) * 100}%` }} />
                            <span className="h-3 rounded-sm bg-brand" style={{ width: `${(Number(m.despesa) / maior) * 100}%` }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-grafite-600">Na barra: cinza é o que entrou, laranja é o que saiu.</p>
              </div>
            )}
          </Cartao>

          <Cartao titulo="Custo fixo">
            <p className="text-sm text-grafite-600">
              Hoje o custo fixo informado é de <strong>{reais(d.custo_fixo)}</strong> por mês. É com esse número que o
              sistema calcula o ponto de equilíbrio — ajuste no cadastro da academia.
            </p>
            <div className="mt-2">
              <Botao variante="fantasma" onClick={() => (window.location.href = '/app/academia')}>
                Abrir o cadastro
              </Botao>
            </div>
          </Cartao>
        </div>
      )}
    </>
  );
}
