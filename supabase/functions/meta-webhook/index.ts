import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHmac } from "node:crypto";
import { CHAVE_APP_SECRET, CHAVE_VERIFY_TOKEN, lerSegredoOuNulo } from "../_shared/secrets.ts";
import { iguais } from "../_shared/auth.ts";
import { processarMensagemRecebida, processarStatusEntrega } from "../_shared/inbound.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // ── GET: Meta Webhook Verification ──
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    // Só lê: o token nasce quando o admin abre Canais (RPC meta_webhook_verify_token).
    // Antes, o primeiro visitante a chamar o GET gravava o segredo no Vault.
    const verifyToken = await lerSegredoOuNulo(CHAVE_VERIFY_TOKEN);

    if (mode === "subscribe" && verifyToken && token && iguais(token, verifyToken)) {
      console.log("[meta-webhook] Verification successful");
      return new Response(challenge || "", { status: 200 });
    }

    console.log("[meta-webhook] Verification failed");
    return new Response("Forbidden", { status: 403 });
  }

  // ── POST: Process incoming messages ──
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    // Só a Meta conhece o App Secret. Sem esta prova, qualquer um forjava
    // "mensagens recebidas" e fazia os fluxos dispararem para números quaisquer.
    const bruto = await req.text();
    const appSecret = await lerSegredoOuNulo(CHAVE_APP_SECRET);
    if (!appSecret) {
      console.error("[meta-webhook] App Secret não configurado (Canais → Configurações): evento recusado");
      return new Response("App Secret não configurado", { status: 401 });
    }
    const esperado = `sha256=${createHmac("sha256", appSecret).update(bruto, "utf8").digest("hex")}`;
    if (!iguais(req.headers.get("x-hub-signature-256") ?? "", esperado)) {
      console.warn("[meta-webhook] Assinatura inválida: evento recusado");
      return new Response("Assinatura inválida", { status: 401 });
    }

    const body = JSON.parse(bruto);
    console.log(`[meta-webhook] Received event: ${JSON.stringify(body).substring(0, 500)}`);

    // Meta sends: { object: "whatsapp_business_account", entry: [...] }
    if (body.object !== "whatsapp_business_account") {
      return new Response(JSON.stringify({ ok: true, skipped: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const results: string[] = [];

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== "messages") continue;

        const value = change.value || {};
        const phoneNumberId = value.metadata?.phone_number_id || "";
        const messages = value.messages || [];

        // ── STATUS DE ENTREGA dos envios de campanha ──
        for (const st of value.statuses || []) {
          if (!st.id) continue;
          const erro = st.errors?.[0];
          await processarStatusEntrega(supabase, {
            messageId: st.id,
            status: st.status,
            erro: erro ? `Meta ${erro.code}: ${erro.title || erro.message}` : null,
          });
        }

        for (const msg of messages) {
          const phone = msg.from; // sender phone (E.164 without +)
          const messageId = msg.id;
          if (!phone || !messageId) continue;

          // ── EXTRACT TEXT CONTENT ──
          let textContent = "";
          if (msg.type === "text") {
            textContent = msg.text?.body || "";
          } else if (msg.type === "image") {
            textContent = msg.image?.caption || "";
          } else if (msg.type === "video") {
            textContent = msg.video?.caption || "";
          } else if (msg.type === "document") {
            textContent = msg.document?.caption || "";
          } else if (msg.type === "button") {
            textContent = msg.button?.text || "";
          } else if (msg.type === "interactive") {
            textContent = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "";
          }

          // ── RESOLVE INSTANCE (by phone_number_id) ──
          let resolvedInstanceId: string | null = null;
          let webhookDesligado = false;
          if (phoneNumberId) {
            const { data: conn } = await supabase
              .from("meta_connections")
              .select("id")
              .eq("phone_number_id", phoneNumberId)
              .eq("is_active", true)
              .limit(1)
              .maybeSingle();

            if (conn) {
              const { data: inst } = await supabase
                .from("whatsapp_instances")
                .select("id, metadata")
                .eq("meta_connection_id", conn.id)
                .limit(1)
                .maybeSingle();
              resolvedInstanceId = inst?.id || null;
              webhookDesligado = (inst?.metadata as Record<string, unknown> | null)?.webhook_enabled === false;
            }
          }

          // Interruptor "Webhook ativo" do canal: desligado, a mensagem não é
          // gravada nem dispara fluxo (os status de entrega continuam valendo).
          if (webhookDesligado) continue;

          results.push(...await processarMensagemRecebida(supabase, {
            phone,
            messageId,
            texto: textContent,
            instanceId: resolvedInstanceId,
            origem: "meta_webhook",
          }));
        }
      }
    }

    return new Response(
      JSON.stringify({ ok: true, processed: results.length, ids: results }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("[meta-webhook] Error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Erro inesperado" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
