import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_AREA, type Area, type Sala } from '../../lib/tipos';
import { mensagemErro } from '../../lib/util';
import { Aviso, Botao, Campo, Cartao, Selecao } from '../../components/ui';

export function Salas() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const areas = atual!.academia.areas ?? [];
  const gestao = ['dono', 'coordenador'].includes(atual!.papel) && podeGravar;
  const [salas, setSalas] = useState<Sala[] | null>(null);
  const [nome, setNome] = useState('');
  const [area, setArea] = useState<Area>(areas[0] ?? 'coletivas');
  const [capacidade, setCapacidade] = useState('20');
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('salas').select('*').eq('academia_id', academiaId).order('nome');
    setSalas((data as Sala[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const { error } = await supabase.from('salas').insert({
      academia_id: academiaId,
      nome: nome.trim(),
      area,
      capacidade: Number(capacidade) || 20,
    });
    if (error) return setErro(mensagemErro(error));
    setNome('');
    void carregar();
  }

  async function remover(s: Sala) {
    if (!window.confirm(`Apagar a sala ${s.nome}?`)) return;
    const { error } = await supabase.from('salas').delete().eq('id', s.id);
    if (error) return setErro(mensagemErro(error));
    void carregar();
  }

  return (
    <div className="flex flex-col gap-5">
      {gestao && (
        <Cartao titulo="Nova sala">
          <form onSubmit={criar} className="grid gap-3 sm:grid-cols-4">
            <Campo id="sala-nome" rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
            <Selecao id="sala-area" rotulo="Área" value={area} onChange={(e) => setArea(e.target.value as Area)}>
              {(areas.length ? areas : (['coletivas'] as Area[])).map((a) => (
                <option key={a} value={a}>
                  {NOMES_AREA[a]}
                </option>
              ))}
            </Selecao>
            <Campo
              id="sala-cap"
              rotulo="Capacidade"
              type="number"
              min={1}
              value={capacidade}
              onChange={(e) => setCapacidade(e.target.value)}
            />
            <div className="flex items-end">
              <Botao type="submit">Adicionar</Botao>
            </div>
            {erro && (
              <div className="sm:col-span-4">
                <Aviso tipo="erro">{erro}</Aviso>
              </div>
            )}
          </form>
        </Cartao>
      )}

      <Cartao titulo={`Salas (${salas?.length ?? 0})`}>
        {salas === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : salas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma sala cadastrada. A sala é onde a aula acontece.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {salas.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold">{s.nome}</p>
                  <p className="text-sm text-grafite-600">
                    {NOMES_AREA[s.area]} · {s.capacidade} lugares
                  </p>
                </div>
                {gestao && (
                  <Botao variante="fantasma" aria-label={`Apagar ${s.nome}`} onClick={() => void remover(s)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
