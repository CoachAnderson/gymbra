import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { DIAS_SEMANA, NOMES_AREA, type LinhaOcupacao } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, somarDiasISO } from '../../lib/util';
import { BotaoPdf } from '../../components/BotaoPdf';
import { Aviso, Cartao } from '../../components/ui';

export function Ocupacao() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [de, setDe] = useState(() => somarDiasISO(hojeISO(), -30));
  const [ate, setAte] = useState(hojeISO());
  const [linhas, setLinhas] = useState<LinhaOcupacao[] | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('relatorio_aulas', { p_academia: academiaId, p_de: de, p_ate: ate });
    if (error) setErro(mensagemErro(error));
    setLinhas((data as LinhaOcupacao[]) ?? []);
  }, [academiaId, de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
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
            linhas && {
              titulo: 'Ocupação das aulas',
              subtitulo: `De ${dataCurta(de)} a ${dataCurta(ate)}`,
              arquivo: `ocupacao-${de}-a-${ate}`,
              paisagem: true,
              secoes: [
                {
                  colunas: ['Aula', 'Área', 'Quando', 'Professor', 'Encontros', 'Presenças', 'Faltas', 'Ocupação', 'O que fazer'],
                  alinharDireita: [4, 5, 6, 7],
                  linhas: linhas.map((l) => [
                    l.aula,
                    NOMES_AREA[l.area],
                    `${DIAS_SEMANA[l.dia_semana]} ${l.hora.slice(0, 5)}`,
                    l.professor ?? '—',
                    l.encontros,
                    l.presencas,
                    l.faltas,
                    `${l.ocupacao}%`,
                    l.decisao,
                  ]),
                },
              ],
            }
          }
        />
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo="Quanto cada aula enche">
        {linhas === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : linhas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma aula na grade ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-grafite-200 text-left">
                  <th className="py-2 pr-3">Aula</th>
                  <th className="py-2 pr-3">Quando</th>
                  <th className="py-2 pr-3">Professor</th>
                  <th className="py-2 pr-3 text-right">Encontros</th>
                  <th className="py-2 pr-3 text-right">Presenças</th>
                  <th className="py-2 pr-3 text-right">Ocupação</th>
                  <th className="py-2">O que fazer</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.aula_id} className="border-b border-grafite-100">
                    <td className="py-2 pr-3 font-semibold">
                      {l.aula}
                      <span className="block text-xs font-normal text-grafite-600">{NOMES_AREA[l.area]}</span>
                    </td>
                    <td className="py-2 pr-3">
                      {DIAS_SEMANA[l.dia_semana]} {l.hora.slice(0, 5)}
                    </td>
                    <td className="py-2 pr-3">{l.professor ?? '—'}</td>
                    <td className="py-2 pr-3 text-right">
                      {l.encontros}
                      {l.cancelados > 0 && <span className="text-grafite-600"> ({l.cancelados} cancelados)</span>}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {l.presencas}
                      {l.faltas > 0 && <span className="text-grafite-600"> / {l.faltas} faltas</span>}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold">{l.ocupacao}%</td>
                    <td className="py-2">{l.decisao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
    </div>
  );
}
