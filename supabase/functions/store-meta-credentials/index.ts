// Único caminho para cadastrar as credenciais da API Oficial da Meta.
//
// Antes o navegador gravava o access_token direto em meta_connections, em texto
// puro, e a tela de canais ainda o exibia de volta — com as policies públicas,
// qualquer visitante lia o token e podia disparar em nome do cliente. Agora o
// valor entra por aqui, vai para o Vault e nunca mais sai para o cliente.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chaveTokenDaConexao, gravarSegredo } from "../_shared/secrets.ts";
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
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "Não autenticado" }, 401);

    // Quem é quem: valida o JWT do usuário com a chave pública…
    const comUsuario = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: usuario } = await comUsuario.auth.getUser();
    if (!usuario?.user) return json({ error: "Não autenticado" }, 401);

    // …e confere o papel com a service role, para a checagem não depender de RLS.
    const admin = createClient(url, serviceRoleKey);
    const { data: papel } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", usuario.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!papel) return json({ error: "Apenas o administrador pode cadastrar credenciais" }, 403);

    const corpo = await req.json();
    const nome = String(corpo.name ?? "").trim();
    const wabaId = String(corpo.wabaId ?? "").trim();
    const accessToken = String(corpo.accessToken ?? "").trim();
    const phoneNumberId = String(corpo.phoneNumberId ?? "").trim();
    const appId = String(corpo.appId ?? "").trim();
    const isDefault = Boolean(corpo.isDefault);

    if (!nome || !wabaId || !accessToken || !phoneNumberId) {
      return json({ error: "Preencha nome, WABA ID, token e Phone Number ID" }, 400);
    }
    if (wabaId === phoneNumberId) {
      return json({ error: "Phone Number ID deve ser diferente do WABA ID" }, 400);
    }
    if (appId && !/^\d+$/.test(appId)) {
      return json({ error: "O App ID tem só números (Meta App Dashboard › Configurações do app › Básico)" }, 400);
    }

    const teste = await testarCredenciaisMeta(accessToken, phoneNumberId, wabaId);
    if (!teste.ok) return json({ error: teste.motivo }, 400);

    const { data: conexao, error: erroConexao } = await admin
      .from("meta_connections")
      .insert({ waba_id: wabaId, phone_number_id: phoneNumberId, app_id: appId || null })
      .select("id")
      .single();
    if (erroConexao || !conexao) throw new Error(erroConexao?.message ?? "Falha ao criar conexão");

    try {
      await gravarSegredo(chaveTokenDaConexao(conexao.id), accessToken, {
        label: `Meta — ${nome}`,
        userId: usuario.user.id,
      });
    } catch (e) {
      // Sem o token a conexão não serve para nada: desfaz para não deixar lixo.
      await admin.from("meta_connections").delete().eq("id", conexao.id);
      throw e;
    }

    const instanceName = nome
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9_-]/g, "");

    const { error: erroInstancia } = await admin.from("whatsapp_instances").insert({
      name: nome,
      instance_name: instanceName,
      provider_type: "official",
      meta_connection_id: conexao.id,
      status: "connected",
      phone_number: teste.phone_number,
      is_default: isDefault,
      metadata: { verified_name: teste.verified_name, quality_rating: teste.quality_rating },
    });
    if (erroInstancia) throw new Error(erroInstancia.message);

    return json({
      ok: true,
      meta_connection_id: conexao.id,
      phone_number: teste.phone_number,
      verified_name: teste.verified_name,
    });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Erro inesperado";
    console.error("[store-meta-credentials]", mensagem);
    return json({ error: mensagem }, 500);
  }
});
