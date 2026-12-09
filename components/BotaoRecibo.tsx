import { useState } from 'react';
import { Receipt } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { gerarPdf, type Timbre } from '../lib/pdf';
import { NOMES_FORMA, type FormaPagamento } from '../lib/tipos';
import { dataCurta, mensagemErro, reais } from '../lib/util';
import { Botao } from './ui';

interface Recibo {
  numero: string;
  aluno: string;
  aluno_cpf: string | null;
  descricao: string;
  valor: number;
  pago_em: string;
  forma: FormaPagamento | null;
  vencimento: string;
  academia: Timbre;
}

/** Recibo de pagamento em PDF, no papel timbrado da academia. */
export function BotaoRecibo({ cobrancaId, rotulo = 'Recibo' }: { cobrancaId: string; rotulo?: string }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function baixar() {
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('recibo', { p_cobranca: cobrancaId });
    if (error) {
      setOcupado(false);
      return setErro(mensagemErro(error));
    }
    const r = data as Recibo;
    const valorTexto = reais(r.valor);
    await gerarPdf({
      timbre: r.academia,
      titulo: `Recibo nº ${r.numero}`,
      subtitulo: `Emitido em ${dataCurta(new Date().toISOString().slice(0, 10))}`,
      arquivo: `recibo-${r.numero}`,
      paragrafos: [
        `Recebemos de ${r.aluno}${r.aluno_cpf ? `, CPF ${r.aluno_cpf}` : ''} a quantia de ${valorTexto}, referente a ${r.descricao}.`,
        `Pagamento feito em ${dataCurta(r.pago_em)}${r.forma ? `, por ${NOMES_FORMA[r.forma]}` : ''}. Vencimento original em ${dataCurta(r.vencimento)}.`,
        'Para clareza e firmeza, firmamos o presente recibo.',
      ],
      secoes: [
        {
          colunas: ['Descrição', 'Vencimento', 'Pagamento', 'Forma', 'Valor'],
          alinharDireita: [4],
          linhas: [
            [
              r.descricao,
              dataCurta(r.vencimento),
              dataCurta(r.pago_em),
              r.forma ? NOMES_FORMA[r.forma] : '—',
              valorTexto,
            ],
          ],
        },
      ],
      assinaturas: [`${r.academia.nome}`, r.aluno],
    });
    setOcupado(false);
  }

  return (
    <>
      <Botao variante="fantasma" carregando={ocupado} onClick={() => void baixar()}>
        <Receipt className="h-4 w-4" aria-hidden="true" /> {rotulo}
      </Botao>
      {erro && <span className="text-sm text-red-700">{erro}</span>}
    </>
  );
}
