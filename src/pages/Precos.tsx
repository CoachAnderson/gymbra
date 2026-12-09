import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { reais } from '../lib/util';
import { Botao, Cartao } from '../components/ui';

interface Faixa {
  nome: string;
  ate_alunos: number | null;
  preco_mensal: number;
  preco_anual: number;
  meses_gratis_anual: number;
  sob_consulta: boolean;
}

interface Condicoes {
  dias_sem_codigo: number;
  dias_com_codigo: number;
  desconto_leitor_pct: number;
  meses_desconto_leitor: number;
}

const INCLUIDO = [
  'Alunos, planos, matrículas e contrato com assinatura digital',
  'Mensalidade recorrente no cartão, Pix e boleto, com régua de cobrança',
  'Catraca, QR Code e reconhecimento facial, funcionando sem internet',
  'Treinos, avaliação física, aulas, piscina, espaço kids e personais',
  'Aplicativo do aluno e da equipe, com check-in pelo celular',
  'Radar de evasão, plano dos 90 dias e NPS',
  'Nota fiscal de serviço e relatórios com o timbre da academia',
  'Wellhub e TotalPass, dinheiro de volta por treino e disputas em time',
  'Importação dos dados do sistema que você usa hoje',
];

export function Precos() {
  const [faixas, setFaixas] = useState<Faixa[] | null>(null);
  const [c, setC] = useState<Condicoes | null>(null);
  const [anual, setAnual] = useState(false);

  useEffect(() => {
    void (async () => {
      const [{ data: f }, { data: cond }] = await Promise.all([
        supabase.rpc('tabela_de_precos'),
        supabase.rpc('condicoes_do_teste'),
      ]);
      setFaixas((f as Faixa[]) ?? []);
      setC(cond as Condicoes);
    })();
  }, []);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <header className="text-center">
        <h1 className="text-3xl font-bold">Quanto custa o Gymbra</h1>
        <p className="mt-2 text-grafite-600">
          O preço está aqui, nesta página. Você não precisa falar com ninguém para saber quanto vai pagar.
        </p>
      </header>

      <div className="flex items-center justify-center gap-3 text-sm">
        <button
          type="button"
          onClick={() => setAnual(false)}
          className={`rounded-lg px-4 py-2 font-semibold ${!anual ? 'bg-brand text-white' : 'text-grafite-600'}`}
        >
          Mensal
        </button>
        <button
          type="button"
          onClick={() => setAnual(true)}
          className={`rounded-lg px-4 py-2 font-semibold ${anual ? 'bg-brand text-white' : 'text-grafite-600'}`}
        >
          Anual
          {faixas && faixas[0] && (
            <span className="ml-1 font-normal">· {faixas[0].meses_gratis_anual} meses grátis</span>
          )}
        </button>
      </div>

      {faixas === null ? (
        <p className="text-center text-sm text-grafite-600">Carregando…</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {faixas.map((f) => (
            <Cartao key={f.nome}>
              <p className="text-sm font-semibold text-grafite-600">{f.nome}</p>
              {f.sob_consulta ? (
                <>
                  <p className="mt-2 text-2xl font-bold">Vamos conversar</p>
                  <p className="mt-1 text-sm text-grafite-600">
                    Rede ou academia grande tem necessidade própria. Fale com a gente.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2 text-3xl font-bold text-brand-dark">
                    {reais(anual ? f.preco_anual / 12 : f.preco_mensal)}
                    <span className="text-base font-normal text-grafite-600">/mês</span>
                  </p>
                  {anual && (
                    <p className="mt-1 text-sm text-grafite-600">
                      {reais(f.preco_anual)} por ano, pagos de uma vez
                    </p>
                  )}
                </>
              )}
              <p className="mt-3 text-sm text-grafite-600">
                {f.ate_alunos ? `Até ${f.ate_alunos} alunos ativos` : 'Sem limite de alunos'}
              </p>
            </Cartao>
          ))}
        </div>
      )}

      <Cartao titulo="Tudo isso está em qualquer plano">
        <ul className="grid gap-2 sm:grid-cols-2">
          {INCLUIDO.map((item) => (
            <li key={item} className="flex items-start gap-2 text-sm">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-grafite-600">
          Não cobramos por recurso: a academia pequena tem o mesmo sistema da grande. Também não há taxa de
          instalação nem fidelidade no plano mensal.
        </p>
      </Cartao>

      {c && (
        <Cartao titulo="Para experimentar">
          <ul className="flex flex-col gap-2 text-sm">
            <li>
              <strong>{c.dias_sem_codigo} dias grátis</strong> para qualquer academia, sem cartão de crédito.
            </li>
            <li>
              <strong>{c.dias_com_codigo} dias grátis</strong> para quem tem o código do livro{' '}
              <em>A Academia que Ninguém Copia</em>.
            </li>
            {c.desconto_leitor_pct > 0 && (
              <li>
                <strong>{c.desconto_leitor_pct}% de desconto</strong> nos primeiros {c.meses_desconto_leitor}{' '}
                meses para quem chega pelo livro.
              </li>
            )}
          </ul>
        </Cartao>
      )}

      <Cartao titulo="Como a faixa é contada">
        <p className="text-sm text-grafite-600">
          A faixa segue a <strong>média de alunos ativos dos últimos 30 dias</strong>, e não o número de um
          dia qualquer. Assim um mês cheio não te joga para a faixa de cima por causa de um pico, e você não
          precisa descadastrar ninguém no fim do mês para pagar menos — o que estragaria seus próprios
          indicadores. Se a média mudar de faixa, o valor muda na cobrança seguinte, e o sistema avisa antes.
        </p>
      </Cartao>

      <div className="flex flex-col items-center gap-3 py-4">
        <Link to="/comecar">
          <Botao>Começar o teste grátis</Botao>
        </Link>
        <p className="text-sm text-grafite-600">Sem cartão de crédito. Dá para cancelar quando quiser.</p>
      </div>
    </div>
  );
}
