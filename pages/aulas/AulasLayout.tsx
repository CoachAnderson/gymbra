import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';

const ABAS = [
  { para: '/app/aulas', rotulo: 'Hoje', fim: true },
  { para: '/app/aulas/grade', rotulo: 'Grade da semana' },
  { para: '/app/aulas/salas', rotulo: 'Salas' },
  { para: '/app/aulas/ocupacao', rotulo: 'Ocupação', gestao: true },
];

export function AulasLayout() {
  const { atual } = useSessao();
  const gestao = ['dono', 'coordenador'].includes(atual!.papel);
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold">Aulas</h1>
        <p className="text-sm text-grafite-600">A grade da semana, a chamada do dia e quanto cada aula enche.</p>
      </header>
      <nav aria-label="Seções de aulas" className="flex flex-wrap gap-2">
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
