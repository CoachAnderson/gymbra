import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Send, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useSessao } from '../contexts/Sessao';
import type { RespostaAssistente } from '../lib/tipos';
import { mensagemErro } from '../lib/util';
import { Cabecalho } from '../components/Layout';
import { Aviso, Botao, Cartao } from '../components/ui';

const SUGESTOES = [
  'Quem está em risco de cancelar?',
  'Quem está devendo?',
  'Quanto entrou este mês?',
  'Quantos alunos ativos eu tenho?',
  'Quais aulas estão vazias?',
  'Quantos alunos novos entraram este mês?',
  'Qual é o meu ticket médio?',
  'O que os alunos acham da academia?',
  'Quais planos estão vencendo?',
  'Quantos vieram treinar nesta semana?',
];

export function Assistente() {
  const { atual } = useSessao();
  const [pergunta, setPergunta] = useState('');
  const [conversa, setConversa] = useState<{ pergunta: string; r: RespostaAssistente }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function perguntar(texto: string) {
    const t = texto.trim();
    if (!t) return;
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('perguntar', { p_academia: atual!.academia.id, p_pergunta: t });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setConversa((c) => [{ pergunta: t, r: data as RespostaAssistente }, ...c]);
    setPergunta('');
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    void perguntar(pergunta);
  }

  return (
    <>
      <Cabecalho titulo="Assistente" descricao="Pergunte em português sobre a sua academia. A resposta vem dos dados reais, na hora." />

      <form onSubmit={enviar} className="mb-4 flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1">
          <label htmlFor="pergunta" className="text-sm font-semibold">
            Sua pergunta
          </label>
          <input
            id="pergunta"
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            placeholder="Quem está em risco de cancelar?"
            className="mt-1 min-h-11 w-full rounded-xl border border-grafite-300 px-3 text-sm"
          />
        </div>
        <Botao type="submit" carregando={ocupado}>
          <Send className="h-4 w-4" aria-hidden="true" /> Perguntar
        </Botao>
      </form>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {conversa.length === 0 && (
        <Cartao titulo="O que dá para perguntar">
          <p className="mb-3 text-sm text-grafite-600">
            O assistente lê os dados da sua academia e responde na hora. Ele não inventa número: tudo que aparece
            aqui sai das telas do sistema.
          </p>
          <ul className="flex flex-wrap gap-2">
            {SUGESTOES.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => void perguntar(s)}
                  className="min-h-10 rounded-full bg-grafite-100 px-4 text-sm font-semibold hover:bg-brand-soft"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </Cartao>
      )}

      <div className="flex flex-col gap-4">
        {conversa.map((c, i) => (
          <Cartao key={`${c.pergunta}-${i}`}>
            <p className="text-sm text-grafite-600">Você perguntou</p>
            <p className="font-semibold">{c.pergunta}</p>
            <div className="mt-3 rounded-xl bg-brand-soft p-3">
              <p className="flex items-center gap-2 text-sm font-bold text-brand-dark">
                <Sparkles className="h-4 w-4" aria-hidden="true" /> {c.r.titulo}
              </p>
              <p className="mt-1">{c.r.resposta}</p>
            </div>

            {c.r.lista.length > 0 && (
              <ul className="mt-3 divide-y divide-grafite-200">
                {c.r.lista.map((item, n) => (
                  <li key={n} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {item.aluno_id ? (
                        <Link to={`/app/alunos/${String(item.aluno_id)}`} className="font-semibold hover:underline">
                          {String(item.aluno ?? item.aula ?? '')}
                        </Link>
                      ) : (
                        <strong>{String(item.aluno ?? item.aula ?? '')}</strong>
                      )}
                      {item.motivo ? ` · ${String(item.motivo)}` : ''}
                      {item.descricao ? ` · ${String(item.descricao)}` : ''}
                      {item.detalhe ? ` · ${String(item.detalhe)}` : ''}
                      {item.hora ? ` · ${String(item.hora).slice(0, 5)}` : ''}
                      {item.decisao ? ` · ${String(item.decisao)}` : ''}
                      {item.acao ? <span className="block text-grafite-600">{String(item.acao)}</span> : null}
                    </span>
                    <span className="font-semibold">
                      {item.risco !== undefined ? `risco ${String(item.risco)}` : ''}
                      {item.valor !== undefined ? `R$ ${String(item.valor)}` : ''}
                      {item.ocupacao !== undefined ? `${String(item.ocupacao)}%` : ''}
                      {item.ocupadas !== undefined ? `${String(item.ocupadas)}/${String(item.capacidade)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {i === 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {c.r.sugestoes.slice(0, 5).map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => void perguntar(s)}
                      className="min-h-9 rounded-full bg-grafite-100 px-3 text-xs font-semibold hover:bg-brand-soft"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        ))}
      </div>
    </>
  );
}
