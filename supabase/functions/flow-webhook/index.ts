// Gatilho "Webhook" dos fluxos: um sistema de fora (formulário, CRM, n8n) chama
// POST /functions/v1/flow-webhook?flow=<id>&token=<token> com o telefone do
// contato, e ele entra no fluxo. O token é do fluxo, no Vault (flow_webhook_token()).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { emSegundoPlano, iguais } from "../_shared/auth.ts";
import { buildPhoneVariants } from "../_shared/inbound.ts";
import { chaveTokenDoWebhookDoFluxo, lerSegredoOuNulo } from "../_shared/secrets.ts";
import { COLUNA_DO_CAMPO } from "../_shared/fluxo.ts";
import { lerCorpoDoWebhook } from "../_shared/webhookFluxo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
};

/** Config do card Início (jsonb): só o que se lê aqui. */
type ConfigDoGatilho = {
  trigger_type?: string;
  mapeamento?: Record<string, string> | null;
  test_mode?: boolean;
  test_phone?: string;
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Use POST" }, 405);

  const url = new URL(req.url);
  const flowId = url.searchParams.get("flow") ?? "";
  const token = url.searchParams.get("token") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(flowId) || !token) {
    return json({ ok: false, error: "URL incompleta: copie a URL do card Início do fluxo" }, 401);
  }
  const esperado = await lerSegredoOuNulo(chaveTokenDoWebhookDoFluxo(flowId));
  if (!esperado || !iguais(token, esperado)) return json({ ok: false, error: "Não autorizado" }, 401);

  const bruto = await req.text();
  let corpo: unknown;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    return json({ ok: false, error: "O corpo precisa ser JSON" }, 400);
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    // Guarda a chamada antes de qualquer checagem: é com ela que a tela monta o
    // mapeamento, então precisa chegar mesmo em formato desconhecido ou com o fluxo parado.
    if (bruto.length <= 20_000) {
      await supabase.from("flows")
        .update({ webhook_amostra: corpo, webhook_amostra_em: new Date().toISOString() }).eq("id", flowId);
    }

    const { data: flow } = await supabase.from("flows").select("status").eq("id", flowId).maybeSingle();
    if (!flow) return json({ ok: false, error: "Fluxo não encontrado" }, 404);
    if (flow.status !== "active") {
      return json({ ok: false, error: "Fluxo desativado: ative no editor", amostra_recebida: true }, 409);
    }

    const { data: gatilho } = await supabase.from("flow_nodes").select("id, config")
      .eq("flow_id", flowId).eq("type", "trigger").limit(1).maybeSingle();
    const config = (gatilho?.config as ConfigDoGatilho | null) ?? {};
    if (!gatilho || config.trigger_type !== "webhook") {
      return json({ ok: false, error: "O gatilho deste fluxo não é Webhook: troque no card Início e salve" }, 409);
    }

    const lido = lerCorpoDoWebhook(corpo, config.mapeamento);
    if ("erro" in lido) return json({ ok: false, error: lido.erro }, 400);

    // Mesma regra do modo de teste dos gatilhos de mensagem (inbound.ts).
    if (config.test_mode && config.test_phone) {
      const teste = String(config.test_phone).replace(/\D/g, "");
      if (lido.telefone !== teste && !lido.telefone.endsWith(teste) && !teste.endsWith(lido.telefone)) {
        return json({ ok: true, ignorado: "modo_de_teste" });
      }
    }

    const { data: aresta } = await supabase.from("flow_edges").select("target_node_id")
      .eq("flow_id", flowId).eq("source_node_id", gatilho.id).limit(1).maybeSingle();
    if (!aresta) return json({ ok: false, error: "Ligue um card depois do Início" }, 409);

    const variantes = buildPhoneVariants(lido.telefone);
    const { data: contato } = await supabase.from("contacts").select("id, is_blacklisted, custom_fields")
      .in("phone", variantes).limit(1).maybeSingle();
    if (contato?.is_blacklisted) return json({ ok: true, ignorado: "opt_out" });

    // Campos mapeados vão para o contato: empresa/cidade em coluna, o resto em
    // custom_fields. O nome só entra em contato novo — o da base pode ter sido corrigido à mão.
    const colunas: Record<string, string> = {};
    const personalizados: Record<string, string> = {};
    for (const [campo, valor] of Object.entries(lido.campos)) {
      const coluna = COLUNA_DO_CAMPO[campo.toLowerCase()];
      if (coluna && coluna !== "name") colunas[coluna] = valor;
      else if (!coluna) personalizados[campo] = valor;
    }

    let contactId: string | undefined = contato?.id;
    if (!contactId) {
      const { data: novo, error } = await supabase.from("contacts")
        .insert({ name: lido.nome ?? lido.telefone, phone: lido.telefone, ...colunas, custom_fields: personalizados })
        .select("id").single();
      if (error) throw new Error(`contato: ${error.message}`);
      contactId = novo.id;
    } else if (Object.keys(colunas).length || Object.keys(personalizados).length) {
      const { error } = await supabase.from("contacts").update({
        ...colunas,
        custom_fields: { ...((contato?.custom_fields as Record<string, unknown>) ?? {}), ...personalizados },
      }).eq("id", contactId);
      if (error) throw new Error(`contato: ${error.message}`);
    }

    const { data: emAndamento } = await supabase.from("flow_executions").select("id")
      .eq("flow_id", flowId).in("status", ["waiting", "in_progress"])
      .in("variables->>phone", variantes).limit(1);
    if (emAndamento && emAndamento.length > 0) return json({ ok: true, ignorado: "ja_no_fluxo" });

    const { data: execucao, error: execErr } = await supabase.from("flow_executions").insert({
      flow_id: flowId,
      contact_id: contactId,
      current_node_id: aresta.target_node_id,
      status: "in_progress",
      variables: {
        ...lido.variaveis,
        phone: lido.telefone,
        contact_id: contactId,
        triggered_at: new Date().toISOString(),
        origem: "webhook",
      },
    }).select("id").single();
    if (execErr) throw new Error(`execução: ${execErr.message}`);

    await supabase.from("flow_execution_logs").insert({
      execution_id: execucao.id,
      node_id: gatilho.id,
      action: "trigger_activated",
      result: { trigger_type: "webhook", phone: lido.telefone },
    });

    emSegundoPlano(supabase.functions.invoke("flow-executor", { body: { execution_id: execucao.id } })
      .catch((err: unknown) => console.error("[flow-webhook] executor:", err)));

    return json({ ok: true, execution_id: execucao.id });
  } catch (e) {
    console.error("[flow-webhook]", e);
    return json({ ok: false, error: "Erro ao iniciar o fluxo" }, 500);
  }
});
