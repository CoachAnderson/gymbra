import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_FORMA, type ItemVenda, type Venda } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, primeiroDiaDoMes, quantidade as qtdTexto, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

const CORES: Record<string, string> = {
  paga: 'bg-green-50 text-green-800',
  a_receber: 'bg-amber-50 text-amber-900',
  cancelada: 'bg-grafite-100 text-grafite-600',
};
const ROTULOS: Record<string, string> = { paga: 'Paga', a_receber: 'A receber', cancelada: 'Cancelada' };

function Detalhe({ v }: { v: Venda }) {
  const [itens, setItens] = useState<ItemVenda[] | null>(null);
  useEffect(() => {
    supabase
      .from('itens_venda')
      .select('*')
      .eq('venda_id', v.id)
      .order('nome')
      .then(({ data }) => setItens((data as ItemVenda[]) ?? []));
  }, [v.id]);
  if (!itens) return <p className="mt-2 text-sm text-grafite-600">Carregando…</p>;
  return (
    <ul className="mt-3 divide-y divide-grafite-200 rounded-xl bg-grafite-100 px-3 text-sm">
      {itens.map((i) => (
        <li key={i.id} className="flex justify-between gap-2 py-2">
          <span>
            {qtdTexto(i.quantidade)} × {i.nome}
          </span>
          <span className="font-semibold">{reais(i.total)}</span>
        </li>
      ))}
      {v.desconto > 0 && (
        <li className="flex justify-between gap-2 py-2 text-red-700">
          <span>Desconto</span>
          <span className="font-semibold">− {reais(v.desconto)}</span>
        </li>
      )}
      <li className="flex justify-between gap-2 py-2">
        <span className="font-semibold">Total</span>
        <span className="font-semibold">{reais(v.total)}</span>
      </li>
    </ul>
  );
}

export function Vendas() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gere = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [inicio, setInicio] = useState(primeiroDiaDoMes());
  const [fim, setFim] = useState(hojeISO());
  const [vendas, setVendas] = useState<Venda[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('v_vendas')
      .select('*')
      .eq('academia_id', academiaId)
      .gte('data', inicio)
      .lte('data', fim)
      .order('criado_em', { ascending: false })
      .limit(500);
    setVendas((data as Venda[]) ?? []);
  }, [academiaId, inicio, fim]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function cancelar(v: Venda) {
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('cancelar_venda', { p_venda: v.id, p_motivo: motivo });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setCancelando(null);
    setMotivo('');
    await carregar();
  }

  const validas = (vendas ?? []).filter((v) => v.status === 'concluida');
  const total = validas.reduce((s, v) => s + Number(v.total), 0);
  const lucro = validas.reduce((s, v) => s + Number(v.lucro), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <Campo id="v-ini" rotulo="De" type="date" value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} />
        </div>
        <div className="w-40">
          <Campo id="v-fim" rotulo="Até" type="date" value={fim} onChange={(e) => e.target.value && setFim(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          ['Vendas', String(validas.length), 'text-grafite'],
          ['Faturamento', reais(total), 'text-green-800'],
          ['Lucro', reais(lucro), 'text-grafite'],
        ].map(([r, v, cor]) => (
          <div key={r} className="rounded-2xl border border-grafite-200 bg-white p-4">
            <p className={`text-lg font-extrabold sm:text-2xl ${cor}`}>{v}</p>
            <p className="text-sm text-grafite-600">{r}</p>
          </div>
        ))}
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao>
        {vendas === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : vendas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma venda neste período.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {vendas.map((v) => (
              <li key={v.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      Nº {v.numero} · {v.aluno_id ? <Link to={`/app/alunos/${v.aluno_id}`} className="hover:underline">{v.comprador}</Link> : v.comprador}
                    </p>
                    <p className="text-sm text-grafite-600">{v.itens}</p>
                    <p className="text-sm">
                      {dataCurta(v.data)} · <strong>{reais(v.total)}</strong>
                      {v.forma ? ` · ${NOMES_FORMA[v.forma]}` : ' · na conta do aluno'}
                      {v.status === 'concluida' && ` · lucro ${reais(v.lucro)}`}
                    </p>
                    {v.status === 'cancelada' && <p className="text-sm text-grafite-600">Cancelada — {v.motivo_cancelamento}</p>}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CORES[v.pagamento]}`}>{ROTULOS[v.pagamento]}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Botao variante="fantasma" onClick={() => setAberta(aberta === v.id ? null : v.id)}>
                    {aberta === v.id ? 'Esconder itens' : 'Ver itens'}
                  </Botao>
                  {gere && v.status === 'concluida' && (
                    <Botao variante="fantasma" onClick={() => setCancelando(cancelando === v.id ? null : v.id)}>
                      Cancelar venda
                    </Botao>
                  )}
                </div>
                {aberta === v.id && <Detalhe v={v} />}
                {cancelando === v.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void cancelar(v);
                    }}
                    className="mt-3 grid gap-3 rounded-xl border border-red-200 bg-red-50/40 p-4"
                  >
                    <p className="text-sm">O estoque volta para a prateleira e o valor sai do caixa.</p>
                    <Campo id={`cv-${v.id}`} rotulo="Motivo" required minLength={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    <div className="flex flex-wrap gap-2">
                      <Botao type="submit" variante="perigo" carregando={ocupado}>
                        Confirmar cancelamento
                      </Botao>
                      <Botao type="button" variante="fantasma" onClick={() => setCancelando(null)}>
                        Voltar
                      </Botao>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
