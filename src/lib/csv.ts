function detectDelimiter(firstLine: string): string {
  const delimiters = [';', ',', '\t', '|'];
  let best = ',', max = 0;
  for (const d of delimiters) {
    const count = firstLine.split(d).length - 1;
    if (count > max) { max = count; best = d; }
  }
  return best;
}

/**
 * CSV com aspas: `"Silva, João",119...` é uma célula só, e `""` dentro de
 * aspas vira `"`. Dividir a linha no delimitador deslocava as colunas.
 */
export function parseCSV(text: string): { headers: string[]; rows: string[][] } {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const d = detectDelimiter(firstLine);
  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = '';
  let entreAspas = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (entreAspas) {
      if (c === '"' && text[i + 1] === '"') { celula += '"'; i++; }
      else if (c === '"') entreAspas = false;
      else celula += c;
    } else if (c === '"' && celula.trim() === '') {
      entreAspas = true;
      celula = '';
    } else if (c === d) {
      linha.push(celula.trim()); celula = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      linha.push(celula.trim()); celula = '';
      if (linha.some(v => v !== '')) linhas.push(linha);
      linha = [];
    } else {
      celula += c;
    }
  }
  linha.push(celula.trim());
  if (linha.some(v => v !== '')) linhas.push(linha);

  if (!linhas.length) return { headers: [], rows: [] };
  const [headers, ...rows] = linhas;
  return { headers, rows };
}
