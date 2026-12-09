import { useCallback, useEffect, useState } from 'react';
import { PiggyBank, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { hojeISO, lerValor, mensagemErro, reais, somarDiasISO, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

interface Relatorio {
  distribuido: number;
  usado: number;
  treinos_premiados: number;
  alunos_premiados: number;
  saldo_em_aberto: number;
}

export function Cashback() {
  const { atual, recarregar } = useSessao();
  const a = atual?.academia;
  const [ativo, setAtivo] = useState(false);
  const [porTreino, setPorTreino] = useState('');
  const [teto, setTeto] = useState('');
  const [minimo, setMinimo] = useState('');
  const [validade, setValidade] = useState('180');
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!a) return;
    setAtivo(a.cashback_ativo ?? false);
    setPorTreino(valorParaCampo(a.cashback_por_treino ?? 0));
    setTeto(valorParaCampo(a.cashback_teto_mes ?? 0));
    setMinimo(valorParaCampo(a.cashback_minimo_resgate ?? 0));
    setValidade(String(a.cashback_validade_dias ?? 180));
  }, [a]);

  const carregar = useCallback(async () => {
    if (!a) return;
    const { data, error } = await supabase.rpc('relatorio_cashback', {
      p_academia: a.id,
      p_de: somarDiasISO(hojeISO(), -30),
      p_ate: hojeISO(),
    });
    if (error) return setErro(mensagemErro(error));
    setRel(data as Relatorio);
  }, [a]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar() {
    if (!a) return;
    setErro('');
    setOk('');
    const valor = lerValor(porTreino);
    if (ativo && valor <= 0) {
      return setErro('Diga quanto o aluno ganha por treino.');
    }
    const dias = Number(validade);
    if (!Number.isInteger(dias) || dias < 30 || dias > 1095) {
      return setErro('A validade do crédito precisa ficar entre 30 e 1095 dias.');
    }
    setSalvando(true);
    const { error } = await supabase
      .from('academias')
      .update({
        cashback_ativo: ativo,
        cashback_por_treino: valor,
        cashback_teto_mes: lerValor(teto),
        cashback_minimo_resgate: lerValor(minimo),
        cashback_validade_dias: dias,
      })
      .eq('id', a.id);
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setOk('Pronto. A partir do próximo check-in já vale.');
    await recarregar();
    void carregar();
  }

  if (!a) return null;

  const custoMes = rel ? rel.distribuido : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <PiggyBank className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Dinheiro de volta por treino</h2>
      </div>

      <Aviso tipo="info">
        O aluno ganha um valor cada vez que treina e usa esse crédito para abater a mensalidade. Conta
        um treino por dia, pela passagem na catraca. É o jeito mais direto de premiar quem aparece.
      </Aviso>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      <Cartao titulo="Como funciona na sua academia">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={ativo}
            onChange={(e) => setAtivo(e.target.checked)}
            className="h-4 w-4 accent-brand"
          />
          Ligar o dinheiro de volta
        </label>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Campo
            id="cb-treino"
            rotulo="O aluno ganha por treino"
            value={porTreino}
            onChange={(e) => setPorTreino(e.target.value)}
            dica="Por exemplo: 2,00"
          />
          <Campo
            id="cb-teto"
            rotulo="Teto por mês (0 = sem teto)"
            value={teto}
            onChange={(e) => setTeto(e.target.value)}
            dica="Protege o seu caixa nos meses cheios"
          />
          <Campo
            id="cb-min"
            rotulo="Mínimo para usar"
            value={minimo}
            onChange={(e) => setMinimo(e.target.value)}
            dica="0 = pode usar qualquer valor"
          />
          <Campo
            id="cb-validade"
            rotulo="O crédito vence em (dias)"
            value={validade}
            onChange={(e) => setValidade(e.target.value)}
            dica="Entre 30 e 1095"
          />
        </div>

        {ativo && lerValor(porTreino) > 0 && (
          <p className="mt-3 text-sm text-grafite-600">
            Quem treina 3 vezes por semana junta cerca de{' '}
            <strong>{reais(lerValor(porTreino) * 13)}</strong> por mês
            {lerValor(teto) > 0 && lerValor(porTreino) * 13 > lerValor(teto) && (
              <> — mas o teto corta em {reais(lerValor(teto))}</>
            )}
            .
          </p>
        )}

        <div className="mt-4">
          <Botao onClick={() => void salvar()} carregando={salvando}>
            <Save className="h-4 w-4" aria-hidden="true" /> Salvar
          </Botao>
        </div>
      </Cartao>

      <Cartao titulo="Últimos 30 dias">
        {!rel ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-sm text-grafite-600">Crédito que você deu</p>
              <p className="text-2xl font-bold">{reais(rel.distribuido)}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Já usado pelos alunos</p>
              <p className="text-2xl font-bold">{reais(rel.usado)}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Treinos premiados</p>
              <p className="text-2xl font-bold">{rel.treinos_premiados}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Alunos que ganharam</p>
              <p className="text-2xl font-bold">{rel.alunos_premiados}</p>
            </div>
          </div>
        )}
        {rel && (
          <p className="mt-3 text-sm text-grafite-600">
            Há {reais(rel.saldo_em_aberto)} de crédito na mão dos alunos esperando para ser usado. Esse
            valor vai sair da sua receita quando eles usarem, então conte com ele no fluxo de caixa.
            {custoMes > 0 && ` No último mês o programa custou ${reais(custoMes)}.`}
          </p>
        )}
      </Cartao>
    </div>
  );
}
