import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import { NOMES_AREA, type Experimental } from '../../lib/tipos';
import { hojeISO, linkWhatsApp, mensagemErro, somarDiasISO } from '../../lib/util';
import { Aviso, Botao, Cartao } from '../../components/ui';

function quando(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function Experimentais() {
  const { atual, podeGravar } = useSessao();
  const academiaId = atual!.academia.id;
  const [lista, setLista] = useState<Experimental[] | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('experimentais')
      .select('*')
      .eq('academia_id', academiaId)
      .gte('quando', `${somarDiasISO(hojeISO(), -30)}T00:00:00`)
      .order('quando', { ascending: false })
      .limit(200);
    setLista((data as Experimental[]) ?? []);
  }, [academiaId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function marcar(e: Experimental, compareceu: boolean) {
    const { error } = await supabase.from('experimentais').update({ compareceu }).eq('id', e.id);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  const agora = new Date().toISOString();
  const proximas = (lista ?? []).filter((e) => e.quando >= agora).reverse();
  const passadas = (lista ?? []).filter((e) => e.quando < agora);
  const pendentes = passadas.filter((e) => e.compareceu === null);

  function Linha({ e, confirmar }: { e: Experimental; confirmar: boolean }) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {e.oportunidade_id ? (
              <Link to={`/app/vendas/${e.oportunidade_id}`} className="hover:underline">
                {e.nome}
              </Link>
            ) : (
              e.nome
            )}
          </p>
          <p className="text-sm text-grafite-600">
            {quando(e.quando)}
            {e.area && ` · ${NOMES_AREA[e.area]}`}
            {e.observacao && ` · ${e.observacao}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {e.telefone && (
            <a
              href={linkWhatsApp(e.telefone, `Oi, ${e.nome.split(' ')[0]}! Confirmando sua aula experimental na ${atual!.academia.nome}. Até logo!`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-xl border border-grafite-200 px-3 text-sm font-semibold hover:bg-grafite-100"
            >
              Confirmar no WhatsApp
            </a>
          )}
          {e.compareceu === null && confirmar && podeGravar ? (
            <>
              <Botao variante="secundario" onClick={() => void marcar(e, true)}>
                Veio
              </Botao>
              <Botao variante="fantasma" onClick={() => void marcar(e, false)}>
                Faltou
              </Botao>
            </>
          ) : (
            e.compareceu !== null && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${e.compareceu ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
                {e.compareceu ? 'Veio' : 'Faltou'}
              </span>
            )
          )}
        </div>
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {pendentes.length > 0 && (
        <Cartao titulo={`Confirmar presença (${pendentes.length})`}>
          <p className="-mt-2 mb-3 text-sm text-grafite-600">
            Quem veio à experimental e não fechou merece uma ligação no mesmo dia, enquanto a sensação da aula está fresca.
          </p>
          <ul className="divide-y divide-grafite-200">
            {pendentes.map((e) => (
              <Linha key={e.id} e={e} confirmar />
            ))}
          </ul>
        </Cartao>
      )}

      <Cartao titulo={`Próximas aulas (${proximas.length})`}>
        {lista === null ? (
          <p className="text-sm text-grafite-600">Carregando…</p>
        ) : proximas.length === 0 ? (
          <p className="text-sm text-grafite-600">Nenhuma aula experimental marcada. Marque pela ficha da oportunidade, no funil.</p>
        ) : (
          <ul className="divide-y divide-grafite-200">
            {proximas.map((e) => (
              <Linha key={e.id} e={e} confirmar={false} />
            ))}
          </ul>
        )}
      </Cartao>

      {passadas.filter((e) => e.compareceu !== null).length > 0 && (
        <Cartao titulo="Últimos 30 dias">
          <ul className="divide-y divide-grafite-200">
            {passadas
              .filter((e) => e.compareceu !== null)
              .map((e) => (
                <Linha key={e.id} e={e} confirmar={false} />
              ))}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
