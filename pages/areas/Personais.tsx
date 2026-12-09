import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { FormaPagamento, Personal } from '../../lib/tipos';
import { mensagemErro, reais } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Personais() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const atende = ['dono', 'coordenador', 'recepcao'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<Personal[] | null>(null);
  const [novo, setNovo] = useState<Partial<Personal> | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('personais').select('*').eq('academia_id', academiaId).order('nome');
    setLista((data as Personal[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!novo) return;
    setErro('');
    const corpo = {
      academia_id: academiaId,
      nome: (novo.nome ?? '').trim(),
      cref: novo.cref?.trim() || null,
      telefone: novo.telefone?.trim() || null,
      email: novo.email?.trim() || null,
      mensalidade: Number(novo.mensalidade ?? 0),
      dia_vencimento: novo.dia_vencimento ? Number(novo.dia_vencimento) : null,
    };
    const { error } = novo.id
      ? await supabase.from('personais').update(corpo).eq('id', novo.id)
      : await supabase.from('personais').insert(corpo);
    if (error) return setErro(mensagemErro(error));
    setNovo(null);
    void carregar();
  }

  async function receber(p: Personal) {
    const valor = window.prompt(`Quanto ${p.nome} está pagando?`, String(p.mensalidade));
    if (!valor) return;
    const forma = window.prompt('Forma: pix, dinheiro, cartao_debito, cartao_credito, transferencia', 'pix');
    if (!forma) return;
    const competencia = window.prompt('Referente a (ex.: dezembro/2026)') ?? '';
    setErro('');
    const { error } = await supabase.rpc('receber_personal', {
      p_personal: p.id,
      p_valor: Number(valor.replace(',', '.')),
      p_forma: forma as FormaPagamento,
      p_competencia: competencia,
    });
    if (error) return setErro(mensagemErro(error));
    window.alert('Lançado no caixa, no centro de custo Personal.');
  }

  async function remover(p: Personal) {
    if (!window.confirm(`Tirar ${p.nome} da lista?`)) return;
    const { error } = await supabase.from('personais').update({ ativo: false }).eq('id', p.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Personais</h1>
          <p className="text-sm text-grafite-600">Quem atende dentro da academia, com a mensalidade do espaço.</p>
        </div>
        {gestao && (
          <Botao onClick={() => setNovo({ mensalidade: 0 })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Novo personal
          </Botao>
        )}
      </header>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {novo && (
        <Cartao titulo={novo.id ? 'Editar personal' : 'Novo personal'}>
          <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-3">
            <Campo id="p-nome" rotulo="Nome" value={novo.nome ?? ''} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required />
            <Campo id="p-cref" rotulo="CREF" value={novo.cref ?? ''} onChange={(e) => setNovo({ ...novo, cref: e.target.value })} />
            <Campo id="p-tel" rotulo="Telefone" value={novo.telefone ?? ''} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
            <Campo id="p-email" rotulo="E-mail" type="email" value={novo.email ?? ''} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
            <Campo
              id="p-mens"
              rotulo="Mensalidade do espaço"
              type="number"
              step="0.01"
              value={String(novo.mensalidade ?? 0)}
              onChange={(e) => setNovo({ ...novo, mensalidade: Number(e.target.value) })}
            />
            <Selecao
              id="p-venc"
              rotulo="Vencimento"
              value={String(novo.dia_vencimento ?? '')}
              onChange={(e) => setNovo({ ...novo, dia_vencimento: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Sem dia fixo</option>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Dia {d}
                </option>
              ))}
            </Selecao>
            <div className="flex gap-2 sm:col-span-3">
              <Botao type="submit">Salvar</Botao>
              <Botao variante="fantasma" onClick={() => setNovo(null)}>
                Cancelar
              </Botao>
            </div>
          </form>
        </Cartao>
      )}

      <Cartao titulo={`Personais (${lista?.filter((p) => p.ativo).length ?? 0})`}>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : lista.filter((p) => p.ativo).length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhum personal cadastrado.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {lista
              .filter((p) => p.ativo)
              .map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold">{p.nome}</p>
                    <p className="text-sm text-grafite-600">
                      {p.cref && `CREF ${p.cref} · `}
                      {reais(p.mensalidade)}
                      {p.dia_vencimento && ` · vence dia ${p.dia_vencimento}`}
                      {p.telefone && ` · ${p.telefone}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {atende && (
                      <Botao variante="secundario" onClick={() => void receber(p)}>
                        Receber
                      </Botao>
                    )}
                    {gestao && (
                      <>
                        <Botao variante="fantasma" onClick={() => setNovo(p)}>
                          Editar
                        </Botao>
                        <Botao variante="fantasma" aria-label={`Tirar ${p.nome}`} onClick={() => void remover(p)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      </>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
