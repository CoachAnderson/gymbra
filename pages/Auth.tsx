import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/util';
import { useSessao } from '../contexts/Sessao';
import { TelaAuth } from '../components/Layout';
import { Aviso, Botao, Campo } from '../components/ui';

const CHAVE_CODIGO = 'gymbra.codigoLivro';

/** Guarda o código do livro vindo do QR code (?codigo=...) para usar no cadastro da academia. */
export function useCodigoDoLivro() {
  const [params] = useSearchParams();
  const daUrl = params.get('codigo')?.trim().toUpperCase() ?? '';
  useEffect(() => {
    if (daUrl) sessionStorage.setItem(CHAVE_CODIGO, daUrl);
  }, [daUrl]);
  return daUrl || sessionStorage.getItem(CHAVE_CODIGO) || '';
}

export function limparCodigoDoLivro() {
  sessionStorage.removeItem(CHAVE_CODIGO);
}

function destinoDepoisDoLogin(estado: unknown) {
  const de = (estado as { de?: string } | null)?.de;
  return de && de.startsWith('/') ? de : '/app';
}

export function Entrar() {
  const { sessao } = useSessao();
  const local = useLocation();
  const navegar = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  useCodigoDoLivro();

  if (sessao) return <Navigate to={destinoDepoisDoLogin(local.state)} replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    navegar(destinoDepoisDoLogin(local.state), { replace: true });
  }

  return (
    <TelaAuth titulo="Entrar" subtitulo="Acesse a gestão da sua academia.">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Campo id="email" rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo id="senha" rotulo="Senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        <Botao type="submit" carregando={enviando}>
          Entrar
        </Botao>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <Link to="/esqueci-senha" className="font-semibold text-brand-dark hover:underline">
            Esqueci minha senha
          </Link>
          <Link to="/criar-conta" state={local.state} className="font-semibold text-brand-dark hover:underline">
            Criar conta grátis
          </Link>
        </div>
      </form>
    </TelaAuth>
  );
}

export function CriarConta() {
  const { sessao } = useSessao();
  const local = useLocation();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const codigo = useCodigoDoLivro();

  if (sessao) return <Navigate to={destinoDepoisDoLogin(local.state)} replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
    setEnviando(true);
    const destino = destinoDepoisDoLogin(local.state);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: senha,
      options: { data: { nome: nome.trim() }, emailRedirectTo: `${window.location.origin}${destino}` },
    });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    if (!data.session) setConfirmar(true);
  }

  if (confirmar) {
    return (
      <TelaAuth titulo="Confirme seu e-mail">
        <Aviso tipo="sucesso">
          Enviamos um link de confirmação para <strong>{email}</strong>. Abra o e-mail e clique no link para continuar.
        </Aviso>
      </TelaAuth>
    );
  }

  return (
    <TelaAuth titulo="Criar conta grátis" subtitulo="Comece o teste do Gymbra em poucos minutos.">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {codigo && <Aviso tipo="alerta">Código do livro <strong>{codigo}</strong> aplicado: seu teste grátis será estendido.</Aviso>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Campo id="nome" rotulo="Seu nome" autoComplete="name" required minLength={2} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo id="email" rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo
          id="senha"
          rotulo="Senha"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          dica="Mínimo de 8 caracteres."
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <label className="flex items-start gap-3 text-sm text-grafite-600">
          <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-5 w-5 accent-brand" />
          Autorizo o uso dos meus dados para criar e operar a conta, conforme a LGPD.
        </label>
        <Botao type="submit" carregando={enviando}>
          Criar conta
        </Botao>
        <p className="text-center text-sm text-grafite-600">
          Já tem conta?{' '}
          <Link to="/entrar" state={local.state} className="font-semibold text-brand-dark hover:underline">
            Entrar
          </Link>
        </p>
      </form>
    </TelaAuth>
  );
}

export function EsqueciSenha() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    setEnviado(true);
  }

  return (
    <TelaAuth titulo="Recuperar senha" subtitulo="Enviaremos um link para você criar uma nova senha.">
      {enviado ? (
        <Aviso tipo="sucesso">Se existir uma conta com {email}, o link chegará em alguns minutos.</Aviso>
      ) : (
        <form onSubmit={enviar} className="flex flex-col gap-4">
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <Campo id="email" rotulo="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Botao type="submit" carregando={enviando}>
            Enviar link
          </Botao>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/entrar" className="font-semibold text-brand-dark hover:underline">
          Voltar para o login
        </Link>
      </p>
    </TelaAuth>
  );
}

export function RedefinirSenha() {
  const navegar = useNavigate();
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    navegar('/app', { replace: true });
  }

  return (
    <TelaAuth titulo="Nova senha">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Campo
          id="senha"
          rotulo="Nova senha"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Botao type="submit" carregando={enviando}>
          Salvar nova senha
        </Botao>
      </form>
    </TelaAuth>
  );
}
