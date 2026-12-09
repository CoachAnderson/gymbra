import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { NOMES_PAPEL, UFS, type Papel } from '../lib/tipos';
import { apenasDigitos, cnpjValido, mascaraCnpj, mascaraTelefone, mensagemErro } from '../lib/util';
import { useSessao } from '../contexts/Sessao';
import { TelaAuth } from '../components/Layout';
import { Aviso, Botao, Campo, Selecao, TelaCarregando } from '../components/ui';
import { limparCodigoDoLivro, useCodigoDoLivro } from './Auth';

export function Comecar() {
  const { recarregar, escolherAcademia, academias, sair } = useSessao();
  const navegar = useNavigate();
  const codigoSalvo = useCodigoDoLivro();
  const [nome, setNome] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [codigo, setCodigo] = useState(codigoSalvo);
  const [diasCodigo, setDiasCodigo] = useState<number | null>(null);
  const [diasPadrao, setDiasPadrao] = useState<number | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    supabase
      .from('configuracoes_plataforma')
      .select('dias_teste_padrao')
      .maybeSingle()
      .then(({ data }) => setDiasPadrao(data?.dias_teste_padrao ?? null));
  }, []);

  useEffect(() => {
    const c = codigo.trim();
    if (c.length < 4) return setDiasCodigo(null);
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('validar_codigo_livro', { p_codigo: c });
      setDiasCodigo(typeof data === 'number' ? data : -1);
    }, 400);
    return () => clearTimeout(t);
  }, [codigo]);

  const cnpjErro = cnpj && !cnpjValido(cnpj) ? 'CNPJ inválido.' : '';

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (cnpjErro) return;
    if (codigo.trim() && diasCodigo === -1) return setErro('O código do livro é inválido. Apague o campo para seguir com o teste padrão.');
    setEnviando(true);
    const { data, error } = await supabase.rpc('criar_academia', {
      p_nome: nome.trim(),
      p_cnpj: cnpj ? apenasDigitos(cnpj) : null,
      p_telefone: telefone || null,
      p_cidade: cidade || null,
      p_uf: uf || null,
      p_codigo_livro: codigo.trim() || null,
    });
    if (error) {
      setEnviando(false);
      return setErro(mensagemErro(error));
    }
    limparCodigoDoLivro();
    await recarregar();
    escolherAcademia(data as string);
    navegar('/app', { replace: true });
  }

  return (
    <TelaAuth titulo="Cadastre sua academia" subtitulo="Esses dados aparecem para a equipe e podem ser alterados depois.">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Campo id="nome" rotulo="Nome da academia" required minLength={2} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo
          id="cnpj"
          rotulo="CNPJ (opcional)"
          inputMode="numeric"
          value={cnpj}
          erro={cnpjErro}
          onChange={(e) => setCnpj(mascaraCnpj(e.target.value))}
        />
        <Campo id="telefone" rotulo="Telefone / WhatsApp" inputMode="tel" value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} />
        <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
          <Campo id="cidade" rotulo="Cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} />
          <Selecao id="uf" rotulo="UF" value={uf} onChange={(e) => setUf(e.target.value)}>
            <option value="">—</option>
            {UFS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Selecao>
        </div>
        <Campo
          id="codigo"
          rotulo="Código do livro (opcional)"
          dica="Está impresso no livro A Academia que Ninguém Copia."
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())}
          erro={diasCodigo === -1 ? 'Código inválido ou esgotado.' : undefined}
        />
        {diasCodigo !== null && diasCodigo > 0 && <Aviso tipo="sucesso">Código válido: {diasCodigo} dias de teste grátis.</Aviso>}
        {!codigo.trim() && diasPadrao !== null && <Aviso>Sem código, o teste grátis é de {diasPadrao} dias.</Aviso>}
        <Botao type="submit" carregando={enviando}>
          Criar academia
        </Botao>
        {academias.length === 0 && (
          <button type="button" onClick={() => void sair()} className="min-h-11 text-sm font-semibold text-grafite-600 hover:underline">
            Sair
          </button>
        )}
      </form>

      <EntrarComoAluno />
    </TelaAuth>
  );
}

/** Quem é aluno de uma academia entra no aplicativo dele por aqui. */
function EntrarComoAluno() {
  const navegar = useNavigate();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function tentar(comCodigo: boolean) {
    setErro('');
    setAviso('');
    setOcupado(true);
    const { data, error } = comCodigo
      ? await supabase.rpc('usar_convite_aluno', { p_codigo: codigo.trim() })
      : await supabase.rpc('vincular_meu_cadastro');
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    const lista = (data as { academia: string }[]) ?? [];
    if (lista.length === 0) {
      return setAviso(
        'Não achamos seu cadastro pelo e-mail. Peça na recepção o código de primeiro acesso e use o campo abaixo.',
      );
    }
    navegar('/meu', { replace: true });
  }

  return (
    <div className="mt-6 border-t border-grafite-200 pt-5">
      <h2 className="text-base font-bold">Você é aluno de uma academia?</h2>
      <p className="mt-1 text-sm text-grafite-600">
        Entre no aplicativo do aluno para ver seu treino, marcar aulas e pagar.
      </p>
      {erro && (
        <div className="mt-3">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      {aviso && (
        <div className="mt-3">
          <Aviso>{aviso}</Aviso>
        </div>
      )}
      <div className="mt-3 flex flex-col gap-2">
        <Botao variante="secundario" carregando={ocupado} onClick={() => void tentar(false)}>
          Sou aluno — entrar
        </Botao>
        <Campo
          id="codigo-aluno"
          rotulo="Código de primeiro acesso (se a recepção te passou um)"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())}
        />
        {codigo.trim().length >= 6 && (
          <Botao variante="secundario" carregando={ocupado} onClick={() => void tentar(true)}>
            Entrar com o código
          </Botao>
        )}
      </div>
    </div>
  );
}

interface DadosConvite {
  academia_nome: string;
  papel: Papel;
  email: string;
  expirado: boolean;
  aceito: boolean;
}

export function AceitarConvite() {
  const { token = '' } = useParams();
  const { sessao, carregando, recarregar, escolherAcademia, perfil } = useSessao();
  const navegar = useNavigate();
  const [convite, setConvite] = useState<DadosConvite | null | undefined>(undefined);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    supabase.rpc('ver_convite', { p_token: token }).then(({ data }) => {
      const linha = Array.isArray(data) ? (data[0] as DadosConvite | undefined) : undefined;
      setConvite(linha ?? null);
    });
  }, [token]);

  if (carregando || convite === undefined) return <TelaCarregando />;

  if (!convite) {
    return (
      <TelaAuth titulo="Convite não encontrado">
        <Aviso tipo="erro">O link está incompleto ou o convite foi cancelado. Peça um novo convite à academia.</Aviso>
      </TelaAuth>
    );
  }

  const indisponivel = convite.aceito ? 'Este convite já foi usado.' : convite.expirado ? 'Este convite expirou. Peça um novo à academia.' : '';
  const voltar = { de: `/convite/${token}` };

  async function aceitar() {
    setErro('');
    setEnviando(true);
    const { data, error } = await supabase.rpc('aceitar_convite', { p_token: token });
    if (error) {
      setEnviando(false);
      return setErro(mensagemErro(error));
    }
    await recarregar();
    escolherAcademia(data as string);
    navegar('/app', { replace: true });
  }

  return (
    <TelaAuth titulo={`Convite de ${convite.academia_nome}`} subtitulo={`Você foi convidado como ${NOMES_PAPEL[convite.papel]}.`}>
      <div className="flex flex-col gap-4">
        {indisponivel && <Aviso tipo="erro">{indisponivel}</Aviso>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!indisponivel && !sessao && (
          <>
            <Aviso>
              Entre ou crie sua conta com o e-mail <strong>{convite.email}</strong> para aceitar.
            </Aviso>
            <Link to="/criar-conta" state={voltar} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">
              Criar conta
            </Link>
            <Link to="/entrar" state={voltar} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-grafite-200 px-4 text-sm font-semibold hover:bg-grafite-100">
              Já tenho conta
            </Link>
          </>
        )}
        {!indisponivel && sessao && (
          <>
            {perfil && perfil.email.toLowerCase() !== convite.email.toLowerCase() && (
              <Aviso tipo="alerta">
                Você entrou como {perfil.email}, mas o convite é para {convite.email}. Saia e entre com o e-mail do convite.
              </Aviso>
            )}
            <Botao onClick={() => void aceitar()} carregando={enviando}>
              Aceitar convite
            </Botao>
          </>
        )}
      </div>
    </TelaAuth>
  );
}
