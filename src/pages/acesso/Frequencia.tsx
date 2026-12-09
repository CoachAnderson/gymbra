import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_MOTIVO_ACESSO, type FrequenciaResumo } from '../../lib/tipos';
import { dataCurta, hojeISO, somarDiasISO } from '../../lib/util';
import { BotaoPdf } from '../../components/BotaoPdf';
import { Botao, Cartao } from '../../components/ui';

const DIAS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const PERIODOS = [
  { dias: 7, rotulo: '7 dias' },
  { dias: 30, rotulo: '30 dias' },
  { dias: 90, rotulo: '90 dias' },
];

export function Frequencia() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [dias, setDias] = useState(30);
  const [r, setR] = useState<FrequenciaResumo | null>(null);

  useEffect(() => {
    setR(null);
    supabase
      .rpc('frequencia_resumo', { p_academia: academiaId, p_inicio: somarDiasISO(hojeISO(), -(dias - 1)), p_fim: hojeISO() })
      .then(({ data }) => setR(data as FrequenciaResumo));
  }, [academiaId, dias]);

  const picoHora = r ? Math.max(1, ...r.por_hora.map((h) => h.entradas)) : 1;
  const picoDia = r ? Math.max(1, ...r.por_dia_semana.map((d) => d.entradas)) : 1;
  const horas = Array.from({ length: 18 }, (_, i) => i + 5); // 5h às 22h

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Botao key={p.dias} variante={dias === p.dias ? 'primario' : 'secundario'} onClick={() => setDias(p.dias)}>
            {p.rotulo}
          </Botao>
        ))}
        <BotaoPdf
          montar={() =>
            r && {
              titulo: 'Frequência',
              subtitulo: `Últimos ${dias} dias, até ${dataCurta(hojeISO())}`,
              arquivo: `frequencia-${dias}-dias`,
              resumo: [
                { rotulo: 'Entradas', valor: String(r.entradas) },
                { rotulo: 'Alunos diferentes', valor: String(r.alunos) },
                { rotulo: 'Média por dia', valor: String(r.media_dia) },
                { rotulo: 'Barrados', valor: String(r.barrados) },
                { rotulo: 'Sem vir no período', valor: String(r.sem_vir) },
              ],
              secoes: [
                {
                  titulo: 'Movimento por hora',
                  colunas: ['Hora', 'Entradas'],
                  alinharDireita: [1],
                  linhas: r.por_hora.map((h) => [`${String(h.hora).padStart(2, '0')}h`, h.entradas]),
                },
                {
                  titulo: 'Por dia da semana',
                  colunas: ['Dia', 'Entradas'],
                  alinharDireita: [1],
                  linhas: r.por_dia_semana.map((d) => [DIAS[d.dia - 1] ?? String(d.dia), d.entradas]),
                },
                {
                  titulo: 'Por que alguém foi barrado',
                  colunas: ['Motivo', 'Vezes'],
                  alinharDireita: [1],
                  linhas: r.motivos_barrados.map((m) => [NOMES_MOTIVO_ACESSO[m.motivo] ?? m.motivo, m.vezes]),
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
              ['Entradas', String(r.entradas), 'text-green-800', `${r.media_dia} por dia`],
              ['Alunos diferentes', String(r.alunos), 'text-grafite', ''],
              ['Barrados', String(r.barrados), r.barrados > 0 ? 'text-red-700' : 'text-grafite', ''],
              ['Sumidos', String(r.sem_vir), r.sem_vir > 0 ? 'text-amber-800' : 'text-green-800', 'Ativos sem vir há 10 dias'],
            ].map(([t, v, cor, d]) => (
              <div key={t} className="rounded-2xl border border-grafite-200 bg-white p-4">
                <p className={`text-2xl font-extrabold ${cor}`}>{v}</p>
                <p className="text-sm font-semibold">{t}</p>
                {d && <p className="mt-1 text-xs text-grafite-600">{d}</p>}
              </div>
            ))}
          </div>

          <Cartao titulo="Horários de pico">
            <p className="-mt-2 mb-4 text-sm text-grafite-600">
              É aqui que se decide quantos professores escalar e em que horário abrir turma nova.
            </p>
            {r.por_hora.length === 0 ? (
              <p className="text-sm text-grafite-600">Ainda não há entradas registradas.</p>
            ) : (
              <div className="flex items-end gap-1 overflow-x-auto pb-1" role="img" aria-label="Entradas por hora do dia">
                {horas.map((h) => {
                  const q = r.por_hora.find((x) => x.hora === h)?.entradas ?? 0;
                  return (
                    <div key={h} className="flex min-w-7 flex-1 flex-col items-center gap-1">
                      <span className="text-[10px] text-grafite-600">{q || ''}</span>
                      <div className="w-full rounded-t bg-brand" style={{ height: `${Math.max(2, (q / picoHora) * 120)}px` }} />
                      <span className="text-[10px] text-grafite-600">{h}h</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Cartao>

          <div className="grid gap-4 md:grid-cols-2">
            <Cartao titulo="Dias da semana">
              {r.por_dia_semana.length === 0 ? (
                <p className="text-sm text-grafite-600">Sem dados.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {DIAS.map((nome, i) => {
                    const q = r.por_dia_semana.find((d) => d.dia === i + 1)?.entradas ?? 0;
                    return (
                      <li key={nome} className="flex items-center gap-3 text-sm">
                        <span className="w-16 shrink-0 text-grafite-600">{nome}</span>
                        <div className="h-3 rounded-full bg-brand" style={{ width: `${(q / picoDia) * 100}%`, minWidth: q ? '4px' : '0' }} aria-hidden="true" />
                        <span className="font-semibold">{q}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Cartao>
            <Cartao titulo="Por que alguém foi barrado">
              {r.motivos_barrados.length === 0 ? (
                <p className="text-sm text-grafite-600">Ninguém foi barrado no período.</p>
              ) : (
                <ul className="divide-y divide-grafite-200 text-sm">
                  {r.motivos_barrados.map((m) => (
                    <li key={m.motivo} className="flex justify-between gap-2 py-2">
                      <span>{NOMES_MOTIVO_ACESSO[m.motivo]}</span>
                      <span className="font-semibold">{m.vezes}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>

          <Cartao titulo="Movimento por dia">
            {r.por_dia.length === 0 ? (
              <p className="text-sm text-grafite-600">Sem dados.</p>
            ) : (
              <div className="flex items-end gap-1 overflow-x-auto pb-1" role="img" aria-label="Entradas por dia">
                {r.por_dia.map((d) => (
                  <div key={d.data} className="flex min-w-6 flex-col items-center gap-1" title={`${dataCurta(d.data)}: ${d.entradas}`}>
                    <div
                      className="w-full rounded-t bg-grafite"
                      style={{ height: `${Math.max(2, (d.entradas / Math.max(1, ...r.por_dia.map((x) => x.entradas))) * 100)}px` }}
                    />
                    <span className="text-[10px] text-grafite-600">{d.data.slice(8, 10)}</span>
                  </div>
                ))}
              </div>
            )}
          </Cartao>
        </>
      )}
    </div>
  );
}
