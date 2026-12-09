import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, HeartPulse, Ruler } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import type { PendenciaTecnica } from '../lib/tipos';
import { dataCurta } from '../lib/util';
import { Cartao } from './ui';

/** Resumo técnico do aluno: anamnese, avaliação e treino, com atalhos. */
export function TecnicoAluno({ alunoId }: { alunoId: string }) {
  const { atual } = useSessao();
  const tecnico = ['dono', 'coordenador', 'professor'].includes(atual!.papel);
  const [p, setP] = useState<PendenciaTecnica | null | undefined>(undefined);

  useEffect(() => {
    supabase
      .from('v_pendencias_tecnicas')
      .select('*')
      .eq('aluno_id', alunoId)
      .maybeSingle()
      .then(({ data }) => setP((data as PendenciaTecnica) ?? null));
  }, [alunoId]);

  const itens = [
    {
      rotulo: 'Anamnese e PAR-Q',
      icone: HeartPulse,
      para: `/app/alunos/${alunoId}/anamnese`,
      situacao: p === null ? '—' : p?.sem_anamnese ? 'Nunca feita' : `Feita em ${dataCurta(p?.ultima_anamnese)}`,
      alerta: p?.sem_anamnese ?? false,
    },
    {
      rotulo: 'Avaliação física',
      icone: Ruler,
      para: `/app/alunos/${alunoId}/avaliacao`,
      situacao:
        p === null ? '—' : p?.sem_avaliacao ? 'Nunca feita' : p?.avaliacao_vencida ? `Reavaliação atrasada desde ${dataCurta(p?.avaliacao_prevista)}` : `Reavaliar em ${dataCurta(p?.avaliacao_prevista)}`,
      alerta: (p?.sem_avaliacao || p?.avaliacao_vencida) ?? false,
    },
    {
      rotulo: 'Ficha de treino',
      icone: ClipboardList,
      para: `/app/alunos/${alunoId}/treino`,
      situacao: p === null ? '—' : p?.sem_ficha ? 'Sem ficha' : p?.ficha_vencida ? `Vencida em ${dataCurta(p?.ficha_ate)}` : `Vale até ${dataCurta(p?.ficha_ate)}`,
      alerta: (p?.sem_ficha || p?.ficha_vencida) ?? false,
    },
  ];

  return (
    <Cartao titulo="Treino e avaliação">
      {p === null && (
        <p className="mb-3 text-sm text-grafite-600">
          Este aluno não tem matrícula ativa, então ainda não entra nos alertas da equipe técnica. Os atalhos abaixo continuam valendo.
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-3">
        {itens.map((i) => (
          <li key={i.rotulo}>
            <Link
              to={i.para}
              className={`flex h-full flex-col gap-1 rounded-xl border p-3 hover:border-brand ${i.alerta ? 'border-amber-300 bg-amber-50/40' : 'border-grafite-200'}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <i.icone className="h-4 w-4 text-brand" aria-hidden="true" /> {i.rotulo}
              </span>
              <span className={`text-sm ${i.alerta ? 'font-semibold text-amber-900' : 'text-grafite-600'}`}>{i.situacao}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!tecnico && <p className="mt-3 text-sm text-grafite-600">Os dados de saúde ficam com a equipe técnica.</p>}
    </Cartao>
  );
}
