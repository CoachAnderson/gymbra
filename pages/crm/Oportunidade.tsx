import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, HelpCircle, MessageCircle, Phone, ShieldQuestion } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  ETAPAS, NOMES_AREA, NOMES_CANAL, NOMES_ETAPA, DICA_ETAPA, NOMES_MOTIVO_PERDA,
  type CanalContato, type EtapaFunil, type Interacao, type ItemRoteiro, type MotivoPerda, type Oportunidade as Op,
} from '../../lib/tipos';
import { dataCurta, hojeISO, linkWhatsApp, mensagemErro, reais, somarDiasISO } from '../../lib/util';
import { Cabecalho } from '../../components/Layout';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { SoAtendimento } from './CrmLayout';

function quando(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function Coach({ itens }: { itens: ItemRoteiro[] }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const perguntas = itens.filter((i) => i.tipo === 'pergunta');
  const objecoes = itens.filter((i) => i.tipo === 'objecao');
  if (itens.length === 0) {
    return (
      <Cartao titulo="Coach de vendas">
        <p className="text-sm text-grafite-600">
          O roteiro ainda não foi criado.{' '}
          <Link to="/app/vendas/coach" className="font-semibold text-brand-dark underline">
            Criar o roteiro
          </Link>
          .
        </p>
      </Cartao>
    );
  }
  return (
    <Cartao titulo="Coach de vendas">
      <p className="-mt-2 mb-3 text-sm text-grafite-600">Pergunte antes de oferecer. Quem fala mais no atendimento é quem compra.</p>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <HelpCircle className="h-4 w-4 text-brand" aria-hidden="true" /> Perguntas
      </p>
      <ol className="mb-4 flex flex-col gap-1.5">
        {perguntas.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setAberto(aberto === p.id ? null : p.id)} className="w-full rounded-xl bg-grafite-100 px-3 py-2 text-left text-sm font-semibold hover:bg-grafite-200">
              {p.titulo}
            </button>
            {aberto === p.id && <p className="px-3 py-2 text-sm text-grafite-600">{p.texto}</p>}
          </li>
        ))}
      </ol>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <ShieldQuestion className="h-4 w-4 text-brand" aria-hidden="true" /> Se ela disser…
      </p>
      <ul className="flex flex-col gap-1.5">
        {objecoes.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => setAberto(aberto === o.id ? null : o.id)} className="w-full rounded-xl bg-grafite-100 px-3 py-2 text-left text-sm font-semibold hover:bg-grafite-200">
              “{o.titulo}”
            </button>
            {aberto === o.id && <p className="px-3 py-2 text-sm text-grafite-600">{o.texto}</p>}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

export function Oportunidade() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const { atual, podeGravar } = useSessao();
  const gere = ['dono', 'coordenador'].includes(atual!.papel);
  const [o, setO] = useState<Op | null | undefined>(undefined);
  const [interacoes, setInteracoes] = useState<Interacao[]>([]);
  const [roteiro, setRoteiro] = useState<ItemRoteiro[]>([]);
  const [equipe, setEquipe] = useState<{ usuario_id: string; nome: string }[]>([]);
  const [canal, setCanal] = useState<CanalContato>('whatsapp');
  const [texto, setTexto] = useState('');
  const [etapa, setEtapa] = useState<EtapaFunil | ''>('');
  const [retorno, setRetorno] = useState(somarDiasISO(hojeISO(), 2));
  const [painel, setPainel] = useState<'experimental' | 'perder' | null>(null);
  const [expQuando, setExpQuando] = useState('');
  const [expProfessor, setExpProfessor] = useState('');
  const [motivo, setMotivo] = useState<MotivoPerda | ''>('');
  const [detalhe, setDetalhe] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [op, inter, rot, eq] = await Promise.all([
      supabase.from('v_oportunidades').select('*').eq('id', id).maybeSingle(),
      supabase.from('interacoes').select('*').eq('oportunidade_id', id).order('feito_em', { ascending: false }),
      supabase.from('roteiro_vendas').select('*').eq('academia_id', atual!.academia.id).eq('ativo', true).order('ordem'),
      supabase.from('membros').select('usuario_id, perfis(nome)').eq('academia_id', atual!.academia.id).eq('ativo', true),
    ]);
    setO((op.data as Op) ?? null);
    setInteracoes((inter.data as Interacao[]) ?? []);
    setRoteiro((rot.data as ItemRoteiro[]) ?? []);
    const membros = (eq.data ?? []) as unknown as { usuario_id: string; perfis: { nome: string } | { nome: string }[] | null }[];
    setEquipe(membros.map((m) => ({ usuario_id: m.usuario_id, nome: (Array.isArray(m.perfis) ? m.perfis[0]?.nome : m.perfis?.nome) ?? 'Sem nome' })));
  }, [id, atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (o === undefined) return <p className="text-sm text-grafite-600">Carregando…</p>;
  if (o === null) return <Aviso tipo="erro">Oportunidade não encontrada.</Aviso>;
  const fechada = o.etapa === 'ganha' || o.etapa === 'perdida';

  async function anotar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('registrar_interacao', {
      p_oportunidade: id, p_canal: canal, p_texto: texto || null, p_etapa: etapa || null, p_proximo_contato: retorno || null,
    });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setTexto('');
    setEtapa('');
    await carregar();
  }

  async function agendar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('agendar_experimental', {
      p_oportunidade: id, p_quando: new Date(expQuando).toISOString(), p_area: o!.areas[0] ?? null, p_professor: expProfessor || null,
    });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setPainel(null);
    await carregar();
  }

  async function ganhar() {
    if (!window.confirm('Fechar a venda? A pessoa vira aluno e sai do funil.')) return;
    setOcupado(true);
    const { data, error } = await supabase.rpc('ganhar_oportunidade', { p_oportunidade: id });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    navegar(`/app/alunos/${data as string}`);
  }

  async function perder(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    const { error } = await supabase.rpc('perder_oportunidade', { p_oportunidade: id, p_motivo: motivo, p_detalhe: detalhe || null });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setPainel(null);
    await carregar();
  }

  async function reabrir() {
    const { error } = await supabase.rpc('reabrir_oportunidade', { p_oportunidade: id, p_etapa: 'negociacao' });
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  return (
    <SoAtendimento>
      <Link to="/app/vendas" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-grafite-600 hover:text-grafite">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar ao funil
      </Link>
      <Cabecalho
        titulo={o.nome}
        descricao={[o.telefone, o.origem, o.parceria_nome && `convênio ${o.parceria_nome}`].filter(Boolean).join(' · ') || undefined}
        acao={
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${o.etapa === 'ganha' ? 'bg-green-50 text-green-800' : o.etapa === 'perdida' ? 'bg-grafite-100 text-grafite-600' : 'bg-brand-soft text-brand-dark'}`}>
            {NOMES_ETAPA[o.etapa]}
          </span>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-4">
          {erro && <Aviso tipo="erro">{erro}</Aviso>}

          {o.etapa === 'ganha' && o.aluno_id && (
            <Aviso tipo="sucesso">
              Virou aluno.{' '}
              <Link to={`/app/alunos/${o.aluno_id}`} className="font-semibold underline">
                Abrir a ficha e matricular
              </Link>
              .
            </Aviso>
          )}
          {o.etapa === 'perdida' && (
            <Aviso>
              Perdida: {o.motivo_perda && NOMES_MOTIVO_PERDA[o.motivo_perda]}
              {o.detalhe_perda && ` — ${o.detalhe_perda}`}
              {gere && podeGravar && (
                <>
                  {' '}
                  <button type="button" onClick={() => void reabrir()} className="font-semibold underline">
                    Reabrir
                  </button>
                </>
              )}
            </Aviso>
          )}

          <Cartao titulo="O que ela quer">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                ['Objetivo', o.objetivo || '—'],
                ['Interesse', o.areas.length ? o.areas.map((a) => NOMES_AREA[a]).join(', ') : '—'],
                ['Plano', o.plano_nome ?? '—'],
                ['Valor estimado', o.valor_estimado ? reais(o.valor_estimado) : '—'],
                ['Indicado por', o.indicador_nome ?? '—'],
                ['Responsável', o.responsavel_nome ?? '—'],
                ['No funil desde', dataCurta(o.criada_em.slice(0, 10))],
                ['Contatos feitos', String(o.contatos)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-grafite-600">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {o.telefone && (
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={linkWhatsApp(o.telefone, `Oi, ${o.nome.split(' ')[0]}! Aqui é da ${atual!.academia.nome}.`)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1f8f4e] px-4 text-sm font-semibold text-white hover:bg-[#187a41]"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                </a>
                <a href={`tel:${o.telefone.replace(/\D/g, '')}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-4 text-sm font-semibold hover:bg-grafite-100">
                  <Phone className="h-4 w-4" aria-hidden="true" /> Ligar
                </a>
              </div>
            )}
          </Cartao>

          {!fechada && podeGravar && (
            <Cartao titulo="Registrar contato">
              <p className="-mt-2 mb-3 text-sm text-grafite-600">{DICA_ETAPA[o.etapa]}</p>
              <form onSubmit={anotar} className="grid gap-3 sm:grid-cols-2">
                <Selecao id="i-canal" rotulo="Como falou" value={canal} onChange={(e) => setCanal(e.target.value as CanalContato)}>
                  {(Object.keys(NOMES_CANAL) as CanalContato[]).map((c) => (
                    <option key={c} value={c}>
                      {NOMES_CANAL[c]}
                    </option>
                  ))}
                </Selecao>
                <Selecao id="i-etapa" rotulo="Mover para" value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaFunil | '')}>
                  <option value="">Continua em {NOMES_ETAPA[o.etapa]}</option>
                  {ETAPAS.filter((x) => x !== o.etapa).map((x) => (
                    <option key={x} value={x}>
                      {NOMES_ETAPA[x]}
                    </option>
                  ))}
                </Selecao>
                <div className="sm:col-span-2">
                  <Campo id="i-texto" rotulo="O que foi conversado" value={texto} onChange={(e) => setTexto(e.target.value)} />
                </div>
                <Campo id="i-ret" rotulo="Voltar a falar em" type="date" value={retorno} onChange={(e) => setRetorno(e.target.value)} />
                <div className="flex items-end">
                  <Botao type="submit" carregando={ocupado}>
                    Salvar contato
                  </Botao>
                </div>
              </form>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-grafite-200 pt-4">
                <Botao variante="secundario" onClick={() => setPainel(painel === 'experimental' ? null : 'experimental')}>
                  Marcar aula experimental
                </Botao>
                <Botao onClick={() => void ganhar()} carregando={ocupado}>
                  Fechou! Virou aluno
                </Botao>
                <Botao variante="fantasma" onClick={() => setPainel(painel === 'perder' ? null : 'perder')}>
                  Marcar como perdida
                </Botao>
              </div>

              {painel === 'experimental' && (
                <form onSubmit={agendar} className="mt-3 grid gap-3 rounded-xl bg-grafite-100 p-4 sm:grid-cols-2">
                  <Campo id="e-quando" rotulo="Dia e hora" type="datetime-local" required value={expQuando} onChange={(e) => setExpQuando(e.target.value)} />
                  <Selecao id="e-prof" rotulo="Professor" value={expProfessor} onChange={(e) => setExpProfessor(e.target.value)}>
                    <option value="">—</option>
                    {equipe.map((m) => (
                      <option key={m.usuario_id} value={m.usuario_id}>
                        {m.nome}
                      </option>
                    ))}
                  </Selecao>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <Botao type="submit" carregando={ocupado}>
                      Agendar
                    </Botao>
                    <Botao type="button" variante="fantasma" onClick={() => setPainel(null)}>
                      Voltar
                    </Botao>
                  </div>
                </form>
              )}

              {painel === 'perder' && (
                <form onSubmit={perder} className="mt-3 grid gap-3 rounded-xl border border-red-200 bg-red-50/40 p-4">
                  <p className="text-sm">Anotar o motivo real é o que permite consertar o processo depois.</p>
                  <Selecao id="p-motivo" rotulo="Motivo" required value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoPerda)}>
                    <option value="">Escolha…</option>
                    {(Object.keys(NOMES_MOTIVO_PERDA) as MotivoPerda[]).map((m) => (
                      <option key={m} value={m}>
                        {NOMES_MOTIVO_PERDA[m]}
                      </option>
                    ))}
                  </Selecao>
                  <Campo id="p-det" rotulo="O que ela disse" value={detalhe} onChange={(e) => setDetalhe(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    <Botao type="submit" variante="perigo" carregando={ocupado}>
                      Confirmar
                    </Botao>
                    <Botao type="button" variante="fantasma" onClick={() => setPainel(null)}>
                      Voltar
                    </Botao>
                  </div>
                </form>
              )}
            </Cartao>
          )}

          <Cartao titulo={`Histórico (${interacoes.length})`}>
            {interacoes.length === 0 ? (
              <p className="text-sm text-grafite-600">Nenhum contato registrado ainda.</p>
            ) : (
              <ul className="divide-y divide-grafite-200">
                {interacoes.map((i) => (
                  <li key={i.id} className="py-2.5">
                    <p className="text-sm">
                      <strong>{NOMES_CANAL[i.canal]}</strong> · {quando(i.feito_em)}
                      {i.etapa_depois && <span className="text-grafite-600"> · moveu para {NOMES_ETAPA[i.etapa_depois]}</span>}
                    </p>
                    {i.texto && <p className="text-sm text-grafite-600">{i.texto}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </div>

        <Coach itens={roteiro} />
      </div>
    </SoAtendimento>
  );
}
