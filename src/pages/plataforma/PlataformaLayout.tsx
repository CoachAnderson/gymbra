import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { mensagemErro } from '../../lib/util';
import { Logo } from '../../components/Logo';
import { Aviso, Botao } from '../../components/ui';

const ABAS = [
  { para: '/plataforma', rotulo: 'Visão geral', fim: true },
  { para: '/plataforma/academias', rotulo: 'Academias' },
  { para: '/plataforma/codigos', rotulo: 'Códigos do livro' },
  { para: '/plataforma/ajustes', rotulo: 'Preço e teste' },
];

export function PlataformaLayout() {
  const { sessao, perfil, sair } = useSessao();
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function conferir() {
    const { data } = await supabase.rpc('eh_admin_plataforma');
    setAdmin(Boolean(data));
  }

  useEffect(() => {
    void conferir();
  }, [sessao]);

  async function assumir() {
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('assumir_plataforma');
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    void conferir();
  }

  if (admin === null) return <p className="p-6 text-sm text-grafite-600">Carregando…</p>;

  if (!admin) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
        <Logo />
        <h1 className="text-2xl font-bold">Painel da Medeiros Labs</h1>
        <p className="text-sm text-grafite-600">
          Esta tela é de quem administra o Gymbra. Se você é o dono da plataforma e ainda não tem acesso, assuma
          aqui — isso só funciona enquanto não existe nenhum administrador.
        </p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao carregando={ocupado} onClick={() => void assumir()}>
          Assumir a plataforma
        </Botao>
        <Botao variante="fantasma" onClick={() => void sair()}>
          Sair desta conta
        </Botao>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-grafite-50">
      <header className="border-b border-grafite-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Logo tamanho={28} />
            <div>
              <p className="font-bold">Medeiros Labs</p>
              <p className="text-xs text-grafite-600">{perfil?.nome ?? sessao?.user.email}</p>
            </div>
          </div>
          <nav aria-label="Seções do painel" className="flex flex-wrap gap-2">
            {ABAS.map((a) => (
              <NavLink
                key={a.para}
                to={a.para}
                end={a.fim}
                className={({ isActive }) =>
                  `min-h-10 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive ? 'bg-grafite text-white' : 'bg-grafite-100 text-grafite-700 hover:bg-brand-soft'
                  }`
                }
              >
                {a.rotulo}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-6">
        <Outlet />
      </main>
    </div>
  );
}
