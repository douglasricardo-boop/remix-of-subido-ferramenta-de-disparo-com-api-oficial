import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar, emSegundoPlano } from "../_shared/auth.ts";
import { buildPhoneVariants } from "../_shared/inbound.ts";
import { motivoDoEnvio } from "../_shared/meta.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const MAX_EXECUTION_MS = 50000;
const SEND_TIMEOUT_MS = 15000;
// Sentinel value: when we're actively processing, we set next_batch_at to this
// to prevent concurrent invocations from also processing.
const LOCK_DURATION_S = 90;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const negado = await autorizar(req, ['servico', 'agendador', 'usuario']);
  if (negado) return negado;

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { campaign_id } = await req.json();
    if (!campaign_id) throw new Error('campaign_id is required');

    const { data: campaign, error: campaignError } = await supabase
      .from('broadcast_campaigns').select('*').eq('id', campaign_id).single();

    if (campaignError || !campaign) throw new Error(`Campaign not found: ${campaignError?.message}`);

    if (['paused', 'completed', 'failed'].includes(campaign.status)) {
      return jsonResponse({ success: true, message: `Campaign is ${campaign.status}` });
    }

    const lockUntil = new Date(Date.now() + LOCK_DURATION_S * 1000).toISOString();

    // ── For draft campaigns: atomically transition to processing, already holding the lock ──
    // Sem a trava aqui, um segundo clique logo depois via 'processing' com
    // next_batch_at nulo, pegava a trava e mandava o mesmo lote de novo.
    if (campaign.status === 'draft') {
      const { data: transitionResult } = await supabase
        .from('broadcast_campaigns')
        .update({
          status: 'processing',
          started_at: new Date().toISOString(),
          next_batch_at: lockUntil,
        })
        .eq('id', campaign_id)
        .eq('status', 'draft') // atomic: only one instance wins this
        .select('id');

      if (!transitionResult || transitionResult.length === 0) {
        console.log(`[broadcast-processor] Draft transition lost race for ${campaign_id}, exiting.`);
        return jsonResponse({ success: true, message: 'Another invocation is processing' });
      }

      console.log(`[broadcast-processor] Draft → processing for ${campaign_id}`);
      // Skip lock acquisition, we already own this campaign
    } else {
      // ── For processing campaigns: handle batch pause and lock ──
      if (campaign.next_batch_at) {
        const nextBatchTime = new Date(campaign.next_batch_at).getTime();
        const now = Date.now();

        if (nextBatchTime > now) {
          const diffMs = nextBatchTime - now;
          await sleep(Math.min(diffMs, 23000));
          selfInvoke(supabase, campaign_id);
          return jsonResponse({ success: true, message: 'Waiting for next batch' });
        }
        // Pause elapsed — proceed
      }

      // ── Acquire processing lock using atomic conditional update ──
      const nowIso = new Date().toISOString();
      
      // Use two separate queries to avoid .or() ISO timestamp parsing issues
      // First try: next_batch_at IS NULL
      let lockAcquired = false;
      const { data: r1 } = await supabase
        .from('broadcast_campaigns')
        .update({ next_batch_at: lockUntil })
        .eq('id', campaign_id)
        .is('next_batch_at', null)
        .select('id');
      
      lockAcquired = !!(r1 && r1.length > 0);

      if (!lockAcquired) {
        // Second try: next_batch_at is in the past
        const { data: r2 } = await supabase
          .from('broadcast_campaigns')
          .update({ next_batch_at: lockUntil })
          .eq('id', campaign_id)
          .lt('next_batch_at', nowIso)
          .select('id');
        
        lockAcquired = !!(r2 && r2.length > 0);
      }

      if (!lockAcquired) {
        console.log(`[broadcast-processor] Lock not acquired for ${campaign_id}, exiting.`);
        return jsonResponse({ success: true, message: 'Another invocation is processing' });
      }

      console.log(`[broadcast-processor] Lock acquired for ${campaign_id}`);
    }

    console.log(`[broadcast-processor] Lock acquired for ${campaign_id}`);

    // (draft→processing transition already handled above)

    // ── Config ──
    const isTemplate = campaign.message_type === 'template';
    const isMedia = ['image', 'video', 'document'].includes(campaign.message_type);
    const effectiveTimeout = SEND_TIMEOUT_MS;
    const batchSize = campaign.batch_size || 10;
    const delayMinMs = campaign.delay_min_ms || 5000;
    const delayMaxMs = campaign.delay_max_ms || 15000;
    const delayBetweenBatchesMinMs = (campaign.delay_between_batches || 300) * 1000;
    const delayBetweenBatchesMaxMs = (campaign.delay_between_batches_max || campaign.delay_between_batches || 300) * 1000;

    // ── Media rotation setup ──
    const mediaUrls: string[] = campaign.media_urls || [];
    const mediaRotationMode: string = campaign.media_rotation_mode || 'random';
    let mediaSequentialIndex = 0;

    // Fetch exactly one full batch of pending recipients
    const { data: recipients, error: recipientsError } = await supabase
      .from('broadcast_recipients').select('*')
      .eq('campaign_id', campaign_id).eq('status', 'pending')
      .order('created_at', { ascending: true }).limit(batchSize);

    if (recipientsError) throw new Error(`Failed to fetch recipients: ${recipientsError.message}`);

    // ── No more recipients → campaign complete ──
    if (!recipients || recipients.length === 0) {
      await supabase.from('broadcast_campaigns')
        .update({ status: 'completed', completed_at: new Date().toISOString(), next_batch_at: null }).eq('id', campaign_id);
      return jsonResponse({ success: true, message: 'Campaign completed', processed: 0 });
    }

    // Quem pediu para sair (opt-out) não recebe, mesmo que tenha entrado na
    // lista antes do bloqueio: confere a cada lote, pelo telefone com e sem o 9.
    const variantes = recipients.flatMap((r) => buildPhoneVariants(r.phone_number));
    const { data: bloqueados } = await supabase.from('contacts').select('phone')
      .eq('is_blacklisted', true).in('phone', variantes);
    const telefonesBloqueados = new Set((bloqueados || []).map((c) => c.phone));

    // ── Process recipients sequentially with timeout safety ──
    const startTime = Date.now();
    let processedCount = 0, sentCount = 0, failedCount = 0;
    let hitTimeout = false;

    for (const recipient of recipients) {
      const elapsed = Date.now() - startTime;
      if (elapsed + effectiveTimeout + 2000 > MAX_EXECUTION_MS) {
        hitTimeout = true;
        break;
      }

      // Pausar e cancelar ('failed') valem já na próxima mensagem: entre uma e
      // outra há segundos de espera, a consulta não pesa.
      if (processedCount > 0) {
        const { data: curr } = await supabase.from('broadcast_campaigns').select('status').eq('id', campaign_id).single();
        if (curr?.status !== 'processing') break;
      }

      if (buildPhoneVariants(recipient.phone_number).some((v) => telefonesBloqueados.has(v))) {
        await supabase.from('broadcast_recipients')
          .update({ status: 'skipped', error_message: 'opt-out' }).eq('id', recipient.id);
        processedCount++;
        continue;
      }

      try {
        const { text: spintaxResolved, indices } = resolveSpintaxWithIndices(campaign.message_template);
        const messageContent = applyTemplate(spintaxResolved, recipient.variables || {});
        // O telefone já é padronizado ao criar o destinatário. Adivinhar de novo
        // aqui transformava +1 (11 dígitos) em número brasileiro.
        const normalizedPhone = recipient.phone_number.replace(/\D/g, '');

        const sendMessageType = campaign.message_type || 'text';
        let sendMediaUrl = campaign.media_url || undefined;

        // ── Media rotation: pick URL for this recipient ──
        if (isMedia && mediaUrls.length > 0) {
          if (mediaUrls.length === 1) {
            sendMediaUrl = mediaUrls[0];
          } else if (mediaRotationMode === 'sequential') {
            sendMediaUrl = mediaUrls[mediaSequentialIndex % mediaUrls.length];
            mediaSequentialIndex++;
          } else if (mediaRotationMode === 'fixed') {
            sendMediaUrl = mediaUrls[0];
          } else {
            // random (default)
            sendMediaUrl = mediaUrls[Math.floor(Math.random() * mediaUrls.length)];
          }
        }

        // ── Build send payload ──
        let sendPayload: Record<string, unknown>;

        if (isTemplate) {
          // Template message: build template_variables from variableMapping + recipient vars
          const bodyVars: string[] = [];
          const vars = recipient.variables || {};
          // Extract {{1}}, {{2}} etc from template body and map to recipient variables
          const templateBody = campaign.message_template || '';
          const varMatches = templateBody.match(/\{\{([^}]+)\}\}/g) || [];
          for (const match of varMatches) {
            const varName = match.replace(/\{\{|\}\}/g, '');
            const valor = vars[varName];
            // Mandar o nome da variável no lugar do valor fazia o cliente receber
            // "Olá 1"; e a Meta recusa parâmetro vazio. Melhor falhar só este contato.
            if (valor == null || String(valor).trim() === '') {
              throw new Error(`Variável {{${varName}}} sem valor para este contato`);
            }
            bodyVars.push(String(valor));
          }

          const templateVars: Record<string, string[]> = {};
          if (bodyVars.length > 0) templateVars.body = bodyVars;

          const headerMedia = campaign.template_header_media || {};

          sendPayload = {
            // Template da Meta direta vai pela conexão; o de um canal Zernio, pelo canal.
            meta_connection_id: campaign.meta_connection_id,
            instance_id: campaign.instance_id,
            phone_number: normalizedPhone,
            message_type: 'template',
            template_name: campaign.template_name,
            template_language: campaign.template_language || 'pt_BR',
            template_variables: templateVars,
            header_media: headerMedia?.type ? headerMedia : undefined,
          };
        } else {
          sendPayload = {
            instance_id: campaign.instance_id,
            phone_number: normalizedPhone,
            content: messageContent,
            message_type: sendMessageType,
            media_url: sendMediaUrl,
          };
        }

        const { data: sendResult, error: sendError } = await invokeWithTimeout(
          supabase, 'send-meta-message', sendPayload, effectiveTimeout
        );

        if (sendError) throw new Error(sendError.message || 'Send function error');
        if (!sendResult?.success) throw new Error(sendResult?.error || 'Send failed');

        await supabase.from('broadcast_recipients')
          .update({ status: 'sent', sent_at: new Date().toISOString(), variation_indices: indices, sent_media_url: sendMediaUrl || null, message_id: sendResult.messageId || null }).eq('id', recipient.id);
        sentCount++;

        // Persist outbound message to conversation_messages for chat view
        try {
          const { data: contact } = await supabase
            .from('contacts').select('id').eq('phone', normalizedPhone).limit(1).single();
          if (contact) {
            await supabase.from('conversation_messages').insert({
              contact_id: contact.id,
              direction: 'outbound',
              content: isTemplate ? `[Template: ${campaign.template_name}]` : messageContent,
              source: 'broadcast',
              source_id: campaign_id,
              instance_id: campaign.instance_id || null,
              media_url: sendMediaUrl || null,
            });
          }
        } catch (convErr) {
          console.warn(`[broadcast-processor] Failed to save conversation message: ${convErr}`);
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        await supabase.from('broadcast_recipients')
          .update({ status: 'failed', error_message: errorMessage }).eq('id', recipient.id);
        failedCount++;
      }

      processedCount++;

      // Delay between messages (skip after last)
      if (processedCount < recipients.length) {
        const delay = getRandomDelay(delayMinMs, delayMaxMs);
        if (Date.now() - startTime + delay + effectiveTimeout > MAX_EXECUTION_MS) {
          hitTimeout = true;
          break;
        }
        await sleep(delay);
      }
    }

    // ── Persist counters ──
    await supabase.from('broadcast_campaigns').update({
      sent_count: (campaign.sent_count || 0) + sentCount,
      failed_count: (campaign.failed_count || 0) + failedCount,
    }).eq('id', campaign_id);

    console.log(`[broadcast-processor] Batch done: processed=${processedCount}, sent=${sentCount}, failed=${failedCount}, hitTimeout=${hitTimeout}`);

    // ── Check remaining ──
    const { count: remainingCount } = await supabase
      .from('broadcast_recipients').select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaign_id).eq('status', 'pending');

    const hasMore = (remainingCount || 0) > 0;

    if (hasMore) {
      const { data: latestCampaign } = await supabase.from('broadcast_campaigns').select('status').eq('id', campaign_id).single();
      if (latestCampaign?.status === 'processing') {
        const completedFullBatch = !hitTimeout && processedCount >= recipients.length;
        if (completedFullBatch) {
          // Full batch done → schedule real pause
          const batchPauseMs = getRandomDelay(delayBetweenBatchesMinMs, delayBetweenBatchesMaxMs);
          const nextBatchAt = new Date(Date.now() + batchPauseMs).toISOString();
          await supabase.from('broadcast_campaigns').update({ next_batch_at: nextBatchAt }).eq('id', campaign_id);
          console.log(`[broadcast-processor] Full batch complete. Pausing until ${nextBatchAt} (${Math.round(batchPauseMs/1000)}s)`);
        } else {
          // Timeout mid-batch → release lock, continue immediately
          await supabase.from('broadcast_campaigns').update({ next_batch_at: null }).eq('id', campaign_id);
          console.log(`[broadcast-processor] Timeout mid-batch. Releasing lock for immediate continue.`);
        }
        // Wait a moment for DB to commit, then re-invoke
        await sleep(500);
        selfInvoke(supabase, campaign_id);
      } else {
        // Campaign was paused — release lock
        await supabase.from('broadcast_campaigns').update({ next_batch_at: null }).eq('id', campaign_id);
      }
    } else {
      await supabase.from('broadcast_campaigns')
        .update({ status: 'completed', completed_at: new Date().toISOString(), next_batch_at: null }).eq('id', campaign_id);
      console.log(`[broadcast-processor] Campaign completed!`);
    }

    return jsonResponse({
      success: true, processed: processedCount, sent: sentCount,
      failed: failedCount, remaining: remainingCount || 0, hasMore, hitTimeout,
    });

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[broadcast-processor] Error: ${message}`);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// ── Helpers ──

function jsonResponse(body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// Se esta chamada cair, o agendador (rodar_agendador) reacorda a campanha.
function selfInvoke(supabase: SupabaseClient, campaign_id: string) {
  emSegundoPlano(supabase.functions.invoke('broadcast-processor', { body: { campaign_id } }).catch(console.error));
}

// O que send-meta-message devolve.
type RespostaDoEnvio = { success?: boolean; error?: string; messageId?: string | null };

async function invokeWithTimeout(
  supabase: SupabaseClient, functionName: string, body: Record<string, unknown>, timeoutMs: number
): Promise<{ data: RespostaDoEnvio | null; error: { message: string } | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await supabase.functions.invoke<RespostaDoEnvio>(functionName, { body, signal: controller.signal });
    if (!result.error) return { data: result.data, error: null };
    // O supabase-js não lança: o timeout chega como erro de fetch, e o motivo da falha vem no corpo.
    if (controller.signal.aborted) return { data: null, error: { message: `Timeout after ${timeoutMs}ms` } };
    return { data: null, error: { message: await motivoDoEnvio(result.error) } };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return { data: null, error: { message: `Timeout after ${timeoutMs}ms` } };
    return { data: null, error: { message: (err instanceof Error ? err.message : String(err)) || 'Unknown invoke error' } };
  } finally {
    clearTimeout(timer);
  }
}

function resolveSpintaxWithIndices(text: string): { text: string; indices: number[] } {
  const indices: number[] = [];
  const placeholders: string[] = [];
  let result = text.replace(/\{\{([^}]+)\}\}/g, (_match, name) => {
    const idx = placeholders.length;
    placeholders.push(`{{${name}}}`);
    return `\x00VAR${idx}\x00`;
  });
  result = result.replace(/\[OPCIONAL\]\s*([^\n]*)/gi, () => {
    const pick = Math.random() > 0.5 ? 0 : 1;
    indices.push(pick);
    return pick === 0 ? '' : '';
  });
  result = result.replace(/\{(\[OPCIONAL\])\s*([^}]*)\}/gi, (_match, _tag, content) => {
    const pick = Math.random() > 0.5 ? 0 : 1;
    indices.push(pick);
    return pick === 0 ? content.trim() : '';
  });
  const MAX_ITER = 50;
  let i = 0;
  while (result.includes('{') && i < MAX_ITER) {
    result = result.replace(/\{([^{}]+)\}/g, (_match, group) => {
      const options = group.split('|');
      const pick = Math.floor(Math.random() * options.length);
      indices.push(pick);
      return options[pick].trim();
    });
    i++;
  }
  // eslint-disable-next-line no-control-regex -- \x00 é o marcador que protege as {{variáveis}} do spintax
  result = result.replace(/\x00VAR(\d+)\x00/g, (_match, idx) => placeholders[parseInt(idx)]);
  result = result.replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim();
  return { text: result, indices };
}

function applyTemplate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = variables[key];
    return value !== undefined && value !== null ? String(value) : match;
  });
}

function getRandomDelay(minMs: number, maxMs: number): number {
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
