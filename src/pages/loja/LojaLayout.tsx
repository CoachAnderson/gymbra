import { NavLink, Outlet } from 'react-router-dom';
import { useSessao } from '../../contexts/Sessao';
import { Cabecalho } from '../../components/Layout';
import { Aviso } from '../../components/ui';

const ABAS = [
  { para: '/app/loja', rotulo: 'Vender', fim: true, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/loja/produtos', rotulo: 'Produtos e estoque', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/loja/vendas', rotulo: 'Vendas', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/loja/relatorio', rotulo: 'Relatório', quem: ['dono', 'coordenador'] },
];

export function LojaLayout() {
  const { atual } = useSessao();
  const papel = atual!.papel;
  if (papel === 'professor') {
    return (
      <>
        <Cabecalho titulo="Loja" />
        <Aviso>A loja é usada pelo dono, pelo coordenador e pela recepção.</Aviso>
      </>
    );
  }
  return (
    <>
      <Cabecalho titulo="Loja" descricao="Suplementos, bebidas, roupas e serviços avulsos." />
      <nav aria-label="Seções da loja" className="-mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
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
