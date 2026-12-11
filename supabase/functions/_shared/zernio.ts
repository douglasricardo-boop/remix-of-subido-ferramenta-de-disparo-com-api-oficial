// Cliente da Zernio — API unificada por cima da API Oficial do WhatsApp.
// Baseado em MindOpsTeam/remix-of-remix-nina-zernio-99, com a chave no Vault
// (lá ficava em coluna de tabela).

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CHAVE_ZERNIO_API, lerSegredo } from "./secrets.ts";

export const ZERNIO_BASE = "https://zernio.com/api/v1";

/** `T` é o formato que quem chama espera da rota; nada aqui confere. */
export async function zernioFetch<T = unknown>(apiKey: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${ZERNIO_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  const texto = await res.text();
  let data: unknown = null;
  try { data = texto ? JSON.parse(texto) : null; } catch { data = { raw: texto }; }
  return { ok: res.ok, status: res.status, data: data as T | null };
}

export const chaveZernio = (): Promise<string> => lerSegredo(CHAVE_ZERNIO_API);

export function erroZernio(data: unknown, padrao: string): string {
  const d = data as { error?: { message?: unknown }; message?: unknown } | null;
  return String(d?.error?.message ?? d?.error ?? d?.message ?? padrao);
}

/**
 * A Zernio só aceita texto livre dentro de uma conversa já aberta
 * (POST /inbox/conversations/{id}/messages). O id nasce quando mandamos um
 * template ou quando o contato escreve; guardamos por conta + telefone.
 */
export async function guardarConversa(supabase: SupabaseClient, accountId: string | null, phone: string | null, conversationId: string | null) {
  if (!accountId || !phone || !conversationId) return;
  await supabase.from("zernio_conversas").upsert({
    account_id: accountId,
    phone: phone.replace(/\D/g, ""),
    conversation_id: conversationId,
    updated_at: new Date().toISOString(),
  });
}
