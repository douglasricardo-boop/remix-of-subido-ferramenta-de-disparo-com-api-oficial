// Acesso centralizado aos segredos das Edge Functions.
//
// Antes: o access_token da API Oficial da Meta ficava em texto puro na coluna
// meta_connections.access_token, gravado pelo navegador e legível por qualquer
// visitante (as policies eram públicas). Agora vive em vault.secrets e só sai
// daqui, com a service role.

const env = (chave: string): string | undefined => Deno.env.get(chave);

/** Nomes dos segredos. Todo segredo novo entra aqui. */
export const chaveTokenDaConexao = (conexaoId: string) => `meta:${conexaoId}:access_token`;
export const CHAVE_VERIFY_TOKEN = "meta:webhook_verify_token";
export const CHAVE_APP_SECRET = "meta:app_secret"; // gravado por salvar_app_secret_meta()
export const CHAVE_CRON = "cron:secret"; // gerado por garantir_agendador()
export const CHAVE_ZERNIO_API = "zernio:api_key"; // colada pelo admin em Canais (zernio-connect)
export const CHAVE_ZERNIO_WEBHOOK = "zernio:webhook_secret"; // gerado ao registrar o webhook na Zernio
export const chaveDaIa = (provedor: "openai" | "anthropic") => `ia:${provedor}:api_key`; // salvar_chave_ia()
export const CHAVE_ELEVENLABS = "elevenlabs:api_key"; // salvar_chave_ia()
export const chaveTokenDoWebhookDoFluxo = (flowId: string) => `flow:${flowId}:webhook_token`; // flow_webhook_token()

function credenciaisDeServico(): { url: string; serviceRoleKey: string } {
  const url = env("SUPABASE_URL");
  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) throw new Error("service_role_indisponivel");
  return { url, serviceRoleKey };
}

async function chamarRpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { url, serviceRoleKey } = credenciaisDeServico();
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    const detalhe = await res.text();
    throw new Error(`rpc_${fn}_falhou: ${res.status} ${detalhe.slice(0, 200)}`);
  }
  return await res.json();
}

/** Lê um segredo do Vault. Lança se não existir — quem chama decide o erro. */
export async function lerSegredo(servico: string): Promise<string> {
  const valor = await chamarRpc("get_secret", { p_service: servico });
  if (typeof valor !== "string" || valor.length === 0) {
    throw new Error(`secret_not_found: ${servico}`);
  }
  return valor;
}

export async function lerSegredoOuNulo(servico: string): Promise<string | null> {
  try {
    return await lerSegredo(servico);
  } catch {
    return null;
  }
}

export async function gravarSegredo(
  servico: string,
  valor: string,
  opts: { label?: string; userId?: string } = {},
): Promise<void> {
  await chamarRpc("set_secret", {
    p_service: servico,
    p_value: valor,
    p_label: opts.label ?? null,
    p_user: opts.userId ?? null,
  });
}

export async function apagarSegredo(servico: string): Promise<void> {
  await chamarRpc("delete_secret", { p_service: servico });
}

/** Token de acesso da conexão com a Meta. */
export function tokenDaConexao(conexaoId: string): Promise<string> {
  return lerSegredo(chaveTokenDaConexao(conexaoId));
}
