import { beforeEach, describe, expect, test } from 'vitest'
import { gerarEvento, gerarInutilizacao, gerarNota, type NotaExemplo } from '../src/core/gerador.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import type { Mes, Pendencia } from '../src/server/leitura.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'
import { EMPRESA } from '../src/server/semente.ts'

const AGORA = new Date('2026-12-15T15:00:00Z')
let db: Db
let app: ReturnType<typeof createApp>
beforeEach(() => { db = abrirNode(); criarTabelas(db); app = createApp(db, () => AGORA); db.run('INSERT INTO empresa VALUES (?,?)', EMPRESA.doc, EMPRESA.nome) })

const pedir = async <T = any>(url: string, metodo = 'GET', corpo?: unknown): Promise<{ status: number; dados: T }> => {
  const r = await app.request(url, { method: metodo, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) })
  return { status: r.status, dados: (r.status === 204 ? null : await r.json()) as T }
}
const mandar = async (...xmls: string[]) => (await pedir<{ resultados: { situacao: string; mensagem: string }[] }>('/api/importar', 'POST', { arquivos: xmls.map((xml, i) => ({ nome: `${i}.xml`, xml })) })).dados.resultados
const situacoes = async (...x: string[]) => (await mandar(...x)).map((r) => r.situacao)
const cliente = { doc: '12ABC34501DE35', nome: 'Ação & Cor', uf: 'SP', municipio: 'Santos' }
const nota = (numero: number, m: Partial<NotaExemplo> = {}) => gerarNota({ modelo: '55', serie: 1, numero, codigo: 500 + numero, emissao: `2026-12-${String(numero).padStart(2, '0')}T10:00:00-03:00`, natureza: 'Venda', emit: EMPRESA, dest: cliente, itens: [{ codigo: 'X', descricao: 'Lápis 100%', ncm: '96091000', cfop: '5102', un: 'UN', qtd: '2.0000', unit: '50.0000', icms: '18.00' }], ...m })
const pendencias = async () => (await pedir<{ meses: Mes[] }>('/api/arquivo')).dados.meses.flatMap((m) => m.pendencias)

describe('importar', () => {
  test('cada arquivo tem seu resultado; um ruim não derruba o lote', async () => {
    expect(await situacoes(nota(1).xml, '<!DOCTYPE x><x/>', 'texto', '<rss/>', nota(2).xml)).toEqual(['nova', 'recusada', 'recusada', 'recusada', 'nova'])
    expect((await pedir('/api/importacoes')).dados).toHaveLength(5)
    expect((await pedir('/api/notas')).dados).toMatchObject({ quantas: 2, soma: 20000 })
  })
  test('repetida, conflito e protocolo que chega depois', async () => {
    const sem = nota(1, { defeito: 'sem_protocolo' }).xml
    const com = nota(1).xml
    expect(await situacoes(sem, sem, com, com, sem, com.replace('Venda<', 'Troca<'))).toEqual(['nova', 'repetida', 'atualizada', 'repetida', 'conflito', 'conflito'])
    const { dados } = await pedir(`/api/notas/${nota(1).chave}`)
    expect(dados).toMatchObject({ situacao: 'autorizada', nota: { natureza: 'Venda' } })
    expect(db.get('SELECT count(*) n FROM item')).toEqual({ n: 1 })
  })
  test('cancelamento vale antes ou depois da nota, e só se registrado', async () => {
    const a = nota(1)
    const b = nota(2)
    const cancelar = (chave: string) => gerarEvento({ chave, tipo: 'cancelamento', em: '2026-12-03T10:00:00-03:00', texto: 'Duplicada' })
    await mandar(cancelar(a.chave), a.xml, b.xml, cancelar(b.chave).replace('<cStat>135', '<cStat>573'))
    expect((await pedir('/api/notas?situacao=cancelada')).dados.linhas.map((l: { numero: number }) => l.numero)).toEqual([1])
    expect((await pedir('/api/arquivo')).dados.meses[0]).toMatchObject({ saida: 10000, canceladas: 1 })
    expect(await situacoes(cancelar(b.chave), cancelar(b.chave))).toEqual(['evento', 'repetida'])
    expect((await pedir('/api/notas?situacao=cancelada')).dados.quantas).toBe(2)
  })
  test('entrada inválida', async () => {
    expect((await pedir('/api/importar', 'POST', { arquivos: [] })).status).toBe(400)
    expect((await pedir('/api/importar', 'POST', { arquivos: Array(51).fill({ nome: 'a', xml: '<a/>' }) })).status).toBe(400)
    expect((await app.request('/api/importar', { method: 'POST', body: '{' })).status).toBe(400)
  })
})

describe('furos e pendências', () => {
  test('número pulado some quando a nota chega ou é inutilizada', async () => {
    await mandar(nota(1).xml, nota(5).xml)
    expect(await pendencias()).toMatchObject([{ codigo: 'furo', alvo: `furo:${EMPRESA.doc}:55:1:2-4`, mes: '2026-12' }])
    await mandar(nota(3).xml)
    expect((await pendencias()).map((p) => p.alvo.split(':').at(-1))).toEqual(['2-2', '4-4'])
    await mandar(gerarInutilizacao({ emit: EMPRESA, modelo: '55', serie: 1, ini: 2, fim: 2, em: '2026-12-10T10:00:00-03:00', justificativa: 'Falha' }), gerarEvento({ chave: nota(4).chave, tipo: 'cancelamento', em: '2026-12-10T10:00:00-03:00', texto: 'x' }))
    expect((await pendencias()).map((p) => p.codigo)).toEqual(['so_evento'])
    await mandar(nota(4).xml)
    expect(await pendencias()).toEqual([])
  })
  test('nota de fornecedor não gera furo; número repetido aparece nas duas', async () => {
    const outro = { emit: cliente, dest: EMPRESA }
    await mandar(nota(1, outro).xml, nota(9, outro).xml, nota(3).xml, nota(3, { codigo: 77 }).xml)
    expect((await pendencias()).map((p) => p.codigo)).toEqual(['numero_repetido', 'numero_repetido'])
  })
  test('ciência tira da conta, guarda o motivo e pode ser desfeita; furo que muda volta', async () => {
    await mandar(nota(1).xml, nota(5).xml)
    const alvo = (await pendencias())[0]!.alvo
    expect((await pedir('/api/ciencias', 'POST', { alvo, motivo: 'x' })).status).toBe(400)
    expect((await pedir('/api/ciencias', 'POST', { alvo: 'furo:nada', motivo: 'Motivo' })).status).toBe(404)
    expect((await pedir('/api/ciencias', 'POST', { alvo, motivo: 'Visto com o contador' })).status).toBe(201)
    expect((await pedir('/api/ciencias', 'POST', { alvo, motivo: 'De novo' })).status).toBe(409)
    expect((await pedir('/api/contagem')).dados.furos).toBe(0)
    await mandar(nota(3).xml)
    expect((await pedir('/api/contagem')).dados.furos).toBe(2)
    expect((await pedir(`/api/ciencias?alvo=${encodeURIComponent(alvo)}`, 'DELETE')).status).toBe(204)
    expect((await pedir(`/api/ciencias?alvo=${encodeURIComponent(alvo)}`, 'DELETE')).status).toBe(404)
  })
  test('defeito de nota cancelada não cobra ação, mas segue na ficha', async () => {
    const n = nota(1, { defeito: 'total' })
    await mandar(n.xml)
    expect((await pendencias()).map((p) => p.codigo)).toEqual(['total_nota'])
    await mandar(gerarEvento({ chave: n.chave, tipo: 'cancelamento', em: '2026-12-02T10:00:00-03:00', texto: 'Erro' }))
    expect(await pendencias()).toEqual([])
    const { dados } = await pedir<{ conferencia: { achados: { codigo: string }[] }[] }>(`/api/notas/${n.chave}`)
    expect(dados.conferencia.flatMap((g) => g.achados.map((a) => a.codigo))).toEqual(['total_nota'])
  })
})

describe('consulta', () => {
  test('busca sem acento, por chave com espaços, por CNPJ com pontos; curinga é texto', async () => {
    const a = nota(1)
    await mandar(a.xml, nota(2, { dest: undefined, itens: [{ codigo: 'Y', descricao: 'Régua', ncm: '1', cfop: '5405', un: 'UN', qtd: '1', unit: '10', icms: '0' }] }).xml)
    const achar = async (q: string) => (await pedir(`/api/notas?q=${encodeURIComponent(q)}`)).dados.linhas.map((l: { numero: number }) => l.numero)
    expect(await achar('acao cor')).toEqual([1])
    expect(await achar(a.chave.replace(/(.{4})/g, '$1 '))).toEqual([1])
    expect(await achar('12.ABC.345/01DE-35')).toEqual([1])
    expect(await achar('REGUA')).toEqual([2])
    expect(await achar('100%')).toEqual([1])
    expect(await achar('%')).toEqual([1])
    expect(await achar(`' OR 1=1 --`)).toEqual([])
    expect((await pedir('/api/notas?cfop=5405')).dados.quantas).toBe(1)
  })
  test('filtro inválido é 400; nota desconhecida é 404', async () => {
    for (const q of ['mes=2026-13', 'tipo=x', 'cfop=9', 'pagina=0']) expect((await pedir(`/api/notas?${q}`)).status).toBe(400)
    expect((await pedir('/api/notas/123')).status).toBe(400)
    expect((await pedir(`/api/notas/${nota(1).chave}`)).status).toBe(404)
  })
  test('XML volta byte a byte; excluir leva os itens junto', async () => {
    const a = nota(1)
    await mandar(a.xml)
    expect(await (await app.request(`/api/notas/${a.chave}/xml`)).text()).toBe(a.xml)
    expect((await pedir(`/api/notas/${a.chave}`, 'DELETE')).status).toBe(204)
    expect(db.get('SELECT count(*) n FROM item')).toEqual({ n: 0 })
    expect((await pedir(`/api/notas/${a.chave}`, 'DELETE')).status).toBe(404)
  })
  test('CSV das notas e do CFOP', async () => {
    await mandar(nota(1).xml)
    const linhas = (await (await app.request('/api/notas.csv')).text()).split('\r\n')
    expect(linhas[1]).toContain(';01/12/2026;Saída;autorizada;Venda;')
    expect(linhas[1]).toContain(';100,00;18,00;')
    expect(await (await app.request('/api/cfops.csv?mes=2026-12')).text()).toContain('5102;Venda ou compra de mercadoria;Saída, mesmo estado;1;100,00;100,00;18,00')
  })
  test('empresas: valida CNPJ, recusa repetido', async () => {
    expect((await pedir('/api/empresas', 'POST', { cnpj: '11222333000182', nome: 'X' })).status).toBe(400)
    expect((await pedir('/api/empresas', 'POST', { cnpj: '11.222.333/0001-81', nome: 'X' })).status).toBe(409)
    expect((await pedir('/api/empresas', 'POST', { cnpj: '12.abc.345/01de-35', nome: 'X' })).dados.cnpj).toBe('12ABC34501DE35')
    expect((await pedir('/api/empresas/12ABC34501DE35', 'DELETE')).status).toBe(204)
    expect((await pedir('/api/empresas/12ABC34501DE35', 'DELETE')).status).toBe(404)
  })
})

describe('semente', () => {
  test.each(['2026-12-22T12:00:00Z', '2027-01-01T02:00:00Z', '2027-01-01T15:00:00Z', '2027-03-31T23:00:00Z'])('em %s: nada recusado, nada no futuro, CFOP fecha com as notas', async (quando) => {
    const outro = abrirNode()
    criarTabelas(outro)
    semear(outro, new Date(quando))
    semear(outro, new Date(quando))
    db = outro
    app = createApp(outro, () => new Date(quando))
    expect(outro.all(`SELECT * FROM importacao WHERE situacao NOT IN ('nova', 'evento', 'inutilizacao')`)).toEqual([])
    for (const { emissao } of outro.all<{ emissao: string }>('SELECT emissao FROM nota')) expect(Date.parse(emissao)).toBeLessThanOrEqual(Date.parse(quando))
    const codigos = new Set((await pendencias()).map((p: Pendencia) => p.codigo))
    expect([...codigos].sort()).toEqual(['cfop', 'furo', 'imposto', 'numero_repetido', 'parcelas', 'sem_protocolo', 'so_evento', 'total_nota'])
    const certas = outro.get<{ t: number }>(`SELECT sum(total) t FROM nota_v WHERE situacao <> 'cancelada' AND id NOT IN (SELECT nota_id FROM achado WHERE codigo = 'total_nota')`)!.t
    const itens = outro.get<{ t: number }>(`SELECT sum(i.valor) t FROM item i JOIN nota_v n ON n.id = i.nota_id WHERE n.situacao <> 'cancelada' AND n.id NOT IN (SELECT nota_id FROM achado WHERE codigo = 'total_nota')`)!.t
    expect(itens).toBe(certas)
  })
  test.each(['nenhum', 'total', 'icms', 'parcela', 'sem_protocolo', 'chave', 'cancelamento'])('exemplo “%s” entra no arquivo', async (d) => {
    semear(db, AGORA)
    await mandar(nota(9).xml)
    const xml = await (await app.request(`/api/exemplo?defeito=${d}`)).text()
    expect(await situacoes(xml)).toEqual([d === 'cancelamento' ? 'evento' : 'nova'])
  })
})
