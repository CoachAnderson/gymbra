import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { buscarTimbre, gerarPdf, type Documento } from '../lib/pdf';
import { useSessao } from '../contexts/Sessao';
import { Botao } from './ui';

type Conteudo = Omit<Documento, 'timbre'>;

/** Baixa o relatório em PDF, no papel timbrado da academia. */
export function BotaoPdf({ montar, rotulo = 'Baixar PDF' }: { montar: () => Conteudo | null; rotulo?: string }) {
  const { atual } = useSessao();
  const [ocupado, setOcupado] = useState(false);

  async function baixar() {
    const conteudo = montar();
    if (!conteudo) return;
    setOcupado(true);
    try {
      const timbre = await buscarTimbre(atual!.academia.id);
      await gerarPdf({ ...conteudo, timbre });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Botao variante="secundario" carregando={ocupado} onClick={() => void baixar()}>
      <FileDown className="h-4 w-4" aria-hidden="true" /> {rotulo}
    </Botao>
  );
}
