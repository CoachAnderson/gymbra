import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, MessageCircle, Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { DESCRICAO_PAPEL, NOMES_PAPEL, type Convite, type Membro, type Papel, type Perfil } from '../lib/tipos';
import { dataBR, mensagemErro } from '../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../components/ui';

const PAPEIS: Papel[] = ['dono', 'coordenador', 'professor', 'recepcao'];

function linkConvite(token: string) {
  return `${window.location.origin}/convite/${token}`;
}

export function Equipe() {
  const { atual, sessao, podeGravar } = useSessao();
  const academia = atual!.academia;
  const meuPapel = atual!.papel;
  const souDono = meuPapel === 'dono';
  const podeConvidar = (souDono || meuPapel === 'coordenador') && podeGravar;
  const papeisConvite: Papel[] = souDono ? ['coordenador', 'professor', 'recepcao'] : ['professor', 'recepcao'];

  const [membros, setMembros] = useState<Membro[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState<Papel>('professor');
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [copiado, setCopiado] = useState('');

  const carregar = useCallback(async () => {
    const { data: m } = await supabase.from('membros').select('*').eq('academia_id', academia.id).order('criado_em');
    const lista = (m as Membro[]) ?? [];
    const ids = lista.map((x) => x.usuario_id);
    const { data: p } = ids.length ? await supabase.from('perfis').select('id, nome, email, telefone').in('id', ids) : { data: [] };
    const porId = new Map(((p as Perfil[]) ?? []).map((x) => [x.id, x]));
    setMembros(lista.map((x) => ({ ...x, perfil: porId.get(x.usuario_id) ?? null })));
    if (souDono || meuPapel === 'coordenador') {
      const { data: c } = await supabase
        .from('convites')
        .select('*')
        .eq('academia_id', academia.id)
        .is('aceito_em', null)
        .order('criado_em', { ascending: false });
      setConvites((c as Convite[]) ?? []);
    }
  }, [academia.id, souDono, meuPapel]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function convidar(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    setEnviando(true);
    const { error } = await supabase.from('convites').insert({ academia_id: academia.id, email: email.trim().toLowerCase(), papel });
    setEnviando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setEmail('');
    setMsg({ tipo: 'sucesso', texto: 'Convite criado. Copie o link ou envie pelo WhatsApp.' });
    await carregar();
  }

  async function copiar(token: string) {
    await navigator.clipboard.writeText(linkConvite(token));
    setCopiado(token);
    setTimeout(() => setCopiado(''), 2000);
  }

  async function cancelarConvite(id: string) {
    const { error } = await supabase.from('convites').delete().eq('id', id);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await carregar();
  }

  async function mudarPapel(usuario: string, novo: Papel) {
    setMsg(null);
    const { error } = await supabase.rpc('alterar_papel_membro', { p_academia: academia.id, p_usuario: usuario, p_papel: novo });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await carregar();
  }

  async function remover(m: Membro) {
    const nome = m.perfil?.nome || m.perfil?.email || 'este membro';
    if (!window.confirm(`Remover ${nome} da equipe? A pessoa perde o acesso a esta academia.`)) return;
    setMsg(null);
    const { error } = await supabase.rpc('remover_membro', { p_academia: academia.id, p_usuario: m.usuario_id });
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    await carregar();
  }

  const podeRemover = (alvo: Membro) =>
    podeGravar && alvo.usuario_id !== sessao?.user.id && (souDono || (meuPapel === 'coordenador' && ['professor', 'recepcao'].includes(alvo.papel)));

  return (
    <>
      <div className="flex flex-col gap-4">
        {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

        {podeConvidar && (
          <Cartao titulo="Convidar para a equipe">
            <form onSubmit={convidar} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end">
              <Campo id="c-email" rotulo="E-mail da pessoa" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <Selecao id="c-papel" rotulo="Papel" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
                {papeisConvite.map((p) => (
                  <option key={p} value={p}>
                    {NOMES_PAPEL[p]}
                  </option>
                ))}
              </Selecao>
              <Botao type="submit" carregando={enviando}>
                <UserPlus className="h-4 w-4" aria-hidden="true" /> Criar convite
              </Botao>
            </form>
            <p className="mt-3 text-sm text-grafite-600">{DESCRICAO_PAPEL[papel]}. O convite vale por 7 dias.</p>
          </Cartao>
        )}

        {convites.length > 0 && (
          <Cartao titulo="Convites pendentes">
            <ul className="divide-y divide-grafite-200">
              {convites.map((c) => {
                const texto = encodeURIComponent(`Olá! Você foi convidado para a equipe da ${academia.nome} no Gymbra. Acesse: ${linkConvite(c.token)}`);
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{c.email}</p>
                      <p className="text-sm text-grafite-600">
                        {NOMES_PAPEL[c.papel]} · {new Date(c.expira_em) < new Date() ? 'expirado' : `vale até ${dataBR(c.expira_em)}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Botao variante="secundario" onClick={() => void copiar(c.token)}>
                        <Copy className="h-4 w-4" aria-hidden="true" /> {copiado === c.token ? 'Copiado' : 'Copiar link'}
                      </Botao>
                      <a
                        href={`https://wa.me/?text=${texto}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 px-4 text-sm font-semibold hover:bg-grafite-100"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                      </a>
                      {podeGravar && (
                        <Botao variante="perigo" aria-label={`Cancelar convite de ${c.email}`} onClick={() => void cancelarConvite(c.id)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Cartao>
        )}

        <Cartao titulo={`Membros (${membros.length})`}>
          <ul className="divide-y divide-grafite-200">
            {membros.map((m) => {
              const eu = m.usuario_id === sessao?.user.id;
              return (
                <li key={m.usuario_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {m.perfil?.nome || 'Sem nome'} {eu && <span className="text-sm font-normal text-grafite-600">(você)</span>}
                    </p>
                    <p className="truncate text-sm text-grafite-600">{m.perfil?.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {souDono && podeGravar ? (
                      <>
                        <label htmlFor={`papel-${m.usuario_id}`} className="sr-only">
                          Papel de {m.perfil?.nome}
                        </label>
                        <select
                          id={`papel-${m.usuario_id}`}
                          value={m.papel}
                          onChange={(e) => void mudarPapel(m.usuario_id, e.target.value as Papel)}
                          className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 text-sm font-semibold"
                        >
                          {PAPEIS.map((p) => (
                            <option key={p} value={p}>
                              {NOMES_PAPEL[p]}
                            </option>
                          ))}
                        </select>
                      </>
                    ) : (
                      <span className="rounded-full bg-grafite-100 px-3 py-1 text-sm font-semibold">{NOMES_PAPEL[m.papel]}</span>
                    )}
                    {podeRemover(m) && (
                      <Botao variante="perigo" aria-label={`Remover ${m.perfil?.nome}`} onClick={() => void remover(m)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Botao>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Cartao>
      </div>
    </>
  );
}
