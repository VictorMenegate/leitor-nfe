/** Conta exata com os decimais do XML (até 10 casas): BigInt por dentro, centavos inteiros por fora. */
export class ErroDecimal extends Error {}

function abrir(t: string): { n: bigint; casas: number } {
  const m = /^(-?)(\d{1,15})(?:\.(\d{1,10}))?$/.exec(t.trim())
  if (!m) throw new ErroDecimal(`Número inválido: “${t.slice(0, 30)}”`)
  const f = m[3] ?? ''
  const n = BigInt(m[2]! + f)
  return { n: m[1] ? -n : n, casas: f.length }
}
/** Divide por 10^casas, com meio para longe do zero. */
function reduzir(n: bigint, casas: number): number {
  const d = 10n ** BigInt(casas)
  const abs = n < 0n ? -n : n
  const q = (abs * 2n + d) / (d * 2n)
  return Number(n < 0n ? -q : q)
}
export function paraCentavos(t: string | undefined): number {
  if (t === undefined) return 0
  const { n, casas } = abrir(t)
  return reduzir(n * 100n, casas)
}
export function vezes(quantidade: string, unitario: string): number {
  const a = abrir(quantidade)
  const b = abrir(unitario)
  return reduzir(a.n * b.n * 100n, a.casas + b.casas)
}
export function percentual(base: number, aliquota: string): number {
  const a = abrir(aliquota)
  return reduzir(BigInt(base) * a.n, a.casas + 2)
}
export const paraXml = (centavos: number) => {
  const a = String(Math.abs(centavos)).padStart(3, '0')
  return `${centavos < 0 ? '-' : ''}${a.slice(0, -2)}.${a.slice(-2)}`
}
/** Reparte sem perder centavo: a sobra vai para os últimos. */
export function ratear(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0)
  let resto = total
  let falta = soma
  return pesos.map((p) => {
    const parte = falta ? Math.round((resto * p) / falta) : 0
    resto -= parte
    falta -= p
    return parte
  })
}
