// Quem respondeu a cada envio de campanha, a partir das mensagens recebidas
// pelo webhook (webhook_message_dedup guarda todas, de contato ou não).

// A Meta às vezes manda o número brasileiro sem o 9º dígito: os dois viram a mesma chave.
function chaveTelefone(telefone: string): string {
  const d = telefone.replace(/\D/g, '');
  return d.length === 13 && d.startsWith('55') && d[4] === '9' ? d.slice(0, 4) + d.slice(5) : d;
}

/**
 * Uma mensagem conta como resposta do último envio feito antes dela para o
 * mesmo número: quem recebeu duas campanhas não responde às duas com um "oi".
 */
export function marcarRespostas<T extends { phone_number: string; sent_at: string }>(
  envios: T[],
  recebidas: { phone: string; created_at: string }[],
): (T & { respondeu: boolean })[] {
  const marcados = envios.map((e) => ({ ...e, respondeu: false }));
  const porTelefone = new Map<string, typeof marcados>();
  for (const e of [...marcados].sort((a, b) => a.sent_at.localeCompare(b.sent_at))) {
    const chave = chaveTelefone(e.phone_number);
    const lista = porTelefone.get(chave);
    if (lista) lista.push(e);
    else porTelefone.set(chave, [e]);
  }

  for (const m of recebidas) {
    const lista = porTelefone.get(chaveTelefone(m.phone)) ?? [];
    const quando = new Date(m.created_at).getTime();
    for (let i = lista.length - 1; i >= 0; i--) {
      if (new Date(lista[i].sent_at).getTime() < quando) {
        lista[i].respondeu = true;
        break;
      }
    }
  }
  return marcados;
}

const ENVIADOS = ["sent", "delivered", "read"];

/**
 * Teste A/B: quantos receberam e quantos responderam a cada versão da mensagem
 * (as escolhas do spintax que o envio grava em variation_indices). Maior taxa primeiro.
 */
export function respostasPorVariacao(
  envios: { id: string; status: string; variation_indices?: number[] | null }[],
  responderam: Set<string>,
) {
  const grupos = new Map<string, { indices: number[]; enviados: number; responderam: number }>();
  for (const e of envios) {
    if (!ENVIADOS.includes(e.status) || !e.variation_indices?.length) continue;
    const chave = e.variation_indices.map((i) => i + 1).join("·");
    const g = grupos.get(chave) ?? { indices: e.variation_indices, enviados: 0, responderam: 0 };
    g.enviados++;
    if (responderam.has(e.id)) g.responderam++;
    grupos.set(chave, g);
  }
  return [...grupos.entries()]
    .map(([chave, g]) => ({ chave, ...g, taxa: g.responderam / g.enviados }))
    .sort((a, b) => b.taxa - a.taxa || b.enviados - a.enviados);
}
