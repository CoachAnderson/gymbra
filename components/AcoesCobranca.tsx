import { useState, type FormEvent } from 'react';
import { Copy, Link2, MessageCircle, QrCode } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { chamarFuncao } from '../lib/funcoes';
import { useSessao } from '../contexts/Sessao';
import { NOMES_FORMA, NOMES_SITUACAO_COBRANCA, type Cobranca, type FormaPagamento, type SituacaoCobranca } from '../lib/tipos';
import { dataCurta, hojeISO, lerValor, linkWhatsApp, mensagemErro, reais, valorParaCampo } from '../lib/util';
import { BotaoRecibo } from './BotaoRecibo';
import { Aviso, Botao, Campo, Selecao } from './ui';

export const COR_COBRANCA: Record<SituacaoCobranca, string> = {
  paga: 'bg-green-50 text-green-800',
  cancelada: 'bg-grafite-100 text-grafite-600',
  atrasada: 'bg-red-50 text-red-800',
  vence_hoje: 'bg-amber-50 text-amber-900',
  a_vencer: 'bg-grafite-100 text-grafite',
};

export function SeloCobranca({ c }: { c: Cobranca }) {
  const texto = c.situacao === 'atrasada' ? `Atrasada ${c.dias_atraso} ${c.dias_atraso === 1 ? 'dia' : 'dias'}` : NOMES_SITUACAO_COBRANCA[c.situacao];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${COR_COBRANCA[c.situacao]}`}>{texto}</span>;
}

const FORMAS_BALCAO: FormaPagamento[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'transferencia', 'boleto'];

/** Mensagem de cobrança para o WhatsApp, conforme o momento da régua. */
export function mensagemCobranca(c: Cobranca, academia: { nome: string; chave_pix: string | null }) {
  const nome = (c.responsavel_nome || c.aluno_nome).split(' ')[0];
  const valor = reais(c.valor_atualizado);
  const comoPagar = c.link_pagamento
    ? `\n\nPague por Pix, cartão ou boleto neste link: ${c.link_pagamento}`
    : c.pix_copia_cola
      ? `\n\nPix copia e cola:\n${c.pix_copia_cola}`
      : academia.chave_pix
        ? `\n\nChave Pix: ${academia.chave_pix}`
        : '';
  let corpo: string;
  if (c.situacao === 'a_vencer') {
    corpo = `Oi, ${nome}! Passando para lembrar que ${c.descricao} vence em ${dataCurta(c.vencimento)}, no valor de ${valor}.`;
  } else if (c.situacao === 'vence_hoje') {
    corpo = `Oi, ${nome}! ${c.descricao} vence hoje, no valor de ${valor}.`;
  } else if (c.dias_atraso <= 7) {
    corpo = `Oi, ${nome}, tudo bem? Não identificamos o pagamento de ${c.descricao}, vencida em ${dataCurta(c.vencimento)}. O valor atualizado é ${valor}. Se já pagou, é só mandar o comprovante.`;
  } else {
    corpo = `Oi, ${nome}, tudo bem? ${c.descricao} está em aberto desde ${dataCurta(c.vencimento)} (${valor}). Sentimos sua falta! Vamos conversar sobre a melhor forma de colocar em dia?`;
  }
  return `${corpo}${comoPagar}\n\n${academia.nome}`;
}

type Painel = 'receber' | 'pix' | 'vencimento' | 'cancelar' | null;

export function AcoesCobranca({ c, aoMudar }: { c: Cobranca; aoMudar: () => void }) {
  const { atual, podeGravar } = useSessao();
  const papel = atual!.papel;
  const atende = ['dono', 'coordenador', 'recepcao'].includes(papel) && podeGravar;
  const gere = ['dono', 'coordenador'].includes(papel) && podeGravar;
  const [painel, setPainel] = useState<Painel>(null);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [valor, setValor] = useState(valorParaCampo(c.valor_atualizado));
  const [data, setData] = useState(hojeISO());
  const [obs, setObs] = useState('');
  const [venc, setVenc] = useState(c.vencimento);
  const [novoValor, setNovoValor] = useState(valorParaCampo(c.valor));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState('');
  const [pix, setPix] = useState<{ codigo: string; qr?: string | null } | null>(
    c.pix_copia_cola && c.pix_expira_em && new Date(c.pix_expira_em) > new Date() ? { codigo: c.pix_copia_cola, qr: c.pix_qr_base64 } : null,
  );
  const [link, setLink] = useState(c.link_pagamento);

  if (!atende) return null;

  async function rpc(nome: string, args: Record<string, unknown>) {
    setErro('');
    setOcupado(nome);
    const { error } = await supabase.rpc(nome, args);
    setOcupado(null);
    if (error) {
      setErro(mensagemErro(error));
      return false;
    }
    setPainel(null);
    aoMudar();
    return true;
  }

  async function receber(e: FormEvent) {
    e.preventDefault();
    const v = lerValor(valor);
    if (!(v > 0)) return setErro('Valor inválido.');
    await rpc('receber_cobranca', { p_cobranca: c.id, p_forma: forma, p_valor: v, p_data: data, p_obs: obs || null });
  }

  async function gerarLink() {
    setErro('');
    setOcupado('link');
    const r = await chamarFuncao<{ link: string }>('mp-cobranca', { cobranca_id: c.id, modo: 'link' });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    setLink(r.dados!.link);
    aoMudar();
  }

  async function gerarPix() {
    setErro('');
    setOcupado('pix');
    const r = await chamarFuncao<{ pix_copia_cola: string; pix_qr_base64?: string }>('mp-cobranca', { cobranca_id: c.id, modo: 'pix' });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    setPix({ codigo: r.dados!.pix_copia_cola, qr: r.dados!.pix_qr_base64 });
    setPainel('pix');
  }

  async function copiar(texto: string, qual: string) {
    await navigator.clipboard.writeText(texto);
    setCopiado(qual);
    setTimeout(() => setCopiado(''), 2000);
  }

  const telefone = c.responsavel_telefone || c.aluno_telefone;
  const msg = mensagemCobranca({ ...c, link_pagamento: link, pix_copia_cola: pix?.codigo ?? null }, atual!.academia);

  if (c.status === 'paga') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <BotaoRecibo cobrancaId={c.id} />
        {gere && !c.mp_payment_id && (
          <Botao
            variante="fantasma"
            carregando={ocupado === 'estornar_cobranca'}
            onClick={() => window.confirm('Estornar este recebimento? A cobrança volta a ficar em aberto e o valor sai do caixa.') && void rpc('estornar_cobranca', { p_cobranca: c.id })}
          >
            Estornar
          </Botao>
        )}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    );
  }
  if (c.status !== 'aberta') return null;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <Botao onClick={() => setPainel(painel === 'receber' ? null : 'receber')}>Receber</Botao>
        {link ? (
          <Botao variante="secundario" onClick={() => void copiar(link, 'link')}>
            <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === 'link' ? 'Link copiado' : 'Copiar link'}
          </Botao>
        ) : (
          <Botao variante="secundario" carregando={ocupado === 'link'} onClick={() => void gerarLink()}>
            <Link2 className="h-4 w-4" aria-hidden="true" /> Link de pagamento
          </Botao>
        )}
        <Botao variante="secundario" carregando={ocupado === 'pix'} onClick={() => (pix ? setPainel(painel === 'pix' ? null : 'pix') : void gerarPix())}>
          <QrCode className="h-4 w-4" aria-hidden="true" /> Pix
        </Botao>
        {telefone && (
          <a
            href={linkWhatsApp(telefone, msg)}
            target="_blank"
            rel="noreferrer"
            onClick={() => void supabase.from('contatos_cobranca').insert({ academia_id: c.academia_id, cobranca_id: c.id, canal: 'whatsapp' })}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 bg-white px-4 text-sm font-semibold hover:bg-grafite-100"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
          </a>
        )}
        {gere && (
          <>
            <Botao variante="fantasma" onClick={() => setPainel(painel === 'vencimento' ? null : 'vencimento')}>
              Alterar
            </Botao>
            <Botao variante="fantasma" onClick={() => setPainel(painel === 'cancelar' ? null : 'cancelar')}>
              Cancelar
            </Botao>
          </>
        )}
      </div>

      {erro && (
        <div className="mt-3">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}

      {painel === 'receber' && (
        <form onSubmit={receber} className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
          <Selecao id={`rf-${c.id}`} rotulo="Forma de pagamento" value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
            {FORMAS_BALCAO.map((f) => (
              <option key={f} value={f}>
                {NOMES_FORMA[f]}
              </option>
            ))}
          </Selecao>
          <Campo
            id={`rv-${c.id}`}
            rotulo="Valor recebido (R$)"
            inputMode="decimal"
            required
            value={valor}
            dica={c.situacao === 'atrasada' ? `Original ${reais(c.valor)} + multa e juros de ${c.dias_atraso} dias.` : undefined}
            onChange={(e) => setValor(e.target.value)}
          />
          <Campo id={`rd-${c.id}`} rotulo="Data" type="date" max={hojeISO()} required value={data} onChange={(e) => setData(e.target.value)} />
          <Campo id={`ro-${c.id}`} rotulo="Observação" value={obs} onChange={(e) => setObs(e.target.value)} />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Botao type="submit" carregando={ocupado === 'receber_cobranca'}>
              Confirmar recebimento
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setPainel(null)}>
              Voltar
            </Botao>
          </div>
        </form>
      )}

      {painel === 'pix' && pix && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl bg-grafite-100 p-4 sm:flex-row sm:items-start">
          {pix.qr && <img src={`data:image/png;base64,${pix.qr}`} alt="QR code do Pix" className="h-44 w-44 rounded-lg bg-white p-2" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Pix de {reais(c.valor_atualizado)} — vale por 24 horas</p>
            <p className="mt-2 break-all rounded-lg bg-white p-2 font-mono text-xs">{pix.codigo}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Botao variante="secundario" onClick={() => void copiar(pix.codigo, 'pix')}>
                <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === 'pix' ? 'Copiado' : 'Copiar código'}
              </Botao>
              <Botao variante="fantasma" carregando={ocupado === 'pix'} onClick={() => void gerarPix()}>
                Gerar novo Pix
              </Botao>
            </div>
            <p className="mt-2 text-xs text-grafite-600">A baixa é automática quando o Mercado Pago confirmar o pagamento.</p>
          </div>
        </div>
      )}

      {painel === 'vencimento' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = lerValor(novoValor);
            if (!(v > 0)) return setErro('Valor inválido.');
            void rpc('alterar_vencimento', { p_cobranca: c.id, p_vencimento: venc, p_valor: v });
          }}
          className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2"
        >
          <Campo id={`av-${c.id}`} rotulo="Novo vencimento" type="date" required value={venc} onChange={(e) => setVenc(e.target.value)} />
          <Campo id={`avv-${c.id}`} rotulo="Valor (R$)" inputMode="decimal" required value={novoValor} onChange={(e) => setNovoValor(e.target.value)} />
          <p className="text-xs text-grafite-600 sm:col-span-2">Links e Pix já gerados deixam de valer; gere de novo depois de alterar.</p>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Botao type="submit" carregando={ocupado === 'alterar_vencimento'}>
              Salvar
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setPainel(null)}>
              Voltar
            </Botao>
          </div>
        </form>
      )}

      {painel === 'cancelar' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void rpc('cancelar_cobranca', { p_cobranca: c.id, p_motivo: motivo });
          }}
          className="mt-3 grid gap-3 rounded-xl border border-red-200 bg-red-50/40 p-4"
        >
          <Campo id={`cm-${c.id}`} rotulo="Motivo do cancelamento" required minLength={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Botao type="submit" variante="perigo" carregando={ocupado === 'cancelar_cobranca'}>
              Cancelar cobrança
            </Botao>
            <Botao type="button" variante="fantasma" onClick={() => setPainel(null)}>
              Voltar
            </Botao>
          </div>
        </form>
      )}
    </div>
  );
}

/** Linha de cobrança usada nas listas. */
export function LinhaCobranca({ c, aoMudar, mostrarAluno = true }: { c: Cobranca; aoMudar: () => void; mostrarAluno?: boolean }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {mostrarAluno && <p className="font-semibold">{c.aluno_nome}</p>}
          <p className={mostrarAluno ? 'text-sm text-grafite-600' : 'font-semibold'}>{c.descricao}</p>
          <p className="text-sm text-grafite-600">
            {c.status === 'paga'
              ? `Pago em ${dataCurta(c.pago_em)} · ${reais(c.valor_pago)} · ${c.forma ? NOMES_FORMA[c.forma] : ''}`
              : c.status === 'cancelada'
                ? `Cancelada${c.motivo_cancelamento ? ` — ${c.motivo_cancelamento}` : ''}`
                : `Vence ${dataCurta(c.vencimento)} · ${reais(c.valor)}${c.valor_atualizado !== c.valor ? ` · hoje ${reais(c.valor_atualizado)}` : ''}`}
          </p>
        </div>
        <SeloCobranca c={c} />
      </div>
      <AcoesCobranca c={c} aoMudar={aoMudar} />
    </li>
  );
}
