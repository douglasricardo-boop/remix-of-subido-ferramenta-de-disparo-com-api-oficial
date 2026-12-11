import { supabase } from '@/integrations/supabase/client';

/** Chama uma edge function; em erro, devolve o motivo real (não o "non-2xx" do supabase-js). */
export async function invocar<T = Record<string, unknown>>(nome: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(nome, { body });
  if (error) {
    const corpo = await (error as { context?: Response }).context?.json().catch(() => null);
    throw new Error(corpo?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}
