import { useCallback, useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Pesquisa, RespostaNps, ResumoNps } from '../../lib/tipos';
import { dataCurta, mensagemErro } from '../../lib/util';
import { ContatoAluno } from '../../components/ContatoAluno';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

export function Nps() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [resumo, setResumo] = useState<ResumoNps | null>(null);
  const [pesquisas, setPesquisas] = useState<Pesquisa[]>([]);
  const [respostas, setRespostas] = useState<RespostaNps[]>([]);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: r }, { data: p }, { data: rr }] = await Promise.all([
      supabase.rpc('resumo_nps', { p_academia: academiaId }),
      supabase.from('pesquisas').select('*').eq('academia_id', academiaId).order('criada_em', { ascending: false }),
      supabase
        .from('v_nps')
        .select('*')
        .eq('academia_id', academiaId)
        .not('respondida_em', 'is', null)
        .order('respondida_em', { ascending: false })
        .limit(50),
    ]);
    setResumo((r as ResumoNps) ?? null);
    setPesquisas((p as Pesquisa[]) ?? []);
    setRespostas((rr as RespostaNps[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar() {
    setErro('');
    const { data, error } = await supabase
      .from('pesquisas')
      .insert({ academia_id: academiaId, nome: nome.trim() })
      .select('id')
      .single();
    if (error) return setErro(mensagemErro(error));
    const { error: e2 } = await supabase.rpc('abrir_pesquisa', { p_pesquisa: (data as { id: string }).id });
    if (e2) return setErro(mensagemErro(e2));
    setNome('');
    void carregar();
  }

  async function tratar(r: RespostaNps) {
    const { error } = await supabase.rpc('marcar_nps_tratado', { p_resposta: r.id });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const detratores = respostas.filter((r) => r.grupo === 'detrator');

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao>
          <p className="text-sm text-grafite-600">NPS</p>
          <p className="text-3xl font-bold">{resumo?.nps ?? '—'}</p>
          <p className="text-xs text-grafite-600">promotores menos detratores</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Responderam</p>
          <p className="text-3xl font-bold">
            {resumo?.responderam ?? 0}
            <span className="text-base font-normal text-grafite-600">/{resumo?.convidados ?? 0}</span>
          </p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Promotores / detratores</p>
          <p className="text-3xl font-bold">
            {resumo?.promotores ?? 0} <span className="text-grafite-400">·</span> {resumo?.detratores ?? 0}
          </p>
          <p className="text-xs text-grafite-600">média {resumo?.media ?? '—'}</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Sem retorno</p>
          <p className="text-3xl font-bold">{resumo?.detratores_sem_retorno ?? 0}</p>
          <p className="text-xs text-grafite-600">quem reclamou e ninguém falou</p>
        </Cartao>
      </div>

      {gestao && (
        <Cartao titulo="Nova pesquisa">
          <div className="flex flex-wrap items-end gap-2">
            <Campo id="nps-nome" rotulo="Nome da pesquisa" value={nome} onChange={(e) => setNome(e.target.value)} />
            <Botao onClick={() => void criar()} disabled={nome.trim().length < 3}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Abrir para os alunos
            </Botao>
          </div>
          <p className="mt-2 text-sm text-grafite-600">
            Todos os alunos com matrícula ativa recebem a pergunta no aplicativo.
          </p>
          {pesquisas.length > 0 && (
            <ul className="mt-3 divide-y divide-grafite-200">
              {pesquisas.map((p) => (
                <li key={p.id} className="py-2 text-sm">
                  <strong>{p.nome}</strong> · aberta em {dataCurta(p.inicio)}
                  {!p.ativa && ' · encerrada'}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}

      <Cartao titulo={`Quem reclamou (${detratores.length})`}>
        {detratores.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma nota baixa até agora.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {detratores.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {r.aluno} · nota {r.nota}
                  </p>
                  {r.comentario && <p className="text-sm text-grafite-600">“{r.comentario}”</p>}
                  <p className="text-xs text-grafite-600">
                    {r.respondida_em && dataCurta(r.respondida_em.slice(0, 10))}
                    {r.tratada_em ? ' · já teve retorno' : ' · esperando retorno'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <ContatoAluno
                    alunoId={r.aluno_id}
                    nome={r.aluno ?? ''}
                    telefone={r.telefone ?? null}
                    chave="ausencia"
                    motivo={`Deu nota ${r.nota} na pesquisa`}
                    aoRegistrar={() => void carregar()}
                  />
                  {!r.tratada_em && (
                    <Botao variante="secundario" onClick={() => void tratar(r)}>
                      <Check className="h-4 w-4" aria-hidden="true" /> Já falei
                    </Botao>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao titulo="Todas as respostas">
        {respostas.length === 0 ? (
          <p className="text-sm text-grafite-600">Ninguém respondeu ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {respostas.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  <strong>{r.aluno}</strong>
                  {r.comentario && <span className="text-grafite-600"> · “{r.comentario}”</span>}
                </span>
                <span className="text-sm font-semibold">{r.nota}</span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
