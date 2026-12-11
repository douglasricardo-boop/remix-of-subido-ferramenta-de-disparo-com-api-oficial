import { Handle, Position, type NodeProps, useReactFlow } from "@xyflow/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { saidasDoCard, tipoDoCard, type ConfigDoCard, type DadosDoCard } from "./tiposDeCard";

const operadores: Record<string, string> = { contem: "contém", igual: "é", comeca: "começa com" };

function resumoDaCondicao(config: ConfigDoCard): string {
  if (config.fonte === "tag") return `Tem a tag "${config.valor || "..."}"`;
  const alvo = config.fonte === "campo" ? config.campo || "Campo" : "Resposta";
  if (config.operador === "preenchido") return `${alvo} preenchido`;
  return `${alvo} ${operadores[config.operador || "contem"] ?? "contém"} "${config.valor || "..."}"`;
}

function hostDaUrl(url?: string): string {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return "";
  }
}

export default function FlowNodeCard({ id, data, selected }: NodeProps) {
  const nodeType = (data as DadosDoCard).type || "message";
  const config = (data as DadosDoCard).config || {};
  const info = tipoDoCard(nodeType);
  const Icon = info.icon;
  const [hovered, setHovered] = useState(false);
  const { deleteElements, getEdges } = useReactFlow();
  const saidas = saidasDoCard(nodeType, config);
  const comRotulo = saidas.some((s) => s.rotulo);

  const triggerLabels: Record<string, string> = {
    message_received: "Mensagem recebida",
    keyword: `Keyword: ${config.keyword || "..."}`,
    after_campaign: "Após campanha",
    webhook: "Webhook",
    manual: "Manual",
  };

  const subtitle =
    config.label ||
    (nodeType === "trigger" ? triggerLabels[config.trigger_type || "message_received"] : "") ||
    (nodeType === "condition" ? resumoDaCondicao(config) : "") ||
    (nodeType === "save_reply" ? `Salvar em ${config.campo || "..."}` : "") ||
    (nodeType === "ai" ? (config.campo ? `Salvar em ${config.campo}` : "Configurar") : "") ||
    (nodeType === "randomizer" ? `${(config.ramos ?? []).length} caminhos` : "") ||
    (nodeType === "switch" ? (config.fonte === "campo" ? config.campo || "Campo" : config.fonte === "tag" ? "Tag do contato" : "Resposta") : "") ||
    (nodeType === "http" ? hostDaUrl(config.url) || "Configurar URL" : "") ||
    (nodeType === "end" ? (config.acao === "outro_fluxo" ? "Ir para outro fluxo" : "Encerrar") : "") ||
    config.content?.substring(0, 40) ||
    (nodeType === "delay" ? `${config.duration || "?"} ${config.unit || "min"}` : "") ||
    info.label;

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (nodeType === "trigger") return;
    const connectedEdges = getEdges().filter(edge => edge.source === id || edge.target === id);
    deleteElements({ nodes: [{ id }], edges: connectedEdges });
  };

  // Posição de cada ponta, espalhadas por igual na borda de baixo.
  const posicao = (i: number) => `${((i + 1) / (saidas.length + 1)) * 100}%`;

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card shadow-sm min-w-[190px] max-w-[240px] transition-all relative group border-l-[3px]",
        info.borda,
        selected && "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-md"
      )}
      // Com 3 ou mais saídas o card alarga para os rótulos caberem.
      style={saidas.length >= 3 ? { minWidth: saidas.length * 84, maxWidth: "none" } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {hovered && nodeType !== "trigger" && (
        <button
          onClick={handleDelete}
          aria-label="Excluir card"
          className="absolute -top-2 -right-2 z-10 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow-md hover:scale-110 transition-transform"
        >
          <X className="w-3 h-3" />
        </button>
      )}
      {nodeType !== "trigger" && (
        <Handle
          type="target"
          position={Position.Top}
          className="!w-3 !h-3 !bg-muted-foreground !border-2 !border-background"
        />
      )}

      <div className="px-3 py-3 flex items-center gap-2.5">
        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", info.fundo)}>
          <Icon className="w-4 h-4 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[0.8125rem] font-medium text-muted-foreground leading-none mb-1">{info.label}</p>
          <p className="text-sm font-medium text-foreground truncate leading-tight">{subtitle}</p>
        </div>
      </div>

      {/* Rótulos por dentro, logo acima de cada ponta: embaixo, a linha da ligação passaria por cima. */}
      {comRotulo && (
        <div className="relative h-4 mb-1">
          {saidas.map((s, i) => (
            <span
              key={s.id ?? i}
              className="absolute -translate-x-1/2 text-[0.8125rem] leading-4 text-muted-foreground truncate text-center"
              style={{ left: posicao(i), maxWidth: 80 }}
            >
              {s.rotulo}
            </span>
          ))}
        </div>
      )}

      {saidas.map((s, i) => (
        <Handle
          key={s.id ?? i}
          type="source"
          position={Position.Bottom}
          id={s.id}
          className={cn("!w-3 !h-3 !border-2 !border-background", s.cor)}
          style={saidas.length > 1 ? { left: posicao(i) } : undefined}
        />
      ))}
    </div>
  );
}
