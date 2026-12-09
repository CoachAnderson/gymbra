import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, PackagePlus, Pencil, Plus, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  CATEGORIAS_PRODUTO, NOMES_AREA, NOMES_FORMA, NOMES_MOVIMENTO, UNIDADES_PRODUTO,
  type Area, type FormaPagamento, type MovimentoEstoque, type Produto,
} from '../../lib/tipos';
import { dataCurta, hojeISO, lerValor, mensagemErro, quantidade as qtdTexto, reais, somarDiasISO, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

const FORMAS: FormaPagamento[] = ['pix', 'transferencia', 'boleto', 'dinheiro', 'cartao_debito', 'cartao_credito'];

type Rascunho = {
  id?: string;
  nome: string;
  categoria: string;
  codigo_barras: string;
  unidade: string;
  preco_venda: string;
  estoque_minimo: string;
  controla_estoque: boolean;
  centro_custo: Area | '';
  ativo: boolean;
  descricao: string;
};

const NOVO: Rascunho = {
  nome: '', categoria: 'Suplementos', codigo_barras: '', unidade: 'un', preco_venda: '', estoque_minimo: '0',
  controla_estoque: true, centro_custo: '', ativo: true, descricao: '',
};

function FormProduto({ inicial, aoSalvar, aoCancelar }: { inicial: Rascunho; aoSalvar: () => void; aoCancelar: () => void }) {
  const { atual } = useSessao();
  const [r, setR] = useState(inicial);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const preco = lerValor(r.preco_venda);
    if (!(preco >= 0)) return setErro('Preço inválido.');
    if (r.codigo_barras && !/^[0-9]{6,20}$/.test(r.codigo_barras.trim())) return setErro('O código de barras deve ter de 6 a 20 números.');
    setErro('');
    setSalvando(true);
    const campos = {
      nome: r.nome.trim(),
      descricao: r.descricao.trim() || null,
      categoria: r.categoria.trim(),
      codigo_barras: r.codigo_barras.trim() || null,
      unidade: r.unidade,
      preco_venda: preco,
      estoque_minimo: r.controla_estoque ? lerValor(r.estoque_minimo) || 0 : 0,
      controla_estoque: r.controla_estoque,
      centro_custo: r.centro_custo || null,
      ativo: r.ativo,
    };
    const { error } = r.id
      ? await supabase.from('produtos').update(campos).eq('id', r.id)
      : await supabase.from('produtos').insert({ ...campos, academia_id: atual!.academia.id });
    setSalvando(false);
    if (error) {
      return setErro(/produtos_codigo_unico/.test(error.message) ? 'Já existe um produto com este código de barras.' : mensagemErro(error));
    }
    aoSalvar();
  }

  return (
    <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Campo id="p-nome" rotulo="Nome do produto" required minLength={2} value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="p-cat" className="text-sm font-semibold">
          Categoria
        </label>
        <input
          id="p-cat"
          list="p-cats"
          required
          value={r.categoria}
          onChange={(e) => setR({ ...r, categoria: e.target.value })}
          className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 outline-none focus:border-brand"
        />
        <datalist id="p-cats">
          {CATEGORIAS_PRODUTO.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <Campo
        id="p-codigo"
        rotulo="Código de barras"
        inputMode="numeric"
        dica="Para passar no leitor. Opcional."
        value={r.codigo_barras}
        onChange={(e) => setR({ ...r, codigo_barras: e.target.value.replace(/\D/g, '') })}
      />
      <Campo id="p-preco" rotulo="Preço de venda (R$)" inputMode="decimal" required value={r.preco_venda} onChange={(e) => setR({ ...r, preco_venda: e.target.value })} />
      <Selecao id="p-unid" rotulo="Unidade" value={r.unidade} onChange={(e) => setR({ ...r, unidade: e.target.value })}>
        {UNIDADES_PRODUTO.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </Selecao>
      <Selecao id="p-centro" rotulo="Centro de custo" value={r.centro_custo} onChange={(e) => setR({ ...r, centro_custo: e.target.value as Area | '' })}>
        <option value="">Geral / administrativo</option>
        {(Object.keys(NOMES_AREA) as Area[]).map((a) => (
          <option key={a} value={a}>
            {NOMES_AREA[a]}
          </option>
        ))}
      </Selecao>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={r.controla_estoque} onChange={(e) => setR({ ...r, controla_estoque: e.target.checked })} />
        Controla estoque
      </label>
      {r.controla_estoque && (
        <Campo id="p-min" rotulo="Avisar quando o estoque chegar a" inputMode="decimal" value={r.estoque_minimo} onChange={(e) => setR({ ...r, estoque_minimo: e.target.value })} />
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={r.ativo} onChange={(e) => setR({ ...r, ativo: e.target.checked })} />
        Produto ativo (aparece na venda)
      </label>
      {!r.id && <p className="text-xs text-grafite-600 sm:col-span-2">O estoque entra depois, pelo botão “Entrada”, com o custo da compra.</p>}
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Salvar produto
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function Entrada({ p, aoConcluir, aoCancelar }: { p: Produto; aoConcluir: () => void; aoCancelar: () => void }) {
  const [qtd, setQtd] = useState('');
  const [custo, setCusto] = useState(p.custo_medio > 0 ? valorParaCampo(Number(p.custo_medio)) : '');
  const [pagamento, setPagamento] = useState<'nenhum' | 'caixa' | 'conta'>('nenhum');
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [fornecedor, setFornecedor] = useState('');
  const [venc, setVenc] = useState(somarDiasISO(hojeISO(), 15));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const q = lerValor(qtd) || 0;
  const c = lerValor(custo) || 0;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!(q > 0)) return setErro('Quantidade inválida.');
    if (!(c >= 0)) return setErro('Custo inválido.');
    setErro('');
    setSalvando(true);
    const { error } = await supabase.rpc('entrada_estoque', {
      p_produto: p.id, p_quantidade: q, p_custo_unitario: c, p_pagamento: pagamento,
      p_forma: pagamento === 'caixa' ? forma : null, p_fornecedor: fornecedor.trim() || null,
      p_vencimento: pagamento === 'conta' ? venc : null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoConcluir();
  }

  return (
    <form onSubmit={salvar} className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
      <Campo id={`e-qtd-${p.id}`} rotulo={`Quantidade (${p.unidade})`} inputMode="decimal" required value={qtd} onChange={(e) => setQtd(e.target.value)} />
      <Campo
        id={`e-custo-${p.id}`}
        rotulo="Custo por unidade (R$)"
        inputMode="decimal"
        required
        dica={p.custo_medio > 0 ? `Custo médio atual: ${reais(p.custo_medio)}` : 'Quanto você pagou por unidade.'}
        value={custo}
        onChange={(e) => setCusto(e.target.value)}
      />
      <Campo id={`e-forn-${p.id}`} rotulo="Fornecedor" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
      <Selecao id={`e-pag-${p.id}`} rotulo="Registrar a compra" value={pagamento} onChange={(e) => setPagamento(e.target.value as typeof pagamento)}>
        <option value="nenhum">Só o estoque</option>
        <option value="caixa">Já paguei (sai do caixa)</option>
        <option value="conta">A pagar (vira conta)</option>
      </Selecao>
      {pagamento === 'caixa' && (
        <Selecao id={`e-forma-${p.id}`} rotulo="Forma" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
          {FORMAS.map((f) => (
            <option key={f} value={f}>
              {NOMES_FORMA[f]}
            </option>
          ))}
        </Selecao>
      )}
      {pagamento === 'conta' && <Campo id={`e-venc-${p.id}`} rotulo="Vencimento" type="date" value={venc} onChange={(e) => setVenc(e.target.value)} />}
      {q > 0 && c >= 0 && <p className="self-end text-sm text-grafite-600 sm:col-span-2">Total da compra: {reais(q * c)}</p>}
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Dar entrada
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Voltar
        </Botao>
      </div>
    </form>
  );
}

function Ajuste({ p, aoConcluir, aoCancelar }: { p: Produto; aoConcluir: () => void; aoCancelar: () => void }) {
  const [saldo, setSaldo] = useState(qtdTexto(p.estoque));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const s = lerValor(saldo);
        if (!(s >= 0)) return setErro('Saldo inválido.');
        setSalvando(true);
        const { error } = await supabase.rpc('ajustar_estoque', { p_produto: p.id, p_novo_saldo: s, p_motivo: motivo });
        setSalvando(false);
        if (error) return setErro(mensagemErro(error));
        aoConcluir();
      }}
      className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2"
    >
      <Campo id={`a-saldo-${p.id}`} rotulo={`Quantidade contada (${p.unidade})`} inputMode="decimal" required dica={`Sistema: ${qtdTexto(p.estoque)}`} value={saldo} onChange={(e) => setSaldo(e.target.value)} />
      <Campo id={`a-mot-${p.id}`} rotulo="Motivo" required minLength={3} placeholder="Contagem do mês, quebra, vencido…" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Ajustar estoque
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Voltar
        </Botao>
      </div>
    </form>
  );
}

function Historico({ p }: { p: Produto }) {
  const [movs, setMovs] = useState<MovimentoEstoque[] | null>(null);
  useEffect(() => {
    supabase
      .from('movimentos_estoque')
      .select('*')
      .eq('produto_id', p.id)
      .order('criado_em', { ascending: false })
      .limit(20)
      .then(({ data }) => setMovs((data as MovimentoEstoque[]) ?? []));
  }, [p.id]);
  if (movs === null) return <p className="mt-3 text-sm text-grafite-600">Carregando…</p>;
  if (movs.length === 0) return <p className="mt-3 text-sm text-grafite-600">Sem movimentações.</p>;
  return (
    <ul className="mt-3 divide-y divide-grafite-200 rounded-xl bg-grafite-100 px-3">
      {movs.map((m) => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>
            <strong>{NOMES_MOVIMENTO[m.tipo]}</strong> · {dataCurta(m.criado_em.slice(0, 10))}
            {m.motivo && <span className="text-grafite-600"> · {m.motivo}</span>}
          </span>
          <span className={m.quantidade >= 0 ? 'font-semibold text-green-800' : 'font-semibold text-red-700'}>
            {m.quantidade >= 0 ? '+' : '−'}
            {qtdTexto(Math.abs(m.quantidade))} <span className="font-normal text-grafite-600">(fica {qtdTexto(m.saldo_depois)})</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Produtos() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gere = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [busca, setBusca] = useState('');
  const [soBaixo, setSoBaixo] = useState(false);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [painel, setPainel] = useState<{ tipo: 'entrada' | 'ajuste' | 'historico'; id: string } | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('produtos').select('*').eq('academia_id', academiaId).order('ativo', { ascending: false }).order('nome');
    setProdutos((data as Produto[]) ?? []);
    setPainel(null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const baixo = (p: Produto) => p.ativo && p.controla_estoque && Number(p.estoque) <= Number(p.estoque_minimo);
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (produtos ?? []).filter(
      (p) => (!soBaixo || baixo(p)) && (!t || p.nome.toLowerCase().includes(t) || p.categoria.toLowerCase().includes(t) || (p.codigo_barras ?? '').includes(t)),
    );
  }, [produtos, busca, soBaixo]);
  const nBaixo = (produtos ?? []).filter(baixo).length;
  const valorEstoque = (produtos ?? []).reduce((s, p) => s + (p.controla_estoque ? Number(p.estoque) * Number(p.custo_medio) : 0), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-grafite-600">
          {produtos?.length ?? 0} produtos · estoque vale <strong className="text-grafite">{reais(valorEstoque)}</strong>
        </p>
        {gere && !editando && (
          <Botao onClick={() => setEditando(NOVO)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Novo produto
          </Botao>
        )}
      </div>

      {nBaixo > 0 && (
        <button type="button" onClick={() => setSoBaixo(!soBaixo)} className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 hover:bg-amber-100">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            {nBaixo} {nBaixo === 1 ? 'produto está' : 'produtos estão'} no estoque mínimo. {soBaixo ? 'Mostrar todos.' : 'Ver quais.'}
          </span>
        </button>
      )}

      {editando && (
        <FormProduto
          inicial={editando}
          aoCancelar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            void carregar();
          }}
        />
      )}

      <Cartao>
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-grafite-400" aria-hidden="true" />
          <label htmlFor="busca-prod" className="sr-only">
            Buscar produto
          </label>
          <input
            id="busca-prod"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome, categoria ou código"
            className="min-h-11 w-full rounded-xl border border-grafite-200 pl-10 pr-3 outline-none focus:border-brand"
          />
        </div>
        {produtos === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">{produtos.length === 0 ? 'Nenhum produto cadastrado ainda.' : 'Nada encontrado.'}</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {p.nome}
                      {!p.ativo && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativo</span>}
                      {baixo(p) && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Estoque baixo</span>}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {p.categoria} · {reais(p.preco_venda)}
                      {p.controla_estoque
                        ? ` · ${qtdTexto(p.estoque)} ${p.unidade} em estoque${p.custo_medio > 0 ? ` · custo ${reais(p.custo_medio)}` : ''}`
                        : ' · sem controle de estoque'}
                    </p>
                    {p.controla_estoque && p.custo_medio > 0 && (
                      <p className="text-xs text-grafite-600">
                        Margem de {reais(p.preco_venda - p.custo_medio)} por {p.unidade}
                        {p.preco_venda > 0 && ` (${(((p.preco_venda - p.custo_medio) / p.preco_venda) * 100).toFixed(0)}%)`}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {gere && p.controla_estoque && (
                      <Botao variante="secundario" onClick={() => setPainel(painel?.id === p.id && painel.tipo === 'entrada' ? null : { tipo: 'entrada', id: p.id })}>
                        <PackagePlus className="h-4 w-4" aria-hidden="true" /> Entrada
                      </Botao>
                    )}
                    {gere && p.controla_estoque && (
                      <Botao variante="fantasma" onClick={() => setPainel(painel?.id === p.id && painel.tipo === 'ajuste' ? null : { tipo: 'ajuste', id: p.id })}>
                        Ajustar
                      </Botao>
                    )}
                    <Botao variante="fantasma" onClick={() => setPainel(painel?.id === p.id && painel.tipo === 'historico' ? null : { tipo: 'historico', id: p.id })}>
                      Histórico
                    </Botao>
                    {gere && (
                      <Botao
                        variante="fantasma"
                        aria-label={`Editar ${p.nome}`}
                        onClick={() =>
                          setEditando({
                            id: p.id,
                            nome: p.nome,
                            categoria: p.categoria,
                            codigo_barras: p.codigo_barras ?? '',
                            unidade: p.unidade,
                            preco_venda: valorParaCampo(Number(p.preco_venda)),
                            estoque_minimo: qtdTexto(p.estoque_minimo),
                            controla_estoque: p.controla_estoque,
                            centro_custo: p.centro_custo ?? '',
                            ativo: p.ativo,
                            descricao: p.descricao ?? '',
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                      </Botao>
                    )}
                  </div>
                </div>
                {painel?.id === p.id && painel.tipo === 'entrada' && <Entrada p={p} aoCancelar={() => setPainel(null)} aoConcluir={() => void carregar()} />}
                {painel?.id === p.id && painel.tipo === 'ajuste' && <Ajuste p={p} aoCancelar={() => setPainel(null)} aoConcluir={() => void carregar()} />}
                {painel?.id === p.id && painel.tipo === 'historico' && <Historico p={p} />}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
