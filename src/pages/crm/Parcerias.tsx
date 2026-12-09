import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Parceria } from '../../lib/tipos';
import { dataCurta, lerValor, mascaraTelefone, mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';
import { SoAtendimento } from './CrmLayout';

const TIPOS = ['empresa', 'escola', 'clube', 'condomínio', 'convênio médico', 'prefeitura', 'outro'];

export function Parcerias() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gere = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<Parceria[] | null>(null);
  const [contagem, setContagem] = useState<Record<string, number>>({});
  const [form, setForm] = useState<Partial<Parceria> | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [p, a] = await Promise.all([
      supabase.from('parcerias').select('*').eq('academia_id', academiaId).order('ativa', { ascending: false }).order('nome'),
      supabase.from('alunos').select('parceria_id').eq('academia_id', academiaId).not('parceria_id', 'is', null),
    ]);
    setLista((p.data as Parceria[]) ?? []);
    const c: Record<string, number> = {};
    for (const x of (a.data as { parceria_id: string }[]) ?? []) c[x.parceria_id] = (c[x.parceria_id] ?? 0) + 1;
    setContagem(c);
    setForm(null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const f = form!;
    const desconto = lerValor(String(f.desconto_pct ?? '0')) || 0;
    if (desconto < 0 || desconto > 100) return setErro('Desconto inválido.');
    setSalvando(true);
    const campos = {
      nome: (f.nome ?? '').trim(),
      tipo: f.tipo ?? 'empresa',
      contato_nome: f.contato_nome?.trim() || null,
      contato_telefone: f.contato_telefone?.trim() || null,
      desconto_pct: desconto,
      validade: f.validade || null,
      observacao: f.observacao?.trim() || null,
      ativa: f.ativa ?? true,
    };
    const { error } = f.id
      ? await supabase.from('parcerias').update(campos).eq('id', f.id)
      : await supabase.from('parcerias').insert({ ...campos, academia_id: academiaId });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  return (
    <SoAtendimento>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-grafite-600">
            Empresas, escolas e convênios que mandam alunos. Cada parceria tem seu desconto e aparece no cadastro do aluno.
          </p>
          {gere && !form && (
            <Botao onClick={() => setForm({ tipo: 'empresa', desconto_pct: 10, ativa: true })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova parceria
            </Botao>
          )}
        </div>

        {form && (
          <form onSubmit={salvar} className="grid gap-3 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2">
            <Campo id="pa-nome" rotulo="Nome" required minLength={2} value={form.nome ?? ''} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            <Selecao id="pa-tipo" rotulo="Tipo" value={form.tipo ?? 'empresa'} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </Selecao>
            <Campo id="pa-cont" rotulo="Pessoa de contato" value={form.contato_nome ?? ''} onChange={(e) => setForm({ ...form, contato_nome: e.target.value })} />
            <Campo id="pa-tel" rotulo="Telefone" inputMode="tel" value={form.contato_telefone ?? ''} onChange={(e) => setForm({ ...form, contato_telefone: mascaraTelefone(e.target.value) })} />
            <Campo id="pa-desc" rotulo="Desconto (%)" inputMode="decimal" value={String(form.desconto_pct ?? '')} onChange={(e) => setForm({ ...form, desconto_pct: e.target.value as unknown as number })} />
            <Campo id="pa-val" rotulo="Vale até" type="date" value={form.validade ?? ''} onChange={(e) => setForm({ ...form, validade: e.target.value })} />
            <div className="sm:col-span-2">
              <Campo id="pa-obs" rotulo="Observação" value={form.observacao ?? ''} onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
              <input type="checkbox" className="h-5 w-5 accent-brand" checked={form.ativa ?? true} onChange={(e) => setForm({ ...form, ativa: e.target.checked })} />
              Parceria ativa
            </label>
            {erro && (
              <div className="sm:col-span-2">
                <Aviso tipo="erro">{erro}</Aviso>
              </div>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Botao type="submit" carregando={salvando}>
                Salvar
              </Botao>
              <Botao type="button" variante="fantasma" onClick={() => setForm(null)}>
                Cancelar
              </Botao>
            </div>
          </form>
        )}

        <Cartao>
          {lista === null ? (
            <p className="text-sm text-grafite-600">Carregando…</p>
          ) : lista.length === 0 ? (
            <p className="text-sm text-grafite-600">
              Nenhuma parceria ainda. Empresas da região, escolas e condomínios vizinhos costumam ser a fonte mais barata de
              alunos novos.
            </p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {lista.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {p.nome}
                      {!p.ativa && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativa</span>}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {p.tipo} · {p.desconto_pct}% de desconto
                      {p.validade && ` · até ${dataCurta(p.validade)}`}
                      {p.contato_nome && ` · ${p.contato_nome}`}
                      {p.contato_telefone && ` ${p.contato_telefone}`}
                    </p>
                    <p className="text-sm">
                      <strong>{contagem[p.id] ?? 0}</strong> {contagem[p.id] === 1 ? 'aluno veio' : 'alunos vieram'} por esta parceria
                    </p>
                  </div>
                  {gere && (
                    <Botao variante="fantasma" onClick={() => setForm(p)}>
                      Editar
                    </Botao>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </SoAtendimento>
  );
}
