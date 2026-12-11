import { CircleAlert, PauseCircle, TrendingUp, Workflow, WifiOff, type LucideIcon } from "lucide-react";

type Campanha = {
  name: string;
  status: string;
  sent_count: number | null;
  failed_count: number | null;
  total_recipients: number | null;
};

export interface ProximaAcao {
  icon: LucideIcon;
  titulo: string;
  detalhe: string;
  acao: string;
  rota: string;
}

const pct = (parte: number, todo: number) => `${(Math.round((parte / todo) * 1000) / 10).toLocaleString("pt-BR")}%`;

/**
 * O "o que fazer" da home com dado: a ação mais urgente agora, uma só (o DS pede um NextStep por tela).
 * Ordem: o que está parando envios, o que está perdendo respostas, e por fim o que repetir.
 */
export function oQueFazer({ canais, canaisConectados, respondidos, temFluxoAtivo, campanhas, respostas }: {
  canais: number;
  canaisConectados: number;
  respondidos: number;
  temFluxoAtivo: boolean;
  campanhas: (Campanha & { id: string })[];
  respostas: Map<string, number>;
}): ProximaAcao | null {
  const fora = canais - canaisConectados;
  if (fora > 0) {
    return {
      icon: WifiOff,
      titulo: fora === 1 ? "1 canal desconectado" : `${fora} canais desconectados`,
      detalhe: `${canaisConectados} de ${canais} canais enviando. Campanhas nesse número param até reconectar.`,
      acao: "Ver canais",
      rota: "/instances",
    };
  }

  if (respondidos > 0 && !temFluxoAtivo) {
    return {
      icon: Workflow,
      titulo: respondidos === 1 ? "1 pessoa respondeu e nenhum fluxo está ativo" : `${respondidos} pessoas responderam e nenhum fluxo está ativo`,
      detalhe: "Um fluxo responde na hora e leva a conversa adiante, sem esperar alguém ver a mensagem.",
      acao: "Criar fluxo",
      rota: "/flows",
    };
  }

  const pausada = campanhas.find((c) => c.status === "paused");
  if (pausada) {
    const faltam = (pausada.total_recipients ?? 0) - (pausada.sent_count ?? 0) - (pausada.failed_count ?? 0);
    return {
      icon: PauseCircle,
      titulo: `"${pausada.name}" está pausada`,
      detalhe: `${faltam.toLocaleString("pt-BR")} ${faltam === 1 ? "envio esperando" : "envios esperando"}. Retome no Motor de disparo quando quiser continuar.`,
      acao: "Abrir o Motor de disparo",
      rota: "/dispatch",
    };
  }

  // 5 ou mais falhas e pelo menos 10% da lista: abaixo disso é ruído (número inválido avulso).
  const comFalha = campanhas.find((c) => (c.failed_count ?? 0) >= 5 && (c.failed_count ?? 0) >= 0.1 * (c.total_recipients ?? 0));
  if (comFalha) {
    return {
      icon: CircleAlert,
      titulo: `${(comFalha.failed_count ?? 0).toLocaleString("pt-BR")} envios falharam em "${comFalha.name}"`,
      detalhe: "O motivo de cada falha está no detalhe da campanha. Corrija os números ou o template e reenvie.",
      acao: "Ver campanhas",
      rota: "/campaigns",
    };
  }

  // Taxa só compara entre campanhas com envio suficiente para não premiar o acaso.
  const medidas = campanhas.filter((c) => (c.sent_count ?? 0) >= 20);
  const taxa = (c: Campanha & { id: string }) => (respostas.get(c.id) ?? 0) / (c.sent_count ?? 1);
  const melhor = medidas.length >= 2 ? medidas.reduce((a, b) => (taxa(b) > taxa(a) ? b : a)) : undefined;
  if (melhor && taxa(melhor) > 0) {
    return {
      icon: TrendingUp,
      titulo: `"${melhor.name}" tem a maior taxa de resposta: ${pct(respostas.get(melhor.id) ?? 0, melhor.sent_count ?? 1)}`,
      detalhe: "Mande o mesmo template para outra lista e veja se o resultado se repete.",
      acao: "Nova campanha",
      rota: "/campaigns",
    };
  }

  return null;
}
