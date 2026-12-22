import { describe, expect, test } from 'vitest'
import { abrirChave, chaveValida, documentoValido, dvCnpj, dvCpf, formatarChave, formatarDocumento, montarChave } from '../src/core/chave.ts'
import { barras, PADROES, simbolos } from '../src/core/code128.ts'
import { paraCentavos, paraXml, percentual, ratear, vezes } from '../src/core/decimal.ts'

const base = { uf: '35', anoMes: '2612', emitente: '11222333000181', modelo: '55', serie: 1, numero: 1234, tpEmis: '1', codigo: '87654321' }
const alfa = { ...base, emitente: '12ABC34501DE35' }

describe('CNPJ e CPF', () => {
  test('numérico, alfanumérico e CPF', () => {
    expect(dvCnpj('112223330001')).toBe('81')
    expect(dvCnpj('12ABC34501DE')).toBe('35')
    expect(dvCpf('111444777')).toBe('35')
    for (const d of ['11222333000181', '12ABC34501DE35', '11144477735']) expect(documentoValido(d)).toBe(true)
  })
  test.each(['11222333000182', '12ABC34501DE36', '12abc34501de35', '12ABC34501DE3X', '00000000000000', '11111111111', '123', ''])('recusa %j', (d) => expect(documentoValido(d)).toBe(false))
  test('formata', () => {
    expect(formatarDocumento('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
    expect(formatarDocumento('11144477735')).toBe('111.444.777-35')
  })
})

describe('chave de acesso', () => {
  // Conta feita à mão: 43 vezes o dígito 1 soma 5 ciclos de 44 mais 2+3+4 = 229; 229 mod 11 = 9; dígito 2.
  test('dígito conferido à mão', () => {
    expect(chaveValida(`${'1'.repeat(43)}2`)).toBe(true)
    expect(chaveValida('0'.repeat(44))).toBe(true)
  })
  test('ida e volta, com CNPJ numérico e alfanumérico', () => {
    for (const p of [base, alfa]) {
      const c = montarChave(p)
      expect(c).toHaveLength(44)
      expect(chaveValida(c)).toBe(true)
      expect(abrirChave(c)).toEqual({ ...p, dv: c[43] })
    }
  })
  test('CPF de produtor entra com zeros à esquerda', () => expect(abrirChave(montarChave({ ...base, emitente: '11144477735', serie: 920 }))!.emitente).toBe('00011144477735'))
  test('acusa qualquer dígito trocado da chave numérica', () => {
    const c = montarChave(base)
    for (let i = 0; i < 43; i++) {
      const outro = c.slice(0, i) + ((Number(c[i]) + 1) % 10) + c.slice(i + 1)
      // Resto 0 e resto 1 dão o mesmo dígito 0: é a única troca que o módulo 11 deixa passar.
      if (chaveValida(outro)) expect(c[43]).toBe('0')
    }
  })
  test('letra só vale nas 12 primeiras posições do CNPJ', () => {
    const c = montarChave(alfa)
    for (const i of [0, 5, 18, 19, 20, 43]) expect(abrirChave(c.slice(0, i) + 'A' + c.slice(i + 1))).toBeNull()
    expect(abrirChave(c.toLowerCase())).toBeNull()
    expect(abrirChave(c.slice(1))).toBeNull()
  })
  test('formata em blocos de quatro', () => expect(formatarChave(montarChave(base)).split(' ')).toHaveLength(11))
})

/** Decodificador independente: lê larguras, não os códigos que o gerador escolheu. */
function decodificarBarras(texto: string) {
  const { barras: b, largura } = barras(texto)
  const larguras: number[] = []
  b.forEach((x, i) => { larguras.push(x.l); const prox = b[i + 1]; if (prox) larguras.push(prox.x - x.x - x.l) })
  expect(b.at(-1)!.x + b.at(-1)!.l + 10).toBe(largura)
  const codigos: number[] = []
  for (let i = 0; i < larguras.length - 7; i += 6) codigos.push(PADROES.indexOf(larguras.slice(i, i + 6).join('')))
  expect(larguras.slice(-7).join('')).toBe('2331112')
  const soma = codigos.pop()
  expect(codigos.reduce((s, c, i) => s + c * Math.max(1, i), 0) % 103).toBe(soma)
  let conj = codigos.shift() === 105 ? 'C' : 'B'
  let r = ''
  for (const c of codigos) {
    if (conj === 'C' && c === 100) conj = 'B'
    else if (conj === 'B' && c === 99) conj = 'C'
    else r += conj === 'C' ? String(c).padStart(2, '0') : String.fromCharCode(c + 32)
  }
  return r
}
describe('Code 128', () => {
  test('tabela íntegra: 107 padrões distintos, 11 módulos, barras em número par', () => {
    expect(new Set(PADROES).size).toBe(107)
    for (const p of PADROES.slice(0, 106)) {
      const d = [...p].map(Number)
      expect(d.reduce((a, b) => a + b, 0)).toBe(11)
      expect((d[0]! + d[2]! + d[4]!) % 2).toBe(0)
    }
  })
  test('“PJJ123C”: dígito 54 começando em A, logo 55 em B', () => expect(simbolos('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]))
  test('chave numérica cabe toda no conjunto C', () => expect(simbolos(montarChave(base))).toHaveLength(1 + 22 + 2))
  test.each([montarChave(base), montarChave(alfa), 'A', '1', '12', '123', 'AB1234567C', '12A34', ' ~'])('ida e volta de %s', (t) => expect(decodificarBarras(t)).toBe(t))
  test('recusa o que não cabe', () => { for (const t of ['', 'ç', 'a\nb']) expect(() => simbolos(t)).toThrow() })
})

describe('decimais', () => {
  test('centavos sem passar por ponto flutuante', () => {
    expect([paraCentavos('1.005'), paraCentavos('0.1'), paraCentavos('10'), paraCentavos('-1.005'), paraCentavos(undefined)]).toEqual([101, 10, 1000, -101, 0])
    expect(vezes('3.0000', '0.3350000000')).toBe(101)
    expect(vezes('1.0000', '1.0050000000')).toBe(101)
    expect(percentual(12345, '18.0000')).toBe(2222)
  })
  test.each(['', '1,50', '1e3', 'abc', '1.', '.5', '1.12345678901'])('recusa %j', (t) => expect(() => paraCentavos(t)).toThrow('Número inválido'))
  test('escreve de volta', () => expect([paraXml(5), paraXml(-1234), paraXml(100)]).toEqual(['0.05', '-12.34', '1.00']))
  test('rateio fecha sempre', () => {
    expect(ratear(100, [1, 1, 1])).toEqual([33, 34, 33])
    expect(ratear(0, [1, 2])).toEqual([0, 0])
    expect(ratear(10, [0, 0])).toEqual([0, 0])
    for (let t = 0; t < 200; t++) expect(ratear(t, [7, 1, 13, 3]).reduce((a, b) => a + b, 0)).toBe(t)
  })
})
