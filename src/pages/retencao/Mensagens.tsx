import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { ModeloMensagem } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

const CHAVES = [
  { chave: 'primeiro_nome', explica: 'o primeiro nome do aluno' },
  { chave: 'nome', explica: 'o nome completo' },
  { chave: 'academia', explica: 'o nome da academia' },
  { chave: 'descricao', explica: 'a cobrança em aberto' },
  { chave: 'valor', explica: 'o valor dessa cobrança' },
  { chave: 'vencimento', explica: 'o vencimento dela' },
  { chave: 'plano_vence', explica: 'quando o plano termina' },
  { chave: 'dias_sem_vir', explica: 'há quantos dias não aparece' },
];

export function Mensagens() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [lista, setLista] = useState<ModeloMensagem[] | null>(null);
  const [edicao, setEdicao] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('modelos_mensagem').select('*').eq('academia_id', academiaId).order('titulo');
    setLista((data as ModeloMensagem[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function semear() {
    setErro('');
    const { error } = await supabase.rpc('semear_mensagens', { p_academia: academiaId });
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  async function salvar(m: ModeloMensagem) {
    setErro('');
    setSalvo('');
    const texto = edicao[m.id] ?? m.texto;
    const { error } = await supabase.from('modelos_mensagem').update({ texto }).eq('id', m.id);
    if (error) return setErro(mensagemErro(error));
    setSalvo(m.id);
    void carregar();
  }

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao titulo="Como funciona">
        <p className="text-sm text-grafite-600">
          Estas são as mensagens que aparecem prontas quando você vai falar com um aluno. O sistema troca as
          chaves pelos dados dele antes de abrir o WhatsApp.
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {CHAVES.map((c) => (
            <li key={c.chave} className="rounded-full bg-grafite-100 px-3 py-1 text-xs">
              <code>{`{{${c.chave}}}`}</code> — {c.explica}
            </li>
          ))}
        </ul>
        {gestao && lista?.length === 0 && (
          <div className="mt-3">
            <Botao variante="secundario" onClick={() => void semear()}>
              Usar as mensagens prontas do Gymbra
            </Botao>
          </div>
        )}
      </Cartao>

      {(lista ?? []).map((m) => (
        <Cartao key={m.id} titulo={m.titulo}>
          <textarea
            value={edicao[m.id] ?? m.texto}
            onChange={(e) => setEdicao({ ...edicao, [m.id]: e.target.value })}
            rows={3}
            disabled={!gestao}
            className="w-full rounded-xl border border-grafite-300 p-2 text-sm"
            aria-label={`Texto da mensagem ${m.titulo}`}
          />
          {gestao && (
            <div className="mt-2 flex items-center gap-3">
              <Botao variante="secundario" onClick={() => void salvar(m)}>
                Salvar
              </Botao>
              {salvo === m.id && <span className="text-sm text-grafite-600">Salvo.</span>}
            </div>
          )}
        </Cartao>
      ))}
    </div>
  );
}
