import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';
import { Cabecalho } from '../../components/Layout';
import { Aviso } from '../../components/ui';

const ABAS = [
  { para: '/app/financeiro', rotulo: 'Cobranças', fim: true, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/financeiro/regua', rotulo: 'Régua de cobrança', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/financeiro/caixa', rotulo: 'Caixa', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/financeiro/contas', rotulo: 'Contas a pagar', quem: ['dono', 'coordenador'] },
  { para: '/app/financeiro/relatorio', rotulo: 'Relatório', quem: ['dono', 'coordenador'] },
  { para: '/app/financeiro/nota-fiscal', rotulo: 'Nota fiscal', quem: ['dono', 'coordenador'] },
  { para: '/app/financeiro/cashback', rotulo: 'Dinheiro de volta', quem: ['dono', 'coordenador'] },
  { para: '/app/financeiro/configuracoes', rotulo: 'Configurações', quem: ['dono', 'coordenador'] },
];

export function FinanceiroLayout() {
  const { atual } = useSessao();
  const papel = atual!.papel;
  if (papel === 'professor') {
    return (
      <>
        <Cabecalho titulo="Financeiro" />
        <Aviso>O financeiro é acessado pelo dono, pelo coordenador e pela recepção.</Aviso>
      </>
    );
  }
  return (
    <>
      <Cabecalho titulo="Financeiro" />
      <nav aria-label="Seções do financeiro" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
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

export function SoGestao({ children }: { children: React.ReactNode }) {
  const { atual } = useSessao();
  if (!['dono', 'coordenador'].includes(atual!.papel)) return <Aviso>Esta seção é do dono e do coordenador.</Aviso>;
  return <>{children}</>;
}
