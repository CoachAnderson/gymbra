import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_CANAL, type CanalContato, type ItemModelo90, type TarefaAluno } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, somarDiasISO } from '../../lib/util';
import { ContatoAluno } from '../../components/ContatoAluno';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Noventa() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [tarefas, setTarefas] = useState<TarefaAluno[] | null>(null);
  const [modelo, setModelo] = useState<ItemModelo90[]>([]);
  const [novo, setNovo] = useState<{ dia: string; titulo: string; descricao: string; canal: CanalContato } | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: t }, { data: m }] = await Promise.all([
      supabase
        .from('v_tarefas')
        .select('*')
        .eq('academia_id', academiaId)
        .is('feita_em', null)
        .lte('prevista_para', somarDiasISO(hojeISO(), 2))
        .order('prevista_para'),
      supabase.from('modelo_90dias').select('*').eq('academia_id', academiaId).order('dia'),
    ]);
    setTarefas((t as TarefaAluno[]) ?? []);
    setModelo((m as ItemModelo90[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function semear() {
    setErro('');
    const { error } = await supabase.rpc('semear_90dias', { p_academia: academiaId });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function concluir(t: TarefaAluno) {
    const obs = window.prompt(`O que aconteceu com "${t.titulo}" de ${t.aluno}?`) ?? '';
    const { error } = await supabase.rpc('concluir_tarefa', { p_tarefa: t.id, p_observacao: obs });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function salvarItem() {
    if (!novo) return;
    setErro('');
    const { error } = await supabase.from('modelo_90dias').insert({
      academia_id: academiaId,
      dia: Number(novo.dia) || 0,
      titulo: novo.titulo.trim(),
      descricao: novo.descricao.trim() || null,
      canal: novo.canal,
    });
    if (error) return setErro(mensagemErro(error));
    setNovo(null);
    void carregar();
  }

  async function apagarItem(i: ItemModelo90) {
    if (!window.confirm(`Tirar "${i.titulo}" do plano?`)) return;
    const { error } = await supabase.from('modelo_90dias').delete().eq('id', i.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const atrasadas = (tarefas ?? []).filter((t) => t.atrasada);
  const deHoje = (tarefas ?? []).filter((t) => !t.atrasada);

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo={`Atrasadas (${atrasadas.length})`}>
        {atrasadas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nada atrasado. Parabéns.</p>
        ) : (
          <Lista tarefas={atrasadas} aoConcluir={concluir} aoMudar={carregar} />
        )}
      </Cartao>

      <Cartao titulo={`Para os próximos dias (${deHoje.length})`}>
        {deHoje.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma tarefa nos próximos dias.</p>
        ) : (
          <Lista tarefas={deHoje} aoConcluir={concluir} aoMudar={carregar} />
        )}
      </Cartao>

      <Cartao
        titulo="O plano dos primeiros 90 dias"
        acao={
          gestao && (
            <div className="flex gap-2">
              {modelo.length === 0 && (
                <Botao variante="secundario" onClick={() => void semear()}>
                  Usar o plano do livro
                </Botao>
              )}
              <Botao variante="fantasma" onClick={() => setNovo({ dia: '30', titulo: '', descricao: '', canal: 'whatsapp' })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Novo passo
              </Botao>
            </div>
          )
        }
      >
        <p className="mb-3 text-sm text-grafite-600">
          Cada aluno novo recebe estes passos com data marcada, contados do dia da matrícula.
        </p>

        {novo && (
          <div className="mb-3 grid gap-2 rounded-xl bg-grafite-50 p-3 sm:grid-cols-4">
            <Campo id="n-dia" rotulo="Dia" type="number" min={0} value={novo.dia} onChange={(e) => setNovo({ ...novo, dia: e.target.value })} />
            <Campo id="n-titulo" rotulo="Passo" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
            <Campo id="n-desc" rotulo="O que fazer" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
            <Selecao id="n-canal" rotulo="Como" value={novo.canal} onChange={(e) => setNovo({ ...novo, canal: e.target.value as CanalContato })}>
              {(['whatsapp', 'ligacao', 'presencial', 'email'] as CanalContato[]).map((c) => (
                <option key={c} value={c}>
                  {NOMES_CANAL[c]}
                </option>
              ))}
            </Selecao>
            <div className="flex gap-2 sm:col-span-4">
              <Botao onClick={() => void salvarItem()}>Salvar</Botao>
              <Botao variante="fantasma" onClick={() => setNovo(null)}>
                Cancelar
              </Botao>
            </div>
          </div>
        )}

        {modelo.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum passo cadastrado ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {modelo.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold">
                    Dia {i.dia} · {i.titulo}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {i.descricao}
                    {i.descricao && ' · '}
                    {NOMES_CANAL[i.canal]}
                  </p>
                </div>
                {gestao && (
                  <Botao variante="fantasma" aria-label={`Tirar ${i.titulo}`} onClick={() => void apagarItem(i)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

function Lista({
  tarefas,
  aoConcluir,
  aoMudar,
}: {
  tarefas: TarefaAluno[];
  aoConcluir: (t: TarefaAluno) => void;
  aoMudar: () => void;
}) {
  return (
    <ul className="divide-y divide-grafite-200">
      {tarefas.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="font-semibold">
              <Link to={`/app/alunos/${t.aluno_id}`} className="hover:underline">
                {t.aluno}
              </Link>{' '}
              · {t.titulo}
            </p>
            <p className="text-sm text-grafite-600">
              {dataCurta(t.prevista_para)} · {NOMES_CANAL[t.canal]}
              {t.descricao && ` · ${t.descricao}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {t.canal === 'whatsapp' && (
              <ContatoAluno
                alunoId={t.aluno_id}
                nome={t.aluno ?? ''}
                telefone={t.telefone ?? null}
                chave={t.prevista_para <= hojeISO() && t.titulo.toLowerCase().includes('boas') ? 'boas_vindas' : 'ausencia'}
                motivo={t.titulo}
                aoRegistrar={aoMudar}
              />
            )}
            <Botao variante="secundario" onClick={() => aoConcluir(t)}>
              <Check className="h-4 w-4" aria-hidden="true" /> Feito
            </Botao>
          </div>
        </li>
      ))}
    </ul>
  );
}
