import { describe, expect, it } from 'vitest';
import { erroDaEquipe, erroDaSenha } from '@/lib/erros';

describe('erros das Configurações', () => {
  it('traduz os erros das RPCs da equipe', () => {
    expect(erroDaEquipe('ultimo_admin')).toBe('A instalação precisa de pelo menos um administrador.');
    expect(erroDaEquipe('P0001: nao_remove_a_si_mesmo')).toBe('Você não pode remover o seu próprio acesso.');
    expect(erroDaEquipe('timeout')).toMatch(/demorou/);
  });

  it('traduz os erros de troca de senha', () => {
    expect(erroDaSenha('New password should be different from the old password.')).toBe('A nova senha precisa ser diferente da atual.');
    expect(erroDaSenha('Password should be at least 6 characters')).toMatch(/^Senha fraca/);
    expect(erroDaSenha('Reauthentication needed')).toMatch(/^Por segurança/);
    expect(erroDaSenha('boom')).toMatch(/Tente de novo/);
  });
});
