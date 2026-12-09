import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { RelatorioLoja as Relatorio } from '../../lib/tipos';
import { hojeISO, nomeDoMes, primeiroDiaDoMes, quantidade as qtdTexto, reais, somarMesesISO, ultimoDiaDoMes } from '../../lib/util';
import { BotaoPdf } from '../../components/BotaoPdf';
import { Aviso, Botao, Cartao } from '../../components/ui';

export function RelatorioLoja() {
  const { atual } = useSessao();
  const academiaId = atual!.academia.id;
  const [mes, setMes] = useState(primeiroDiaDoMes());
  const [r, setR] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    setR(null);
    supabase.rpc('relatorio_loja', { p_academia: academiaId, p_inicio: mes, p_fim: ultimoDiaDoMes(mes) }).then(({ data, error }) => {
      if (error) setErro(error.message);
      else setR(data as Relatorio);
    });
  }, [academiaId, mes]);

  if (!['dono', 'coordenador'].includes(atual!.papel)) return <Aviso>O relatório da loja é do dono e do coordenador.</Aviso>;

  const margem = r && Number(r.faturamento) > 0 ? `${((Number(r.lucro) / Number(r.faturamento)) * 100).toFixed(1).replace('.', ',')}%` : '—';
  const maior = r ? Math.max(1, ...r.itens.map((i) => Number(i.valor))) : 1;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Botao variante="secundario" aria-label="Mês anterior" onClick={() => setMes(somarMesesISO(mes, -1))}>
          ‹
        </Botao>
        <h2 className="min-w-44 text-center text-lg font-semibold">{nomeDoMes(mes)}</h2>
        <Botao variante="secundario" aria-label="Mês seguinte" disabled={mes >= primeiroDiaDoMes(hojeISO())} onClick={() => setMes(somarMesesISO(mes, 1))}>
          ›
        </Botao>
        <BotaoPdf
          montar={() =>
            r && {
              titulo: 'Relatório da loja',
              subtitulo: nomeDoMes(mes),
              arquivo: `loja-${mes.slice(0, 7)}`,
              resumo: [
                { rotulo: 'Faturamento', valor: reais(r.faturamento) },
                { rotulo: 'Custo', valor: reais(r.custo) },
                { rotulo: 'Lucro', valor: reais(r.lucro) },
                { rotulo: 'Vendas', valor: String(r.vendas) },
                { rotulo: 'Ticket médio', valor: reais(r.ticket_medio) },
                { rotulo: 'Margem', valor: margem },
              ],
              secoes: [
                {
                  titulo: 'Produtos vendidos',
                  colunas: ['Produto', 'Quantidade', 'Faturamento', 'Lucro'],
                  alinharDireita: [1, 2, 3],
                  linhas: r.itens.map((i) => [i.nome, qtdTexto(i.quantidade), reais(i.valor), reais(i.lucro)]),
                },
                {
                  titulo: 'Por categoria',
                  colunas: ['Categoria', 'Faturamento'],
                  alinharDireita: [1],
                  linhas: r.categorias.map((c) => [c.categoria, reais(c.valor)]),
                },
              ],
            }
          }
        />
      </div>
      {erro && <p className="text-sm text-red-700">{erro}</p>}
      {!r ? (
        <p className="text-sm text-grafite-600">Carregando…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Faturamento', reais(r.faturamento), 'text-green-800', `${r.vendas} ${r.vendas === 1 ? 'venda' : 'vendas'}`],
              ['Custo das mercadorias', reais(r.custo), 'text-red-700', ''],
              ['Lucro da loja', reais(r.lucro), 'text-grafite', `Margem ${margem}`],
              ['Ticket médio', reais(r.ticket_medio), 'text-grafite', ''],
              ['Estoque parado', reais(r.estoque_valor), 'text-grafite', 'Dinheiro na prateleira'],
              ['Estoque baixo', String(r.estoque_baixo), r.estoque_baixo > 0 ? 'text-amber-800' : 'text-green-800', 'Produtos para repor'],
              ['A receber', reais(r.a_receber), r.a_receber > 0 ? 'text-amber-800' : 'text-grafite', 'Vendas na conta do aluno'],
            ].map(([t, v, cor, d]) => (
              <div key={t} className="rounded-2xl border border-grafite-200 bg-white p-4">
                <p className={`text-xl font-extrabold sm:text-2xl ${cor}`}>{v}</p>
                <p className="text-sm font-semibold">{t}</p>
                {d && <p className="mt-1 text-xs text-grafite-600">{d}</p>}
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Cartao titulo="Mais vendidos">
              {r.itens.length === 0 ? (
                <p className="text-sm text-grafite-600">Nenhuma venda neste mês.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {r.itens.slice(0, 10).map((i) => (
                    <li key={i.nome}>
                      <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <span className="font-semibold">{i.nome}</span>
                        <span>
                          {reais(i.valor)} <span className="text-grafite-600">· lucro {reais(i.lucro)}</span>
                        </span>
                      </div>
                      <div className="mt-1 h-2.5 rounded-full bg-brand" style={{ width: `${(Number(i.valor) / maior) * 100}%` }} aria-hidden="true" />
                      <p className="mt-1 text-xs text-grafite-600">{qtdTexto(i.quantidade)} vendidos</p>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
            <Cartao titulo="Por categoria">
              {r.categorias.length === 0 ? (
                <p className="text-sm text-grafite-600">Sem vendas.</p>
              ) : (
                <ul className="divide-y divide-grafite-200 text-sm">
                  {r.categorias.map((c) => (
                    <li key={c.categoria} className="flex justify-between gap-2 py-2">
                      <span>{c.categoria}</span>
                      <span className="font-semibold">{reais(c.valor)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>
        </>
      )}
    </div>
  );
}
