import { describe, expect, test } from 'vitest'
import { achar, decodificar, ErroXml, lerXml, texto, todos } from '../src/core/xml.ts'

describe('leitura', () => {
  test('elementos, atributos, texto e prefixo de namespace', () => {
    const r = lerXml(`\uFEFF<?xml version="1.0"?>\n<n:a xmlns:n="urn:x" Id='1 &lt; 2'><b/><c >oi &amp; &#233;&#xE3;</c><b>2</b></n:a>\n<!-- fim -->`)
    expect(r.nome).toBe('a')
    expect(r.attrs.get('Id')).toBe('1 < 2')
    expect(texto(r, 'c')).toBe('oi & éã')
    expect(todos(r, 'b')).toHaveLength(2)
    expect(achar(r, 'c/x/y')).toBeUndefined()
  })
  test('CDATA não é interpretado e comentário some', () => {
    expect(texto(lerXml('<a><b><![CDATA[<x>&amp;]]><!-- <c> --> fim</b></a>'), 'b')).toBe('<x>&amp; fim')
  })
  test('nomes que existem em Object não confundem', () => {
    const r = lerXml('<a __proto__="1" constructor="2"/>')
    expect([...r.attrs]).toEqual([['__proto__', '1'], ['constructor', '2']])
    expect(() => lerXml('<a>&constructor;</a>')).toThrow('Entidade não permitida')
  })
})

describe('recusas', () => {
  test.each([
    ['DOCTYPE', '<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>', 'DOCTYPE'],
    ['DOCTYPE minúsculo', '<!doctype a><a/>', 'DOCTYPE'],
    ['DOCTYPE no meio', '<a><!DOCTYPE a></a>', 'DOCTYPE'],
    ['entidade desconhecida', '<a>&x;</a>', 'Entidade não permitida'],
    ['e comercial solto', '<a>Tinta & Papel</a>', 'solto'],
    ['caractere nulo por referência', '<a>&#0;</a>', 'Caractere inválido'],
    ['substituto por referência', '<a>&#xD800;</a>', 'Caractere inválido'],
    ['caractere de controle', '<a>\u0001</a>', 'controle'],
    ['fechamento trocado', '<a><b></a></b>', 'Esperava </b>'],
    ['sem fechar', '<a><b></b>', 'Faltou fechar <a>'],
    ['fechamento sobrando', '</a>', 'sem abertura'],
    ['duas raízes', '<a/><b/>', 'Mais de um'],
    ['texto fora', '<a/>x', 'fora do elemento'],
    ['CDATA fora', '<![CDATA[x]]><a/>', 'fora do elemento'],
    ['atributo repetido', '<a b="1" b="2"/>', 'repetido'],
    ['atributo sem aspas', '<a b=1/>', 'sem aspas'],
    ['atributos colados', '<a b="1"c="2"/>', 'espaço'],
    ['menor que em atributo', '<a b="<"/>', 'dentro de atributo'],
    ['tag cortada', '<a b="1"', 'sem fim'],
    ['comentário cortado', '<a><!-- ', 'sem fim'],
    ['vazio', '  \n', 'vazio'],
    ['não é XML', 'chave;numero', 'fora do elemento'],
  ])('%s', (_, xml, msg) => {
    expect(() => lerXml(xml)).toThrow(ErroXml)
    expect(() => lerXml(xml)).toThrow(msg)
  })
  test('o erro diz a linha e a coluna', () => {
    expect(() => lerXml('<a>\n  <b>1</c>\n</a>')).toThrow('linha 2, coluna 10')
  })
  test('limites de profundidade, de elementos e de tamanho', () => {
    const fundo = (n: number) => '<a>'.repeat(n) + '</a>'.repeat(n)
    expect(lerXml(fundo(32)).nome).toBe('a')
    expect(() => lerXml(fundo(33))).toThrow('aninhados demais')
    expect(() => lerXml(`<a>${'<b/>'.repeat(10)}</a>`, { nos: 10 })).toThrow('Elementos demais')
    expect(() => lerXml('<a>12345</a>', { tamanho: 5 })).toThrow('grande demais')
  })
  test('cem mil níveis não estouram a pilha', () => {
    expect(() => lerXml('<a>'.repeat(100_000), { profundidade: 1e6, nos: 1e6 })).toThrow('Faltou fechar')
  })
})

describe('codificação', () => {
  const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
  test('usa a declarada', () => {
    expect(texto(lerXml(decodificar(latin('<?xml version="1.0" encoding="ISO-8859-1"?><a><b>São</b></a>'))), 'b')).toBe('São')
    expect(decodificar(new TextEncoder().encode('<a>São</a>'))).toBe('<a>São</a>')
  })
  test('byte que não cabe na codificação é erro, e não texto trocado', () => {
    expect(() => decodificar(latin('<a>São</a>'))).toThrow(ErroXml)
    expect(() => decodificar(latin('<?xml version="1.0" encoding="nada-8"?><a/>'))).toThrow('nada-8')
  })
})
