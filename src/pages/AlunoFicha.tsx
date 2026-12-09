import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Copy, FileText, MessageCircle, Pencil, Plus, ShoppingBag } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import {
  ALTERNATIVA_MOTIVO, NOMES_AREA, NOMES_MOTIVO,
  type Area, type AlunoLista, type Cobranca, type Matricula, type MotivoCancelamento, type Plano, type Trancamento,
} from '../lib/tipos';
import { dataCurta, fimDoPlano, hojeISO, idade, lerValor, linkWhatsApp, mascaraCpf, mensagemErro, reais, somarDiasISO } from '../lib/util';
import { chamarFuncao } from '../lib/funcoes';
import { LinhaCobranca } from '../components/AcoesCobranca';
import { AcessoAluno } from '../components/AcessoAluno';
import { EspelhoAluno } from '../components/EspelhoAluno';
import { TecnicoAluno } from '../components/TecnicoAluno';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../components/ui';
import { SeloSituacao } from './Alunos';

function linkContrato(token: string) {
  return `${window.location.origin}/contrato/${token}`;
}

function NovaMatricula({ aluno, aoConcluir, aoCancelar }: { aluno: AlunoLista; aoConcluir: () => void; aoCancelar: () => void }) {
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [planoId, setPlanoId] = useState('');
  const [inicio, setInicio] = useState(hojeISO());
  const [diaVenc, setDiaVenc] = useState(String(Math.min(new Date().getDate(), 28)));
  const [desconto, setDesconto] = useState('0');
  const [parcelas, setParcelas] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    supabase
      .from('planos')
      .select('*')
      .eq('academia_id', aluno.academia_id)
      .eq('ativo', true)
      .order('nome')
      .then(({ data }) => setPlanos((data as Plano[]) ?? []));
  }, [aluno.academia_id]);

  const plano = planos.find((p) => p.id === planoId);
  const desc = lerValor(desconto) || 0;
  const liquido = plano ? plano.valor_total - desc : 0;
  const nParcelas = plano ? Number(parcelas) || plano.duracao_meses : 1;

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!plano) return setErro('Escolha um plano.');
    if (desc < 0 || desc > plano.valor_total) return setErro('Desconto inválido.');
    setErro('');
    setSalvando(true);
    const { error } = await supabase.rpc('matricular', {
      p_aluno: aluno.id,
      p_plano: plano.id,
      p_data_inicio: inicio,
      p_dia_vencimento: Number(diaVenc),
      p_desconto: desc,
      p_unidade: aluno.unidade_id,
      p_parcelas: nParcelas,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoConcluir();
  }

  if (planos.length === 0) {
    return (
      <Aviso tipo="alerta">
        Não há planos ativos. <Link to="/app/planos" className="font-semibold underline">Cadastre um plano</Link> para matricular.
      </Aviso>
    );
  }

  return (
    <form onSubmit={confirmar} className="grid gap-4 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Selecao id="m-plano" rotulo="Plano" required value={planoId} onChange={(e) => { setPlanoId(e.target.value); setParcelas(''); }}>
          <option value="">Escolha…</option>
          {planos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome} — {reais(p.valor_total)}
            </option>
          ))}
        </Selecao>
      </div>
      <Campo id="m-inicio" rotulo="Início" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
      <Campo id="m-venc" rotulo="Dia de vencimento" type="number" min={1} max={28} required value={diaVenc} onChange={(e) => setDiaVenc(e.target.value)} />
      <Campo id="m-desc" rotulo="Desconto (R$)" inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
      {plano && plano.duracao_meses > 1 && (
        <Selecao id="m-parc" rotulo="Pagamento" value={String(nParcelas)} onChange={(e) => setParcelas(e.target.value)}>
          {Array.from({ length: plano.duracao_meses }, (_, i) => plano.duracao_meses - i).map((n) => (
            <option key={n} value={n}>
              {n === 1 ? `À vista — ${reais(liquido)}` : `${n} parcelas de ${reais(liquido / n)}`}
            </option>
          ))}
        </Selecao>
      )}
      {plano && (
        <div className="rounded-xl bg-white p-4 text-sm sm:col-span-2">
          <p className="font-semibold">{plano.areas.map((a) => NOMES_AREA[a]).join(' + ')}</p>
          <p className="mt-1 text-grafite-600">
            {dataCurta(inicio)} a {dataCurta(fimDoPlano(inicio, plano.duracao_meses))} · {reais(liquido)}
            {plano.duracao_meses > 1 && ` (${reais(liquido / plano.duracao_meses)}/mês)`}
            {plano.taxa_matricula > 0 && ` + matrícula ${reais(plano.taxa_matricula)}`}
          </p>
          <p className="mt-1 text-grafite-600">
            {nParcelas === 1 ? 'Uma cobrança' : `${nParcelas} mensalidades`} {nParcelas === 1 ? 'gerada' : 'geradas'}: a primeira vence no início
            {nParcelas > 1 && ` e as demais todo dia ${diaVenc}`}.
          </p>
          {!aluno.cpf && !aluno.responsavel_cpf && (
            <p className="mt-2 text-red-700">O aluno está sem CPF: complete o cadastro para que ele possa assinar o contrato.</p>
          )}
        </div>
      )}
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Confirmar matrícula
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function Trancar({ m, usados, maxDias, aoConcluir, aoCancelar }: { m: Matricula; usados: number; maxDias: number; aoConcluir: () => void; aoCancelar: () => void }) {
  const [inicio, setInicio] = useState(hojeISO());
  const [fim, setFim] = useState(somarDiasISO(hojeISO(), Math.max(0, Math.min(29, maxDias - usados - 1))));
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const restantes = maxDias - usados;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.rpc('trancar_matricula', { p_matricula: m.id, p_inicio: inicio, p_fim: fim, p_motivo: motivo || null });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoConcluir();
  }

  return (
    <form onSubmit={enviar} className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
      <p className="text-sm sm:col-span-2">
        Restam {restantes} dias de trancamento neste plano. A data final do contrato é estendida pelo mesmo período.
      </p>
      <Campo id={`t-ini-${m.id}`} rotulo="De" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
      <Campo id={`t-fim-${m.id}`} rotulo="Até" type="date" required value={fim} onChange={(e) => setFim(e.target.value)} />
      <div className="sm:col-span-2">
        <Campo id={`t-mot-${m.id}`} rotulo="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </div>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Trancar
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Voltar
        </Botao>
      </div>
    </form>
  );
}

function Cancelar({ m, aoConcluir, aoCancelar, oferecerTrancamento }: { m: Matricula; aoConcluir: () => void; aoCancelar: () => void; oferecerTrancamento: () => void }) {
  const [motivo, setMotivo] = useState<MotivoCancelamento | ''>('');
  const [detalhe, setDetalhe] = useState('');
  const [multa, setMulta] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    supabase.rpc('multa_sugerida', { p_matricula: m.id }).then(({ data }) => setMulta(data != null ? Number(data).toFixed(2).replace('.', ',') : '0'));
  }, [m.id]);

  const alternativa = motivo ? ALTERNATIVA_MOTIVO[motivo] : undefined;
  const sugereTrancar = motivo === 'viagem' || motivo === 'saude' || motivo === 'lesao';

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!motivo) return setErro('Escolha o motivo.');
    setSalvando(true);
    const { error } = await supabase.rpc('cancelar_matricula', {
      p_matricula: m.id,
      p_motivo: motivo,
      p_detalhe: detalhe || null,
      p_multa: multa === '' ? null : Number(multa.replace(',', '.')),
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoConcluir();
  }

  return (
    <form onSubmit={enviar} className="mt-3 grid gap-3 rounded-xl border border-red-200 bg-red-50/40 p-4">
      <p className="text-sm font-semibold">Antes de cancelar, entenda o motivo real.</p>
      <Selecao id={`c-mot-${m.id}`} rotulo="Motivo" required value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoCancelamento)}>
        <option value="">Escolha…</option>
        {Object.entries(NOMES_MOTIVO).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </Selecao>
      {alternativa && (
        <Aviso tipo="alerta">
          {alternativa}{' '}
          {sugereTrancar && m.status === 'ativa' && (
            <button type="button" onClick={oferecerTrancamento} className="font-semibold text-brand-dark underline">
              Trancar em vez de cancelar
            </button>
          )}
        </Aviso>
      )}
      <Campo id={`c-det-${m.id}`} rotulo="O que o aluno disse" value={detalhe} onChange={(e) => setDetalhe(e.target.value)} />
      <Campo id={`c-mul-${m.id}`} rotulo="Multa (R$)" inputMode="decimal" dica="Sugerida pela regra do plano. Pode ser ajustada ou zerada." value={multa} onChange={(e) => setMulta(e.target.value)} />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" variante="perigo" carregando={salvando}>
          Confirmar cancelamento
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Voltar
        </Botao>
      </div>
    </form>
  );
}

function GerarMensalidades({ m, aoConcluir }: { m: Matricula; aoConcluir: () => void }) {
  const [n, setN] = useState(String(m.duracao_meses));
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const liq = m.valor_total - m.desconto;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-brand-soft p-3">
      <p className="w-full text-sm">Esta matrícula foi feita antes do financeiro e ainda não tem mensalidades.</p>
      <Selecao id={`gm-${m.id}`} rotulo="Parcelas" value={n} onChange={(e) => setN(e.target.value)}>
        {Array.from({ length: m.duracao_meses }, (_, i) => m.duracao_meses - i).map((k) => (
          <option key={k} value={k}>
            {k === 1 ? `À vista — ${reais(liq)}` : `${k} × ${reais(liq / k)}`}
          </option>
        ))}
      </Selecao>
      <Botao
        carregando={ocupado}
        onClick={async () => {
          setOcupado(true);
          const { error } = await supabase.rpc('gerar_mensalidades', { p_matricula: m.id, p_parcelas: Number(n) });
          setOcupado(false);
          if (error) return setErro(mensagemErro(error));
          aoConcluir();
        }}
      >
        Gerar mensalidades
      </Botao>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}

const NOMES_DEBITO = { pendente: 'aguardando o aluno cadastrar o cartão', ativo: 'ativo', pausado: 'pausado', cancelado: 'cancelado' } as const;

function DebitoAutomatico({ m, aluno, aoMudar }: { m: Matricula; aluno: AlunoLista; aoMudar: () => void }) {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  async function acao(a: 'ativar' | 'cancelar' | 'atualizar') {
    if (a === 'cancelar' && !window.confirm('Cancelar o débito automático no cartão?')) return;
    setErro('');
    setOcupado(a);
    const r = await chamarFuncao<{ link?: string }>('mp-debito', { matricula_id: m.id, acao: a });
    setOcupado(null);
    if (r.erro) return setErro(r.erro);
    aoMudar();
  }

  const tel = aluno.responsavel_telefone || aluno.telefone;
  const situacao = m.debito_automatico;
  return (
    <div className="mt-3 rounded-xl border border-grafite-200 p-3">
      <p className="text-sm">
        <span className="font-semibold">Débito automático no cartão:</span>{' '}
        {situacao && situacao !== 'cancelado' ? NOMES_DEBITO[situacao] : 'desligado'}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(!situacao || situacao === 'cancelado') && (
          <Botao variante="secundario" carregando={ocupado === 'ativar'} onClick={() => void acao('ativar')}>
            Ativar débito automático
          </Botao>
        )}
        {situacao === 'pendente' && m.debito_link && (
          <>
            <Botao
              variante="secundario"
              onClick={() => {
                void navigator.clipboard.writeText(m.debito_link!);
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
              }}
            >
              {copiado ? 'Link copiado' : 'Copiar link do cartão'}
            </Botao>
            {tel && (
              <a
                href={linkWhatsApp(tel, `Oi, ${aluno.nome.split(' ')[0]}! Para ativar o débito automático do seu plano, cadastre o cartão neste link do Mercado Pago: ${m.debito_link}`)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Enviar no WhatsApp
              </a>
            )}
          </>
        )}
        {situacao && situacao !== 'cancelado' && (
          <>
            <Botao variante="fantasma" carregando={ocupado === 'atualizar'} onClick={() => void acao('atualizar')}>
              Atualizar situação
            </Botao>
            <Botao variante="fantasma" carregando={ocupado === 'cancelar'} onClick={() => void acao('cancelar')}>
              Desligar
            </Botao>
          </>
        )}
      </div>
      {erro && (
        <div className="mt-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
    </div>
  );
}

function CobrancaAvulsa({ aluno, aoConcluir, aoCancelar }: { aluno: AlunoLista; aoConcluir: () => void; aoCancelar: () => void }) {
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [venc, setVenc] = useState(hojeISO());
  const [area, setArea] = useState<Area | ''>('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const v = lerValor(valor);
        if (!(v > 0)) return setErro('Valor inválido.');
        setSalvando(true);
        const { error } = await supabase.rpc('criar_cobranca_avulsa', {
          p_aluno: aluno.id, p_descricao: descricao, p_valor: v, p_vencimento: venc, p_area: area || null,
        });
        setSalvando(false);
        if (error) return setErro(mensagemErro(error));
        aoConcluir();
      }}
      className="mb-4 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <Campo id="av-desc" rotulo="Descrição" required minLength={2} placeholder="Ex.: avaliação física, camiseta, diária" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      <Campo id="av-valor" rotulo="Valor (R$)" inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} />
      <Campo id="av-venc" rotulo="Vencimento" type="date" required value={venc} onChange={(e) => setVenc(e.target.value)} />
      <Selecao id="av-area" rotulo="Centro de custo" value={area} onChange={(e) => setArea(e.target.value as Area | '')}>
        <option value="">Geral / administrativo</option>
        {(Object.keys(NOMES_AREA) as Area[]).map((a) => (
          <option key={a} value={a}>
            {NOMES_AREA[a]}
          </option>
        ))}
      </Selecao>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Criar cobrança
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function FinanceiroAluno({ aluno, cobrancas, aoMudar }: { aluno: AlunoLista; cobrancas: Cobranca[]; aoMudar: () => void }) {
  const { podeGravar } = useSessao();
  const [avulsa, setAvulsa] = useState(false);
  const [verTodas, setVerTodas] = useState(false);
  const abertas = cobrancas.filter((c) => c.status === 'aberta');
  const outras = cobrancas.filter((c) => c.status !== 'aberta');
  const emAtraso = abertas.filter((c) => c.situacao === 'atrasada').reduce((s, c) => s + Number(c.valor_atualizado), 0);
  return (
    <Cartao
      titulo="Financeiro"
      acao={
        podeGravar ? (
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/app/loja?aluno=${aluno.id}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 bg-white px-4 text-sm font-semibold hover:bg-grafite-100"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Vender na loja
            </Link>
            {!avulsa && (
              <Botao variante="secundario" onClick={() => setAvulsa(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Cobrança avulsa
              </Botao>
            )}
          </div>
        ) : undefined
      }
    >
      {emAtraso > 0 && (
        <div className="mb-3">
          <Aviso tipo="erro">Em atraso: {reais(emAtraso)} (com multa e juros).</Aviso>
        </div>
      )}
      {avulsa && <CobrancaAvulsa aluno={aluno} aoCancelar={() => setAvulsa(false)} aoConcluir={() => { setAvulsa(false); aoMudar(); }} />}
      {cobrancas.length === 0 ? (
        <p className="text-sm text-grafite-600">Nenhuma cobrança.</p>
      ) : (
        <>
          <p className="text-sm font-semibold">Em aberto ({abertas.length})</p>
          {abertas.length === 0 ? (
            <p className="py-2 text-sm text-grafite-600">Tudo em dia.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {abertas.map((c) => (
                <LinhaCobranca key={c.id} c={c} aoMudar={aoMudar} mostrarAluno={false} />
              ))}
            </ul>
          )}
          {outras.length > 0 && (
            <>
              <button type="button" onClick={() => setVerTodas(!verTodas)} className="mt-3 text-sm font-semibold text-brand-dark hover:underline">
                {verTodas ? 'Esconder histórico' : `Ver histórico (${outras.length})`}
              </button>
              {verTodas && (
                <ul className="divide-y divide-grafite-200">
                  {outras.map((c) => (
                    <LinhaCobranca key={c.id} c={c} aoMudar={aoMudar} mostrarAluno={false} />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </Cartao>
  );
}

export function AlunoFicha() {
  const { id = '' } = useParams();
  const { atual, podeGravar } = useSessao();
  const veFinanceiro = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel);
  const podeAtender = veFinanceiro && podeGravar;
  const [aluno, setAluno] = useState<AlunoLista | null | undefined>(undefined);
  const [matriculas, setMatriculas] = useState<Matricula[]>([]);
  const [trancamentos, setTrancamentos] = useState<Trancamento[]>([]);
  const [planos, setPlanos] = useState<Record<string, Plano>>({});
  const [cobrancas, setCobrancas] = useState<Cobranca[]>([]);
  const [novaAberta, setNovaAberta] = useState(false);
  const [acao, setAcao] = useState<{ tipo: 'trancar' | 'cancelar'; id: string } | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [copiado, setCopiado] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: a }, { data: m }, { data: cb }] = await Promise.all([
      supabase.from('v_alunos').select('*').eq('id', id).maybeSingle(),
      supabase.from('matriculas').select('*').eq('aluno_id', id).order('data_inicio', { ascending: false }),
      supabase.from('v_cobrancas').select('*').eq('aluno_id', id).order('vencimento'),
    ]);
    setCobrancas((cb as Cobranca[]) ?? []);
    setAluno((a as AlunoLista) ?? null);
    const lista = (m as Matricula[]) ?? [];
    setMatriculas(lista);
    if (lista.length) {
      const [{ data: t }, { data: p }] = await Promise.all([
        supabase.from('trancamentos').select('*').in('matricula_id', lista.map((x) => x.id)).order('inicio'),
        supabase.from('planos').select('*').in('id', [...new Set(lista.map((x) => x.plano_id))]),
      ]);
      setTrancamentos((t as Trancamento[]) ?? []);
      setPlanos(Object.fromEntries(((p as Plano[]) ?? []).map((x) => [x.id, x])));
    }
  }, [id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (aluno === undefined) return <p className="text-sm text-grafite-600">Carregando…</p>;
  if (aluno === null) return <Aviso tipo="erro">Aluno não encontrado.</Aviso>;

  const anos = idade(aluno.data_nascimento);
  const vigente = matriculas.some((m) => m.status !== 'cancelada' && m.data_fim >= hojeISO());

  async function reativar(m: Matricula) {
    setMsg(null);
    const { error } = await supabase.rpc('reativar_matricula', { p_matricula: m.id });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMsg({ tipo: 'sucesso', texto: 'Matrícula reativada. Os dias de trancamento não usados foram devolvidos.' });
    await carregar();
  }

  async function copiar(token: string) {
    await navigator.clipboard.writeText(linkContrato(token));
    setCopiado(token);
    setTimeout(() => setCopiado(''), 2000);
  }

  const concluir = (texto: string) => async () => {
    setAcao(null);
    setNovaAberta(false);
    setMsg({ tipo: 'sucesso', texto });
    await carregar();
  };

  return (
    <>
      <Cabecalho
        titulo={aluno.nome}
        descricao={[anos !== null && `${anos} anos`, aluno.telefone, aluno.email].filter(Boolean).join(' · ') || undefined}
        acao={
          <div className="flex flex-wrap items-center gap-2">
            <SeloSituacao s={aluno.situacao} />
            {podeAtender && (
              <Link to={`/app/alunos/${aluno.id}/editar`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 bg-white px-4 text-sm font-semibold hover:bg-grafite-100">
                <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
              </Link>
            )}
          </div>
        }
      />

      <div className="flex flex-col gap-4">
        {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

        <Cartao
          titulo="Matrículas"
          acao={
            podeAtender && !novaAberta ? (
              <Botao onClick={() => setNovaAberta(true)} variante={vigente ? 'secundario' : 'primario'}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {vigente ? 'Nova matrícula' : 'Matricular'}
              </Botao>
            ) : undefined
          }
        >
          {novaAberta && (
            <div className="mb-4">
              <NovaMatricula aluno={aluno} aoCancelar={() => setNovaAberta(false)} aoConcluir={concluir('Matrícula criada e mensalidades geradas. Envie o contrato para o aluno assinar.')} />
            </div>
          )}
          {matriculas.length === 0 && !novaAberta && <p className="text-sm text-grafite-600">Nenhuma matrícula ainda.</p>}
          <ul className="flex flex-col gap-3">
            {matriculas.map((m) => {
              const plano = planos[m.plano_id];
              const usados = trancamentos
                .filter((t) => t.matricula_id === m.id)
                .reduce((s, t) => s + (new Date(t.fim_real ?? t.fim_previsto).getTime() - new Date(t.inicio).getTime()) / 86_400_000 + 1, 0);
              const msgWhats = `Olá, ${aluno.nome.split(' ')[0]}! Segue o contrato do seu plano ${m.plano_nome} para assinatura: ${linkContrato(m.contrato_token)}`;
              const telContrato = aluno.responsavel_telefone || aluno.telefone;
              return (
                <li key={m.id} className="rounded-xl border border-grafite-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{m.plano_nome}</p>
                      <p className="text-sm text-grafite-600">
                        {dataCurta(m.data_inicio)} a {dataCurta(m.data_fim)} · {reais(m.valor_total - m.desconto)} · vence dia {m.dia_vencimento}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        m.status === 'cancelada' ? 'bg-grafite-100 text-grafite-600' : m.status === 'trancada' ? 'bg-amber-50 text-amber-900' : m.data_fim < hojeISO() ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'
                      }`}
                    >
                      {m.status === 'cancelada' ? 'Cancelada' : m.status === 'trancada' ? 'Trancada' : m.data_fim < hojeISO() ? 'Vencida' : 'Ativa'}
                    </span>
                  </div>

                  {m.status === 'cancelada' ? (
                    <p className="mt-2 text-sm text-grafite-600">
                      Cancelada em {dataCurta(m.cancelada_em)} · {m.motivo_cancelamento && NOMES_MOTIVO[m.motivo_cancelamento]}
                      {m.detalhe_cancelamento && ` — "${m.detalhe_cancelamento}"`}
                      {m.multa_cancelamento != null && m.multa_cancelamento > 0 && ` · multa ${reais(m.multa_cancelamento)}`}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm">
                      Contrato:{' '}
                      {m.contrato_assinado_em ? (
                        <span className="font-semibold text-green-800">assinado por {m.assinatura_nome} em {dataCurta(m.contrato_assinado_em)}</span>
                      ) : (
                        <span className="font-semibold text-amber-900">aguardando assinatura</span>
                      )}
                    </p>
                  )}

                  {trancamentos.filter((t) => t.matricula_id === m.id).length > 0 && (
                    <p className="mt-1 text-sm text-grafite-600">
                      Trancamentos:{' '}
                      {trancamentos
                        .filter((t) => t.matricula_id === m.id)
                        .map((t) => `${dataCurta(t.inicio)} a ${dataCurta(t.fim_real ?? t.fim_previsto)}${t.motivo ? ` (${t.motivo})` : ''}`)
                        .join('; ')}
                    </p>
                  )}

                  {podeAtender && m.status !== 'cancelada' && !cobrancas.some((c) => c.matricula_id === m.id && c.tipo === 'mensalidade' && c.status !== 'cancelada') && (
                    <GerarMensalidades m={m} aoConcluir={concluir('Mensalidades geradas.')} />
                  )}
                  {veFinanceiro && m.status !== 'cancelada' && cobrancas.some((c) => c.matricula_id === m.id && c.tipo === 'mensalidade' && c.status === 'aberta') && (
                    <DebitoAutomatico m={m} aluno={aluno} aoMudar={() => void carregar()} />
                  )}

                  {m.status !== 'cancelada' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={linkContrato(m.contrato_token)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100">
                        <FileText className="h-4 w-4" aria-hidden="true" /> Contrato
                      </a>
                      {!m.contrato_assinado_em && (
                        <>
                          <Botao variante="secundario" onClick={() => void copiar(m.contrato_token)}>
                            <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === m.contrato_token ? 'Copiado' : 'Copiar link'}
                          </Botao>
                          {telContrato && (
                            <a href={linkWhatsApp(telContrato, msgWhats)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100">
                              <MessageCircle className="h-4 w-4" aria-hidden="true" /> Enviar no WhatsApp
                            </a>
                          )}
                        </>
                      )}
                      {podeAtender && m.status === 'ativa' && plano?.permite_trancamento && (
                        <Botao variante="secundario" onClick={() => setAcao({ tipo: 'trancar', id: m.id })}>
                          Trancar
                        </Botao>
                      )}
                      {podeAtender && m.status === 'trancada' && (
                        <Botao variante="secundario" onClick={() => void reativar(m)}>
                          Reativar agora
                        </Botao>
                      )}
                      {podeAtender && (
                        <Botao variante="perigo" onClick={() => setAcao({ tipo: 'cancelar', id: m.id })}>
                          Cancelar matrícula
                        </Botao>
                      )}
                    </div>
                  )}

                  {acao?.id === m.id && acao.tipo === 'trancar' && plano && (
                    <Trancar m={m} usados={usados} maxDias={plano.dias_max_trancamento} aoCancelar={() => setAcao(null)} aoConcluir={concluir('Matrícula trancada.')} />
                  )}
                  {acao?.id === m.id && acao.tipo === 'cancelar' && (
                    <Cancelar
                      m={m}
                      aoCancelar={() => setAcao(null)}
                      aoConcluir={async () => {
                        if (m.debito_automatico && m.debito_automatico !== 'cancelado') {
                          await chamarFuncao('mp-debito', { matricula_id: m.id, acao: 'cancelar' });
                        }
                        await concluir('Matrícula cancelada. Parcelas futuras foram canceladas; as vencidas continuam em aberto.')();
                      }}
                      oferecerTrancamento={() => setAcao({ tipo: 'trancar', id: m.id })}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Cartao>

        {veFinanceiro && <FinanceiroAluno aluno={aluno} cobrancas={cobrancas} aoMudar={() => void carregar()} />}

        <TecnicoAluno alunoId={aluno.id} />

        <AcessoAluno aluno={aluno} />

        <EspelhoAluno alunoId={aluno.id} />

        <Cartao titulo="Cadastro">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ['CPF', aluno.cpf ? mascaraCpf(aluno.cpf) : '—'],
              ['Nascimento', dataCurta(aluno.data_nascimento)],
              ['Endereço', [aluno.logradouro, aluno.numero, aluno.bairro, aluno.cidade && `${aluno.cidade}${aluno.uf ? `/${aluno.uf}` : ''}`].filter(Boolean).join(', ') || '—'],
              ['Emergência', [aluno.contato_emergencia_nome, aluno.contato_emergencia_tel].filter(Boolean).join(' · ') || '—'],
              ['Responsável', aluno.responsavel_nome ? `${aluno.responsavel_nome}${aluno.responsavel_telefone ? ` · ${aluno.responsavel_telefone}` : ''}` : '—'],
              ['Objetivo', aluno.objetivo || '—'],
              ['Como conheceu', aluno.como_conheceu || '—'],
              ['Uso de imagem', aluno.autoriza_imagem ? 'Autorizado' : 'Não autorizado'],
              ['Aluno desde', dataCurta(aluno.criado_em)],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-grafite-600">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {aluno.observacoes && <p className="mt-4 whitespace-pre-line rounded-xl bg-grafite-100 p-3 text-sm">{aluno.observacoes}</p>}
        </Cartao>
      </div>
    </>
  );
}
