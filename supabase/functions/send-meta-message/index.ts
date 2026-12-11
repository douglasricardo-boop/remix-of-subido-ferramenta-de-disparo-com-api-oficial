import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar } from "../_shared/auth.ts";
import { tokenDaConexao } from "../_shared/secrets.ts";
import { chaveZernio, erroZernio, guardarConversa, zernioFetch } from "../_shared/zernio.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

import { GRAPH_API } from "../_shared/meta.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const negado = await autorizar(req, ['servico']);
  if (negado) return negado;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    const {
      instance_id,
      meta_connection_id,
      phone_number,
      content,
      message_type = "text",
      media_url,
      file_name,
      template_name,
      template_language,
      template_variables,
      header_media,
    } = await req.json();

    if (!phone_number) throw new Error("phone_number is required");

    // Resolve Meta connection: via instance_id or direct meta_connection_id
    // O access_token não vive mais na tabela: vem do Vault, pelo id da conexão.
    let connection: { waba_id: string; phone_number_id: string };
    let conexaoId: string;

    if (meta_connection_id) {
      const { data: conn, error } = await supabase
        .from("meta_connections")
        .select("waba_id, phone_number_id")
        .eq("id", meta_connection_id)
        .eq("is_active", true)
        .single();
      if (error || !conn) throw new Error("Meta connection not found");
      connection = conn;
      conexaoId = meta_connection_id;
    } else if (instance_id) {
      // Look up instance → meta_connection (ou Zernio)
      const { data: instance, error } = await supabase
        .from("whatsapp_instances")
        .select("id, meta_connection_id, status, provider_type, instance_id_external")
        .eq("id", instance_id)
        .single();
      if (error || !instance) throw new Error("Instance not found");
      if (instance.provider_type === "zernio") {
        return await enviarPelaZernio(supabase, instance.instance_id_external, {
          phone: phone_number.replace(/\D/g, ""), content, message_type, media_url, file_name,
          template_name, template_language, template_variables, header_media,
        });
      }
      if (!instance.meta_connection_id) throw new Error("Instance has no Meta connection linked");

      const { data: conn, error: connErr } = await supabase
        .from("meta_connections")
        .select("waba_id, phone_number_id")
        .eq("id", instance.meta_connection_id)
        .eq("is_active", true)
        .single();
      if (connErr || !conn) throw new Error("Meta connection not found for instance");
      connection = conn;
      conexaoId = instance.meta_connection_id;
    } else {
      throw new Error("instance_id or meta_connection_id is required");
    }

    if (!connection.phone_number_id) {
      throw new Error("Phone Number ID not configured in Meta connection");
    }

    const accessToken = await tokenDaConexao(conexaoId);

    const cleanPhone = phone_number.replace(/\D/g, "");
    let metaPayload: Record<string, unknown>;

    // Build payload based on message_type
    if (message_type === "template" && template_name) {
      // Template message (works outside 24h window)
      const templateObj: Record<string, unknown> = {
        name: template_name,
        language: { code: template_language || "pt_BR" },
      };

      const components: Record<string, unknown>[] = [];
      const vars = template_variables || {};

      // Media header
      if (header_media?.type && header_media?.url) {
        const mediaType = header_media.type.toLowerCase();
        const param: Record<string, unknown> = { type: mediaType };
        if (mediaType === "image") param.image = { link: header_media.url };
        else if (mediaType === "video") param.video = { link: header_media.url };
        else if (mediaType === "document") param.document = { link: header_media.url };
        components.push({ type: "header", parameters: [param] });
      } else if (vars.header?.length > 0) {
        components.push({
          type: "header",
          parameters: vars.header.map((v: string) => ({ type: "text", text: v })),
        });
      }

      if (vars.body?.length > 0) {
        components.push({
          type: "body",
          parameters: vars.body.map((v: string) => ({ type: "text", text: v })),
        });
      }

      if (components.length > 0) templateObj.components = components;

      metaPayload = {
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "template",
        template: templateObj,
      };
    } else if (message_type === "image" && media_url) {
      metaPayload = {
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "image",
        image: { link: media_url, caption: content || "" },
      };
    } else if (message_type === "document" && media_url) {
      metaPayload = {
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "document",
        document: { link: media_url, caption: content || "", filename: file_name || "document" },
      };
    } else if (message_type === "audio" && media_url) {
      metaPayload = {
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "audio",
        audio: { link: media_url },
      };
    } else {
      // Default: text message (only works within 24h window)
      metaPayload = {
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "text",
        text: { body: content || "" },
      };
    }

    console.log(`[send-meta-message] Sending ${message_type} to ${cleanPhone}`);

    const metaResponse = await fetch(
      `${GRAPH_API}/${connection.phone_number_id}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metaPayload),
      }
    );

    const metaResult = await metaResponse.json();
    console.log(`[send-meta-message] Meta response: ${JSON.stringify(metaResult).substring(0, 500)}`);

    if (!metaResponse.ok) {
      const errorMsg = metaResult?.error?.message || "Unknown Meta API error";
      throw new Error(`Meta API error (${metaResponse.status}): ${errorMsg}`);
    }

    const messageId = metaResult?.messages?.[0]?.id || null;

    return new Response(
      JSON.stringify({ success: true, messageId, data: metaResult }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[send-meta-message] Error: ${message}`);
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

/**
 * Canal conectado pela Zernio. Template abre a conversa (POST /inbox/conversations);
 * texto e mídia só cabem numa conversa já aberta — a Meta só aceita mensagem
 * livre até 24h depois da última mensagem do contato.
 */
// Resposta de envio da Zernio: só o que se lê aqui.
type EnvioZernio = { messageId?: string; data?: { conversationId?: string; platformMessageId?: string; messageId?: string } };

async function enviarPelaZernio(supabase: SupabaseClient, accountId: string | null, m: {
  phone: string; content?: string; message_type: string; media_url?: string; file_name?: string;
  template_name?: string; template_language?: string; template_variables?: Record<string, string[]>;
  header_media?: { type?: string; url?: string };
}): Promise<Response> {
  if (!accountId) throw new Error("Canal Zernio sem conta vinculada");
  const apiKey = await chaveZernio();

  let resultado;
  if (m.message_type === "template" && m.template_name) {
    // shortcut: a documentação da Zernio não mostra o formato da mídia de
    // cabeçalho (headerMedia); bloqueado até confirmar com uma conta real.
    if (m.header_media?.type) {
      throw new Error("Template com mídia no cabeçalho ainda não é enviado pela Zernio");
    }
    // Ordem exigida pela Zernio: variáveis do cabeçalho de texto, depois as do corpo.
    const vars = m.template_variables || {};
    resultado = await zernioFetch<EnvioZernio>(apiKey, "/inbox/conversations", {
      method: "POST",
      body: JSON.stringify({
        accountId,
        participantId: m.phone,
        templateName: m.template_name,
        templateLanguage: m.template_language || "pt_BR",
        templateParams: [...(vars.header || []), ...(vars.body || [])],
      }),
    });
    if (resultado.ok) {
      await guardarConversa(supabase, accountId, m.phone, resultado.data?.data?.conversationId ?? null);
    }
  } else {
    const { data: conversa } = await supabase.from("zernio_conversas").select("conversation_id")
      .eq("account_id", accountId).eq("phone", m.phone).maybeSingle();
    if (!conversa) {
      throw new Error("Sem conversa aberta com este contato na Zernio: fora da janela de 24h, envie um template");
    }
    const corpo: Record<string, unknown> = { accountId };
    if (["image", "document", "audio"].includes(m.message_type) && m.media_url) {
      corpo.attachmentUrl = m.media_url;
      corpo.attachmentType = m.message_type === "document" ? "file" : m.message_type;
      if (m.message_type === "document") corpo.attachmentName = m.file_name || "documento";
      if (m.content && m.message_type !== "audio") corpo.message = m.content;
    } else {
      corpo.message = m.content || "";
    }
    resultado = await zernioFetch<EnvioZernio>(apiKey, `/inbox/conversations/${conversa.conversation_id}/messages`, {
      method: "POST",
      body: JSON.stringify(corpo),
    });
  }

  if (!resultado.ok) {
    throw new Error(`Zernio (${resultado.status}): ${erroZernio(resultado.data, "falha no envio")}`);
  }
  // A Zernio devolve o wamid em messageId: é com ele que os status de entrega casam.
  const messageId = resultado.data?.data?.platformMessageId ?? resultado.data?.data?.messageId ?? resultado.data?.messageId ?? null;
  return new Response(
    JSON.stringify({ success: true, messageId, data: resultado.data }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}
