import { CheckCircle2 } from 'lucide-react';
import { Logo } from '../components/Logo';

/** Página para onde o Mercado Pago devolve o aluno depois de pagar. */
export function PagamentoConcluido() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-grafite-100 px-4 text-center">
      <Logo />
      <div className="max-w-md rounded-2xl border border-grafite-200 bg-white p-8">
        <CheckCircle2 className="mx-auto h-12 w-12 text-green-700" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-extrabold">Pagamento enviado</h1>
        <p className="mt-2 text-sm text-grafite-600">
          Assim que o Mercado Pago confirmar, a academia recebe o aviso automaticamente. Você pode fechar esta página.
        </p>
      </div>
    </div>
  );
}
