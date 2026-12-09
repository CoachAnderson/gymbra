import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';
import { Cabecalho } from '../../components/Layout';
import { Aviso } from '../../components/ui';

const ABAS = [
  { para: '/app/acesso', rotulo: 'Hoje', fim: true, quem: ['dono', 'coordenador', 'recepcao', 'professor'] },
  { para: '/app/acesso/frequencia', rotulo: 'Frequência', quem: ['dono', 'coordenador', 'recepcao', 'professor'] },
  { para: '/app/acesso/catracas', rotulo: 'Catracas e ponte', quem: ['dono', 'coordenador'] },
  { para: '/app/acesso/parceiro-checkin', rotulo: 'Check-in de parceiro', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/acesso/regras', rotulo: 'Regras de entrada', quem: ['dono', 'coordenador'] },
  { para: '/app/acesso/parceiros', rotulo: 'Parceiros', quem: ['dono', 'coordenador'] },
];

export function AcessoLayout() {
  const { atual } = useSessao();
  const papel = atual!.papel;
  return (
    <>
      <Cabecalho titulo="Acesso" descricao="Quem está entrando, a frequência da academia e as catracas." />
      <nav aria-label="Seções do acesso" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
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

export function SoGestaoAcesso({ children }: { children: React.ReactNode }) {
  const { atual } = useSessao();
  if (!['dono', 'coordenador'].includes(atual!.papel)) return <Aviso>Esta seção é do dono e do coordenador.</Aviso>;
  return <>{children}</>;
}
