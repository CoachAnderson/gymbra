import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Baby, LogIn, LogOut, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Aluno, Autorizado, Crianca, EstadaKids } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function Kids() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const trabalha = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [dentro, setDentro] = useState<EstadaKids[]>([]);
  const [criancas, setCriancas] = useState<Crianca[]>([]);
  const [autorizados, setAutorizados] = useState<Autorizado[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [nova, setNova] = useState<{ nome: string; responsavel: string; nascimento: string; alergias: string; cuidados: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: e }, { data: c }, { data: a }] = await Promise.all([
      supabase.from('v_kids').select('*').eq('academia_id', academiaId).is('saida', null).order('entrada'),
      supabase.from('criancas').select('*').eq('academia_id', academiaId).eq('ativa', true).order('nome'),
      supabase.from('autorizados').select('*').eq('academia_id', academiaId),
    ]);
    setDentro((e as EstadaKids[]) ?? []);
    setCriancas((c as Crianca[]) ?? []);
    setAutorizados((a as Autorizado[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!busca.trim()) return setAlunos([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from('alunos').select('id, nome').eq('academia_id', academiaId).ilike('nome', `%${busca.trim()}%`).limit(8);
      setAlunos((data as Aluno[]) ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, academiaId]);

  async function cadastrar(e: FormEvent, responsavelId: string) {
    e.preventDefault();
    if (!nova) return;
    setErro('');
    const { error } = await supabase.from('criancas').insert({
      academia_id: academiaId,
      responsavel_id: responsavelId,
      nome: nova.nome.trim(),
      data_nascimento: nova.nascimento || null,
      alergias: nova.alergias.trim() || null,
      cuidados: nova.cuidados.trim() || null,
    });
    if (error) return setErro(mensagemErro(error));
    setNova(null);
    setBusca('');
    void carregar();
  }

  async function entrar(c: Crianca) {
    const quem = window.prompt(`Quem está deixando ${c.nome}?`) ?? '';
    const { error } = await supabase.rpc('checkin_kids', { p_crianca: c.id, p_deixada_por: quem });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function sair(e: EstadaKids) {
    const lista = autorizados.filter((a) => a.crianca_id === e.crianca_id);
    const opcoes = ['0. Responsável (quem deixou)', ...lista.map((a, i) => `${i + 1}. ${a.nome}${a.parentesco ? ` (${a.parentesco})` : ''}`)].join('\n');
    const escolha = window.prompt(`Quem está levando ${e.crianca}?\n${opcoes}`);
    if (escolha === null) return;
    const i = Number(escolha) - 1;
    setErro('');
    const { error } = await supabase.rpc('checkout_kids', {
      p_estada: e.id,
      p_retirada_por: lista[i] ? null : e.deixada_por || 'Responsável',
      p_autorizado: lista[i]?.id ?? null,
    });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function adicionarAutorizado(c: Crianca) {
    const nome = window.prompt(`Quem mais pode retirar ${c.nome}?`);
    if (!nome) return;
    const parentesco = window.prompt('Parentesco (avó, tio, babá…)') ?? '';
    const documento = window.prompt('Documento (opcional)') ?? '';
    const { error } = await supabase.from('autorizados').insert({
      academia_id: academiaId,
      crianca_id: c.id,
      nome: nome.trim(),
      parentesco: parentesco.trim() || null,
      documento: documento.trim() || null,
    });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function removerAutorizado(a: Autorizado) {
    if (!window.confirm(`Tirar ${a.nome} da lista de autorizados?`)) return;
    const { error } = await supabase.from('autorizados').delete().eq('id', a.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold">Espaço kids</h1>
        <p className="text-sm text-grafite-600">Quem está lá dentro agora, com alergias à vista e saída só com quem está autorizado.</p>
      </header>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo={`No espaço agora (${dentro.length})`}>
        {dentro.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma criança no espaço.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {dentro.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold">
                    {e.crianca} <span className="font-normal text-grafite-600">desde {hora(e.entrada)}</span>
                  </p>
                  <p className="text-sm text-grafite-600">
                    Responsável: {e.responsavel}
                    {e.deixada_por && ` · deixada por ${e.deixada_por}`}
                  </p>
                  {e.alergias && <p className="text-sm font-semibold text-brand-dark">Alergia: {e.alergias}</p>}
                  {e.cuidados && <p className="text-sm text-grafite-600">{e.cuidados}</p>}
                </div>
                {trabalha && (
                  <Botao variante="secundario" onClick={() => void sair(e)}>
                    <LogOut className="h-4 w-4" aria-hidden="true" /> Saída
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao
        titulo={`Crianças cadastradas (${criancas.length})`}
        acao={
          trabalha && (
            <Botao variante="secundario" onClick={() => setNova({ nome: '', responsavel: '', nascimento: '', alergias: '', cuidados: '' })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova criança
            </Botao>
          )
        }
      >
        {nova && (
          <div className="mb-4 rounded-xl bg-grafite-50 p-3">
            <Campo id="kids-busca" rotulo="Responsável (aluno da academia)" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {alunos.length > 0 && (
              <ul className="mt-2 flex flex-col gap-2">
                {alunos.map((a) => (
                  <li key={a.id}>
                    <form onSubmit={(e) => void cadastrar(e, a.id)} className="grid gap-2 rounded-lg bg-white p-3 sm:grid-cols-2">
                      <p className="text-sm font-semibold sm:col-span-2">Filho(a) de {a.nome}</p>
                      <Campo id={`kids-nome-${a.id}`} rotulo="Nome da criança" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} required />
                      <Campo id={`kids-nasc-${a.id}`} rotulo="Nascimento" type="date" value={nova.nascimento} onChange={(e) => setNova({ ...nova, nascimento: e.target.value })} />
                      <Campo id={`kids-alerg-${a.id}`} rotulo="Alergias" value={nova.alergias} onChange={(e) => setNova({ ...nova, alergias: e.target.value })} />
                      <Campo id={`kids-cuid-${a.id}`} rotulo="Cuidados" value={nova.cuidados} onChange={(e) => setNova({ ...nova, cuidados: e.target.value })} />
                      <div className="sm:col-span-2">
                        <Botao type="submit">Cadastrar</Botao>
                      </div>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {criancas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma criança cadastrada ainda.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {criancas.map((c) => {
              const lista = autorizados.filter((a) => a.crianca_id === c.id);
              const ja = dentro.some((e) => e.crianca_id === c.id);
              return (
                <li key={c.id} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        <Baby className="mr-1 inline h-4 w-4" aria-hidden="true" />
                        {c.nome}
                      </p>
                      {c.alergias && <p className="text-sm font-semibold text-brand-dark">Alergia: {c.alergias}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Botao variante="fantasma" onClick={() => setAberta(aberta === c.id ? null : c.id)}>
                        Autorizados ({lista.length})
                      </Botao>
                      {trabalha && !ja && (
                        <Botao variante="secundario" onClick={() => void entrar(c)}>
                          <LogIn className="h-4 w-4" aria-hidden="true" /> Entrada
                        </Botao>
                      )}
                    </div>
                  </div>
                  {aberta === c.id && (
                    <div className="mt-2 border-t border-grafite-200 pt-2">
                      {lista.length === 0 ? (
                        <p className="text-sm text-grafite-600">Só o responsável pode retirar.</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {lista.map((a) => (
                            <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                              <span>
                                {a.nome}
                                {a.parentesco && ` · ${a.parentesco}`}
                                {a.documento && ` · ${a.documento}`}
                              </span>
                              {trabalha && (
                                <Botao variante="fantasma" aria-label={`Tirar ${a.nome}`} onClick={() => void removerAutorizado(a)}>
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Botao>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {trabalha && (
                        <Botao variante="fantasma" onClick={() => void adicionarAutorizado(c)}>
                          <Plus className="h-4 w-4" aria-hidden="true" /> Autorizar alguém
                        </Botao>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
