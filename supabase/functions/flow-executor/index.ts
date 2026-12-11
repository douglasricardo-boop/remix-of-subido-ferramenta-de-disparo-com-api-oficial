import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar, emSegundoPlano } from "../_shared/auth.ts";
import {
  avaliarCondicao, type Caso, casoQueBate, COLUNA_DO_CAMPO, campoValido, type CondicaoConfig, montarCorpoJson,
  normalizarResposta, type Ramo, sortearRamo, urlDeSaidaPermitida,
} from "../_shared/fluxo.ts";
import { falar, gerarTexto } from "../_shared/ia.ts";
import { motivoDoEnvio } from "../_shared/meta.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ── helpers ──────────────────────────────────────────────────────────

/** Config dos cards (jsonb), como o editor grava: só o que o executor lê. */
type ConfigDoCard = CondicaoConfig & {
  content_type?: string;
  content?: string;
  audio_fonte?: string;
  media_url?: string;
  file_name?: string;
  template_name?: string;
  template_language?: string;
  template_variables?: unknown;
  header_media?: { url?: string };
  wait_for_reply?: boolean;
  wait_timeout_hours?: number;
  ramificar_botoes?: boolean;
  botoes?: unknown[];
  duration?: number;
  unit?: string;
  wait_mode?: string;
  casos?: Caso[];
  ramos?: Ramo[];
  prompt?: string;
  url?: string;
  corpo?: string;
  acao?: string;
  flow_id?: string;
};

/** Variáveis da execução (jsonb): os cards gravam campos livres; estes o executor lê pelo nome. */
type Variaveis = Record<string, unknown> & {
  phone?: string;
  contact_id?: string;
  instance_id?: string;
  last_message?: string;
  _saltos?: number;
};

type Aresta = { source_node_id: string; source_handle: string | null; target_node_id: string };

const SISTEMA_DO_CARD_IA = `Você escreve para conversas de WhatsApp de uma empresa brasileira.
Responda só com o texto pedido, em português do Brasil, sem explicações e sem aspas.
Formatação só a do WhatsApp (*negrito*, _itálico_), nunca Markdown.`;

const SISTEMA_DO_AUDIO = `Escreva o texto que será falado num áudio de WhatsApp, em português do Brasil,
natural como uma pessoa falando. Só o texto falado: sem emojis, sem formatação, sem
marcações de cena. No máximo uns 40 segundos de fala.`;

function delayMs(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function resolveSpintax(text: string): string {
  return text.replace(/\{([^{}]+)\}/g, (_, options) => {
    const parts = options.split("|");
    return parts[Math.floor(Math.random() * parts.length)];
  });
}

function replaceVariables(text: string, variables: Record<string, unknown>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => String(variables[key] ?? ""));
}

function durationToMs(duration: number, unit: string): number {
  switch (unit) {
    case "hours": return duration * 3600_000;
    case "days": return duration * 86400_000;
    case "minutes":
    default: return duration * 60_000;
  }
}

// ── main ─────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const negado = await autorizar(req, ['servico']);
  if (negado) return negado;

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { execution_id } = await req.json();
    if (!execution_id) throw new Error("execution_id is required");

    // Load execution
    const { data: execution, error: execErr } = await supabase
      .from("flow_executions")
      .select("*")
      .eq("id", execution_id)
      .single();
    if (execErr || !execution) throw new Error(`Execution not found: ${execErr?.message}`);
    if (execution.status === "completed" || execution.status === "failed") {
      return json({ ok: true, skipped: true, reason: "already_finished" });
    }

    const flowId = execution.flow_id;
    const variables: Variaveis = (execution.variables as Variaveis) || {};
    let currentNodeId: string | null = execution.current_node_id;

    // Load all nodes & edges for this flow
    const [nodesRes, edgesRes] = await Promise.all([
      supabase.from("flow_nodes").select("*").eq("flow_id", flowId),
      supabase.from("flow_edges").select("*").eq("flow_id", flowId),
    ]);
    const allNodes = nodesRes.data || [];
    const allEdges = edgesRes.data || [];

    const nodeMap = new Map(allNodes.map((n) => [n.id, n]));

    const MAX_STEPS = 50; // safety limit
    let steps = 0;

    while (currentNodeId && steps < MAX_STEPS) {
      steps++;
      const node = nodeMap.get(currentNodeId);
      if (!node) {
        console.error(`[flow-executor] Node ${currentNodeId} not found`);
        break;
      }

      const config = (node.config as ConfigDoCard) || {};
      const nodeType = node.type as string;
      // Cards que escolhem o caminho (Condição) dizem por qual ponta seguir.
      let nextHandle: string | null = null;

      console.log(`[flow-executor] Step ${steps}: ${nodeType} node ${node.id} | config: ${JSON.stringify(config).substring(0, 300)}`);

      // ── TRIGGER (just pass through) ──
      if (nodeType === "trigger") {
        // already processed by webhook, advance
      }

      // ── MESSAGE ──
      else if (nodeType === "message") {
        // Card antigo não tem content_type: era sempre template.
        const contentType = config.content_type || "template";
        const ehTemplate = contentType === "template";
        // Variáveis antes do spintax: o spintax lê {{nome}} como {nome} e come uma chave.
        const finalContent = ehTemplate
          ? String(config.content || "")
          : resolveSpintax(replaceVariables(String(config.content || ""), (await contextoDoContato(supabase, variables)).contexto));
        const phone = variables.phone;

        // Áudio pela ElevenLabs: o texto do card, ou o que a IA escrever a partir dele, vira mp3.
        const pelaVoz = contentType === "audio" && (config.audio_fonte === "voz" || config.audio_fonte === "voz_ia");
        let mediaUrl: string | undefined = pelaVoz ? undefined : config.media_url;
        let erroDaVoz: string | null = null;
        if (pelaVoz && phone && finalContent.trim()) {
          try {
            mediaUrl = await falar(
              supabase,
              config.audio_fonte === "voz_ia" ? await gerarTexto(supabase, SISTEMA_DO_AUDIO, finalContent, "fluxo_audio") : finalContent,
            );
          } catch (e) {
            erroDaVoz = e instanceof Error ? e.message : String(e);
          }
        }

        if (!phone) {
          await logStep(supabase, execution_id, node.id, "message_skipped", { reason: "no phone" });
        } else if (erroDaVoz) {
          await logStep(supabase, execution_id, node.id, "message_error", { error: `voz: ${erroDaVoz}` });
        } else if (ehTemplate ? !config.template_name : !finalContent.trim() && !mediaUrl) {
          await logStep(supabase, execution_id, node.id, "message_skipped", { reason: "card sem conteúdo" });
        } else {
          // Find which instance to use - check if there's one in variables (from campaign) or use default
          const instanceId = variables.instance_id || await getDefaultInstanceId(supabase);

          if (!instanceId) {
            await logStep(supabase, execution_id, node.id, "message_error", { reason: "no instance available" });
          } else {
            // Template chega a qualquer hora; texto e mídia só dentro da janela de 24 h.
            const sendPayload: Record<string, unknown> = ehTemplate
              ? {
                instance_id: instanceId,
                phone_number: phone,
                message_type: "template",
                template_name: config.template_name,
                template_language: config.template_language || "pt_BR",
                template_variables: {
                  body: await variaveisDoTemplate(supabase, config.template_variables, variables),
                },
                ...(config.header_media?.url ? { header_media: config.header_media } : {}),
              }
              : {
                instance_id: instanceId,
                phone_number: phone,
                content: finalContent,
                message_type: contentType,
                ...(mediaUrl ? { media_url: mediaUrl } : {}),
                ...(config.file_name ? { file_name: config.file_name } : {}),
              };

            const { data: sendResult, error: sendErr } = await supabase.functions.invoke(
              "send-meta-message",
              { body: sendPayload }
            );

            if (sendErr) {
              console.error(`[flow-executor] Send error:`, sendErr);
              await logStep(supabase, execution_id, node.id, "message_error", { error: await motivoDoEnvio(sendErr) });
            } else {
              await logStep(supabase, execution_id, node.id, "message_sent", {
                content_preview: finalContent.substring(0, 100),
                type: sendPayload.message_type,
                result: sendResult,
              });

              // ── WAIT FOR REPLY ──
              console.log(`[flow-executor] MESSAGE node ${node.id} wait_for_reply=${config.wait_for_reply} (type: ${typeof config.wait_for_reply})`);
              if (config.wait_for_reply) {
                const timeoutHours = config.wait_timeout_hours || 24;
                const timeoutAt = new Date(Date.now() + timeoutHours * 3600_000).toISOString();
                const defaultNext = getNextNodeId(allEdges, node.id, "default");
                const timeoutNext = getNextNodeId(allEdges, node.id, "timeout");
                // Um caminho por botão: o texto do botão clicado chega como resposta.
                const botoesNext: Record<string, string> = {};
                if (config.ramificar_botoes && Array.isArray(config.botoes)) {
                  config.botoes.forEach((botao: unknown, i: number) => {
                    const alvo = getNextNodeId(allEdges, node.id, `botao:${i}`);
                    if (alvo) botoesNext[normalizarResposta(String(botao))] = alvo;
                  });
                }

                await supabase.from("flow_executions").update({
                  status: "waiting",
                  current_node_id: node.id,
                  variables: {
                    ...variables,
                    _waiting_for: "reply",
                    _waiting_node_id: node.id,
                    _timeout_at: timeoutAt,
                    _default_next: defaultNext,
                    _timeout_next: timeoutNext,
                    ...(Object.keys(botoesNext).length ? { _botoes_next: botoesNext } : {}),
                  },
                }).eq("id", execution_id);

                await logStep(supabase, execution_id, node.id, "message_waiting", {
                  timeout_at: timeoutAt,
                  timeout_hours: timeoutHours,
                  default_next: defaultNext,
                  timeout_next: timeoutNext,
                });

                return json({ ok: true, paused: true, reason: "waiting_for_reply", timeout_at: timeoutAt });
              }
            }
          }
        }
      }

      // ── DELAY ──
      else if (nodeType === "delay") {
        const duration = config.duration || 1;
        const unit = config.unit || "minutes";
        const waitMode = config.wait_mode || "fixed";
        const waitMs = durationToMs(duration, unit);

        // For delays, we pause the execution and schedule a resume
        // Short delays (< 30s) can be done inline; longer ones need to be scheduled
        if (waitMs <= 30_000) {
          await logStep(supabase, execution_id, node.id, "delay_inline", { ms: waitMs });
          await delayMs(waitMs);
        } else {
          // Park the execution - it will need an external scheduler or cron to resume
          const resumeAt = new Date(Date.now() + waitMs).toISOString();
          
          // If wait_mode is "reply_or_timeout", we wait for a reply
          // The meta-webhook will handle advancing when a reply comes
          if (waitMode === "reply_or_timeout") {
            // Find the "replied" handle edge
            const repliedEdge = allEdges.find((e) => e.source_node_id === node.id && e.source_handle === "replied");
            const timeoutEdge = allEdges.find((e) => e.source_node_id === node.id && e.source_handle === "timeout");
            
            await supabase.from("flow_executions").update({
              status: "waiting",
              current_node_id: node.id,
              variables: {
                ...variables,
                _waiting_for: "reply_or_timeout",
                _timeout_at: resumeAt,
                _replied_next: repliedEdge?.target_node_id || null,
                _timeout_next: timeoutEdge?.target_node_id || null,
              },
            }).eq("id", execution_id);

            await logStep(supabase, execution_id, node.id, "delay_waiting", {
              mode: waitMode,
              timeout_at: resumeAt,
            });
            
            return json({ ok: true, paused: true, reason: "waiting_for_reply", resume_at: resumeAt });
          }

          // Fixed delay - park and schedule
          const nextNode = getNextNodeId(allEdges, node.id, null);
          await supabase.from("flow_executions").update({
            status: "waiting",
            current_node_id: nextNode || node.id,
            variables: {
              ...variables,
              _resume_at: resumeAt,
              _delay_node_id: node.id,
            },
          }).eq("id", execution_id);

          await logStep(supabase, execution_id, node.id, "delay_scheduled", {
            duration,
            unit,
            resume_at: resumeAt,
          });

          return json({ ok: true, paused: true, reason: "delay", resume_at: resumeAt });
        }
      }

      // ── CONDIÇÃO ──
      else if (nodeType === "condition") {
        const { contexto, tags } = await contextoDoContato(supabase, variables);
        const resultado = avaliarCondicao(config, contexto, tags);
        nextHandle = resultado ? "true" : "false";
        await logStep(supabase, execution_id, node.id, "condition_evaluated", { resultado });
      }

      // ── MULTICONDIÇÃO ──
      else if (nodeType === "switch") {
        const { contexto, tags } = await contextoDoContato(supabase, variables);
        const caso = casoQueBate(config, contexto, tags);
        nextHandle = caso ? `caso:${caso.id}` : "senao";
        await logStep(supabase, execution_id, node.id, "switch_evaluated", { caso: caso?.id ?? null });
      }

      // ── RANDOMIZADOR ──
      else if (nodeType === "randomizer") {
        const ramo = sortearRamo(Array.isArray(config.ramos) ? config.ramos : []);
        // Sem caminho com peso, nenhuma ligação bate e o fluxo termina aqui.
        nextHandle = ramo ? `ramo:${ramo.id}` : "sem_ramo";
        await logStep(supabase, execution_id, node.id, "randomizer_sorted", { ramo: ramo?.nome ?? null });
      }

      // ── GERAR COM IA ──
      else if (nodeType === "ai") {
        const campo = config.campo;
        const prompt = String(config.prompt ?? "").trim();
        if (!campoValido(campo) || !prompt) {
          await logStep(supabase, execution_id, node.id, "ai_skipped", { reason: !prompt ? "sem prompt" : "campo inválido" });
        } else {
          // Falha aqui não para o fluxo: o campo fica como estava e o contato segue.
          try {
            const { contexto } = await contextoDoContato(supabase, variables);
            const texto = await gerarTexto(supabase, SISTEMA_DO_CARD_IA, replaceVariables(prompt, contexto), "fluxo_ia");
            variables[campo] = texto;
            if (variables.contact_id) await salvarNoContato(supabase, variables.contact_id, campo, texto);
            await logStep(supabase, execution_id, node.id, "ai_generated", { campo, preview: texto.substring(0, 100) });
          } catch (e) {
            await logStep(supabase, execution_id, node.id, "ai_error", { error: e instanceof Error ? e.message : String(e) });
          }
        }
      }

      // ── SALVAR RESPOSTA ──
      else if (nodeType === "save_reply") {
        const campo = config.campo;
        const valor = String(variables.last_message ?? "").trim();
        if (!campoValido(campo) || !valor) {
          await logStep(supabase, execution_id, node.id, "save_skipped", { reason: !valor ? "sem resposta" : "campo inválido" });
        } else {
          variables[campo] = valor;
          if (variables.contact_id) await salvarNoContato(supabase, variables.contact_id, campo, valor);
          await logStep(supabase, execution_id, node.id, "save_reply", { campo, no_contato: !!variables.contact_id });
        }
      }

      // ── ENVIAR DADOS (HTTP) ──
      else if (nodeType === "http") {
        const destino = urlDeSaidaPermitida(config.url);
        if (!destino) {
          await logStep(supabase, execution_id, node.id, "http_skipped", { reason: "URL não permitida" });
        } else {
          const { contexto } = await contextoDoContato(supabase, variables);
          const visiveis = Object.fromEntries(Object.entries(contexto).filter(([k]) => !k.startsWith("_")));
          // Sem modelo, vai tudo; com modelo, só o JSON que a pessoa montou.
          const corpo = String(config.corpo ?? "").trim()
            ? montarCorpoJson(config.corpo!, { ...visiveis, fluxo_id: flowId, execucao_id: execution_id })
            : JSON.stringify({
              fluxo_id: flowId,
              execucao_id: execution_id,
              telefone: variables.phone ?? null,
              nome: contexto.nome || null,
              variaveis: visiveis,
            });
          // Falha aqui não para o fluxo: fica no log e o contato segue.
          if (!corpo) {
            await logStep(supabase, execution_id, node.id, "http_error", { error: "corpo não é JSON válido" });
          } else {
            try {
              const resposta = await fetch(destino, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: corpo,
                redirect: "manual", // redirecionar para endereço interno driblaria a checagem da URL
                signal: AbortSignal.timeout(10_000),
              });
              await logStep(supabase, execution_id, node.id, "http_sent", { status: resposta.status });
            } catch (e) {
              await logStep(supabase, execution_id, node.id, "http_error", { error: e instanceof Error ? e.message : String(e) });
            }
          }
        }
      }

      // ── FIM ──
      else if (nodeType === "end") {
        let outra: string | null = null;
        if (config.acao === "outro_fluxo" && config.flow_id && config.flow_id !== flowId) {
          outra = await iniciarOutroFluxo(supabase, config.flow_id, flowId, variables);
        }
        await logStep(supabase, execution_id, node.id, "flow_ended", { outro_fluxo: config.flow_id ?? null, execucao: outra });
        await supabase.from("flow_executions").update({
          status: "completed",
          completed_at: new Date().toISOString(),
          current_node_id: node.id,
          variables,
        }).eq("id", execution_id);
        return json({ ok: true, completed: true, steps, handoff: outra });
      }

      // ── Advance to next node ──
      const nextNodeId = getNextNodeId(allEdges, node.id, nextHandle);

      if (!nextNodeId) {
        // End of flow
        await supabase.from("flow_executions").update({
          status: "completed",
          completed_at: new Date().toISOString(),
          current_node_id: node.id,
          variables,
        }).eq("id", execution_id);

        console.log(`[flow-executor] Flow completed for execution ${execution_id} after ${steps} steps`);
        return json({ ok: true, completed: true, steps });
      }

      currentNodeId = nextNodeId;

      // Update execution state
      await supabase.from("flow_executions").update({
        current_node_id: currentNodeId,
        variables,
      }).eq("id", execution_id);
    }

    if (steps >= MAX_STEPS) {
      console.warn(`[flow-executor] Hit max steps (${MAX_STEPS}) for execution ${execution_id}`);
      await supabase.from("flow_executions").update({
        status: "failed",
        completed_at: new Date().toISOString(),
        variables: { ...variables, _error: "max_steps_reached" },
      }).eq("id", execution_id);
    }

    return json({ ok: true, steps });
  } catch (error) {
    console.error("[flow-executor] Error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// ── Utilities ────────────────────────────────────────────────────────

/**
 * O que {{campo}} e a Condição enxergam: variáveis da execução, campos
 * personalizados do contato, {{nome}}, {{primeiro_nome}}, {{telefone}},
 * {{empresa}}, {{cidade}} e {{ultima_resposta}}.
 */
async function contextoDoContato(
  supabase: SupabaseClient, variables: Variaveis,
): Promise<{ contexto: Record<string, unknown>; tags: string[] }> {
  const { data: contato } = variables.contact_id
    ? await supabase.from("contacts").select("name, company, city, tags, custom_fields")
      .eq("id", variables.contact_id).maybeSingle()
    : { data: null };
  return {
    contexto: {
      ...variables,
      ...((contato?.custom_fields as Record<string, unknown>) ?? {}),
      ...(contato?.company ? { empresa: contato.company } : {}),
      ...(contato?.city ? { cidade: contato.city } : {}),
      nome: contato?.name ?? "",
      primeiro_nome: String(contato?.name ?? "").trim().split(/\s+/)[0] ?? "",
      telefone: variables.phone ?? "",
      ultima_resposta: variables.last_message ?? "",
    },
    tags: contato?.tags ?? [],
  };
}

/** Valor de cada {{n}} do corpo: aceita {{nome}}, {{telefone}} e os campos personalizados do contato. */
async function variaveisDoTemplate(
  supabase: SupabaseClient, textos: unknown, variables: Variaveis,
): Promise<string[]> {
  if (!Array.isArray(textos) || textos.length === 0) return [];
  const { contexto } = await contextoDoContato(supabase, variables);
  // A Meta recusa parâmetro vazio: sem valor, vai um traço.
  return textos.map((t) => replaceVariables(String(t ?? ""), contexto).trim() || "-");
}

/** Card "Salvar resposta": nome, empresa e cidade são colunas; o resto vai para custom_fields. */
async function salvarNoContato(supabase: SupabaseClient, contactId: string, campo: string, valor: string) {
  const coluna = COLUNA_DO_CAMPO[campo.toLowerCase()];
  if (coluna) {
    await supabase.from("contacts").update({ [coluna]: valor }).eq("id", contactId);
    return;
  }
  const { data } = await supabase.from("contacts").select("custom_fields").eq("id", contactId).maybeSingle();
  await supabase.from("contacts")
    .update({ custom_fields: { ...((data?.custom_fields as Record<string, unknown>) ?? {}), [campo]: valor } })
    .eq("id", contactId);
}

// A → B → A sem fim: cada passagem conta, e na sexta o contato para.
const MAX_SALTOS = 5;

/** Card Fim "ir para outro fluxo": o contato entra no outro pelo primeiro card, ativo ou não. */
async function iniciarOutroFluxo(
  supabase: SupabaseClient, destinoId: string, origemId: string, variables: Variaveis,
): Promise<string | null> {
  const saltos = Number(variables._saltos ?? 0) + 1;
  if (saltos > MAX_SALTOS || !variables.phone) return null;

  const { data: gatilho } = await supabase.from("flow_nodes").select("id")
    .eq("flow_id", destinoId).eq("type", "trigger").limit(1).maybeSingle();
  if (!gatilho) return null;
  const { data: aresta } = await supabase.from("flow_edges").select("target_node_id")
    .eq("flow_id", destinoId).eq("source_node_id", gatilho.id).limit(1).maybeSingle();
  if (!aresta) return null;

  const { data: emAndamento } = await supabase.from("flow_executions").select("id")
    .eq("flow_id", destinoId).in("status", ["waiting", "in_progress"])
    .eq("variables->>phone", variables.phone).limit(1);
  if (emAndamento && emAndamento.length > 0) return null;

  const { data: nova, error } = await supabase.from("flow_executions").insert({
    flow_id: destinoId,
    contact_id: variables.contact_id ?? null,
    current_node_id: aresta.target_node_id,
    status: "in_progress",
    variables: { ...variables, _saltos: saltos, triggered_at: new Date().toISOString(), origem: `fluxo:${origemId}` },
  }).select("id").single();
  if (error) {
    console.error("[flow-executor] outro fluxo:", error);
    return null;
  }
  emSegundoPlano(supabase.functions.invoke("flow-executor", { body: { execution_id: nova.id } })
    .catch((err: unknown) => console.error("[flow-executor] outro fluxo:", err)));
  return nova.id;
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getNextNodeId(edges: Aresta[], nodeId: string, handle: string | null): string | null {
  // If handle specified (condition branch), match it
  if (handle) {
    const edge = edges.find(
      (e) => e.source_node_id === nodeId && e.source_handle === handle
    );
    // Fallback: if handle is "default", also try null/empty handle (normal edges)
    if (!edge && handle === "default") {
      const fallback = edges.find(
        (e) => e.source_node_id === nodeId && (!e.source_handle || e.source_handle === "default")
      );
      return fallback?.target_node_id || null;
    }
    return edge?.target_node_id || null;
  }
  // Otherwise get the first/default edge
  const edge = edges.find(
    (e) => e.source_node_id === nodeId && (!e.source_handle || e.source_handle === "default")
  );
  // If no default/null handle found, try any edge from this node
  if (!edge) {
    const anyEdge = edges.find((e) => e.source_node_id === nodeId);
    return anyEdge?.target_node_id || null;
  }
  return edge.target_node_id;
}

async function getDefaultInstanceId(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase
    .from("whatsapp_instances")
    .select("id")
    .eq("status", "connected")
    .eq("is_active", true)
    .order("is_default", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id || null;
}

async function logStep(
  supabase: SupabaseClient,
  executionId: string,
  nodeId: string,
  action: string,
  result: Record<string, unknown>
) {
  await supabase.from("flow_execution_logs").insert({
    execution_id: executionId,
    node_id: nodeId,
    action,
    result,
  });
}
