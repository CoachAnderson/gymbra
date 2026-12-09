import { useCallback, useEffect, useState } from 'react';
import { Handshake, KeyRound, Power, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { hojeISO, lerValor, mensagemErro, reais, somarDiasISO, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Parceiro {
  id: string;
  tipo: 'wellhub' | 'totalpass' | 'outro';
  nome: string;
  gym_id: string | null;
  tem_chave: boolean;
  automatico: boolean;
  valor_repasse: number;
  conta_vaga: boolean;
  ativo: boolean;
  checkins_mes: number;
}

interface Linha {
  parceiro: string;
  tipo: string;
  validados: number;
  recusados: number;
  pessoas: number;
  valor_unitario: number;
  previsto: number;
}

const NOMES: Record<string, string> = { wellhub: 'Wellhub', totalpass: 'TotalPass', outro: 'Outro convênio' };

export function Parceiros() {
  const { atual } = useSessao();
  const academiaId = atual?.academia.id;
  const [lista, setLista] = useState<Parceiro[] | null>(null);
  const [conciliacao, setConciliacao] = useState<Linha[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Parceiro['tipo']>('wellhub');
  const [nome, setNome] = useState('Wellhub');
  const [gymId, setGymId] = useState('');
  const [chave, setChave] = useState('');
  const [automatico, setAutomatico] = useState(false);
  const [valor, setValor] = useState('');
  const [contaVaga, setContaVaga] = useState(true);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    if (!academiaId) return;
    const [{ data: p, error: e1 }, { data: c }] = await Promise.all([
      supabase.rpc('parceiros_da_academia', { p_academia: academiaId }),
      supabase.rpc('conciliacao_parceiros', {
        p_academia: academiaId,
        p_de: somarDiasISO(hojeISO(), -30),
        p_ate: hojeISO(),
      }),
    ]);
    if (e1) return setErro(mensagemErro(e1));
    setLista((p as Parceiro[]) ?? []);
    setConciliacao((c as Linha[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function limpar() {
    setEditando(null);
    setTipo('wellhub');
    setNome('Wellhub');
    setGymId('');
    setChave('');
    setAutomatico(false);
    setValor('');
    setContaVaga(true);
  }

  function editar(p: Parceiro) {
    setEditando(p.id);
    setTipo(p.tipo);
    setNome(p.nome);
    setGymId(p.gym_id ?? '');
    setChave('');
    setAutomatico(p.automatico);
    setValor(valorParaCampo(p.valor_repasse));
    setContaVaga(p.conta_vaga);
    setErro('');
    setOk('');
  }

  async function salvar() {
    if (!academiaId) return;
    setErro('');
    setOk('');
    if (nome.trim().length < 2) return setErro('Dê um nome ao parceiro.');
    setSalvando(true);
    const { error } = await supabase.rpc('salvar_parceiro', {
      p_academia: academiaId,
      p_tipo: tipo,
      p_nome: nome.trim(),
      p_gym_id: gymId.trim() || null,
      p_api_key: chave.trim() || null,
      p_automatico: automatico,
      p_valor: lerValor(valor),
      p_conta_vaga: contaVaga,
      p_id: editando,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setOk(editando ? 'Parceiro atualizado.' : 'Parceiro cadastrado.');
    limpar();
    void carregar();
  }

  async function ligarDesligar(p: Parceiro) {
    const { error } = await supabase.rpc('desligar_parceiro', { p_parceiro: p.id, p_ativo: !p.ativo });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const total = conciliacao.reduce((s, l) => s + Number(l.previsto), 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Handshake className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Wellhub, TotalPass e convênios</h2>
      </div>

      <Aviso tipo="info">
        A pessoa faz o check-in no aplicativo do parceiro, a recepção digita o código na tela de hoje e a
        catraca libera. Enquanto você não tiver a chave de API, a validação é essa, digitada — igual ao que
        se faz no portal do parceiro. Com a chave, o Gymbra confirma o check-in com o parceiro sozinho.
      </Aviso>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      <Cartao titulo={editando ? 'Alterar parceiro' : 'Cadastrar parceiro'}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao
            id="pa-tipo"
            rotulo="Parceiro"
            value={tipo}
            onChange={(e) => {
              const t = e.target.value as Parceiro['tipo'];
              setTipo(t);
              if (!editando) setNome(NOMES[t]);
            }}
          >
            <option value="wellhub">Wellhub</option>
            <option value="totalpass">TotalPass</option>
            <option value="outro">Outro convênio</option>
          </Selecao>
          <Campo id="pa-nome" rotulo="Como aparece na recepção" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Campo
            id="pa-gym"
            rotulo="Código da sua unidade no parceiro"
            value={gymId}
            onChange={(e) => setGymId(e.target.value)}
            dica="O parceiro informa esse código"
          />
          <Campo
            id="pa-valor"
            rotulo="Quanto você recebe por check-in"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            dica="Serve para conferir o repasse"
          />
          <Campo
            id="pa-chave"
            rotulo="Chave de API"
            type="password"
            value={chave}
            onChange={(e) => setChave(e.target.value)}
            dica={
              editando && lista?.find((p) => p.id === editando)?.tem_chave
                ? 'Já existe uma chave salva. Preencha só para trocar.'
                : 'Peça ao parceiro. No Wellhub é pelo e-mail integrations@gympass.com, depois de indicar o Gymbra como seu sistema de gestão no Portal do Parceiro.'
            }
          />
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={automatico}
              onChange={(e) => setAutomatico(e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            Validar sozinho, consultando o parceiro (precisa da chave)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={contaVaga}
              onChange={(e) => setContaVaga(e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            O visitante ocupa vaga nas aulas, junto com os alunos da casa
          </label>
        </div>

        <div className="mt-4 flex gap-2">
          <Botao onClick={() => void salvar()} carregando={salvando}>
            <Save className="h-4 w-4" aria-hidden="true" /> {editando ? 'Salvar' : 'Cadastrar'}
          </Botao>
          {editando && (
            <Botao variante="fantasma" onClick={limpar}>
              Cancelar
            </Botao>
          )}
        </div>
      </Cartao>

      <Cartao titulo="Parceiros cadastrados">
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.length === 0 ? (
          <p className="text-sm text-grafite-600">
            Nenhum parceiro ainda. Cadastre o Wellhub ou o TotalPass acima.
          </p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-semibold">
                    {p.nome}
                    {!p.ativo && <span className="ml-2 text-xs text-grafite-400">desligado</span>}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {p.checkins_mes} check-in{p.checkins_mes === 1 ? '' : 's'} neste mês ·{' '}
                    {p.valor_repasse > 0 ? `${reais(p.valor_repasse)} por check-in` : 'sem valor informado'} ·{' '}
                    {p.automatico && p.tem_chave ? (
                      <span className="inline-flex items-center gap-1 text-green-700">
                        <KeyRound className="h-3 w-3" aria-hidden="true" /> valida sozinho
                      </span>
                    ) : (
                      'validação digitada'
                    )}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Botao variante="fantasma" onClick={() => editar(p)}>
                    Alterar
                  </Botao>
                  <Botao variante="fantasma" onClick={() => void ligarDesligar(p)}>
                    <Power className="h-4 w-4" aria-hidden="true" /> {p.ativo ? 'Desligar' : 'Ligar'}
                  </Botao>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao titulo="Conferir o repasse — últimos 30 dias">
        {conciliacao.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum check-in de parceiro no período.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-grafite-200 text-left text-grafite-600">
                    <th className="py-2">Parceiro</th>
                    <th className="py-2">Validados</th>
                    <th className="py-2">Recusados</th>
                    <th className="py-2">Pessoas</th>
                    <th className="py-2 text-right">A receber</th>
                  </tr>
                </thead>
                <tbody>
                  {conciliacao.map((l) => (
                    <tr key={l.parceiro} className="border-b border-grafite-100">
                      <td className="py-2 font-semibold">{l.parceiro}</td>
                      <td className="py-2">{l.validados}</td>
                      <td className="py-2">{l.recusados}</td>
                      <td className="py-2">{l.pessoas}</td>
                      <td className="py-2 text-right">{reais(l.previsto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-grafite-600">
              Total a receber no período: <strong>{reais(total)}</strong>. Compare com o extrato do parceiro
              antes do pagamento; no Wellhub o repasse cai no dia 15 e se refere aos check-ins validados no
              mês anterior.
            </p>
          </>
        )}
      </Cartao>
    </div>
  );
}
