// Quem pode chamar as edge functions.
//
// O verify_jwt está desligado no projeto e nenhuma function conferia o chamador:
// qualquer pessoa na internet disparava mensagens pelo número do cliente e
// gastava os créditos de IA. Agora cada function declara quem aceita.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
import { CHAVE_CRON, lerSegredoOuNulo } from "./secrets.ts";

const env = (chave: string): string | undefined => Deno.env.get(chave);

/**
 * servico   — outra edge function (cliente criado com a service role)
 * agendador — o pg_cron, com o segredo `cron:secret` do Vault no x-cron-secret
 * usuario   — sessão válida de quem tem perfil (admin ou convidado que entrou)
 * admin     — sessão válida de quem tem perfil e papel admin (configurar canais)
 */
export type Chamador = "servico" | "agendador" | "usuario" | "admin";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
};

export function iguais(a: string, b: string): boolean {
  const h = (v: string) => createHash("sha256").update(v, "utf8").digest();
  return timingSafeEqual(h(a), h(b));
}

export function negar(status: number, motivo: string): Response {
  return new Response(JSON.stringify({ success: false, error: motivo }), { status, headers: cors });
}

/** Devolve uma Response de recusa, ou null quando o chamador é aceito. */
export async function autorizar(req: Request, aceita: Chamador[]): Promise<Response | null> {
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const apikey = req.headers.get("apikey") ?? "";

  if (aceita.includes("servico") && serviceKey &&
      ((bearer && iguais(bearer, serviceKey)) || (apikey && iguais(apikey, serviceKey)))) {
    return null;
  }

  const segredoCron = req.headers.get("x-cron-secret");
  if (aceita.includes("agendador") && segredoCron) {
    const esperado = await lerSegredoOuNulo(CHAVE_CRON);
    return esperado && iguais(segredoCron, esperado) ? null : negar(401, "Não autorizado");
  }

  const aceitaSessao = aceita.includes("usuario") || aceita.includes("admin");
  if (!aceitaSessao || !bearer) return negar(401, "Não autorizado");

  const url = env("SUPABASE_URL")!;
  const anonKey = env("SUPABASE_ANON_KEY") ?? env("SUPABASE_PUBLISHABLE_KEY")!;
  const comUsuario = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${bearer}` } },
  });
  const { data } = await comUsuario.auth.getUser();
  if (!data?.user) return negar(401, "Não autenticado");

  // O mesmo critério da RLS: sem perfil (sem convite aceito), nada.
  const admin = createClient(url, serviceKey);
  const { data: perfil } = await admin.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
  if (!perfil) return negar(403, "Acesso apenas por convite");
  if (aceita.includes("usuario")) return null;

  const { data: papel } = await admin.from("user_roles").select("role")
    .eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
  return papel ? null : negar(403, "Apenas o administrador pode fazer isto");
}

/**
 * Mantém viva uma chamada disparada sem await depois que a resposta sai —
 * sem isto o runtime pode encerrar antes de o pedido chegar ao destino.
 */
export function emSegundoPlano(promessa: Promise<unknown>): void {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(promessa);
}
