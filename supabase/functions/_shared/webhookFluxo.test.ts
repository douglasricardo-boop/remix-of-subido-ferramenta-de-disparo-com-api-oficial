import { assertEquals } from "jsr:@std/assert@1";
import { lerCorpoDoWebhook, normalizarTelefone, valorNoCaminho } from "./webhookFluxo.ts";

Deno.test("normaliza o telefone como o resto do app", () => {
  assertEquals(normalizarTelefone("(11) 99999-8888"), "5511999998888");
  assertEquals(normalizarTelefone("+55 11 9999-8888"), "5511999998888");
  assertEquals(normalizarTelefone("1133334444"), "551133334444");
  assertEquals(normalizarTelefone("123"), null);
  assertEquals(normalizarTelefone("+1 415 555 2671"), "14155552671");
  assertEquals(normalizarTelefone("00351 912 345 678"), "351912345678");
  assertEquals(normalizarTelefone("+1 23"), null);
});

Deno.test("campos extras viram variáveis, sem tocar nas do executor", () => {
  const r = lerCorpoDoWebhook({
    telefone: "11999998888", nome: " Maria ", empresa: "ACME", vip: true,
    instance_id: "outro", _waiting_for: "x", lista: [1], "com espaço": "x",
  });
  assertEquals(r, { telefone: "5511999998888", nome: "Maria", variaveis: { empresa: "ACME", vip: "true" }, campos: {} });
});

Deno.test("recusa corpo sem telefone válido", () => {
  assertEquals("erro" in lerCorpoDoWebhook(null), true);
  assertEquals("erro" in lerCorpoDoWebhook([]), true);
  assertEquals("erro" in lerCorpoDoWebhook({ nome: "Maria" }), true);
  assertEquals(lerCorpoDoWebhook({ phone: "11999998888", name: "Ana" }), {
    telefone: "5511999998888", nome: "Ana", variaveis: {}, campos: {},
  });
});

Deno.test("caminho dentro do JSON", () => {
  const corpo = { data: { lead: { phone: "11 99999-8888", tags: ["a", "b"] } }, itens: [{ nome: "X" }] };
  assertEquals(valorNoCaminho(corpo, "data.lead.phone"), "11 99999-8888");
  assertEquals(valorNoCaminho(corpo, "data.lead.tags"), "a, b");
  assertEquals(valorNoCaminho(corpo, "itens.0.nome"), "X");
  assertEquals(valorNoCaminho(corpo, "data.lead"), null);
  assertEquals(valorNoCaminho(corpo, "data.nada.x"), null);
});

Deno.test("com mapeamento, qualquer formato; campos vão para o contato", () => {
  const corpo = { data: { lead: { phone: "11999998888", full_name: "Maria", plan: "Pro", company: "ACME" } } };
  const mapa = {
    "data.lead.phone": "telefone", "data.lead.full_name": "nome",
    "data.lead.plan": "plano", "data.lead.company": "empresa", "data.lead.x": "faltando", "data.lead.plan ": "instance_id",
  };
  assertEquals(lerCorpoDoWebhook(corpo, mapa), {
    telefone: "5511999998888", nome: "Maria",
    variaveis: { plano: "Pro", empresa: "ACME" }, campos: { plano: "Pro", empresa: "ACME" },
  });
  assertEquals("erro" in lerCorpoDoWebhook(corpo, { "data.lead.full_name": "nome" }), true);
  assertEquals("erro" in lerCorpoDoWebhook([{ telefone: "11999998888" }], {}), true);
});
