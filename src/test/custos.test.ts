import { describe, expect, it } from 'vitest';
import { calcularCustos, calcularCustosIa, lerPrecos, lerPrecosIa, PRECO_IA_PADRAO, PRECO_PADRAO } from '@/lib/custos';

const origem = (id: string, template_name: string | null) => ({ id, nome: id, template_name, template_language: 'pt_BR' });

describe('calcularCustos', () => {
  it('cobra cada envio pela categoria do template e agrupa por mês', () => {
    const r = calcularCustos(
      [origem('promo', 'oferta'), origem('aviso', 'lembrete')],
      [{ name: 'oferta', language: 'pt_BR', category: 'MARKETING' }, { name: 'lembrete', language: 'pt_BR', category: 'utility' }],
      [
        { origem: 'promo', sent_at: '2026-09-15T12:00:00Z' },
        { origem: 'promo', sent_at: '2026-10-01T10:00:00Z' },
        { origem: 'aviso', sent_at: '2026-10-02T10:00:00Z' },
        { origem: 'texto', sent_at: '2026-10-02T10:00:00Z' },
      ],
    );
    expect(r.porCategoria.MARKETING).toBeCloseTo(2 * PRECO_PADRAO.MARKETING);
    expect(r.porCategoria.UTILITY).toBeCloseTo(PRECO_PADRAO.UTILITY);
    expect(r.mensagensPorCategoria).toEqual({ MARKETING: 2, UTILITY: 1, AUTHENTICATION: 0 });
    expect(r.total).toBeCloseTo(2 * PRECO_PADRAO.MARKETING + PRECO_PADRAO.UTILITY);
    expect(r.porMes.map((m) => m.mes)).toEqual(['2026-09', '2026-10']);
    expect(r.porOrigem.map((o) => [o.id, o.mensagens])).toEqual([['promo', 2], ['aviso', 1]]);
  });

  it('template sem categoria conhecida conta como marketing', () => {
    const r = calcularCustos([origem('x', 'sumiu')], [], [{ origem: 'x', sent_at: '2026-10-01T10:00:00Z' }]);
    expect(r.porOrigem[0].categoria).toBe('MARKETING');
  });

  it('com webhook confirmando entregas, "sent" sem entrega não é cobrado', () => {
    const t = [{ name: 'oferta', language: 'pt_BR', category: 'MARKETING' }];
    const quando = '2026-10-01T10:00:00Z';
    const r = calcularCustos([origem('com', 'oferta'), origem('sem', 'oferta')], t, [
      { origem: 'com', sent_at: quando, status: 'delivered' },
      { origem: 'com', sent_at: quando, status: 'read' },
      { origem: 'com', sent_at: quando, status: 'sent' },
      { origem: 'sem', sent_at: quando, status: 'sent' },
    ]);
    expect(Object.fromEntries(r.porOrigem.map((o) => [o.id, o.mensagens]))).toEqual({ com: 2, sem: 1 });
  });

  it('usa os preços salvos', () => {
    const r = calcularCustos([origem('x', null)], [], [{ origem: 'x', sent_at: '2026-10-01T10:00:00Z' }],
      { MARKETING: 1, UTILITY: 0, AUTHENTICATION: 0 });
    expect(r.total).toBe(1);
  });
});

describe('lerPrecos', () => {
  it('completa com o padrão o que faltar ou vier inválido', () => {
    expect(lerPrecos('{"MARKETING":0.4,"UTILITY":-1}')).toEqual({ ...PRECO_PADRAO, MARKETING: 0.4 });
    expect(lerPrecos('não é json')).toEqual(PRECO_PADRAO);
    expect(lerPrecos(null)).toEqual(PRECO_PADRAO);
  });
});

describe('calcularCustosIa', () => {
  const uso = (modelo: string, tokens_entrada: number, tokens_saida: number, caracteres = 0) =>
    ({ created_at: '2026-10-15T12:00:00Z', funcao: 'fluxo_ia', modelo, tokens_entrada, tokens_saida, caracteres });
  const precos = { dolar: 5, tokens: { m: [2, 10] as [number, number] }, caracteres: { voz: 0.1 } };

  it('converte tokens e caracteres para reais e agrupa por função e modelo', () => {
    const r = calcularCustosIa([uso('m', 1_000_000, 100_000), uso('m', 0, 0), uso('voz', 0, 0, 2000)], precos);
    // m: (1M × 2 + 100k × 10) / 1M = US$ 3 → R$ 15; voz: 2000 × 0,1 / 1000 = US$ 0,2 → R$ 1
    expect(r.total).toBeCloseTo(16);
    expect(r.porUso.map((u) => [u.modelo, u.chamadas])).toEqual([['m', 2], ['voz', 1]]);
    expect(r.porMes.get('2026-10')).toBeCloseTo(16);
    expect(r.semPreco).toEqual([]);
  });

  it('modelo sem preço aparece em semPreco e não soma', () => {
    const r = calcularCustosIa([uso('novo', 1000, 1000)], precos);
    expect(r.total).toBe(0);
    expect(r.semPreco).toEqual(['novo']);
  });
});

describe('lerPrecosIa', () => {
  it('sobrepõe o salvo ao padrão e ignora o inválido', () => {
    const r = lerPrecosIa('{"dolar":0,"tokens":{"gpt-5":[1,8],"x":[1]},"caracteres":{"eleven_multilingual_v2":0.08}}');
    expect(r.dolar).toBe(PRECO_IA_PADRAO.dolar);
    expect(r.tokens['gpt-5']).toEqual([1, 8]);
    expect(r.tokens.x).toBeUndefined();
    expect(r.caracteres.eleven_multilingual_v2).toBe(0.08);
    expect(lerPrecosIa('lixo')).toEqual(PRECO_IA_PADRAO);
  });
});
