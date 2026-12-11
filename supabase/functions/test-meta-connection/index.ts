// "Testar conexão" do card do canal: refaz na Meta o teste do cadastro com o
// token do Vault e atualiza o status — o canal não fica "Conectado" à toa.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { autorizar } from "../_shared/auth.ts";
import { lerSegredoOuNulo, chaveTokenDaConexao } from "../_shared/secrets.ts";
import { testarCredenciaisMeta } from "../_shared/meta.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const negado = await autorizar(req, ["admin"]);
  if (negado) return negado;

  try {
    const { instance_id } = await req.json().catch(() => ({}));
    if (!instance_id) return json({ error: "instance_id é obrigatório" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: instancia } = await supabase
      .from("whatsapp_instances")
      .select("id, metadata, meta_connection_id, meta_connections(waba_id, phone_number_id)")
      .eq("id", instance_id)
      .maybeSingle();
    // Sem o schema gerado, o embed vem tipado como lista; many-to-one chega como objeto.
    const conexao = instancia?.meta_connections as unknown as { waba_id: string; phone_number_id: string } | null | undefined;
    if (!instancia?.meta_connection_id || !conexao) {
      return json({ error: "Canal da API Oficial não encontrado" }, 404);
    }

    const token = await lerSegredoOuNulo(chaveTokenDaConexao(instancia.meta_connection_id));
    const teste = token
      ? await testarCredenciaisMeta(token, conexao.phone_number_id, conexao.waba_id)
      : { ok: false as const, motivo: "Token não encontrado no Vault. Remova o canal e cadastre de novo." };

    const metadata = (instancia.metadata as Record<string, unknown>) ?? {};
    const { error } = await supabase.from("whatsapp_instances").update(
      teste.ok
        ? {
          status: "connected",
          phone_number: teste.phone_number,
          metadata: { ...metadata, verified_name: teste.verified_name, quality_rating: teste.quality_rating },
        }
        : { status: "disconnected" },
    ).eq("id", instance_id);
    if (error) throw new Error(error.message);

    return json(teste.ok
      ? { ok: true, status: "connected", phone_number: teste.phone_number,
          verified_name: teste.verified_name, quality_rating: teste.quality_rating }
      : { ok: false, status: "disconnected", motivo: teste.motivo });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Erro inesperado";
    console.error("[test-meta-connection]", mensagem);
    return json({ error: mensagem }, 500);
  }
});
