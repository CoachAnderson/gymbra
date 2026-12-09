import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Gift, Trophy, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { dataCurta, hojeISO, lerValor, mensagemErro, reais, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

interface Desafio {
  id: string;
  nome: string;
  descricao: string | null;
  tipo: 'frequencia' | 'aulas' | 'carga';
  meta: number;
  premio: string | null;
  premio_credito: number;
  modo: 'individual' | 'times';
  max_por_time: number | null;
  inicio: string;
  fim: string;
  ativo: boolean;
}

interface LinhaTime {
  posicao: number;
  time_id: string;
  time_nome: string;
  empresa: string | null;
  pessoas: number;
  total: number;
  media: number;
}

const COMO: Record<Desafio['tipo'], string> = {
  frequencia: 'dias treinados',
  aulas: 'aulas feitas',
  carga: 'exercícios registrados',
};

export function Desafios() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [lista, setLista] = useState<Desafio[] | null>(null);
  const [times, setTimes] = useState<Record<string, LinhaTime[]>>({});
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [tipo, setTipo] = useState<Desafio['tipo']>('frequencia');
  const [meta, setMeta] = useState('12');
  const [modo, setModo] = useState<Desafio['modo']>('individual');
  const [maxTime, setMaxTime] = useState('5');
  const [premio, setPremio] = useState('');
  const [credito, setCredito] = useState('');
  const [inicio, setInicio] = useState(hojeISO());
  const [fim, setFim] = useState(somarDiasISO(hojeISO(), 30));
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('desafios')
      .select('*')
      .eq('academia_id', academiaId)
      .order('fim', { ascending: false })
      .limit(30);
    if (error) return setErro(mensagemErro(error));
    const ds = (data as Desafio[]) ?? [];
    setLista(ds);
    const emTime = ds.filter((d) => d.modo === 'times' && d.ativo);
    const r = await Promise.all(
      emTime.map(async (d) => {
        const { data: t } = await supabase.rpc('ranking_times', { p_desafio: d.id });
        return [d.id, (t as LinhaTime[]) ?? []] as const;
      }),
    );
    setTimes(Object.fromEntries(r));
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOk('');
    if (nome.trim().length < 3) return setErro('Dê um nome ao desafio.');
    const m = Number(meta);
    if (!Number.isInteger(m) || m < 1) return setErro('A meta precisa ser um número de 1 para cima.');
    if (fim < inicio) return setErro('O fim não pode ser antes do começo.');
    const porTime = Number(maxTime);
    if (modo === 'times' && (!Number.isInteger(porTime) || porTime < 2 || porTime > 100)) {
      return setErro('O time precisa caber entre 2 e 100 pessoas.');
    }
    setOcupado(true);
    const { error } = await supabase.from('desafios').insert({
      academia_id: academiaId,
      nome: nome.trim(),
      descricao: descricao.trim() || null,
      tipo,
      meta: m,
      modo,
      max_por_time: modo === 'times' ? porTime : null,
      premio: premio.trim() || null,
      premio_credito: lerValor(credito),
      inicio,
      fim,
    });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setOk('Desafio criado. Avise a turma no mural.');
    setNome('');
    setDescricao('');
    setPremio('');
    setCredito('');
    void carregar();
  }

  async function premiar(d: Desafio) {
    setErro('');
    setOk('');
    const { data, error } = await supabase.rpc('premiar_desafio', { p_desafio: d.id });
    if (error) return setErro(mensagemErro(error));
    const n = Number(data ?? 0);
    setOk(
      n === 0
        ? 'Ninguém novo bateu a meta ainda — ou já tinham sido premiados.'
        : `${n} aluno${n === 1 ? '' : 's'} premiado${n === 1 ? '' : 's'} com ${reais(d.premio_credito)} de crédito.`,
    );
  }

  async function encerrar(d: Desafio) {
    const { error } = await supabase.from('desafios').update({ ativo: !d.ativo }).eq('id', d.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Trophy className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Desafios e disputas</h2>
      </div>

      <Aviso tipo="info">
        No desafio individual cada aluno corre pela própria meta. No desafio em time, a turma do trabalho ou
        o grupo de amigos monta um time no aplicativo, recebe um código para chamar gente e a soma do time
        aparece na tabela. É o que puxa quem treina sozinho.
      </Aviso>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      <Cartao titulo="Criar desafio">
        <form onSubmit={(e) => void criar(e)} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo id="d-nome" rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
            <Campo
              id="d-desc"
              rotulo="Descrição (opcional)"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
            <Selecao id="d-modo" rotulo="Como é a disputa" value={modo} onChange={(e) => setModo(e.target.value as Desafio['modo'])}>
              <option value="individual">Cada um por si</option>
              <option value="times">Em time (empresas e grupos de amigos)</option>
            </Selecao>
            <Selecao id="d-tipo" rotulo="O que conta" value={tipo} onChange={(e) => setTipo(e.target.value as Desafio['tipo'])}>
              <option value="frequencia">Dias treinados</option>
              <option value="aulas">Aulas feitas</option>
              <option value="carga">Exercícios registrados</option>
            </Selecao>
            <Campo id="d-meta" rotulo={`Meta por pessoa (${COMO[tipo]})`} value={meta} onChange={(e) => setMeta(e.target.value)} />
            {modo === 'times' && (
              <Campo
                id="d-maxtime"
                rotulo="Quantas pessoas por time"
                value={maxTime}
                onChange={(e) => setMaxTime(e.target.value)}
                dica="Entre 2 e 100"
              />
            )}
            <Campo id="d-inicio" rotulo="Começa" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            <Campo id="d-fim" rotulo="Termina" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            <Campo
              id="d-premio"
              rotulo="Prêmio (opcional)"
              value={premio}
              onChange={(e) => setPremio(e.target.value)}
              dica="Camiseta, garrafa, um mês grátis…"
            />
            <Campo
              id="d-credito"
              rotulo="Prêmio em crédito"
              value={credito}
              onChange={(e) => setCredito(e.target.value)}
              dica="Quem bater a meta ganha esse valor para abater na mensalidade"
            />
          </div>
          <div>
            <Botao type="submit" carregando={ocupado} disabled={!podeGravar}>
              <Trophy className="h-4 w-4" aria-hidden="true" /> Criar desafio
            </Botao>
          </div>
        </form>
      </Cartao>

      {lista === null ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : lista.length === 0 ? (
        <Cartao>
          <p className="text-sm text-grafite-600">Nenhum desafio criado ainda.</p>
        </Cartao>
      ) : (
        lista.map((d) => (
          <Cartao
            key={d.id}
            titulo={
              <span className="flex items-center gap-2">
                {d.modo === 'times' && <Users className="h-4 w-4 text-brand" aria-hidden="true" />}
                {d.nome}
                {!d.ativo && <span className="text-xs font-normal text-grafite-400">encerrado</span>}
              </span>
            }
            acao={
              <div className="flex gap-2">
                {d.premio_credito > 0 && d.ativo && (
                  <Botao variante="fantasma" onClick={() => void premiar(d)} disabled={!podeGravar}>
                    <Gift className="h-4 w-4" aria-hidden="true" /> Premiar quem bateu
                  </Botao>
                )}
                <Botao variante="fantasma" onClick={() => void encerrar(d)} disabled={!podeGravar}>
                  {d.ativo ? 'Encerrar' : 'Reabrir'}
                </Botao>
              </div>
            }
          >
            <p className="text-sm text-grafite-600">
              {d.modo === 'times' ? `Em time (até ${d.max_por_time} por time)` : 'Cada um por si'} · meta de{' '}
              {d.meta} {COMO[d.tipo]} · de {dataCurta(d.inicio)} a {dataCurta(d.fim)}
              {d.premio && ` · prêmio: ${d.premio}`}
              {d.premio_credito > 0 && ` · ${reais(d.premio_credito)} de crédito`}
            </p>

            {d.modo === 'times' && (times[d.id] ?? []).length > 0 && (
              <ul className="mt-3 divide-y divide-grafite-200 border-t border-grafite-200 pt-2">
                {(times[d.id] ?? []).map((l) => (
                  <li key={l.time_id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {l.posicao}º {l.time_nome}
                      {l.empresa && <span className="text-grafite-600"> · {l.empresa}</span>}
                    </span>
                    <span>
                      {l.total} · {l.pessoas} pessoa{l.pessoas === 1 ? '' : 's'} · média {l.media}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        ))
      )}
    </div>
  );
}
