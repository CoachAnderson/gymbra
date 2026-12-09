import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_NIVEL, type ItemFicha, type ModeloTreino, type NivelTreino } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { EditorFicha, itensParaLinhas, type LinhaTreino } from '../../components/EditorFicha';

export function Modelos() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<ModeloTreino[] | null>(null);
  const [contagem, setContagem] = useState<Record<string, number>>({});
  const [editando, setEditando] = useState<Partial<ModeloTreino> | null>(null);
  const [linhas, setLinhas] = useState<LinhaTreino[]>([]);
  const [dias, setDias] = useState<string[]>(['A']);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [m, i] = await Promise.all([
      supabase.from('modelos_treino').select('*').eq('academia_id', academiaId).order('nome'),
      supabase.from('ficha_itens').select('modelo_id').eq('academia_id', academiaId).not('modelo_id', 'is', null),
    ]);
    setLista((m.data as ModeloTreino[]) ?? []);
    const c: Record<string, number> = {};
    for (const x of (i.data as { modelo_id: string }[]) ?? []) c[x.modelo_id] = (c[x.modelo_id] ?? 0) + 1;
    setContagem(c);
    setEditando(null);
    setLinhas([]);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function abrir(m: ModeloTreino) {
    const { data } = await supabase.from('ficha_itens').select('*').eq('modelo_id', m.id).order('dia').order('ordem');
    const itens = (data as ItemFicha[]) ?? [];
    setLinhas(itensParaLinhas(itens));
    setDias(m.dias.length ? m.dias : ['A']);
    setEditando(m);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const m = editando!;
    setOcupado(true);
    const campos = {
      nome: (m.nome ?? '').trim(),
      objetivo: m.objetivo?.trim() || null,
      nivel: m.nivel ?? 'iniciante',
      dias,
      observacoes: m.observacoes?.trim() || null,
      ativo: m.ativo ?? true,
    };
    let id = m.id;
    if (id) {
      const { error } = await supabase.from('modelos_treino').update(campos).eq('id', id);
      if (error) {
        setOcupado(false);
        return setErro(mensagemErro(error));
      }
    } else {
      const { data, error } = await supabase.from('modelos_treino').insert({ ...campos, academia_id: academiaId }).select('id').single();
      if (error) {
        setOcupado(false);
        return setErro(mensagemErro(error));
      }
      id = data.id as string;
    }
    await supabase.from('ficha_itens').delete().eq('modelo_id', id);
    if (linhas.length > 0) {
      const { error } = await supabase.from('ficha_itens').insert(
        linhas.map((l) => ({
          academia_id: academiaId, modelo_id: id, dia: l.dia, ordem: l.ordem, exercicio_id: l.exercicio,
          nome: l.nome, series: l.series, repeticoes: l.repeticoes || '12', carga: l.carga || null,
          descanso_seg: l.descanso ? Number(l.descanso) : null, observacao: l.observacao || null,
        })),
      );
      if (error) {
        setOcupado(false);
        return setErro(mensagemErro(error));
      }
    }
    setOcupado(false);
    await carregar();
  }

  async function remover(m: ModeloTreino) {
    if (!window.confirm(`Apagar o modelo ${m.nome}? As fichas já criadas a partir dele continuam valendo.`)) return;
    const { error } = await supabase.from('modelos_treino').delete().eq('id', m.id);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  if (editando) {
    return (
      <form onSubmit={salvar} className="flex flex-col gap-4">
        <Cartao titulo={editando.id ? 'Editar modelo' : 'Novo modelo'}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo id="m-nome" rotulo="Nome" required minLength={2} value={editando.nome ?? ''} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
            <Campo id="m-obj" rotulo="Para qual objetivo" value={editando.objetivo ?? ''} onChange={(e) => setEditando({ ...editando, objetivo: e.target.value })} />
            <Selecao id="m-nivel" rotulo="Nível" value={editando.nivel ?? 'iniciante'} onChange={(e) => setEditando({ ...editando, nivel: e.target.value as NivelTreino })}>
              {(Object.keys(NOMES_NIVEL) as NivelTreino[]).map((n) => (
                <option key={n} value={n}>
                  {NOMES_NIVEL[n]}
                </option>
              ))}
            </Selecao>
          </div>
          {erro && (
            <div className="mt-3">
              <Aviso tipo="erro">{erro}</Aviso>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Botao type="submit" carregando={ocupado}>
              Salvar modelo
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => void carregar()}>
              Cancelar
            </Botao>
          </div>
        </Cartao>
        <EditorFicha linhas={linhas} setLinhas={setLinhas} dias={dias} setDias={setDias} />
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-grafite-600">
          Fichas padrão da academia. O professor aplica em um clique e ajusta o que precisar para cada aluno.
        </p>
        {tecnico && (
          <Botao
            onClick={() => {
              setLinhas([]);
              setDias(['A']);
              setEditando({ nivel: 'iniciante', ativo: true });
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Novo modelo
          </Botao>
        )}
      </div>

      <Cartao>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">
            Nenhum modelo ainda. Monte um treino de iniciante AB e outro de intermediário ABC: dá conta da maioria dos
            alunos novos e economiza o tempo do professor.
          </p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {m.nome}
                    {!m.ativo && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativo</span>}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {NOMES_NIVEL[m.nivel]} · {m.dias.join(', ')} · {contagem[m.id] ?? 0} exercícios
                    {m.objetivo && ` · ${m.objetivo}`}
                  </p>
                </div>
                {tecnico && (
                  <div className="flex gap-2">
                    <Botao variante="secundario" onClick={() => void abrir(m)}>
                      Abrir
                    </Botao>
                    <Botao variante="fantasma" aria-label={`Apagar ${m.nome}`} onClick={() => void remover(m)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Botao>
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
