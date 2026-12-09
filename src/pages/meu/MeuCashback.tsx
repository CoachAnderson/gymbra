import { useCallback, useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, PiggyBank } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import { dataCurta, mensagemErro, reais } from '../../lib/util';
import { Aviso, Cartao } from '../../components/ui';

interface Lancamento {
  valor: number;
  origem: string;
  descricao: string | null;
  criado_em: string;
  expira_em: string | null;
}

interface Resumo {
  ativo: boolean;
  por_treino: number;
  teto_mes: number;
  minimo_resgate: number;
  saldo: number;
  ganho_no_mes: number;
  treinos_no_mes: number;
  vence_em_breve: number;
  extrato: Lancamento[];
}

const NOME_ORIGEM: Record<string, string> = {
  treino: 'Treino',
  desafio: 'Prêmio de desafio',
  indicacao: 'Indicação',
  ajuste: 'Ajuste da academia',
  uso: 'Usado na mensalidade',
  estorno: 'Estorno',
  vencido: 'Crédito vencido',
};

export function MeuCashback() {
  const { atual } = useAluno();
  const [r, setR] = useState<Resumo | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    if (!atual) return;
    const { data, error } = await supabase.rpc('meu_cashback', { p_academia: atual.academia_id });
    if (error) return setErro(mensagemErro(error));
    setR(data as Resumo);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!r) return <p className="text-sm text-grafite-600">Carregando…</p>;

  if (!r.ativo) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Dinheiro de volta</h1>
        <Cartao>
          <p className="text-sm text-grafite-600">
            Esta academia ainda não liga o dinheiro de volta por treino. Se quiser, pergunte na recepção.
          </p>
        </Cartao>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Dinheiro de volta</h1>

      <Cartao>
        <div className="flex items-center gap-3">
          <PiggyBank className="h-10 w-10 text-brand" aria-hidden="true" />
          <div>
            <p className="text-sm text-grafite-600">Você tem para usar</p>
            <p className="text-3xl font-bold text-brand-dark">{reais(r.saldo)}</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-grafite-600">
          Você ganha {reais(r.por_treino)} por treino
          {r.teto_mes > 0 && ` (até ${reais(r.teto_mes)} por mês)`}. Conta um treino por dia.
        </p>
        {r.minimo_resgate > 0 && (
          <p className="text-sm text-grafite-600">
            Dá para usar na mensalidade a partir de {reais(r.minimo_resgate)}.
          </p>
        )}
      </Cartao>

      <div className="grid gap-3 sm:grid-cols-3">
        <Cartao>
          <p className="text-sm text-grafite-600">Treinos neste mês</p>
          <p className="text-2xl font-bold">{r.treinos_no_mes}</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Ganhou neste mês</p>
          <p className="text-2xl font-bold">{reais(r.ganho_no_mes)}</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Vence em 30 dias</p>
          <p className="text-2xl font-bold">{reais(r.vence_em_breve)}</p>
        </Cartao>
      </div>

      {r.vence_em_breve > 0 && (
        <Aviso tipo="alerta">
          {reais(r.vence_em_breve)} do seu crédito vence nos próximos 30 dias. Use na próxima mensalidade.
        </Aviso>
      )}

      <Cartao titulo="Seu extrato">
        {r.extrato.length === 0 ? (
          <p className="text-sm text-grafite-600">Treine e o crédito começa a aparecer aqui.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {r.extrato.map((l, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 text-sm">
                  {l.valor > 0 ? (
                    <ArrowUpCircle className="h-4 w-4 text-green-700" aria-hidden="true" />
                  ) : (
                    <ArrowDownCircle className="h-4 w-4 text-grafite-400" aria-hidden="true" />
                  )}
                  <span>
                    {l.descricao || NOME_ORIGEM[l.origem] || l.origem}
                    <span className="block text-xs text-grafite-400">
                      {dataCurta(l.criado_em)}
                      {l.expira_em && l.valor > 0 && ` · vence em ${dataCurta(l.expira_em)}`}
                    </span>
                  </span>
                </span>
                <span className={`text-sm font-semibold ${l.valor > 0 ? 'text-green-700' : 'text-grafite-600'}`}>
                  {l.valor > 0 ? '+' : '−'} {reais(Math.abs(l.valor))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
