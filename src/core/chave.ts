/** Chave de acesso e CNPJ/CPF. Letra vale o código ASCII menos 48, a regra do CNPJ alfanumérico; dígito cai no próprio valor. */
const val = (c: string) => c.charCodeAt(0) - 48
function mod11(texto: string, pesoMax: number): number {
  let soma = 0
  let peso = 2
  for (let i = texto.length - 1; i >= 0; i--) {
    soma += val(texto[i]!) * peso
    peso = peso === pesoMax ? 2 : peso + 1
  }
  const r = soma % 11
  return r < 2 ? 0 : 11 - r
}

export const dvCnpj = (doze: string) => { const a = mod11(doze, 9); return `${a}${mod11(doze + a, 9)}` }
export const dvCpf = (nove: string) => { const a = mod11(nove, 11); return `${a}${mod11(nove + a, 11)}` }
export function documentoValido(doc: string): boolean {
  if (/^(.)\1*$/.test(doc)) return false
  if (/^\d{11}$/.test(doc)) return dvCpf(doc.slice(0, 9)) === doc.slice(9)
  return /^[0-9A-Z]{12}\d{2}$/.test(doc) && dvCnpj(doc.slice(0, 12)) === doc.slice(12)
}
export function formatarDocumento(d: string): string {
  if (d.length === 11) return d.replace(/(.{3})(.{3})(.{3})(.{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5')
  return d
}

export interface PartesChave { uf: string; anoMes: string; emitente: string; modelo: string; serie: number; numero: number; tpEmis: string; codigo: string; dv: string }

export const dvChave = (c43: string) => String(mod11(c43, 9))
/** Só as 12 primeiras posições do CNPJ aceitam letra. */
export const formatoChave = (c: string) => /^\d{6}[0-9A-Z]{12}\d{26}$/.test(c)
export const chaveValida = (c: string) => formatoChave(c) && dvChave(c.slice(0, 43)) === c[43]

export function abrirChave(c: string): PartesChave | null {
  if (!formatoChave(c)) return null
  return {
    uf: c.slice(0, 2), anoMes: c.slice(2, 6), emitente: c.slice(6, 20), modelo: c.slice(20, 22),
    serie: Number(c.slice(22, 25)), numero: Number(c.slice(25, 34)), tpEmis: c[34]!, codigo: c.slice(35, 43), dv: c[43]!,
  }
}
export function montarChave(p: Omit<PartesChave, 'dv'>): string {
  const c = p.uf + p.anoMes + p.emitente.padStart(14, '0') + p.modelo + String(p.serie).padStart(3, '0') + String(p.numero).padStart(9, '0') + p.tpEmis + p.codigo.padStart(8, '0')
  return c + dvChave(c)
}
export const formatarChave = (c: string) => c.replace(/(.{4})(?=.)/g, '$1 ')
