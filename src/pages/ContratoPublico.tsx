import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Printer } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Logo } from '../components/Logo';
import { urlDaLogo } from '../lib/pdf';
import { Aviso, Botao, Campo } from '../components/ui';
import { cpfValido, mascaraCpf, mensagemErro } from '../lib/util';

interface Contrato {
  academia_nome: string;
  aluno_nome: string;
  texto: string;
  assinado_em: string | null;
  assinatura_nome: string | null;
  exige_cpf_responsavel: boolean;
  academia_cnpj: string | null;
  academia_endereco: string | null;
  academia_bairro: string | null;
  academia_cidade: string | null;
  academia_uf: string | null;
  academia_cep: string | null;
  academia_telefone: string | null;
  academia_email: string | null;
  academia_site: string | null;
  academia_logo: string | null;
  academia_rodape: string | null;
}

function dataHora(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function ContratoPublico() {
  const { token = '' } = useParams();
  const [c, setC] = useState<Contrato | null | undefined>(undefined);
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.rpc('ver_contrato', { p_token: token });
    setC(((data as Contrato[] | null) ?? [])[0] ?? null);
  }, [token]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function assinar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (!cpfValido(cpf)) return setErro('CPF inválido.');
    setEnviando(true);
    const { error } = await supabase.rpc('assinar_contrato', { p_token: token, p_nome: nome, p_cpf: cpf });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    await carregar();
  }

  return (
    <div className="min-h-screen bg-grafite-100 px-4 py-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between print:hidden">
          <Logo />
          {c && (
            <Botao variante="secundario" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
            </Botao>
          )}
        </div>

        {c === undefined ? (
          <p className="text-sm text-grafite-600" role="status">
            Carregando contrato…
          </p>
        ) : c === null ? (
          <Aviso tipo="erro">Contrato não encontrado ou cancelado. Fale com a academia.</Aviso>
        ) : (
          <>
            <article className="rounded-2xl border border-grafite-200 bg-white p-6 sm:p-10 print:border-0 print:p-0">
              <header className="mb-6 border-b-2 border-brand pb-3">
                <div className="flex flex-wrap items-center gap-4">
                  {urlDaLogo(c.academia_logo) && (
                    <img src={urlDaLogo(c.academia_logo) as string} alt={`Logo de ${c.academia_nome}`} className="h-14 w-auto max-w-48 object-contain" />
                  )}
                  <div className="min-w-0">
                    <p className="text-lg font-bold">{c.academia_nome}</p>
                    {(c.academia_cnpj || c.academia_endereco) && (
                      <p className="text-xs text-grafite-600">
                        {[
                          c.academia_cnpj ? `CNPJ ${c.academia_cnpj}` : null,
                          [c.academia_endereco, c.academia_bairro].filter(Boolean).join(', ') || null,
                          [c.academia_cidade, c.academia_uf].filter(Boolean).join('/') || null,
                          c.academia_cep,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    {[c.academia_telefone, c.academia_email, c.academia_site].filter(Boolean).length > 0 && (
                      <p className="text-xs text-grafite-600">
                        {[c.academia_telefone, c.academia_email, c.academia_site].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              </header>
              <div className="whitespace-pre-line text-[15px] leading-relaxed">{c.texto}</div>
              {c.assinado_em && (
                <p className="mt-8 border-t border-grafite-200 pt-4 text-sm">
                  Assinado eletronicamente por <strong>{c.assinatura_nome}</strong> em {dataHora(c.assinado_em)}, com confirmação de CPF.
                </p>
              )}
              <footer className="mt-8 hidden border-t border-grafite-200 pt-2 text-xs text-grafite-600 print:block">
                {c.academia_rodape || c.academia_nome}
              </footer>
            </article>

            {c.assinado_em ? (
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-green-800 print:hidden">
                <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
                <p className="text-sm font-semibold">Contrato assinado. Guarde este link ou imprima uma cópia.</p>
              </div>
            ) : (
              <form onSubmit={assinar} className="mt-4 flex flex-col gap-4 rounded-2xl border border-grafite-200 bg-white p-6 print:hidden">
                <h2 className="text-lg font-semibold">Assinar</h2>
                <p className="text-sm text-grafite-600">
                  {c.exige_cpf_responsavel
                    ? `Como ${c.aluno_nome} é menor de idade, quem assina é o responsável legal cadastrado na academia.`
                    : 'Confirme seu nome completo e CPF. O CPF precisa ser o mesmo do cadastro na academia.'}
                </p>
                <Campo id="ass-nome" rotulo="Nome completo" required minLength={5} autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
                <Campo
                  id="ass-cpf"
                  rotulo={c.exige_cpf_responsavel ? 'CPF do responsável' : 'CPF'}
                  inputMode="numeric"
                  required
                  value={cpf}
                  onChange={(e) => setCpf(mascaraCpf(e.target.value))}
                />
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-5 w-5 accent-brand" />
                  Li e concordo com todas as cláusulas deste contrato.
                </label>
                {erro && <Aviso tipo="erro">{erro}</Aviso>}
                <Botao type="submit" carregando={enviando} className="self-start">
                  Assinar contrato
                </Botao>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
