import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { chamarFuncao } from '../lib/funcoes';
import { useSessao } from '../contexts/Sessao';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Cartao } from '../components/ui';
import { academiaAtiva, dataBR, diasRestantes, reais } from '../lib/util';

const WHATSAPP_COMERCIAL = '5514996000884';

const STATUS = {
  teste: 'Teste grátis',
  ativa: 'Ativa',
  inadimplente: 'Pagamento pendente',
  cancelada: 'Cancelada',
} as const;

const STATUS_MP: Record<string, string> = {
  pending: 'aguardando o cadastro do cartão',
  authorized: 'cobrança mensal ativa no cartão',
  paused: 'pausada',
  cancelled: 'cancelada',
};

export function Assinatura() {
  const { atual, recarregar } = useSessao();
  const a = atual!.academia;
  const souDono = atual!.papel === 'dono';
  const ativa = academiaAtiva(a);
  const [preco, setPreco] = useState<number | null | undefined>(undefined);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const texto = encodeURIComponent(`Olá! Quero assinar o Gymbra para a academia ${a.nome}.`);

  useEffect(() => {
    supabase.rpc('preco_assinatura').then(({ data }) => setPreco((data as number | null) ?? null));
  }, []);

  async function acao(nome: 'assinar' | 'atualizar' | 'cancelar') {
    if (nome === 'cancelar' && !window.confirm('Cancelar a assinatura do Gymbra? O acesso continua até o fim do período já pago.')) return;
    setErro('');
    setOcupado(nome);
    const r = await chamarFuncao<{ link?: string }>('gymbra-assinatura', { academia_id: a.id, acao: nome });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    if (r.dados?.link) window.location.href = r.dados.link;
    else await recarregar();
  }

  const temAssinatura = a.mp_assinatura_status && a.mp_assinatura_status !== 'cancelled';

  return (
    <>
      <Cabecalho titulo="Assinatura" descricao="Situação do plano da sua academia." />
      <div className="grid gap-4 md:grid-cols-2">
        <Cartao titulo="Situação">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-grafite-600">Status</dt>
            <dd className="font-semibold">{a.status === 'teste' && !ativa ? 'Teste encerrado' : STATUS[a.status]}</dd>
            {a.status === 'teste' && (
              <>
                <dt className="text-grafite-600">Teste até</dt>
                <dd className="font-semibold">
                  {dataBR(a.teste_ate)} {ativa && `(${diasRestantes(a)} dias)`}
                </dd>
              </>
            )}
            {a.pago_ate && (
              <>
                <dt className="text-grafite-600">Pago até</dt>
                <dd className="font-semibold">{dataBR(a.pago_ate)}</dd>
              </>
            )}
            {a.mp_assinatura_status && (
              <>
                <dt className="text-grafite-600">Mercado Pago</dt>
                <dd className="font-semibold">{STATUS_MP[a.mp_assinatura_status] ?? a.mp_assinatura_status}</dd>
              </>
            )}
            <dt className="text-grafite-600">Código do livro</dt>
            <dd className="font-semibold">{a.codigo_livro ?? 'Não usado'}</dd>
            <dt className="text-grafite-600">Cliente desde</dt>
            <dd className="font-semibold">{dataBR(a.criado_em)}</dd>
          </dl>
          {!ativa && (
            <p className="mt-4 text-sm text-red-700">
              A conta está em modo somente leitura: você consulta tudo, mas não cadastra nem altera dados até a assinatura ser ativada.
            </p>
          )}
        </Cartao>

        <Cartao titulo="Assinar o Gymbra">
          {!souDono ? (
            <p className="text-sm">Só o dono da academia cuida da assinatura.</p>
          ) : preco === undefined ? (
            <p className="text-sm text-grafite-600">Carregando…</p>
          ) : preco ? (
            <>
              <p className="text-3xl font-extrabold">
                {reais(preco)}
                <span className="text-base font-semibold text-grafite-600"> por mês</span>
              </p>
              <p className="mt-2 text-sm text-grafite-600">
                Cobrança mensal no cartão de crédito, pelo Mercado Pago. Sem fidelidade: cancele quando quiser e use até o fim do mês pago. Os dados do
                teste continuam todos no sistema.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {a.mp_assinatura_status === 'authorized' ? (
                  <Botao variante="perigo" carregando={ocupado === 'cancelar'} onClick={() => void acao('cancelar')}>
                    Cancelar assinatura
                  </Botao>
                ) : (
                  <Botao carregando={ocupado === 'assinar'} onClick={() => void acao('assinar')}>
                    {a.mp_assinatura_status === 'pending' ? 'Continuar no Mercado Pago' : 'Assinar agora'}
                  </Botao>
                )}
                {temAssinatura && (
                  <Botao variante="fantasma" carregando={ocupado === 'atualizar'} onClick={() => void acao('atualizar')}>
                    Atualizar situação
                  </Botao>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-grafite-600">
                Para ativar a assinatura da sua academia, fale com a equipe comercial da Medeiros Labs. Seus dados do período de teste continuam
                todos no sistema.
              </p>
              <a
                href={`https://wa.me/${WHATSAPP_COMERCIAL}?text=${texto}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Falar no WhatsApp
              </a>
            </>
          )}
          {erro && (
            <div className="mt-3">
              <Aviso tipo="erro">{erro}</Aviso>
            </div>
          )}
        </Cartao>
      </div>
    </>
  );
}
