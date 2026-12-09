import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  avisoDeTeste,
  avisosDisponiveis,
  desligarAvisos,
  esteAparelhoRecebe,
  ligarAvisos,
  situacaoDosAvisos,
} from '../lib/avisos';
import { Aviso, Botao, Cartao } from './ui';

interface Preferencias {
  aula_chegando: boolean;
  vaga_liberada: boolean;
  aula_cancelada: boolean;
  cobranca: boolean;
  mural: boolean;
  treino_novo: boolean;
  desafio: boolean;
  equipe: boolean;
}

const OPCOES: { chave: keyof Preferencias; rotulo: string; so?: 'aluno' | 'equipe' }[] = [
  { chave: 'aula_chegando', rotulo: 'Minha aula começa em uma hora', so: 'aluno' },
  { chave: 'vaga_liberada', rotulo: 'Abriu vaga na aula que eu esperava', so: 'aluno' },
  { chave: 'aula_cancelada', rotulo: 'Uma aula minha foi cancelada', so: 'aluno' },
  { chave: 'cobranca', rotulo: 'Pagamento vencendo ou em aberto', so: 'aluno' },
  { chave: 'treino_novo', rotulo: 'Treino novo montado para mim', so: 'aluno' },
  { chave: 'mural', rotulo: 'Recado novo no mural' },
  { chave: 'desafio', rotulo: 'Novidades dos desafios', so: 'aluno' },
  { chave: 'equipe', rotulo: 'Avisos da equipe', so: 'equipe' },
];

/** Liga e desliga os avisos no celular, e escolhe o que chega. */
export function Avisos({ academiaId, perfil = 'aluno' }: { academiaId?: string; perfil?: 'aluno' | 'equipe' }) {
  const [ligado, setLigado] = useState(false);
  const [situacao, setSituacao] = useState(situacaoDosAvisos());
  const [prefs, setPrefs] = useState<Preferencias | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [recado, setRecado] = useState('');

  const carregar = useCallback(async () => {
    setLigado(await esteAparelhoRecebe());
    setSituacao(situacaoDosAvisos());
    const { data } = await supabase.from('preferencias_aviso').select('*').maybeSingle();
    setPrefs((data as Preferencias) ?? null);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function ligar() {
    setErro('');
    setRecado('');
    setOcupado(true);
    const r = await ligarAvisos(academiaId);
    setOcupado(false);
    if (!r.ok) return setErro(r.erro ?? 'Não deu para ligar os avisos.');
    setRecado('Pronto. Este celular vai receber os avisos.');
    void carregar();
  }

  async function desligar() {
    setOcupado(true);
    await desligarAvisos();
    setOcupado(false);
    setRecado('Este celular não recebe mais avisos.');
    void carregar();
  }

  async function testar() {
    setErro('');
    setRecado('');
    setOcupado(true);
    const r = await avisoDeTeste();
    setOcupado(false);
    if (!r.ok) return setErro(r.erro ?? 'Não deu para mandar o teste.');
    setRecado('Mandei um aviso de teste. Ele chega em alguns segundos.');
  }

  async function mudar(chave: keyof Preferencias, valor: boolean) {
    setPrefs((p) => (p ? { ...p, [chave]: valor } : p));
    await supabase.rpc('salvar_preferencias_aviso', { p_prefs: { [chave]: valor } });
  }

  if (!avisosDisponiveis()) {
    return (
      <Cartao titulo="Avisos no celular">
        <p className="text-sm text-grafite-600">
          Este navegador não aceita avisos. No iPhone, instale o Gymbra na tela de início primeiro — depois a
          opção aparece aqui.
        </p>
      </Cartao>
    );
  }

  return (
    <Cartao
      titulo={
        <span className="flex items-center gap-2">
          {ligado ? <BellRing className="h-4 w-4" aria-hidden="true" /> : <Bell className="h-4 w-4" aria-hidden="true" />}
          Avisos no celular
        </span>
      }
    >
      {!ligado ? (
        <>
          <p className="mb-3 text-sm text-grafite-600">
            Receba no celular quando a sua aula estiver chegando, quando abrir vaga na fila e quando o pagamento
            estiver perto de vencer — mesmo com o aplicativo fechado.
          </p>
          <Botao carregando={ocupado} onClick={() => void ligar()}>
            <Bell className="h-4 w-4" aria-hidden="true" /> Ligar os avisos
          </Botao>
          {situacao === 'denied' && (
            <div className="mt-2">
              <Aviso>
                Os avisos estão bloqueados para este site no seu navegador. Libere nas configurações do site e
                volte aqui.
              </Aviso>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mb-3 text-sm text-grafite-600">Este celular está recebendo os avisos.</p>
          <div className="mb-4 flex flex-wrap gap-2">
            <Botao variante="secundario" carregando={ocupado} onClick={() => void testar()}>
              Mandar um teste
            </Botao>
            <Botao variante="fantasma" carregando={ocupado} onClick={() => void desligar()}>
              <BellOff className="h-4 w-4" aria-hidden="true" /> Desligar neste celular
            </Botao>
          </div>

          {prefs && (
            <ul className="flex flex-col gap-1 border-t border-grafite-200 pt-3">
              {OPCOES.filter((o) => !o.so || o.so === perfil).map((o) => (
                <li key={o.chave}>
                  <label className="flex items-center gap-3 rounded-xl p-2 text-sm hover:bg-grafite-50">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={prefs[o.chave]}
                      onChange={(e) => void mudar(o.chave, e.target.checked)}
                    />
                    {o.rotulo}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {recado && !erro && <Aviso tipo="sucesso">{recado}</Aviso>}
    </Cartao>
  );
}
