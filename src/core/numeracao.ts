/** Numeração de uma série como intervalos: um salto de um milhão custa o mesmo que um de um. */
export interface Uso { n: number; chave: string; em: string }
export interface Faixa { ini: number; fim: number }
export interface Furo extends Faixa { quantos: number; anterior?: Uso; seguinte?: Uso }
export interface Numeracao { primeiro: number; ultimo: number; usados: number; furos: Furo[]; repetidos: number[]; soEvento: Uso[]; inutilizadaUsada: number[] }

export function analisar(usos: Uso[], inutilizadas: Faixa[], eventos: Uso[] = []): Numeracao | null {
  const notas = [...usos].sort((a, b) => a.n - b.n || a.em.localeCompare(b.em))
  const usados = new Set(notas.map((u) => u.n))
  const soEvento = [...new Map(eventos.filter((e) => !usados.has(e.n)).map((e) => [e.n, e])).values()].sort((a, b) => a.n - b.n)
  const cobertos: Faixa[] = [...notas, ...soEvento].map((u) => ({ ini: u.n, fim: u.n })).concat(inutilizadas).sort((a, b) => a.ini - b.ini)
  if (!cobertos.length) return null

  const furos: Furo[] = []
  let ate = cobertos[0]!.ini - 1
  for (const c of cobertos) {
    if (c.ini > ate + 1) {
      const ini = ate + 1
      const fim = c.ini - 1
      furos.push({ ini, fim, quantos: fim - ini + 1, anterior: notas.findLast((u) => u.n < ini), seguinte: notas.find((u) => u.n > fim) })
    }
    ate = Math.max(ate, c.fim)
  }
  return {
    primeiro: cobertos[0]!.ini, ultimo: ate, usados: usados.size, furos, soEvento,
    repetidos: [...new Set(notas.filter((u, i) => notas[i - 1]?.n === u.n && notas[i - 1]!.chave !== u.chave).map((u) => u.n))],
    inutilizadaUsada: [...usados].filter((n) => inutilizadas.some((f) => n >= f.ini && n <= f.fim)),
  }
}
export const faixa = (f: Faixa) => (f.ini === f.fim ? String(f.ini) : `${f.ini} a ${f.fim}`)
