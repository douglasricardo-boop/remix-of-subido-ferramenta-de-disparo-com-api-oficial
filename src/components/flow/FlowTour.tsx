import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

// Cada passo aponta para um elemento do editor; sem o elemento na tela, o balão fica no centro.
const PASSOS = [
  {
    alvo: ".react-flow__node-trigger",
    titulo: "Tudo começa no Início",
    texto: "Clique no card Início para escolher o gatilho: mensagem recebida, palavra-chave ou resposta de uma campanha.",
  },
  {
    alvo: ".react-flow__node-trigger .react-flow__handle.source",
    titulo: "Puxe o próximo passo",
    texto: "Segure a bolinha embaixo do card, arraste e solte num espaço vazio. Escolha o que vem depois e o card já nasce ligado.",
  },
  {
    alvo: "[data-tour=cards]",
    titulo: "Ou pegue no painel",
    texto: "Todos os cards ficam aqui, por grupo. Clique para colocar no meio da tela ou arraste até o lugar certo.",
  },
  {
    alvo: "[data-tour=ativar]",
    titulo: "Salve e ative",
    texto: "Salve as mudanças e clique em Ativar: cada contato que bater com o gatilho entra no fluxo. O ? ao lado tem as dicas.",
  },
];

const CHAVE = "fluxo-tour-visto";
const LARGURA = 300;

export function tourDoFluxoVisto(): boolean {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
}

type Caixa = { top: number; left: number; width: number; height: number };

export default function FlowTour({ onClose }: { onClose: () => void }) {
  const [passo, setPasso] = useState(0);
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const proximoRef = useRef<HTMLButtonElement>(null);
  const atual = PASSOS[passo];
  const ultimo = passo === PASSOS.length - 1;

  const fechar = () => {
    try {
      localStorage.setItem(CHAVE, "1");
    } catch {
      // sem storage o tour volta na próxima visita
    }
    onClose();
  };
  const avancar = () => (ultimo ? fechar() : setPasso((p) => p + 1));

  // Mede de novo a cada 200 ms: o canvas ainda pode estar no fitView quando o tour abre.
  useEffect(() => {
    const medir = () => {
      const r = document.querySelector(atual.alvo)?.getBoundingClientRect();
      const nova = r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
      setCaixa((velha) => (JSON.stringify(velha) === JSON.stringify(nova) ? velha : nova));
    };
    medir();
    const t = setInterval(medir, 200);
    return () => clearInterval(t);
  }, [atual.alvo]);

  useEffect(() => {
    proximoRef.current?.focus();
  }, [passo]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const folga = 8;
  const largura = Math.min(LARGURA, window.innerWidth - 32);
  let estiloBalao: React.CSSProperties = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  if (caixa) {
    const left = Math.min(Math.max(16, caixa.left + caixa.width / 2 - largura / 2), window.innerWidth - largura - 16);
    const cabeEmbaixo = caixa.top + caixa.height + folga + 180 < window.innerHeight;
    estiloBalao = cabeEmbaixo
      ? { top: caixa.top + caixa.height + folga * 2, left }
      : { bottom: window.innerHeight - caixa.top + folga * 2, left };
  }

  return (
    <div className="fixed inset-0 z-[10000]">
      {caixa ? (
        <div
          className="fixed rounded-xl pointer-events-none transition-all"
          style={{
            top: caixa.top - folga,
            left: caixa.left - folga,
            width: caixa.width + folga * 2,
            height: caixa.height + folga * 2,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.5)",
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-black/50" />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fluxo-tour-titulo"
        className="fixed rounded-xl border bg-popover text-popover-foreground shadow-lg p-4 space-y-3"
        style={{ ...estiloBalao, width: largura }}
      >
        <div className="space-y-1">
          <p className="text-[0.8125rem] text-muted-foreground">
            {passo + 1} de {PASSOS.length}
          </p>
          <h2 id="fluxo-tour-titulo" className="text-sm font-semibold">{atual.titulo}</h2>
          <p className="text-sm text-muted-foreground">{atual.texto}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={fechar}>Pular</Button>
          <div className="flex gap-2">
            {passo > 0 && (
              <Button variant="outline" size="sm" onClick={() => setPasso((p) => p - 1)}>Voltar</Button>
            )}
            <Button ref={proximoRef} size="sm" onClick={avancar}>{ultimo ? "Entendi" : "Próximo"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
