// O corpo que um sistema de fora manda para o gatilho Webhook de um fluxo.

/**
 * Mesma regra de src/lib/phoneUtils.ts (normalizarTelefone): com "+" ou "00" e DDI de fora,
 * fica como veio (E.164 tem de 8 a 15 dígitos); sem DDI, é brasileiro: 55 + DDD + número.
 */
export function normalizarTelefone(bruto: string): string | null {
  let d = bruto.replace(/\D/g, "").replace(/^0+/, "");
  if (/^\s*(\+|00)/.test(bruto) && !d.startsWith("55")) return d.length >= 8 && d.length <= 15 ? d : null;
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  if (d.length < 10 || d.length > 11) return null;
  if (d.length === 10 && Number(d[2]) >= 6) d = d.slice(0, 2) + "9" + d.slice(2);
  return "55" + d;
}

// Variáveis que o executor usa para saber para quem e por qual número enviar.
const RESERVADAS = new Set([
  "phone", "contact_id", "instance_id", "campaign_id", "last_message", "triggered_at", "origem",
  "telefone", "nome", "primeiro_nome", "ultima_resposta", // vêm do contato no executor
]);

/**
 * variaveis: vão para a execução ({{campo}}). campos: só com mapeamento — além
 * de variáveis, são gravados no contato (empresa/cidade em coluna, o resto em custom_fields).
 */
export type CorpoWebhook = {
  telefone: string;
  nome: string | null;
  variaveis: Record<string, string>;
  campos: Record<string, string>;
};

/** Valor em "data.lead.phone" ou "itens.0.nome"; lista de valores simples vira "a, b". */
export function valorNoCaminho(obj: unknown, caminho: string): string | null {
  let atual: unknown = obj;
  for (const parte of caminho.split(".")) {
    if (atual === null || typeof atual !== "object") return null;
    atual = (atual as Record<string, unknown>)[parte];
  }
  if (Array.isArray(atual)) {
    const simples = atual.filter((v) => ["string", "number", "boolean"].includes(typeof v));
    return simples.length ? simples.join(", ").slice(0, 1000) : null;
  }
  return ["string", "number", "boolean"].includes(typeof atual) ? String(atual).slice(0, 1000) : null;
}

/** Com mapeamento (caminho → destino), o JSON pode ter qualquer formato. */
function lerComMapeamento(corpo: unknown, mapeamento: Record<string, string>): CorpoWebhook | { erro: string } {
  let telefone: string | null = null;
  let nome: string | null = null;
  const campos: Record<string, string> = {};
  for (const [caminho, destino] of Object.entries(mapeamento)) {
    const valor = valorNoCaminho(corpo, caminho)?.trim();
    if (!valor) continue;
    if (destino === "telefone") telefone = normalizarTelefone(valor);
    else if (destino === "nome") nome = valor.slice(0, 200);
    else if (/^[a-zA-Z]\w{0,49}$/.test(destino) && !RESERVADAS.has(destino)) campos[destino] = valor;
  }
  if (!telefone) return { erro: "Telefone inválido ou ausente no campo mapeado como Telefone" };
  return { telefone, nome, variaveis: { ...campos }, campos };
}

/**
 * Sem mapeamento: {"telefone": "...", "nome": "...", ...outros campos}. Os
 * outros campos viram variáveis do fluxo ({{empresa}} numa Mensagem); valores
 * que não são texto, número ou booleano ficam de fora.
 */
export function lerCorpoDoWebhook(
  corpo: unknown, mapeamento?: Record<string, string> | null,
): CorpoWebhook | { erro: string } {
  if (!corpo || typeof corpo !== "object") return { erro: "Envie um JSON" };
  if (mapeamento && Object.keys(mapeamento).length > 0) return lerComMapeamento(corpo, mapeamento);
  if (Array.isArray(corpo)) return { erro: 'Envie um JSON com o campo "telefone"' };
  const { telefone, phone, nome, name, ...resto } = corpo as Record<string, unknown>;
  const numero = normalizarTelefone(String(telefone ?? phone ?? ""));
  if (!numero) return { erro: "Telefone inválido: use DDD + número, por exemplo 11999998888" };

  const variaveis: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(resto)) {
    if (Object.keys(variaveis).length >= 50) break;
    if (!/^[a-zA-Z]\w{0,49}$/.test(chave) || RESERVADAS.has(chave)) continue;
    if (!["string", "number", "boolean"].includes(typeof valor)) continue;
    variaveis[chave] = String(valor).slice(0, 1000);
  }

  const n = nome ?? name;
  return {
    telefone: numero,
    nome: typeof n === "string" && n.trim() ? n.trim().slice(0, 200) : null,
    variaveis,
    campos: {},
  };
}
