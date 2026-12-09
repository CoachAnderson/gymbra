import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Chama uma função do servidor (Supabase Edge Functions) e devolve a mensagem de erro em português. */
export async function chamarFuncao<T>(nome: string, corpo: Record<string, unknown>): Promise<{ dados?: T; erro?: string }> {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo });
  if (!error) return { dados: data as T };
  if (error instanceof FunctionsHttpError) {
    try {
      const j = await error.context.json();
      if (j?.erro) return { erro: j.erro as string };
    } catch {
      // resposta sem JSON
    }
  }
  return { erro: 'Não foi possível falar com o servidor de pagamentos. Confira a internet e tente de novo.' };
}
