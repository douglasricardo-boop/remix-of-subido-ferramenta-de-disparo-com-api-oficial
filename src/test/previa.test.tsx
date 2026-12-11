import { describe, it, expect } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { WhatsAppBubble } from "@/components/preview/WhatsAppBubble";
import WhatsAppPhonePreview from "@/components/messages/WhatsAppPhonePreview";

// @testing-library/dom não está instalado; o render do React basta aqui.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
function render(ui: ReactNode) {
  const container = document.createElement("div");
  act(() => createRoot(container).render(ui));
  return container;
}

describe("prévia do WhatsApp", () => {
  it("mostra HTML do template como texto, sem executar", () => {
    const container = render(<WhatsAppBubble body={'<img src=x onerror="alert(1)"> *oi*'} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")?.textContent).toBe("oi");
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("escapa o valor da variável vindo do CSV", () => {
    const container = render(
      <WhatsAppPhonePreview content="Olá {{nome}}" variableValues={{ nome: "<img src=x onerror=alert(1)>" }} />,
    );
    expect(container.querySelector("img[src='x']")).toBeNull();
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
  });
});
