import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Logo } from '../components/Logo';
import { QrCode } from '../components/QrCode';
import { Aviso } from '../components/ui';
import { dataCurta } from '../lib/util';

interface Dados {
  aluno_nome: string;
  academia_nome: string;
  codigo: string;
  situacao: string;
  vence_em: string | null;
  liberado: boolean;
  mensagem: string;
}

/** Página que o aluno abre no celular para entrar na academia. */
export function Carteirinha() {
  const { token = '' } = useParams();
  const [d, setD] = useState<Dados | null | undefined>(undefined);

  useEffect(() => {
    supabase.rpc('ver_carteirinha', { p_token: token }).then(({ data }) => setD(((data as Dados[]) ?? [])[0] ?? null));
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-grafite p-4">
      <Logo claro />
      {d === undefined ? (
        <p className="text-sm text-white/70">Carregando…</p>
      ) : d === null ? (
        <div className="w-full max-w-sm">
          <Aviso tipo="erro">Carteirinha não encontrada. Peça uma nova na recepção.</Aviso>
        </div>
      ) : (
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-brand-dark">{d.academia_nome}</p>
          <h1 className="mt-1 text-xl font-extrabold">{d.aluno_nome}</h1>
          <div className="my-5 flex justify-center">
            <QrCode valor={d.codigo} tamanho={240} rotulo={`QR Code de acesso de ${d.aluno_nome}`} />
          </div>
          <p className="text-sm text-grafite-600">
            {d.situacao}
            {d.vence_em && ` · até ${dataCurta(d.vence_em)}`}
          </p>
          <p className={`mt-3 rounded-xl p-3 text-sm font-semibold ${d.liberado ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
            {d.liberado ? 'Acesso liberado' : d.mensagem}
          </p>
          <p className="mt-4 text-xs text-grafite-600">
            Mostre este código na catraca ou na recepção. Guarde esta página nos favoritos do celular.
          </p>
        </div>
      )}
    </div>
  );
}
