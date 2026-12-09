import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { CATEGORIAS_DESPESA, NOMES_AREA, NOMES_CENTRO, NOMES_FORMA, type Area, type ContaPagar, type FormaPagamento } from '../../lib/tipos';
import { dataCurta, hojeISO, lerValor, mensagemErro, primeiroDiaDoMes, reais, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { SoGestao } from './FinanceiroLayout';

const FORMAS: FormaPagamento[] = ['pix', 'transferencia', 'boleto', 'dinheiro', 'cartao_debito', 'cartao_credito'];

function NovaConta({ aoSalvar, aoCancelar }: { aoSalvar: () => void; aoCancelar: () => void }) {
  const { atual } = useSessao();
  const [f, setF] = useState({ descricao: '', fornecedor: '', categoria: '', centro: '' as Area | '', vencimento: hojeISO(), valor: '', repetir: false, obs: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = lerValor(f.valor);
    if (!(v > 0)) return setErro('Valor inválido.');
    setSalvando(true);
    const { error } = await supabase.from('contas_pagar').insert({
      academia_id: atual!.academia.id,
      descricao: f.descricao.trim(),
      fornecedor: f.fornecedor.trim() || null,
      categoria: f.categoria.trim(),
      centro_custo: f.centro || null,
      vencimento: f.vencimento,
      valor: v,
      repetir_mensal: f.repetir,
      observacao: f.obs.trim() || null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoSalvar();
  }

  return (
    <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
      <Campo id="c-desc" rotulo="Descrição" required minLength={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
      <Campo id="c-forn" rotulo="Fornecedor" value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="c-cat" className="text-sm font-semibold">
          Categoria
        </label>
        <input
          id="c-cat"
          list="c-cats"
          required
          value={f.categoria}
          onChange={(e) => setF({ ...f, categoria: e.target.value })}
          className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 outline-none focus:border-brand"
        />
        <datalist id="c-cats">
          {CATEGORIAS_DESPESA.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <Selecao id="c-centro" rotulo="Centro de custo" value={f.centro} onChange={(e) => setF({ ...f, centro: e.target.value as Area | '' })}>
        <option value="">Geral / administrativo</option>
        {(Object.keys(NOMES_AREA) as Area[]).map((a) => (
          <option key={a} value={a}>
            {NOMES_AREA[a]}
          </option>
        ))}
      </Selecao>
      <Campo id="c-venc" rotulo="Vencimento" type="date" required value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} />
      <Campo id="c-valor" rotulo="Valor (R$)" inputMode="decimal" required value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold sm:col-span-2">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.checked })} />
        Conta fixa: ao pagar, cria a do mês seguinte
      </label>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Salvar conta
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function LinhaConta({ c, aoMudar }: { c: ContaPagar; aoMudar: () => void }) {
  const { podeGravar } = useSessao();
  const [pagando, setPagando] = useState(false);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [data, setData] = useState(hojeISO());
  const [valor, setValor] = useState(valorParaCampo(c.valor));
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const atrasada = c.status === 'aberta' && c.vencimento < hojeISO();

  async function rpc(nome: string, args: Record<string, unknown>) {
    setOcupado(true);
    const { error } = await supabase.rpc(nome, args);
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setPagando(false);
    aoMudar();
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {c.descricao}
            {c.repetir_mensal && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">fixa</span>}
          </p>
          <p className="text-sm text-grafite-600">
            {[c.fornecedor, c.categoria, NOMES_CENTRO[c.centro_custo ?? 'geral']].filter(Boolean).join(' · ')}
          </p>
          <p className="text-sm">
            {c.status === 'paga'
              ? `Paga em ${dataCurta(c.pago_em)} · ${reais(c.valor_pago)} · ${c.forma ? NOMES_FORMA[c.forma] : ''}`
              : `Vence ${dataCurta(c.vencimento)} · ${reais(c.valor)}`}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            c.status === 'paga' ? 'bg-green-50 text-green-800' : atrasada ? 'bg-red-50 text-red-800' : c.status === 'cancelada' ? 'bg-grafite-100 text-grafite-600' : 'bg-amber-50 text-amber-900'
          }`}
        >
          {c.status === 'paga' ? 'Paga' : c.status === 'cancelada' ? 'Cancelada' : atrasada ? 'Atrasada' : 'Em aberto'}
        </span>
      </div>
      {podeGravar && c.status === 'aberta' && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Botao onClick={() => setPagando(!pagando)}>Pagar</Botao>
          <Botao variante="fantasma" carregando={ocupado && !pagando} onClick={() => window.confirm('Cancelar esta conta?') && void rpc('cancelar_conta', { p_conta: c.id })}>
            Cancelar
          </Botao>
        </div>
      )}
      {podeGravar && c.status === 'paga' && (
        <div className="mt-2">
          <Botao variante="fantasma" onClick={() => window.confirm('Estornar o pagamento? A conta volta a ficar em aberto.') && void rpc('estornar_conta', { p_conta: c.id })}>
            Estornar
          </Botao>
        </div>
      )}
      {pagando && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = lerValor(valor);
            if (!(v > 0)) return setErro('Valor inválido.');
            void rpc('pagar_conta', { p_conta: c.id, p_forma: forma, p_data: data, p_valor: v });
          }}
          className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-3"
        >
          <Selecao id={`pf-${c.id}`} rotulo="Forma" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
            {FORMAS.map((x) => (
              <option key={x} value={x}>
                {NOMES_FORMA[x]}
              </option>
            ))}
          </Selecao>
          <Campo id={`pd-${c.id}`} rotulo="Data" type="date" max={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} />
          <Campo id={`pv-${c.id}`} rotulo="Valor pago (R$)" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          <div className="sm:col-span-3">
            <Botao type="submit" carregando={ocupado}>
              Confirmar pagamento
            </Botao>
          </div>
        </form>
      )}
      {erro && (
        <div className="mt-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
    </li>
  );
}

export function Contas() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [abertas, setAbertas] = useState<ContaPagar[]>([]);
  const [pagas, setPagas] = useState<ContaPagar[]>([]);
  const [nova, setNova] = useState(false);

  const carregar = useCallback(async () => {
    const [a, p] = await Promise.all([
      supabase.from('contas_pagar').select('*').eq('academia_id', academiaId).eq('status', 'aberta').order('vencimento'),
      supabase.from('contas_pagar').select('*').eq('academia_id', academiaId).eq('status', 'paga').gte('pago_em', primeiroDiaDoMes()).order('pago_em', { ascending: false }),
    ]);
    setAbertas((a.data as ContaPagar[]) ?? []);
    setPagas((p.data as ContaPagar[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const hoje = hojeISO();
  const atrasado = abertas.filter((c) => c.vencimento < hoje).reduce((s, c) => s + Number(c.valor), 0);
  const aPagar = abertas.reduce((s, c) => s + Number(c.valor), 0);

  return (
    <SoGestao>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-grafite-600">
            Em aberto: <strong className="text-grafite">{reais(aPagar)}</strong>
            {atrasado > 0 && (
              <>
                {' '}· atrasado: <strong className="text-red-700">{reais(atrasado)}</strong>
              </>
            )}
          </p>
          {podeGravar && !nova && (
            <Botao onClick={() => setNova(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova conta
            </Botao>
          )}
        </div>
        {nova && (
          <NovaConta
            aoCancelar={() => setNova(false)}
            aoSalvar={() => {
              setNova(false);
              void carregar();
            }}
          />
        )}
        <Cartao titulo={`Em aberto (${abertas.length})`}>
          {abertas.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhuma conta em aberto.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {abertas.map((c) => (
                <LinhaConta key={c.id} c={c} aoMudar={() => void carregar()} />
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao titulo={`Pagas neste mês (${pagas.length})`}>
          {pagas.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhuma conta paga neste mês.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {pagas.map((c) => (
                <LinhaConta key={c.id} c={c} aoMudar={() => void carregar()} />
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </SoGestao>
  );
}
