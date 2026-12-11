import { describe, it, expect } from "vitest";
import { formatarTelefone, normalizarTelefone } from "@/lib/phoneUtils";
import { parseCSV } from "@/lib/csv";
import { containsEmoji } from "@/lib/templateValidation";

describe("containsEmoji", () => {
  it("dá a mesma resposta em chamadas seguidas", () => {
    expect(containsEmoji("Responda SAIR 🙂")).toBe(true);
    expect(containsEmoji("🎉 Oferta")).toBe(true);
    expect(containsEmoji("sem emoji")).toBe(false);
  });
});

describe("normalizarTelefone", () => {
  it("padroniza número brasileiro em qualquer formato", () => {
    expect(normalizarTelefone("(11) 99999-8888")).toBe("5511999998888");
    expect(normalizarTelefone("011 99999-8888")).toBe("5511999998888");
    expect(normalizarTelefone("+55 11 99999-8888")).toBe("5511999998888");
    expect(normalizarTelefone("11 9999-8888")).toBe("5511999998888"); // celular antigo ganha o 9
  });

  it("não transforma número internacional em brasileiro", () => {
    expect(normalizarTelefone("+1 415 555 2671")).toBe("14155552671");
    expect(normalizarTelefone("00351 912 345 678")).toBe("351912345678");
  });
});

describe("parseCSV", () => {
  it("respeita aspas, aspas escapadas e linhas vazias", () => {
    const { headers, rows } = parseCSV('nome,telefone\n"Silva, João",11999998888\n\n"Diz ""oi""",11888887777\r\n');
    expect(headers).toEqual(["nome", "telefone"]);
    expect(rows).toEqual([
      ["Silva, João", "11999998888"],
      ['Diz "oi"', "11888887777"],
    ]);
  });

  it("detecta ponto e vírgula como delimitador", () => {
    expect(parseCSV("a;b\n1;2").rows).toEqual([["1", "2"]]);
  });
});

describe("formatarTelefone", () => {
  it("formata o brasileiro e põe + no internacional", () => {
    expect(formatarTelefone("5511988015081")).toBe("+55 11 98801-5081");
    expect(formatarTelefone("551133334444")).toBe("+55 11 3333-4444");
    expect(formatarTelefone("14155552671")).toBe("+14155552671");
    expect(formatarTelefone("+55 11 98801-5081")).toBe("+55 11 98801-5081");
  });
});
