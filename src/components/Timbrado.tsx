import { useEffect, useState } from 'react';
import { buscarTimbre, urlDaLogo, type Timbre } from '../lib/pdf';

/**
 * O cabeçalho da academia no alto das páginas que a pessoa imprime
 * (contrato, ficha de treino, avaliação). Na tela fica discreto; no papel,
 * vira o timbre.
 */
export function Timbrado({ academiaId, titulo }: { academiaId: string; titulo?: string }) {
  const [t, setT] = useState<Timbre | null>(null);

  useEffect(() => {
    let vivo = true;
    void buscarTimbre(academiaId).then((x) => {
      if (vivo) setT(x);
    });
    return () => {
      vivo = false;
    };
  }, [academiaId]);

  if (!t) return null;
  const logo = urlDaLogo(t.logo_path);
  const endereco = [
    [t.endereco, t.bairro].filter(Boolean).join(', '),
    [t.cidade, t.uf].filter(Boolean).join('/'),
    t.cep,
  ]
    .filter(Boolean)
    .join(' · ');
  const contato = [t.telefone, t.email, t.site].filter(Boolean).join(' · ');

  return (
    <header className="mb-5 border-b-2 border-brand pb-3">
      <div className="flex flex-wrap items-center gap-4">
        {logo && <img src={logo} alt={`Logo de ${t.nome}`} className="h-14 w-auto max-w-48 object-contain" />}
        <div className="min-w-0">
          <p className="text-lg font-bold">{t.nome}</p>
          {(t.cnpj || endereco) && (
            <p className="text-xs text-grafite-600">
              {[t.cnpj ? `CNPJ ${t.cnpj}` : null, endereco].filter(Boolean).join(' · ')}
            </p>
          )}
          {contato && <p className="text-xs text-grafite-600">{contato}</p>}
        </div>
      </div>
      {titulo && <p className="mt-3 text-base font-bold">{titulo}</p>}
    </header>
  );
}

/** O rodapé que acompanha o timbre nas páginas impressas. */
export function RodapeTimbrado({ academiaId }: { academiaId: string }) {
  const [t, setT] = useState<Timbre | null>(null);
  useEffect(() => {
    let vivo = true;
    void buscarTimbre(academiaId).then((x) => {
      if (vivo) setT(x);
    });
    return () => {
      vivo = false;
    };
  }, [academiaId]);
  if (!t) return null;
  return (
    <footer className="mt-8 hidden border-t border-grafite-200 pt-2 text-xs text-grafite-600 print:block">
      {t.rodape || `${t.nome} · documento gerado pelo Gymbra`} ·{' '}
      {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
    </footer>
  );
}
