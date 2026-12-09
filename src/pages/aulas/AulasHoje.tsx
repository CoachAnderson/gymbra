import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, UserMinus, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  NOMES_STATUS_RESERVA,
  type Aluno,
  type LinhaGrade,
  type Reserva,
} from '../../lib/tipos';
import { hojeISO, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

export function AulasHoje() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const trabalha = ['dono', 'coordenador', 'recepcao', 'professor'].includes(atual!.papel) && podeGravar;
  const [data, setData] = useState(hojeISO());
  const [aulas, setAulas] = useState<LinhaGrade[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data: g, error } = await supabase.rpc('grade', { p_academia: academiaId, p_de: data, p_ate: data });
    if (error) setErro(mensagemErro(error));
    setAulas((g as LinhaGrade[]) ?? []);
  }, [academiaId, data]);

  const carregarReservas = useCallback(
    async (aulaId: string) => {
      const { data: r } = await supabase
        .from('v_reservas')
        .select('*')
        .eq('aula_id', aulaId)
        .eq('data', data)
        .order('status')
        .order('aluno');
      setReservas((r as Reserva[]) ?? []);
    },
    [data],
  );

  useEffect(() => {
    void carregar();
    setAberta(null);
  }, [carregar]);

  useEffect(() => {
    if (aberta) void carregarReservas(aberta);
  }, [aberta, carregarReservas]);

  useEffect(() => {
    if (!busca.trim()) return setAlunos([]);
    const t = setTimeout(async () => {
      const { data: a } = await supabase
        .from('alunos')
        .select('id, nome, telefone')
        .eq('academia_id', academiaId)
        .ilike('nome', `%${busca.trim()}%`)
        .limit(8);
      setAlunos((a as Aluno[]) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, academiaId]);

  async function chamar(rpc: string, args: Record<string, unknown>) {
    setErro('');
    const { error } = await supabase.rpc(rpc, args);
    if (error) return setErro(mensagemErro(error));
    if (aberta) await carregarReservas(aberta);
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="dia" className="text-sm font-semibold">
          Dia
        </label>
        <input
          id="dia"
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="min-h-11 rounded-xl border border-grafite-300 px-3 text-sm"
        />
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {aulas === null ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : aulas.length === 0 ? (
        <Cartao>
          <p className="text-sm text-grafite-600">Nenhuma aula nesse dia. A grade fica na aba ao lado.</p>
        </Cartao>
      ) : (
        aulas.map((l) => (
          <Cartao
            key={l.aula_id}
            titulo={`${l.hora.slice(0, 5)} · ${l.nome}`}
            acao={
              <Botao variante="secundario" onClick={() => setAberta(aberta === l.aula_id ? null : l.aula_id)}>
                {aberta === l.aula_id ? 'Fechar' : 'Chamada'}
              </Botao>
            }
          >
            <p className="text-sm text-grafite-600">
              {l.sala ?? 'Sem sala'} · {l.professor ?? 'Professor a definir'} · <strong>{l.ocupadas}</strong> de {l.capacidade}
              {l.fila > 0 && ` · ${l.fila} na fila`}
              {l.status === 'cancelada' && ' · AULA CANCELADA'}
            </p>
            {l.status === 'cancelada' && l.motivo && <p className="mt-1 text-sm text-brand-dark">{l.motivo}</p>}

            {aberta === l.aula_id && (
              <div className="mt-4 flex flex-col gap-4 border-t border-grafite-200 pt-4">
                {reservas.length === 0 ? (
                  <p className="text-sm text-grafite-600">Ninguém marcou ainda.</p>
                ) : (
                  <ul className="divide-y divide-grafite-200">
                    {reservas.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="font-semibold">{r.aluno}</p>
                          <p className="text-sm text-grafite-600">
                            {NOMES_STATUS_RESERVA[r.status]}
                            {r.status === 'fila' && r.posicao_fila ? ` · ${r.posicao_fila}º` : ''}
                          </p>
                        </div>
                        {trabalha && ['reservada', 'fila'].includes(r.status) && (
                          <div className="flex gap-2">
                            <Botao variante="secundario" onClick={() => void chamar('marcar_presenca', { p_reserva: r.id, p_presente: true })}>
                              <Check className="h-4 w-4" aria-hidden="true" /> Veio
                            </Botao>
                            <Botao variante="fantasma" onClick={() => void chamar('marcar_presenca', { p_reserva: r.id, p_presente: false })}>
                              <UserMinus className="h-4 w-4" aria-hidden="true" /> Faltou
                            </Botao>
                            <Botao variante="fantasma" aria-label={`Cancelar reserva de ${r.aluno}`} onClick={() => void chamar('cancelar_reserva', { p_reserva: r.id })}>
                              <X className="h-4 w-4" aria-hidden="true" />
                            </Botao>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {trabalha && l.status !== 'cancelada' && (
                  <div>
                    <label htmlFor={`busca-${l.aula_id}`} className="text-sm font-semibold">
                      Colocar um aluno nesta aula
                    </label>
                    <input
                      id={`busca-${l.aula_id}`}
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Procurar pelo nome"
                      className="mt-1 min-h-11 w-full rounded-xl border border-grafite-300 px-3 text-sm"
                    />
                    {alunos.length > 0 && (
                      <ul className="mt-2 flex flex-col gap-1">
                        {alunos.map((a) => (
                          <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-grafite-50 px-3 py-2">
                            <span className="text-sm font-semibold">{a.nome}</span>
                            <span className="flex gap-2">
                              <Botao
                                variante="secundario"
                                onClick={() => {
                                  setBusca('');
                                  void chamar('reservar', { p_aula: l.aula_id, p_aluno: a.id, p_data: data });
                                }}
                              >
                                <Plus className="h-4 w-4" aria-hidden="true" /> Reservar
                              </Botao>
                              <Botao
                                variante="fantasma"
                                onClick={() => {
                                  setBusca('');
                                  void chamar('presenca_avulsa', { p_aula: l.aula_id, p_aluno: a.id, p_data: data });
                                }}
                              >
                                Já veio
                              </Botao>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </Cartao>
        ))
      )}
    </div>
  );
}
