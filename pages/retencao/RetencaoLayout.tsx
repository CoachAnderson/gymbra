import { NavLink, Outlet } from 'react-router-dom';

const ABAS = [
  { para: '/app/retencao', rotulo: 'Radar', fim: true },
  { para: '/app/retencao/avisos', rotulo: 'Avisos de hoje' },
  { para: '/app/retencao/90dias', rotulo: 'Primeiros 90 dias' },
  { para: '/app/retencao/nps', rotulo: 'Pesquisa' },
  { para: '/app/retencao/desafios', rotulo: 'Desafios' },
  { para: '/app/retencao/mensagens', rotulo: 'Mensagens prontas' },
];

export function RetencaoLayout() {
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold">Retenção</h1>
        <p className="text-sm text-grafite-600">Quem está escorregando, quem avisar hoje e o que o aluno anda achando.</p>
      </header>
      <nav aria-label="Seções de retenção" className="flex flex-wrap gap-2">
        {ABAS.map((a) => (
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
