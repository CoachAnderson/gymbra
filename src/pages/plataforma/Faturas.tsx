import { useCallback, useEffect, useState } from 'react';
import { Ban, Barcode, Check, FileText, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { dataCurta, hojeISO, lerValor, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Fatura {
  id: string;
  academia_id: string;
  academia: string;
  competencia: string;
  descricao: string;
  valor: number;
  vencimento: string;
  status: 'aberta' | 'paga' | 'vencida' | 'cancelada';
  forma: string | null;
  link_boleto: string | null;
  pago_em: string | null;
}

const COR: Record<Fatura['status'], string> = {
  aberta: 'text-amber-800',
  paga: 'text-green-700',
  vencida: 'text-red-700',
  cancelada: 'text-grafite-400',
};

export function Faturas() {
  const [lista, setLista] = useState<Fatura[] | null>(null);
  const [filtro, setFiltro] = useState<'' | Fatura['status']>('');
  const [competencia, setCompetencia] = useState(hojeISO().slice(0, 7));
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso' | 'alerta'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('faturas_da_plataforma', {
      p_status: filtro || null,
      p_limite: 200,
    });
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setLista((data as Fatura[]) ?? []);
  }, [filtro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function gerarLote() {
    setMsg(null);
    setOcupado('lote');
    const { data, error } = await supabase.rpc('gerar_faturas_do_mes', {
      p_competencia: `${competencia}-01`,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    const r = data as { geradas: number; puladas: number; motivos: string[] };
    setMsg({
      tipo: r.puladas > 0 ? 'alerta' : 'sucesso',
      texto:
        `${r.geradas} fatura(s) emitida(s).` +
        (r.puladas > 0 ? ` ${r.puladas} pulada(s): ${r.motivos.slice(0, 3).join(' · ')}` : ''),
    });
    void carregar();
  }

  async function darBaixa(f: Fatura) {
    const forma = window.prompt(
      `Como a ${f.academia} pagou ${reais(f.valor)}? (boleto, pix, cartao, transferencia ou outro)`,
      'boleto',
    );
    if (!forma) return;
    const valor = window.prompt('Valor recebido', String(f.valor).replace('.', ','));
    setOcupado(f.id);
    const { error } = await supabase.rpc('baixar_fatura_na_mao', {
      p_fatura: f.id,
      p_forma: forma.trim().toLowerCase(),
      p_valor: valor ? lerValor(valor) : null,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setMsg({ tipo: 'sucesso', texto: `Fatura da ${f.academia} baixada.` });
    void carregar();
  }

  async function cancelar(f: Fatura) {
    const motivo = window.prompt(`Por que cancelar a fatura da ${f.academia}?`);
    if (!motivo) return;
    const { error } = await supabase.rpc('cancelar_fatura', { p_fatura: f.id, p_motivo: motivo });
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setMsg({ tipo: 'alerta', texto: 'Fatura cancelada.' });
    void carregar();
  }

  const abertas = (lista ?? []).filter((f) => f.status === 'aberta' || f.status === 'vencida');
  const aReceber = abertas.reduce((s, f) => s + Number(f.valor), 0);
  const recebido = (lista ?? [])
    .filter((f) => f.status === 'paga')
    .reduce((s, f) => s + Number(f.valor), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Barcode className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Faturas das academias</h2>
      </div>

      <Aviso tipo="info">
        Nem toda academia paga no cartão: muita delas paga tudo por boleto, e o contador pede o documento.
        Aqui você emite a fatura do mês, manda o boleto ou o Pix e dá baixa quando o dinheiro cair. A academia
        vê a própria fatura na tela de assinatura dela.
      </Aviso>

      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      <Cartao titulo="Emitir as faturas do mês">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[160px]">
            <Campo
              id="fa-comp"
              rotulo="Competência"
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
            />
          </div>
          <Botao onClick={() => void gerarLote()} carregando={ocupado === 'lote'}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Emitir para todas as academias ativas
          </Botao>
        </div>
        <p className="mt-2 text-sm text-grafite-600">
          O valor de cada uma sai da faixa em que ela está, já com o desconto de leitor quando houver. Quem
          está na faixa sob consulta é pulada, e aparece na lista de motivos — essas você emite uma a uma, com
          o valor combinado.
        </p>
      </Cartao>

      <Cartao
        titulo="Faturas"
        acao={
          <Selecao
            id="fa-filtro"
            rotulo=""
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as '' | Fatura['status'])}
          >
            <option value="">Todas</option>
            <option value="aberta">Em aberto</option>
            <option value="vencida">Vencidas</option>
            <option value="paga">Pagas</option>
            <option value="cancelada">Canceladas</option>
          </Selecao>
        }
      >
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-sm text-grafite-600">A receber</p>
            <p className="text-2xl font-bold">{reais(aReceber)}</p>
          </div>
          <div>
            <p className="text-sm text-grafite-600">Recebido no período listado</p>
            <p className="text-2xl font-bold text-green-700">{reais(recebido)}</p>
          </div>
        </div>

        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma fatura ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{f.academia}</p>
                  <p className="text-sm text-grafite-600">
                    {f.descricao} · {reais(f.valor)} · vence em {dataCurta(f.vencimento)} ·{' '}
                    <span className={COR[f.status]}>{f.status}</span>
                    {f.forma && ` · ${f.forma}`}
                    {f.pago_em && ` em ${dataCurta(f.pago_em)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {f.link_boleto && (
                    <a
                      href={f.link_boleto}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-soft"
                    >
                      <FileText className="h-4 w-4" aria-hidden="true" /> Boleto
                    </a>
                  )}
                  {f.status !== 'paga' && f.status !== 'cancelada' && (
                    <>
                      <Botao variante="fantasma" onClick={() => void darBaixa(f)} carregando={ocupado === f.id}>
                        <Check className="h-4 w-4" aria-hidden="true" /> Dar baixa
                      </Botao>
                      <Botao variante="fantasma" onClick={() => void cancelar(f)}>
                        <Ban className="h-4 w-4" aria-hidden="true" /> Cancelar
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
  );
}
