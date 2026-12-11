import { assertEquals } from "jsr:@std/assert@1";
import {
  avaliarCondicao, casoQueBate, montarCorpoJson, normalizarResposta, sortearRamo, urlDeSaidaPermitida,
} from "./fluxo.ts";

Deno.test("resposta ignora acento, caixa e espaço", () => {
  assertEquals(normalizarResposta("  Não "), "nao");
});

Deno.test("condição pela resposta, com alternativas", () => {
  const ctx = { last_message: "Sim, quero saber mais" };
  assertEquals(avaliarCondicao({ fonte: "resposta", operador: "contem", valor: "quero, talvez" }, ctx, []), true);
  assertEquals(avaliarCondicao({ operador: "igual", valor: "sim" }, ctx, []), false);
  assertEquals(avaliarCondicao({ operador: "comeca", valor: "sim" }, ctx, []), true);
  assertEquals(avaliarCondicao({ operador: "contem", valor: "" }, ctx, []), false);
  assertEquals(avaliarCondicao({ operador: "igual", valor: "não, nao" }, { last_message: "NÃO" }, []), true);
});

Deno.test("condição por campo e por tag", () => {
  assertEquals(avaliarCondicao({ fonte: "campo", campo: "email", operador: "preenchido" }, { email: "a@b.co" }, []), true);
  assertEquals(avaliarCondicao({ fonte: "campo", campo: "email", operador: "preenchido" }, {}, []), false);
  assertEquals(avaliarCondicao({ fonte: "tag", valor: "VIP" }, {}, ["cliente", "vip"]), true);
  assertEquals(avaliarCondicao({ fonte: "tag", valor: "vip" }, {}, []), false);
});

Deno.test("URL de saída: só https público", () => {
  assertEquals(urlDeSaidaPermitida("https://hooks.zapier.com/x?token=1"), "https://hooks.zapier.com/x?token=1");
  for (const ruim of [
    "http://crm.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x",
    "https://intranet/x", "https://db.internal/x", "https://user:pw@crm.com/x", "ftp://crm.com", "", null,
  ]) {
    assertEquals(urlDeSaidaPermitida(ruim), null, String(ruim));
  }
});

Deno.test("corpo do Enviar dados: variável com ou sem aspas nunca quebra o JSON", () => {
  const ctx = { nome: 'Ana "Bia"\nSilva', idade: "30" };
  assertEquals(
    JSON.parse(montarCorpoJson('{"cliente": "{{nome}}", "idade": {{idade}}, "x": {{falta}}, "msg": "Oi {{nome}}!"}', ctx)!),
    { cliente: 'Ana "Bia"\nSilva', idade: "30", x: "", msg: 'Oi Ana "Bia"\nSilva!' },
  );
  // Aspas escapadas no modelo não confundem o que é texto.
  assertEquals(JSON.parse(montarCorpoJson('{"a": "x\\"{{idade}}"}', ctx)!), { a: 'x"30' });
  assertEquals(montarCorpoJson("não é json", ctx), null);
  assertEquals(montarCorpoJson('{"a": }', ctx), null);
});

Deno.test("randomizador respeita os pesos", () => {
  const ramos = [{ id: "a", peso: 70 }, { id: "b", peso: 30 }, { id: "c", peso: "" }];
  assertEquals(sortearRamo(ramos, 0)?.id, "a");
  assertEquals(sortearRamo(ramos, 0.69)?.id, "a");
  assertEquals(sortearRamo(ramos, 0.7)?.id, "b");
  assertEquals(sortearRamo(ramos, 0.9999)?.id, "b");
  assertEquals(sortearRamo([{ id: "a", peso: 1 }, { id: "b", peso: 3 }], 0.3)?.id, "b"); // soma fora de 100 vira proporção
  assertEquals(sortearRamo([{ id: "a", peso: 0 }]), null);
});

Deno.test("multicondição segue pelo primeiro caso que bate", () => {
  const casos = [{ id: "1", operador: "igual", valor: "sim" }, { id: "2", operador: "contem", valor: "talvez, depois" }];
  assertEquals(casoQueBate({ casos }, { last_message: "Talvez amanhã" }, [])?.id, "2");
  assertEquals(casoQueBate({ casos }, { last_message: "SIM" }, [])?.id, "1");
  assertEquals(casoQueBate({ casos }, { last_message: "não" }, []), null);
  assertEquals(casoQueBate({ fonte: "tag", casos: [{ id: "x", valor: "vip" }] }, {}, ["VIP"])?.id, "x");
});
