import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessao } from '../../contexts/Sessao';
import type { Cobranca } from '../../lib/tipos';
import { dataCurta, hojeISO, linkWhatsApp, reais, somarDiasISO } from '../../lib/util';
import { Aviso, Cartao } from '../../components/ui';
import { mensagemCobranca } from '../../components/AcoesCobranca';

const ETAPAS = [
  { id: 'lembrete', titulo: 'Lembrete: vence em até 3 dias', dica: 'Um aviso gentil evita o atraso.', filtro: (c: Cobranca) => c.situacao === 'a_vencer' },
  { id: 'hoje', titulo: 'Vence hoje', dica: 'Mande o link ou o Pix junto.', filtro: (c: Cobranca) => c.situacao === 'vence_hoje' },
  { id: 'd7', titulo: 'Atraso de 1 a 7 dias', dica: 'Tom leve: muitas vezes é esquecimento.', filtro: (c: Cobranca) => c.situacao === 'atrasada' && c.dias_atraso <= 7 },
  { id: 'd30', titulo: 'Atraso de 8 a 30 dias', dica: 'Ligue ou fale pessoalmente na recepção.', filtro: (c: Cobranca) => c.situacao === 'atrasada' && c.dias_atraso > 7 && c.dias_atraso <= 30 },
  { id: 'd30mais', titulo: 'Mais de 30 dias', dica: 'Conversa do coordenador: proponha um acordo e entenda o motivo.', filtro: (c: Cobranca) => c.situacao === 'atrasada' && c.dias_atraso > 30 },
];

const diaLocal = (iso: string) => new Date(iso).toLocaleDateString('en-CA');

export function Regua() {
  const { atual } = useSessao();
  const academia = atual!.academia;
  const [lista, setLista] = useState<Cobranca[] | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('v_cobrancas')
      .select('*')
      .eq('academia_id', academia.id)
      .eq('status', 'aberta')
      .lte('vencimento', somarDiasISO(hojeISO(), 3))
      .order('vencimento');
    setLista((data as Cobranca[]) ?? []);
  }, [academia.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function registrar(c: Cobranca, canal: 'whatsapp' | 'ligacao' | 'presencial') {
    await supabase.from('contatos_cobranca').insert({ academia_id: c.academia_id, cobranca_id: c.id, canal });
    await carregar();
  }

  const hoje = hojeISO();
  return (
    <div className="flex flex-col gap-4">
      <Aviso>
        Cada dia, a régua mostra quem precisa de contato. O WhatsApp abre com a mensagem pronta; o contato fica registrado para a equipe não
        cobrar duas vezes no mesmo dia.
        {!academia.chave_pix && (
          <>
            {' '}
            Cadastre a chave Pix da academia em <Link to="/app/financeiro/configuracoes" className="font-semibold underline">Configurações</Link> para ela ir nas mensagens.
          </>
        )}
      </Aviso>
      {lista === null && <p className="text-sm text-grafite-600">Carregando…</p>}
      {lista &&
        ETAPAS.map((etapa) => {
          const itens = lista.filter(etapa.filtro);
          if (itens.length === 0) return null;
          return (
            <Cartao key={etapa.id} titulo={`${etapa.titulo} (${itens.length})`}>
              <p className="-mt-2 mb-3 text-sm text-grafite-600">{etapa.dica}</p>
              <ul className="divide-y divide-grafite-200">
                {itens.map((c) => {
                  const tel = c.responsavel_telefone || c.aluno_telefone;
                  const contatadoHoje = c.ultimo_contato && diaLocal(c.ultimo_contato) === hoje;
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <Link to={`/app/alunos/${c.aluno_id}`} className="font-semibold hover:underline">
                          {c.aluno_nome}
                        </Link>
                        <p className="text-sm text-grafite-600">
                          {c.descricao} · {dataCurta(c.vencimento)} · {reais(c.valor_atualizado)}
                        </p>
                        {c.ultimo_contato && (
                          <p className={`text-xs ${contatadoHoje ? 'font-semibold text-green-800' : 'text-grafite-600'}`}>
                            {contatadoHoje ? 'Contato feito hoje' : `Último contato em ${dataCurta(diaLocal(c.ultimo_contato))}`}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {tel ? (
                          <a
                            href={linkWhatsApp(tel, mensagemCobranca(c, academia))}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => void registrar(c, 'whatsapp')}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1f8f4e] px-4 text-sm font-semibold text-white hover:bg-[#187a41]"
                          >
                            <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                          </a>
                        ) : (
                          <span className="self-center text-xs text-grafite-600">Sem telefone</span>
                        )}
                        <button
                          type="button"
                          onClick={() => void registrar(c, 'ligacao')}
                          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-grafite-200 bg-white px-3 text-sm font-semibold hover:bg-grafite-100"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Liguei / falei
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Cartao>
          );
        })}
      {lista && lista.length === 0 && (
        <Cartao>
          <p className="text-sm text-grafite-600">Ninguém para cobrar hoje. Nenhuma cobrança vencida nem vencendo nos próximos 3 dias.</p>
        </Cartao>
      )}
    </div>
  );
}
