// Canal de WhatsApp pela Zernio: guardar a chave, conectar o número (login da
// Meta numa janela da Zernio), sincronizar as contas e desconectar.
// Baseado em MindOpsTeam/remix-of-remix-nina-zernio-99 (zernio-connect), com a
// chave e o segredo do webhook no Vault em vez de colunas de tabela.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar } from "../_shared/auth.ts";
import {
  CHAVE_ZERNIO_API, CHAVE_ZERNIO_WEBHOOK, gravarSegredo, lerSegredoOuNulo,
} from "../_shared/secrets.ts";
import { erroZernio, zernioFetch } from "../_shared/zernio.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const EVENTOS_WEBHOOK = [
  "message.received",
  "message.delivered",
  "message.read",
  "message.failed",
  "account.connected",
  "account.disconnected",
  "whatsapp.template.status_updated",
];

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function hexAleatorio(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function lerConfig(admin: SupabaseClient, chave: string): Promise<string | null> {
  const { data } = await admin.from("app_settings").select("value").eq("key", chave).maybeSingle();
  return data?.value ?? null;
}

async function gravarConfig(admin: SupabaseClient, chave: string, valor: string) {
  const { error } = await admin.from("app_settings")
    .upsert({ key: chave, value: valor, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

// Respostas da Zernio: só o que se lê aqui.
type Webhook = { _id?: string; id?: string; url?: string; events?: string[]; isActive?: boolean };
type Perfil = { _id?: string; isDefault?: boolean };
type ContaZernio = {
  id?: string; _id?: string; accountId?: string; platform?: string;
  verifiedName?: string; displayName?: string; name?: string; username?: string; phoneNumber?: string;
  isActive?: boolean; profileId?: string; qualityRating?: string;
  // Na API atual os dados do número de WhatsApp vêm aqui dentro, não na raiz.
  metadata?: { verifiedName?: string; displayPhoneNumber?: string; qualityRating?: string };
};

/**
 * Garante um webhook na conta Zernio apontando para ESTE projeto, com todos os
 * eventos e com o segredo que está no Vault. A conta Zernio pode ser
 * reaproveitada entre instalações (remix): sem isto, as mensagens chegariam em
 * outro projeto.
 */
async function garantirWebhook(admin: SupabaseClient, apiKey: string, supabaseUrl: string) {
  const nossaUrl = `${supabaseUrl}/functions/v1/zernio-webhook`;
  // A lista vem em `webhooks`, em `data` ou é o próprio webhook.
  const lista = await zernioFetch<Webhook & { webhooks?: Webhook[]; data?: Webhook[] }>(apiKey, "/webhooks/settings");
  const brutos = lista.data?.webhooks ?? lista.data?.data ?? lista.data ?? [];
  const webhooks: Webhook[] = Array.isArray(brutos) ? brutos : [brutos].filter(Boolean);
  const nosso = webhooks.find((w) => (w?.url ?? "") === nossaUrl);

  const idGuardado = await lerConfig(admin, "zernio_webhook_id");
  const segredo = await lerSegredoOuNulo(CHAVE_ZERNIO_WEBHOOK);
  const eventosOk = (w: Webhook) => EVENTOS_WEBHOOK.every((e) => (w?.events ?? []).includes(e));
  if (nosso && segredo && idGuardado === (nosso._id ?? nosso.id) && eventosOk(nosso) && nosso.isActive !== false) {
    return { ok: true as const };
  }

  // Estado divergente: remove o nosso antigo e recria com segredo novo.
  const antigo = nosso?._id ?? nosso?.id ?? null;
  if (antigo) await zernioFetch(apiKey, `/webhooks/settings?webhookId=${encodeURIComponent(antigo)}`, { method: "DELETE" });

  const novoSegredo = hexAleatorio(32);
  const criado = await zernioFetch<{ webhook?: { _id?: string }; data?: { _id?: string }; _id?: string }>(apiKey, "/webhooks/settings", {
    method: "POST",
    body: JSON.stringify({ name: "Disparo WhatsApp", url: nossaUrl, secret: novoSegredo, events: EVENTOS_WEBHOOK, isActive: true }),
  });
  const webhookId = criado.data?.webhook?._id ?? criado.data?.data?._id ?? criado.data?._id ?? null;
  if (!criado.ok || !webhookId) return { ok: false as const, erro: criado.data };

  await gravarSegredo(CHAVE_ZERNIO_WEBHOOK, novoSegredo, { label: "Segredo do webhook da Zernio" });
  await gravarConfig(admin, "zernio_webhook_id", String(webhookId));
  return { ok: true as const };
}

/** Webhooks message.* exigem o Inbox da Zernio: sem ele a conexão não funciona. */
function erroDePlano(detalhes: unknown): boolean {
  const d = detalhes as { error?: unknown; code?: unknown } | null;
  const msg = String(d?.error ?? "");
  return d?.code === "feature_not_available" || msg.includes("Inbox access");
}

const MSG_PLANO =
  'Sua conta Zernio precisa do plano usage-based — é o que inclui WhatsApp e o Inbox. Troque em zernio.com/dashboard/billing ("Switch to usage-based pricing") e tente de novo.';

/** Contas de WhatsApp da Zernio viram canais (whatsapp_instances, provider_type 'zernio'). */
async function sincronizarContas(admin: SupabaseClient, apiKey: string) {
  const res = await zernioFetch<{ accounts?: ContaZernio[]; data?: ContaZernio[] }>(apiKey, "/accounts");
  if (!res.ok) throw new Error(`Falha ao listar contas na Zernio (HTTP ${res.status})`);
  const contas = (res.data?.accounts ?? res.data?.data ?? [])
    .filter((a) => String(a.platform ?? "").toLowerCase() === "whatsapp");

  for (const a of contas) {
    const accountId = String(a.id ?? a._id ?? a.accountId ?? "");
    if (!accountId) continue;
    const linha = {
      name: a.metadata?.verifiedName ?? a.verifiedName ?? a.displayName ?? a.name ?? a.username ?? "WhatsApp (Zernio)",
      phone_number: a.metadata?.displayPhoneNumber ?? a.phoneNumber ?? a.username ?? null,
      status: a.isActive === false ? "disconnected" : "connected",
      is_active: true,
      metadata: { zernio: { accountId, profileId: a.profileId ?? null, qualityRating: a.metadata?.qualityRating ?? a.qualityRating ?? null } },
      updated_at: new Date().toISOString(),
    };
    const { data: existente } = await admin.from("whatsapp_instances").select("id")
      .eq("provider_type", "zernio").eq("instance_id_external", accountId).maybeSingle();
    const { error } = existente
      ? await admin.from("whatsapp_instances").update(linha).eq("id", existente.id)
      : await admin.from("whatsapp_instances").insert({
          ...linha,
          instance_name: `zernio-${accountId}`,
          provider_type: "zernio",
          instance_id_external: accountId,
        });
    // Em português para o motivo chegar à tela (erro cru do banco vira "tente de novo").
    if (error) throw new Error(`Não foi possível gravar o número da Zernio no banco: ${error.message}`);
  }
  return contas.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const negado = await autorizar(req, ["admin"]);
  if (negado) return negado;

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const corpo = await req.json();
    const acao = String(corpo.action ?? "");

    // status não exige chave: é como a tela descobre se ela existe.
    if (acao === "status") {
      return json({
        success: true,
        hasKey: !!(await lerSegredoOuNulo(CHAVE_ZERNIO_API)),
        webhookConfigured: !!(await lerConfig(admin, "zernio_webhook_id")),
      });
    }

    if (acao === "save_key") {
      const apiKey = String(corpo.apiKey ?? "").trim();
      if (!apiKey) return json({ error: "Cole a chave da API da Zernio" }, 400);
      const teste = await zernioFetch<{ profiles?: Perfil[]; data?: Perfil[] }>(apiKey, "/profiles");
      if (!teste.ok) return json({ error: `Chave recusada pela Zernio (HTTP ${teste.status})` }, 400);

      // Um profile agrupa as contas conectadas; usa o padrão ou cria um.
      const perfis = teste.data?.profiles ?? teste.data?.data ?? [];
      let profileId = perfis.find((p) => p.isDefault)?._id ?? perfis[0]?._id ?? null;
      if (!profileId) {
        const criado = await zernioFetch<{ profile?: { _id?: string }; _id?: string; id?: string }>(apiKey, "/profiles", {
          method: "POST",
          body: JSON.stringify({ name: "Disparo WhatsApp" }),
        });
        profileId = criado.data?.profile?._id ?? criado.data?._id ?? criado.data?.id ?? null;
      }
      if (!profileId) return json({ error: "Não foi possível obter ou criar um profile na Zernio" }, 500);

      await gravarSegredo(CHAVE_ZERNIO_API, apiKey, { label: "API key da Zernio" });
      await gravarConfig(admin, "zernio_profile_id", String(profileId));
      return json({ success: true });
    }

    // Demais ações exigem a chave guardada — e ela pode ter sido revogada na Zernio.
    const apiKey = await lerSegredoOuNulo(CHAVE_ZERNIO_API);
    if (!apiKey) return json({ error: "Salve a chave da API da Zernio primeiro" }, 400);
    const teste = await zernioFetch(apiKey, "/profiles");
    if (teste.status === 401 || teste.status === 403) {
      return json({ error: "A chave da Zernio guardada foi recusada. Gere uma nova em zernio.com e salve de novo." }, 400);
    }

    if (acao === "connect") {
      const redirectUrl = String(corpo.redirectUrl ?? "");
      if (!/^https?:\/\//.test(redirectUrl)) return json({ error: "redirectUrl inválida" }, 400);

      const webhook = await garantirWebhook(admin, apiKey, supabaseUrl);
      if (!webhook.ok) {
        if (erroDePlano(webhook.erro)) return json({ error: MSG_PLANO }, 400);
        return json({ error: "Falha ao registrar o webhook na Zernio", details: webhook.erro }, 500);
      }

      const params = new URLSearchParams({
        profileId: (await lerConfig(admin, "zernio_profile_id")) ?? "",
        redirect_url: redirectUrl,
        redirectUrl,
      });
      const conexao = await zernioFetch<{ authUrl?: string; url?: string }>(apiKey, `/connect/whatsapp?${params.toString()}`);
      const authUrl = conexao.data?.authUrl ?? conexao.data?.url ?? null;
      if (!conexao.ok || !authUrl) {
        return json({ error: erroZernio(conexao.data, "Falha ao gerar o link de conexão") }, 500);
      }
      return json({ success: true, authUrl });
    }

    if (acao === "sync") {
      const webhook = await garantirWebhook(admin, apiKey, supabaseUrl);
      if (!webhook.ok && erroDePlano(webhook.erro)) return json({ error: MSG_PLANO }, 400);
      const total = await sincronizarContas(admin, apiKey);
      return json({ success: true, total, webhookOk: webhook.ok });
    }

    if (acao === "disconnect") {
      const instanceId = String(corpo.instanceId ?? "");
      const { data: canal } = await admin.from("whatsapp_instances").select("id, instance_id_external")
        .eq("id", instanceId).eq("provider_type", "zernio").maybeSingle();
      if (!canal) return json({ error: "Canal Zernio não encontrado" }, 404);

      const res = await zernioFetch(apiKey, `/accounts/${canal.instance_id_external}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        return json({ error: erroZernio(res.data, `Falha ao desconectar na Zernio (HTTP ${res.status})`) }, 500);
      }
      const { error } = await admin.from("whatsapp_instances")
        .update({ is_active: false, status: "disconnected", updated_at: new Date().toISOString() })
        .eq("id", canal.id);
      if (error) throw new Error(error.message);
      return json({ success: true });
    }

    return json({ error: `Ação desconhecida: ${acao}` }, 400);
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Erro inesperado";
    console.error("[zernio-connect]", mensagem);
    return json({ error: mensagem }, 500);
  }
});
