import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import { NOMES_AREA, type Area, type Plano } from '../lib/tipos';
import { mensagemErro, reais } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Campo, Cartao } from '../components/ui';

const AREAS = Object.keys(NOMES_AREA) as Area[];
const DURACOES = [1, 2, 3, 6, 12, 24];

type Rascunho = Omit<Plano, 'id' | 'academia_id' | 'valor_total' | 'taxa_matricula' | 'vezes_por_semana' | 'multa_cancelamento_pct' | 'dias_max_trancamento'> & {
  id?: string;
  valor_total: string;
  taxa_matricula: string;
  vezes_por_semana: string;
  multa_cancelamento_pct: string;
  dias_max_trancamento: string;
};

const NOVO: Rascunho = {
  nome: '',
  descricao: '',
  areas: ['musculacao'],
  duracao_meses: 1,
  valor_total: '',
  taxa_matricula: '0',
  vezes_por_semana: '',
  permite_trancamento: true,
  dias_max_trancamento: '30',
  multa_cancelamento_pct: '0',
  ativo: true,
};

const num = (v: string) => Number(v.replace(',', '.'));

function FormPlano({ inicial, aoSalvar, aoCancelar }: { inicial: Rascunho; aoSalvar: () => void; aoCancelar: () => void }) {
  const { atual } = useSessao();
  const [r, setR] = useState(inicial);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const total = num(r.valor_total);
  const mensal = total > 0 ? total / r.duracao_meses : 0;

  function alternarArea(a: Area) {
    setR((x) => ({ ...x, areas: x.areas.includes(a) ? x.areas.filter((y) => y !== a) : [...x.areas, a] }));
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (r.areas.length === 0) return setErro('Escolha pelo menos uma área.');
    if (!(total >= 0) || r.valor_total.trim() === '') return setErro('Informe o valor total do plano.');
    setSalvando(true);
    const campos = {
      nome: r.nome.trim(),
      descricao: r.descricao?.trim() || null,
      areas: r.areas,
      duracao_meses: r.duracao_meses,
      valor_total: total,
      taxa_matricula: num(r.taxa_matricula || '0'),
      vezes_por_semana: r.vezes_por_semana ? Number(r.vezes_por_semana) : null,
      permite_trancamento: r.permite_trancamento,
      dias_max_trancamento: r.permite_trancamento ? Number(r.dias_max_trancamento || 0) : 0,
      multa_cancelamento_pct: num(r.multa_cancelamento_pct || '0'),
      ativo: r.ativo,
    };
    const { error } = r.id
      ? await supabase.from('planos').update(campos).eq('id', r.id)
      : await supabase.from('planos').insert({ ...campos, academia_id: atual!.academia.id });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    aoSalvar();
  }

  return (
    <form onSubmit={salvar} className="grid gap-4 rounded-2xl border border-brand/40 bg-white p-5 sm:grid-cols-2 sm:p-6">
      <div className="sm:col-span-2">
        <Campo id="p-nome" rotulo="Nome do plano" required minLength={2} value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold">Áreas incluídas</legend>
        <div className="flex flex-wrap gap-2">
          {AREAS.map((a) => (
            <label
              key={a}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${
                r.areas.includes(a) ? 'border-brand bg-brand-soft' : 'border-grafite-200 bg-white'
              }`}
            >
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={r.areas.includes(a)} onChange={() => alternarArea(a)} />
              {NOMES_AREA[a]}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-grafite-600">Mais de uma área = combo. Cada área vira um centro de custo nos relatórios.</p>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="p-dur" className="text-sm font-semibold">
          Duração
        </label>
        <select
          id="p-dur"
          value={r.duracao_meses}
          onChange={(e) => setR({ ...r, duracao_meses: Number(e.target.value) })}
          className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3"
        >
          {DURACOES.map((d) => (
            <option key={d} value={d}>
              {d === 1 ? 'Mensal' : `${d} meses`}
            </option>
          ))}
        </select>
      </div>
      <Campo
        id="p-valor"
        rotulo="Valor total do plano (R$)"
        inputMode="decimal"
        required
        value={r.valor_total}
        dica={mensal > 0 ? `Equivale a ${reais(mensal)} por mês.` : undefined}
        onChange={(e) => setR({ ...r, valor_total: e.target.value })}
      />
      <Campo id="p-taxa" rotulo="Taxa de matrícula (R$)" inputMode="decimal" value={r.taxa_matricula} onChange={(e) => setR({ ...r, taxa_matricula: e.target.value })} />
      <Campo
        id="p-vezes"
        rotulo="Vezes por semana"
        type="number"
        min={1}
        max={7}
        dica="Deixe vazio para acesso livre."
        value={r.vezes_por_semana}
        onChange={(e) => setR({ ...r, vezes_por_semana: e.target.value })}
      />
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={r.permite_trancamento} onChange={(e) => setR({ ...r, permite_trancamento: e.target.checked })} />
        Permite trancamento
      </label>
      {r.permite_trancamento && (
        <Campo
          id="p-tranca"
          rotulo="Máximo de dias de trancamento"
          type="number"
          min={1}
          max={365}
          value={r.dias_max_trancamento}
          onChange={(e) => setR({ ...r, dias_max_trancamento: e.target.value })}
        />
      )}
      <Campo
        id="p-multa"
        rotulo="Multa de cancelamento (%)"
        inputMode="decimal"
        dica="Sobre o valor restante do contrato. Confira as regras com seu advogado."
        value={r.multa_cancelamento_pct}
        onChange={(e) => setR({ ...r, multa_cancelamento_pct: e.target.value })}
      />
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={r.ativo} onChange={(e) => setR({ ...r, ativo: e.target.checked })} />
        Plano ativo (aparece para novas matrículas)
      </label>
      {erro && (
        <div className="sm:col-span-2">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Botao type="submit" carregando={salvando}>
          Salvar plano
        </Botao>
        <Botao type="button" variante="fantasma" onClick={aoCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

const MARCADORES = [
  'academia_nome', 'academia_cnpj', 'aluno_nome', 'aluno_cpf', 'responsavel', 'plano_nome', 'areas', 'duracao_meses',
  'data_inicio', 'data_fim', 'valor_total', 'valor_mensal', 'desconto', 'valor_matricula', 'dia_vencimento',
  'regra_trancamento', 'regra_cancelamento', 'uso_imagem', 'cidade', 'data_hoje',
];

function ModeloContrato() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const souDono = atual!.papel === 'dono';
  const [texto, setTexto] = useState('');
  const [personalizado, setPersonalizado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('modelos_contrato').select('texto').eq('academia_id', academiaId).maybeSingle();
    if (data) {
      setTexto(data.texto);
      setPersonalizado(true);
    } else {
      const { data: padrao } = await supabase.rpc('contrato_padrao');
      setTexto((padrao as string) ?? '');
      setPersonalizado(false);
    }
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar() {
    setMsg(null);
    setSalvando(true);
    const { error } = await supabase.from('modelos_contrato').upsert({ academia_id: academiaId, texto, atualizado_em: new Date().toISOString() });
    setSalvando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setPersonalizado(true);
    setMsg({ tipo: 'sucesso', texto: 'Modelo salvo. Vale para as próximas matrículas.' });
  }

  async function restaurar() {
    if (!window.confirm('Voltar ao modelo padrão do Gymbra? O texto personalizado será apagado.')) return;
    const { error } = await supabase.from('modelos_contrato').delete().eq('academia_id', academiaId);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMsg({ tipo: 'sucesso', texto: 'Modelo padrão restaurado.' });
    await carregar();
  }

  const editavel = souDono && podeGravar;
  return (
    <Cartao titulo="Modelo de contrato">
      <p className="mb-3 text-sm text-grafite-600">
        O contrato é gerado e congelado no momento da matrícula. Os campos entre chaves duplas são preenchidos automaticamente. Revise o texto com o
        advogado da academia antes de usar.
      </p>
      <label htmlFor="modelo" className="sr-only">
        Texto do contrato
      </label>
      <textarea
        id="modelo"
        value={texto}
        disabled={!editavel}
        onChange={(e) => setTexto(e.target.value)}
        rows={16}
        className="w-full rounded-xl border border-grafite-200 p-3 font-mono text-[13px] leading-relaxed outline-none focus:border-brand disabled:bg-grafite-100"
      />
      <p className="mt-2 text-xs text-grafite-600">
        Campos disponíveis: {MARCADORES.map((m) => `{{${m}}}`).join(' · ')}
      </p>
      {msg && (
        <div className="mt-3">
          <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>
        </div>
      )}
      {editavel ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Botao onClick={() => void salvar()} carregando={salvando} disabled={texto.trim().length < 50}>
            Salvar modelo
          </Botao>
          {personalizado && (
            <Botao variante="secundario" onClick={() => void restaurar()}>
              Restaurar padrão
            </Botao>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-grafite-600">Só o dono pode alterar o modelo de contrato.</p>
      )}
    </Cartao>
  );
}

export function Planos() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const podeGerir = (atual!.papel === 'dono' || atual!.papel === 'coordenador') && podeGravar;
  const [planos, setPlanos] = useState<Plano[]>([]);
  const [editando, setEditando] = useState<Rascunho | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('planos').select('*').eq('academia_id', academiaId).order('ativo', { ascending: false }).order('nome');
    setPlanos((data as Plano[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function editar(p: Plano) {
    setEditando({
      ...p,
      valor_total: String(p.valor_total),
      taxa_matricula: String(p.taxa_matricula),
      vezes_por_semana: p.vezes_por_semana ? String(p.vezes_por_semana) : '',
      dias_max_trancamento: String(p.dias_max_trancamento),
      multa_cancelamento_pct: String(p.multa_cancelamento_pct),
    });
  }

  return (
    <>
      <Cabecalho
        titulo="Planos"
        descricao="Planos por área e duração. Piscina, coletivas e espaço kids podem ter preço e caixa próprios."
        acao={
          podeGerir && !editando ? (
            <Botao onClick={() => setEditando(NOVO)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Novo plano
            </Botao>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4">
        {editando && (
          <FormPlano
            inicial={editando}
            aoCancelar={() => setEditando(null)}
            aoSalvar={() => {
              setEditando(null);
              void carregar();
            }}
          />
        )}
        <Cartao titulo={`Planos cadastrados (${planos.length})`}>
          {planos.length === 0 ? (
            <p className="text-sm text-grafite-600">Nenhum plano ainda. Crie o primeiro para começar a matricular alunos.</p>
          ) : (
            <ul className="divide-y divide-grafite-200">
              {planos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {p.nome} {!p.ativo && <span className="ml-2 rounded-full bg-grafite-100 px-2 py-0.5 text-xs text-grafite-600">Inativo</span>}
                    </p>
                    <p className="text-sm text-grafite-600">
                      {p.areas.map((a) => NOMES_AREA[a]).join(' + ')} · {p.duracao_meses === 1 ? 'mensal' : `${p.duracao_meses} meses`} · {reais(p.valor_total)}
                      {p.duracao_meses > 1 && ` (${reais(p.valor_total / p.duracao_meses)}/mês)`}
                      {p.taxa_matricula > 0 && ` · matrícula ${reais(p.taxa_matricula)}`}
                    </p>
                  </div>
                  {podeGerir && (
                    <Botao variante="fantasma" aria-label={`Editar ${p.nome}`} onClick={() => editar(p)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
                    </Botao>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <ModeloContrato />
      </div>
    </>
  );
}
