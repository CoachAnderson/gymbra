import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';
import { Cabecalho } from '../../components/Layout';
import { Aviso } from '../../components/ui';

const ABAS = [
  { para: '/app/treinos', rotulo: 'Quem precisa de atenção', fim: true },
  { para: '/app/treinos/exercicios', rotulo: 'Exercícios' },
  { para: '/app/treinos/modelos', rotulo: 'Modelos de ficha' },
];

export function TreinosLayout() {
  const { atual } = useSessao();
  if (atual!.papel === 'recepcao') {
    return (
      <>
        <Cabecalho titulo="Treinos" />
        <Aviso>Treinos e avaliações são da equipe técnica. A recepção vê as datas na ficha de cada aluno.</Aviso>
      </>
    );
  }
  return (
    <>
      <Cabecalho titulo="Treinos" descricao="A parte técnica: quem está sem ficha, sem avaliação, e a biblioteca da academia." />
      <nav aria-label="Seções de treinos" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
        {ABAS.map((a) => (
          <NavLink
            key={a.para}
            to={a.para}
            end={a.fim}
            className={({ isActive }) =>
              `whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${isActive ? 'bg-grafite text-white' : 'bg-white text-grafite-600 hover:bg-grafite-200'}`
            }
          >
            {a.rotulo}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
