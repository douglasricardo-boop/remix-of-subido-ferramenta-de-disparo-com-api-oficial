import { describe, expect, it } from 'vitest';
import { achatarJson, camposDisponiveis, inserirNoCursor } from '@/components/flow/variaveis';

const no = (type: string, config: Record<string, unknown>) => ({ type, data: { config } });

describe('camposDisponiveis', () => {
  it('junta contato, personalizados e campos do fluxo sem repetir', () => {
    const campos = camposDisponiveis(
      ['F_Name', 'empresa', 'plano'],
      [no('save_reply', { campo: 'email' }), no('save_reply', { campo: 'plano' }), no('ai', { campo: 'resumo' }),
        no('trigger', { mapeamento: { 'data.phone': 'telefone', 'data.cpf': 'cpf' } })],
    );
    const por = (g: string) => campos.filter((c) => c.grupo === g).map((c) => c.chave);
    expect(por('Contato')).toEqual(['nome', 'primeiro_nome', 'telefone', 'empresa', 'cidade', 'ultima_resposta']);
    expect(por('Campos personalizados')).toEqual(['F_Name', 'plano']);
    expect(por('Deste fluxo')).toEqual(['email', 'resumo', 'cpf']);
    expect(por('Fluxo')).toEqual([]);
  });

  it('inclui fluxo_id e execucao_id só quando pedido', () => {
    expect(camposDisponiveis([], [], true).filter((c) => c.grupo === 'Fluxo').map((c) => c.chave))
      .toEqual(['fluxo_id', 'execucao_id']);
  });
});

describe('inserirNoCursor', () => {
  it('insere no cursor e troca a seleção', () => {
    expect(inserirNoCursor('Oi !', 3, 3, '{{nome}}')).toEqual({ valor: 'Oi {{nome}}!', cursor: 11 });
    expect(inserirNoCursor('Oi FULANO!', 3, 9, '{{nome}}')).toEqual({ valor: 'Oi {{nome}}!', cursor: 11 });
  });
});

describe('achatarJson', () => {
  it('lista as folhas com o caminho que o servidor lê', () => {
    expect(achatarJson({
      data: { lead: { phone: '11999', tags: ['a', 'b'], ativo: true, vazio: null } },
      itens: [{ nome: 'X' }],
    })).toEqual([
      { caminho: 'data.lead.phone', exemplo: '11999' },
      { caminho: 'data.lead.tags', exemplo: 'a, b' },
      { caminho: 'data.lead.ativo', exemplo: 'true' },
      { caminho: 'data.lead.vazio', exemplo: '' },
      { caminho: 'itens.0.nome', exemplo: 'X' },
    ]);
  });

  it('para no nível 6 e em 100 linhas', () => {
    expect(achatarJson({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } })).toEqual([]);
    expect(achatarJson(Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`k${i}`, i])))).toHaveLength(100);
  });
});
