import { describe, expect, it } from 'vitest';
import { iniciais } from '@/hooks/useMeuPerfil';

describe('iniciais', () => {
  it('pega nome e sobrenome, ou só a primeira letra do e-mail', () => {
    expect(iniciais('Daniel Tavares dos Anjos')).toBe('DT');
    expect(iniciais('diego')).toBe('D');
    expect(iniciais('mateus.milagre@viverdeia.ai')).toBe('M');
    expect(iniciais('  ')).toBe('?');
  });
});
