// Campos que o fluxo enxerga como {{chave}}: do contato, personalizados e os
// que o próprio fluxo cria (Salvar em campo, mapeamento do webhook).

export type GrupoDeCampo = "Contato" | "Campos personalizados" | "Deste fluxo" | "Fluxo";

export interface Campo {
  chave: string;
  rotulo: string;
  grupo: GrupoDeCampo;
}

/** Variáveis que o flow-executor monta a partir do contato. */
export const CAMPOS_DO_CONTATO: Omit<Campo, "grupo">[] = [
  { chave: "nome", rotulo: "Nome" },
  { chave: "primeiro_nome", rotulo: "Primeiro nome" },
  { chave: "telefone", rotulo: "Telefone" },
  { chave: "empresa", rotulo: "Empresa" },
  { chave: "cidade", rotulo: "Cidade" },
  { chave: "ultima_resposta", rotulo: "Última resposta" },
];

/** Só existem no corpo do card "Enviar dados". */
const CAMPOS_DA_EXECUCAO: Omit<Campo, "grupo">[] = [
  { chave: "fluxo_id", rotulo: "ID do fluxo" },
  { chave: "execucao_id", rotulo: "ID da execução" },
];

/** O formato de chave que o executor e o webhook aceitam. */
export const chaveValida = (chave?: string) => !!chave && /^[a-zA-Z]\w{0,49}$/.test(chave);

/** Calculados pelo executor: dá para ler, não para gravar. */
export const SO_LEITURA = new Set(["telefone", "primeiro_nome", "ultima_resposta"]);

type NoDoFluxo = { type?: string; data: unknown };

/** Campos que os cards deste fluxo gravam: "Salvar em campo", "Gerar com IA" e o mapeamento do webhook. */
export function camposDoFluxo(nodes: NoDoFluxo[]): string[] {
  const chaves = new Set<string>();
  for (const n of nodes) {
    const config = ((n.data as { config?: Record<string, unknown> })?.config ?? {}) as Record<string, unknown>;
    if ((n.type === "save_reply" || n.type === "ai") && typeof config.campo === "string" && config.campo) chaves.add(config.campo);
    if (n.type === "trigger" && config.mapeamento && typeof config.mapeamento === "object") {
      Object.values(config.mapeamento as Record<string, string>).forEach((d) => d && chaves.add(d));
    }
  }
  return [...chaves];
}

/** Lista para escolher campo: cada chave aparece uma vez, no primeiro grupo em que existe. */
export function camposDisponiveis(personalizados: string[], nodes: NoDoFluxo[], comExecucao = false): Campo[] {
  const lista: Campo[] = CAMPOS_DO_CONTATO.map((c) => ({ ...c, grupo: "Contato" as const }));
  const vistos = new Set(lista.map((c) => c.chave));
  const juntar = (chaves: string[], grupo: GrupoDeCampo) => {
    for (const chave of chaves) {
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      lista.push({ chave, rotulo: chave, grupo });
    }
  };
  juntar(personalizados, "Campos personalizados");
  juntar(camposDoFluxo(nodes), "Deste fluxo");
  if (comExecucao) lista.push(...CAMPOS_DA_EXECUCAO.map((c) => ({ ...c, grupo: "Fluxo" as const })));
  return lista;
}

/** Troca a seleção (ou insere no cursor) pelo trecho; devolve onde o cursor fica. */
export function inserirNoCursor(valor: string, inicio: number, fim: number, trecho: string) {
  const novo = valor.slice(0, inicio) + trecho + valor.slice(fim);
  return { valor: novo, cursor: inicio + trecho.length };
}

/**
 * Folhas de um JSON recebido, como "data.lead.phone" (índice de lista vira
 * número). Lista de valores simples é uma linha só, como o servidor lê.
 */
export function achatarJson(valor: unknown): { caminho: string; exemplo: string }[] {
  const linhas: { caminho: string; exemplo: string }[] = [];
  const simples = (v: unknown) => v === null || typeof v !== "object";
  const visitar = (v: unknown, caminho: string, nivel: number) => {
    if (linhas.length >= 100) return;
    if (simples(v) || (Array.isArray(v) && v.every(simples))) {
      if (caminho) linhas.push({ caminho, exemplo: Array.isArray(v) ? v.join(", ") : v === null ? "" : String(v) });
      return;
    }
    if (nivel >= 6) return;
    for (const [k, filho] of Object.entries(v as object)) visitar(filho, caminho ? `${caminho}.${k}` : k, nivel + 1);
  };
  visitar(valor, "", 0);
  return linhas;
}
