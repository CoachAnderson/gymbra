import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { LinhaRadar } from '../../lib/tipos';
import { dataCurta, mensagemErro } from '../../lib/util';
import { ContatoAluno } from '../../components/ContatoAluno';
import { Aviso, Cartao } from '../../components/ui';

const CORES: Record<LinhaRadar['nivel'], string> = {
  alto: 'bg-brand text-white',
  medio: 'bg-brand-soft text-brand-dark',
  baixo: 'bg-grafite-100 text-grafite-700',
};

const NOMES_NIVEL: Record<LinhaRadar['nivel'], string> = {
  alto: 'Risco alto',
  medio: 'Atenção',
  baixo: 'Risco baixo',
};

/** Qual mensagem pronta combina com o motivo principal. */
function chaveDoRisco(l: LinhaRadar) {
  if ((l.dias_em_atraso ?? 0) >= 5) return 'atraso';
  if (l.dias_sem_vir >= 7) return 'ausencia';
  if (l.ficha_vencida) return 'treino_vencido';
  if (l.plano_termina_em <= 30) return 'renovacao';
  if (l.avaliacao_vencida) return 'reavaliacao';
  return 'ausencia';
}

export function Radar() {
  const { atual } = useSessao();
  const [linhas, setLinhas] = useState<LinhaRadar[] | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('radar_evasao', { p_academia: atual!.academia.id, p_limite: 50 });
    if (error) setErro(mensagemErro(error));
    setLinhas((data as LinhaRadar[]) ?? []);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (linhas === null) return <p className="text-sm text-grafite-600">Carregando…</p>;

  const altos = linhas.filter((l) => l.nivel === 'alto').length;

  return (
    <div className="flex flex-col gap-4">
      <Cartao>
        <p className="text-sm text-grafite-600">
          {linhas.length === 0
            ? 'Ninguém em risco agora. Bom sinal.'
            : `${linhas.length} aluno(s) com algum sinal de risco${altos > 0 ? `, ${altos} em risco alto` : ''}. A lista começa por quem precisa de você primeiro.`}
        </p>
      </Cartao>

      {linhas.map((l) => (
        <Cartao key={l.aluno_id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">
                <Link to={`/app/alunos/${l.aluno_id}`} className="hover:underline">
                  {l.nome}
                </Link>
              </p>
              <ul className="mt-1 text-sm text-grafite-600">
                {l.motivos.map((m) => (
                  <li key={m}>· {m}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm font-semibold">{l.acao}</p>
              {l.ultimo_contato && (
                <p className="text-xs text-grafite-600">Último contato em {dataCurta(l.ultimo_contato)}</p>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${CORES[l.nivel]}`}>
                {NOMES_NIVEL[l.nivel]} · {l.risco}
              </span>
              <ContatoAluno
                alunoId={l.aluno_id}
                nome={l.nome}
                telefone={l.telefone}
                chave={chaveDoRisco(l)}
                motivo={l.motivos[0] ?? 'Risco de evasão'}
                aoRegistrar={() => void carregar()}
              />
            </div>
          </div>
        </Cartao>
      ))}
    </div>
  );
}
