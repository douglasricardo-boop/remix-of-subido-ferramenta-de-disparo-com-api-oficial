// Estimativa do que a Meta cobra pelos templates enviados por campanhas e
// fluxos. O webhook não traz valor: contamos as mensagens que saíram e
// multiplicamos pelo preço da categoria do template. Texto e mídia só saem
// dentro da janela de 24h e não entram na conta.
import { format } from "date-fns";

// Preço de tabela da Meta para o Brasil em out/2026, em R$ por mensagem e sem
// desconto por volume. O admin ajusta em Configurações › Preços (app_settings.precos_meta).
export const PRECO_PADRAO = { MARKETING: 0.3217, UTILITY: 0.035, AUTHENTICATION: 0.035 };
export type Categoria = keyof typeof PRECO_PADRAO;
export type Precos = Record<Categoria, number>;
export const NOME_CATEGORIA: Record<Categoria, string> = {
  MARKETING: "Marketing",
  UTILITY: "Utilidade",
  AUTHENTICATION: "Autenticação",
};
export const CATEGORIAS = Object.keys(NOME_CATEGORIA) as Categoria[];

/** Campanha ou card de fluxo que manda template. */
interface Origem { id: string; nome: string; template_name: string | null; template_language: string | null }
interface Template { name: string; language: string; category: string }
/** `status` só existe nas campanhas; envio de fluxo não tem retorno de entrega. */
interface Envio { origem: string; sent_at: string; status?: string }

const entregue = (status?: string) => status === "delivered" || status === "read";

export function calcularCustos(origens: Origem[], templates: Template[], envios: Envio[], precos: Precos = PRECO_PADRAO) {
  const categoriaDe = new Map(templates.map((t) => [`${t.name}|${t.language}`, t.category.toUpperCase()]));
  const porOrigem = new Map(
    origens.map((o) => {
      const cat = categoriaDe.get(`${o.template_name}|${o.template_language}`);
      // Template apagado ou de outra conta: conta como marketing, o mais caro, para não subestimar.
      const categoria: Categoria = cat && cat in PRECO_PADRAO ? (cat as Categoria) : "MARKETING";
      return [o.id, { id: o.id, nome: o.nome, categoria, mensagens: 0, custo: 0 }];
    }),
  );
  // A Meta cobra na entrega. Onde o webhook já confirmou alguma entrega, "sent"
  // sem "delivered" não foi entregue; sem webhook, tudo fica em "sent" e conta.
  const comWebhook = new Set(envios.filter((e) => entregue(e.status)).map((e) => e.origem));
  const porCategoria: Precos = { MARKETING: 0, UTILITY: 0, AUTHENTICATION: 0 };
  const mensagensPorCategoria: Precos = { MARKETING: 0, UTILITY: 0, AUTHENTICATION: 0 };
  const porMes = new Map<string, number>();

  for (const e of envios) {
    const o = porOrigem.get(e.origem);
    if (!o) continue; // campanha de texto/mídia
    if (comWebhook.has(e.origem) && !entregue(e.status)) continue;
    const preco = precos[o.categoria];
    o.mensagens++;
    o.custo += preco;
    porCategoria[o.categoria] += preco;
    mensagensPorCategoria[o.categoria]++;
    const mes = format(new Date(e.sent_at), "yyyy-MM"); // mês no fuso de quem olha, não em UTC
    porMes.set(mes, (porMes.get(mes) ?? 0) + preco);
  }

  return {
    total: Object.values(porCategoria).reduce((s, v) => s + v, 0),
    porCategoria,
    mensagensPorCategoria,
    porMes: [...porMes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([mes, custo]) => ({ mes, custo })),
    porOrigem: [...porOrigem.values()].filter((o) => o.mensagens > 0).sort((a, b) => b.custo - a.custo),
  };
}

/** Lê app_settings.precos_meta; o que faltar ou vier inválido fica no padrão. */
export function lerPrecos(valor: string | null | undefined): Precos {
  let salvo: Record<string, unknown> = {};
  try {
    salvo = JSON.parse(valor ?? "{}") ?? {};
  } catch {
    // valor corrompido: padrão
  }
  const precos = { ...PRECO_PADRAO };
  for (const c of Object.keys(precos) as Categoria[]) {
    const v = Number(salvo[c]);
    if (salvo[c] != null && Number.isFinite(v) && v >= 0) precos[c] = v;
  }
  return precos;
}

// ---------------------------------------------------------------- IA --
// Tokens gravados em uso_ia × preço do modelo em dólar, convertido pela cotação.
// Preços de tabela em out/2026; o gateway do Lovable cobra o mesmo do provedor, em créditos.
export interface PrecosIa {
  dolar: number; // R$ por US$
  tokens: Record<string, [number, number]>; // US$ por milhão de tokens: [entrada, saída]
  caracteres: Record<string, number>; // US$ por mil caracteres (voz)
}

export const PRECO_IA_PADRAO: PrecosIa = {
  dolar: 5.33, // PTAX venda de 27/10/2026
  tokens: {
    "google/gemini-3-flash-preview": [0.5, 3],
    "google/gemini-2.5-flash-lite": [0.1, 0.4],
    "claude-opus-5-5": [4, 20],
    "claude-sonnet-5-5": [2, 10],
    "claude-haiku-5-5": [0.1, 0.5],
    "gpt-5": [1.25, 10],
    "gpt-5-mini": [0.25, 2],
    "gpt-4.1-mini": [0.4, 1.6],
  },
  caracteres: { eleven_multilingual_v2: 0.1 },
};

interface UsoIa {
  created_at: string;
  funcao: string;
  modelo: string;
  tokens_entrada: number;
  tokens_saida: number;
  caracteres: number;
}

export function calcularCustosIa(usos: UsoIa[], precos: PrecosIa = PRECO_IA_PADRAO) {
  const porUso = new Map<string, { funcao: string; modelo: string; chamadas: number; entrada: number; saida: number; caracteres: number; custo: number }>();
  const porMes = new Map<string, number>();
  const semPreco = new Set<string>();
  let total = 0;

  for (const u of usos) {
    const t = precos.tokens[u.modelo];
    const c = precos.caracteres[u.modelo];
    const usd = t ? (u.tokens_entrada * t[0] + u.tokens_saida * t[1]) / 1e6 : c != null ? (u.caracteres * c) / 1000 : null;
    if (usd == null) semPreco.add(u.modelo);
    const custo = (usd ?? 0) * precos.dolar;

    const chave = `${u.funcao}|${u.modelo}`;
    const g = porUso.get(chave) ?? { funcao: u.funcao, modelo: u.modelo, chamadas: 0, entrada: 0, saida: 0, caracteres: 0, custo: 0 };
    g.chamadas++;
    g.entrada += u.tokens_entrada;
    g.saida += u.tokens_saida;
    g.caracteres += u.caracteres;
    g.custo += custo;
    porUso.set(chave, g);

    total += custo;
    const mes = format(new Date(u.created_at), "yyyy-MM");
    porMes.set(mes, (porMes.get(mes) ?? 0) + custo);
  }

  return {
    total,
    porUso: [...porUso.values()].sort((a, b) => b.custo - a.custo),
    porMes,
    semPreco: [...semPreco],
    desde: usos[0]?.created_at ?? null,
  };
}

const numeroValido = (v: unknown) => v != null && Number.isFinite(Number(v)) && Number(v) >= 0;

/** Lê app_settings.precos_ia; o que faltar ou vier inválido fica no padrão. */
export function lerPrecosIa(valor: string | null | undefined): PrecosIa {
  let salvo: Partial<PrecosIa> = {};
  try {
    salvo = JSON.parse(valor ?? "{}") ?? {};
  } catch {
    // valor corrompido: padrão
  }
  const tokens = { ...PRECO_IA_PADRAO.tokens };
  for (const [modelo, par] of Object.entries(salvo.tokens ?? {})) {
    if (Array.isArray(par) && par.length === 2 && par.every(numeroValido)) tokens[modelo] = [Number(par[0]), Number(par[1])];
  }
  const caracteres = { ...PRECO_IA_PADRAO.caracteres };
  for (const [modelo, v] of Object.entries(salvo.caracteres ?? {})) {
    if (numeroValido(v)) caracteres[modelo] = Number(v);
  }
  const dolar = numeroValido(salvo.dolar) && Number(salvo.dolar) > 0 ? Number(salvo.dolar) : PRECO_IA_PADRAO.dolar;
  return { dolar, tokens, caracteres };
}
