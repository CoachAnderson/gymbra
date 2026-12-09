import { useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Baby, Building2, CalendarDays, ClipboardList, CreditCard, Dumbbell, DoorOpen,
  FileSpreadsheet, HeartPulse, Home, LogOut, MonitorPlay, Menu, ShoppingBag, Sparkles, Sun, Target, TrendingUp, UserCheck, UserRound, Users, Wallet, Waves, X } from 'lucide-react';
import { useSessao } from '../contexts/Sessao';
import { Logo } from './Logo';
import { BarraSuporte } from './BarraSuporte';
import { TelaCarregando } from './ui';
import { NOMES_PAPEL, type Area } from '../lib/tipos';
import { academiaAtiva, diasRestantes } from '../lib/util';

export function RotaPrivada() {
  const { carregando, sessao } = useSessao();
  const local = useLocation();
  if (carregando) return <TelaCarregando />;
  if (!sessao) return <Navigate to="/entrar" replace state={{ de: local.pathname + local.search }} />;
  return <Outlet />;
}

export function RotaComAcademia() {
  const { academias, dadosProntos } = useSessao();
  if (!dadosProntos) return <TelaCarregando />;
  if (academias.length === 0) return <Navigate to="/comecar" replace />;
  return <Outlet />;
}

const MENU: { para: string; rotulo: string; icone: typeof Home; fim?: boolean; quem?: string[]; area?: Area }[] = [
  { para: '/app', rotulo: 'Início', icone: Home, fim: true },
  { para: '/app/alunos', rotulo: 'Alunos', icone: UserRound },
  { para: '/app/vendas', rotulo: 'Vendas', icone: Target, quem: ['dono', 'coordenador', 'recepcao', 'professor'] },
  { para: '/app/meu-dia', rotulo: 'Meu dia', icone: Sun },
  { para: '/app/treinos', rotulo: 'Treinos', icone: Dumbbell, quem: ['dono', 'coordenador', 'professor'] },
  { para: '/app/aulas', rotulo: 'Aulas', icone: CalendarDays, area: 'coletivas' },
  { para: '/app/retencao', rotulo: 'Retenção', icone: HeartPulse, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/indicadores', rotulo: 'Indicadores', icone: TrendingUp, quem: ['dono', 'coordenador'] },
  { para: '/app/assistente', rotulo: 'Assistente', icone: Sparkles, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/tv', rotulo: 'TV', icone: MonitorPlay, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/piscina', rotulo: 'Piscina', icone: Waves, area: 'aquatica' },
  { para: '/app/kids', rotulo: 'Espaço kids', icone: Baby, area: 'espaco_kids', quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/personais', rotulo: 'Personais', icone: UserCheck, area: 'personal' },
  { para: '/app/planos', rotulo: 'Planos', icone: ClipboardList },
  { para: '/app/financeiro', rotulo: 'Financeiro', icone: Wallet, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/loja', rotulo: 'Loja', icone: ShoppingBag, quem: ['dono', 'coordenador', 'recepcao'] },
  { para: '/app/acesso', rotulo: 'Acesso', icone: DoorOpen },
  { para: '/app/academia', rotulo: 'Academia', icone: Building2 },
  { para: '/app/importar', rotulo: 'Importar dados', icone: FileSpreadsheet, quem: ['dono', 'coordenador'] },
  { para: '/app/equipe', rotulo: 'Equipe', icone: Users },
  { para: '/app/assinatura', rotulo: 'Assinatura', icone: CreditCard },
];

function Navegacao({ aoClicar }: { aoClicar?: () => void }) {
  const { atual } = useSessao();
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-1">
      {MENU.filter(
        (i) =>
          (!i.quem || (atual && i.quem.includes(atual.papel))) &&
          (!i.area || (atual?.academia.areas ?? []).includes(i.area)),
      ).map(({ para, rotulo, icone: Icone, fim }) => (
        <NavLink
          key={para}
          to={para}
          end={fim}
          onClick={aoClicar}
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
              isActive ? 'bg-brand text-white' : 'text-grafite-200 hover:bg-grafite-800 hover:text-white'
            }`
          }
        >
          <Icone className="h-5 w-5" aria-hidden="true" />
          {rotulo}
        </NavLink>
      ))}
    </nav>
  );
}

function FaixaTeste() {
  const { atual } = useSessao();
  if (!atual) return null;
  const a = atual.academia;
  if (a.status === 'ativa' && academiaAtiva(a)) {
    if (a.pago_ate && new Date(a.pago_ate).getTime() < Date.now()) {
      return (
        <div role="status" className="bg-brand-soft px-4 py-2.5 text-center text-sm text-grafite">
          O pagamento da assinatura do Gymbra não foi confirmado. Confira o cartão para não perder o acesso.{' '}
          <Link to="/app/assinatura" className="font-semibold text-brand-dark underline">
            Ver assinatura
          </Link>
        </div>
      );
    }
    return null;
  }
  if (!academiaAtiva(a)) {
    return (
      <div role="alert" className="bg-red-700 px-4 py-2.5 text-center text-sm text-white">
        {a.status === 'teste' ? 'O período de teste terminou.' : 'A assinatura do Gymbra não está em dia.'} Seus dados estão guardados e a conta está em modo somente leitura.{' '}
        <Link to="/app/assinatura" className="font-semibold text-white underline">
          Ver assinatura
        </Link>
      </div>
    );
  }
  const dias = diasRestantes(a);
  if (dias > 7) return null;
  return (
    <div role="status" className="bg-brand-soft px-4 py-2.5 text-center text-sm text-grafite">
      Faltam {dias} {dias === 1 ? 'dia' : 'dias'} de teste grátis.{' '}
      <Link to="/app/assinatura" className="font-semibold text-brand-dark underline">
        Ver assinatura
      </Link>
    </div>
  );
}

function SeletorAcademia() {
  const { academias, atual, escolherAcademia } = useSessao();
  if (!atual) return null;
  if (academias.length === 1) {
    return <p className="truncate text-sm font-semibold text-white">{atual.academia.nome}</p>;
  }
  return (
    <>
      <label htmlFor="seletor-academia" className="sr-only">
        Academia
      </label>
      <select
        id="seletor-academia"
        value={atual.academia.id}
        onChange={(e) => escolherAcademia(e.target.value)}
        className="w-full rounded-lg border border-grafite-600 bg-grafite-800 px-2 py-2 text-sm font-semibold text-white"
      >
        {academias.map((a) => (
          <option key={a.academia.id} value={a.academia.id}>
            {a.academia.nome}
          </option>
        ))}
      </select>
    </>
  );
}

function Lateral({ aoClicar }: { aoClicar?: () => void }) {
  const { perfil, atual, sair } = useSessao();
  return (
    <div className="flex h-full flex-col gap-6 bg-grafite p-4">
      <div className="px-2 pt-2">
        <Logo tamanho={30} claro />
      </div>
      <div className="flex flex-col gap-1 px-2">
        <SeletorAcademia />
        {atual && <p className="text-xs text-grafite-400">{NOMES_PAPEL[atual.papel]}</p>}
      </div>
      <Navegacao aoClicar={aoClicar} />
      <div className="mt-auto flex flex-col gap-2 border-t border-grafite-800 px-2 pt-4">
        <p className="truncate text-sm text-white">{perfil?.nome || perfil?.email}</p>
        <button
          type="button"
          onClick={() => void sair()}
          className="flex min-h-11 items-center gap-2 rounded-xl text-sm font-semibold text-grafite-200 hover:text-white"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
        </button>
      </div>
    </div>
  );
}

export function LayoutApp() {
  const [menuAberto, setMenuAberto] = useState(false);
  return (
    <>
      <BarraSuporte />
      <div className="min-h-screen lg:flex">
        <aside className="hidden w-64 shrink-0 lg:block">
        <div className="fixed inset-y-0 w-64">
          <Lateral />
        </div>
      </aside>

      <header className="flex items-center justify-between bg-grafite px-4 py-3 lg:hidden">
        <Logo tamanho={26} claro />
        <button
          type="button"
          onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
        >
          <Menu className="h-6 w-6" aria-hidden="true" />
        </button>
      </header>

      {menuAberto && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-black/50" onClick={() => setMenuAberto(false)} />
          <div className="absolute inset-y-0 left-0 w-72">
            <Lateral aoClicar={() => setMenuAberto(false)} />
            <button
              type="button"
              onClick={() => setMenuAberto(false)}
              aria-label="Fechar menu"
              className="absolute right-2 top-3 flex h-11 w-11 items-center justify-center rounded-xl text-white"
            >
              <X className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <FaixaTeste />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:py-10">
          <Outlet />
        </main>
        </div>
      </div>
    </>
  );
}

export function TelaAuth({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Logo tamanho={40} />
        </div>
        <div className="rounded-2xl border border-grafite-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight">{titulo}</h1>
          {subtitulo && <p className="mt-1 text-sm text-grafite-600">{subtitulo}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function Cabecalho({ titulo, descricao, acao }: { titulo: string; descricao?: string; acao?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-grafite-600">{descricao}</p>}
      </div>
      {acao}
    </div>
  );
}
