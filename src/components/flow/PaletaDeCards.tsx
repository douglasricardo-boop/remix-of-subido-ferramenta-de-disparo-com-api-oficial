import { useState } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TIPOS_DE_CARD } from "./tiposDeCard";

/** Tipo do dado arrastado do painel até o canvas. */
export const ARRASTO_DE_CARD = "application/x-card-do-fluxo";

const GRUPOS = [...new Set(TIPOS_DE_CARD.map((t) => t.grupo))];

/** Painel da direita: os cards por grupo. Clique põe no meio da tela; arrastar põe onde soltar. */
export default function PaletaDeCards({ onAdicionar }: { onAdicionar: (type: string) => void }) {
  const [aberta, setAberta] = useState(true);

  return (
    <aside
      data-tour="cards"
      className={cn("border-l bg-background shrink-0 overflow-y-auto transition-[width]", aberta ? "w-56" : "w-14")}
    >
      <div className={cn("flex items-center h-11 px-3", aberta ? "justify-between" : "justify-center")}>
        {aberta && <p className="text-[0.8125rem] font-semibold text-muted-foreground">Cards</p>}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          aria-label={aberta ? "Recolher painel de cards" : "Abrir painel de cards"}
          onClick={() => setAberta(!aberta)}
        >
          {aberta ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
        </Button>
      </div>

      {GRUPOS.map((grupo) => (
        <div key={grupo} className="px-2 pb-3">
          {aberta && <p className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{grupo}</p>}
          {TIPOS_DE_CARD.filter((t) => t.grupo === grupo).map((t) => (
            <button
              key={t.type}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(ARRASTO_DE_CARD, t.type);
                e.dataTransfer.effectAllowed = "move";
              }}
              onClick={() => onAdicionar(t.type)}
              title={aberta ? undefined : t.label}
              aria-label={aberta ? undefined : t.label}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-accent transition-colors cursor-grab active:cursor-grabbing",
                !aberta && "justify-center",
              )}
            >
              <span className={cn("w-7 h-7 rounded-md flex items-center justify-center shrink-0", t.fundo)}>
                <t.icon className="w-3.5 h-3.5 text-white" />
              </span>
              {aberta && (
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-tight">{t.label}</span>
                  <span className="block text-[0.8125rem] text-muted-foreground truncate">{t.descricao}</span>
                </span>
              )}
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}
