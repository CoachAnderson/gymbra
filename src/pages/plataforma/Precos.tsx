import { useCallback, useEffect, useState } from 'react';
import { Save, Tag } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { lerValor, mensagemErro, reais, valorParaCampo } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';

interface Faixa {
  id?: string;
  nome: string;
  ate_alunos: number | null;
  preco_mensal: number;
  preco_anual: number;
  meses_gratis_anual: number;
  sob_consulta: boolean;
}

interface Condicoes {
  dias_sem_codigo: number;
  dias_com_codigo: number;
  desconto_leitor_pct: number;
  meses_desconto_leitor: number;
}

export function Precos() {
  const [faixas, setFaixas] = useState<Faixa[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [c, setC] = useState<Condicoes | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: f }, { data: cond }, { data: brutas }] = await Promise.all([
      supabase.rpc('tabela_de_precos'),
      supabase.rpc('condicoes_do_teste'),
      supabase.from('faixas_assinatura').select('id, ordem').order('ordem'),
    ]);
    setFaixas((f as Faixa[]) ?? []);
    setIds(((brutas as { id: string }[]) ?? []).map((x) => x.id));
    setC(cond as Condicoes);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function mudar(i: number, campo: keyof Faixa, valor: Faixa[keyof Faixa]) {
    setFaixas(faixas.map((f, j) => (i === j ? { ...f, [campo]: valor } : f)));
  }

  async function salvarFaixa(i: number) {
    const f = faixas[i];
    setMsg(null);
    setOcupado(`f${i}`);
    const { error } = await supabase.rpc('salvar_faixa', {
      p_id: ids[i] ?? null,
      p_nome: f.nome,
      p_ate: f.ate_alunos,
      p_preco: f.preco_mensal,
      p_meses_gratis: f.meses_gratis_anual,
      p_sob_consulta: f.sob_consulta,
      p_ordem: i + 1,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setMsg({ tipo: 'sucesso', texto: `Faixa "${f.nome}" salva. Já vale na página de preços.` });
    void carregar();
  }

  async function salvarCondicoes() {
    if (!c) return;
    setMsg(null);
    setOcupado('cond');
    const { error } = await supabase.rpc('salvar_condicoes_do_teste', {
      p_dias_sem: c.dias_sem_codigo,
      p_dias_com: c.dias_com_codigo,
      p_desconto: c.desconto_leitor_pct,
      p_meses_desconto: c.meses_desconto_leitor,
    });
    setOcupado('');
    if (error) {
      setMsg({ tipo: 'erro', texto: mensagemErro(error) });
      return;
    }
    setMsg({ tipo: 'sucesso', texto: 'Condições do teste salvas.' });
    void carregar();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Tag className="h-6 w-6 text-brand" aria-hidden="true" />
        <h2 className="text-xl font-bold">Tabela de preços</h2>
      </div>

      <Aviso tipo="info">
        O que você mudar aqui aparece na hora na página <strong>/precos</strong>, que é aberta a qualquer um.
        A faixa de cada academia segue a média de alunos ativos dos últimos 30 dias, não o número do dia.
      </Aviso>

      {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}

      {faixas.map((f, i) => (
        <Cartao key={i} titulo={f.nome}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo
              id={`f-nome-${i}`}
              rotulo="Nome da faixa"
              value={f.nome}
              onChange={(e) => mudar(i, 'nome', e.target.value)}
            />
            <Campo
              id={`f-ate-${i}`}
              rotulo="Até quantos alunos"
              value={f.ate_alunos == null ? '' : String(f.ate_alunos)}
              onChange={(e) =>
                mudar(i, 'ate_alunos', e.target.value.trim() === '' ? null : Number(e.target.value.replace(/\D/g, '')))
              }
              dica="Vazio = última faixa, sem teto"
            />
            <Campo
              id={`f-preco-${i}`}
              rotulo="Por mês"
              value={valorParaCampo(f.preco_mensal)}
              onChange={(e) => mudar(i, 'preco_mensal', lerValor(e.target.value))}
            />
            <Campo
              id={`f-gratis-${i}`}
              rotulo="Meses grátis no anual"
              value={String(f.meses_gratis_anual)}
              onChange={(e) => mudar(i, 'meses_gratis_anual', Number(e.target.value.replace(/\D/g, '') || 0))}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={f.sob_consulta}
                onChange={(e) => mudar(i, 'sob_consulta', e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
              Sob consulta (não mostra preço)
            </label>
            <span className="text-sm text-grafite-600">
              {f.sob_consulta
                ? 'A página mostra "Vamos conversar"'
                : `No anual: ${reais(f.preco_mensal * (12 - f.meses_gratis_anual))} por ano, ou ${reais(
                    (f.preco_mensal * (12 - f.meses_gratis_anual)) / 12,
                  )} por mês`}
            </span>
            <Botao onClick={() => void salvarFaixa(i)} carregando={ocupado === `f${i}`}>
              <Save className="h-4 w-4" aria-hidden="true" /> Salvar
            </Botao>
          </div>
        </Cartao>
      ))}

      {c && (
        <Cartao titulo="Teste grátis e desconto do livro">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Campo
              id="c-sem"
              rotulo="Dias de teste sem código"
              value={String(c.dias_sem_codigo)}
              onChange={(e) => setC({ ...c, dias_sem_codigo: Number(e.target.value.replace(/\D/g, '') || 0) })}
            />
            <Campo
              id="c-com"
              rotulo="Dias de teste com o código do livro"
              value={String(c.dias_com_codigo)}
              onChange={(e) => setC({ ...c, dias_com_codigo: Number(e.target.value.replace(/\D/g, '') || 0) })}
            />
            <Campo
              id="c-desc"
              rotulo="Desconto do leitor (%)"
              value={valorParaCampo(c.desconto_leitor_pct)}
              onChange={(e) => setC({ ...c, desconto_leitor_pct: lerValor(e.target.value) })}
            />
            <Campo
              id="c-meses"
              rotulo="Por quantos meses"
              value={String(c.meses_desconto_leitor)}
              onChange={(e) => setC({ ...c, meses_desconto_leitor: Number(e.target.value.replace(/\D/g, '') || 0) })}
            />
          </div>
          <div className="mt-4">
            <Botao onClick={() => void salvarCondicoes()} carregando={ocupado === 'cond'}>
              <Save className="h-4 w-4" aria-hidden="true" /> Salvar condições
            </Botao>
          </div>
        </Cartao>
      )}
    </div>
  );
}
