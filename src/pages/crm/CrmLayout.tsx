import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';
import { Cabecalho } from '../../components/Layout';
import { Aviso } from '../../components/ui';

const ABAS = [
  { para: '/app/vendas', rotulo: 'Funil', fim: true, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/vendas/experimentais', rotulo: 'Aulas experimentais', quem: ['dono', 'coordenador', 'recepcao', 'professor'] },
  { para: '/app/vendas/coach', rotulo: 'Coach de vendas', quem: ['dono', 'coordenador', 'recepcao', 'professor'] },
  { para: '/app/vendas/parcerias', rotulo: 'Parcerias', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/vendas/relatorio', rotulo: 'Relatório', quem: ['dono', 'coordenador', 'recepcao'] },
];

export function CrmLayout() {
  const { atual } = useSessao();
  const papel = atual!.papel;
  return (
    <>
      <Cabecalho titulo="Vendas" descricao="Quem visitou, quem está decidindo e quem precisa de um retorno hoje." />
      <nav aria-label="Seções de vendas" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
        {ABAS.filter((a) => a.quem.includes(papel)).map((a) => (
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

export function SoAtendimento({ children }: { children: React.ReactNode }) {
  const { atual } = useSessao();
  if (!['dono', 'coordenador', 'recepcao'].includes(atual!.papel)) return <Aviso>O funil de vendas é do dono, do coordenador e da recepção.</Aviso>;
  return <>{children}</>;
}
