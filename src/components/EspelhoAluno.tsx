import { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { dataCurta, mensagemErro, reais } from '../lib/util';
import { Aviso, Botao } from './ui';

interface Espelho {
  aluno_id: string;
  nome: string;
  tem_conta: boolean;
  matricula: { plano: string; ate: string; status: string } | null;
  ficha: { nome: string; ate: string | null } | null;
  cobrancas_abertas: number;
  proximas_aulas: { data: string; nome: string; hora: string }[];
  saldo_credito: number;
}

/**
 * Mostra o que o aluno vê no aplicativo dele, sem precisar entrar na conta
 * dele. Serve para treinar a equipe e conferir o que foi montado. É só
 * leitura: nada muda por aqui.
 */
export function EspelhoAluno({ alunoId }: { alunoId: string }) {
  const [e, setE] = useState<Espelho | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function abrir() {
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('espelho_do_aluno', { p_aluno: alunoId });
    setOcupado(false);
    if (error) {
      setErro(mensagemErro(error));
      return;
    }
    setE(data as Espelho);
  }

  if (!e) {
    return (
      <div className="flex flex-col gap-2">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao variante="fantasma" onClick={() => void abrir()} carregando={ocupado}>
          <Smartphone className="h-4 w-4" aria-hidden="true" /> Ver o app deste aluno
        </Botao>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-grafite-200 bg-grafite-50 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold">
          <Smartphone className="h-4 w-4 text-brand" aria-hidden="true" /> O que {e.nome.split(' ')[0]} vê no
          aplicativo
        </p>
        <button
          type="button"
          onClick={() => setE(null)}
          aria-label="Fechar"
          className="rounded-lg p-1 text-grafite-600 hover:bg-grafite-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {!e.tem_conta && (
        <Aviso tipo="alerta">
          Este aluno ainda não criou a conta no aplicativo. Mande o convite pela ficha dele; até lá, ele não
          vê nada disso no celular.
        </Aviso>
      )}

      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-grafite-600">Plano</dt>
          <dd className="font-semibold">
            {e.matricula ? `${e.matricula.plano} · até ${dataCurta(e.matricula.ate)}` : 'Sem matrícula ativa'}
          </dd>
        </div>
        <div>
          <dt className="text-grafite-600">Treino</dt>
          <dd className="font-semibold">
            {e.ficha
              ? `${e.ficha.nome}${e.ficha.ate ? ` · vale até ${dataCurta(e.ficha.ate)}` : ''}`
              : 'Nenhuma ficha montada'}
          </dd>
        </div>
        <div>
          <dt className="text-grafite-600">A pagar</dt>
          <dd className="font-semibold">
            {e.cobrancas_abertas === 0
              ? 'Nada em aberto'
              : `${e.cobrancas_abertas} cobrança${e.cobrancas_abertas === 1 ? '' : 's'} em aberto`}
          </dd>
        </div>
        <div>
          <dt className="text-grafite-600">Crédito</dt>
          <dd className="font-semibold">{reais(e.saldo_credito)}</dd>
        </div>
      </dl>

      <div className="mt-3">
        <p className="text-sm text-grafite-600">Próximas aulas reservadas</p>
        {e.proximas_aulas.length === 0 ? (
          <p className="text-sm">Nenhuma aula reservada.</p>
        ) : (
          <ul className="text-sm">
            {e.proximas_aulas.map((a, i) => (
              <li key={i}>
                {dataCurta(a.data)} · {a.hora?.slice(0, 5)} · {a.nome}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
