import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Plus, UserCog, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  DIAS_SEMANA,
  NOMES_AREA,
  type Area,
  type Aula,
  type LinhaGrade,
  type ModoAula,
  type Sala,
} from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Membro {
  usuario_id: string;
  nome: string | null;
}

function domingoDaSemana(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return somarDiasISO(iso, -d.getDay());
}

export function Grade() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const areas = atual!.academia.areas ?? [];
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [inicio, setInicio] = useState(() => domingoDaSemana(hojeISO()));
  const [linhas, setLinhas] = useState<LinhaGrade[] | null>(null);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [professores, setProfessores] = useState<Membro[]>([]);
  const [nova, setNova] = useState<Partial<Aula> | null>(null);
  const [erro, setErro] = useState('');

  const fim = useMemo(() => somarDiasISO(inicio, 6), [inicio]);

  const carregar = useCallback(async () => {
    const [{ data, error }, { data: s }] = await Promise.all([
      supabase.rpc('grade', { p_academia: academiaId, p_de: inicio, p_ate: fim }),
      supabase.from('salas').select('*').eq('academia_id', academiaId).eq('ativa', true).order('nome'),
    ]);
    if (error) setErro(mensagemErro(error));
    setLinhas((data as LinhaGrade[]) ?? []);
    setSalas((s as Sala[]) ?? []);
  }, [academiaId, inicio, fim]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('membros')
        .select('usuario_id, perfis(nome)')
        .eq('academia_id', academiaId)
        .eq('ativo', true)
        .in('papel', ['dono', 'coordenador', 'professor']);
      const lista = ((data as unknown as { usuario_id: string; perfis: { nome: string | null } | { nome: string | null }[] | null }[]) ?? []).map(
        (m) => ({
          usuario_id: m.usuario_id,
          nome: Array.isArray(m.perfis) ? (m.perfis[0]?.nome ?? null) : (m.perfis?.nome ?? null),
        }),
      );
      setProfessores(lista);
    })();
  }, [academiaId]);

  const porDia = useMemo(() => {
    const mapa = new Map<string, LinhaGrade[]>();
    for (let i = 0; i < 7; i++) mapa.set(somarDiasISO(inicio, i), []);
    for (const l of linhas ?? []) mapa.get(l.data)?.push(l);
    for (const lista of mapa.values()) lista.sort((a, b) => a.hora.localeCompare(b.hora));
    return [...mapa.entries()];
  }, [linhas, inicio]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!nova) return;
    setErro('');
    const corpo = {
      academia_id: academiaId,
      nome: (nova.nome ?? '').trim(),
      area: nova.area ?? 'coletivas',
      sala_id: nova.sala_id || null,
      professor_id: nova.professor_id || null,
      dia_semana: Number(nova.dia_semana ?? 1),
      hora: nova.hora ?? '19:00',
      duracao_min: Number(nova.duracao_min ?? 60),
      capacidade: Number(nova.capacidade ?? 20),
      modo: (nova.modo ?? 'reserva') as ModoAula,
      nivel: nova.nivel?.trim() || null,
      exige_liberacao: nova.exige_liberacao ?? false,
      exige_afericao: nova.exige_afericao ?? false,
      inicio: nova.inicio ?? hojeISO(),
    };
    const { error } = nova.id
      ? await supabase.from('aulas').update(corpo).eq('id', nova.id)
      : await supabase.from('aulas').insert(corpo);
    if (error) return setErro(mensagemErro(error));
    setNova(null);
    void carregar();
  }

  async function cancelarDia(l: LinhaGrade) {
    const motivo = window.prompt(`Por que a aula ${l.nome} de ${dataCurta(l.data)} não vai acontecer?`);
    if (!motivo) return;
    const { error } = await supabase.rpc('cancelar_aula_do_dia', { p_aula: l.aula_id, p_data: l.data, p_motivo: motivo });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function trocarProfessor(l: LinhaGrade) {
    const nomes = professores.map((p, i) => `${i + 1}. ${p.nome ?? 'Sem nome'}`).join('\n');
    const escolha = window.prompt(`Quem dá a aula ${l.nome} em ${dataCurta(l.data)}?\n${nomes}`);
    const i = Number(escolha) - 1;
    if (!professores[i]) return;
    const { error } = await supabase.rpc('substituir_professor', {
      p_aula: l.aula_id,
      p_data: l.data,
      p_professor: professores[i].usuario_id,
    });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Botao variante="secundario" onClick={() => setInicio(somarDiasISO(inicio, -7))}>
            Semana anterior
          </Botao>
          <p className="text-sm font-semibold">
            {dataCurta(inicio)} a {dataCurta(fim)}
          </p>
          <Botao variante="secundario" onClick={() => setInicio(somarDiasISO(inicio, 7))}>
            Próxima semana
          </Botao>
        </div>
        {gestao && (
          <Botao onClick={() => setNova({ dia_semana: 1, hora: '19:00', capacidade: 20, modo: 'reserva', area: areas[0] ?? 'coletivas' })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Nova aula
          </Botao>
        )}
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {nova && (
        <Cartao
          titulo={nova.id ? 'Editar aula' : 'Nova aula na grade'}
          acao={
            <Botao variante="fantasma" aria-label="Fechar" onClick={() => setNova(null)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Botao>
          }
        >
          <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-3">
            <Campo id="aula-nome" rotulo="Nome da aula" value={nova.nome ?? ''} onChange={(e) => setNova({ ...nova, nome: e.target.value })} required />
            <Selecao id="aula-area" rotulo="Área" value={nova.area ?? 'coletivas'} onChange={(e) => setNova({ ...nova, area: e.target.value as Area })}>
              {(areas.length ? areas : (['coletivas'] as Area[])).map((a) => (
                <option key={a} value={a}>
                  {NOMES_AREA[a]}
                </option>
              ))}
            </Selecao>
            <Selecao id="aula-sala" rotulo="Sala" value={nova.sala_id ?? ''} onChange={(e) => setNova({ ...nova, sala_id: e.target.value })}>
              <option value="">Sem sala definida</option>
              {salas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </Selecao>
            <Selecao
              id="aula-dia"
              rotulo="Dia da semana"
              value={String(nova.dia_semana ?? 1)}
              onChange={(e) => setNova({ ...nova, dia_semana: Number(e.target.value) })}
            >
              {DIAS_SEMANA.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </Selecao>
            <Campo id="aula-hora" rotulo="Hora" type="time" value={(nova.hora ?? '19:00').slice(0, 5)} onChange={(e) => setNova({ ...nova, hora: e.target.value })} />
            <Campo
              id="aula-dur"
              rotulo="Duração (min)"
              type="number"
              min={10}
              value={String(nova.duracao_min ?? 60)}
              onChange={(e) => setNova({ ...nova, duracao_min: Number(e.target.value) })}
            />
            <Campo
              id="aula-cap"
              rotulo="Lugares"
              type="number"
              min={1}
              value={String(nova.capacidade ?? 20)}
              onChange={(e) => setNova({ ...nova, capacidade: Number(e.target.value) })}
            />
            <Selecao id="aula-modo" rotulo="Como funciona" value={nova.modo ?? 'reserva'} onChange={(e) => setNova({ ...nova, modo: e.target.value as ModoAula })}>
              <option value="reserva">Reserva por dia (o aluno marca)</option>
              <option value="turma_fixa">Turma fixa (o aluno tem a vaga toda semana)</option>
            </Selecao>
            <Selecao
              id="aula-prof"
              rotulo="Professor"
              value={nova.professor_id ?? ''}
              onChange={(e) => setNova({ ...nova, professor_id: e.target.value })}
            >
              <option value="">A definir</option>
              {professores.map((p) => (
                <option key={p.usuario_id} value={p.usuario_id}>
                  {p.nome ?? 'Sem nome'}
                </option>
              ))}
            </Selecao>
            <Campo id="aula-nivel" rotulo="Nível (opcional)" value={nova.nivel ?? ''} onChange={(e) => setNova({ ...nova, nivel: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={nova.exige_liberacao ?? false}
                onChange={(e) => setNova({ ...nova, exige_liberacao: e.target.checked })}
              />
              Exige liberação médica
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={nova.exige_afericao ?? false}
                onChange={(e) => setNova({ ...nova, exige_afericao: e.target.checked })}
              />
              Exige aferição antes da aula
            </label>
            <div className="sm:col-span-3">
              <Botao type="submit">{nova.id ? 'Salvar' : 'Colocar na grade'}</Botao>
            </div>
          </form>
        </Cartao>
      )}

      {linhas === null ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {porDia.map(([dia, aulas]) => (
            <Cartao key={dia} titulo={`${DIAS_SEMANA[new Date(`${dia}T12:00:00`).getDay()]} · ${dataCurta(dia)}`}>
              {aulas.length === 0 ? (
                <p className="text-sm text-grafite-600">Sem aulas.</p>
              ) : (
                <ul className="divide-y divide-grafite-200">
                  {aulas.map((l) => (
                    <li key={`${l.aula_id}-${l.data}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {l.hora.slice(0, 5)} · {l.nome}
                          {l.status === 'cancelada' && <span className="ml-2 text-sm font-semibold text-brand-dark">cancelada</span>}
                        </p>
                        <p className="text-sm text-grafite-600">
                          {NOMES_AREA[l.area]}
                          {l.sala && ` · ${l.sala}`}
                          {l.professor && ` · ${l.professor}`}
                          {l.nivel && ` · ${l.nivel}`}
                        </p>
                        {l.status === 'cancelada' && l.motivo && <p className="text-sm text-grafite-600">{l.motivo}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm">
                          <strong>
                            {l.ocupadas}/{l.capacidade}
                          </strong>
                          {l.fila > 0 && <span className="text-brand-dark"> · {l.fila} na fila</span>}
                        </p>
                        {gestao && l.status !== 'cancelada' && (
                          <>
                            <Botao variante="fantasma" aria-label={`Trocar professor de ${l.nome}`} onClick={() => void trocarProfessor(l)}>
                              <UserCog className="h-4 w-4" aria-hidden="true" />
                            </Botao>
                            <Botao variante="fantasma" aria-label={`Cancelar ${l.nome} em ${dataCurta(l.data)}`} onClick={() => void cancelarDia(l)}>
                              <CalendarDays className="h-4 w-4" aria-hidden="true" />
                            </Botao>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          ))}
        </div>
      )}
    </div>
  );
}
