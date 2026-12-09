import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarDays, Dumbbell, Flame } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import { dataCurta, mensagemErro, reais } from '../../lib/util';
import { Avisos } from '../../components/Avisos';
import { BotaoInstalar } from '../../components/BotaoInstalar';
import { PesquisaNps } from '../../components/PesquisaNps';
import { Aviso, Cartao } from '../../components/ui';

interface Painel {
  aluno_id: string;
  nome: string;
  plano: string | null;
  plano_vence: string | null;
  em_atraso: number;
  valor_em_atraso: number;
  proxima_cobranca: { descricao: string; vencimento: string; valor: number } | null;
  ficha: { id: string; nome: string; validade: string; vencida: boolean } | null;
  ultima_avaliacao: string | null;
  treinos_no_mes: number;
  proxima_aula: { aula: string; data: string; hora: string; status: string } | null;
}

interface Post {
  id: string;
  titulo: string;
  texto: string;
  fixado: boolean;
  publicado_em: string;
}

export function Inicio() {
  const { atual } = useAluno();
  const [p, setP] = useState<Painel | null>(null);
  const [mural, setMural] = useState<Post[]>([]);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    if (!atual) return;
    const [{ data, error }, { data: m }] = await Promise.all([
      supabase.rpc('meu_painel', { p_academia: atual.academia_id }),
      supabase
        .from('v_mural')
        .select('id, titulo, texto, fixado, publicado_em')
        .eq('academia_id', atual.academia_id)
        .order('fixado', { ascending: false })
        .order('publicado_em', { ascending: false })
        .limit(5),
    ]);
    if (error) setErro(mensagemErro(error));
    setP((data as Painel) ?? null);
    setMural((m as Post[]) ?? []);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!p) return <p className="text-sm text-grafite-600">Carregando…</p>;

  const primeiro = p.nome.split(' ')[0];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Oi, {primeiro}</h1>

      {p.em_atraso > 0 && (
        <Aviso tipo="erro">
          <AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden="true" />
          {p.em_atraso === 1 ? 'Você tem 1 pagamento em atraso' : `Você tem ${p.em_atraso} pagamentos em atraso`} —{' '}
          {reais(p.valor_em_atraso)}.{' '}
          <Link to="/meu/pagamentos" className="font-semibold underline">
            Ver e pagar
          </Link>
        </Aviso>
      )}

      {atual && <PesquisaNps academiaId={atual.academia_id} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <Cartao>
          <p className="flex items-center gap-2 text-sm text-grafite-600">
            <Flame className="h-4 w-4" aria-hidden="true" /> Treinos neste mês
          </p>
          <p className="text-3xl font-bold">{p.treinos_no_mes}</p>
        </Cartao>
        <Cartao>
          <p className="flex items-center gap-2 text-sm text-grafite-600">
            <CalendarDays className="h-4 w-4" aria-hidden="true" /> Próxima aula
          </p>
          {p.proxima_aula ? (
            <>
              <p className="text-lg font-bold">{p.proxima_aula.aula}</p>
              <p className="text-sm text-grafite-600">
                {dataCurta(p.proxima_aula.data)} às {p.proxima_aula.hora.slice(0, 5)}
                {p.proxima_aula.status === 'fila' && ' · você está na fila'}
              </p>
            </>
          ) : (
            <p className="text-sm text-grafite-600">
              Nenhuma marcada.{' '}
              <Link to="/meu/agenda" className="font-semibold text-brand-dark underline">
                Ver a grade
              </Link>
            </p>
          )}
        </Cartao>
      </div>

      <Cartao titulo="Seu plano">
        <p className="font-semibold">{p.plano ?? 'Sem matrícula ativa'}</p>
        {p.plano_vence && <p className="text-sm text-grafite-600">Vai até {dataCurta(p.plano_vence)}</p>}
        {p.proxima_cobranca && (
          <p className="mt-2 text-sm">
            Próximo pagamento: <strong>{reais(p.proxima_cobranca.valor)}</strong> em {dataCurta(p.proxima_cobranca.vencimento)}
          </p>
        )}
      </Cartao>

      <Cartao titulo="Seu treino">
        {p.ficha ? (
          <>
            <p className="flex items-center gap-2 font-semibold">
              <Dumbbell className="h-4 w-4" aria-hidden="true" />
              {p.ficha.nome}
            </p>
            <p className="text-sm text-grafite-600">
              {p.ficha.vencida ? 'Está vencida — procure seu professor.' : `Vale até ${dataCurta(p.ficha.validade)}`}
            </p>
            <Link to="/meu/treino" className="mt-2 inline-block font-semibold text-brand-dark underline">
              Abrir o treino
            </Link>
          </>
        ) : (
          <p className="text-sm text-grafite-600">Você ainda não tem ficha. Fale com o professor na academia.</p>
        )}
      </Cartao>

      <BotaoInstalar />

      {atual && <Avisos academiaId={atual.academia_id} perfil="aluno" />}

      {mural.length > 0 && (
        <Cartao titulo="Mural">
          <ul className="divide-y divide-grafite-200">
            {mural.map((m) => (
              <li key={m.id} className="py-2.5">
                <p className="font-semibold">
                  {m.fixado && <span className="mr-1 text-brand-dark">★</span>}
                  {m.titulo}
                </p>
                <p className="whitespace-pre-line text-sm text-grafite-600">{m.texto}</p>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
