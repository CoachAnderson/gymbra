import { useState } from 'react';
import { MessageCircle, PhoneCall } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { NOMES_RESULTADO, type ResultadoContato } from '../lib/tipos';
import { linkWhatsApp, mensagemErro } from '../lib/util';
import { Aviso, Botao, Selecao } from './ui';

const RESULTADOS: ResultadoContato[] = ['falou', 'sem_resposta', 'voltou', 'vai_voltar', 'cancelou', 'outro'];

/**
 * Abre o WhatsApp com a mensagem pronta e registra o contato,
 * para a próxima pessoa saber o que já foi falado.
 */
export function ContatoAluno({
  alunoId,
  nome,
  telefone,
  chave,
  motivo,
  aoRegistrar,
}: {
  alunoId: string;
  nome: string;
  telefone: string | null;
  chave: string;
  motivo: string;
  aoRegistrar?: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [resultado, setResultado] = useState<ResultadoContato>('falou');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function preparar() {
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('mensagem_para', { p_aluno: alunoId, p_chave: chave });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    const linha = (data as { texto: string; telefone: string | null }[])?.[0];
    if (!linha) return setErro('Não encontrei a mensagem pronta.');
    setTexto(linha.texto);
    setAberto(true);
  }

  async function registrar(abrirZap: boolean) {
    setErro('');
    setOcupado(true);
    const { error } = await supabase.rpc('registrar_contato', {
      p_aluno: alunoId,
      p_motivo: motivo,
      p_canal: 'whatsapp',
      p_texto: texto,
      p_resultado: abrirZap ? null : resultado,
    });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    if (abrirZap) window.open(linkWhatsApp(telefone, texto), '_blank', 'noopener');
    setAberto(false);
    aoRegistrar?.();
  }

  if (!aberto) {
    return (
      <div className="flex flex-col gap-1">
        <Botao variante="secundario" carregando={ocupado} onClick={() => void preparar()}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Mensagem
        </Botao>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl bg-grafite-50 p-3">
      <label htmlFor={`msg-${alunoId}`} className="text-sm font-semibold">
        Mensagem para {nome}
      </label>
      <textarea
        id={`msg-${alunoId}`}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={4}
        className="mt-1 w-full rounded-xl border border-grafite-300 p-2 text-sm"
      />
      {!telefone && <Aviso>Este aluno não tem telefone no cadastro.</Aviso>}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Botao carregando={ocupado} onClick={() => void registrar(true)}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Abrir o WhatsApp
        </Botao>
        <Selecao
          id={`res-${alunoId}`}
          rotulo="Ou registre o que aconteceu"
          value={resultado}
          onChange={(e) => setResultado(e.target.value as ResultadoContato)}
        >
          {RESULTADOS.map((r) => (
            <option key={r} value={r}>
              {NOMES_RESULTADO[r]}
            </option>
          ))}
        </Selecao>
        <Botao variante="secundario" carregando={ocupado} onClick={() => void registrar(false)}>
          <PhoneCall className="h-4 w-4" aria-hidden="true" /> Só registrar
        </Botao>
        <Botao variante="fantasma" onClick={() => setAberto(false)}>
          Fechar
        </Botao>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
