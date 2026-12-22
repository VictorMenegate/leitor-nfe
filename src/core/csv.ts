/** CSV para planilha em português: BOM, ponto e vírgula, vírgula decimal. */
function celula(v: string | number): string {
  if (typeof v === 'number') return String(v)
  // Nome de cliente que começa com “=” viraria fórmula na planilha.
  const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[";\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
}
/** Valor em centavos já no formato da planilha; passa por fora da trava de fórmula. */
export const valorCsv = (centavos: number) => ({ bruto: (centavos / 100).toFixed(2).replace('.', ',') })
export const csv = (linhas: (string | number | { bruto: string })[][]) =>
  `\uFEFF${linhas.map((l) => l.map((c) => (typeof c === 'object' ? c.bruto : celula(c))).join(';')).join('\r\n')}\r\n`
