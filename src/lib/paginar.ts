/**
 * O Supabase devolve no máximo 1000 linhas por consulta: sem paginar, uma lista
 * de 3000 contatos virava campanha de 1000, sem aviso. A consulta precisa de
 * ordem estável (inclua o id no order) para as páginas não se sobreporem.
 */
export async function buscarTodas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const TAMANHO = 1000;
  const todas: T[] = [];
  for (let de = 0; ; de += TAMANHO) {
    const { data, error } = await pagina(de, de + TAMANHO - 1);
    if (error) throw error;
    todas.push(...(data ?? []));
    if (!data || data.length < TAMANHO) return todas;
  }
}
