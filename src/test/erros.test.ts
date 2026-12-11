import { describe, expect, it } from 'vitest';
import { explicarErro } from '@/lib/erros';

describe('explicarErro', () => {
  it('traduz o erro técnico conhecido', () => {
    expect(explicarErro(new TypeError('Failed to fetch'))).toMatch(/Sem conexão/);
    expect(explicarErro({ message: 'new row violates row-level security policy', code: '42501' })).toMatch(/permissão/);
    expect(explicarErro(new Error('duplicate key value violates unique constraint "x"'))).toMatch(/Já existe/);
  });

  it('deixa passar o motivo que já vem em português', () => {
    expect(explicarErro(new Error('Token inválido na Meta: gere um novo'))).toBe('Token inválido na Meta: gere um novo');
  });

  it('esconde o texto cru em inglês e diz o que fazer', () => {
    expect(explicarErro(new Error('Edge Function returned a non-2xx status code'))).toMatch(/Tente de novo/);
    expect(explicarErro(undefined)).toMatch(/Tente de novo/);
  });
});
