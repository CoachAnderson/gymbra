import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Barcode, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  NOMES_FORMA, type AlunoLista, type FormaPagamento, type ItemCarrinho, type Produto,
} from '../../lib/tipos';
import { hojeISO, lerValor, mensagemErro, quantidade as qtdTexto, reais, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

const FORMAS: FormaPagamento[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito'];

export function Pdv() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [params, setParams] = useSearchParams();
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [alunos, setAlunos] = useState<AlunoLista[]>([]);
  const [busca, setBusca] = useState('');
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [desconto, setDesconto] = useState('0');
  const [forma, setForma] = useState<FormaPagamento | 'conta'>('dinheiro');
  const [alunoId, setAlunoId] = useState(params.get('aluno') ?? '');
  const [cliente, setCliente] = useState('');
  const [vencimento, setVencimento] = useState(somarDiasISO(hojeISO(), 7));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [ultima, setUltima] = useState<{ numero: number; total: number; troco: number | null } | null>(null);
  const [recebido, setRecebido] = useState('');
  const campoBusca = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const [p, a] = await Promise.all([
      supabase.from('produtos').select('*').eq('academia_id', academiaId).eq('ativo', true).order('nome'),
      supabase.from('v_alunos').select('id, nome, telefone, situacao, unidade_id').eq('academia_id', academiaId).order('nome'),
    ]);
    setProdutos((p.data as Produto[]) ?? []);
    setAlunos((a.data as AlunoLista[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const encontrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return (produtos ?? []).slice(0, 12);
    return (produtos ?? []).filter((p) => p.nome.toLowerCase().includes(t) || (p.codigo_barras ?? '').includes(t) || p.categoria.toLowerCase().includes(t)).slice(0, 20);
  }, [produtos, busca]);

  function adicionar(p: Produto) {
    setErro('');
    setUltima(null);
    setCarrinho((c) => {
      const i = c.findIndex((x) => x.produto.id === p.id);
      if (i < 0) return [...c, { produto: p, quantidade: 1, preco: p.preco_venda }];
      const novo = [...c];
      novo[i] = { ...novo[i], quantidade: novo[i].quantidade + 1 };
      return novo;
    });
    setBusca('');
    campoBusca.current?.focus();
  }

  function mudarQtd(id: string, delta: number) {
    setCarrinho((c) => c.flatMap((x) => (x.produto.id === id ? (x.quantidade + delta <= 0 ? [] : [{ ...x, quantidade: Number((x.quantidade + delta).toFixed(3)) }]) : [x])));
  }

  function buscarCodigo(e: FormEvent) {
    e.preventDefault();
    const t = busca.trim();
    if (!t) return;
    const porCodigo = (produtos ?? []).find((p) => p.codigo_barras === t);
    if (porCodigo) return adicionar(porCodigo);
    if (encontrados.length === 1) return adicionar(encontrados[0]);
  }

  const subtotal = carrinho.reduce((s, i) => s + i.quantidade * i.preco, 0);
  const desc = lerValor(desconto) || 0;
  const total = Math.max(0, subtotal - desc);
  const aluno = alunos.find((a) => a.id === alunoId);
  const troco = forma === 'dinheiro' && lerValor(recebido) > 0 ? lerValor(recebido) - total : null;

  async function finalizar() {
    if (carrinho.length === 0) return setErro('Adicione um produto à venda.');
    if (desc > subtotal) return setErro('O desconto é maior que a venda.');
    if (forma === 'conta' && !alunoId) return setErro('Para lançar na conta, escolha o aluno.');
    const semEstoque = carrinho.find((i) => i.produto.controla_estoque && i.quantidade > i.produto.estoque);
    if (semEstoque) return setErro(`Estoque insuficiente de ${semEstoque.produto.nome}: há ${qtdTexto(semEstoque.produto.estoque)} ${semEstoque.produto.unidade}.`);
    setErro('');
    setSalvando(true);
    const { data, error } = await supabase.rpc('registrar_venda', {
      p_itens: carrinho.map((i) => ({ produto: i.produto.id, quantidade: i.quantidade, preco: i.preco })),
      p_forma: forma === 'conta' ? null : forma,
      p_aluno: alunoId || null,
      p_desconto: desc,
      p_vencimento: forma === 'conta' ? vencimento : null,
      p_cliente: alunoId ? null : cliente.trim() || null,
      p_unidade: aluno?.unidade_id ?? null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    const { data: v } = await supabase.from('vendas').select('numero, total').eq('id', data as string).single();
    setUltima({ numero: (v?.numero as number) ?? 0, total: (v?.total as number) ?? total, troco: forma === 'dinheiro' ? troco : null });
    setCarrinho([]);
    setDesconto('0');
    setRecebido('');
    setCliente('');
    setAlunoId('');
    if (params.get('aluno')) setParams({}, { replace: true });
    await carregar();
    campoBusca.current?.focus();
  }

  if (!podeGravar) return <Aviso tipo="erro">A conta está em modo somente leitura: não é possível vender.</Aviso>;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Cartao titulo="Produtos">
        <form onSubmit={buscarCodigo} className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
          <label htmlFor="pdv-busca" className="sr-only">
            Buscar produto ou passar o código de barras
          </label>
          <input
            id="pdv-busca"
            ref={campoBusca}
            type="search"
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, categoria ou código de barras"
            className="min-h-11 w-full rounded-xl border border-grafite-200 pl-10 pr-3 outline-none focus:border-brand"
          />
        </form>
        {produtos === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : produtos.length === 0 ? (
          <p className="text-sm text-grafite-600">
            Nenhum produto cadastrado.{' '}
            <Link to="/app/loja/produtos" className="font-semibold text-brand-dark underline">
              Cadastre o primeiro
            </Link>
            .
          </p>
        ) : encontrados.length === 0 ? (
          <p className="text-sm text-grafite-600">Nada encontrado para essa busca.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {encontrados.map((p) => {
              const acabou = p.controla_estoque && p.estoque <= 0;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={acabou}
                    onClick={() => adicionar(p)}
                    className="flex min-h-16 w-full flex-col items-start justify-center rounded-xl border border-grafite-200 bg-white px-3 py-2 text-left hover:border-brand disabled:opacity-50"
                  >
                    <span className="text-sm font-semibold">{p.nome}</span>
                    <span className="text-sm text-grafite-600">
                      {reais(p.preco_venda)}
                      {p.controla_estoque && ` · ${acabou ? 'sem estoque' : `${qtdTexto(p.estoque)} ${p.unidade}`}`}
                      {p.codigo_barras && (
                        <>
                          {' '}
                          · <Barcode className="inline h-3.5 w-3.5" aria-hidden="true" /> {p.codigo_barras}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      <div className={`flex flex-col gap-4 ${carrinho.length > 0 ? 'order-first lg:order-none' : ''}`}>
        <Cartao titulo={`Venda (${carrinho.length})`}>
          {ultima && (
            <div className="mb-3">
              <Aviso tipo="sucesso">
                Venda nº {ultima.numero} registrada: {reais(ultima.total)}.
                {ultima.troco !== null && ultima.troco >= 0 && <strong> Troco: {reais(ultima.troco)}.</strong>}
              </Aviso>
            </div>
          )}
          {carrinho.length === 0 ? (
            <p className="text-sm text-grafite-600">Toque nos produtos ao lado ou passe o código de barras.</p>
          ) : (
            <>
              <ul className="divide-y divide-grafite-200">
                {carrinho.map((i) => (
                  <li key={i.produto.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{i.produto.nome}</p>
                      <p className="text-xs text-grafite-600">
                        {qtdTexto(i.quantidade)} × {reais(i.preco)} = {reais(i.quantidade * i.preco)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" aria-label={`Menos um ${i.produto.nome}`} onClick={() => mudarQtd(i.produto.id, -1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-grafite-200 hover:bg-grafite-100">
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={`Mais um ${i.produto.nome}`} onClick={() => mudarQtd(i.produto.id, 1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-grafite-200 hover:bg-grafite-100">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={`Tirar ${i.produto.nome}`} onClick={() => setCarrinho((c) => c.filter((x) => x.produto.id !== i.produto.id))} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="w-32">
                  <Campo id="pdv-desc" rotulo="Desconto (R$)" inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
                </div>
                <p className="text-right">
                  <span className="block text-sm text-grafite-600">Total</span>
                  <span className="text-3xl font-extrabold">{reais(total)}</span>
                </p>
              </div>
            </>
          )}
        </Cartao>

        {carrinho.length > 0 && (
          <Cartao titulo="Pagamento">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Forma de pagamento">
                {[...FORMAS, 'conta' as const].map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={forma === f}
                    onClick={() => setForma(f)}
                    className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${forma === f ? 'border-brand bg-brand-soft' : 'border-grafite-200 bg-white hover:bg-grafite-100'}`}
                  >
                    {f === 'conta' ? 'Na conta do aluno' : NOMES_FORMA[f]}
                  </button>
                ))}
              </div>

              <Selecao id="pdv-aluno" rotulo={forma === 'conta' ? 'Aluno (obrigatório)' : 'Aluno (opcional)'} value={alunoId} onChange={(e) => setAlunoId(e.target.value)}>
                <option value="">{forma === 'conta' ? 'Escolha o aluno…' : 'Cliente avulso'}</option>
                {alunos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </Selecao>

              {forma === 'conta' ? (
                <Campo id="pdv-venc" rotulo="Vencimento da cobrança" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
              ) : (
                !alunoId && <Campo id="pdv-cliente" rotulo="Nome do cliente (opcional)" value={cliente} onChange={(e) => setCliente(e.target.value)} />
              )}

              {forma === 'dinheiro' && (
                <Campo
                  id="pdv-receb"
                  rotulo="Valor recebido (R$)"
                  inputMode="decimal"
                  value={recebido}
                  dica={troco !== null ? (troco >= 0 ? `Troco: ${reais(troco)}` : `Faltam ${reais(-troco)}`) : 'Opcional, para calcular o troco.'}
                  onChange={(e) => setRecebido(e.target.value)}
                />
              )}

              {erro && <Aviso tipo="erro">{erro}</Aviso>}

              <Botao carregando={salvando} onClick={() => void finalizar()}>
                {forma === 'conta' ? `Lançar ${reais(total)} na conta` : `Finalizar ${reais(total)}`}
              </Botao>
            </div>
          </Cartao>
        )}
        {carrinho.length === 0 && erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    </div>
  );
}
