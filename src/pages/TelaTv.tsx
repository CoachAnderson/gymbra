import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';

interface AulaTv {
  nome: string;
  hora: string;
  sala: string | null;
  professor: string | null;
  vagas: number;
  status: string;
}

interface DadosTv {
  academia: string;
  tela: string;
  agora: string;
  grade: AulaTv[];
  aniversarios: string[];
  mural: { titulo: string; texto: string }[];
  ranking: { desafio: string; lideres: { nome: string; feito: number }[] | null }[];
  anuncios: { titulo: string; texto: string | null; imagem: string | null; segundos: number }[];
}

/** A tela que fica na parede da academia. Não pede login: abre pelo endereço. */
export function TelaTv() {
  const { token } = useParams();
  const [d, setD] = useState<DadosTv | null>(null);
  const [erro, setErro] = useState('');
  const [anuncio, setAnuncio] = useState(0);
  const [relogio, setRelogio] = useState(new Date());

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('tv', { p_token: token });
    if (error) return setErro('Tela não encontrada. Confira o endereço no painel da academia.');
    setD(data as DadosTv);
  }, [token]);

  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 120000);
    return () => clearInterval(t);
  }, [carregar]);

  useEffect(() => {
    const t = setInterval(() => setRelogio(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const atual = d?.anuncios?.[anuncio % Math.max(d.anuncios.length, 1)];

  useEffect(() => {
    if (!d?.anuncios?.length) return;
    const segundos = atual?.segundos ?? 10;
    const t = setTimeout(() => setAnuncio((n) => n + 1), segundos * 1000);
    return () => clearTimeout(t);
  }, [d, anuncio, atual]);

  if (erro) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-grafite p-10 text-center text-2xl text-white">
        {erro}
      </div>
    );
  }
  if (!d) return <div className="min-h-screen bg-grafite" />;

  const agora = relogio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = relogio.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });

  return (
    <div className="flex min-h-screen flex-col bg-grafite text-white">
      <header className="flex items-baseline justify-between px-10 pt-8">
        <div>
          <h1 className="text-4xl font-bold">{d.academia}</h1>
          <p className="text-xl text-grafite-400 first-letter:uppercase">{dia}</p>
        </div>
        <p className="text-6xl font-bold tabular-nums">{agora}</p>
      </header>

      <main className="grid flex-1 grid-cols-3 gap-8 p-10">
        <section className="col-span-2">
          <h2 className="mb-4 text-2xl font-bold text-brand">Aulas de hoje</h2>
          {d.grade.length === 0 ? (
            <p className="text-2xl text-grafite-400">Sem aulas marcadas hoje.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {d.grade.map((a, i) => (
                <li
                  key={`${a.nome}-${i}`}
                  className={`flex items-baseline justify-between rounded-2xl px-6 py-4 ${
                    a.status === 'cancelada' ? 'bg-grafite-800 line-through opacity-60' : 'bg-grafite-800'
                  }`}
                >
                  <span className="text-3xl font-bold tabular-nums">{a.hora.slice(0, 5)}</span>
                  <span className="flex-1 px-6 text-3xl">{a.nome}</span>
                  <span className="text-xl text-grafite-400">
                    {a.sala}
                    {a.professor && ` · ${a.professor}`}
                    {a.status !== 'cancelada' && a.vagas === 0 && ' · lotada'}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {d.ranking.length > 0 && d.ranking.some((r) => r.lideres?.length) && (
            <div className="mt-8">
              <h2 className="mb-3 text-2xl font-bold text-brand">Quem está na frente</h2>
              {d.ranking.map((r) => (
                <div key={r.desafio} className="mb-3">
                  <p className="text-xl text-grafite-400">{r.desafio}</p>
                  <ol className="flex flex-wrap gap-4 text-2xl">
                    {(r.lideres ?? []).map((l, i) => (
                      <li key={l.nome + i} className="rounded-xl bg-grafite-800 px-4 py-2">
                        {i + 1}º {l.nome} · {l.feito}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-6">
          {d.aniversarios.length > 0 && (
            <div className="rounded-3xl bg-brand p-6">
              <h2 className="text-2xl font-bold">Aniversariantes de hoje</h2>
              <p className="mt-2 text-3xl font-bold">{d.aniversarios.join(', ')}</p>
            </div>
          )}

          {d.mural.map((m) => (
            <div key={m.titulo} className="rounded-3xl bg-grafite-800 p-6">
              <h2 className="text-2xl font-bold text-brand">{m.titulo}</h2>
              <p className="mt-1 whitespace-pre-line text-xl text-grafite-200">{m.texto}</p>
            </div>
          ))}
        </aside>
      </main>

      {atual && (
        <footer className="flex items-center gap-6 bg-white px-10 py-6 text-grafite">
          <span className="rounded-full bg-brand px-4 py-1 text-sm font-bold uppercase text-white">Anúncio</span>
          <div>
            <p className="text-3xl font-bold">{atual.titulo}</p>
            {atual.texto && <p className="text-xl text-grafite-700">{atual.texto}</p>}
          </div>
        </footer>
      )}
    </div>
  );
}
