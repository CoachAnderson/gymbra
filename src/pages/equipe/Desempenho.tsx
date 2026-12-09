import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { AvaliacaoEquipe, LinhaDesempenho, MembroEquipe } from '../../lib/tipos';
import { dataCurta, hojeISO, mensagemErro, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

const CRITERIOS: { chave: keyof AvaliacaoEquipe; rotulo: string }[] = [
  { chave: 'tecnica', rotulo: 'Técnica' },
  { chave: 'atendimento', rotulo: 'Atendimento' },
  { chave: 'pontualidade', rotulo: 'Pontualidade' },
  { chave: 'equipe', rotulo: 'Trabalho em equipe' },
  { chave: 'iniciativa', rotulo: 'Iniciativa' },
];

export function Desempenho() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [linhas, setLinhas] = useState<LinhaDesempenho[]>([]);
  const [pessoas, setPessoas] = useState<MembroEquipe[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<AvaliacaoEquipe[]>([]);
  const [de, setDe] = useState(() => somarDiasISO(hojeISO(), -30));
  const [ate, setAte] = useState(hojeISO());
  const [nova, setNova] = useState<Partial<AvaliacaoEquipe> | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: d, error }, { data: p }, { data: a }] = await Promise.all([
      supabase.rpc('desempenho_equipe', { p_academia: academiaId, p_de: de, p_ate: ate }),
      supabase.from('v_equipe').select('*').eq('academia_id', academiaId).eq('ativo', true).order('nome'),
      supabase.from('avaliacoes_equipe').select('*').eq('academia_id', academiaId).order('criada_em', { ascending: false }).limit(20),
    ]);
    if (error) setErro(mensagemErro(error));
    setLinhas((d as LinhaDesempenho[]) ?? []);
    setPessoas((p as MembroEquipe[]) ?? []);
    setAvaliacoes((a as AvaliacaoEquipe[]) ?? []);
  }, [academiaId, de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!nova?.usuario_id) return;
    setErro('');
    const { error } = await supabase.from('avaliacoes_equipe').insert({
      academia_id: academiaId,
      usuario_id: nova.usuario_id,
      periodo: (nova.periodo ?? '').trim() || 'Avaliação de ' + dataCurta(hojeISO()),
      tecnica: nova.tecnica ?? null,
      atendimento: nova.atendimento ?? null,
      pontualidade: nova.pontualidade ?? null,
      equipe: nova.equipe ?? null,
      iniciativa: nova.iniciativa ?? null,
      pontos_fortes: nova.pontos_fortes?.trim() || null,
      a_melhorar: nova.a_melhorar?.trim() || null,
      combinado: nova.combinado?.trim() || null,
    });
    if (error) return setErro(mensagemErro(error));
    setNova(null);
    void carregar();
  }

  const nomeDe = (id: string) => pessoas.find((p) => p.usuario_id === id)?.nome ?? 'Sem nome';

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">
          De
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-grafite-300 px-3 text-sm" />
        </label>
        <label className="text-sm font-semibold">
          até
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-grafite-300 px-3 text-sm" />
        </label>
      </div>

      <Cartao titulo="O que cada um entregou no período">
        {linhas.length === 0 ? (
          <p className="text-sm text-grafite-600">Sem dados no período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-grafite-200 text-left">
                  <th className="py-2 pr-3">Pessoa</th>
                  <th className="py-2 pr-3 text-right">Aulas dadas</th>
                  <th className="py-2 pr-3 text-right">Presenças</th>
                  <th className="py-2 pr-3 text-right">Ocupação</th>
                  <th className="py-2 pr-3 text-right">Fichas</th>
                  <th className="py-2 pr-3 text-right">Avaliações</th>
                  <th className="py-2 pr-3 text-right">Alunos</th>
                  <th className="py-2 text-right">Nota</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.usuario_id} className="border-b border-grafite-100">
                    <td className="py-2 pr-3 font-semibold">{l.nome ?? 'Sem nome'}</td>
                    <td className="py-2 pr-3 text-right">{l.aulas_dadas}</td>
                    <td className="py-2 pr-3 text-right">{l.presencas}</td>
                    <td className="py-2 pr-3 text-right">{l.ocupacao_pct}%</td>
                    <td className="py-2 pr-3 text-right">{l.fichas_montadas}</td>
                    <td className="py-2 pr-3 text-right">{l.avaliacoes_feitas}</td>
                    <td className="py-2 pr-3 text-right">{l.alunos_atendidos}</td>
                    <td className="py-2 text-right font-semibold">{l.nota_media ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      {gestao && (
        <Cartao
          titulo="Avaliação de desempenho"
          acao={
            !nova && (
              <Botao variante="secundario" onClick={() => setNova({ usuario_id: pessoas[0]?.usuario_id, tecnica: 3, atendimento: 3, pontualidade: 3, equipe: 3, iniciativa: 3 })}>
                <Star className="h-4 w-4" aria-hidden="true" /> Nova avaliação
              </Botao>
            )
          }
        >
          {nova ? (
            <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
              <Selecao id="av-pessoa" rotulo="Quem" value={nova.usuario_id ?? ''} onChange={(e) => setNova({ ...nova, usuario_id: e.target.value })}>
                {pessoas.map((p) => (
                  <option key={p.usuario_id} value={p.usuario_id}>
                    {p.nome ?? 'Sem nome'}
                  </option>
                ))}
              </Selecao>
              <Campo id="av-periodo" rotulo="Período" placeholder="4º trimestre de 2026" value={nova.periodo ?? ''} onChange={(e) => setNova({ ...nova, periodo: e.target.value })} />
              {CRITERIOS.map((c) => (
                <div key={String(c.chave)}>
                  <p className="text-sm font-semibold">{c.rotulo}</p>
                  <div className="mt-1 flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-label={`${c.rotulo}: nota ${n}`}
                        aria-pressed={nova[c.chave] === n}
                        onClick={() => setNova({ ...nova, [c.chave]: n })}
                        className={`h-10 w-10 rounded-xl text-sm font-bold ${nova[c.chave] === n ? 'bg-brand text-white' : 'bg-grafite-100'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <Campo id="av-fortes" rotulo="Pontos fortes" value={nova.pontos_fortes ?? ''} onChange={(e) => setNova({ ...nova, pontos_fortes: e.target.value })} />
              <Campo id="av-melhorar" rotulo="O que melhorar" value={nova.a_melhorar ?? ''} onChange={(e) => setNova({ ...nova, a_melhorar: e.target.value })} />
              <Campo id="av-combinado" rotulo="O que ficou combinado" value={nova.combinado ?? ''} onChange={(e) => setNova({ ...nova, combinado: e.target.value })} />
              <div className="flex gap-2 sm:col-span-2">
                <Botao type="submit">Salvar avaliação</Botao>
                <Botao variante="fantasma" onClick={() => setNova(null)}>
                  Cancelar
                </Botao>
              </div>
            </form>
          ) : (
            <p className="text-sm text-grafite-600">
              Notas de 1 a 5 em cinco critérios, com o que ficou combinado. Cada pessoa vê a própria avaliação.
            </p>
          )}

          {avaliacoes.length > 0 && (
            <ul className="mt-4 divide-y divide-grafite-200">
              {avaliacoes.map((a) => (
                <li key={a.id} className="py-2.5">
                  <p className="font-semibold">
                    {nomeDe(a.usuario_id)} · {a.periodo}
                  </p>
                  <p className="text-sm text-grafite-600">
                    {CRITERIOS.map((c) => `${c.rotulo} ${a[c.chave] ?? '—'}`).join(' · ')}
                  </p>
                  {a.combinado && <p className="text-sm">Combinado: {a.combinado}</p>}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}
    </div>
  );
}
