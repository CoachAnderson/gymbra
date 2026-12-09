import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { dataCurta, mensagemErro, reais } from '../../lib/util';
import { LifeBuoy } from 'lucide-react';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

interface Linha {
  id: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  status: string;
  criado_em: string;
  teste_ate: string | null;
  pago_ate: string | null;
  codigo_livro: string | null;
  alunos: number;
  dono: string | null;
  ultimo_acesso: string | null;
}

interface Ficha {
  nome: string;
  cnpj: string | null;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  email: string | null;
  status: string;
  criado_em: string;
  teste_ate: string | null;
  pago_ate: string | null;
  codigo_livro: string | null;
  equipe: number;
  alunos: number;
  alunos_ativos: number;
  acessos_30d: number;
  ultimo_acesso: string | null;
  recebido_30d: number;
  usa: { aulas: number; fichas: number; produtos: number; catracas: number; alunos_no_app: number };
  donos: { nome: string; email: string }[] | null;
}

const SITUACAO: Record<string, string> = {
  teste: 'Em teste',
  ativa: 'Pagante',
  inadimplente: 'Inadimplente',
  cancelada: 'Cancelada',
};

export function Academias() {
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('academias_da_plataforma', { p_limite: 200 });
    if (error) setErro(mensagemErro(error));
    setLista((data as Linha[]) ?? []);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function abrir(id: string) {
    if (aberta === id) {
      setAberta(null);
      return;
    }
    setAberta(id);
    setFicha(null);
    const { data, error } = await supabase.rpc('academia_na_plataforma', { p_academia: id });
    if (error) return setErro(mensagemErro(error));
    setFicha(data as Ficha);
  }

  /**
   * Entra na conta da academia para dar suporte. Pede o motivo, que fica
   * registrado e o dono da academia enxerga depois.
   */
  async function entrarSuporte(id: string, nome: string) {
    const motivo = window.prompt(
      `Por que você precisa entrar na conta da ${nome}? Isso fica registrado e o dono vê.\n\nEx.: "Chamado 142: o dono não acha a tela de aulas"`,
    );
    if (!motivo) return;
    const mexer = window.confirm(
      'Vai precisar ALTERAR alguma coisa?\n\nOK = posso alterar. Cancelar = só quero ver (recomendado).',
    );
    const { error } = await supabase.rpc('entrar_no_suporte', {
      p_academia: id,
      p_motivo: motivo,
      p_somente_leitura: !mexer,
      p_horas: 2,
    });
    if (error) {
      setErro(mensagemErro(error));
      return;
    }
    window.location.assign('/app');
  }

  async function estender(id: string) {
    const dias = window.prompt('Quantos dias de teste a mais?', '15');
    if (!dias) return;
    const { error } = await supabase.rpc('estender_teste', { p_academia: id, p_dias: Number(dias) });
    if (error) return setErro(mensagemErro(error));
    void carregar();
    void abrir(id);
  }

  async function mudar(id: string, status: string) {
    const { error } = await supabase.rpc('mudar_status_academia', { p_academia: id, p_status: status });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const visiveis = (lista ?? []).filter((l) =>
    `${l.nome} ${l.cidade ?? ''} ${l.dono ?? ''} ${l.codigo_livro ?? ''}`.toLowerCase().includes(busca.toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Campo id="busca" rotulo="Procurar" placeholder="Nome, cidade, dono ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />

      <Cartao titulo={`Academias (${visiveis.length})`}>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {visiveis.map((a) => (
              <li key={a.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {a.nome}
                      {a.codigo_livro && <span className="ml-2 text-xs font-normal text-brand-dark">livro: {a.codigo_livro}</span>}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {SITUACAO[a.status] ?? a.status}
                      {a.status === 'teste' && a.teste_ate && ` até ${dataCurta(a.teste_ate)}`}
                      {a.status === 'ativa' && a.pago_ate && ` · pago até ${dataCurta(a.pago_ate)}`}
                      {' · '}
                      {a.alunos} aluno(s)
                      {a.dono && ` · ${a.dono}`}
                      {a.cidade && ` · ${a.cidade}/${a.uf ?? ''}`}
                      {' · último acesso '}
                      {a.ultimo_acesso ? dataCurta(a.ultimo_acesso) : 'nunca'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Botao variante="secundario" onClick={() => void entrarSuporte(a.id, a.nome)}>
                      <LifeBuoy className="h-4 w-4" aria-hidden="true" /> Entrar para ajudar
                    </Botao>
                    <Botao variante="secundario" onClick={() => void abrir(a.id)}>
                      {aberta === a.id ? 'Fechar' : 'Ver'}
                    </Botao>
                    <Botao variante="fantasma" onClick={() => void estender(a.id)}>
                      Estender teste
                    </Botao>
                    {a.status !== 'ativa' ? (
                      <Botao variante="fantasma" onClick={() => void mudar(a.id, 'ativa')}>
                        Marcar como pagante
                      </Botao>
                    ) : (
                      <Botao variante="fantasma" onClick={() => void mudar(a.id, 'cancelada')}>
                        Cancelar
                      </Botao>
                    )}
                  </div>
                </div>

                {aberta === a.id && (
                  <div className="mt-3 rounded-xl bg-grafite-50 p-4">
                    {!ficha ? (
                      <p className="text-sm text-grafite-600">Carregando…</p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Numero rotulo="Alunos ativos" valor={String(ficha.alunos_ativos)} dica={`${ficha.alunos} no cadastro`} />
                        <Numero rotulo="Equipe" valor={String(ficha.equipe)} />
                        <Numero rotulo="Entradas em 30 dias" valor={String(ficha.acessos_30d)} />
                        <Numero rotulo="Recebido em 30 dias" valor={reais(ficha.recebido_30d)} />
                        <Numero rotulo="Aulas na grade" valor={String(ficha.usa.aulas)} />
                        <Numero rotulo="Fichas de treino" valor={String(ficha.usa.fichas)} />
                        <Numero rotulo="Catracas ligadas" valor={String(ficha.usa.catracas)} />
                        <Numero rotulo="Alunos no aplicativo" valor={String(ficha.usa.alunos_no_app)} />
                        <div className="sm:col-span-2 lg:col-span-4">
                          <p className="text-sm text-grafite-600">
                            {ficha.cnpj && `CNPJ ${ficha.cnpj} · `}
                            {ficha.telefone && `${ficha.telefone} · `}
                            {ficha.email}
                          </p>
                          {ficha.donos?.map((d) => (
                            <p key={d.email} className="text-sm">
                              <strong>{d.nome}</strong> · {d.email}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

function Numero({ rotulo, valor, dica }: { rotulo: string; valor: string; dica?: string }) {
  return (
    <div className="rounded-xl bg-white p-3">
      <p className="text-xs text-grafite-600">{rotulo}</p>
      <p className="text-xl font-bold">{valor}</p>
      {dica && <p className="text-xs text-grafite-600">{dica}</p>}
    </div>
  );
}
