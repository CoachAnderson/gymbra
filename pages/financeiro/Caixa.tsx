import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  CATEGORIAS_DESPESA, CATEGORIAS_RECEITA, NOMES_AREA, NOMES_CENTRO, NOMES_FORMA,
  type Area, type FechamentoCaixa, type FormaPagamento, type Lancamento, type Unidade,
} from '../../lib/tipos';
import { dataCurta, hojeISO, lerValor, mensagemErro, reais, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

const FORMAS: FormaPagamento[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'transferencia', 'boleto'];

function NovoLancamento({ data, unidades, aoSalvar }: { data: string; unidades: Unidade[]; aoSalvar: () => void }) {
  const { atual } = useSessao();
  const gere = ['dono', 'coordenador'].includes(atual!.papel);
  const [tipo, setTipo] = useState<'entrada' | 'saida'>('entrada');
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState<FormaPagamento>('dinheiro');
  const [categoria, setCategoria] = useState('');
  const [centro, setCentro] = useState<Area | ''>('');
  const [descricao, setDescricao] = useState('');
  const [unidade, setUnidade] = useState(unidades.length === 1 ? unidades[0].id : '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = lerValor(valor);
    if (!(v > 0)) return setErro('Valor inválido.');
    setErro('');
    setSalvando(true);
    const { error } = await supabase.from('lancamentos').insert({
      academia_id: atual!.academia.id,
      unidade_id: unidade || null,
      data,
      tipo,
      valor: v,
      forma,
      categoria: categoria.trim(),
      centro_custo: centro || null,
      descricao: descricao.trim() || null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setValor('');
    setDescricao('');
    aoSalvar();
  }

  const categorias = tipo === 'entrada' ? CATEGORIAS_RECEITA : CATEGORIAS_DESPESA;
  return (
    <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
      <div className="flex gap-2 sm:col-span-2" role="group" aria-label="Tipo de lançamento">
        {(['entrada', 'saida'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tipo === t}
            disabled={t === 'saida' && !gere}
            onClick={() => setTipo(t)}
            className={`min-h-11 flex-1 rounded-xl border text-sm font-semibold disabled:opacity-50 ${
              tipo === t ? (t === 'entrada' ? 'border-green-700 bg-green-50 text-green-800' : 'border-red-700 bg-red-50 text-red-800') : 'border-grafite-200 bg-white'
            }`}
          >
            {t === 'entrada' ? 'Entrada' : 'Saída'}
          </button>
        ))}
      </div>
      {!gere && <p className="text-xs text-grafite-600 sm:col-span-2">Saídas de caixa são lançadas pelo dono ou pelo coordenador.</p>}
      <Campo id="l-valor" rotulo="Valor (R$)" inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} />
      <Selecao id="l-forma" rotulo="Forma" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
        {FORMAS.map((f) => (
          <option key={f} value={f}>
            {NOMES_FORMA[f]}
          </option>
        ))}
      </Selecao>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="l-cat" className="text-sm font-semibold">
          Categoria
        </label>
        <input
          id="l-cat"
          list="l-cats"
          required
          minLength={2}
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 outline-none focus:border-brand"
        />
        <datalist id="l-cats">
          {categorias.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <Selecao id="l-centro" rotulo="Centro de custo" value={centro} onChange={(e) => setCentro(e.target.value as Area | '')}>
        <option value="">Geral / administrativo</option>
        {(Object.keys(NOMES_AREA) as Area[]).map((a) => (
          <option key={a} value={a}>
            {NOMES_AREA[a]}
          </option>
        ))}
      </Selecao>
      {unidades.length > 1 && (
        <Selecao id="l-unid" rotulo="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)}>
          <option value="">—</option>
          {unidades.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </Selecao>
      )}
      <Campo id="l-desc" rotulo="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Lançar
        </Botao>
      </div>
    </form>
  );
}

function Fechamento({ data, resumoDinheiro, aoFechar }: { data: string; resumoDinheiro: number; aoFechar: () => void }) {
  const { atual, podeGravar } = useSessao();
  const [troco, setTroco] = useState('0');
  const [contado, setContado] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const esperado = (lerValor(troco) || 0) + resumoDinheiro;
  const c = lerValor(contado);

  async function fechar(e: FormEvent) {
    e.preventDefault();
    if (!(c >= 0)) return setErro('Informe o dinheiro contado na gaveta.');
    setSalvando(true);
    const { error } = await supabase.rpc('fechar_caixa', {
      p_academia: atual!.academia.id, p_data: data, p_troco_inicial: lerValor(troco) || 0, p_dinheiro_contado: c, p_obs: obs || null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoFechar();
  }

  if (!podeGravar) return null;
  return (
    <form onSubmit={fechar} className="grid gap-3 sm:grid-cols-2">
      <Campo id="f-troco" rotulo="Troco no início do dia (R$)" inputMode="decimal" value={troco} onChange={(e) => setTroco(e.target.value)} />
      <Campo id="f-contado" rotulo="Dinheiro contado na gaveta (R$)" inputMode="decimal" required value={contado} onChange={(e) => setContado(e.target.value)} />
      <div className="rounded-xl bg-grafite-100 p-3 text-sm sm:col-span-2">
        Esperado em dinheiro: <strong>{reais(esperado)}</strong>
        {c >= 0 && (
          <>
            {' '}· Diferença:{' '}
            <strong className={Math.abs(c - esperado) < 0.005 ? 'text-green-800' : 'text-red-700'}>{reais(c - esperado)}</strong>
          </>
        )}
      </div>
      <div className="sm:col-span-2">
        <Campo id="f-obs" rotulo="Observação" value={obs} onChange={(e) => setObs(e.target.value)} />
      </div>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Fechar o caixa de {dataCurta(data)}
        </Botao>
      </div>
    </form>
  );
}

export function Caixa() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gere = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [data, setData] = useState(hojeISO());
  const [lancs, setLancs] = useState<Lancamento[]>([]);
  const [resumo, setResumo] = useState<{ forma: FormaPagamento; entradas: number; saidas: number }[]>([]);
  const [fechamento, setFechamento] = useState<FechamentoCaixa | null | undefined>(undefined);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [l, r, f] = await Promise.all([
      supabase.from('lancamentos').select('*').eq('academia_id', academiaId).eq('data', data).order('criado_em'),
      supabase.rpc('resumo_caixa', { p_academia: academiaId, p_data: data }),
      supabase.from('fechamentos_caixa').select('*').eq('academia_id', academiaId).eq('data', data).maybeSingle(),
    ]);
    setLancs((l.data as Lancamento[]) ?? []);
    setResumo((r.data as typeof resumo) ?? []);
    setFechamento((f.data as FechamentoCaixa) ?? null);
  }, [academiaId, data]);

  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEffect(() => {
    supabase.from('unidades').select('*').eq('academia_id', academiaId).eq('ativa', true).then(({ data: u }) => setUnidades((u as Unidade[]) ?? []));
  }, [academiaId]);

  async function estornar(l: Lancamento) {
    if (!window.confirm(`Estornar o lançamento de ${reais(l.valor)}?`)) return;
    const { error } = await supabase.rpc('estornar_lancamento', { p_lancamento: l.id });
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  const entradas = resumo.reduce((s, r) => s + Number(r.entradas), 0);
  const saidas = resumo.reduce((s, r) => s + Number(r.saidas), 0);
  const dinheiro = resumo.filter((r) => r.forma === 'dinheiro').reduce((s, r) => s + Number(r.entradas) - Number(r.saidas), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <Botao variante="secundario" aria-label="Dia anterior" onClick={() => setData(somarDiasISO(data, -1))}>
          ‹
        </Botao>
        <div className="w-44">
          <Campo id="cx-data" rotulo="Dia" type="date" max={hojeISO()} value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        </div>
        <Botao variante="secundario" aria-label="Dia seguinte" disabled={data >= hojeISO()} onClick={() => setData(somarDiasISO(data, 1))}>
          ›
        </Botao>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          ['Entradas', entradas, 'text-green-800'],
          ['Saídas', saidas, 'text-red-700'],
          ['Saldo do dia', entradas - saidas, 'text-grafite'],
        ].map(([r, v, cor]) => (
          <div key={r as string} className="rounded-2xl border border-grafite-200 bg-white p-4">
            <p className={`text-lg font-extrabold sm:text-2xl ${cor}`}>{reais(v as number)}</p>
            <p className="text-sm text-grafite-600">{r}</p>
          </div>
        ))}
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Cartao titulo="Movimento do dia">
          {resumo.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {resumo.map((r) => (
                <span key={r.forma} className="rounded-full bg-grafite-100 px-3 py-1 text-xs font-semibold">
                  {NOMES_FORMA[r.forma]}: {reais(Number(r.entradas) - Number(r.saidas))}
                </span>
              ))}
            </div>
          )}
          {lancs.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhum lançamento neste dia.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {lancs.map((l) => (
                <li key={l.id} className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${l.estornado_em ? 'opacity-50' : ''}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {l.categoria}
                      {l.descricao && <span className="font-normal text-grafite-600"> · {l.descricao}</span>}
                    </p>
                    <p className="text-xs text-grafite-600">
                      {NOMES_FORMA[l.forma]} · {NOMES_CENTRO[l.centro_custo ?? 'geral']}
                      {l.estornado_em && ' · estornado'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${l.tipo === 'entrada' ? 'text-green-800' : 'text-red-700'} ${l.estornado_em ? 'line-through' : ''}`}>
                      {l.tipo === 'entrada' ? '+' : '−'} {reais(l.valor)}
                    </span>
                    {gere && !l.estornado_em && !l.cobranca_id && !l.conta_id && !fechamento && (
                      <Botao variante="fantasma" onClick={() => void estornar(l)}>
                        Estornar
                      </Botao>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        <div className="flex flex-col gap-4">
          {podeGravar && !fechamento && (
            <Cartao titulo="Novo lançamento">
              <NovoLancamento data={data} unidades={unidades} aoSalvar={() => void carregar()} />
            </Cartao>
          )}
          <Cartao titulo="Fechamento">
            {fechamento === undefined ? null : fechamento ? (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-grafite-600">Troco inicial</dt>
                <dd className="font-semibold">{reais(fechamento.troco_inicial)}</dd>
                <dt className="text-grafite-600">Dinheiro esperado</dt>
                <dd className="font-semibold">{reais(fechamento.dinheiro_esperado)}</dd>
                <dt className="text-grafite-600">Dinheiro contado</dt>
                <dd className="font-semibold">{reais(fechamento.dinheiro_contado)}</dd>
                <dt className="text-grafite-600">Diferença</dt>
                <dd className={`font-semibold ${Math.abs(fechamento.diferenca) < 0.005 ? 'text-green-800' : 'text-red-700'}`}>{reais(fechamento.diferenca)}</dd>
                {fechamento.observacao && (
                  <>
                    <dt className="text-grafite-600">Observação</dt>
                    <dd>{fechamento.observacao}</dd>
                  </>
                )}
              </dl>
            ) : (
              <Fechamento data={data} resumoDinheiro={dinheiro} aoFechar={() => void carregar()} />
            )}
          </Cartao>
        </div>
      </div>
    </div>
  );
}
