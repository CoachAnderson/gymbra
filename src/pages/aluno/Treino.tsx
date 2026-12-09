import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_NIVEL, type Ficha, type ItemFicha, type ModeloTreino, type NivelTreino } from '../../lib/tipos';
import { dataCurta, mensagemErro } from '../../lib/util';
import { Cabecalho } from '../../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { EditorFicha, itensParaLinhas, type LinhaTreino } from '../../components/EditorFicha';
import { Ilustracao } from '../../components/ilustracoes';
import { urlDoVideo } from '../../components/VideoExercicio';
import { RodapeTimbrado, Timbrado } from '../../components/Timbrado';

export function TreinoAluno() {
  const { id = '' } = useParams();
  const { atual, podeGravar } = useSessao();
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel) && podeGravar;
  const [ficha, setFicha] = useState<Ficha | null | undefined>(undefined);
  const [itens, setItens] = useState<ItemFicha[]>([]);
  const [modelos, setModelos] = useState<ModeloTreino[]>([]);
  const [midia, setMidia] = useState<Record<string, { ilustracao: string | null; video_path: string | null }>>({});
  const [verVideo, setVerVideo] = useState<string | null>(null);
  const [aluno, setAluno] = useState<{ nome: string; objetivo: string | null } | null>(null);
  const [editando, setEditando] = useState(false);
  const [linhas, setLinhas] = useState<LinhaTreino[]>([]);
  const [dias, setDias] = useState<string[]>(['A']);
  const [nome, setNome] = useState('Treino');
  const [nivel, setNivel] = useState<NivelTreino>('iniciante');
  const [validade, setValidade] = useState('90');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [f, al, m] = await Promise.all([
      supabase.from('v_fichas').select('*').eq('aluno_id', id).eq('ativa', true).maybeSingle(),
      supabase.from('alunos').select('nome, objetivo').eq('id', id).maybeSingle(),
      supabase.from('modelos_treino').select('*').eq('academia_id', atual!.academia.id).eq('ativo', true).order('nome'),
    ]);
    const ficha = (f.data as Ficha) ?? null;
    setFicha(ficha);
    setAluno(al.data as { nome: string; objetivo: string | null });
    setModelos((m.data as ModeloTreino[]) ?? []);
    if (ficha) {
      const { data } = await supabase.from('ficha_itens').select('*').eq('ficha_id', ficha.id).order('dia').order('ordem');
      const lista = (data as ItemFicha[]) ?? [];
      setItens(lista);
      const ids = [...new Set(lista.map((i) => i.exercicio_id).filter(Boolean))] as string[];
      if (ids.length) {
        const { data: ex } = await supabase.from('exercicios').select('id, ilustracao, video_path').in('id', ids);
        setMidia(Object.fromEntries(((ex as { id: string; ilustracao: string | null; video_path: string | null }[]) ?? []).map((e) => [e.id, e])));
      }
      setLinhas(itensParaLinhas(lista));
      setDias(ficha.dias.length ? ficha.dias : ['A']);
      setNome(ficha.nome);
      setNivel(ficha.nivel);
    } else {
      setItens([]);
      setLinhas([]);
    }
    setEditando(false);
  }, [id, atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criarVazia() {
    setOcupado(true);
    const { error } = await supabase.rpc('criar_ficha', { p_aluno: id, p_nome: nome, p_nivel: nivel, p_dias_validade: Number(validade) });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
    setEditando(true);
  }

  async function usarModelo(modelo: string) {
    setOcupado(true);
    const { error } = await supabase.rpc('aplicar_modelo', { p_aluno: id, p_modelo: modelo, p_dias_validade: Number(validade) });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function salvar() {
    setOcupado(true);
    const { error } = await supabase.rpc('salvar_itens_ficha', {
      p_ficha: ficha!.id,
      p_itens: linhas.map((l) => ({
        dia: l.dia, ordem: l.ordem, exercicio: l.exercicio, nome: l.nome, series: l.series,
        repeticoes: l.repeticoes, carga: l.carga, descanso: l.descanso, observacao: l.observacao,
      })),
    });
    if (!error && (nome !== ficha!.nome || nivel !== ficha!.nivel)) {
      await supabase.from('fichas').update({ nome, nivel }).eq('id', ficha!.id);
    }
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function renovar() {
    setOcupado(true);
    const { error } = await supabase.rpc('renovar_ficha', { p_ficha: ficha!.id, p_dias: Number(validade) });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  if (ficha === undefined) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <>
      <Link to={`/app/alunos/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-grafite-600 hover:text-grafite print:hidden">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar para a ficha do aluno
      </Link>
      <div className="hidden print:block">
        <Timbrado academiaId={atual!.academia.id} />
      </div>
      <Cabecalho
        titulo={`Treino de ${aluno?.nome ?? ''}`}
        descricao={aluno?.objetivo ?? undefined}
        acao={
          ficha && (
            <div className="flex flex-wrap gap-2 print:hidden">
              <Botao variante="secundario" onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
              </Botao>
              {tecnico && !editando && (
                <>
                  <Botao onClick={() => setEditando(true)}>Editar</Botao>
                  <Botao variante="secundario" carregando={ocupado} onClick={() => void renovar()}>
                    Renovar
                  </Botao>
                </>
              )}
            </div>
          )
        }
      />

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {!ficha ? (
        <Cartao titulo="Sem ficha ativa">
          <p className="mb-4 text-sm text-grafite-600">
            Este aluno ainda não tem treino. Comece de um modelo da academia ou monte do zero.
          </p>
          {tecnico ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo id="f-nome" rotulo="Nome da ficha" value={nome} onChange={(e) => setNome(e.target.value)} />
              <Selecao id="f-nivel" rotulo="Nível" value={nivel} onChange={(e) => setNivel(e.target.value as NivelTreino)}>
                {(Object.keys(NOMES_NIVEL) as NivelTreino[]).map((n) => (
                  <option key={n} value={n}>
                    {NOMES_NIVEL[n]}
                  </option>
                ))}
              </Selecao>
              <Campo id="f-val" rotulo="Validade (dias)" type="number" min={7} max={365} value={validade} onChange={(e) => setValidade(e.target.value)} />
              <div className="flex items-end">
                <Botao carregando={ocupado} onClick={() => void criarVazia()}>
                  Montar do zero
                </Botao>
              </div>
              {modelos.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="mb-2 text-sm font-semibold">Ou use um modelo</p>
                  <ul className="flex flex-wrap gap-2">
                    {modelos.map((m) => (
                      <li key={m.id}>
                        <Botao variante="secundario" onClick={() => void usarModelo(m.id)}>
                          {m.nome} ({m.dias.join('')})
                        </Botao>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-grafite-600">Só a equipe técnica monta treino.</p>
          )}
        </Cartao>
      ) : editando ? (
        <div className="flex flex-col gap-4">
          <Cartao titulo="Dados da ficha">
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo id="f-nome2" rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
              <Selecao id="f-nivel2" rotulo="Nível" value={nivel} onChange={(e) => setNivel(e.target.value as NivelTreino)}>
                {(Object.keys(NOMES_NIVEL) as NivelTreino[]).map((n) => (
                  <option key={n} value={n}>
                    {NOMES_NIVEL[n]}
                  </option>
                ))}
              </Selecao>
              <div className="flex items-end gap-2">
                <Botao carregando={ocupado} onClick={() => void salvar()}>
                  Salvar treino
                </Botao>
                <Botao variante="fantasma" onClick={() => void carregar()}>
                  Cancelar
                </Botao>
              </div>
            </div>
          </Cartao>
          <EditorFicha linhas={linhas} setLinhas={setLinhas} dias={dias} setDias={setDias} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className={`rounded-2xl p-4 text-sm ${ficha.vencida ? 'bg-red-50 text-red-800' : ficha.dias_para_vencer <= 10 ? 'bg-amber-50 text-amber-900' : 'bg-grafite-100'}`}>
            <strong>{ficha.nome}</strong> · {NOMES_NIVEL[ficha.nivel]} · de {dataCurta(ficha.inicio)} até {dataCurta(ficha.validade)}
            {ficha.vencida
              ? ' · ficha vencida: hora de reavaliar e trocar o treino'
              : ficha.dias_para_vencer <= 10
                ? ` · vence em ${ficha.dias_para_vencer} dias`
                : ''}
            {ficha.professor_nome && ` · professor ${ficha.professor_nome}`}
          </div>

          {itens.length === 0 ? (
            <Cartao>
              <p className="text-sm text-grafite-600">A ficha está sem exercícios.</p>
              {tecnico && (
                <Botao className="mt-3" onClick={() => setEditando(true)}>
                  Montar agora
                </Botao>
              )}
            </Cartao>
          ) : (
            ficha.dias.map((dia) => (
              <Cartao key={dia} titulo={`Treino ${dia}`}>
                <ul className="divide-y divide-grafite-200">
                  {itens
                    .filter((i) => i.dia === dia)
                    .map((i) => (
                      <li key={i.id} className="py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Ilustracao nome={i.exercicio_id ? midia[i.exercicio_id]?.ilustracao : null} tamanho={56} titulo={`Execução de ${i.nome}`} />
                            <div className="min-w-0">
                              <p className="font-semibold">
                                {i.ordem}. {i.nome}
                              </p>
                              {i.observacao && <p className="text-sm text-grafite-600">{i.observacao}</p>}
                              {i.exercicio_id && midia[i.exercicio_id]?.video_path && (
                                <button
                                  type="button"
                                  onClick={() => setVerVideo(verVideo === i.id ? null : i.id)}
                                  className="text-sm font-semibold text-brand-dark underline print:hidden"
                                >
                                  {verVideo === i.id ? 'Fechar vídeo' : 'Ver vídeo'}
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-sm">
                            <strong>
                              {i.series} × {i.repeticoes}
                            </strong>
                            {i.carga && ` · ${i.carga}`}
                            {i.descanso_seg ? ` · descanso ${i.descanso_seg}s` : ''}
                          </p>
                        </div>
                        {verVideo === i.id && i.exercicio_id && (
                          <video src={urlDoVideo(midia[i.exercicio_id].video_path) ?? ''} controls playsInline className="mt-2 w-full max-w-sm rounded-xl bg-black print:hidden" />
                        )}
                      </li>
                    ))}
                </ul>
              </Cartao>
            ))
          )}
          {ficha.observacoes && (
            <Cartao titulo="Observações">
              <p className="whitespace-pre-line text-sm">{ficha.observacoes}</p>
            </Cartao>
          )}
        </div>
      )}
      <div className="hidden print:block">
        <RodapeTimbrado academiaId={atual!.academia.id} />
      </div>
    </>
  );
}
