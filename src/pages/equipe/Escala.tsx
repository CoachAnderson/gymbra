import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { DIAS_SEMANA, type Escala as LinhaEscala, type MembroEquipe } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Escala() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [escalas, setEscalas] = useState<LinhaEscala[]>([]);
  const [pessoas, setPessoas] = useState<MembroEquipe[]>([]);
  const [nova, setNova] = useState<{ usuario_id: string; dia_semana: string; inicio: string; fim: string; funcao: string } | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [{ data: e }, { data: p }] = await Promise.all([
      supabase.from('escalas').select('*').eq('academia_id', academiaId).eq('ativa', true).order('dia_semana').order('inicio'),
      supabase.from('v_equipe').select('*').eq('academia_id', academiaId).eq('ativo', true).order('nome'),
    ]);
    setEscalas((e as LinhaEscala[]) ?? []);
    setPessoas((p as MembroEquipe[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!nova) return;
    setErro('');
    const { error } = await supabase.from('escalas').insert({
      academia_id: academiaId,
      usuario_id: nova.usuario_id,
      dia_semana: Number(nova.dia_semana),
      inicio: nova.inicio,
      fim: nova.fim,
      funcao: nova.funcao.trim() || null,
    });
    if (error) return setErro(mensagemErro(error));
    setNova(null);
    void carregar();
  }

  async function apagar(e: LinhaEscala) {
    if (!window.confirm('Tirar este turno da escala?')) return;
    const { error } = await supabase.from('escalas').delete().eq('id', e.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  const nomeDe = (id: string) => pessoas.find((p) => p.usuario_id === id)?.nome ?? 'Sem nome';

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {gestao && (
        <Cartao
          titulo="Novo turno"
          acao={
            !nova && (
              <Botao variante="secundario" onClick={() => setNova({ usuario_id: pessoas[0]?.usuario_id ?? '', dia_semana: '1', inicio: '06:00', fim: '12:00', funcao: '' })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar
              </Botao>
            )
          }
        >
          {nova ? (
            <form onSubmit={salvar} className="grid gap-2 sm:grid-cols-5">
              <Selecao id="e-pessoa" rotulo="Quem" value={nova.usuario_id} onChange={(ev) => setNova({ ...nova, usuario_id: ev.target.value })}>
                {pessoas.map((p) => (
                  <option key={p.usuario_id} value={p.usuario_id}>
                    {p.nome ?? 'Sem nome'}
                  </option>
                ))}
              </Selecao>
              <Selecao id="e-dia" rotulo="Dia" value={nova.dia_semana} onChange={(ev) => setNova({ ...nova, dia_semana: ev.target.value })}>
                {DIAS_SEMANA.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Selecao>
              <Campo id="e-ini" rotulo="Entra" type="time" value={nova.inicio} onChange={(ev) => setNova({ ...nova, inicio: ev.target.value })} />
              <Campo id="e-fim" rotulo="Sai" type="time" value={nova.fim} onChange={(ev) => setNova({ ...nova, fim: ev.target.value })} />
              <Campo id="e-func" rotulo="Onde" value={nova.funcao} onChange={(ev) => setNova({ ...nova, funcao: ev.target.value })} />
              <div className="flex gap-2 sm:col-span-5">
                <Botao type="submit">Salvar</Botao>
                <Botao variante="fantasma" onClick={() => setNova(null)}>
                  Cancelar
                </Botao>
              </div>
            </form>
          ) : (
            <p className="text-sm text-grafite-600">A escala se repete toda semana. Quem entra, a que horas e onde.</p>
          )}
        </Cartao>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {DIAS_SEMANA.map((dia, i) => {
          const turnos = escalas.filter((e) => e.dia_semana === i);
          return (
            <Cartao key={dia} titulo={dia}>
              {turnos.length === 0 ? (
                <p className="text-sm text-grafite-600">Ninguém escalado.</p>
              ) : (
                <ul className="divide-y divide-grafite-200">
                  {turnos.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                      <div>
                        <p className="font-semibold">{nomeDe(t.usuario_id)}</p>
                        <p className="text-sm text-grafite-600">
                          {t.inicio.slice(0, 5)} às {t.fim.slice(0, 5)}
                          {t.funcao && ` · ${t.funcao}`}
                        </p>
                      </div>
                      {gestao && (
                        <Botao variante="fantasma" aria-label="Tirar da escala" onClick={() => void apagar(t)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Botao>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          );
        })}
      </div>
    </div>
  );
}
