import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, QrCode, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAluno } from '../../contexts/Aluno';
import { mensagemErro } from '../../lib/util';
import { QrCode as QrDesenho } from '../../components/QrCode';
import { Aviso, Botao, Cartao } from '../../components/ui';

interface Resultado {
  liberado: boolean;
  motivo: string;
  mensagem: string;
  vale_ate: string | null;
}

function segundosAte(iso: string) {
  return Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 1000));
}

function prazo(segundos: number) {
  if (segundos >= 90) return `${Math.round(segundos / 60)} minutos`;
  return `${segundos}s`;
}

export function MeuCheckin() {
  const { atual } = useAluno();
  const [r, setR] = useState<Resultado | null>(null);
  const [qr, setQr] = useState<{ codigo: string; vale_ate: string } | null>(null);
  const [resta, setResta] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const pedirQr = useCallback(async () => {
    if (!atual) return;
    const { data, error } = await supabase.rpc('meu_qr', { p_academia: atual.academia_id });
    if (error) return setErro(mensagemErro(error));
    const linha = (data as { codigo: string; vale_ate: string }[])?.[0];
    if (linha) setQr(linha);
  }, [atual]);

  useEffect(() => {
    void pedirQr();
  }, [pedirQr]);

  useEffect(() => {
    if (!r?.vale_ate) return;
    setResta(segundosAte(r.vale_ate));
    const t = setInterval(() => setResta(segundosAte(r.vale_ate as string)), 1000);
    return () => clearInterval(t);
  }, [r]);

  async function entrar() {
    if (!atual) return;
    setErro('');
    setOcupado(true);
    const { data, error } = await supabase.rpc('meu_checkin', { p_academia: atual.academia_id });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setR((data as Resultado[])?.[0] ?? null);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Entrar na academia</h1>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Cartao>
        <p className="mb-3 text-sm text-grafite-600">
          Aperte aqui ao chegar na catraca. Se estiver tudo em dia, ela libera a sua passagem.
        </p>
        <Botao carregando={ocupado} onClick={() => void entrar()}>
          Estou na catraca — liberar
        </Botao>

        {r && (
          <div className="mt-4">
            {r.liberado ? (
              <div className="rounded-2xl bg-brand-soft p-4 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-brand-dark" aria-hidden="true" />
                <p className="mt-2 text-lg font-bold">Pode passar</p>
                <p className="text-sm text-grafite-600">
                  {resta > 0 ? `A catraca libera nos próximos ${prazo(resta)}.` : 'Se não girou, aperte de novo.'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-grafite-100 p-4 text-center">
                <XCircle className="mx-auto h-10 w-10 text-grafite-700" aria-hidden="true" />
                <p className="mt-2 font-bold">Não deu para liberar</p>
                <p className="text-sm text-grafite-700">{r.mensagem}</p>
              </div>
            )}
          </div>
        )}
      </Cartao>

      <Cartao titulo="Seu QR Code">
        <p className="mb-3 text-sm text-grafite-600">
          Se a catraca tiver leitor, mostre este código. Ele também serve na recepção.
        </p>
        {qr ? (
          <div className="flex flex-col items-center gap-2">
            <QrDesenho valor={qr.codigo} tamanho={200} />
            <Botao variante="fantasma" onClick={() => void pedirQr()}>
              <QrCode className="h-4 w-4" aria-hidden="true" /> Atualizar o código
            </Botao>
          </div>
        ) : (
          <p className="text-sm text-grafite-600">Carregando…</p>
        )}
      </Cartao>
    </div>
  );
}
