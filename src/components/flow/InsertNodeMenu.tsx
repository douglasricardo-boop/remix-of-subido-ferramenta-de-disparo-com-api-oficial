import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TIPOS_DE_CARD, type TipoDeCard } from "./tiposDeCard";

export interface InsertNodeMenuProps {
  x: number;
  y: number;
  onSelect: (type: string) => void;
  onClose: () => void;
  titulo?: string;
  tipos?: TipoDeCard[];
}

export default function InsertNodeMenu({ x, y, onSelect, onClose, titulo = "Inserir node", tipos = TIPOS_DE_CARD }: InsertNodeMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: y, left: x });

  // Solto perto da borda, a lista abriria cortada: sobe/recua até caber na tela.
  useLayoutEffect(() => {
    const r = menuRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)),
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as HTMLElement)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="fixed z-[9999] min-w-[170px] rounded-lg border bg-popover text-popover-foreground shadow-lg py-1 animate-in fade-in-0 zoom-in-95"
      style={pos}
    >
      <p className="px-3 py-1.5 text-[0.8125rem] font-medium text-muted-foreground">{titulo}</p>
      {tipos.map((opt) => (
        <button
          key={opt.type}
          onClick={() => { onSelect(opt.type); onClose(); }}
          className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-accent transition-colors cursor-pointer"
        >
          <opt.icon className={`w-4 h-4 ${opt.cor}`} />
          {opt.label}
        </button>
      ))}
    </div>
  );
}
