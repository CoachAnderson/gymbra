import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';

const ABAS = [
  { para: '/app/equipe', rotulo: 'Pessoas', fim: true },
  { para: '/app/equipe/escala', rotulo: 'Escala' },
  { para: '/app/equipe/desempenho', rotulo: 'Desempenho', gestao: true },
  { para: '/app/equipe/carreira', rotulo: 'Carreira e formação' },
];

export function EquipeLayout() {
  const { atual } = useSessao();
  const gestao = ['dono', 'coordenador'].includes(atual!.papel);
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold">Equipe</h1>
        <p className="text-sm text-grafite-600">Quem trabalha com você, a escala da semana e como cada um está indo.</p>
      </header>
      <nav aria-label="Seções da equipe" className="flex flex-wrap gap-2">
        {ABAS.filter((a) => !a.gestao || gestao).map((a) => (
          <NavLink
            key={a.para}
            to={a.para}
            end={a.fim}
            className={({ isActive }) =>
              `min-h-10 rounded-full px-4 py-2 text-sm font-semibold transition ${
                isActive ? 'bg-grafite text-white' : 'bg-white text-grafite-700 hover:bg-brand-soft'
              }`
            }
          >
            {a.rotulo}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
