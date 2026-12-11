// IA dos fluxos: texto pelo provedor de Configurações > APIs
// (OpenAI ou Anthropic com a chave do Vault; sem chave, o gateway do Lovable) e
// voz pela ElevenLabs. Quem chama decide o que fazer quando lança.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CHAVE_ELEVENLABS, chaveDaIa, lerSegredoOuNulo } from "./secrets.ts";
import { negar } from "./auth.ts";

const BUCKET = "template-media"; // o mesmo do MediaUploader; aceita audio/mpeg
const VOZ_PADRAO = "JBFqnCBsd6RMkjVDRZzb"; // "George", voz pronta da ElevenLabs; o modelo multilíngue fala português

async function lerConfig(admin: SupabaseClient, chave: string): Promise<string> {
  const { data } = await admin.from("app_settings").select("value").eq("key", chave).maybeSingle();
  return String(data?.value ?? "").trim();
}

/** `T`: só os campos que quem chama lê da resposta do provedor. */
async function lerJson<T>(r: Response): Promise<T> {
  return await r.json().catch(() => ({}));
}

type ErroDoProvedor = { error?: { message?: string } };
type RespostaAnthropic = ErroDoProvedor & {
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};
type RespostaOpenAi = ErroDoProvedor & {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** Para as functions que não têm cliente com a service role à mão. */
export const clienteAdmin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

interface Uso {
  funcao: string;
  provedor: string;
  modelo: string;
  tokens_entrada?: number;
  tokens_saida?: number;
  caracteres?: number;
}

/** Consumo para Dashboards › Custos. Falhar aqui não pode derrubar a chamada de IA. */
export async function registrarUso(admin: SupabaseClient, uso: Uso): Promise<void> {
  try {
    const { error } = await admin.from("uso_ia").insert(uso);
    if (error) console.error("[uso_ia]", error.message);
  } catch (e) {
    console.error("[uso_ia]", e instanceof Error ? e.message : e);
  }
}

// shortcut: teto da instalação inteira, não por pessoa (uso_ia não guarda quem pediu); separar por usuário se a equipe crescer.
const LIMITE_IA_POR_DIA = 300;

/**
 * Teto diário dos pedidos de IA feitos na tela (variações, mapeamento de colunas): a conta
 * da IA não dispara se alguém repetir sem parar. Devolve a recusa, ou null.
 */
export async function passouDoLimite(funcao: string): Promise<Response | null> {
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error } = await clienteAdmin().from("uso_ia")
    .select("id", { count: "exact", head: true }).eq("funcao", funcao).gte("created_at", desde);
  // Sem a contagem, a IA segue: o teto é de custo, e quem chama já passou pelo login.
  if (error) {
    console.error("[uso_ia]", error.message);
    return null;
  }
  return (count ?? 0) >= LIMITE_IA_POR_DIA
    ? negar(429, `A IA chegou ao limite de ${LIMITE_IA_POR_DIA} pedidos em 24 horas. Tente de novo amanhã.`)
    : null;
}

/** Tokens de uma resposta no formato da OpenAI (o do gateway do Lovable também). */
export function tokensOpenAi(d: RespostaOpenAi | null | undefined, enviado: string, recebido: string) {
  // Sem `usage` na resposta, ~4 caracteres por token: o custo não some da dash.
  return {
    tokens_entrada: Number(d?.usage?.prompt_tokens ?? Math.ceil(enviado.length / 4)),
    tokens_saida: Number(d?.usage?.completion_tokens ?? Math.ceil(recebido.length / 4)),
  };
}

/** `funcao` identifica a chamada em Dashboards › Custos. */
export async function gerarTexto(admin: SupabaseClient, sistema: string, prompt: string, funcao: string): Promise<string> {
  const [provedor, modelo] = await Promise.all([lerConfig(admin, "ia_provedor"), lerConfig(admin, "ia_modelo")]);
  const chave = provedor === "openai" || provedor === "anthropic" ? await lerSegredoOuNulo(chaveDaIa(provedor)) : null;

  if (chave && provedor === "anthropic") {
    const m = modelo || "claude-opus-5-5";
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: m,
        max_tokens: 1024,
        system: sistema,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const d = await lerJson<RespostaAnthropic>(r);
    if (!r.ok) throw new Error(`Anthropic HTTP ${r.status}: ${d?.error?.message ?? ""}`);
    const texto = (d.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    await registrarUso(admin, {
      funcao, provedor: "anthropic", modelo: m,
      tokens_entrada: Number(d.usage?.input_tokens ?? 0), tokens_saida: Number(d.usage?.output_tokens ?? 0),
    });
    if (!texto) throw new Error("Anthropic: resposta vazia");
    return texto;
  }

  // OpenAI e o gateway do Lovable falam o mesmo formato.
  const [nome, url, token, m, prov] = chave
    ? ["OpenAI", "https://api.openai.com/v1/chat/completions", chave, modelo || "gpt-5", "openai"]
    : ["IA do Lovable", "https://ai.gateway.lovable.dev/v1/chat/completions", Deno.env.get("LOVABLE_API_KEY"), "google/gemini-3-flash-preview", "lovable"];
  if (!token) throw new Error("LOVABLE_API_KEY não configurada");
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: m, messages: [{ role: "system", content: sistema }, { role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(60_000),
  });
  const d = await lerJson<RespostaOpenAi>(r);
  if (!r.ok) throw new Error(`${nome} HTTP ${r.status}: ${d?.error?.message ?? ""}`);
  const texto = String(d.choices?.[0]?.message?.content ?? "").trim();
  await registrarUso(admin, { funcao, provedor: prov!, modelo: m!, ...tokensOpenAi(d, sistema + prompt, texto) });
  if (!texto) throw new Error(`${nome}: resposta vazia`);
  return texto;
}

/**
 * Texto falado pela ElevenLabs, em mp3 no bucket; devolve a URL pública.
 * O nome do arquivo é o hash de voz + texto: numa campanha com o mesmo texto
 * para todos, a ElevenLabs cobra uma vez só.
 * shortcut: os mp3 ficam no bucket para sempre; apagar os antigos se o volume crescer.
 */
export async function falar(admin: SupabaseClient, texto: string): Promise<string> {
  const chave = await lerSegredoOuNulo(CHAVE_ELEVENLABS);
  if (!chave) throw new Error("ElevenLabs sem chave: salve em Configurações > APIs");
  const voz = (await lerConfig(admin, "elevenlabs_voz")) || VOZ_PADRAO;

  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${voz}\n${texto}`));
  const caminho = `fluxo-voz/${Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("")}.mp3`;
  const publica = admin.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl as string;
  if ((await fetch(publica, { method: "HEAD" }).catch(() => null))?.ok) return publica;

  const r = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": chave, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text: texto, model_id: "eleven_multilingual_v2" }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  if (!r.ok) throw new Error(`ElevenLabs HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // Só o que foi gerado de fato: o áudio que já estava no bucket não é cobrado de novo.
  await registrarUso(admin, { funcao: "fluxo_voz", provedor: "elevenlabs", modelo: "eleven_multilingual_v2", caracteres: texto.length });
  const { error } = await admin.storage.from(BUCKET)
    .upload(caminho, new Uint8Array(await r.arrayBuffer()), { contentType: "audio/mpeg", upsert: true });
  if (error) throw new Error(`upload do áudio: ${error.message}`);
  return publica;
}
