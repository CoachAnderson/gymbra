import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { mensagemErro } from '../lib/util';
import { Aviso, Botao, Cartao } from './ui';

/** A pergunta de 0 a 10 que a academia manda para o aluno. */
export function PesquisaNps({ academiaId }: { academiaId: string }) {
  const [pergunta, setPergunta] = useState<{ resposta_id: string; pesquisa: string; pergunta: string } | null>(null);
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState('');
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('minha_pesquisa', { p_academia: academiaId });
    setPergunta((data as { resposta_id: string; pesquisa: string; pergunta: string }[])?.[0] ?? null);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function enviar() {
    if (nota === null || !pergunta) return;
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('responder_nps', {
      p_resposta: pergunta.resposta_id,
      p_nota: nota,
      p_comentario: comentario.trim() || null,
    });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setPronto(true);
  }

  if (pronto) {
    return (
      <Cartao>
        <p className="font-semibold">Obrigado pela resposta!</p>
        <p className="text-sm text-grafite-600">
          {nota !== null && nota <= 6
            ? 'Alguém da equipe vai falar com você para entender melhor.'
            : 'Isso ajuda a academia a melhorar.'}
        </p>
      </Cartao>
    );
  }

  if (!pergunta) return null;

  return (
    <Cartao titulo={pergunta.pesquisa}>
      <p className="text-sm">{pergunta.pergunta}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {Array.from({ length: 11 }, (_, i) => i).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setNota(n)}
            aria-label={`Nota ${n}`}
            aria-pressed={nota === n}
            className={`h-11 w-11 rounded-xl text-sm font-bold ${
              nota === n ? 'bg-brand text-white' : 'bg-grafite-100 text-grafite-700'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      {nota !== null && (
        <div className="mt-3">
          <label htmlFor="nps-com" className="text-sm font-semibold">
            Quer contar o porquê? (opcional)
          </label>
          <textarea
            id="nps-com"
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-xl border border-grafite-300 p-2 text-sm"
          />
          <Botao carregando={ocupado} onClick={() => void enviar()}>
            Enviar
          </Botao>
        </div>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </Cartao>
  );
}
