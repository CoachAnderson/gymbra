import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao } from '../../components/ui';
import { SoGestaoAcesso } from './AcessoLayout';

export function Regras() {
  const { atual, podeGravar, recarregar } = useSessao();
  const a = atual!.academia;
  const souDono = atual!.papel === 'dono';
  const [dias, setDias] = useState(String(a.bloqueio_dias_atraso ?? 5));
  const [semMatricula, setSemMatricula] = useState(a.bloquear_sem_matricula ?? true);
  const [limite, setLimite] = useState(a.cobrar_limite_semanal ?? true);
  const [medica, setMedica] = useState(a.exigir_liberacao_medica ?? false);
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'sucesso'; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const d = Number(dias);
    if (!Number.isInteger(d) || d < 0 || d > 180) return setMsg({ tipo: 'erro', texto: 'Informe de 0 a 180 dias.' });
    setSalvando(true);
    const { error } = await supabase
      .from('academias')
      .update({ bloqueio_dias_atraso: d, bloquear_sem_matricula: semMatricula, cobrar_limite_semanal: limite, exigir_liberacao_medica: medica })
      .eq('id', a.id);
    setSalvando(false);
    if (error) return setMsg({ tipo: 'erro', texto: mensagemErro(error) });
    setMsg({ tipo: 'sucesso', texto: 'Regras salvas. As catracas recebem a mudança na próxima sincronização.' });
    await recarregar();
  }

  const editavel = souDono && podeGravar;
  return (
    <SoGestaoAcesso>
      <Cartao titulo="Quem pode entrar">
        <form onSubmit={salvar} className="flex flex-col gap-4">
          <p className="text-sm text-grafite-600">
            Estas regras valem para as catracas e para a leitura na recepção. A saída nunca é barrada, e a recepção sempre pode
            liberar a entrada de alguém com uma justificativa, que fica registrada.
          </p>

          <div className="max-w-xs">
            <Campo
              id="r-dias"
              rotulo="Bloquear quem está em atraso há mais de"
              type="number"
              min={0}
              max={180}
              disabled={!editavel}
              dica="Em dias. Zero significa nunca bloquear por atraso."
              value={dias}
              onChange={(e) => setDias(e.target.value)}
            />
          </div>

          {[
            [semMatricula, setSemMatricula, 'Bloquear quem está sem matrícula ativa', 'Visitantes e ex-alunos não passam sozinhos na catraca.'],
            [limite, setLimite, 'Respeitar o limite de vezes por semana do plano', 'Quem tem plano de 2x ou 3x por semana é barrado ao passar do limite.'],
            [medica, setMedica, 'Exigir liberação médica em dia', 'Para academias que trabalham com grupos especiais e reabilitação.'],
          ].map(([valor, set, titulo, detalhe]) => (
            <label key={titulo as string} className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 accent-brand"
                disabled={!editavel}
                checked={valor as boolean}
                onChange={(e) => (set as (v: boolean) => void)(e.target.checked)}
              />
              <span>
                <span className="block text-sm font-semibold">{titulo as string}</span>
                <span className="block text-sm text-grafite-600">{detalhe as string}</span>
              </span>
            </label>
          ))}

          {msg && <Aviso tipo={msg.tipo}>{msg.texto}</Aviso>}
          {editavel ? (
            <Botao type="submit" carregando={salvando} className="self-start">
              Salvar regras
            </Botao>
          ) : (
            <p className="text-sm text-grafite-600">Só o dono altera as regras de entrada.</p>
          )}
        </form>
      </Cartao>
    </SoGestaoAcesso>
  );
}
