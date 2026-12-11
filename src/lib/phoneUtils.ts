/**
 * Normalizes Brazilian phone numbers to E.164 format without the '+' sign.
 */
export function normalizeBrazilianPhone(raw: string): string | null {
  // Zero à esquerda é prefixo de operadora/DDD ("011 9..."), não parte do número.
  let digits = raw.replace(/\D/g, '').replace(/^0+/, '');

  if (digits.startsWith('55') && digits.length > 11) {
    digits = digits.slice(2);
  }

  if (digits.length < 10 || digits.length > 11) {
    return null;
  }

  if (digits.length === 10) {
    const ddd = digits.slice(0, 2);
    const number = digits.slice(2);
    const firstDigit = parseInt(number[0], 10);
    if (firstDigit >= 6) {
      digits = ddd + '9' + number;
    }
  }

  return '55' + digits;
}

export function isValidBrazilianPhone(raw: string): boolean {
  return normalizeBrazilianPhone(raw) !== null;
}

/**
 * O telefone como o sistema grava e compara (contatos, destinatários, webhook):
 * só dígitos, com DDI. Sem DDI explícito ("+" ou "00"), assume Brasil.
 * Decidir isso uma vez, na entrada, evita adivinhar depois — um +1 de 11
 * dígitos virava número brasileiro do DDD 14 na hora do envio.
 */
export function normalizarTelefone(raw: string): string {
  const internacional = /^\s*(\+|00)/.test(raw);
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  if (internacional && !digits.startsWith('55')) return digits;
  return normalizeBrazilianPhone(digits) ?? digits;
}

/** Telefone gravado (só dígitos, com DDI) para ler na tela: "+55 11 98801-5081". O que não for só dígitos fica como veio. */
export function formatarTelefone(telefone: string): string {
  if (!/^\d{8,15}$/.test(telefone)) return telefone;
  const br = telefone.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return br ? `+55 ${br[1]} ${br[2]}-${br[3]}` : `+${telefone}`;
}
