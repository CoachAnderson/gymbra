import { useCallback, useEffect, useState } from 'react';
import { Ban, FileText, RefreshCw, Save, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { chamarFuncao } from '../../lib/funcoes';
import { useSessao } from '../../contexts/Sessao';
import { dataCurta, hojeISO, lerValor, mensagemErro, reais, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Config {
  ativo: boolean;
  razao_social: string | null;
  inscricao_municipal: string | null;
  regime: 'mei' | 'simples' | 'presumido' | 'real';
  codigo_municipio: string | null;
  codigo_servico: string;
  descricao_servico: string;
  aliquota_iss: number;
  iss_retido_padrao: boolean;
  pct_trib_federal: number;
  pct_trib_municipal: number;
  serie: string;
  proximo_numero: number;
  emissor: 'nenhum' | 'focus' | 'plugnotas' | 'nacional';
  ambiente: 'homologacao' | 'producao';
  tem_credencial: boolean;
  emitir_ao_receber: boolean;
  observacao_nota: string | null;
}

interface Nota {
  id: string;
  numero: number;
  serie: string;
  numero_nfse: string | null;
  aluno: string;
  descricao: string;
  valor_servico: number;
  aliquota_iss: number;
  valor_iss: number;
  iss_retido: boolean;
  status: 'rascunho' | 'na_fila' | 'enviada' | 'autorizada' | 'rejeitada' | 'cancelada';
  erro: string | null;
  link_pdf: string | null;
  criado_em: string;
}

interface Resumo {
  autorizadas: number;
  na_fila: number;
  rejeitadas: number;
  canceladas: number;
  valor_servicos: number;
  valor_iss: number;
  recebido_sem_nota: number;
}

const NOME_STATUS: Record<Nota['status'], string> = {
  rascunho: 'rascunho',
  na_fila: 'na fila',
  enviada: 'enviada',
  autorizada: 'autorizada',
  rejeitada: 'recusada',
  cancelada: 'cancelada',
};

const COR_STATUS: Record<Nota['status'], string> = {
  rascunho: 'text-grafite-400',
  na_fila: 'text-amber-800',
  enviada: 'text-amber-800',
  autorizada: 'text-green-700',
  rejeitada: 'text-red-700',
  cancelada: 'text-grafite-400',
};

function mesAtual() {
  return hojeISO().slice(0, 7);
}

export function NotaFiscal() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [c, setC] = useState<Config | null>(null);
  const [mes, setMes] = useState(mesAtual());
  const [notas, setNotas] = useState<Nota[]>([]);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [credencial, setCredencial] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso' | 'alerta' | 'info'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState('');

  const carregar = useCallback(async () => {
    const competencia = `${mes}-01`;
    const [{ data: cfg }, { data: ns }, { data: r }] = await Promise.all([
      supabase.rpc('ver_fiscal', { p_academia: academiaId }),
      supabase.rpc('notas_do_mes', { p_academia: academiaId, p_competencia: competencia }),
      supabase.rpc('resumo_fiscal', { p_academia: academiaId, p_competencia: competencia }),
    ]);
    const atualCfg = ((cfg as Config[]) ?? [])[0];
    setC(
      atualCfg ?? {
        ativo: false, razao_social: null, inscricao_municipal: null, regime: 'simples',
        codigo_municipio: null, codigo_servico: '060400',
        descricao_servico: 'Mensalidade de prática de atividade física',
        aliquota_iss: 0, iss_retido_padrao: false, pct_trib_federal: 0, pct_trib_municipal: 0,
        serie: '1', proximo_numero: 1, emissor: 'nenhum', ambiente: 'homologacao',
        tem_credencial: false, emitir_ao_receber: false, observacao_nota: null,
      },
    );
    setNotas((ns as Nota[]) ?? []);
    setResumo(r as Resumo);
  }, [academiaId, mes]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function mudar<K extends keyof Config>(campo: K, valor: Config[K]) {
    if (c) setC({ ...c, [campo]: valor });
  }

  async function salvar() {
    if (!c) return;
    setMsg(null);
    setOcupado('salvar');
    const { error } = await supabase.rpc('salvar_fiscal', {
      p_academia: academiaId,
      p_ativo: c.ativo,
      p_razao: c.razao_social,
      p_im: c.inscricao_municipal,
      p_regime: c.regime,
      p_municipio: c.codigo_municipio,
      p_servico: c.codigo_servico,
      p_descricao: c.descricao_servico,
      p_aliquota: c.aliquota_iss,
      p_iss_retido: c.iss_retido_padrao,
      p_federal: c.pct_trib_federal,
      p_municipal: c.pct_trib_municipal,
      p_serie: c.serie,
      p_emissor: c.emissor,
      p_ambiente: c.ambiente,
      p_credencial: credencial.trim() || null,
      p_ao_receber: c.emitir_ao_receber,
      p_observacao: c.observacao_nota,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setCredencial('');
    setMsg({ tipo: 'sucesso', texto: 'Dados fiscais salvos.' });
    void carregar();
  }

  async function emitirMes() {
    setMsg(null);
    setOcupado('mes');
    const { data, error } = await supabase.rpc('gerar_notas_do_mes', {
      p_academia: academiaId,
      p_competencia: `${mes}-01`,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    const r = data as { geradas: number; falharam: number; motivos: string[] };
    setMsg({
      tipo: r.falharam > 0 ? 'alerta' : 'sucesso',
      texto:
        `${r.geradas} nota${r.geradas === 1 ? '' : 's'} na fila.` +
        (r.falharam > 0 ? ` ${r.falharam} não deu: ${r.motivos.slice(0, 3).join(' · ')}` : ''),
    });
    void carregar();
  }

  async function transmitir() {
    setMsg(null);
    setOcupado('transmitir');
    const { dados, erro } = await chamarFuncao<{ enviadas: number; recusadas: number; motivos: string[] }>(
      'nota-emitir',
      { academia_id: academiaId },
    );
    setOcupado('');
    if (erro) {
      setMsg({ tipo: 'erro', texto: erro });
      void carregar();
      return;
    }
    setMsg({
      tipo: (dados?.recusadas ?? 0) > 0 ? 'alerta' : 'sucesso',
      texto:
        `${dados?.enviadas ?? 0} autorizada(s), ${dados?.recusadas ?? 0} recusada(s).` +
        ((dados?.motivos?.length ?? 0) > 0 ? ` ${dados?.motivos.slice(0, 3).join(' · ')}` : ''),
    });
    void carregar();
  }

  async function cancelar(n: Nota) {
    const motivo = window.prompt('Por que esta nota está sendo cancelada? (mínimo 10 letras)');
    if (!motivo) return;
    const { error } = await supabase.rpc('cancelar_nota', { p_nota: n.id, p_motivo: motivo });
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setMsg({ tipo: 'alerta', texto: `Nota ${n.numero} cancelada.` });
    void carregar();
  }

  async function reenviar(n: Nota) {
    const { error } = await supabase.rpc('reenviar_nota', { p_nota: n.id });
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    void carregar();
  }

  if (!c) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <FileText className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Nota fiscal de serviço</h2>
      </div>

      <Aviso tipo="info">
        A nota sai da cobrança recebida, uma a uma ou em lote no fim do mês. Desde 2026 a NFS-e segue um leiaute
        único no país, e quem transmite ao ambiente nacional precisa do certificado digital A1 da academia — por
        isso você escolhe aqui por onde ela vai, e cola a credencial desse emissor.
      </Aviso>

      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      <Cartao titulo="Dados fiscais da academia">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={c.ativo}
            onChange={(e) => mudar('ativo', e.target.checked)}
            className="h-4 w-4 accent-brand"
          />
          Emitir nota fiscal pelo Gymbra
        </label>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Campo
            id="nf-razao"
            rotulo="Razão social"
            value={c.razao_social ?? ''}
            onChange={(e) => mudar('razao_social', e.target.value)}
          />
          <Campo
            id="nf-im"
            rotulo="Inscrição municipal"
            value={c.inscricao_municipal ?? ''}
            onChange={(e) => mudar('inscricao_municipal', e.target.value)}
          />
          <Selecao
            id="nf-regime"
            rotulo="Regime"
            value={c.regime}
            onChange={(e) => mudar('regime', e.target.value as Config['regime'])}
          >
            <option value="mei">MEI</option>
            <option value="simples">Simples Nacional</option>
            <option value="presumido">Lucro presumido</option>
            <option value="real">Lucro real</option>
          </Selecao>
          <Campo
            id="nf-municipio"
            rotulo="Código IBGE do município"
            value={c.codigo_municipio ?? ''}
            onChange={(e) => mudar('codigo_municipio', e.target.value.replace(/\D/g, '').slice(0, 7))}
            dica="7 dígitos. Tupã-SP é 3555000"
          />
          <Campo
            id="nf-servico"
            rotulo="Código de tributação nacional"
            value={c.codigo_servico}
            onChange={(e) => mudar('codigo_servico', e.target.value.replace(/\D/g, '').slice(0, 6))}
            dica="Academia costuma ser 060400 (item 6.04 da LC 116)"
          />
          <Campo
            id="nf-aliq"
            rotulo="Alíquota do ISS (%)"
            value={valorParaCampo(c.aliquota_iss)}
            onChange={(e) => mudar('aliquota_iss', lerValor(e.target.value))}
            dica="A prefeitura informa. Com ISS retido o mínimo é 1,8%"
          />
          <Campo
            id="nf-desc"
            rotulo="Descrição do serviço"
            value={c.descricao_servico}
            onChange={(e) => mudar('descricao_servico', e.target.value)}
          />
          <Campo
            id="nf-serie"
            rotulo="Série"
            value={c.serie}
            onChange={(e) => mudar('serie', e.target.value)}
          />
          <Campo
            id="nf-obs"
            rotulo="Observação que vai na nota"
            value={c.observacao_nota ?? ''}
            onChange={(e) => mudar('observacao_nota', e.target.value)}
          />
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={c.iss_retido_padrao}
              onChange={(e) => mudar('iss_retido_padrao', e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            ISS retido pelo tomador
            <span className="text-grafite-400">
              — exige CPF e endereço do aluno no cadastro, e alíquota de pelo menos 1,8%
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={c.emitir_ao_receber}
              onChange={(e) => mudar('emitir_ao_receber', e.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            Pôr a nota na fila assim que a cobrança for recebida
          </label>
        </div>

        <p className="mt-4 text-sm font-semibold">Por onde a nota é transmitida</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Selecao
            id="nf-emissor"
            rotulo="Emissor"
            value={c.emissor}
            onChange={(e) => mudar('emissor', e.target.value as Config['emissor'])}
          >
            <option value="nenhum">— escolher —</option>
            <option value="focus">Focus NFe</option>
            <option value="plugnotas">PlugNotas</option>
            <option value="nacional">Direto no ambiente nacional (ainda não ligado)</option>
          </Selecao>
          <Selecao
            id="nf-ambiente"
            rotulo="Ambiente"
            value={c.ambiente}
            onChange={(e) => mudar('ambiente', e.target.value as Config['ambiente'])}
          >
            <option value="homologacao">Homologação (teste)</option>
            <option value="producao">Produção (vale de verdade)</option>
          </Selecao>
          <Campo
            id="nf-cred"
            rotulo="Credencial do emissor"
            type="password"
            value={credencial}
            onChange={(e) => setCredencial(e.target.value)}
            dica={c.tem_credencial ? 'Já existe uma salva. Preencha só para trocar.' : 'O emissor fornece'}
          />
        </div>

        {c.emissor === 'nacional' && (
          <Aviso tipo="alerta">
            O envio direto ao ambiente nacional depende do certificado digital A1 da academia, que assina a DPS.
            Essa parte ainda não está ligada: escolha um emissor, que cuida do certificado e da assinatura.
          </Aviso>
        )}

        <div className="mt-4">
          <Botao onClick={() => void salvar()} carregando={ocupado === 'salvar'} disabled={!podeGravar}>
            <Save className="h-4 w-4" aria-hidden="true" /> Salvar
          </Botao>
        </div>
      </Cartao>

      <Cartao
        titulo="Notas do mês"
        acao={
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            aria-label="Mês das notas"
            className="rounded-lg border border-grafite-200 px-2 py-1 text-sm"
          />
        }
      >
        {resumo && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-sm text-grafite-600">Autorizadas</p>
              <p className="text-2xl font-bold text-green-700">{resumo.autorizadas}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Na fila</p>
              <p className="text-2xl font-bold">{resumo.na_fila}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">Recusadas</p>
              <p className="text-2xl font-bold text-red-700">{resumo.rejeitadas}</p>
            </div>
            <div>
              <p className="text-sm text-grafite-600">ISS do mês</p>
              <p className="text-2xl font-bold">{reais(resumo.valor_iss)}</p>
            </div>
          </div>
        )}

        {resumo && resumo.recebido_sem_nota > 0 && (
          <Aviso tipo="alerta">
            {resumo.recebido_sem_nota} cobrança(s) recebida(s) neste mês ainda sem nota.
          </Aviso>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Botao onClick={() => void emitirMes()} carregando={ocupado === 'mes'} disabled={!podeGravar || !c.ativo}>
            <FileText className="h-4 w-4" aria-hidden="true" /> Gerar as notas do mês
          </Botao>
          <Botao
            variante="secundario"
            onClick={() => void transmitir()}
            carregando={ocupado === 'transmitir'}
            disabled={!podeGravar || !c.ativo || (resumo?.na_fila ?? 0) === 0}
          >
            <Send className="h-4 w-4" aria-hidden="true" /> Transmitir a fila
          </Botao>
        </div>

        {notas.length === 0 ? (
          <p className="mt-4 text-sm text-grafite-600">Nenhuma nota neste mês.</p>
        ) : (
          <ul className="mt-4 divide-y divide-grafite-200">
            {notas.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {n.numero_nfse ? `NFS-e ${n.numero_nfse}` : `Nº ${n.numero}/${n.serie}`} · {n.aluno}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {reais(n.valor_servico)} · ISS {reais(n.valor_iss)}
                    {n.iss_retido && ' (retido)'} · {dataCurta(n.criado_em)} ·{' '}
                    <span className={COR_STATUS[n.status]}>{NOME_STATUS[n.status]}</span>
                  </p>
                  {n.erro && <p className="text-sm text-red-700">{n.erro}</p>}
                </div>
                <div className="flex gap-2">
                  {n.link_pdf && (
                    <a
                      href={n.link_pdf}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-soft"
                    >
                      Ver PDF
                    </a>
                  )}
                  {n.status === 'rejeitada' && (
                    <Botao variante="fantasma" onClick={() => void reenviar(n)} disabled={!podeGravar}>
                      <RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar de novo
                    </Botao>
                  )}
                  {n.status !== 'cancelada' && (
                    <Botao variante="fantasma" onClick={() => void cancelar(n)} disabled={!podeGravar}>
                      <Ban className="h-4 w-4" aria-hidden="true" /> Cancelar
                    </Botao>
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
