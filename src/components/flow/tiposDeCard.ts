import {
  Brain, Clock, Flag, GitFork, MessageSquare, PenLine, Play, Shuffle, Split, Webhook, type LucideIcon,
} from "lucide-react";

/** config do card (jsonb livre): as chaves que o painel e o card leem, por tipo. */
export type ConfigDoCard = {
  label?: string;
  // Mensagem
  content_type?: string;
  content?: string;
  template_id?: string;
  template_name?: string;
  template_language?: string;
  template_variables?: string[];
  header_media?: { type: string; url: string } | null;
  botoes?: string[];
  ramificar_botoes?: boolean;
  media_url?: string;
  file_name?: string;
  audio_fonte?: string;
  wait_for_reply?: boolean;
  wait_timeout_hours?: number | "";
  // Intervalo
  duration?: number;
  unit?: string;
  wait_mode?: string;
  // Início
  trigger_type?: string;
  keyword?: string;
  match_mode?: string;
  mapeamento?: Record<string, string>;
  test_mode?: boolean;
  test_phone?: string;
  delay_after?: number;
  delay_unit?: string;
  filter_keyword?: string;
  description?: string;
  // Condição, Multicondição e Randomizador
  fonte?: string;
  campo?: string;
  operador?: string;
  valor?: string;
  casos?: { id: string; operador?: string; valor?: string }[];
  ramos?: { id: string; nome: string; peso: number | "" }[];
  // Gerar com IA, Enviar dados e Fim
  prompt?: string;
  url?: string;
  corpo?: string;
  acao?: string;
  flow_id?: string;
};

/** O que o canvas guarda em node.data. */
export type DadosDoCard = { type?: string; config?: ConfigDoCard; flowId?: string };

export interface TipoDeCard {
  type: string;
  label: string;
  icon: LucideIcon;
  cor: string;
  fundo: string;
  borda: string;
  /** Seção do painel de cards. */
  grupo?: string;
  descricao?: string;
}

export const CARD_INICIO: TipoDeCard = {
  type: "trigger", label: "Início", icon: Play, cor: "text-success", fundo: "bg-success", borda: "border-l-success",
};

/** Cards que a pessoa adiciona: painel da direita, "Próximo passo" e inserir numa ligação. */
export const TIPOS_DE_CARD: TipoDeCard[] = [
  { type: "message", label: "Mensagem", icon: MessageSquare, cor: "text-info", fundo: "bg-info", borda: "border-l-info", grupo: "Conversa", descricao: "Template, texto, mídia ou áudio" },
  { type: "delay", label: "Intervalo", icon: Clock, cor: "text-primary", fundo: "bg-primary", borda: "border-l-primary", grupo: "Conversa", descricao: "Espera um tempo ou a resposta" },
  { type: "condition", label: "Condição", icon: Split, cor: "text-warning", fundo: "bg-warning", borda: "border-l-warning", grupo: "Caminhos", descricao: "Sim ou não" },
  { type: "switch", label: "Multicondição", icon: GitFork, cor: "text-warning", fundo: "bg-warning", borda: "border-l-warning", grupo: "Caminhos", descricao: "Um caminho por resposta" },
  { type: "randomizer", label: "Randomizador", icon: Shuffle, cor: "text-warning", fundo: "bg-warning", borda: "border-l-warning", grupo: "Caminhos", descricao: "Divide os leads por %" },
  { type: "end", label: "Fim", icon: Flag, cor: "text-muted-foreground", fundo: "bg-muted-foreground", borda: "border-l-muted-foreground", grupo: "Caminhos", descricao: "Encerra ou vai para outro fluxo" },
  { type: "save_reply", label: "Salvar em campo", icon: PenLine, cor: "text-info", fundo: "bg-info", borda: "border-l-info", grupo: "Dados", descricao: "Guarda a resposta no contato" },
  { type: "ai", label: "Gerar com IA", icon: Brain, cor: "text-primary", fundo: "bg-primary", borda: "border-l-primary", grupo: "Dados", descricao: "Escreve um texto e guarda num campo" },
  { type: "http", label: "Enviar dados", icon: Webhook, cor: "text-primary", fundo: "bg-primary", borda: "border-l-primary", grupo: "Dados", descricao: "POST para CRM, n8n ou Zapier" },
];

/** Config com que o card nasce: Randomizador e Multicondição já vêm com caminhos para ligar. */
export function configInicial(type: string): Record<string, unknown> {
  if (type === "randomizer") return { ramos: [{ id: "a", nome: "A", peso: 50 }, { id: "b", nome: "B", peso: 50 }] };
  if (type === "switch") return { fonte: "resposta", casos: [{ id: "a", operador: "contem", valor: "" }] };
  return {};
}

/** Id de um caminho novo: só precisa ser único dentro do card. */
export const novoIdDeCaminho = () => crypto.randomUUID().slice(0, 8);

export const tipoDoCard = (type: string): TipoDeCard =>
  type === "trigger" ? CARD_INICIO : TIPOS_DE_CARD.find((t) => t.type === type) ?? TIPOS_DE_CARD[0];

export interface Saida {
  /** source_handle que o flow-executor lê; sem id é a saída única de sempre. */
  id?: string;
  rotulo?: string;
  cor: string;
}

/** Pontas de saída de um card, da esquerda para a direita. */
export function saidasDoCard(type: string, config: Record<string, unknown>): Saida[] {
  if (type === "end") return [];
  if (type === "condition") {
    return [
      { id: "true", rotulo: "Sim", cor: "!bg-success" },
      { id: "false", rotulo: "Não", cor: "!bg-muted-foreground" },
    ];
  }
  if (type === "randomizer") {
    const ramos: { id: string; nome?: string; peso?: number }[] = Array.isArray(config.ramos) ? config.ramos : [];
    return ramos.map((r) => ({ id: `ramo:${r.id}`, rotulo: `${r.nome || "?"} · ${r.peso || 0}%`, cor: "!bg-warning" }));
  }
  if (type === "switch") {
    const casos: { id: string; operador?: string; valor?: string }[] = Array.isArray(config.casos) ? config.casos : [];
    return [
      ...casos.map((c, i) => ({
        id: `caso:${c.id}`,
        rotulo: c.operador === "preenchido" && config.fonte !== "tag" ? "Preenchido" : c.valor || `Caso ${i + 1}`,
        cor: "!bg-warning",
      })),
      { id: "senao", rotulo: "Nenhuma", cor: "!bg-muted-foreground" },
    ];
  }
  if (type === "delay") {
    // As duas pontas existem sempre: arestas antigas de intervalo fixo usam esses ids.
    const resposta = config.wait_mode === "reply_or_timeout";
    return [
      { id: "replied", rotulo: resposta ? "Respondeu" : undefined, cor: "!bg-success" },
      { id: "timeout", rotulo: resposta ? "Sem resposta" : undefined, cor: "!bg-primary" },
    ];
  }
  if (type === "message" && config.wait_for_reply) {
    const porBotao = config.ramificar_botoes && (config.content_type ?? "template") === "template";
    const botoes: string[] = porBotao && Array.isArray(config.botoes) ? config.botoes : [];
    return [
      ...botoes.map((texto, i) => ({ id: `botao:${i}`, rotulo: texto, cor: "!bg-info" })),
      { id: "default", rotulo: botoes.length ? "Outra resposta" : "Respondeu", cor: "!bg-success" },
      { id: "timeout", rotulo: "Sem resposta", cor: "!bg-primary" },
    ];
  }
  return [{ cor: "!bg-muted-foreground" }];
}
