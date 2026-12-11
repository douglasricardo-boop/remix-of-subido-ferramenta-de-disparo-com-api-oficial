// O que fazer com um evento de entrada, venha ele da Meta direta (meta-webhook)
// ou da Zernio (zernio-webhook): a regra é uma só para os dois canais.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { emSegundoPlano } from "./auth.ts";
import { normalizarResposta } from "./fluxo.ts";

/** Status de entrega de um envio de campanha. Nunca rebaixa: "read" pode chegar antes de "delivered". */
export async function processarStatusEntrega(
  supabase: SupabaseClient,
  s: { messageId: string; status: string; erro?: string | null },
): Promise<void> {
  let resultado;
  if (s.status === "delivered") {
    resultado = await supabase.from("broadcast_recipients").update({ status: "delivered" })
      .eq("message_id", s.messageId).eq("status", "sent");
  } else if (s.status === "read") {
    resultado = await supabase.from("broadcast_recipients").update({ status: "read" })
      .eq("message_id", s.messageId).in("status", ["sent", "delivered"]);
  } else if (s.status === "failed") {
    resultado = await supabase.from("broadcast_recipients").update({
      status: "failed",
      error_message: s.erro || "Falha informada pelo WhatsApp",
    }).eq("message_id", s.messageId);
  }
  // Erro aqui vira 500 e o WhatsApp/Zernio reenvia — calado, o status se perdia
  // (foi assim que a regra antiga da coluna escondeu "delivered" e "read").
  if (resultado?.error) throw new Error(`status ${s.status} de ${s.messageId}: ${resultado.error.message}`);
}

/**
 * Mensagem que um contato mandou: deduplica, grava no histórico, retoma o fluxo
 * que esperava resposta ou dispara os fluxos ativos. Devolve as execuções afetadas.
 */
export async function processarMensagemRecebida(
  supabase: SupabaseClient,
  m: { phone: string; messageId: string; texto: string; instanceId: string | null; origem: string },
): Promise<string[]> {
  // ── DEDUPLICATION ──
  const { data: existing } = await supabase
    .from("webhook_message_dedup")
    .select("message_id")
    .eq("message_id", m.messageId)
    .maybeSingle();
  if (existing) {
    console.log(`[inbound] Duplicate ${m.messageId}, skipping`);
    return [];
  }
  const { error: dedupErr } = await supabase
    .from("webhook_message_dedup")
    .insert({ message_id: m.messageId, phone: m.phone, flow_id: "00000000-0000-0000-0000-000000000000" });
  if (dedupErr) {
    console.log(`[inbound] Dedup race for ${m.messageId}, skipping`);
    return [];
  }

  console.log(`[inbound] Message from ${m.phone} via ${m.origem}: "${m.texto.substring(0, 80)}"`);

  // ── FIND CONTACT ──
  const phoneVariants = buildPhoneVariants(m.phone);
  const contactId = await findContactId(supabase, phoneVariants);

  // ── PERSIST INBOUND MESSAGE ──
  if (contactId) {
    await supabase.from("conversation_messages").insert({
      contact_id: contactId,
      direction: "inbound",
      content: m.texto,
      source: m.origem,
      message_id: m.messageId,
    });
  }

  // ── CHECK WAITING EXECUTIONS (wait_for_reply) ──
  const resumed = await checkWaitingExecutions(supabase, phoneVariants, m.texto, m.phone);
  if (resumed.length > 0) return resumed;

  // ── TRIGGER ACTIVE FLOWS ──
  return await triggerFlows(supabase, phoneVariants, m.texto, m.phone, m.instanceId, contactId);
}


export function buildPhoneVariants(phone: string): string[] {
  const clean = phone.replace(/\D/g, "");
  const variants = [clean, `+${clean}`];
  // Brazilian phone: handle 9th digit
  if (clean.startsWith("55") && clean.length >= 12) {
    const ddd = clean.substring(2, 4);
    const local = clean.substring(4);
    if (local.length === 8) {
      variants.push(`55${ddd}9${local}`, `+55${ddd}9${local}`);
    } else if (local.length === 9 && local.startsWith("9")) {
      variants.push(`55${ddd}${local.substring(1)}`, `+55${ddd}${local.substring(1)}`);
    }
  }
  return variants;
}

async function findContactId(supabase: SupabaseClient, phoneVariants: string[]): Promise<string | null> {
  for (const pv of phoneVariants) {
    const { data } = await supabase
      .from("contacts")
      .select("id")
      .eq("phone", pv)
      .limit(1)
      .maybeSingle();
    if (data?.id) return data.id;
  }
  return null;
}

async function checkWaitingExecutions(
  supabase: SupabaseClient,
  phoneVariants: string[],
  textContent: string,
  phone: string
): Promise<string[]> {
  // Filtra pelo telefone no banco: trazer todas as execuções em espera e filtrar
  // aqui passava do limite de 1000 linhas numa campanha grande.
  const { data: waitingExecs } = await supabase
    .from("flow_executions")
    .select("*")
    .eq("status", "waiting")
    .in("variables->>_waiting_for", ["reply", "reply_or_timeout"])
    .in("variables->>phone", phoneVariants);

  const matching = waitingExecs || [];
  if (matching.length === 0) return [];

  console.log(`[inbound] Found ${matching.length} waiting execution(s) for ${phone}`);
  const resumed: string[] = [];

  for (const exec of matching) {
    const vars = (exec.variables as Record<string, unknown>) || {};
    const { _waiting_for, _waiting_node_id, _timeout_at, _default_next, _timeout_next, _replied_next, _botoes_next, ...cleanVars } = vars;
    // "Esperar resposta" segue pelo botão clicado ou por _default_next; o delay "resposta ou tempo", por _replied_next.
    const porBotao = (_botoes_next as Record<string, string> | undefined)?.[normalizarResposta(textContent)];
    const defaultNext = porBotao || (_waiting_for === "reply_or_timeout" ? _replied_next : _default_next) || null;

    const newStatus = defaultNext ? "in_progress" : "completed";
    const update: Record<string, unknown> = {
      status: newStatus,
      current_node_id: defaultNext || exec.current_node_id,
      variables: { ...cleanVars, last_message: textContent },
    };
    if (!defaultNext) update.completed_at = new Date().toISOString();

    await supabase.from("flow_executions").update(update).eq("id", exec.id);

    await supabase.from("flow_execution_logs").insert({
      execution_id: exec.id,
      node_id: _waiting_node_id || exec.current_node_id,
      action: "reply_received",
      result: { phone, message_preview: textContent.substring(0, 100) },
    });

    if (defaultNext) {
      emSegundoPlano(supabase.functions.invoke("flow-executor", {
        body: { execution_id: exec.id },
      }).catch((err: unknown) => console.error(`[inbound] resume error:`, err)));
    }

    resumed.push(exec.id);
  }

  return resumed;
}

/** Config do card Início (jsonb): só o que se lê aqui. */
type ConfigDoGatilho = {
  trigger_type?: string;
  test_mode?: boolean;
  test_phone?: string;
  filter_keyword?: string;
  keyword?: string;
  match_mode?: string;
};

async function triggerFlows(
  supabase: SupabaseClient,
  phoneVariants: string[],
  textContent: string,
  phone: string,
  resolvedInstanceId: string | null,
  contactId: string | null
): Promise<string[]> {
  // Campaign-linked flows
  const { data: campaignMatches } = await supabase
    .from("broadcast_recipients")
    .select("campaign_id, phone_number, broadcast_campaigns!inner(id, flow_id, name)")
    .in("phone_number", phoneVariants)
    .not("sent_at", "is", null) // só campanha que de fato chegou a este número
    .not("broadcast_campaigns.flow_id", "is", null)
    .order("created_at", { ascending: false });

  const campaignFlowIds = new Set<string>();
  const campaignContext: Record<string, string> = {};
  for (const match of campaignMatches || []) {
    // Sem o schema gerado, o embed vem tipado como lista; many-to-one chega como objeto.
    const campaign = match.broadcast_campaigns as unknown as { id: string; flow_id: string | null } | null;
    if (campaign?.flow_id) {
      campaignFlowIds.add(campaign.flow_id);
      // A mais recente vence: a lista vem em ordem decrescente.
      campaignContext[campaign.flow_id] ??= campaign.id;
    }
  }

  // Active flows
  const { data: flows } = await supabase
    .from("flows")
    .select("id, trigger_type, trigger_config")
    .eq("status", "active");

  const activeFlowIds = new Set((flows || []).map((f) => f.id));
  const allFlowIds = new Set([
    ...(flows || []).map((f) => f.id),
    ...campaignFlowIds,
  ]);

  if (allFlowIds.size === 0) return [];

  const { data: triggerNodes } = await supabase
    .from("flow_nodes")
    .select("id, flow_id, config")
    .eq("type", "trigger")
    .in("flow_id", Array.from(allFlowIds));

  const triggered: string[] = [];

  for (const triggerNode of triggerNodes || []) {
    const config = (triggerNode.config as ConfigDoGatilho | null) || {};
    const triggerType = config.trigger_type || "message_received";

    // Test mode check
    if (config.test_mode && config.test_phone) {
      const testPhone = config.test_phone.replace(/\D/g, "");
      const cleanPhone = phone.replace(/\D/g, "");
      if (cleanPhone !== testPhone && !cleanPhone.endsWith(testPhone) && !testPhone.endsWith(cleanPhone)) {
        continue;
      }
    }

    let matches = false;

    if (triggerType === "message_received") {
      const filterKeyword = (config.filter_keyword || "").trim().toLowerCase();
      matches = !filterKeyword || textContent.toLowerCase().includes(filterKeyword);
    } else if (triggerType === "keyword") {
      const keyword = (config.keyword || "").trim().toLowerCase();
      const matchMode = config.match_mode || "contains";
      if (keyword) {
        const lower = textContent.toLowerCase();
        matches = matchMode === "exact" ? lower === keyword
          : matchMode === "starts_with" ? lower.startsWith(keyword)
          : lower.includes(keyword);
      }
    } else if (triggerType === "after_campaign") {
      matches = campaignFlowIds.has(triggerNode.flow_id);
    }

    if (!matches) continue;

    // Check existing active execution
    const { data: existingExec } = await supabase
      .from("flow_executions")
      .select("id")
      .eq("flow_id", triggerNode.flow_id)
      .in("status", ["waiting", "in_progress"])
      .in("variables->>phone", phoneVariants)
      .limit(1);

    if (existingExec && existingExec.length > 0) continue;

    // Fluxo que roda por causa de uma campanha roda uma vez por contato e
    // campanha. Antes, toda mensagem que o contato mandasse depois — mesmo meses
    // depois — disparava o fluxo de novo.
    const campaignId = campaignContext[triggerNode.flow_id];
    if (campaignId && (triggerType === "after_campaign" || !activeFlowIds.has(triggerNode.flow_id))) {
      const { data: jaRodou } = await supabase
        .from("flow_executions")
        .select("id")
        .eq("flow_id", triggerNode.flow_id)
        .eq("variables->>campaign_id", campaignId)
        .in("variables->>phone", phoneVariants)
        .limit(1);
      if (jaRodou && jaRodou.length > 0) continue;
    }

    // Resolve contact if not already resolved
    const cId = contactId || await findContactId(supabase, phoneVariants);

    // Find next node
    const { data: edges } = await supabase
      .from("flow_edges")
      .select("target_node_id")
      .eq("source_node_id", triggerNode.id)
      .eq("flow_id", triggerNode.flow_id);

    const nextNodeId = edges?.[0]?.target_node_id || null;

    const { data: execution, error: execError } = await supabase
      .from("flow_executions")
      .insert({
        flow_id: triggerNode.flow_id,
        contact_id: cId,
        current_node_id: nextNodeId || triggerNode.id,
        status: nextNodeId ? "in_progress" : "waiting",
        variables: {
          phone,
          last_message: textContent,
          instance_id: resolvedInstanceId,
          contact_id: cId,
          triggered_at: new Date().toISOString(),
          ...(campaignContext[triggerNode.flow_id] ? { campaign_id: campaignContext[triggerNode.flow_id] } : {}),
        },
      })
      .select()
      .single();

    if (execError) {
      console.error("[inbound] Execution create error:", execError);
      continue;
    }

    await supabase.from("flow_execution_logs").insert({
      execution_id: execution.id,
      node_id: triggerNode.id,
      action: "trigger_activated",
      result: { trigger_type: triggerType, phone, message_preview: textContent.substring(0, 100) },
    });

    if (nextNodeId) {
      emSegundoPlano(supabase.functions.invoke("flow-executor", {
        body: { execution_id: execution.id },
      }).catch((err: unknown) => console.error(`[inbound] executor error:`, err)));
    }

    triggered.push(execution.id);
    console.log(`[inbound] Flow ${triggerNode.flow_id} triggered, execution ${execution.id}`);
  }

  return triggered;
}
