// Regras dos cards do fluxo que não dependem do banco: comparar respostas,
// avaliar a Condição e conferir a URL do card "Enviar dados".

/** "Não " e "nao" são a mesma resposta: sem acento, sem caixa, sem espaço nas pontas. */
export function normalizarResposta(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

export type CondicaoConfig = {
  fonte?: string; // resposta | campo | tag
  campo?: string;
  operador?: string; // contem | igual | comeca | preenchido
  valor?: string;
};

/** Sim ou não do card Condição. O valor aceita alternativas separadas por vírgula. */
export function avaliarCondicao(c: CondicaoConfig, contexto: Record<string, unknown>, tags: string[]): boolean {
  const opcoes = String(c.valor ?? "").split(",").map(normalizarResposta).filter(Boolean);
  if (c.fonte === "tag") return tags.some((t) => opcoes.includes(normalizarResposta(t)));

  const bruto = c.fonte === "campo" ? contexto[c.campo ?? ""] : contexto.last_message;
  const texto = normalizarResposta(String(bruto ?? ""));
  switch (c.operador ?? "contem") {
    case "preenchido": return texto !== "";
    case "igual": return opcoes.includes(texto);
    case "comeca": return opcoes.some((o) => texto.startsWith(o));
    default: return opcoes.some((o) => texto.includes(o));
  }
}

export type Ramo = { id: string; nome?: string; peso?: number | string };

/** Randomizador: sorteia um caminho na proporção dos pesos; peso vazio ou negativo não entra no sorteio. */
export function sortearRamo(ramos: Ramo[], sorteio = Math.random()): Ramo | null {
  const validos = ramos.filter((r) => Number(r.peso) > 0);
  let alvo = sorteio * validos.reduce((soma, r) => soma + Number(r.peso), 0);
  for (const r of validos) {
    alvo -= Number(r.peso);
    if (alvo < 0) return r;
  }
  return validos.at(-1) ?? null;
}

export type Caso = { id: string; operador?: string; valor?: string };

/** Multicondição: o primeiro caso que bate, de cima para baixo; nenhum, null. */
export function casoQueBate(
  c: CondicaoConfig & { casos?: Caso[] }, contexto: Record<string, unknown>, tags: string[],
): Caso | null {
  return (c.casos ?? []).find((caso) =>
    avaliarCondicao({ fonte: c.fonte, campo: c.campo, operador: caso.operador, valor: caso.valor }, contexto, tags)
  ) ?? null;
}

/**
 * URL do card "Enviar dados": só https e nome de host público. A function
 * roda dentro da nuvem; sem isto o card servia para sondar endereços internos.
 * shortcut: não resolve DNS — um host público que aponte para IP interno passa; validar o IP se o card for exposto a quem não é da equipe.
 */
export function urlDeSaidaPermitida(bruta: unknown): string | null {
  let url: URL;
  try {
    url = new URL(String(bruta ?? "").trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (host === "localhost" || !host.includes(".") || /\.(local|internal|localhost)$/.test(host)) return null;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return null; // IP literal
  return url.toString();
}

/**
 * Corpo do card "Enviar dados" montado pelo modelo que a pessoa escreveu.
 * {{campo}} dentro de aspas vira o valor escapado; fora de aspas vira uma
 * string JSON inteira — a variável inserida em qualquer lugar não quebra o JSON.
 * Devolve null se o modelo em si não for JSON.
 */
export function montarCorpoJson(modelo: string, contexto: Record<string, unknown>): string | null {
  const variavel = /\{\{(\w+)\}\}/y;
  let saida = "";
  let emTexto = false;
  for (let i = 0; i < modelo.length; i++) {
    const c = modelo[i];
    if (emTexto && c === "\\") {
      saida += c + (modelo[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === '"') emTexto = !emTexto;
    variavel.lastIndex = i;
    const m = c === "{" ? variavel.exec(modelo) : null;
    if (m) {
      const valor = JSON.stringify(String(contexto[m[1]] ?? ""));
      saida += emTexto ? valor.slice(1, -1) : valor;
      i += m[0].length - 1;
      continue;
    }
    saida += c;
  }
  try {
    JSON.parse(saida);
    return saida;
  } catch {
    return null;
  }
}

/** Campos que o card "Salvar resposta" grava em coluna do contato, e não em custom_fields. */
export const COLUNA_DO_CAMPO: Record<string, string> = { nome: "name", empresa: "company", cidade: "city" };

export const campoValido = (campo: unknown): campo is string =>
  typeof campo === "string" && /^[a-zA-Z]\w{0,49}$/.test(campo);
