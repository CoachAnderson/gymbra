import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { mensagemErro } from '../lib/util';
import { Avisos } from '../components/Avisos';
import { Cabecalho } from '../components/Layout';
import { Aviso, Cartao } from '../components/ui';

interface AulaDoDia {
  aula_id: string;
  nome: string;
  hora: string;
  sala: string | null;
  ocupadas: number;
  capacidade: number;
  status: string;
}

interface Dia {
  minhas_aulas: AulaDoDia[];
  aulas_da_casa: number;
  alunos_no_dia: number;
  cobrancas_vencendo: number;
  cobrancas_atrasadas: number;
  fichas_vencendo: number;
  sem_ficha: number;
  avaliacoes_vencidas: number;
  experimentais_hoje: number;
  oportunidades_para_contatar: number;
  kids_no_espaco: number;
}

function Numero({ titulo, valor, para, dica }: { titulo: string; valor: number; para?: string; dica?: string }) {
  const corpo = (
    <>
      <p className="text-sm text-grafite-600">{titulo}</p>
      <p className="text-3xl font-bold">{valor}</p>
      {dica && <p className="text-xs text-grafite-600">{dica}</p>}
    </>
  );
  return (
    <Cartao>
      {para ? (
        <Link to={para} className="block hover:opacity-80">
          {corpo}
        </Link>
      ) : (
        corpo
      )}
    </Cartao>
  );
}

export function MeuDia() {
  const { atual } = useSessao();
  const [d, setD] = useState<Dia | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('meu_dia', { p_academia: atual!.academia.id });
    if (error) setErro(mensagemErro(error));
    setD((data as Dia) ?? null);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  return (
    <>
      <Cabecalho titulo="Meu dia" descricao="O que precisa de você hoje, em um lugar só." />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!d ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Cartao titulo="Suas aulas de hoje">
            {d.minhas_aulas.length === 0 ? (
              <p className="text-sm text-grafite-600">
                Você não tem aula hoje. A casa tem {d.aulas_da_casa} na grade.
              </p>
            ) : (
              <ul className="divide-y divide-grafite-200">
                {d.minhas_aulas.map((a) => (
                  <li key={a.aula_id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold">
                        {a.hora.slice(0, 5)} · {a.nome}
                      </p>
                      <p className="text-sm text-grafite-600">
                        {a.sala ?? 'Sem sala'}
                        {a.status === 'cancelada' && ' · cancelada'}
                      </p>
                    </div>
                    <p className="text-sm font-semibold">
                      {a.ocupadas}/{a.capacidade}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/app/aulas" className="mt-2 inline-block text-sm font-semibold text-brand-dark underline">
              Abrir a chamada
            </Link>
          </Cartao>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Numero titulo="Alunos que entraram hoje" valor={d.alunos_no_dia} para="/app/acesso" />
            <Numero titulo="Vencem hoje" valor={d.cobrancas_vencendo} para="/app/financeiro" dica="cobranças" />
            <Numero titulo="Em atraso" valor={d.cobrancas_atrasadas} para="/app/financeiro" dica="ligue hoje" />
            <Numero titulo="Alunos sem ficha" valor={d.sem_ficha} para="/app/treinos" />
            <Numero titulo="Fichas vencendo" valor={d.fichas_vencendo} para="/app/treinos" dica="nos próximos 7 dias" />
            <Numero titulo="Avaliações atrasadas" valor={d.avaliacoes_vencidas} para="/app/treinos" />
            <Numero titulo="Experimentais hoje" valor={d.experimentais_hoje} para="/app/vendas/experimentais" />
            <Numero titulo="Para contatar no funil" valor={d.oportunidades_para_contatar} para="/app/vendas" />
            <Numero titulo="Crianças no espaço kids" valor={d.kids_no_espaco} para="/app/kids" />
          </div>

          <Avisos academiaId={atual!.academia.id} perfil="equipe" />
        </div>
      )}
    </>
  );
}
