import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, MonitorPlay, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import type { Anunciante, Anuncio, FormaPagamento, Tela } from '../lib/tipos';
import { dataCurta, mensagemErro, reais } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../components/ui';

export function Tv() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const atende = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [telas, setTelas] = useState<Tela[]>([]);
  const [anuncios, setAnuncios] = useState<Anuncio[]>([]);
  const [anunciantes, setAnunciantes] = useState<Anunciante[]>([]);
  const [nomeTela, setNomeTela] = useState('');
  const [novoAnuncio, setNovoAnuncio] = useState<Partial<Anuncio> | null>(null);
  const [novoAnunciante, setNovoAnunciante] = useState<Partial<Anunciante> | null>(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: t }, { data: a }, { data: an }] = await Promise.all([
      supabase.from('telas').select('*').eq('academia_id', academiaId).order('nome'),
      supabase.from('anuncios').select('*').eq('academia_id', academiaId).order('criado_em', { ascending: false }),
      supabase.from('anunciantes').select('*').eq('academia_id', academiaId).order('nome'),
    ]);
    setTelas((t as Tela[]) ?? []);
    setAnuncios((a as Anuncio[]) ?? []);
    setAnunciantes((an as Anunciante[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criarTela(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const { error } = await supabase.rpc('criar_tela', { p_academia: academiaId, p_nome: nomeTela.trim() });
    if (error) return setErro(mensagemErro(error));
    setNomeTela('');
    void carregar();
  }

  async function salvarAnuncio(e: FormEvent) {
    e.preventDefault();
    if (!novoAnuncio) return;
    setErro('');
    const corpo = {
      academia_id: academiaId,
      anunciante_id: novoAnuncio.anunciante_id || null,
      titulo: (novoAnuncio.titulo ?? '').trim(),
      texto: novoAnuncio.texto?.trim() || null,
      inicio: novoAnuncio.inicio || new Date().toISOString().slice(0, 10),
      fim: novoAnuncio.fim || null,
      segundos: Number(novoAnuncio.segundos ?? 10),
    };
    const { error } = novoAnuncio.id
      ? await supabase.from('anuncios').update(corpo).eq('id', novoAnuncio.id)
      : await supabase.from('anuncios').insert(corpo);
    if (error) return setErro(mensagemErro(error));
    setNovoAnuncio(null);
    void carregar();
  }

  async function salvarAnunciante(e: FormEvent) {
    e.preventDefault();
    if (!novoAnunciante) return;
    setErro('');
    const corpo = {
      academia_id: academiaId,
      nome: (novoAnunciante.nome ?? '').trim(),
      contato: novoAnunciante.contato?.trim() || null,
      telefone: novoAnunciante.telefone?.trim() || null,
      valor_mensal: Number(novoAnunciante.valor_mensal ?? 0),
      dia_vencimento: novoAnunciante.dia_vencimento ? Number(novoAnunciante.dia_vencimento) : null,
    };
    const { error } = novoAnunciante.id
      ? await supabase.from('anunciantes').update(corpo).eq('id', novoAnunciante.id)
      : await supabase.from('anunciantes').insert(corpo);
    if (error) return setErro(mensagemErro(error));
    setNovoAnunciante(null);
    void carregar();
  }

  async function receber(a: Anunciante) {
    const valor = window.prompt(`Quanto ${a.nome} está pagando?`, String(a.valor_mensal));
    if (!valor) return;
    const forma = window.prompt('Forma: pix, dinheiro, cartao_debito, cartao_credito, transferencia', 'pix');
    if (!forma) return;
    const competencia = window.prompt('Referente a (ex.: dezembro/2026)') ?? '';
    const { error } = await supabase.rpc('receber_anunciante', {
      p_anunciante: a.id,
      p_valor: Number(valor.replace(',', '.')),
      p_forma: forma as FormaPagamento,
      p_competencia: competencia,
    });
    if (error) return setErro(mensagemErro(error));
    window.alert('Lançado no caixa, na categoria Anúncios.');
  }

  async function apagar(tabela: 'anuncios' | 'anunciantes' | 'telas', id: string, nome: string) {
    if (!window.confirm(`Apagar ${nome}?`)) return;
    const { error } = await supabase.from(tabela).delete().eq('id', id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <>
      <Cabecalho titulo="TV da academia" descricao="A tela da parede com a grade do dia, o mural e os anúncios que pagam a conta." />

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="flex flex-col gap-4">
        <Cartao titulo="Telas">
          {gestao && (
            <form onSubmit={criarTela} className="mb-3 flex flex-wrap items-end gap-2">
              <Campo id="tela-nome" rotulo="Nome da tela" value={nomeTela} onChange={(e) => setNomeTela(e.target.value)} required minLength={2} />
              <Botao type="submit">
                <Plus className="h-4 w-4" aria-hidden="true" /> Criar tela
              </Botao>
            </form>
          )}
          {telas.length === 0 ? (
            <p className="text-sm text-grafite-600">
              Nenhuma tela ainda. Crie uma, abra o endereço na smart TV ou no computador ligado nela e deixe em tela cheia.
            </p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {telas.map((t) => {
                const url = `${window.location.origin}/tv/${t.token}`;
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold">{t.nome}</p>
                      <p className="truncate text-xs text-grafite-600">{url}</p>
                      <p className="text-xs text-grafite-600">
                        {t.ultimo_contato ? `Ligada pela última vez em ${dataCurta(t.ultimo_contato.slice(0, 10))}` : 'Ainda não foi aberta'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Botao
                        variante="secundario"
                        onClick={() => {
                          void navigator.clipboard.writeText(url);
                          setCopiado(t.id);
                          setTimeout(() => setCopiado(''), 2000);
                        }}
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === t.id ? 'Copiado!' : 'Copiar link'}
                      </Botao>
                      <a
                        href={`/tv/${t.token}`}
                        target="_blank"
                        rel="noopener"
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-grafite-700 hover:bg-grafite-100"
                      >
                        <MonitorPlay className="h-4 w-4" aria-hidden="true" /> Abrir
                      </a>
                      {gestao && (
                        <Botao variante="fantasma" aria-label={`Apagar ${t.nome}`} onClick={() => void apagar('telas', t.id, t.nome)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>

        <Cartao
          titulo="Anúncios no ar"
          acao={
            atende && (
              <Botao variante="secundario" onClick={() => setNovoAnuncio({ segundos: 10 })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Novo anúncio
              </Botao>
            )
          }
        >
          {novoAnuncio && (
            <form onSubmit={salvarAnuncio} className="mb-3 grid gap-2 rounded-xl bg-grafite-50 p-3 sm:grid-cols-3">
              <Campo id="an-titulo" rotulo="Título" value={novoAnuncio.titulo ?? ''} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, titulo: e.target.value })} required />
              <Campo id="an-texto" rotulo="Texto" value={novoAnuncio.texto ?? ''} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, texto: e.target.value })} />
              <Selecao id="an-anunciante" rotulo="Anunciante" value={novoAnuncio.anunciante_id ?? ''} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, anunciante_id: e.target.value })}>
                <option value="">Da própria academia</option>
                {anunciantes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </Selecao>
              <Campo id="an-inicio" rotulo="Começa em" type="date" value={novoAnuncio.inicio ?? ''} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, inicio: e.target.value })} />
              <Campo id="an-fim" rotulo="Termina em" type="date" value={novoAnuncio.fim ?? ''} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, fim: e.target.value })} />
              <Campo id="an-seg" rotulo="Segundos na tela" type="number" min={3} max={120} value={String(novoAnuncio.segundos ?? 10)} onChange={(e) => setNovoAnuncio({ ...novoAnuncio, segundos: Number(e.target.value) })} />
              <div className="flex gap-2 sm:col-span-3">
                <Botao type="submit">Salvar</Botao>
                <Botao variante="fantasma" onClick={() => setNovoAnuncio(null)}>
                  Cancelar
                </Botao>
              </div>
            </form>
          )}
          {anuncios.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhum anúncio. A TV mostra a grade, o mural e os aniversariantes mesmo assim.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {anuncios.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold">{a.titulo}</p>
                    <p className="text-sm text-grafite-600">
                      {a.texto}
                      {a.texto && ' · '}
                      {a.segundos}s · de {dataCurta(a.inicio)}
                      {a.fim ? ` até ${dataCurta(a.fim)}` : ' em diante'}
                      {anunciantes.find((x) => x.id === a.anunciante_id) && ` · ${anunciantes.find((x) => x.id === a.anunciante_id)?.nome}`}
                    </p>
                  </div>
                  {atende && (
                    <div className="flex gap-2">
                      <Botao variante="fantasma" onClick={() => setNovoAnuncio(a)}>
                        Editar
                      </Botao>
                      <Botao variante="fantasma" aria-label={`Apagar ${a.titulo}`} onClick={() => void apagar('anuncios', a.id, a.titulo)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Botao>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        <Cartao
          titulo="Anunciantes"
          acao={
            gestao && (
              <Botao variante="secundario" onClick={() => setNovoAnunciante({ valor_mensal: 0 })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Novo anunciante
              </Botao>
            )
          }
        >
          <p className="mb-3 text-sm text-grafite-600">
            A tela da parede vira receita: vizinhos do bairro pagam para aparecer. O recebimento entra no caixa.
          </p>
          {novoAnunciante && (
            <form onSubmit={salvarAnunciante} className="mb-3 grid gap-2 rounded-xl bg-grafite-50 p-3 sm:grid-cols-3">
              <Campo id="anu-nome" rotulo="Nome" value={novoAnunciante.nome ?? ''} onChange={(e) => setNovoAnunciante({ ...novoAnunciante, nome: e.target.value })} required />
              <Campo id="anu-contato" rotulo="Quem fala" value={novoAnunciante.contato ?? ''} onChange={(e) => setNovoAnunciante({ ...novoAnunciante, contato: e.target.value })} />
              <Campo id="anu-tel" rotulo="Telefone" value={novoAnunciante.telefone ?? ''} onChange={(e) => setNovoAnunciante({ ...novoAnunciante, telefone: e.target.value })} />
              <Campo id="anu-valor" rotulo="Valor por mês" type="number" step="0.01" value={String(novoAnunciante.valor_mensal ?? 0)} onChange={(e) => setNovoAnunciante({ ...novoAnunciante, valor_mensal: Number(e.target.value) })} />
              <Selecao
                id="anu-venc"
                rotulo="Vencimento"
                value={String(novoAnunciante.dia_vencimento ?? '')}
                onChange={(e) => setNovoAnunciante({ ...novoAnunciante, dia_vencimento: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">Sem dia fixo</option>
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    Dia {d}
                  </option>
                ))}
              </Selecao>
              <div className="flex gap-2 sm:col-span-3">
                <Botao type="submit">Salvar</Botao>
                <Botao variante="fantasma" onClick={() => setNovoAnunciante(null)}>
                  Cancelar
                </Botao>
              </div>
            </form>
          )}
          {anunciantes.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhum anunciante ainda.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {anunciantes.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold">{a.nome}</p>
                    <p className="text-sm text-grafite-600">
                      {reais(a.valor_mensal)} por mês
                      {a.dia_vencimento && ` · vence dia ${a.dia_vencimento}`}
                      {a.telefone && ` · ${a.telefone}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {atende && (
                      <Botao variante="secundario" onClick={() => void receber(a)}>
                        Receber
                      </Botao>
                    )}
                    {gestao && (
                      <>
                        <Botao variante="fantasma" onClick={() => setNovoAnunciante(a)}>
                          Editar
                        </Botao>
                        <Botao variante="fantasma" aria-label={`Apagar ${a.nome}`} onClick={() => void apagar('anunciantes', a.id, a.nome)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </>
  );
}
