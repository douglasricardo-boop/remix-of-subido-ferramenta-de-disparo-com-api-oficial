import { LoginStage } from "@/components/auth/LoginStage";

/** O palco das telas de acesso com a promessa deste produto (números decorativos). */
export function PalcoDisparos() {
  return (
    <LoginStage
      titulo="Cada disparo vira conversa. Cada conversa, venda."
      lead="Campanhas pela API Oficial da Meta, no ritmo certo, com as respostas seguidas por fluxos automáticos."
      cards={[
        { rotulo: "Vendas das campanhas · 30 dias", valor: 128.4, formato: "moeda-mil", sub: "12,6% vs. mês anterior", delta: true },
        { rotulo: "Mensagens entregues", valor: 48300, formato: "inteiro", sub: "pela API Oficial · 30 dias" },
        { rotulo: "Fluxos respondendo", valor: 5, formato: "inteiro" },
      ]}
    />
  );
}
