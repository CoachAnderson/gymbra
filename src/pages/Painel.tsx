import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { Cabecalho } from '../components/Layout';
import { Cartao } from '../components/ui';
import { academiaAtiva, dataBR, diasRestantes, hojeISO, reais } from '../lib/util';

interface Passo {
  feito: boolean;
  titulo: string;
  descricao: string;
  link: string;
}

export function Painel() {
  const { atual, perfil } = useSessao();
  const [contagem, setContagem] = useState<{ unidades: number; membros: number; convites: number; planos: number; alunos: number } | null>(null);
  const [situacoes, setSituacoes] = useState<Record<string, number> | null>(null);
  const [fin, setFin] = useState<{ atraso: number; alunosAtraso: number; hoje: number; recebidoHoje: number } | null>(null);
  const veFinanceiro = atual ? ['dono', 'coordenador', 'recepcao'].includes(atual.papel) : false;

  useEffect(() => {
    if (!atual || !veFinanceiro) return;
    const id = atual.academia.id;
    const hoje = hojeISO();
    Promise.all([
      supabase.from('cobrancas').select('aluno_id, valor, vencimento').eq('academia_id', id).eq('status', 'aberta').lte('vencimento', hoje),
      supabase.from('lancamentos').select('valor').eq('academia_id', id).eq('tipo', 'entrada').eq('data', hoje).is('estornado_em', null),
    ]).then(([c, l]) => {
      const ab = (c.data as { aluno_id: string; valor: number; vencimento: string }[]) ?? [];
      const atrasadas = ab.filter((x) => x.vencimento < hoje);
      setFin({
        atraso: atrasadas.reduce((s, x) => s + Number(x.valor), 0),
        alunosAtraso: new Set(atrasadas.map((x) => x.aluno_id)).size,
        hoje: ab.filter((x) => x.vencimento === hoje).reduce((s, x) => s + Number(x.valor), 0),
        recebidoHoje: ((l.data as { valor: number }[]) ?? []).reduce((s, x) => s + Number(x.valor), 0),
      });
    });
  }, [atual, veFinanceiro]);

  useEffect(() => {
    if (!atual) return;
    const id = atual.academia.id;
    Promise.all([
      supabase.from('unidades').select('id', { count: 'exact', head: true }).eq('academia_id', id),
      supabase.from('membros').select('usuario_id', { count: 'exact', head: true }).eq('academia_id', id),
      supabase.from('convites').select('id', { count: 'exact', head: true }).eq('academia_id', id).is('aceito_em', null),
      supabase.from('planos').select('id', { count: 'exact', head: true }).eq('academia_id', id),
      supabase.from('v_alunos').select('situacao').eq('academia_id', id),
    ]).then(([u, m, c, p, al]) => {
      const lista = (al.data as { situacao: string }[] | null) ?? [];
      setContagem({ unidades: u.count ?? 0, membros: m.count ?? 0, convites: c.count ?? 0, planos: p.count ?? 0, alunos: lista.length });
      const s: Record<string, number> = {};
      for (const x of lista) s[x.situacao] = (s[x.situacao] ?? 0) + 1;
      setSituacoes(s);
    });
  }, [atual]);

  if (!atual) return null;
  const a = atual.academia;
  const primeiroNome = (perfil?.nome || '').split(' ')[0];

  const passos: Passo[] = [
    {
      feito: Boolean(a.telefone && a.cidade && a.uf),
      titulo: 'Complete os dados da academia',
      descricao: 'Telefone, cidade e CNPJ aparecem em contratos e recibos.',
      link: '/app/academia',
    },
    {
      feito: (contagem?.unidades ?? 0) > 0,
      titulo: 'Confira suas unidades',
      descricao: 'Cada unidade terá seus próprios alunos, aulas e catracas.',
      link: '/app/academia',
    },
    {
      feito: (contagem?.membros ?? 0) > 1 || (contagem?.convites ?? 0) > 0,
      titulo: 'Convide sua equipe',
      descricao: 'Coordenadores, professores e recepção, cada um com o acesso certo.',
      link: '/app/equipe',
    },
    {
      feito: (contagem?.planos ?? 0) > 0,
      titulo: 'Cadastre seus planos',
      descricao: 'Por área e duração: musculação, piscina, coletivas, combos.',
      link: '/app/planos',
    },
    {
      feito: (contagem?.alunos ?? 0) > 0,
      titulo: 'Matricule o primeiro aluno',
      descricao: 'Cadastro, plano e contrato digital assinado pelo celular.',
      link: '/app/alunos/novo',
    },
  ];
  const feitos = passos.filter((p) => p.feito).length;

  return (
    <>
      <Cabecalho titulo={primeiroNome ? `Olá, ${primeiroNome}` : 'Início'} descricao={a.nome} />

      {situacoes && (contagem?.alunos ?? 0) > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['ativo', 'Ativos', 'text-green-800'],
            ['vencido', 'Vencidos', 'text-red-700'],
            ['trancado', 'Trancados', 'text-amber-800'],
            ['sem_matricula', 'Sem matrícula', 'text-grafite-600'],
          ].map(([k, rotulo, cor]) => (
            <Link key={k} to="/app/alunos" className="rounded-2xl border border-grafite-200 bg-white p-4 hover:border-brand">
              <p className={`text-3xl font-extrabold ${cor}`}>{situacoes[k] ?? 0}</p>
              <p className="text-sm text-grafite-600">{rotulo}</p>
            </Link>
          ))}
        </div>
      )}

      {fin && (fin.atraso > 0 || fin.hoje > 0 || fin.recebidoHoje > 0) && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link to="/app/financeiro" className="rounded-2xl border border-grafite-200 bg-white p-4 hover:border-brand">
            <p className="text-2xl font-extrabold text-red-700">{reais(fin.atraso)}</p>
            <p className="text-sm text-grafite-600">
              Em atraso · {fin.alunosAtraso} {fin.alunosAtraso === 1 ? 'aluno' : 'alunos'}
            </p>
          </Link>
          <Link to="/app/financeiro/regua" className="rounded-2xl border border-grafite-200 bg-white p-4 hover:border-brand">
            <p className="text-2xl font-extrabold text-amber-800">{reais(fin.hoje)}</p>
            <p className="text-sm text-grafite-600">Vence hoje</p>
          </Link>
          <Link to="/app/financeiro/caixa" className="rounded-2xl border border-grafite-200 bg-white p-4 hover:border-brand">
            <p className="text-2xl font-extrabold text-green-800">{reais(fin.recebidoHoje)}</p>
            <p className="text-sm text-grafite-600">Recebido hoje</p>
          </Link>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px]">
        <Cartao titulo="Primeiros passos" acao={<span className="text-sm text-grafite-600">{feitos} de {passos.length}</span>}>
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-grafite-100" aria-hidden="true">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(feitos / passos.length) * 100}%` }} />
          </div>
          <ul className="flex flex-col gap-1">
            {passos.map((p) => (
              <li key={p.titulo}>
                <Link to={p.link} className="flex min-h-11 items-start gap-3 rounded-xl p-3 hover:bg-grafite-100">
                  {p.feito ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-700" aria-label="Concluído" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-grafite-400" aria-label="Pendente" />
                  )}
                  <span>
                    <span className={`block text-sm font-semibold ${p.feito ? 'text-grafite-600 line-through' : ''}`}>{p.titulo}</span>
                    <span className="block text-sm text-grafite-600">{p.descricao}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Cartao>

        <Cartao titulo="Seu plano">
          {a.status === 'ativa' ? (
            <p className="text-sm">Assinatura ativa.</p>
          ) : academiaAtiva(a) ? (
            <>
              <p className="text-4xl font-extrabold text-brand">{diasRestantes(a)}</p>
              <p className="text-sm text-grafite-600">dias de teste grátis, até {dataBR(a.teste_ate)}</p>
              {a.codigo_livro && <p className="mt-3 text-sm">Teste estendido pelo código do livro {a.codigo_livro}.</p>}
            </>
          ) : (
            <p className="text-sm text-red-700">Teste encerrado em {dataBR(a.teste_ate)}. A conta está em modo somente leitura.</p>
          )}
          <Link to="/app/assinatura" className="mt-4 inline-block text-sm font-semibold text-brand-dark hover:underline">
            Detalhes da assinatura
          </Link>
        </Cartao>
      </div>
    </>
  );
}
