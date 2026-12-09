import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_ETAPA, NOMES_MOTIVO_PERDA, type RelatorioVendas as Relatorio } from '../../lib/tipos';
import { hojeISO, nomeDoMes, primeiroDiaDoMes, reais, somarMesesISO, ultimoDiaDoMes } from '../../lib/util';
import { BotaoPdf } from '../../components/BotaoPdf';
import { Botao, Cartao } from '../../components/ui';
import { SoAtendimento } from './CrmLayout';

export function RelatorioVendas() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [mes, setMes] = useState(primeiroDiaDoMes());
  const [r, setR] = useState<Relatorio | null>(null);

  useEffect(() => {
    setR(null);
    supabase
      .rpc('relatorio_vendas', { p_academia: academiaId, p_inicio: mes, p_fim: ultimoDiaDoMes(mes) })
      .then(({ data }) => setR(data as Relatorio));
  }, [academiaId, mes]);

  const maiorOrigem = r ? Math.max(1, ...r.por_origem.map((o) => o.novas)) : 1;

  return (
    <SoAtendimento>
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
                titulo: 'Relatório de vendas',
                subtitulo: nomeDoMes(mes),
                arquivo: `vendas-${mes.slice(0, 7)}`,
                resumo: [
                  { rotulo: 'Oportunidades novas', valor: String(r.novas) },
                  { rotulo: 'Viraram aluno', valor: String(r.ganhas) },
                  { rotulo: 'Perdidas', valor: String(r.perdidas) },
                  { rotulo: 'Conversão', valor: `${r.conversao}%` },
                  { rotulo: 'Valor fechado', valor: reais(r.valor_ganho) },
                  { rotulo: 'Dias para fechar', valor: String(r.dias_para_fechar) },
                ],
                secoes: [
                  {
                    titulo: 'De onde vieram',
                    colunas: ['Origem', 'Novas', 'Viraram aluno'],
                    alinharDireita: [1, 2],
                    linhas: r.por_origem.map((o) => [o.origem, o.novas, o.ganhas]),
                  },
                  {
                    titulo: 'Por quem atendeu',
                    colunas: ['Pessoa', 'Ganhas', 'Perdidas'],
                    alinharDireita: [1, 2],
                    linhas: r.por_responsavel.map((p) => [p.nome ?? 'Sem responsável', p.ganhas, p.perdidas]),
                  },
                  {
                    titulo: 'Por que perdemos',
                    colunas: ['Motivo', 'Quantas'],
                    alinharDireita: [1],
                    linhas: r.motivos_perda.map((m) => [NOMES_MOTIVO_PERDA[m.motivo] ?? m.motivo, m.quantas]),
                  },
                ],
              }
            }
          />
        </div>

        {!r ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ['Oportunidades novas', String(r.novas), 'text-grafite', ''],
                ['Viraram alunos', String(r.ganhas), 'text-green-800', r.valor_ganho ? `${reais(r.valor_ganho)} em planos` : ''],
                ['Conversão', `${String(r.conversao).replace('.', ',')}%`, r.conversao >= 30 ? 'text-green-800' : 'text-amber-800', 'Das que fecharam no mês'],
                ['Tempo até fechar', `${String(r.dias_para_fechar).replace('.', ',')} dias`, 'text-grafite', ''],
                ['No funil agora', String(r.abertas), 'text-grafite', ''],
                ['Retornos atrasados', String(r.atrasadas), r.atrasadas > 0 ? 'text-red-700' : 'text-green-800', 'Gente esperando resposta'],
                ['Aulas experimentais', `${r.experimentais_compareceu} de ${r.experimentais}`, 'text-grafite', 'Compareceram'],
                ['Por indicação', `${r.indicacoes_ganhas} de ${r.indicacoes}`, 'text-grafite', 'Indicados que fecharam'],
              ].map(([t, v, cor, d]) => (
                <div key={t} className="rounded-2xl border border-grafite-200 bg-white p-4">
                  <p className={`text-xl font-extrabold sm:text-2xl ${cor}`}>{v}</p>
                  <p className="text-sm font-semibold">{t}</p>
                  {d && <p className="mt-1 text-xs text-grafite-600">{d}</p>}
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Cartao titulo="De onde vêm os alunos">
                <p className="-mt-2 mb-3 text-sm text-grafite-600">Onde investir a divulgação do mês que vem.</p>
                {r.por_origem.length === 0 ? (
                  <p className="text-sm text-grafite-600">Sem dados no período.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {r.por_origem.map((o) => (
                      <li key={o.origem}>
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="font-semibold">{o.origem}</span>
                          <span>
                            {o.novas} {o.novas === 1 ? 'contato' : 'contatos'} · <strong>{o.ganhas}</strong> fechou
                          </span>
                        </div>
                        <div className="mt-1 h-2.5 rounded-full bg-brand" style={{ width: `${(o.novas / maiorOrigem) * 100}%` }} aria-hidden="true" />
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>

              <Cartao titulo="Por que não fecharam">
                {r.motivos_perda.length === 0 ? (
                  <p className="text-sm text-grafite-600">Nenhuma oportunidade perdida no período.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200 text-sm">
                    {r.motivos_perda.map((m) => (
                      <li key={m.motivo} className="flex justify-between gap-2 py-2">
                        <span>{NOMES_MOTIVO_PERDA[m.motivo]}</span>
                        <span className="font-semibold">{m.quantas}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>

              <Cartao titulo="Onde o funil está parado">
                {r.por_etapa.length === 0 ? (
                  <p className="text-sm text-grafite-600">Funil vazio.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200 text-sm">
                    {r.por_etapa.map((e) => (
                      <li key={e.etapa} className="flex justify-between gap-2 py-2">
                        <span>{NOMES_ETAPA[e.etapa]}</span>
                        <span className="font-semibold">{e.quantas}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>

              <Cartao titulo="Por quem atendeu">
                {r.por_responsavel.length === 0 ? (
                  <p className="text-sm text-grafite-600">Sem fechamentos no período.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200 text-sm">
                    {r.por_responsavel.map((p) => (
                      <li key={p.nome} className="flex justify-between gap-2 py-2">
                        <span>{p.nome}</span>
                        <span>
                          <strong className="text-green-800">{p.ganhas}</strong> fechou ·{' '}
                          <span className="text-grafite-600">{p.perdidas} perdeu</span>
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
    </SoAtendimento>
  );
}
