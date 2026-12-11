import { describe, expect, it } from 'vitest';
import { marcarRespostas, respostasPorVariacao } from '@/lib/taxaResposta';

const envio = (phone_number: string, sent_at: string) => ({ phone_number, sent_at });

describe('marcarRespostas', () => {
  it('conta a resposta que chega depois do envio, com ou sem o 9º dígito', () => {
    const r = marcarRespostas(
      [envio('+55 11 98888-7777', '2026-10-01T10:00:00Z'), envio('5511977776666', '2026-10-01T10:00:00Z')],
      [{ phone: '551188887777', created_at: '2026-10-01T11:00:00Z' }],
    );
    expect(r.map((e) => e.respondeu)).toEqual([true, false]);
  });

  it('não conta mensagem anterior ao envio', () => {
    const r = marcarRespostas(
      [envio('5511988887777', '2026-10-01T10:00:00Z')],
      [{ phone: '5511988887777', created_at: '2026-10-01T09:00:00Z' }],
    );
    expect(r[0].respondeu).toBe(false);
  });

  it('dá a resposta só ao último envio antes dela', () => {
    const r = marcarRespostas(
      [envio('5511988887777', '2026-10-01T10:00:00Z'), envio('5511988887777', '2026-10-05T10:00:00Z')],
      [{ phone: '5511988887777', created_at: '2026-10-06T10:00:00Z' }],
    );
    expect(r.map((e) => e.respondeu)).toEqual([false, true]);
  });
});

describe('respostasPorVariacao', () => {
  it('agrupa por variação, ignora quem não recebeu e põe a maior taxa primeiro', () => {
    const envios = [
      { id: 'a', status: 'read', variation_indices: [0, 1] },
      { id: 'b', status: 'delivered', variation_indices: [0, 1] },
      { id: 'c', status: 'sent', variation_indices: [1, 0] },
      { id: 'd', status: 'failed', variation_indices: [1, 0] },
      { id: 'e', status: 'sent', variation_indices: null },
    ];
    const r = respostasPorVariacao(envios, new Set(['a', 'c']));
    expect(r.map((v) => [v.chave, v.enviados, v.responderam])).toEqual([['2·1', 1, 1], ['1·2', 2, 1]]);
  });
});
