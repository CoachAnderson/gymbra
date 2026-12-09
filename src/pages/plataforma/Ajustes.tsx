import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

interface Config {
  dias_teste_padrao: number;
  dias_teste_livro: number;
  preco_assinatura: number | null;
}

interface Admin {
  usuario_id: string;
  nome: string | null;
  email: string | null;
  criado_em: string;
}

export function Ajustes() {
  const [c, setC] = useState<Config | null>(null);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState('');

  const carregar = useCallback(async () => {
    const [{ data, error }, { data: a }] = await Promise.all([
      supabase.rpc('ver_configuracoes_plataforma'),
      supabase.rpc('admins_da_plataforma'),
    ]);
    if (error) setErro(mensagemErro(error));
    setC((data as Config) ?? null);
    setAdmins((a as Admin[]) ?? []);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!c) return;
    setErro('');
    setSalvo('');
    const { error } = await supabase.rpc('salvar_configuracoes_plataforma', {
      p_dias_padrao: Number(c.dias_teste_padrao),
      p_dias_livro: Number(c.dias_teste_livro),
      p_preco: c.preco_assinatura === null ? null : Number(c.preco_assinatura),
    });
    if (error) return setErro(mensagemErro(error));
    setSalvo('Salvo. As academias novas já entram com esses valores.');
    void carregar();
  }

  async function liberar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const { error } = await supabase.rpc('liberar_admin', { p_email: email.trim() });
    if (error) return setErro(mensagemErro(error));
    setEmail('');
    void carregar();
  }

  async function tirar(a: Admin) {
    if (!window.confirm(`Tirar o acesso de ${a.nome ?? a.email}?`)) return;
    const { error } = await supabase.rpc('tirar_admin', { p_usuario: a.usuario_id });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo="Preço e teste grátis">
        {!c ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : (
          <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-3">
            <Campo
              id="a-preco"
              rotulo="Assinatura por mês"
              dica={c.preco_assinatura ? `Hoje: ${reais(c.preco_assinatura)}` : 'Ainda não definido'}
              type="number"
              step="0.01"
              value={String(c.preco_assinatura ?? '')}
              onChange={(e) => setC({ ...c, preco_assinatura: e.target.value === '' ? null : Number(e.target.value) })}
            />
            <Campo
              id="a-dias"
              rotulo="Teste sem código"
              dica="Dias para quem chega sem o livro"
              type="number"
              min={0}
              value={String(c.dias_teste_padrao)}
              onChange={(e) => setC({ ...c, dias_teste_padrao: Number(e.target.value) })}
            />
            <Campo
              id="a-dias-livro"
              rotulo="Teste com o código do livro"
              dica="Usado quando o código não traz um prazo próprio"
              type="number"
              min={0}
              value={String(c.dias_teste_livro)}
              onChange={(e) => setC({ ...c, dias_teste_livro: Number(e.target.value) })}
            />
            <div className="flex items-center gap-3 sm:col-span-3">
              <Botao type="submit">Salvar</Botao>
              {salvo && <span className="text-sm text-grafite-600">{salvo}</span>}
            </div>
          </form>
        )}
      </Cartao>

      <Cartao titulo="Quem administra a plataforma">
        <form onSubmit={liberar} className="mb-3 flex flex-col gap-2 sm:max-w-md">
          <Campo
            id="a-email"
            rotulo="Liberar acesso para"
            dica="A pessoa precisa já ter criado conta no Gymbra"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Botao type="submit">Liberar</Botao>
        </form>
        <ul className="divide-y divide-grafite-200">
          {admins.map((a) => (
            <li key={a.usuario_id} className="flex items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold">{a.nome ?? 'Sem nome'}</p>
                <p className="text-sm text-grafite-600">{a.email}</p>
              </div>
              <Botao variante="fantasma" onClick={() => void tirar(a)}>
                Tirar acesso
              </Botao>
            </li>
          ))}
        </ul>
      </Cartao>
    </div>
  );
}
