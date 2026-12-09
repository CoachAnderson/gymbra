import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_GRUPO, type Exercicio, type GrupoMuscular } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { DESENHOS, DESENHOS_DISPONIVEIS, Ilustracao, tituloDoDesenho } from '../../components/ilustracoes';
import { VideoExercicio } from '../../components/VideoExercicio';

export function Exercicios() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<Exercicio[] | null>(null);
  const [busca, setBusca] = useState('');
  const [grupo, setGrupo] = useState<GrupoMuscular | ''>('');
  const [novo, setNovo] = useState<Partial<Exercicio> | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('exercicios').select('*').eq('academia_id', academiaId).order('grupo').order('nome');
    setLista((data as Exercicio[]) ?? []);
    setNovo(null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function semear() {
    setOcupado(true);
    const { error } = await supabase.rpc('semear_exercicios', { p_academia: academiaId });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const n = novo!;
    setOcupado(true);
    const campos = {
      nome: (n.nome ?? '').trim(),
      grupo: n.grupo ?? 'peito',
      equipamento: n.equipamento?.trim() || null,
      instrucoes: n.instrucoes?.trim() || null,
      video_url: n.video_url?.trim() || null,
      ilustracao: n.ilustracao ?? null,
      ativo: n.ativo ?? true,
    };
    const { error } = n.id
      ? await supabase.from('exercicios').update(campos).eq('id', n.id)
      : await supabase.from('exercicios').insert({ ...campos, academia_id: academiaId });
    setOcupado(false);
    if (error) return setErro(/exercicios_nome_idx/.test(error.message) ? 'Já existe um exercício com esse nome.' : mensagemErro(error));
    await carregar();
  }

  async function remover(e: Exercicio) {
    if (!window.confirm(`Apagar ${e.nome} da biblioteca?`)) return;
    const { error } = await supabase.from('exercicios').delete().eq('id', e.id);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (lista ?? []).filter((e) => (!grupo || e.grupo === grupo) && (!t || e.nome.toLowerCase().includes(t)));
  }, [lista, busca, grupo]);

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-grafite-600">{lista?.length ?? 0} exercícios na biblioteca da academia.</p>
        {tecnico && !novo && (
          <div className="flex flex-wrap gap-2">
            {(lista?.length ?? 0) === 0 && (
              <Botao variante="secundario" carregando={ocupado} onClick={() => void semear()}>
                Criar biblioteca inicial
              </Botao>
            )}
            <Botao onClick={() => setNovo({ grupo: 'peito', ativo: true })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Novo exercício
            </Botao>
          </div>
        )}
      </div>

      {novo && (
        <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
          <Campo id="ex-nome" rotulo="Nome" required minLength={2} value={novo.nome ?? ''} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <Selecao id="ex-grupo" rotulo="Grupo muscular" value={novo.grupo ?? 'peito'} onChange={(e) => setNovo({ ...novo, grupo: e.target.value as GrupoMuscular })}>
            {(Object.keys(NOMES_GRUPO) as GrupoMuscular[]).map((g) => (
              <option key={g} value={g}>
                {NOMES_GRUPO[g]}
              </option>
            ))}
          </Selecao>
          <Campo id="ex-eq" rotulo="Equipamento" value={novo.equipamento ?? ''} onChange={(e) => setNovo({ ...novo, equipamento: e.target.value })} />
          <Selecao
            id="ex-desenho"
            rotulo="Desenho da execução"
            value={novo.ilustracao ?? ''}
            onChange={(e) => setNovo({ ...novo, ilustracao: e.target.value || null })}
          >
            <option value="">Escolher pelo nome</option>
            {DESENHOS_DISPONIVEIS.map((d) => (
              <option key={d} value={d}>
                {DESENHOS[d].titulo.split(':')[0]}
              </option>
            ))}
          </Selecao>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Ilustracao nome={novo.ilustracao} tamanho={110} />
            <p className="text-sm text-grafite-600">{tituloDoDesenho(novo.ilustracao)}</p>
          </div>
          <div className="sm:col-span-2">
            <Campo id="ex-instr" rotulo="Como executar" value={novo.instrucoes ?? ''} onChange={(e) => setNovo({ ...novo, instrucoes: e.target.value })} />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5 accent-brand" checked={novo.ativo ?? true} onChange={(e) => setNovo({ ...novo, ativo: e.target.checked })} />
            Ativo
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Botao type="submit" carregando={ocupado}>
              Salvar
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setNovo(null)}>
              Cancelar
            </Botao>
          </div>
        </form>
      )}

      <Cartao>
        <div className="mb-4 flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
            <label htmlFor="busca-ex" className="sr-only">
              Buscar exercício
            </label>
            <input
              id="busca-ex"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar exercício"
              className="min-h-11 w-full rounded-xl border border-grafite-200 pl-10 pr-3 outline-none focus:border-brand"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => setGrupo('')} className={`rounded-full px-3 py-1 text-xs font-semibold ${!grupo ? 'bg-grafite text-white' : 'bg-grafite-100'}`}>
              Todos
            </button>
            {(Object.keys(NOMES_GRUPO) as GrupoMuscular[]).map((g) => (
              <button key={g} type="button" onClick={() => setGrupo(g)} className={`rounded-full px-3 py-1 text-xs font-semibold ${grupo === g ? 'bg-grafite text-white' : 'bg-grafite-100'}`}>
                {NOMES_GRUPO[g]}
              </button>
            ))}
          </div>
        </div>

        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : visiveis.length === 0 ? (
          <p className="text-sm text-grafite-600">
            {lista.length === 0 ? 'A biblioteca está vazia. Crie a biblioteca inicial com mais de 60 exercícios.' : 'Nada encontrado.'}
          </p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {visiveis.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button type="button" onClick={() => setAberto(aberto === e.id ? null : e.id)} aria-label={`Ver execução de ${e.nome}`}>
                    <Ilustracao nome={e.ilustracao} tamanho={64} titulo={`Execução de ${e.nome}`} />
                  </button>
                  <div className="min-w-0">
                  <p className="font-semibold">
                    {e.nome}
                    {!e.ativo && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativo</span>}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {NOMES_GRUPO[e.grupo]}
                    {e.equipamento && ` · ${e.equipamento}`}
                    {e.instrucoes && ` · ${e.instrucoes}`}
                  </p>
                  {e.video_path && <p className="text-xs font-semibold text-brand-dark">Tem vídeo da academia</p>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Botao variante="fantasma" onClick={() => setAberto(aberto === e.id ? null : e.id)}>
                    {aberto === e.id ? 'Fechar' : 'Execução'}
                  </Botao>
                  {tecnico && (
                  <>
                    <Botao variante="fantasma" onClick={() => setNovo(e)}>
                      Editar
                    </Botao>
                    <Botao variante="fantasma" aria-label={`Apagar ${e.nome}`} onClick={() => void remover(e)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Botao>
                  </>
                  )}
                </div>
                {aberto === e.id && (
                  <div className="w-full border-t border-grafite-200 pt-3">
                    <div className="flex flex-wrap items-start gap-4">
                      <Ilustracao nome={e.ilustracao} tamanho={160} titulo={`Execução de ${e.nome}`} />
                      <div className="min-w-56 flex-1">
                        <p className="mb-2 text-sm font-semibold">{tituloDoDesenho(e.ilustracao)}</p>
                        <VideoExercicio exercicio={e} podeEnviar={tecnico} aoMudar={() => void carregar()} />
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
