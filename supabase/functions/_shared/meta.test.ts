import { assertEquals } from "jsr:@std/assert@1";
import { motivoDoEnvio, testarCredenciaisMeta } from "./meta.ts";

function graphFalso(respostas: Record<string, [number, unknown]>) {
  globalThis.fetch = ((url: string) => {
    const chave = Object.keys(respostas).find((k) => String(url).includes(k))!;
    const [status, corpo] = respostas[chave];
    return Promise.resolve(new Response(JSON.stringify(corpo), { status }));
  }) as typeof fetch;
}

Deno.test("número da WABA certa passa e devolve o telefone", async () => {
  graphFalso({
    "123?fields": [200, { display_phone_number: "+55 11 99999-0000", verified_name: "Loja", quality_rating: "GREEN" }],
    "999/phone_numbers": [200, { data: [{ id: "123" }] }],
  });
  assertEquals(await testarCredenciaisMeta("t", "123", "999"),
    { ok: true, phone_number: "+55 11 99999-0000", verified_name: "Loja", quality_rating: "GREEN" });
});

Deno.test("token expirado vira frase em português", async () => {
  graphFalso({ "123?fields": [401, { error: { code: 190, message: "expired" } }] });
  const r = await testarCredenciaisMeta("t", "123", "999");
  assertEquals(r.ok, false);
  assertEquals(!r.ok && r.motivo.startsWith("Token inválido ou expirado"), true);
});

Deno.test("número de outra WABA é recusado", async () => {
  graphFalso({
    "123?fields": [200, { display_phone_number: "+1 555" }],
    "999/phone_numbers": [200, { data: [{ id: "456" }] }],
  });
  const r = await testarCredenciaisMeta("t", "123", "999");
  assertEquals(!r.ok && r.motivo.includes("não pertence a esta WABA"), true);
});

Deno.test("o motivo do envio vem do corpo da resposta, não do non-2xx", async () => {
  const context = new Response(JSON.stringify({ success: false, error: "(#131026) Message undeliverable" }), { status: 500 });
  assertEquals(await motivoDoEnvio({ message: "Edge Function returned a non-2xx status code", context }), "(#131026) Message undeliverable");
  assertEquals(await motivoDoEnvio({ message: "Failed to send a request to the Edge Function", context: new Error("x") }), "Failed to send a request to the Edge Function");
});
