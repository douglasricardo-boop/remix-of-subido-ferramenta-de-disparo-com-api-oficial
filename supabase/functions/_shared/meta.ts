// Versão única da Graph API: as functions usavam v21 e v22 misturadas.
export const GRAPH_API_VERSION = "v22.0";
export const GRAPH_API = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

/**
 * Motivo de um envio que falhou na send-meta-message. Em resposta não-2xx o supabase-js só diz
 * "Edge Function returned a non-2xx status code"; o erro da Meta ou da Zernio vem no corpo.
 */
export async function motivoDoEnvio(erro: { message: string; context?: unknown }): Promise<string> {
  const corpo = erro.context instanceof Response
    ? await erro.context.clone().json().catch(() => null) as { error?: unknown } | null
    : null;
  return typeof corpo?.error === "string" && corpo.error ? corpo.error : erro.message;
}

export type TesteMeta =
  | { ok: true; phone_number: string; verified_name: string | null; quality_rating: string | null }
  | { ok: false; motivo: string };

type ErroGraph = { code?: number; message?: string };

// Só os campos que esta leitura usa.
type RespostaGraph = {
  error?: ErroGraph;
  data?: { id: string }[];
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
};

async function lerGraph(caminho: string, token: string): Promise<{ ok: boolean; dados: RespostaGraph }> {
  const res = await fetch(`${GRAPH_API}/${caminho}`, { headers: { Authorization: `Bearer ${token}` } });
  return { ok: res.ok, dados: await res.json().catch(() => ({})) };
}

function causa(erro: ErroGraph | undefined, padrao: string): string {
  const codigo = erro?.code ?? 0;
  if (codigo === 190) {
    return "Token inválido ou expirado. Gere o token permanente do usuário do sistema (o de teste vale 24 horas).";
  }
  if (codigo === 10 || (codigo >= 200 && codigo < 300)) {
    return "O token não tem permissão. Gere-o com whatsapp_business_messaging e whatsapp_business_management e atribua a conta do WhatsApp ao usuário do sistema.";
  }
  return `${padrao} (Meta: ${erro?.message ?? "erro desconhecido"})`;
}

/**
 * Só leitura na Meta: o número existe para este token e pertence a esta WABA.
 * Antes o canal nascia "Conectado" sem teste e tudo falhava na hora do disparo.
 */
export async function testarCredenciaisMeta(
  token: string, phoneNumberId: string, wabaId: string,
): Promise<TesteMeta> {
  const numero = await lerGraph(
    `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, token);
  if (!numero.ok) {
    return { ok: false, motivo: causa(numero.dados?.error, "Phone Number ID não encontrado para este token") };
  }

  const daWaba = await lerGraph(`${wabaId}/phone_numbers?fields=id&limit=100`, token);
  if (!daWaba.ok) {
    return { ok: false, motivo: causa(daWaba.dados?.error, "WABA ID não encontrado para este token") };
  }
  if (!(daWaba.dados?.data ?? []).some((n) => n.id === phoneNumberId)) {
    return { ok: false, motivo: "Este Phone Number ID não pertence a esta WABA. Confira os dois no WhatsApp Manager." };
  }

  return {
    ok: true,
    phone_number: numero.dados.display_phone_number ?? "",
    verified_name: numero.dados.verified_name ?? null,
    quality_rating: numero.dados.quality_rating ?? null,
  };
}
