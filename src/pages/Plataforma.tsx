import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Link } from 'react-router-dom';
import { mensagemErro, reais } from '../lib/util';
import { Aviso, Cartao } from '../components/ui';

interface Painel {
  academias: number;
  em_teste: number;
  teste_vencido: number;
  pagantes: number;
  canceladas: number;
  vieram_do_livro: number;
  mrr: number;
  preco: number;
  alunos_no_total: number;
  novas_no_mes: number;
}

/** Painel da Medeiros Labs: como vai a venda do Gymbra. */
export function Plataforma() {
  const [p, setP] = useState<Painel | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('painel_plataforma');
    if (error) return setErro(mensagemErro(error));
    setP(data as Painel);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!p) return <p className="text-sm text-grafite-600">Carregando…</p>;

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cartao>
          <p className="text-sm text-grafite-600">Academias</p>
          <p className="text-3xl font-bold">{p.academias}</p>
          <p className="text-xs text-grafite-600">{p.novas_no_mes} nova(s) neste mês</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Pagantes</p>
          <p className="text-3xl font-bold">{p.pagantes}</p>
          <p className="text-xs text-grafite-600">{p.canceladas} cancelada(s)</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Em teste</p>
          <p className="text-3xl font-bold">{p.em_teste}</p>
          <p className="text-xs text-grafite-600">{p.teste_vencido} com teste vencido</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Receita por mês</p>
          <p className="text-3xl font-bold">{reais(p.mrr)}</p>
          <p className="text-xs text-grafite-600">{reais(p.preco)} por academia</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Vieram pelo livro</p>
          <p className="text-3xl font-bold">{p.vieram_do_livro}</p>
        </Cartao>
        <Cartao>
          <p className="text-sm text-grafite-600">Alunos no sistema</p>
          <p className="text-3xl font-bold">{p.alunos_no_total}</p>
        </Cartao>
      </div>

      <div className="mt-4">
        <Cartao titulo="Para onde ir">
          <ul className="flex flex-wrap gap-2">
            <li>
              <Link to="/plataforma/academias" className="inline-flex min-h-11 items-center rounded-xl bg-grafite-100 px-4 text-sm font-semibold hover:bg-brand-soft">
                Ver as academias
              </Link>
            </li>
            <li>
              <Link to="/plataforma/codigos" className="inline-flex min-h-11 items-center rounded-xl bg-grafite-100 px-4 text-sm font-semibold hover:bg-brand-soft">
                Códigos do livro
              </Link>
            </li>
            <li>
              <Link to="/plataforma/ajustes" className="inline-flex min-h-11 items-center rounded-xl bg-grafite-100 px-4 text-sm font-semibold hover:bg-brand-soft">
                Preço e dias de teste
              </Link>
            </li>
          </ul>
        </Cartao>
      </div>
    </div>
  );
}
