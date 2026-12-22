import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { documentoValido, formatoChave } from '../core/chave.ts'
import { gerarEvento, gerarNota, type Defeito } from '../core/gerador.ts'
import { LIMITES } from '../core/xml.ts'
import { abrirNota, cfops, cfopsCsv, Filtro, FiltroMes, listar, listarCsv } from './consultas.ts'
import type { Db } from './db.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { importar } from './importar.ts'
import { arquivo, pendencias, series } from './leitura.ts'
import { CLIENTES, EMPRESA, PRODUTOS } from './semente.ts'

const Importacao = z.object({ arquivos: z.array(z.object({ nome: z.string().trim().min(1).max(200), xml: z.string().max(LIMITES.tamanho, 'arquivo grande demais') })).min(1, 'nenhum arquivo').max(50, 'no máximo 50 por vez') })
const Empresa = z.object({ cnpj: z.string().transform((c) => c.toUpperCase().replace(/[\s./-]/g, '')).refine((c) => c.length === 14 && documentoValido(c), 'CNPJ inválido'), nome: z.string().trim().min(1, 'informe o nome').max(80) })
const Ciencia = z.object({ alvo: z.string().min(1).max(200), motivo: z.string().trim().min(3, 'informe o motivo').max(300) })
const DEFEITOS = ['nenhum', 'total', 'icms', 'parcela', 'sem_protocolo', 'chave', 'cancelamento'] as const

export function createApp(db: Db, relogio = () => new Date()) {
  const app = new Hono()
  tratarErros(app)
  const chave = (c: Context) => {
    const k = c.req.param('chave') ?? ''
    if (!formatoChave(k)) throw new ErroDeRegra('Chave fora do formato', 400)
    return k
  }
  const baixar = (c: Context, corpo: string, nome: string, tipo: string) => c.body(corpo, 200, { 'content-type': `${tipo}; charset=utf-8`, 'content-disposition': `attachment; filename="${nome}"`, 'x-content-type-options': 'nosniff' })

  app.get('/api/arquivo', (c) => c.json({ meses: arquivo(db) }))
  app.get('/api/contagem', (c) => {
    const lista = series(db)
    const vistos = new Set(pendencias(db, lista).filter((x) => x.ciente).map((x) => x.alvo))
    const furos = lista.reduce((t, s) => t + s.numeracao.furos.reduce((u, f) => u + (vistos.has(`furo:${s.id}:${f.ini}-${f.fim}`) ? 0 : f.quantos), 0), 0)
    return c.json({ notas: db.get<{ n: number }>('SELECT count(*) n FROM nota')!.n, furos, empresas: db.all('SELECT * FROM empresa ORDER BY nome') })
  })

  app.get('/api/notas', (c) => c.json(listar(db, Filtro.parse(c.req.query()))))
  app.get('/api/notas.csv', (c) => baixar(c, listarCsv(db, Filtro.parse(c.req.query())), 'notas.csv', 'text/csv'))
  app.get('/api/notas/:chave', (c) => c.json(abrirNota(db, chave(c))))
  app.get('/api/notas/:chave/xml', (c) => {
    const k = chave(c)
    const n = db.get<{ xml: string }>('SELECT xml FROM nota WHERE chave = ?', k)
    if (!n) throw new ErroDeRegra('Nota não encontrada', 404)
    return baixar(c, n.xml, `${k}.xml`, 'application/xml')
  })
  app.delete('/api/notas/:chave', (c) => {
    if (!db.run('DELETE FROM nota WHERE chave = ?', chave(c)).mudou) throw new ErroDeRegra('Nota não encontrada', 404)
    return c.body(null, 204)
  })

  app.post('/api/importar', bodyLimit({ maxSize: 25_000_000, onError: () => { throw new ErroDeRegra('Lote grande demais', 400) } }), async (c) => {
    const { arquivos } = Importacao.parse(await c.req.json())
    const lote = crypto.randomUUID()
    return c.json({ lote, resultados: importar(db, arquivos, relogio().toISOString(), lote) }, 201)
  })
  app.get('/api/importacoes', (c) => c.json(db.all('SELECT id, lote, em, arquivo, situacao, mensagem, chave FROM importacao ORDER BY id DESC LIMIT 100')))

  app.get('/api/numeracao', (c) => {
    const lista = series(db)
    const tiras = arquivo(db).flatMap((m) => m.tiras)
    const barras = (id: string) => tiras.filter((t) => t.id === id).flatMap((t) => t.barras).sort((a, b) => a.ini - b.ini).slice(-300)
    return c.json({ series: lista.map((s) => ({ ...s, barras: barras(s.id) })), pendencias: pendencias(db, lista).filter((p) => ['furo', 'so_evento', 'numero_repetido', 'inutilizada_usada'].includes(p.codigo)) })
  })
  app.get('/api/cfops', (c) => c.json(cfops(db, FiltroMes.parse(c.req.query()).mes)))
  app.get('/api/cfops.csv', (c) => baixar(c, cfopsCsv(db, FiltroMes.parse(c.req.query()).mes), 'cfop.csv', 'text/csv'))

  app.post('/api/ciencias', async (c) => {
    const { alvo, motivo } = Ciencia.parse(await c.req.json())
    const p = pendencias(db).find((x) => x.alvo === alvo)
    if (!p) throw new ErroDeRegra('Esta pendência não existe mais', 404)
    if (p.ciente) throw new ErroDeRegra('Esta pendência já tem ciência', 409)
    db.run('INSERT INTO ciencia VALUES (?,?,?)', alvo, motivo, relogio().toISOString())
    return c.json({ alvo }, 201)
  })
  app.delete('/api/ciencias', (c) => {
    if (!db.run('DELETE FROM ciencia WHERE alvo = ?', c.req.query('alvo') ?? '').mudou) throw new ErroDeRegra('Ciência não encontrada', 404)
    return c.body(null, 204)
  })

  app.post('/api/empresas', async (c) => {
    const e = Empresa.parse(await c.req.json())
    if (db.get('SELECT 1 FROM empresa WHERE cnpj = ?', e.cnpj)) throw new ErroDeRegra('Este CNPJ já está na lista', 409)
    db.run('INSERT INTO empresa VALUES (?,?)', e.cnpj, e.nome)
    return c.json(e, 201)
  })
  app.delete('/api/empresas/:cnpj', (c) => {
    if (!db.run('DELETE FROM empresa WHERE cnpj = ?', c.req.param('cnpj')).mudou) throw new ErroDeRegra('Empresa não encontrada', 404)
    return c.body(null, 204)
  })

  /** Arquivo de teste para quem não tem um XML à mão; sempre na sequência do que já está guardado. */
  app.get('/api/exemplo', (c) => {
    const { defeito } = z.object({ defeito: z.enum(DEFEITOS).default('nenhum') }).parse(c.req.query())
    const ultima = db.get<{ chave: string; numero: number }>(`SELECT chave, numero FROM nota_v WHERE emit_doc = ? AND modelo = '55' AND serie = 1 AND situacao = 'autorizada' ORDER BY numero DESC LIMIT 1`, EMPRESA.doc)
    const em = `${new Date(relogio().getTime() - 3 * 36e5).toISOString().slice(0, 19)}-03:00`
    if (defeito === 'cancelamento') {
      if (!ultima) throw new ErroDeRegra('Não há nota de exemplo para cancelar', 409)
      return baixar(c, gerarEvento({ chave: ultima.chave, tipo: 'cancelamento', em, texto: 'Pedido feito em duplicidade pelo cliente' }), `cancelamento-${ultima.numero}.xml`, 'application/xml')
    }
    const maior = db.get<{ n: number | null }>(`SELECT max(numero) n FROM nota WHERE emit_doc = ? AND modelo = '55' AND serie = 1`, EMPRESA.doc)?.n ?? 0
    const numero = maior + 1
    const cliente = CLIENTES[numero % CLIENTES.length]!
    const interno = cliente.uf === EMPRESA.uf
    const itens = [0, 1, 2].map((k) => { const p = PRODUTOS[(numero + k * 3) % PRODUTOS.length]!; return { codigo: p.codigo, descricao: p.descricao, ncm: p.ncm, un: p.un, unit: p.unit, qtd: `${k + 2}.0000`, cfop: interno ? '5102' : '6102', icms: interno ? '18.00' : '12.00' } })
    const { xml, chave: k } = gerarNota({ modelo: '55', serie: 1, numero, codigo: 10_000_000 + ((numero * 7919) % 89_999_999), emissao: em, natureza: 'Venda de mercadoria', emit: EMPRESA, dest: cliente, itens, parcelas: 2, ...(defeito === 'nenhum' ? {} : { defeito: defeito as Defeito }) })
    return baixar(c, xml, `${k}.xml`, 'application/xml')
  })
  return app
}
