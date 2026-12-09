import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';

export function Botao({
  variante = 'primario',
  carregando,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: 'primario' | 'secundario' | 'perigo' | 'fantasma'; carregando?: boolean }) {
  const estilos = {
    primario: 'bg-brand text-white hover:bg-brand-dark',
    secundario: 'bg-white text-grafite border border-grafite-200 hover:bg-grafite-100',
    perigo: 'bg-white text-red-700 border border-red-200 hover:bg-red-50',
    fantasma: 'text-grafite-600 hover:bg-grafite-100',
  }[variante];
  return (
    <button
      {...props}
      disabled={props.disabled || carregando}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${estilos} ${className}`}
    >
      {carregando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Campo({
  rotulo,
  dica,
  erro,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { rotulo: string; dica?: string; erro?: string; id: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-grafite">
        {rotulo}
      </label>
      <input
        id={id}
        {...props}
        aria-invalid={Boolean(erro)}
        className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 text-[15px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:bg-grafite-100"
      />
      {dica && !erro && <p className="text-xs text-grafite-600">{dica}</p>}
      {erro && <p className="text-xs text-red-700">{erro}</p>}
    </div>
  );
}

export function Selecao({
  rotulo,
  id,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { rotulo: string; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-grafite">
        {rotulo}
      </label>
      <select
        id={id}
        {...props}
        className="min-h-11 rounded-xl border border-grafite-200 bg-white px-3 text-[15px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      >
        {children}
      </select>
    </div>
  );
}

export function Cartao({ titulo, acao, children }: { titulo?: ReactNode; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-grafite-200 bg-white p-5 sm:p-6">
      {(titulo || acao) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {titulo && <h2 className="text-lg font-semibold">{titulo}</h2>}
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'sucesso' | 'alerta'; children: ReactNode }) {
  const estilos = {
    info: 'bg-grafite-100 text-grafite',
    erro: 'bg-red-50 text-red-800',
    sucesso: 'bg-green-50 text-green-800',
    alerta: 'bg-brand-soft text-grafite',
  }[tipo];
  return (
    <div role={tipo === 'erro' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm ${estilos}`}>
      {children}
    </div>
  );
}

export function TelaCarregando() {
  return (
    <div className="flex min-h-screen items-center justify-center" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-brand" aria-hidden="true" />
      <span className="sr-only">Carregando</span>
    </div>
  );
}
