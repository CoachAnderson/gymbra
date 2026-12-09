import { useCallback, useEffect, useState } from 'react';
import { Medal, Trophy, UserPlus, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import { dataCurta, hojeISO, mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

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
}

interface LinhaTime {
  posicao: number;
  time_id: string;
  time_nome: string;
  empresa: string | null;
  pessoas: number;
  total: number;
  media: number;
  meta: number;
  concluido: boolean;
  meu_time: boolean;
}

interface MembroTime {
  time_id: string;
  time_nome: string;
  codigo: string;
  empresa: string | null;
  sou_capitao: boolean;
  aluno_id: string;
  aluno: string;
  feito: number;
  meta: number;
  sou_eu: boolean;
}

interface LinhaRanking {
  posicao: number;
  aluno_id: string;
  aluno: string;
  feito: number;
  meta: number;
  concluido: boolean;
  sou_eu: boolean;
}

const COMO: Record<Desafio['tipo'], string> = {
  frequencia: 'dias treinados',
  aulas: 'aulas feitas',
  carga: 'exercícios registrados',
};

export function MeusDesafios() {
  const { atual } = useAluno();
  const [lista, setLista] = useState<Desafio[] | null>(null);
  const [inscritos, setInscritos] = useState<string[]>([]);
  const [ranking, setRanking] = useState<Record<string, LinhaRanking[]>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [times, setTimes] = useState<Record<string, LinhaTime[]>>({});
  const [meusTimes, setMeusTimes] = useState<Record<string, MembroTime[]>>({});
  const [nomeTime, setNomeTime] = useState('');
  const [codigoTime, setCodigoTime] = useState('');
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [{ data: d }, { data: i }] = await Promise.all([
      supabase
        .from('desafios')
        .select('*')
        .eq('academia_id', atual.academia_id)
        .eq('ativo', true)
        .gte('fim', hojeISO())
        .order('fim'),
      supabase.from('inscricoes_desafio').select('desafio_id').eq('aluno_id', atual.aluno_id),
    ]);
    const desafios = (d as Desafio[]) ?? [];
    setLista(desafios);
    setInscritos(((i as { desafio_id: string }[]) ?? []).map((x) => x.desafio_id));

    // nos desafios em time, carrega a tabela da disputa e o meu time
    const emTime = desafios.filter((x) => x.modo === 'times');
    if (emTime.length > 0) {
      const resultados = await Promise.all(
        emTime.map(async (x) => {
          const [{ data: r }, { data: m }] = await Promise.all([
            supabase.rpc('ranking_times', { p_desafio: x.id }),
            supabase.rpc('meu_time', { p_desafio: x.id }),
          ]);
          return [x.id, (r as LinhaTime[]) ?? [], (m as MembroTime[]) ?? []] as const;
        }),
      );
      setTimes(Object.fromEntries(resultados.map(([id, r]) => [id, r])));
      setMeusTimes(Object.fromEntries(resultados.map(([id, , m]) => [id, m])));
    }
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function verRanking(id: string) {
    setAberto(aberto === id ? null : id);
    if (ranking[id]) return;
    const { data, error } = await supabase.rpc('ranking_desafio', { p_desafio: id });
    if (error) return setErro(mensagemErro(error));
    setRanking({ ...ranking, [id]: (data as LinhaRanking[]) ?? [] });
  }

  async function entrarOuSair(d: Desafio) {
    setErro('');
    const dentro = inscritos.includes(d.id);
    const { error } = dentro
      ? await supabase.rpc('sair_do_desafio', { p_desafio: d.id })
      : await supabase.rpc('entrar_no_desafio', { p_desafio: d.id });
    if (error) return setErro(mensagemErro(error));
    setRanking({ ...ranking, [d.id]: [] });
    if (aberto === d.id) {
      const { data } = await supabase.rpc('ranking_desafio', { p_desafio: d.id });
      setRanking((r) => ({ ...r, [d.id]: (data as LinhaRanking[]) ?? [] }));
    }
    void carregar();
  }

  async function criarTime(d: Desafio) {
    setErro('');
    setOk('');
    if (nomeTime.trim().length < 2) return setErro('Dê um nome ao seu time.');
    const { error } = await supabase.rpc('criar_time', { p_desafio: d.id, p_nome: nomeTime.trim() });
    if (error) return setErro(mensagemErro(error));
    setNomeTime('');
    setOk('Time criado. Mande o código para a sua turma entrar.');
    void carregar();
  }

  async function entrarNoTime() {
    setErro('');
    setOk('');
    if (codigoTime.trim().length < 4) return setErro('Digite o código que te passaram.');
    const { error } = await supabase.rpc('entrar_no_time', { p_codigo: codigoTime.trim() });
    if (error) return setErro(mensagemErro(error));
    setCodigoTime('');
    setOk('Você entrou no time. Agora é treinar.');
    void carregar();
  }

  async function sairDoTime(timeId: string) {
    setErro('');
    setOk('');
    const { error } = await supabase.rpc('sair_do_time', { p_time: timeId });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Desafios</h1>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}

      {lista === null ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : lista.length === 0 ? (
        <Cartao>
          <p className="text-sm text-grafite-600">Nenhum desafio rolando agora. Fique de olho no mural.</p>
        </Cartao>
      ) : (
        lista.map((d) => {
          const dentro = inscritos.includes(d.id);
          const meu = ranking[d.id]?.find((l) => l.sou_eu);
          return (
            <Cartao key={d.id} titulo={d.nome}>
              <p className="text-sm text-grafite-600">
                {d.descricao ? `${d.descricao} · ` : ''}
                Meta: {d.meta} {COMO[d.tipo]} até {dataCurta(d.fim)}
                {d.premio && ` · Prêmio: ${d.premio}`}
              </p>

              {dentro && meu && d.modo !== 'times' && (
                <div className="mt-3">
                  <div className="h-3 w-full overflow-hidden rounded-full bg-grafite-200">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.min(100, Math.round((meu.feito / meu.meta) * 100))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-sm font-semibold">
                    {meu.feito} de {meu.meta} {COMO[d.tipo]}
                    {meu.concluido && ' · meta batida!'}
                  </p>
                </div>
              )}

              {d.modo === 'times' ? (
                <TimesDoDesafio
                  desafio={d}
                  ranking={times[d.id] ?? []}
                  meuTime={meusTimes[d.id] ?? []}
                  nomeTime={nomeTime}
                  setNomeTime={setNomeTime}
                  codigoTime={codigoTime}
                  setCodigoTime={setCodigoTime}
                  onCriar={() => void criarTime(d)}
                  onEntrar={() => void entrarNoTime()}
                  onSair={(id) => void sairDoTime(id)}
                />
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao variante={dentro ? 'fantasma' : 'secundario'} onClick={() => void entrarOuSair(d)}>
                    <Trophy className="h-4 w-4" aria-hidden="true" /> {dentro ? 'Sair do desafio' : 'Participar'}
                  </Botao>
                  <Botao variante="fantasma" onClick={() => void verRanking(d.id)}>
                    {aberto === d.id ? 'Fechar' : 'Ver quem está na frente'}
                  </Botao>
                </div>
              )}

              {aberto === d.id && d.modo !== 'times' && (
                <ul className="mt-3 divide-y divide-grafite-200 border-t border-grafite-200 pt-2">
                  {(ranking[d.id] ?? []).length === 0 ? (
                    <li className="py-2 text-sm text-grafite-600">Ninguém entrou ainda. Seja o primeiro.</li>
                  ) : (
                    (ranking[d.id] ?? []).map((l) => (
                      <li
                        key={l.aluno_id}
                        className={`flex items-center justify-between gap-2 py-2 ${l.sou_eu ? 'font-semibold text-brand-dark' : ''}`}
                      >
                        <span className="flex items-center gap-2">
                          {l.posicao <= 3 && <Medal className="h-4 w-4" aria-hidden="true" />}
                          {l.posicao}º {l.aluno}
                          {l.sou_eu && ' (você)'}
                        </span>
                        <span className="text-sm">
                          {l.feito}/{l.meta}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </Cartao>
          );
        })
      )}
    </div>
  );
}

function TimesDoDesafio({
  desafio,
  ranking,
  meuTime,
  nomeTime,
  setNomeTime,
  codigoTime,
  setCodigoTime,
  onCriar,
  onEntrar,
  onSair,
}: {
  desafio: Desafio;
  ranking: LinhaTime[];
  meuTime: MembroTime[];
  nomeTime: string;
  setNomeTime: (v: string) => void;
  codigoTime: string;
  setCodigoTime: (v: string) => void;
  onCriar: () => void;
  onEntrar: () => void;
  onSair: (timeId: string) => void;
}) {
  const sou = meuTime[0];
  const meuNoRanking = ranking.find((l) => l.meu_time);

  return (
    <div className="mt-4 flex flex-col gap-4 border-t border-grafite-200 pt-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Users className="h-4 w-4 text-brand" aria-hidden="true" /> Disputa em time
        {desafio.max_por_time && (
          <span className="font-normal text-grafite-600">· até {desafio.max_por_time} por time</span>
        )}
      </p>

      {!sou ? (
        <div className="flex flex-col gap-4 rounded-lg bg-grafite-100 p-3">
          <div>
            <p className="text-sm font-semibold">Monte o seu time</p>
            <p className="text-sm text-grafite-600">
              Chame a turma do trabalho ou os amigos. Quem monta recebe um código para passar para eles.
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1">
                <Campo
                  id={`time-nome-${desafio.id}`}
                  rotulo="Nome do time"
                  value={nomeTime}
                  onChange={(e) => setNomeTime(e.target.value)}
                />
              </div>
              <Botao variante="secundario" onClick={onCriar}>
                <Users className="h-4 w-4" aria-hidden="true" /> Criar time
              </Botao>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold">Ou entre num time que já existe</p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <div className="min-w-[160px] flex-1">
                <Campo
                  id={`time-codigo-${desafio.id}`}
                  rotulo="Código do time"
                  value={codigoTime}
                  onChange={(e) => setCodigoTime(e.target.value.toUpperCase())}
                  autoComplete="off"
                />
              </div>
              <Botao variante="secundario" onClick={onEntrar}>
                <UserPlus className="h-4 w-4" aria-hidden="true" /> Entrar
              </Botao>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg bg-brand-soft p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">
                {sou.time_nome}
                {sou.empresa && <span className="text-grafite-600"> · {sou.empresa}</span>}
              </p>
              <p className="text-sm text-grafite-600">
                {meuNoRanking ? `${meuNoRanking.posicao}º lugar · ${meuNoRanking.total} no total` : 'Comece a treinar'}
                {sou.sou_capitao && ' · você montou este time'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-grafite-600">Código para chamar gente</p>
              <p className="font-mono text-lg font-bold tracking-widest text-brand-dark">{sou.codigo}</p>
            </div>
          </div>

          <ul className="mt-3 divide-y divide-brand/20">
            {meuTime.map((m) => (
              <li
                key={m.aluno_id}
                className={`flex items-center justify-between gap-2 py-1 text-sm ${m.sou_eu ? 'font-semibold' : ''}`}
              >
                <span>
                  {m.aluno}
                  {m.sou_eu && ' (você)'}
                </span>
                <span>
                  {m.feito}
                  {m.feito >= m.meta && ' · meta batida'}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-3">
            <Botao variante="fantasma" onClick={() => onSair(sou.time_id)}>
              Sair do time
            </Botao>
          </div>
        </div>
      )}

      <div>
        <p className="text-sm font-semibold">Como estão os times</p>
        {ranking.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum time ainda. Monte o primeiro.</p>
        ) : (
          <ul className="mt-1 divide-y divide-grafite-200">
            {ranking.map((l) => (
              <li
                key={l.time_id}
                className={`flex items-center justify-between gap-2 py-2 ${l.meu_time ? 'font-semibold text-brand-dark' : ''}`}
              >
                <span className="flex items-center gap-2">
                  {l.posicao <= 3 && <Medal className="h-4 w-4" aria-hidden="true" />}
                  {l.posicao}º {l.time_nome}
                  {l.empresa && <span className="text-xs font-normal text-grafite-600">({l.empresa})</span>}
                </span>
                <span className="text-sm">
                  {l.total} · {l.pessoas} pessoa{l.pessoas === 1 ? '' : 's'} · média {l.media}
                </span>
              </li>
            ))}
          </ul>
        )}
        {desafio.premio_credito > 0 && (
          <p className="mt-2 text-sm text-grafite-600">
            Quem bater a meta ganha crédito de {reais(desafio.premio_credito)} para usar na mensalidade.
          </p>
        )}
      </div>
    </div>
  );
}
