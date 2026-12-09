import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { CalendarDays, Dumbbell, Home, PiggyBank, QrCode, Trophy, Wallet } from 'lucide-react';
import { useSessao } from '../../contexts/Sessao';
import { AlunoProvider, useAluno } from '../../contexts/Aluno';
import { Botao, Selecao } from '../../components/ui';

const ABAS = [
  { para: '/meu', rotulo: 'Início', icone: Home, fim: true },
  { para: '/meu/treino', rotulo: 'Treino', icone: Dumbbell },
  { para: '/meu/agenda', rotulo: 'Aulas', icone: CalendarDays },
  { para: '/meu/pagamentos', rotulo: 'Pagar', icone: Wallet },
  { para: '/meu/desafios', rotulo: 'Desafios', icone: Trophy },
  { para: '/meu/cashback', rotulo: 'Crédito', icone: PiggyBank },
  { para: '/meu/carteirinha', rotulo: 'Entrar', icone: QrCode },
];

function Dentro() {
  const { carregando, academias, atual, escolher } = useAluno();
  const { perfil, sair } = useSessao();

  if (carregando) return <p className="p-6 text-sm text-grafite-600">Carregando…</p>;
  if (!atual) return <Navigate to="/comecar" replace />;

  return (
    <div className="min-h-screen bg-grafite-50 pb-20">
      <header className="sticky top-0 z-10 border-b border-grafite-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{atual.academia}</p>
            <p className="truncate text-xs text-grafite-600">{perfil?.nome ?? atual.aluno}</p>
          </div>
          <div className="flex items-center gap-2">
            {academias.length > 1 && (
              <Selecao id="troca-academia" rotulo="" value={atual.academia_id} onChange={(e) => escolher(e.target.value)}>
                {academias.map((a) => (
                  <option key={a.academia_id} value={a.academia_id}>
                    {a.academia}
                  </option>
                ))}
              </Selecao>
            )}
            <Botao variante="fantasma" onClick={() => void sair()}>
              Sair
            </Botao>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-5">
        <Outlet />
      </main>

      <nav
        aria-label="Menu do aluno"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-grafite-200 bg-white"
      >
        <ul className="mx-auto flex max-w-2xl">
          {ABAS.map((a) => (
            <li key={a.para} className="flex-1">
              <NavLink
                to={a.para}
                end={a.fim}
                className={({ isActive }) =>
                  `flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${
                    isActive ? 'text-brand-dark' : 'text-grafite-600'
                  }`
                }
              >
                <a.icone className="h-5 w-5" aria-hidden="true" />
                {a.rotulo}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export function LayoutAluno() {
  return (
    <AlunoProvider>
      <Dentro />
    </AlunoProvider>
  );
}
