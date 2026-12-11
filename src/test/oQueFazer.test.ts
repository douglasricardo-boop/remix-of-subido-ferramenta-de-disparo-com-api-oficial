import { describe, expect, it } from 'vitest';
import { oQueFazer } from '@/lib/oQueFazer';

const campanha = (id: string, status: string, sent_count: number, failed_count = 0, total_recipients = sent_count) =>
  ({ id, name: id, status, sent_count, failed_count, total_recipients });

const base = { canais: 1, canaisConectados: 1, respondidos: 0, temFluxoAtivo: true, campanhas: [], respostas: new Map<string, number>() };

describe('oQueFazer', () => {
  it('canal desconectado vem antes de tudo', () => {
    expect(oQueFazer({ ...base, canaisConectados: 0, respondidos: 3, temFluxoAtivo: false })?.rota).toBe('/instances');
  });

  it('resposta sem fluxo ativo pede um fluxo', () => {
    expect(oQueFazer({ ...base, respondidos: 3, temFluxoAtivo: false })?.titulo).toBe('3 pessoas responderam e nenhum fluxo está ativo');
    expect(oQueFazer({ ...base, respondidos: 3, temFluxoAtivo: false })?.rota).toBe('/flows');
  });

  it('falha pequena não vira alerta; falha relevante vira', () => {
    expect(oQueFazer({ ...base, campanhas: [campanha('a', 'completed', 100, 4, 104)] })).toBeNull();
    expect(oQueFazer({ ...base, campanhas: [campanha('a', 'completed', 40, 10, 50)] })?.titulo).toBe('10 envios falharam em "a"');
  });

  it('aponta a campanha com a maior taxa de resposta', () => {
    const r = oQueFazer({
      ...base,
      campanhas: [campanha('a', 'completed', 100), campanha('b', 'completed', 50), campanha('c', 'completed', 5)],
      respostas: new Map([['a', 10], ['b', 9], ['c', 5]]),
    });
    expect(r?.titulo).toBe('"b" tem a maior taxa de resposta: 18%');
  });

  it('sem nada a fazer, não mostra o bloco', () => {
    expect(oQueFazer(base)).toBeNull();
  });
});
