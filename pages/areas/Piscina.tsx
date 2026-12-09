import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Droplets, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { DIAS_SEMANA, type Aluno, type Aula, type MatriculaTurma, type RegistroAgua, type Sala } from '../../lib/tipos';
import { dataCurta, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Piscina() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const trabalha = ['dono', 'coordenador', 'recepcao', 'professor'].includes(atual!.papel) && podeGravar;
  const [turmas, setTurmas] = useState<Aula[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [matriculas, setMatriculas] = useState<MatriculaTurma[]>([]);
  const [agua, setAgua] = useState<RegistroAgua[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [nivel, setNivel] = useState('');
  const [medida, setMedida] = useState({ sala: '', ph: '', cloro: '', alcalinidade: '', temperatura: '', transparencia: 'boa', acao: '' });
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: a }, { data: s }, { data: m }, { data: g }] = await Promise.all([
      supabase.from('aulas').select('*').eq('academia_id', academiaId).eq('area', 'aquatica').eq('ativa', true).order('dia_semana').order('hora'),
      supabase.from('salas').select('*').eq('academia_id', academiaId).eq('area', 'aquatica').eq('ativa', true),
      supabase.from('v_turmas').select('*').eq('academia_id', academiaId).eq('ativa', true).order('aluno'),
      supabase.from('registros_agua').select('*').eq('academia_id', academiaId).order('medido_em', { ascending: false }).limit(30),
    ]);
    setTurmas((a as Aula[]) ?? []);
    setSalas((s as Sala[]) ?? []);
    setMatriculas((m as MatriculaTurma[]) ?? []);
    setAgua((g as RegistroAgua[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!busca.trim()) return setAlunos([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from('alunos').select('id, nome').eq('academia_id', academiaId).ilike('nome', `%${busca.trim()}%`).limit(8);
      setAlunos((data as Aluno[]) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, academiaId]);

  async function matricular(alunoId: string, aulaId: string) {
    setErro('');
    const { error } = await supabase.rpc('matricular_turma', { p_aula: aulaId, p_aluno: alunoId, p_nivel: nivel.trim() || null });
    if (error) return setErro(mensagemErro(error));
    setBusca('');
    setNivel('');
    void carregar();
  }

  async function remover(id: string) {
    const { error } = await supabase.rpc('remover_da_turma', { p_matricula: id });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function medir(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const { error } = await supabase.rpc('registrar_agua', {
      p_academia: academiaId,
      p_sala: medida.sala || null,
      p_ph: medida.ph ? Number(medida.ph.replace(',', '.')) : null,
      p_cloro: medida.cloro ? Number(medida.cloro.replace(',', '.')) : null,
      p_alcalinidade: medida.alcalinidade ? Number(medida.alcalinidade) : null,
      p_temperatura: medida.temperatura ? Number(medida.temperatura.replace(',', '.')) : null,
      p_transparencia: medida.transparencia,
      p_acao: medida.acao.trim() || null,
    });
    if (error) return setErro(mensagemErro(error));
    setMedida({ ...medida, ph: '', cloro: '', alcalinidade: '', temperatura: '', acao: '' });
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold">Piscina</h1>
        <p className="text-sm text-grafite-600">As turmas com nível por aluno e o controle da água, dia a dia.</p>
      </header>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo="Turmas">
        {turmas.length === 0 ? (
          <p className="text-sm text-grafite-600">
            Nenhuma turma de natação ou hidro ainda. Crie a aula na grade com a área “Natação e hidro” e o modo “Turma fixa”.
          </p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {turmas.map((t) => {
              const lista = matriculas.filter((m) => m.aula_id === t.id);
              return (
                <li key={t.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {t.nome} · {DIAS_SEMANA[t.dia_semana]} {t.hora.slice(0, 5)}
                      </p>
                      <p className="text-sm text-grafite-600">
                        {lista.length} de {t.capacidade} lugares
                        {t.nivel && ` · ${t.nivel}`}
                      </p>
                    </div>
                    <Botao variante="secundario" onClick={() => setAberta(aberta === t.id ? null : t.id)}>
                      {aberta === t.id ? 'Fechar' : 'Ver alunos'}
                    </Botao>
                  </div>
                  {aberta === t.id && (
                    <div className="mt-3 border-t border-grafite-200 pt-3">
                      {lista.length === 0 ? (
                        <p className="text-sm text-grafite-600">Turma vazia.</p>
                      ) : (
                        <ul className="mb-3 divide-y divide-grafite-100">
                          {lista.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                              <span className="text-sm">
                                <strong>{m.aluno}</strong>
                                {m.nivel && ` · ${m.nivel}`}
                              </span>
                              {trabalha && (
                                <Botao variante="fantasma" aria-label={`Tirar ${m.aluno} da turma`} onClick={() => void remover(m.id)}>
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Botao>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {trabalha && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Campo id={`busca-${t.id}`} rotulo="Colocar aluno na turma" value={busca} onChange={(e) => setBusca(e.target.value)} />
                          <Campo id={`nivel-${t.id}`} rotulo="Nível do aluno" value={nivel} onChange={(e) => setNivel(e.target.value)} />
                          {alunos.length > 0 && (
                            <ul className="sm:col-span-2 flex flex-col gap-1">
                              {alunos.map((a) => (
                                <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-grafite-50 px-3 py-2">
                                  <span className="text-sm font-semibold">{a.nome}</span>
                                  <Botao variante="secundario" onClick={() => void matricular(a.id, t.id)}>
                                    Matricular
                                  </Botao>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      {trabalha && (
        <Cartao titulo="Medir a água">
          <form onSubmit={medir} className="grid gap-3 sm:grid-cols-3">
            <Selecao id="agua-sala" rotulo="Piscina" value={medida.sala} onChange={(e) => setMedida({ ...medida, sala: e.target.value })}>
              <option value="">Principal</option>
              {salas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </Selecao>
            <Campo id="agua-ph" rotulo="pH" dica="O padrão fica entre 7,2 e 7,8" value={medida.ph} onChange={(e) => setMedida({ ...medida, ph: e.target.value })} />
            <Campo id="agua-cloro" rotulo="Cloro (mg/L)" dica="O padrão fica entre 1 e 3" value={medida.cloro} onChange={(e) => setMedida({ ...medida, cloro: e.target.value })} />
            <Campo id="agua-alc" rotulo="Alcalinidade" value={medida.alcalinidade} onChange={(e) => setMedida({ ...medida, alcalinidade: e.target.value })} />
            <Campo id="agua-temp" rotulo="Temperatura (°C)" value={medida.temperatura} onChange={(e) => setMedida({ ...medida, temperatura: e.target.value })} />
            <Selecao id="agua-transp" rotulo="Transparência" value={medida.transparencia} onChange={(e) => setMedida({ ...medida, transparencia: e.target.value })}>
              <option value="boa">Boa</option>
              <option value="regular">Regular</option>
              <option value="ruim">Ruim</option>
            </Selecao>
            <Campo id="agua-acao" rotulo="O que foi feito" value={medida.acao} onChange={(e) => setMedida({ ...medida, acao: e.target.value })} />
            <div className="flex items-end">
              <Botao type="submit">
                <Droplets className="h-4 w-4" aria-hidden="true" /> Registrar
              </Botao>
            </div>
          </form>
        </Cartao>
      )}

      <Cartao titulo="Histórico da água">
        {agua.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma medição registrada.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {agua.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold">
                    {dataCurta(r.medido_em.slice(0, 10))} · pH {r.ph ?? '—'} · cloro {r.cloro ?? '—'} mg/L
                  </p>
                  <p className="text-sm text-grafite-600">
                    {r.temperatura ? `${r.temperatura} °C · ` : ''}
                    {r.transparencia ? `transparência ${r.transparencia}` : ''}
                    {r.acao && ` · ${r.acao}`}
                  </p>
                </div>
                <span className={`text-sm font-semibold ${r.dentro_do_padrao ? 'text-grafite-600' : 'text-brand-dark'}`}>
                  {r.dentro_do_padrao ? 'Dentro do padrão' : 'Fora do padrão'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
