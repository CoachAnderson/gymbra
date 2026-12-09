import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import { DIAS_SEMANA, NOMES_AREA, type Area, type ModoAula, type StatusOcorrencia, type StatusReserva } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

interface LinhaMinhaGrade {
  aula_id: string;
  data: string;
  nome: string;
  area: Area;
  sala: string | null;
  professor: string | null;
  hora: string;
  duracao_min: number;
  capacidade: number;
  ocupadas: number;
  fila: number;
  vagas: number;
  status: StatusOcorrencia;
  motivo: string | null;
  nivel: string | null;
  modo: ModoAula;
  minha_reserva: string | null;
  meu_status: StatusReserva | null;
  minha_posicao: number | null;
}

export function MinhaAgenda() {
  const { atual } = useAluno();
  const [de, setDe] = useState(hojeISO());
  const [linhas, setLinhas] = useState<LinhaMinhaGrade[] | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const ate = useMemo(() => somarDiasISO(de, 6), [de]);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data, error } = await supabase.rpc('minha_grade', { p_academia: atual.academia_id, p_de: de, p_ate: ate });
    if (error) setErro(mensagemErro(error));
    setLinhas((data as LinhaMinhaGrade[]) ?? []);
  }, [atual, de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function marcar(l: LinhaMinhaGrade) {
    setErro('');
    setOcupado(`${l.aula_id}-${l.data}`);
    const { error } = l.minha_reserva
      ? await supabase.rpc('cancelar_minha_reserva', { p_reserva: l.minha_reserva })
      : await supabase.rpc('reservar_minha_aula', { p_aula: l.aula_id, p_data: l.data });
    setOcupado(null);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const porDia = useMemo(() => {
    const mapa = new Map<string, LinhaMinhaGrade[]>();
    for (let i = 0; i < 7; i++) mapa.set(somarDiasISO(de, i), []);
    for (const l of linhas ?? []) mapa.get(l.data)?.push(l);
    for (const lista of mapa.values()) lista.sort((a, b) => a.hora.localeCompare(b.hora));
    return [...mapa.entries()];
  }, [linhas, de]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Aulas</h1>

      <div className="flex items-center justify-between gap-2">
        <Botao variante="secundario" onClick={() => setDe(somarDiasISO(de, -7))}>
          Anterior
        </Botao>
        <p className="text-sm font-semibold">
          {dataCurta(de)} a {dataCurta(ate)}
        </p>
        <Botao variante="secundario" onClick={() => setDe(somarDiasISO(de, 7))}>
          Próxima
        </Botao>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {linhas === null ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : (
        porDia.map(([dia, aulas]) => (
          <Cartao key={dia} titulo={`${DIAS_SEMANA[new Date(`${dia}T12:00:00`).getDay()]} · ${dataCurta(dia)}`}>
            {aulas.length === 0 ? (
              <p className="text-sm text-grafite-600">Sem aulas.</p>
            ) : (
              <ul className="divide-y divide-grafite-200">
                {aulas.map((l) => {
                  const chave = `${l.aula_id}-${l.data}`;
                  const cancelada = l.status === 'cancelada';
                  const fixa = l.modo === 'turma_fixa';
                  return (
                    <li key={chave} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {l.hora.slice(0, 5)} · {l.nome}
                          {cancelada && <span className="ml-2 text-sm text-brand-dark">cancelada</span>}
                        </p>
                        <p className="text-sm text-grafite-600">
                          {NOMES_AREA[l.area]}
                          {l.sala && ` · ${l.sala}`}
                          {l.professor && ` · ${l.professor}`}
                          {!cancelada && !fixa && ` · ${l.vagas > 1 ? `${l.vagas} vagas` : l.vagas === 1 ? '1 vaga' : 'lotada'}`}
                        </p>
                        {cancelada && l.motivo && <p className="text-sm text-grafite-600">{l.motivo}</p>}
                        {l.meu_status === 'fila' && !cancelada && (
                          <p className="text-sm font-semibold text-brand-dark">
                            Você está na fila{l.minha_posicao ? `, em ${l.minha_posicao}º` : ''}
                          </p>
                        )}
                        {l.meu_status === 'reservada' && !cancelada && (
                          <p className="text-sm font-semibold text-brand-dark">Sua vaga está garantida</p>
                        )}
                        {l.meu_status === 'presente' && <p className="text-sm text-grafite-600">Você veio nesta aula</p>}
                      </div>
                      {!cancelada && !fixa && ['reservada', 'fila', null].includes(l.meu_status) && (
                        <Botao
                          variante={l.minha_reserva ? 'fantasma' : 'secundario'}
                          carregando={ocupado === chave}
                          onClick={() => void marcar(l)}
                        >
                          {l.minha_reserva ? 'Desmarcar' : l.vagas > 0 ? 'Marcar' : 'Entrar na fila'}
                        </Botao>
                      )}
                      {fixa && <p className="text-sm text-grafite-600">Turma fixa</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>
        ))
      )}
    </div>
  );
}
