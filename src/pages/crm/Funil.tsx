import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Phone, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import {
  ETAPAS, NOMES_AREA, NOMES_ETAPA, DICA_ETAPA, ORIGENS_OPORTUNIDADE,
  type Area, type AlunoLista, type EtapaFunil, type Oportunidade, type Parceria, type Plano,
} from '../../lib/tipos';
import { dataCurta, hojeISO, lerValor, linkWhatsApp, mascaraTelefone, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { SoAtendimento } from './CrmLayout';

const CORES: Record<string, string> = {
  atrasada: 'border-red-300 bg-red-50/40',
  hoje: 'border-amber-300 bg-amber-50/40',
  sem_retorno: 'border-grafite-200 bg-white',
  em_dia: 'border-grafite-200 bg-white',
  fechada: 'border-grafite-200 bg-grafite-100',
};

function NovaOportunidade({ aoCriar, aoCancelar }: { aoCriar: () => void; aoCancelar: () => void }) {
  const { atual, sessao } = useSessao();
  const [f, setF] = useState({
    nome: '', telefone: '', email: '', origem: '', objetivo: '', areas: [] as Area[], plano_id: '',
    valor: '', parceria_id: '', indicado_por: '', proximo_contato: hojeISO(),
  });
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [parcerias, setParcerias] = useState<Parceria[]>([]);
  const [alunos, setAlunos] = useState<AlunoLista[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const id = atual!.academia.id;
    void Promise.all([
      supabase.from('planos').select('*').eq('academia_id', id).eq('ativo', true).order('nome'),
      supabase.from('parcerias').select('*').eq('academia_id', id).eq('ativa', true).order('nome'),
      supabase.from('v_alunos').select('id, nome').eq('academia_id', id).order('nome'),
    ]).then(([p, pa, al]) => {
      setPlanos((p.data as Plano[]) ?? []);
      setParcerias((pa.data as Parceria[]) ?? []);
      setAlunos((al.data as AlunoLista[]) ?? []);
    });
  }, [atual]);

  const plano = planos.find((p) => p.id === f.plano_id);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.from('oportunidades').insert({
      academia_id: atual!.academia.id,
      nome: f.nome.trim(),
      telefone: f.telefone.trim() || null,
      email: f.email.trim().toLowerCase() || null,
      origem: f.origem || null,
      objetivo: f.objetivo.trim() || null,
      areas: f.areas,
      plano_id: f.plano_id || null,
      valor_estimado: lerValor(f.valor) || plano?.valor_total || null,
      parceria_id: f.parceria_id || null,
      indicado_por: f.indicado_por || null,
      responsavel_id: sessao?.user.id ?? null,
      proximo_contato: f.proximo_contato || null,
    });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoCriar();
  }

  return (
    <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
      <Campo id="o-nome" rotulo="Nome" required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
      <Campo id="o-tel" rotulo="WhatsApp" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTelefone(e.target.value) })} />
      <div className="sm:col-span-2">
        <Campo
          id="o-obj"
          rotulo="O que a pessoa quer"
          dica="Escreva com as palavras dela. É isso que você vai usar no fechamento."
          value={f.objetivo}
          onChange={(e) => setF({ ...f, objetivo: e.target.value })}
        />
      </div>
      <Selecao id="o-origem" rotulo="Como chegou até a academia" value={f.origem} onChange={(e) => setF({ ...f, origem: e.target.value })}>
        <option value="">—</option>
        {ORIGENS_OPORTUNIDADE.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Selecao>
      <Selecao id="o-plano" rotulo="Plano de interesse" value={f.plano_id} onChange={(e) => setF({ ...f, plano_id: e.target.value })}>
        <option value="">—</option>
        {planos.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome} — {reais(p.valor_total)}
          </option>
        ))}
      </Selecao>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold">Interesse</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(NOMES_AREA) as Area[]).map((a) => (
            <label key={a} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${f.areas.includes(a) ? 'border-brand bg-brand-soft' : 'border-grafite-200'}`}>
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand"
                checked={f.areas.includes(a)}
                onChange={() => setF({ ...f, areas: f.areas.includes(a) ? f.areas.filter((x) => x !== a) : [...f.areas, a] })}
              />
              {NOMES_AREA[a]}
            </label>
          ))}
        </div>
      </fieldset>
      {f.origem === 'Indicação de amigo' && (
        <Selecao id="o-ind" rotulo="Quem indicou" value={f.indicado_por} onChange={(e) => setF({ ...f, indicado_por: e.target.value })}>
          <option value="">—</option>
          {alunos.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </Selecao>
      )}
      {parcerias.length > 0 && (
        <Selecao id="o-parc" rotulo="Convênio" value={f.parceria_id} onChange={(e) => setF({ ...f, parceria_id: e.target.value })}>
          <option value="">—</option>
          {parcerias.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome} ({p.desconto_pct}%)
            </option>
          ))}
        </Selecao>
      )}
      <Campo id="o-ret" rotulo="Voltar a falar em" type="date" value={f.proximo_contato} onChange={(e) => setF({ ...f, proximo_contato: e.target.value })} />
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Salvar
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

function Cartaozinho({ o }: { o: Oportunidade }) {
  return (
    <li className={`rounded-xl border p-3 ${CORES[o.situacao]}`}>
      <Link to={`/app/vendas/${o.id}`} className="block font-semibold hover:underline">
        {o.nome}
      </Link>
      {o.objetivo && <p className="mt-0.5 line-clamp-2 text-xs text-grafite-600">{o.objetivo}</p>}
      <p className="mt-1 text-xs text-grafite-600">
        {o.origem ?? 'Origem não informada'}
        {o.valor_estimado ? ` · ${reais(o.valor_estimado)}` : ''}
      </p>
      <p className="mt-1 text-xs">
        {o.situacao === 'atrasada' && <span className="font-semibold text-red-700">Retorno atrasado desde {dataCurta(o.proximo_contato)}</span>}
        {o.situacao === 'hoje' && <span className="font-semibold text-amber-900">Falar hoje</span>}
        {o.situacao === 'em_dia' && <span className="text-grafite-600">Voltar a falar em {dataCurta(o.proximo_contato)}</span>}
        {o.situacao === 'sem_retorno' && <span className="text-grafite-600">Sem data de retorno</span>}
      </p>
      {o.telefone && (
        <div className="mt-2 flex gap-2">
          <a
            href={linkWhatsApp(o.telefone, `Oi, ${o.nome.split(' ')[0]}! Aqui é da academia.`)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-grafite-200 bg-white px-2 text-xs font-semibold hover:bg-grafite-100"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> WhatsApp
          </a>
          <a href={`tel:${o.telefone.replace(/\D/g, '')}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-grafite-200 bg-white px-2 text-xs font-semibold hover:bg-grafite-100">
            <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Ligar
          </a>
        </div>
      )}
    </li>
  );
}

export function Funil() {
  const { atual, podeGravar, sessao } = useSessao();
  const academiaId = atual!.academia.id;
  const [lista, setLista] = useState<Oportunidade[] | null>(null);
  const [nova, setNova] = useState(false);
  const [soMinhas, setSoMinhas] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('v_oportunidades')
      .select('*')
      .eq('academia_id', academiaId)
      .not('etapa', 'in', '(ganha,perdida)')
      .order('proximo_contato', { nullsFirst: false })
      .limit(500);
    setLista((data as Oportunidade[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const visiveis = useMemo(
    () => (lista ?? []).filter((o) => !soMinhas || o.responsavel_id === sessao?.user.id),
    [lista, soMinhas, sessao],
  );
  const paraHoje = visiveis.filter((o) => o.situacao === 'atrasada' || o.situacao === 'hoje');

  return (
    <SoAtendimento>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Botao variante={soMinhas ? 'primario' : 'secundario'} onClick={() => setSoMinhas(!soMinhas)}>
              {soMinhas ? 'Mostrando as minhas' : 'Ver só as minhas'}
            </Botao>
          </div>
          {podeGravar && !nova && (
            <Botao onClick={() => setNova(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova oportunidade
            </Botao>
          )}
        </div>

        {nova && (
          <NovaOportunidade
            aoCancelar={() => setNova(false)}
            aoCriar={() => {
              setNova(false);
              void carregar();
            }}
          />
        )}

        {paraHoje.length > 0 && (
          <Cartao titulo={`Falar hoje (${paraHoje.length})`}>
            <p className="-mt-2 mb-3 text-sm text-grafite-600">Quem está esperando retorno. Comece o dia por aqui.</p>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {paraHoje.map((o) => (
                <Cartaozinho key={o.id} o={o} />
              ))}
            </ul>
          </Cartao>
        )}

        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : visiveis.length === 0 ? (
          <Cartao>
            <p className="text-sm text-grafite-600">
              Nenhuma oportunidade no funil. Cadastre quem ligou, quem passou na recepção e quem mandou mensagem — é esse
              acompanhamento que vira matrícula.
            </p>
          </Cartao>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {ETAPAS.map((etapa) => {
              const itens = visiveis.filter((o) => o.etapa === etapa);
              return (
                <section key={etapa} className="rounded-2xl bg-grafite-100 p-3">
                  <h2 className="flex items-center justify-between text-sm font-bold">
                    {NOMES_ETAPA[etapa as EtapaFunil]}
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs">{itens.length}</span>
                  </h2>
                  <p className="mt-1 text-xs text-grafite-600">{DICA_ETAPA[etapa as EtapaFunil]}</p>
                  <ul className="mt-3 flex flex-col gap-2">
                    {itens.map((o) => (
                      <Cartaozinho key={o.id} o={o} />
                    ))}
                    {itens.length === 0 && <li className="rounded-xl border border-dashed border-grafite-200 p-3 text-xs text-grafite-600">Vazio</li>}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </SoAtendimento>
  );
}
