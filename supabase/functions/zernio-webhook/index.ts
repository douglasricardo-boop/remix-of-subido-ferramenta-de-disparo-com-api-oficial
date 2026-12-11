// Eventos da Zernio: mensagens recebidas, status de entrega, status de
// template e conexão/desconexão de conta. Ao conectar um número pela Zernio,
// ela assume o webhook da WABA — os eventos param de chegar no meta-webhook e
// passam a chegar aqui. A regra de negócio é a mesma (_shared/inbound.ts).
// Formato dos eventos conferido em MindOpsTeam/remix-of-remix-nina-zernio-99.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHmac } from "node:crypto";
import { iguais } from "../_shared/auth.ts";
import { processarMensagemRecebida, processarStatusEntrega } from "../_shared/inbound.ts";
import { CHAVE_ZERNIO_WEBHOOK, lerSegredoOuNulo } from "../_shared/secrets.ts";
import { guardarConversa } from "../_shared/zernio.ts";

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    // HMAC-SHA256 do corpo bruto, em hex, com o segredo que mandamos ao registrar o webhook.
    const bruto = await req.text();
    const segredo = await lerSegredoOuNulo(CHAVE_ZERNIO_WEBHOOK);
    if (!segredo) {
      console.error("[zernio-webhook] Webhook ainda não registrado (Canais → Zernio): evento recusado");
      return resposta({ error: "Webhook não configurado" }, 401);
    }
    const assinatura = (req.headers.get("x-zernio-signature") ?? req.headers.get("x-late-signature") ?? "").toLowerCase();
    const esperado = createHmac("sha256", segredo).update(bruto, "utf8").digest("hex");
    if (!assinatura || !iguais(assinatura, esperado)) {
      console.warn("[zernio-webhook] Assinatura inválida: evento recusado");
      return resposta({ error: "Assinatura inválida" }, 401);
    }

    const payload = JSON.parse(bruto);
    const evento = String(payload.event ?? "");
    const conta = payload.account ?? {};
    const accountId = conta.id ?? conta.accountId ?? payload.conversation?.accountId ?? null;
    console.log(`[zernio-webhook] ${evento} ${payload.id ?? ""}`);

    const canalDaConta = async (): Promise<string | null> => {
      if (!accountId) return null;
      const { data } = await supabase.from("whatsapp_instances").select("id")
        .eq("provider_type", "zernio").eq("instance_id_external", accountId).limit(1).maybeSingle();
      return data?.id ?? null;
    };

    if (evento === "message.received") {
      const msg = payload.message ?? {};
      const conversa = payload.conversation ?? {};
      // No WhatsApp o participantId da conversa é o telefone do contato (só dígitos).
      const phone = String(conversa.participantId ?? "").replace(/\D/g, "");
      const messageId = msg.platformMessageId ?? msg.id ?? null;
      if (!phone || !messageId) return resposta({ ok: true, skipped: true });

      await guardarConversa(supabase, accountId, phone, conversa.id ?? null);
      const texto = String(msg.text ?? msg.message ?? msg.content ?? "");
      const ids = await processarMensagemRecebida(supabase, {
        phone,
        messageId,
        texto,
        instanceId: await canalDaConta(),
        origem: "zernio_webhook",
      });
      return resposta({ ok: true, processed: ids.length, ids });
    }

    if (evento === "message.delivered" || evento === "message.read" || evento === "message.failed") {
      const msg = payload.message ?? {};
      // Guardamos no envio o wamid (platformMessageId); o id interno da Zernio fica de reserva.
      const ids = [msg.platformMessageId, msg.id].filter(Boolean) as string[];
      const erro = payload.error ?? msg.error ?? null;
      for (const messageId of ids) {
        await processarStatusEntrega(supabase, {
          messageId,
          status: evento.split(".")[1],
          erro: erro ? `WhatsApp ${erro.code ?? ""}: ${erro.title || erro.message || "falha"}` : null,
        });
      }
      return resposta({ ok: true });
    }

    if (evento === "whatsapp.template.status_updated") {
      const t = payload.template ?? {};
      const instanceId = await canalDaConta();
      if (t.name && t.status && instanceId) {
        await supabase.from("meta_templates")
          .update({ status: String(t.status).toUpperCase(), updated_at: new Date().toISOString() })
          .eq("instance_id", instanceId).eq("name", t.name);
      }
      return resposta({ ok: true });
    }

    if (evento === "account.connected" || evento === "account.disconnected") {
      const instanceId = await canalDaConta();
      if (instanceId) {
        await supabase.from("whatsapp_instances")
          .update({ status: evento === "account.connected" ? "connected" : "disconnected", updated_at: new Date().toISOString() })
          .eq("id", instanceId);
      }
      return resposta({ ok: true });
    }

    return resposta({ ok: true, ignored: evento });
  } catch (e) {
    // 500 faz a Zernio reenviar; a deduplicação por message_id evita processar duas vezes.
    console.error("[zernio-webhook] Erro:", e);
    return resposta({ error: e instanceof Error ? e.message : "Erro inesperado" }, 500);
  }
});
