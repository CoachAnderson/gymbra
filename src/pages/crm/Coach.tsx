import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { ItemRoteiro } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Coach() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gere = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [itens, setItens] = useState<ItemRoteiro[] | null>(null);
  const [novo, setNovo] = useState<{ tipo: 'pergunta' | 'objecao'; titulo: string; texto: string } | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('roteiro_vendas').select('*').eq('academia_id', academiaId).order('tipo').order('ordem');
    setItens((data as ItemRoteiro[]) ?? []);
    setNovo(null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criarRoteiro() {
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('semear_roteiro', { p_academia: academiaId });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    const n = novo!;
    setOcupado(true);
    const ordem = Math.max(0, ...(itens ?? []).filter((i) => i.tipo === n.tipo).map((i) => i.ordem)) + 1;
    const { error } = await supabase.from('roteiro_vendas').insert({ academia_id: academiaId, tipo: n.tipo, titulo: n.titulo.trim(), texto: n.texto.trim(), ordem });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  async function remover(i: ItemRoteiro) {
    if (!window.confirm(`Apagar "${i.titulo}" do roteiro?`)) return;
    const { error } = await supabase.from('roteiro_vendas').delete().eq('id', i.id);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  const perguntas = (itens ?? []).filter((i) => i.tipo === 'pergunta');
  const objecoes = (itens ?? []).filter((i) => i.tipo === 'objecao');

  function Bloco({ titulo, descricao, lista }: { titulo: string; descricao: string; lista: ItemRoteiro[] }) {
    return (
      <Cartao titulo={titulo}>
        <p className="-mt-2 mb-3 text-sm text-grafite-600">{descricao}</p>
        {lista.length === 0 ? (
          <p className="text-sm text-grafite-600">Nada aqui ainda.</p>
        ) : (
          <ol className="divide-y divide-grafite-200">
            {lista.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">{i.titulo}</p>
                  <p className="text-sm text-grafite-600">{i.texto}</p>
                </div>
                {gere && (
                  <Botao variante="fantasma" aria-label={`Apagar ${i.titulo}`} onClick={() => void remover(i)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Botao>
                )}
              </li>
            ))}
          </ol>
        )}
      </Cartao>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Aviso>
        Este roteiro aparece ao lado do atendimento, na ficha de cada oportunidade. A ideia vem do livro: a venda começa na
        recepção e quem pergunta certo não precisa empurrar plano.
      </Aviso>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {itens !== null && itens.length === 0 ? (
        <Cartao>
          <p className="text-sm text-grafite-600">O roteiro ainda não foi criado.</p>
          {gere && (
            <Botao className="mt-3" carregando={ocupado} onClick={() => void criarRoteiro()}>
              Criar roteiro inicial
            </Botao>
          )}
        </Cartao>
      ) : (
        <>
          <Bloco titulo="Perguntas do atendimento" descricao="Na ordem em que fazem sentido na conversa." lista={perguntas} />
          <Bloco titulo="Respostas para as objeções" descricao="O que dizer quando a pessoa trava." lista={objecoes} />
          {gere && (
            <Cartao titulo="Adicionar ao roteiro">
              {novo ? (
                <form onSubmit={adicionar} className="grid gap-3 sm:grid-cols-2">
                  <Selecao id="n-tipo" rotulo="Tipo" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as 'pergunta' | 'objecao' })}>
                    <option value="pergunta">Pergunta</option>
                    <option value="objecao">Objeção</option>
                  </Selecao>
                  <Campo
                    id="n-titulo"
                    rotulo={novo.tipo === 'pergunta' ? 'A pergunta' : 'O que a pessoa diz'}
                    required
                    value={novo.titulo}
                    onChange={(e) => setNovo({ ...novo, titulo: e.target.value })}
                  />
                  <div className="sm:col-span-2">
                    <Campo
                      id="n-texto"
                      rotulo={novo.tipo === 'pergunta' ? 'Por que perguntar isso' : 'Como responder'}
                      required
                      value={novo.texto}
                      onChange={(e) => setNovo({ ...novo, texto: e.target.value })}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <Botao type="submit" carregando={ocupado}>
                      Adicionar
                    </Botao>
                    <Botao type="button" variante="fantasma" onClick={() => setNovo(null)}>
                      Cancelar
                    </Botao>
                  </div>
                </form>
              ) : (
                <Botao variante="secundario" onClick={() => setNovo({ tipo: 'pergunta', titulo: '', texto: '' })}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Novo item
                </Botao>
              )}
            </Cartao>
          )}
        </>
      )}
    </div>
  );
}
