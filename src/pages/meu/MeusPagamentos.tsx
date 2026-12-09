import { useCallback, useEffect, useState } from 'react';
import { Copy, CreditCard, FileText, PiggyBank, QrCode } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { chamarFuncao } from '../../lib/funcoes';
import { useAluno } from '../../contexts/Aluno';
import type { Cobranca } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

interface NotaDoAluno {
  numero_nfse: string | null;
  descricao: string;
  valor_servico: number;
  competencia: string;
  link_pdf: string | null;
  autorizada_em: string | null;
}

export function MeusPagamentos() {
  const { atual } = useAluno();
  const [abertas, setAbertas] = useState<Cobranca[]>([]);
  const [pagas, setPagas] = useState<Cobranca[]>([]);
  const [pix, setPix] = useState<{ id: string; codigo: string; qr?: string | null } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [saldo, setSaldo] = useState(0);
  const [notas, setNotas] = useState<NotaDoAluno[]>([]);
  const [minimo, setMinimo] = useState(0);
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [{ data: a }, { data: p }] = await Promise.all([
      supabase.from('v_cobrancas').select('*').eq('aluno_id', atual.aluno_id).eq('status', 'aberta').order('vencimento'),
      supabase
        .from('v_cobrancas')
        .select('*')
        .eq('aluno_id', atual.aluno_id)
        .eq('status', 'paga')
        .order('pago_em', { ascending: false })
        .limit(12),
    ]);
    setAbertas((a as Cobranca[]) ?? []);
    setPagas((p as Cobranca[]) ?? []);

    const { data: nf } = await supabase.rpc('minhas_notas', { p_academia: atual.academia_id });
    setNotas((nf as NotaDoAluno[]) ?? []);

    const { data: cb } = await supabase.rpc('meu_cashback', { p_academia: atual.academia_id });
    const r = cb as { ativo: boolean; saldo: number; minimo_resgate: number } | null;
    setSaldo(r?.ativo ? Number(r.saldo) : 0);
    setMinimo(Number(r?.minimo_resgate ?? 0));
  }, [atual]);

  async function usarCredito(c: Cobranca) {
    setErro('');
    setOk('');
    setOcupado(c.id);
    const { data, error } = await supabase.rpc('usar_credito', { p_cobranca: c.id });
    setOcupado(null);
    if (error) return setErro(mensagemErro(error));
    const nova = (data as Cobranca | null);
    setOk(
      nova && Number(nova.valor) <= 0
        ? 'Seu crédito cobriu a mensalidade inteira. Nada a pagar.'
        : 'Crédito aplicado. O valor da mensalidade já baixou.',
    );
    void carregar();
  }

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function pagarComLink(c: Cobranca) {
    setErro('');
    setOcupado(c.id);
    const r = await chamarFuncao<{ link: string }>('mp-cobranca', { cobranca_id: c.id, modo: 'link' });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    if (r.dados?.link) window.open(r.dados.link, '_blank', 'noopener');
  }

  async function pagarComPix(c: Cobranca) {
    setErro('');
    setOcupado(c.id);
    const r = await chamarFuncao<{ pix_copia_cola: string; pix_qr_base64?: string }>('mp-cobranca', {
      cobranca_id: c.id,
      modo: 'pix',
    });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    if (r.dados) setPix({ id: c.id, codigo: r.dados.pix_copia_cola, qr: r.dados.pix_qr_base64 });
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Pagamentos</h1>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
      {saldo > 0 && (
        <Aviso tipo="info">
          Você tem {reais(saldo)} de crédito pelos seus treinos.
          {minimo > 0 && saldo < minimo
            ? ` Dá para usar na mensalidade a partir de ${reais(minimo)}.`
            : ' Use na mensalidade abaixo.'}
        </Aviso>
      )}

      <Cartao titulo="Em aberto">
        {abertas.length === 0 ? (
          <p className="text-sm text-grafite-600">Você está em dia. Nada a pagar por aqui.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {abertas.map((c) => {
              const atrasada = c.vencimento < hojeISO();
              return (
                <li key={c.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{c.descricao}</p>
                      <p className={`text-sm ${atrasada ? 'font-semibold text-brand-dark' : 'text-grafite-600'}`}>
                        Vence em {dataCurta(c.vencimento)}
                        {atrasada && ' · em atraso'}
                      </p>
                    </div>
                    <p className="text-lg font-bold">{reais(c.valor_atualizado ?? c.valor)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {saldo > 0 && saldo >= minimo && (
                      <Botao variante="secundario" carregando={ocupado === c.id} onClick={() => void usarCredito(c)}>
                        <PiggyBank className="h-4 w-4" aria-hidden="true" /> Usar {reais(Math.min(saldo, Number(c.valor)))}{' '}
                        de crédito
                      </Botao>
                    )}
                    <Botao variante="secundario" carregando={ocupado === c.id} onClick={() => void pagarComPix(c)}>
                      <QrCode className="h-4 w-4" aria-hidden="true" /> Pagar com Pix
                    </Botao>
                    <Botao variante="fantasma" carregando={ocupado === c.id} onClick={() => void pagarComLink(c)}>
                      <CreditCard className="h-4 w-4" aria-hidden="true" /> Cartão ou boleto
                    </Botao>
                  </div>
                  {pix?.id === c.id && (
                    <div className="mt-3 rounded-xl bg-grafite-50 p-3">
                      {pix.qr && <img src={`data:image/png;base64,${pix.qr}`} alt="QR Code do Pix" className="mx-auto h-48 w-48" />}
                      <p className="mt-2 break-all text-xs text-grafite-600">{pix.codigo}</p>
                      <Botao
                        variante="secundario"
                        onClick={() => {
                          void navigator.clipboard.writeText(pix.codigo);
                          setCopiado(true);
                          setTimeout(() => setCopiado(false), 2000);
                        }}
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" /> {copiado ? 'Copiado!' : 'Copiar o código'}
                      </Botao>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>

      <Cartao titulo="Já pagos">
        {pagas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum pagamento registrado ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {pagas.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold">{c.descricao}</p>
                  <p className="text-sm text-grafite-600">Pago em {c.pago_em ? dataCurta(c.pago_em) : '—'}</p>
                </div>
                <p className="text-sm font-semibold">{reais(c.valor_pago ?? c.valor)}</p>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      {notas.length > 0 && (
        <Cartao titulo="Suas notas fiscais">
          <ul className="divide-y divide-grafite-200">
            {notas.map((n, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold">{n.descricao}</p>
                  <p className="text-sm text-grafite-600">
                    {n.numero_nfse ? `NFS-e ${n.numero_nfse} · ` : ''}
                    {dataCurta(n.competencia)} · {reais(n.valor_servico)}
                  </p>
                </div>
                {n.link_pdf && (
                  <a
                    href={n.link_pdf}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-soft"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" /> Baixar
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
