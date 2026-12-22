import { z } from 'zod'
import { conferir, composicao, type Gravidade } from '../core/conferir.ts'
import { csv, valorCsv } from '../core/csv.ts'
import { formatarDocumento } from '../core/chave.ts'
import { lerDocumento } from '../core/nota.ts'
import { ambitoCfop, descreverCfop, DIRECAO, TIPO } from '../core/rotulos.ts'
import type { Db, Valor } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { semAcento } from './importar.ts'
import { gravidades, pendencias } from './leitura.ts'

const vazio = z.literal('').transform(() => undefined)
const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'mês inválido')
export const Filtro = z.object({
  q: z.string().trim().max(120).optional(), mes: vazio.or(mes).optional(), tipo: vazio.or(z.enum(['nfe', 'nfce', 'cte'])).optional(), direcao: vazio.or(z.enum(['saida', 'entrada', 'frete', 'terceiros'])).optional(),
  situacao: vazio.or(z.enum(['autorizada', 'cancelada', 'sem_protocolo', 'nao_autorizada', 'pendente'])).optional(), cfop: vazio.or(z.string().regex(/^[1-7]\d{3}$/, 'CFOP inválido')).optional(),
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
})
export const FiltroMes = z.object({ mes: vazio.or(mes).optional() })
const POR_PAGINA = 50

export interface LinhaNota { chave: string; tipo: string; serie: number; numero: number; emissao: string; natureza: string; emit_doc: string; emit_nome: string; dest_doc: string | null; dest_nome: string | null; total: number; icms: number; situacao: string; direcao: string; gravidade: Gravidade | null }

function filtrar(db: Db, f: z.infer<typeof Filtro>): LinhaNota[] {
  const onde: string[] = []
  const p: Valor[] = []
  const e = (sql: string, ...v: Valor[]) => { onde.push(sql); p.push(...v) }
  const grav = gravidades(pendencias(db))
  // Chave colada com espaços e CNPJ com pontuação precisam achar o mesmo que os dígitos puros.
  const q = semAcento(f.q ?? '')
  const compacta = q.replace(/[\s./-]/g, '')
  const termos = /^(\d{11}|[\da-z]{12}\d{2}|\d{6}[\da-z]{12}\d{26})$/.test(compacta) ? [compacta] : q.split(/\s+/).filter(Boolean)
  for (const t of termos) e(`busca LIKE ? ESCAPE '\\'`, `%${t.replace(/[\\%_]/g, '\\$&')}%`)
  if (f.mes) e('mes = ?', f.mes)
  if (f.tipo) e('tipo = ?', f.tipo)
  if (f.direcao) e('direcao = ?', f.direcao)
  if (f.situacao && f.situacao !== 'pendente') e('situacao = ?', f.situacao)
  if (f.cfop) e('EXISTS (SELECT 1 FROM item i WHERE i.nota_id = nota_v.id AND i.cfop = ?)', f.cfop)
  const linhas = db.all<LinhaNota>(`SELECT chave, tipo, serie, numero, emissao, natureza, emit_doc, emit_nome, dest_doc, dest_nome, total, icms, situacao, direcao FROM nota_v ${onde.length ? `WHERE ${onde.join(' AND ')}` : ''} ORDER BY substr(emissao, 1, 19) DESC, numero DESC`, ...p)
    .map((l) => ({ ...l, gravidade: grav.get(l.chave) ?? null }))
  return f.situacao === 'pendente' ? linhas.filter((l) => l.gravidade) : linhas
}
const VALIDA = (l: LinhaNota) => l.situacao !== 'cancelada' && l.situacao !== 'nao_autorizada'

export function listar(db: Db, f: z.infer<typeof Filtro>) {
  const linhas = filtrar(db, f)
  return {
    linhas: linhas.slice((f.pagina - 1) * POR_PAGINA, f.pagina * POR_PAGINA), quantas: linhas.length, paginas: Math.max(1, Math.ceil(linhas.length / POR_PAGINA)), soma: linhas.filter(VALIDA).reduce((s, l) => s + l.total, 0),
    meses: db.all<{ mes: string }>('SELECT DISTINCT mes FROM nota ORDER BY mes DESC').map((m) => m.mes), cfops: db.all<{ cfop: string }>('SELECT DISTINCT cfop FROM item ORDER BY cfop').map((c) => c.cfop),
  }
}
export function listarCsv(db: Db, f: z.infer<typeof Filtro>): string {
  return csv([['Tipo', 'Série', 'Número', 'Emissão', 'Sentido', 'Situação', 'Natureza', 'CNPJ/CPF emitente', 'Emitente', 'CNPJ/CPF destinatário', 'Destinatário', 'Total', 'ICMS', 'Chave'],
    ...filtrar(db, f).map((l) => [TIPO[l.tipo]!, l.serie, l.numero, l.emissao.slice(0, 10).split('-').reverse().join('/'), DIRECAO[l.direcao]!, l.situacao.replace('_', ' '), l.natureza, formatarDocumento(l.emit_doc), l.emit_nome, formatarDocumento(l.dest_doc ?? ''), l.dest_nome ?? '', valorCsv(l.total), valorCsv(l.icms), l.chave])])
}

/** Separado pelo sentido visto da empresa: o 5.101 do fornecedor é compra, não venda. */
export function cfops(db: Db, m?: string) {
  const linhas = db.all<{ direcao: string; cfop: string; notas: number; valor: number; base: number; icms: number }>(
    `SELECT n.direcao, i.cfop, count(DISTINCT n.id) notas, sum(i.valor) valor, sum(i.base_icms) base, sum(i.icms) icms FROM item i JOIN nota_v n ON n.id = i.nota_id
     WHERE n.situacao NOT IN ('cancelada', 'nao_autorizada') AND (?1 IS NULL OR n.mes = ?1) GROUP BY n.direcao, i.cfop ORDER BY CASE n.direcao WHEN 'saida' THEN 0 WHEN 'entrada' THEN 1 WHEN 'frete' THEN 2 ELSE 3 END, i.cfop`, m ?? null)
  return { linhas: linhas.map((l) => ({ ...l, descricao: descreverCfop(l.cfop), grupo: `${DIRECAO[l.direcao]}, ${ambitoCfop(l.cfop)}` })), meses: db.all<{ mes: string }>('SELECT DISTINCT mes FROM nota ORDER BY mes DESC').map((x) => x.mes) }
}
export const cfopsCsv = (db: Db, m?: string) => csv([['CFOP', 'Descrição', 'Grupo', 'Notas', 'Valor contábil', 'Base ICMS', 'ICMS'], ...cfops(db, m).linhas.map((l) => [l.cfop, l.descricao, l.grupo, l.notas, valorCsv(l.valor), valorCsv(l.base), valorCsv(l.icms)])])

export function abrirNota(db: Db, chave: string) {
  const l = db.get<{ xml: string; situacao: string; direcao: string; importada_em: string }>('SELECT xml, situacao, direcao, importada_em FROM nota_v WHERE chave = ?', chave)
  if (!l) throw new ErroDeRegra('Nota não encontrada', 404)
  const doc = lerDocumento(l.xml)
  if (doc.tipo !== 'nota') throw new ErroDeRegra('O XML guardado não é uma nota')
  const ligada = `SELECT chave, tipo, numero, emit_nome, total FROM nota`
  type Ligada = { chave: string; tipo: string; numero: number; emit_nome: string; total: number }
  const achadas = db.all<Ligada>(`${ligada} WHERE chave IN (SELECT c.chave FROM citacao c JOIN nota n ON n.id = c.nota_id WHERE n.chave = ?)`, chave)
  const { grupos } = conferir(doc.nota)
  return {
    nota: doc.nota, situacao: l.situacao, direcao: l.direcao, importada: l.importada_em, conferencia: grupos, composicao: composicao(doc.nota),
    eventos: db.all('SELECT codigo, seq, em, descricao, texto, registrado, protocolo FROM evento WHERE chave = ? ORDER BY em, seq', chave),
    pendencias: pendencias(db).filter((p) => p.chave === chave),
    cita: doc.nota.referencias.map((c) => ({ chave: c, nota: achadas.find((a) => a.chave === c) ?? null })),
    citadaPor: db.all<Ligada>(`${ligada} WHERE id IN (SELECT nota_id FROM citacao WHERE chave = ?)`, chave),
  }
}
