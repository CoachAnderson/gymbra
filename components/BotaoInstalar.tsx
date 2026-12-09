import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { aoMudarInstalacao, instalar, podeInstalar, rodandoInstalado } from '../lib/instalar';
import { Botao, Cartao } from './ui';

/** Convite para instalar o Gymbra na tela de início do celular. */
export function BotaoInstalar() {
  const [pode, setPode] = useState(podeInstalar());
  const [fechado, setFechado] = useState(() => localStorage.getItem('gymbra.instalar.fechado') === '1');

  useEffect(() => aoMudarInstalacao(setPode), []);

  if (!pode || fechado || rodandoInstalado()) return null;

  return (
    <Cartao>
      <p className="font-semibold">Instale o Gymbra no celular</p>
      <p className="text-sm text-grafite-600">
        Fica com ícone na tela de início e abre direto, sem navegador.
      </p>
      <div className="mt-3 flex gap-2">
        <Botao onClick={() => void instalar()}>
          <Download className="h-4 w-4" aria-hidden="true" /> Instalar
        </Botao>
        <Botao
          variante="fantasma"
          onClick={() => {
            localStorage.setItem('gymbra.instalar.fechado', '1');
            setFechado(true);
          }}
        >
          Agora não
        </Botao>
      </div>
    </Cartao>
  );
}
