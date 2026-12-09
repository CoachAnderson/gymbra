import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, GraduationCap, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { MembroEquipe, NivelCarreira, TarefaEquipe } from '../../lib/tipos';
import { dataCurta, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Formacao {
  id: string;
  usuario_id: string;
  nome: string;
  instituicao: string | null;
  concluida_em: string | null;
  horas: number | null;
}

export function Carreira() {
  const { atual, podeGravar, sessao } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const eu = sessao?.user.id;
  const [niveis, setNiveis] = useState<NivelCarreira[]>([]);
  const [pessoas, setPessoas] = useState<MembroEquipe[]>([]);
  const [tarefas, setTarefas] = useState<TarefaEquipe[]>([]);
  const [formacoes, setFormacoes] = useState<Formacao[]>([]);
  const [nova, setNova] = useState<{ nome: string; instituicao: string; horas: string; concluida_em: string } | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: n }, { data: p }, { data: t }, { data: f }] = await Promise.all([
      supabase.from('niveis_carreira').select('*').eq('academia_id', academiaId).order('ordem'),
      supabase.from('v_equipe').select('*').eq('academia_id', academiaId).eq('ativo', true).order('nome'),
      supabase.from('tarefas_equipe').select('*').eq('academia_id', academiaId).is('feita_em', null).order('prevista_para'),
      supabase.from('formacoes').select('*').eq('academia_id', academiaId).order('concluida_em', { ascending: false }),
    ]);
    setNiveis((n as NivelCarreira[]) ?? []);
    setPessoas((p as MembroEquipe[]) ?? []);
    setTarefas((t as TarefaEquipe[]) ?? []);
    setFormacoes((f as Formacao[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function semear() {
    setErro('');
    const { error } = await supabase.rpc('semear_carreira', { p_academia: academiaId });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function abrirOnboarding(p: MembroEquipe) {
    const { error } = await supabase.rpc('abrir_onboarding', {
      p_usuario: p.usuario_id,
      p_academia: academiaId,
      p_inicio: p.entrou_em ?? new Date().toISOString().slice(0, 10),
    });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function mudarNivel(p: MembroEquipe, nivelId: string) {
    const { error } = await supabase
      .from('membros')
      .update({ nivel_id: nivelId || null })
      .eq('academia_id', academiaId)
      .eq('usuario_id', p.usuario_id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function concluir(t: TarefaEquipe) {
    const obs = window.prompt(`Como foi "${t.titulo}"?`) ?? '';
    const { error } = await supabase.rpc('concluir_tarefa_equipe', { p_tarefa: t.id, p_observacao: obs });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function salvarFormacao(e: FormEvent) {
    e.preventDefault();
    if (!nova || !eu) return;
    setErro('');
    const { error } = await supabase.from('formacoes').insert({
      academia_id: academiaId,
      usuario_id: eu,
      nome: nova.nome.trim(),
      instituicao: nova.instituicao.trim() || null,
      horas: nova.horas ? Number(nova.horas) : null,
      concluida_em: nova.concluida_em || null,
    });
    if (error) return setErro(mensagemErro(error));
    setNova(null);
    void carregar();
  }

  const nomeDe = (id: string) => pessoas.find((p) => p.usuario_id === id)?.nome ?? 'Sem nome';

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao
        titulo="Plano de carreira"
        acao={
          gestao && niveis.length === 0 && (
            <Botao variante="secundario" onClick={() => void semear()}>
              Usar o plano do livro
            </Botao>
          )
        }
      >
        {niveis.length === 0 ? (
          <p className="text-sm text-grafite-600">
            Nenhum nível cadastrado. O plano do livro traz estagiário, professor, professor sênior e coordenador.
          </p>
        ) : (
          <ol className="divide-y divide-grafite-200">
            {niveis.map((n) => (
              <li key={n.id} className="py-2.5">
                <p className="font-semibold">
                  {n.ordem}. {n.nome}
                  {n.salario_ref && <span className="font-normal text-grafite-600"> · {reais(n.salario_ref)}</span>}
                </p>
                {n.requisitos && <p className="text-sm text-grafite-600">{n.requisitos}</p>}
                <p className="text-xs text-grafite-600">
                  {pessoas.filter((p) => p.nivel === n.nome).length} pessoa(s) neste nível
                </p>
              </li>
            ))}
          </ol>
        )}
      </Cartao>

      <Cartao titulo="Quem está em qual nível">
        <ul className="divide-y divide-grafite-200">
          {pessoas.map((p) => (
            <li key={p.usuario_id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <p className="font-semibold">{p.nome ?? 'Sem nome'}</p>
                <p className="text-sm text-grafite-600">
                  {p.funcao ?? p.papel}
                  {p.entrou_em && ` · entrou em ${dataCurta(p.entrou_em)}`}
                  {p.nota_media !== null && ` · nota ${p.nota_media}`}
                  {p.tarefas_abertas > 0 && ` · ${p.tarefas_abertas} tarefa(s) de integração em aberto`}
                </p>
              </div>
              {gestao && (
                <div className="flex items-center gap-2">
                  <Selecao
                    id={`nivel-${p.usuario_id}`}
                    rotulo=""
                    value={niveis.find((n) => n.nome === p.nivel)?.id ?? ''}
                    onChange={(e) => void mudarNivel(p, e.target.value)}
                  >
                    <option value="">Sem nível</option>
                    {niveis.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.nome}
                      </option>
                    ))}
                  </Selecao>
                  {p.tarefas_abertas === 0 && (
                    <Botao variante="fantasma" onClick={() => void abrirOnboarding(p)}>
                      Abrir integração
                    </Botao>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Cartao>

      <Cartao titulo={`Integração em aberto (${tarefas.length})`}>
        {tarefas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma tarefa de integração em aberto.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {tarefas.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold">
                    {nomeDe(t.usuario_id)} · {t.titulo}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {dataCurta(t.prevista_para)}
                    {t.descricao && ` · ${t.descricao}`}
                  </p>
                </div>
                {(gestao || t.usuario_id === eu) && (
                  <Botao variante="secundario" onClick={() => void concluir(t)}>
                    <Check className="h-4 w-4" aria-hidden="true" /> Feito
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao
        titulo="Formação da equipe"
        acao={
          !nova && (
            <Botao variante="secundario" onClick={() => setNova({ nome: '', instituicao: '', horas: '', concluida_em: '' })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Registrar curso
            </Botao>
          )
        }
      >
        {nova && (
          <form onSubmit={salvarFormacao} className="mb-3 grid gap-2 rounded-xl bg-grafite-50 p-3 sm:grid-cols-4">
            <Campo id="f-nome" rotulo="Curso" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} required />
            <Campo id="f-inst" rotulo="Onde" value={nova.instituicao} onChange={(e) => setNova({ ...nova, instituicao: e.target.value })} />
            <Campo id="f-horas" rotulo="Horas" type="number" value={nova.horas} onChange={(e) => setNova({ ...nova, horas: e.target.value })} />
            <Campo id="f-data" rotulo="Concluído em" type="date" value={nova.concluida_em} onChange={(e) => setNova({ ...nova, concluida_em: e.target.value })} />
            <div className="flex gap-2 sm:col-span-4">
              <Botao type="submit">Salvar</Botao>
              <Botao variante="fantasma" onClick={() => setNova(null)}>
                Cancelar
              </Botao>
            </div>
          </form>
        )}
        {formacoes.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum curso registrado ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {formacoes.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  <GraduationCap className="mr-1 inline h-4 w-4" aria-hidden="true" />
                  <strong>{nomeDe(f.usuario_id)}</strong> · {f.nome}
                  {f.instituicao && ` · ${f.instituicao}`}
                </span>
                <span className="text-sm text-grafite-600">
                  {f.horas && `${f.horas}h`}
                  {f.concluida_em && ` · ${dataCurta(f.concluida_em)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
