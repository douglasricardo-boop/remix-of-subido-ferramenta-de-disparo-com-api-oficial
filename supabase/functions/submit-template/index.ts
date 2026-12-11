import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar } from "../_shared/auth.ts";
import { tokenDaConexao } from "../_shared/secrets.ts";
import { GRAPH_API } from "../_shared/meta.ts";
import { chaveZernio, erroZernio, zernioFetch } from "../_shared/zernio.ts";

// Resposta da Graph API ao criar/editar template: só o que se lê aqui.
type RespostaMeta = {
  id?: string;
  status?: string;
  error?: { code?: number; error_subcode?: number; message?: string; error_user_title?: string; error_user_msg?: string };
};

// Componentes como o wizard de templates manda.
type Botao = { type: string; text?: string; url?: string; phone_number?: string; example?: string; otp_type?: string };
type Componente =
  | { type: "HEADER"; format: string; text?: string; mediaUrl?: string }
  | { type: "BODY" | "FOOTER"; text: string }
  | { type: "BUTTONS"; buttons: Botao[] };
type Amostras = Record<string, string>;
type DadosDoTemplate = {
  name: string; category: string; language: string; components: Componente[];
  samples?: Amostras; labels?: unknown; validation_score?: unknown;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const negado = await autorizar(req, ['usuario']);
  if (negado) return negado;

  try {
    const { templateData, metaConnectionId, zernioInstanceId, isEdit, templateId, metaTemplateId } = await req.json();

    if (!templateData || (!metaConnectionId && !zernioInstanceId)) {
      return new Response(JSON.stringify({ error: "templateData e o canal (conexão Meta ou Zernio) são obrigatórios" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    if (zernioInstanceId) {
      return await submeterPelaZernio(supabase, zernioInstanceId, templateData, { isEdit, templateId, metaTemplateId });
    }

    // Fetch Meta connection credentials
    const { data: connection, error: connError } = await supabase
      .from("meta_connections")
      .select("*")
      .eq("id", metaConnectionId)
      .single();

    if (connError || !connection) {
      return new Response(JSON.stringify({ error: "Conexão Meta não encontrada" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // access_token saiu da tabela e vive no Vault.
    const access_token = await tokenDaConexao(metaConnectionId);
    const { waba_id, app_id } = connection;
    const { name, category, language, components, samples, labels, validation_score } = templateData;

    const metaComponents = await montarComponentes(components, samples, (url, formato) =>
      uploadMediaToMeta(url, formato, access_token, app_id));

    const metaPayload = {
      name,
      category,
      language,
      components: metaComponents,
    };

    // Submit to Meta API
    let metaResponse: Response;
    let metaResult: RespostaMeta;

    if (isEdit && metaTemplateId) {
      // Edit existing template
      metaResponse = await fetch(`${GRAPH_API}/${metaTemplateId}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          components: metaComponents,
          category,
        }),
      });
    } else {
      // Create new template
      metaResponse = await fetch(`${GRAPH_API}/${waba_id}/message_templates`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metaPayload),
      });
    }

    metaResult = await metaResponse.json();

    // Handle duplicate name error — retry with suffix
    if (
      !metaResponse.ok &&
      metaResult?.error?.code === 100 &&
      // 2388093: nome em uso; 2388024: nome já tem conteúdo neste idioma.
      [2388093, 2388024].includes(metaResult?.error?.error_subcode ?? 0)
    ) {
      const retryName = `${name}_v${Date.now().toString(36).slice(-4)}`;
      metaPayload.name = retryName;

      metaResponse = await fetch(`${GRAPH_API}/${waba_id}/message_templates`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metaPayload),
      });
      metaResult = await metaResponse.json();

      if (!metaResponse.ok) {
        return new Response(JSON.stringify({ error: mensagemMeta(metaResult, "Erro ao submeter template (retry)") }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else if (!metaResponse.ok) {
      console.error("Meta rejeitou o template:", JSON.stringify(metaResult?.error));
      return new Response(JSON.stringify({ error: mensagemMeta(metaResult, "Erro ao submeter template à Meta") }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const returnedMetaId = metaResult.id || metaTemplateId;

    // Save / update in meta_templates table
    let erroSalvar: { message: string } | null = null;
    if (isEdit && templateId) {
      ({ error: erroSalvar } = await supabase
        .from("meta_templates")
        .update({
          name: metaPayload.name || name,
          category,
          language,
          components,
          samples,
          labels,
          validation_score,
          meta_template_id: returnedMetaId,
          meta_connection_id: metaConnectionId,
          status: metaResult.status || "PENDING",
          updated_at: new Date().toISOString(),
        })
        .eq("id", templateId));
    } else {
      ({ error: erroSalvar } = await supabase.from("meta_templates").insert({
        name: metaPayload.name || name,
        category,
        language,
        components,
        samples,
        labels,
        validation_score,
        meta_template_id: returnedMetaId,
        meta_connection_id: metaConnectionId,
        status: metaResult.status || "PENDING",
      }));
    }

    // A Meta já aceitou: sem avisar, a pessoa reenviava e criava um segundo
    // template (o nome repetido ganha sufixo).
    if (erroSalvar) {
      console.error("[submit-template] Meta aceitou, mas não salvou aqui:", erroSalvar.message);
      return new Response(JSON.stringify({
        error: `A Meta recebeu o template (id ${returnedMetaId}), mas ele não foi salvo nesta plataforma: ${erroSalvar.message}. Não reenvie.`,
      }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(
      JSON.stringify({ success: true, metaTemplateId: returnedMetaId, status: metaResult.status }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("submit-template error:", err);
    return new Response(JSON.stringify({ error: (err instanceof Error ? err.message : String(err)) || "Erro interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

async function uploadMediaToMeta(
  mediaUrl: string,
  format: string,
  accessToken: string,
  appId: string | null
): Promise<string> {
  // A API de upload retomável da Meta abre a sessão no app, não na WABA.
  if (!appId) {
    throw new Error("Cadastre o App ID do app da Meta em Canais › ⋮ › Configurações para enviar template com mídia");
  }

  // Download the file
  const fileResponse = await fetch(mediaUrl);
  const fileBlob = await fileResponse.blob();

  const mimeMap: Record<string, string> = {
    IMAGE: "image/png",
    VIDEO: "video/mp4",
    DOCUMENT: "application/pdf",
  };
  // O tipo real do arquivo (um JPEG não é image/png); a tabela fica de reserva.
  const mime = fileBlob.type || mimeMap[format] || "application/octet-stream";

  // Create upload session
  const sessionRes = await fetch(
    `${GRAPH_API}/${appId}/uploads?file_type=${mime}&file_length=${fileBlob.size}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const sessionData = await sessionRes.json();

  if (!sessionData.id) {
    throw new Error("Falha ao criar sessão de upload na Meta");
  }

  // Upload file bytes
  const uploadRes = await fetch(
    `${GRAPH_API}/${sessionData.id}`,
    {
      method: "POST",
      headers: {
        Authorization: `OAuth ${accessToken}`,
        "Content-Type": mime,
        file_offset: "0",
      },
      body: fileBlob,
    }
  );
  const uploadData = await uploadRes.json();

  if (!uploadData.h) {
    throw new Error("Falha ao fazer upload do arquivo na Meta");
  }

  return uploadData.h;
}

/** Componentes no formato da Graph API — o mesmo que a Zernio recebe. */
async function montarComponentes(
  components: Componente[],
  samples: Amostras | undefined,
  enviarMidia: (url: string, formato: string) => Promise<string>,
): Promise<Record<string, unknown>[]> {
  const metaComponents: Record<string, unknown>[] = [];
  // O wizard guarda uma amostra por variável: { header_1, body_1, btn_0_1 }.
  const amostras = (prefixo: string, texto: string) =>
    [...texto.matchAll(/\{\{(\d+)\}\}/g)].map((m) => samples?.[`${prefixo}_${m[1]}`] ?? "");

  for (const comp of components) {
    if (comp.type === "HEADER") {
      if (["IMAGE", "VIDEO", "DOCUMENT"].includes(comp.format) && comp.mediaUrl) {
        // Upload media to Meta (get handle)
        const handle = await enviarMidia(comp.mediaUrl, comp.format);
        const example: Record<string, string[]> = {};
        if (comp.format === "IMAGE") example.header_handle = [handle];
        else if (comp.format === "VIDEO") example.header_handle = [handle];
        else if (comp.format === "DOCUMENT") example.header_handle = [handle];

        metaComponents.push({
          type: "HEADER",
          format: comp.format,
          example: { header_handle: [handle] },
        });
      } else if (comp.format === "TEXT" && comp.text) {
        const headerComp: Record<string, unknown> = { type: "HEADER", format: "TEXT", text: comp.text };
        const headerVars = amostras("header", comp.text);
        if (headerVars.length) headerComp.example = { header_text: headerVars };
        metaComponents.push(headerComp);
      } else if (comp.format === "LOCATION") {
        metaComponents.push({ type: "HEADER", format: "LOCATION" });
      }
    } else if (comp.type === "BODY") {
      const bodyComp: Record<string, unknown> = { type: "BODY", text: comp.text };
      const bodyVars = amostras("body", comp.text);
      if (bodyVars.length) bodyComp.example = { body_text: [bodyVars] };
      metaComponents.push(bodyComp);
    } else if (comp.type === "FOOTER") {
      metaComponents.push({ type: "FOOTER", text: comp.text });
    } else if (comp.type === "BUTTONS") {
      const buttons = comp.buttons.map((btn, i: number) => {
        const metaBtn: Record<string, unknown> = { type: btn.type, text: btn.text };
        if (btn.type === "URL") {
          metaBtn.url = btn.url;
          // A Meta pede o link de exemplo inteiro, não só o valor da variável.
          if (btn.url?.includes("{{1}}")) metaBtn.example = [btn.url.replace("{{1}}", samples?.[`btn_${i}_1`] ?? "")];
        } else if (btn.type === "PHONE_NUMBER") {
          metaBtn.phone_number = btn.phone_number;
        } else if (btn.type === "COPY_CODE") {
          metaBtn.example = btn.example || "CODE123";
        } else if (btn.type === "OTP") {
          metaBtn.otp_type = btn.otp_type || "COPY_CODE";
        }
        return metaBtn;
      });
      metaComponents.push({ type: "BUTTONS", buttons });
    }
  }
  return metaComponents;
}

type TemplateZernio = { id?: string; name?: string; status?: string };
// No erro a Zernio manda `param` (campo com problema) e, se foi a Meta, `platformError`.
type RespostaZernio = { template?: TemplateZernio; param?: string; platformError?: { error_user_msg?: string } };

/** Canal conectado pela Zernio: o template é criado na WABA dele pela Zernio. */
async function submeterPelaZernio(
  supabase: SupabaseClient,
  instanceId: string,
  templateData: DadosDoTemplate,
  opts: { isEdit?: boolean; templateId?: string | null; metaTemplateId?: string | null },
): Promise<Response> {
  const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

  const { data: canal } = await supabase.from("whatsapp_instances").select("instance_id_external")
    .eq("id", instanceId).eq("provider_type", "zernio").maybeSingle();
  if (!canal?.instance_id_external) return responder({ error: "Canal Zernio não encontrado" }, 404);

  // A documentação da Zernio não cobre edição de template já enviado.
  if (opts.isEdit && opts.metaTemplateId) {
    return responder({ error: "Template já enviado não pode ser editado pela Zernio: crie um novo com outro nome." }, 400);
  }

  const { name, category, language, components, samples, labels, validation_score } = templateData;
  const temMidia = (components || []).some((c) => c.type === "HEADER" && ["IMAGE", "VIDEO", "DOCUMENT"].includes(c.format));
  if (temMidia) {
    // shortcut: a documentação da Zernio não mostra como subir a mídia de
    // exemplo do cabeçalho; liberar quando confirmar com uma conta real.
    return responder({ error: "Template com imagem, vídeo ou documento no cabeçalho ainda não pode ser criado pela Zernio." }, 400);
  }

  const metaComponents = await montarComponentes(components, samples, () => {
    throw new Error("mídia de cabeçalho não suportada pela Zernio");
  });
  const resultado = await zernioFetch<RespostaZernio>(await chaveZernio(), "/whatsapp/templates", {
    method: "POST",
    // A Zernio documenta type/format/otp_type em minúsculas ("body", "url") e valida a lista;
    // o wizard usa as maiúsculas da Meta.
    body: JSON.stringify(
      { accountId: canal.instance_id_external, name, category, language, components: metaComponents },
      (chave, valor) => ["type", "format", "otp_type"].includes(chave) && typeof valor === "string" ? valor.toLowerCase() : valor,
    ),
  });
  if (!resultado.ok) {
    // O motivo vem em inglês: sem a frase em português a tela mostra só "tente de novo".
    console.error("[submit-template] Zernio recusou o template:", resultado.status, JSON.stringify(resultado.data));
    const d = resultado.data;
    const motivo = d?.platformError?.error_user_msg || erroZernio(d, `erro ${resultado.status}`);
    return responder({ error: `A Zernio não aceitou o template: ${motivo}${d?.param ? ` (campo ${d.param})` : ""}` }, 400);
  }

  const criado: TemplateZernio = resultado.data?.template ?? {};
  const linha = {
    name: criado.name || name,
    category,
    language,
    components,
    samples,
    labels,
    validation_score,
    meta_template_id: criado.id ?? null,
    meta_connection_id: null,
    instance_id: instanceId,
    status: criado.status || "PENDING",
    updated_at: new Date().toISOString(),
  };
  const { error } = opts.templateId
    ? await supabase.from("meta_templates").update(linha).eq("id", opts.templateId)
    : await supabase.from("meta_templates").insert(linha);
  if (error) {
    return responder({
      error: `A Zernio recebeu o template, mas ele não foi salvo nesta plataforma: ${error.message}. Não reenvie.`,
    }, 500);
  }
  return responder({ success: true, metaTemplateId: criado.id ?? null, status: linha.status });
}

/** A Meta põe o motivo real em error_user_msg; "Invalid parameter" sozinho não diz nada. */
function mensagemMeta(resultado: RespostaMeta, padrao: string): string {
  const erro = resultado?.error;
  if (!erro) return padrao;
  const detalhe = [erro.error_user_title, erro.error_user_msg].filter(Boolean).join(": ");
  return detalhe || erro.message || padrao;
}
