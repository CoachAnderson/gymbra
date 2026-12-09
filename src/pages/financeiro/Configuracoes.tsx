import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { chamarFuncao } from '../../lib/funcoes';
import { useSessao } from '../../contexts/Sessao';
import { dataBR, lerValor, mensagemErro, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';
import { SoGestao } from './FinanceiroLayout';

function MercadoPago() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const souDono = atual!.papel === 'dono';
  const [status, setStatus] = useState<{ conectado: boolean; apelido: string | null; conectado_em: string | null } | null>(null);
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso' | 'alerta'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const urlWebhook = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mp-webhook?academia=${academiaId}`;

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('status_mercado_pago', { p_academia: academiaId });
    setStatus(((data as (typeof status)[]) ?? [])[0] ?? { conectado: false, apelido: null, conectado_em: null });
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function conectar(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setOcupado(true);
    const r = await chamarFuncao<{ apelido: string; teste: boolean }>('mp-conectar', { academia_id: academiaId, access_token: token });
    setOcupado(false);
    if (r.erro) return setMsg({ tipo: 'erro', texto: r.erro });
    setToken('');
    setMsg(
      r.dados!.teste
        ? { tipo: 'alerta', texto: `Conta ${r.dados!.apelido} conectada em modo de TESTE: os pagamentos não são reais.` }
        : { tipo: 'sucesso', texto: `Conta ${r.dados!.apelido} conectada.` },
    );
    await carregar();
  }

  async function desconectar() {
    if (!window.confirm('Desconectar o Mercado Pago? Links e Pix novos deixam de ser gerados até conectar de novo.')) return;
    const { error } = await supabase.rpc('desconectar_mercado_pago', { p_academia: academiaId });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await carregar();
  }

  return (
    <Cartao titulo="Mercado Pago da academia">
      <p className="mb-4 text-sm text-grafite-600">
        As mensalidades caem direto na conta Mercado Pago da academia. O Gymbra gera os links, o Pix e o débito automático, e dá baixa sozinho
        quando o pagamento é aprovado.
      </p>
      {status?.conectado ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-green-50 p-4">
          <p className="flex items-center gap-2 text-sm text-green-800">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <span>
              Conectado: <strong>{status.apelido}</strong> desde {status.conectado_em && dataBR(status.conectado_em)}
            </span>
          </p>
          {souDono && podeGravar && (
            <Botao variante="fantasma" onClick={() => void desconectar()}>
              Desconectar
            </Botao>
          )}
        </div>
      ) : souDono ? (
        <form onSubmit={conectar} className="flex flex-col gap-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>
              Entre em <strong>mercadopago.com.br/developers/panel/app</strong> com a conta da academia e crie uma aplicação (tipo “Pagamentos
              online”).
            </li>
            <li>Em “Credenciais de produção”, copie o <strong>Access Token</strong> (começa com APP_USR-).</li>
            <li>Cole abaixo. O token fica guardado cifrado no servidor e não aparece mais na tela.</li>
          </ol>
          <Campo
            id="mp-token"
            rotulo="Access Token de produção"
            autoComplete="off"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            disabled={!podeGravar}
          />
          <Botao type="submit" carregando={ocupado} disabled={!podeGravar} className="self-start">
            Conectar
          </Botao>
        </form>
      ) : (
        <p className="text-sm">O dono da academia conecta a conta do Mercado Pago.</p>
      )}
      {msg && (
        <div className="mt-3">
          <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>
        </div>
      )}
      <div className="mt-5 border-t border-grafite-200 pt-4">
        <p className="text-sm font-semibold">Para o débito automático no cartão</p>
        <p className="mt-1 text-sm text-grafite-600">
          Na mesma aplicação do Mercado Pago, abra “Webhooks”, cole o endereço abaixo e marque os eventos “Pagamentos” e “Planos e assinaturas”.
          Links e Pix já funcionam sem isso.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 break-all rounded-lg bg-grafite-100 p-2 text-xs">{urlWebhook}</code>
          <Botao
            variante="secundario"
            onClick={() => {
              void navigator.clipboard.writeText(urlWebhook);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2000);
            }}
          >
            <Copy className="h-4 w-4" aria-hidden="true" /> {copiado ? 'Copiado' : 'Copiar'}
          </Botao>
        </div>
      </div>
    </Cartao>
  );
}

function RegrasCobranca() {
  const { atual, podeGravar, recarregar } = useSessao();
  const a = atual!.academia;
  const souDono = atual!.papel === 'dono';
  const [multa, setMulta] = useState(valorParaCampo(Number(a.multa_atraso_pct ?? 2)));
  const [juros, setJuros] = useState(valorParaCampo(Number(a.juros_mes_pct ?? 1)));
  const [pix, setPix] = useState(a.chave_pix ?? '');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const m = lerValor(multa);
    const j = lerValor(juros);
    if (!(m >= 0 && m <= 2)) return setMsg({ tipo: 'erro', texto: 'A multa por atraso vai de 0% a 2% (Código de Defesa do Consumidor).' });
    if (!(j >= 0 && j <= 10)) return setMsg({ tipo: 'erro', texto: 'Juros inválidos.' });
    setSalvando(true);
    const { error } = await supabase.from('academias').update({ multa_atraso_pct: m, juros_mes_pct: j, chave_pix: pix.trim() || null }).eq('id', a.id);
    setSalvando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMsg({ tipo: 'sucesso', texto: 'Regras salvas.' });
    await recarregar();
  }

  const editavel = souDono && podeGravar;
  return (
    <Cartao titulo="Regras de cobrança">
      <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
        <Campo id="r-multa" rotulo="Multa por atraso (%)" inputMode="decimal" disabled={!editavel} dica="Máximo de 2%." value={multa} onChange={(e) => setMulta(e.target.value)} />
        <Campo id="r-juros" rotulo="Juros por mês de atraso (%)" inputMode="decimal" disabled={!editavel} dica="Cobrados por dia. O comum é 1% ao mês." value={juros} onChange={(e) => setJuros(e.target.value)} />
        <div className="sm:col-span-2">
          <Campo
            id="r-pix"
            rotulo="Chave Pix da academia"
            disabled={!editavel}
            dica="Vai nas mensagens de cobrança quando não houver link do Mercado Pago."
            value={pix}
            onChange={(e) => setPix(e.target.value)}
          />
        </div>
        {msg && (
          <div className="sm:col-span-2">
            <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>
          </div>
        )}
        {editavel ? (
          <div className="sm:col-span-2">
            <Botao type="submit" carregando={salvando}>
              Salvar regras
            </Botao>
          </div>
        ) : (
          <p className="text-sm text-grafite-600 sm:col-span-2">Só o dono altera as regras de cobrança.</p>
        )}
      </form>
    </Cartao>
  );
}

export function Configuracoes() {
  return (
    <SoGestao>
      <div className="grid gap-4 lg:grid-cols-2">
        <MercadoPago />
        <RegrasCobranca />
      </div>
    </SoGestao>
  );
}
