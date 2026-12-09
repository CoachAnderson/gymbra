import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import type { Ficha, ItemFicha } from '../../lib/tipos';
import { dataCurta, mensagemErro } from '../../lib/util';
import { Ilustracao, tituloDoDesenho } from '../../components/ilustracoes';
import { urlDoVideo } from '../../components/VideoExercicio';
import { Aviso, Botao, Cartao } from '../../components/ui';

type Midia = Record<string, { ilustracao: string | null; video_path: string | null }>;

export function MeuTreino() {
  const { atual } = useAluno();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [itens, setItens] = useState<ItemFicha[]>([]);
  const [midia, setMidia] = useState<Midia>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [feitos, setFeitos] = useState<Record<string, boolean>>({});
  const [carga, setCarga] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    if (!atual) return;
    setCarregando(true);
    const { data: f } = await supabase
      .from('fichas')
      .select('*')
      .eq('aluno_id', atual.aluno_id)
      .eq('ativa', true)
      .order('validade', { ascending: false })
      .limit(1)
      .maybeSingle();
    setFicha((f as Ficha) ?? null);
    if (f) {
      const { data: i } = await supabase.from('ficha_itens').select('*').eq('ficha_id', (f as Ficha).id).order('ordem');
      const lista = (i as ItemFicha[]) ?? [];
      setItens(lista);
      const ids = [...new Set(lista.map((x) => x.exercicio_id).filter(Boolean))] as string[];
      if (ids.length) {
        const { data: ex } = await supabase.from('exercicios').select('id, ilustracao, video_path').in('id', ids);
        setMidia(
          Object.fromEntries(
            ((ex as { id: string; ilustracao: string | null; video_path: string | null }[]) ?? []).map((e) => [e.id, e]),
          ),
        );
      }
    } else {
      setItens([]);
    }
    setCarregando(false);
  }, [atual]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function anotar(item: ItemFicha) {
    const valor = (carga[item.id] ?? '').trim();
    if (!valor) return;
    setErro('');
    const { error } = await supabase.rpc('registrar_minha_carga', { p_item: item.id, p_carga: valor.replace(',', '.') });
    if (error) return setErro(mensagemErro(error));
    setCarga({ ...carga, [item.id]: '' });
    void carregar();
  }

  if (carregando) return <p className="text-sm text-grafite-600">Carregando…</p>;

  if (!ficha) {
    return (
      <Cartao titulo="Seu treino">
        <p className="text-sm text-grafite-600">
          Você ainda não tem uma ficha montada. Procure seu professor na academia para montar a sua.
        </p>
      </Cartao>
    );
  }

  const prontos = itens.filter((i) => feitos[i.id]).length;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">{ficha.nome}</h1>
        <p className="text-sm text-grafite-600">
          {ficha.validade && (new Date(`${ficha.validade}T12:00:00`) < new Date()
            ? 'Ficha vencida — procure seu professor.'
            : `Vale até ${dataCurta(ficha.validade)}`)}
          {' · '}
          {prontos} de {itens.length} feitos hoje
        </p>
      </header>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <ul className="flex flex-col gap-3">
        {itens.map((i) => {
          const m = i.exercicio_id ? midia[i.exercicio_id] : undefined;
          const video = urlDoVideo(m?.video_path ?? null);
          return (
            <li key={i.id} className={`rounded-2xl border p-3 ${feitos[i.id] ? 'border-brand bg-brand-soft' : 'border-grafite-200 bg-white'}`}>
              <div className="flex items-start gap-3">
                <button type="button" onClick={() => setAberto(aberto === i.id ? null : i.id)} aria-label={`Ver execução de ${i.nome}`}>
                  <Ilustracao nome={m?.ilustracao} tamanho={64} titulo={`Execução de ${i.nome}`} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {i.ordem}. {i.nome}
                  </p>
                  <p className="text-sm">
                    <strong>
                      {i.series} × {i.repeticoes}
                    </strong>
                    {i.carga && ` · ${i.carga}`}
                    {i.descanso_seg ? ` · descanso ${i.descanso_seg}s` : ''}
                  </p>
                  {i.observacao && <p className="text-sm text-grafite-600">{i.observacao}</p>}
                </div>
                <Botao
                  variante={feitos[i.id] ? 'secundario' : 'fantasma'}
                  aria-label={feitos[i.id] ? `Desmarcar ${i.nome}` : `Marcar ${i.nome} como feito`}
                  onClick={() => setFeitos({ ...feitos, [i.id]: !feitos[i.id] })}
                >
                  <Check className="h-5 w-5" aria-hidden="true" />
                </Botao>
              </div>

              {aberto === i.id && (
                <div className="mt-3 border-t border-grafite-200 pt-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <Ilustracao nome={m?.ilustracao} tamanho={150} titulo={`Execução de ${i.nome}`} />
                    <div className="min-w-56 flex-1">
                      <p className="mb-2 text-sm font-semibold">{tituloDoDesenho(m?.ilustracao)}</p>
                      {video && <video src={video} controls playsInline className="w-full rounded-xl bg-black" />}
                    </div>
                  </div>
                  <div className="mt-3 flex items-end gap-2">
                    <label className="flex-1 text-sm font-semibold">
                      Anotar a carga de hoje (kg)
                      <input
                        inputMode="decimal"
                        value={carga[i.id] ?? ''}
                        onChange={(e) => setCarga({ ...carga, [i.id]: e.target.value })}
                        className="mt-1 min-h-11 w-full rounded-xl border border-grafite-300 px-3 text-sm"
                      />
                    </label>
                    <Botao onClick={() => void anotar(i)}>Salvar</Botao>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
