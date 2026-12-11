import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar } from "../_shared/auth.ts";
import { CHAVE_ZERNIO_API, chaveTokenDaConexao, lerSegredoOuNulo } from "../_shared/secrets.ts";
import { zernioFetch } from "../_shared/zernio.ts";
import { GRAPH_API } from "../_shared/meta.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // O agendador sincroniza a cada 15 minutos; a tela, quando abre.
  const negado = await autorizar(req, ['usuario', 'agendador']);
  if (negado) return negado;

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Só o botão Sincronizar importa; o polling de 30s apenas atualiza status.
    const { importar } = await req.json().catch(() => ({}));
    const importacao = importar ? await importarDaMeta(supabase) : {};

    // Fetch all PENDING templates that have a meta_template_id
    const { data: pendingTemplates, error: fetchErr } = await supabase
      .from("meta_templates")
      .select("id, name, meta_template_id, meta_connection_id, instance_id, status")
      .eq("status", "PENDING")
      .not("meta_template_id", "is", null);

    if (fetchErr) throw fetchErr;

    // Canais Zernio não têm token da Meta aqui: o status vem pela Zernio.
    const zernioAtualizados = await sincronizarPelaZernio(
      supabase, (pendingTemplates || []).filter((t) => t.instance_id && !t.meta_connection_id),
    );

    if (!pendingTemplates || pendingTemplates.length === 0) {
      return new Response(JSON.stringify({ updated: 0, ...importacao }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Group by meta_connection_id to cache access tokens
    const connectionIds = [...new Set(pendingTemplates.map((t) => t.meta_connection_id).filter(Boolean))];

    // Tokens vêm do Vault (antes eram lidos da coluna access_token).
    const tokenMap: Record<string, string> = {};
    for (const connId of connectionIds) {
      const token = await lerSegredoOuNulo(chaveTokenDaConexao(connId as string));
      if (token) tokenMap[connId as string] = token;
    }

    let updated = 0;

    for (const template of pendingTemplates) {
      const token = template.meta_connection_id ? tokenMap[template.meta_connection_id] : null;
      if (!token || !template.meta_template_id) continue;

      try {
        // Token no header: na query string ele ia parar em logs de proxy.
        const res = await fetch(`${GRAPH_API}/${template.meta_template_id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();

        if (data.status && data.status !== template.status) {
          await supabase
            .from("meta_templates")
            .update({ status: data.status, updated_at: new Date().toISOString() })
            .eq("id", template.id);
          updated++;
          console.log(`Template ${template.id} updated: ${template.status} -> ${data.status}`);
        }
      } catch (apiErr) {
        console.error(`Error fetching status for template ${template.id}:`, apiErr);
      }
    }

    return new Response(JSON.stringify({ updated: updated + zernioAtualizados, checked: pendingTemplates.length, ...importacao }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("sync-template-status error:", err);
    // O erro do Supabase (throw fetchErr) é objeto simples, não Error: lê a mensagem direto.
    return new Response(JSON.stringify({ error: (err as { message?: string }).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

/**
 * Traz os templates da WABA que não existem aqui (criados direto no Gerenciador do
 * WhatsApp). Os componentes ficam como a Meta devolve, que é o formato do app.
 * shortcut: a mídia do cabeçalho não vem como link de envio (o wizard pede para editar
 * e enviar o arquivo) e canal Zernio não importa; implementar se alguém precisar.
 */
// Página de GET /{waba}/message_templates: só o que se lê aqui.
type PaginaDeTemplates = {
  data?: { id: string; name: string; status: string; category: string; language: string; components?: unknown[] }[];
  paging?: { next?: string };
  error?: { message?: string };
};

async function importarDaMeta(supabase: SupabaseClient): Promise<{ importados: number; falhas: string[] }> {
  // Remover um canal desativa só o whatsapp_instances; a meta_connection continua is_active.
  const { data: canais, error } = await supabase.from("whatsapp_instances")
    .select("meta_connections(id, waba_id)").eq("is_active", true).not("meta_connection_id", "is", null);
  if (error) throw error;
  // Uma vez por WABA: dois números da mesma conta veem os mesmos templates.
  // Sem o schema gerado, o embed vem tipado como lista; many-to-one chega como objeto.
  const linhas = (canais ?? []) as unknown as { meta_connections: { id: string; waba_id: string } | null }[];
  const conexoes = [...new Map(linhas.filter((c) => c.meta_connections)
    .map((c) => [c.meta_connections!.waba_id, c.meta_connections!])).values()];

  let importados = 0;
  const falhas: string[] = [];
  for (const conexao of conexoes || []) {
    const token = await lerSegredoOuNulo(chaveTokenDaConexao(conexao.id));
    if (!token) {
      falhas.push(`WABA ${conexao.waba_id}: token não encontrado`);
      continue;
    }

    let url: string | null =
      `${GRAPH_API}/${conexao.waba_id}/message_templates?fields=id,name,status,category,language,components&limit=100`;
    while (url) {
      const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const pagina: PaginaDeTemplates = await res.json();
      if (!res.ok) {
        falhas.push(`WABA ${conexao.waba_id}: ${pagina?.error?.message || `erro ${res.status} da Meta`}`);
        break;
      }
      const lista = pagina.data ?? [];
      if (lista.length === 0) break;

      const { data: existentes, error: erroExistentes } = await supabase.from("meta_templates")
        .select("meta_template_id").in("meta_template_id", lista.map((t) => t.id));
      if (erroExistentes) throw erroExistentes;
      const conhecidos = new Set((existentes ?? []).map((t) => t.meta_template_id));

      const novos = lista.filter((t) => !conhecidos.has(t.id)).map((t) => ({
        name: t.name,
        category: t.category,
        language: t.language,
        status: t.status,
        components: t.components ?? [],
        meta_template_id: t.id,
        meta_connection_id: conexao.id,
      }));
      if (novos.length > 0) {
        const { error: erroInserir } = await supabase.from("meta_templates").insert(novos);
        if (erroInserir) throw erroInserir;
        importados += novos.length;
      }
      url = pagina.paging?.next ?? null;
    }
  }
  return { importados, falhas };
}

async function sincronizarPelaZernio(
  supabase: SupabaseClient, pendentes: { id: string; name: string; instance_id: string | null; status: string }[],
): Promise<number> {
  if (pendentes.length === 0) return 0;
  const apiKey = await lerSegredoOuNulo(CHAVE_ZERNIO_API);
  if (!apiKey) return 0;

  let atualizados = 0;
  for (const instanceId of new Set(pendentes.map((t) => t.instance_id as string))) {
    const { data: canal } = await supabase.from("whatsapp_instances").select("instance_id_external")
      .eq("id", instanceId).maybeSingle();
    if (!canal?.instance_id_external) continue;

    const res = await zernioFetch<{ templates?: { name: string; status?: string }[] }>(apiKey, `/whatsapp/templates?accountId=${encodeURIComponent(canal.instance_id_external)}`);
    if (!res.ok) {
      console.error(`Zernio templates (${res.status}) para o canal ${instanceId}`);
      continue;
    }
    const statusPorNome = new Map<string, string>(
      (res.data?.templates ?? []).map((t) => [t.name, String(t.status ?? "").toUpperCase()]),
    );
    for (const t of pendentes.filter((p) => p.instance_id === instanceId)) {
      const novo = statusPorNome.get(t.name);
      if (novo && novo !== t.status) {
        await supabase.from("meta_templates").update({ status: novo, updated_at: new Date().toISOString() }).eq("id", t.id);
        atualizados++;
      }
    }
  }
  return atualizados;
}
