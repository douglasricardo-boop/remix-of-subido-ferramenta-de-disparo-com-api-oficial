import { describe, expect, it } from 'vitest';
import { saidasDoCard } from '@/components/flow/tiposDeCard';

const ids = (type: string, config: Record<string, unknown>) => saidasDoCard(type, config).map((s) => s.id);

describe('saidasDoCard', () => {
  it('mensagem sem espera mantém a saída única sem id', () => {
    expect(ids('message', {})).toEqual([undefined]);
  });

  it('mensagem esperando resposta, com e sem um caminho por botão', () => {
    expect(ids('message', { wait_for_reply: true })).toEqual(['default', 'timeout']);
    const porBotao = saidasDoCard('message', { wait_for_reply: true, ramificar_botoes: true, botoes: ['Sim', 'Não'] });
    expect(porBotao.map((s) => [s.id, s.rotulo])).toEqual([
      ['botao:0', 'Sim'], ['botao:1', 'Não'], ['default', 'Outra resposta'], ['timeout', 'Sem resposta'],
    ]);
    // Botões só valem para template.
    expect(ids('message', { wait_for_reply: true, ramificar_botoes: true, botoes: ['Sim'], content_type: 'text' }))
      .toEqual(['default', 'timeout']);
  });

  it('intervalo tem sempre as duas pontas, com rótulo só no modo resposta', () => {
    expect(saidasDoCard('delay', {}).map((s) => [s.id, s.rotulo])).toEqual([['replied', undefined], ['timeout', undefined]]);
    expect(saidasDoCard('delay', { wait_mode: 'reply_or_timeout' }).map((s) => s.rotulo)).toEqual(['Respondeu', 'Sem resposta']);
  });

  it('condição tem Sim e Não; Fim não tem saída', () => {
    expect(ids('condition', {})).toEqual(['true', 'false']);
    expect(ids('end', {})).toEqual([]);
  });
});
