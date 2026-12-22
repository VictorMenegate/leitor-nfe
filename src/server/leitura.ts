import { abrirChave } from '../core/chave.ts'
import type { Gravidade } from '../core/conferir.ts'
import { analisar, faixa, type Numeracao } from '../core/numeracao.ts'
import { PROBLEMA, TIPO } from '../core/rotulos.ts'
import type { Db } from './db.ts'

/** Cruza documentos entre si: tudo que depende de mais de um XML é calculado na leitura, não gravado. */
export interface Serie { id: string; empresa: string; cnpj: string; modelo: string; serie: number; rotulo: string; numeracao: Numeracao; inutilizadas: { ini: number; fim: number; justificativa: string; em: string | null }[] }
export interface Pendencia { alvo: string; mes: string; codigo: string; titulo: string; gravidade: Gravidade; detalhe: string; chave: string | null; documento: string; ciente: { motivo: string; em: string } | null }

const MODELO: Record<string, string> = { 55: 'NF-e', 65: 'NFC-e', 57: 'CT-e' }

export function series(db: Db): Serie[] {
  const empresas = db.all<{ cnpj: string; nome: string }>('SELECT * FROM empresa ORDER BY nome')
  const notas = db.all<{ n: number; chave: string; em: string; doc: string; modelo: string; serie: number }>('SELECT numero n, chave, emissao em, emit_doc doc, modelo, serie FROM nota WHERE emit_doc IN (SELECT cnpj FROM empresa)')
  const inut = db.all<{ cnpj: string; modelo: string; serie: number; ini: number; fim: number; justificativa: string; em: string | null }>('SELECT * FROM inutilizacao WHERE registrada = 1 ORDER BY ini')
  const eventos = db.all<{ chave: string; em: string }>('SELECT chave, min(em) em FROM evento WHERE registrado = 1 GROUP BY chave').flatMap((e) => { const p = abrirChave(e.chave); return p ? [{ ...p, chave: e.chave, em: e.em }] : [] })
  const id = (doc: string, modelo: string, serie: number) => `${doc}:${modelo}:${serie}`
  const porId = Map.groupBy(notas, (n) => id(n.doc, n.modelo, n.serie))
  const inutPorId = Map.groupBy(inut, (i) => id(i.cnpj, i.modelo, i.serie))
  const eventosPorId = Map.groupBy(eventos, (e) => id(e.emitente, e.modelo, e.serie))
  return empresas.flatMap(({ cnpj, nome }) => {
    const ids = [...new Set([...porId.keys(), ...inutPorId.keys(), ...eventosPorId.keys()])].filter((k) => k.startsWith(`${cnpj}:`)).sort()
    return ids.flatMap((k) => {
      const [, modelo = '', s] = k.split(':')
      const inutilizadas = (inutPorId.get(k) ?? []).map(({ ini, fim, justificativa, em }) => ({ ini, fim, justificativa, em }))
      const numeracao = analisar(porId.get(k) ?? [], inutilizadas, eventosPorId.get(k)?.map((e) => ({ n: e.numero, chave: e.chave, em: e.em })))
      return numeracao ? [{ id: k, empresa: nome, cnpj, modelo, serie: Number(s), rotulo: `${MODELO[modelo] ?? modelo} ${s}`, numeracao, inutilizadas }] : []
    })
  })
}

export function pendencias(db: Db, lista = series(db)): Pendencia[] {
  const ciencias = new Map(db.all<{ alvo: string; motivo: string; em: string }>('SELECT * FROM ciencia').map((c) => [c.alvo, { motivo: c.motivo, em: c.em }]))
  const r: Pendencia[] = []
  const por = (p: Omit<Pendencia, 'titulo' | 'ciente'>) => r.push({ ...p, titulo: PROBLEMA[p.codigo] ?? p.codigo, ciente: ciencias.get(p.alvo) ?? null })
  const documento = (n: { tipo: string; numero: number }) => `${TIPO[n.tipo]} ${n.numero}`

  // Nota cancelada não produz efeito: os defeitos dela continuam na ficha, mas não cobram ação.
  for (const a of db.all<{ chave: string; mes: string; tipo: string; numero: number; codigo: string; gravidade: Gravidade; detalhe: string }>(
    `SELECT n.chave, n.mes, n.tipo, n.numero, a.codigo, a.gravidade, a.detalhe FROM achado a JOIN nota_v n ON n.id = a.nota_id WHERE n.situacao <> 'cancelada'`))
    por({ alvo: `nota:${a.chave}:${a.codigo}`, mes: a.mes, codigo: a.codigo, gravidade: a.gravidade, detalhe: a.detalhe, chave: a.chave, documento: documento(a) })

  for (const d of db.all<{ chave: string; mes: string; tipo: string; numero: number; quantas: number; emit_nome: string }>(
    `SELECT n.chave, n.mes, n.tipo, n.numero, n.emit_nome, g.quantas FROM nota n JOIN (SELECT emit_doc, modelo, serie, numero, count(*) quantas FROM nota GROUP BY 1, 2, 3, 4 HAVING count(*) > 1) g
     USING (emit_doc, modelo, serie, numero)`))
    por({ alvo: `nota:${d.chave}:numero_repetido`, mes: d.mes, codigo: 'numero_repetido', gravidade: 'erro', detalhe: `${d.quantas} chaves com este número em ${d.emit_nome}`, chave: d.chave, documento: documento(d) })

  for (const c of db.all<{ chave: string; mes: string; tipo: string; numero: number; faltam: number }>(
    `SELECT n.chave, n.mes, n.tipo, n.numero, count(*) faltam FROM citacao c JOIN nota n ON n.id = c.nota_id
     WHERE substr(c.chave, 7, 14) IN (SELECT cnpj FROM empresa) AND NOT EXISTS (SELECT 1 FROM nota x WHERE x.chave = c.chave) GROUP BY n.id`))
    por({ alvo: `nota:${c.chave}:nota_citada`, mes: c.mes, codigo: 'nota_citada', gravidade: 'aviso', detalhe: `Cita ${c.faltam} ${c.faltam === 1 ? 'nota sua que não está' : 'notas suas que não estão'} no arquivo`, chave: c.chave, documento: documento(c) })

  for (const s of lista) {
    const { furos, soEvento, inutilizadaUsada } = s.numeracao
    for (const f of furos) {
      const perto = f.anterior ?? f.seguinte
      por({ alvo: `furo:${s.id}:${f.ini}-${f.fim}`, mes: (perto?.em ?? s.inutilizadas[0]?.em ?? '').slice(0, 7), codigo: 'furo', gravidade: 'erro', detalhe: `${f.quantos === 1 ? 'Falta 1 número' : `Faltam ${f.quantos} números`} entre ${f.ini - 1} e ${f.fim + 1}`, chave: null, documento: `${s.rotulo}, ${faixa(f)}` })
    }
    for (const e of soEvento) por({ alvo: `evento:${e.chave}`, mes: e.em.slice(0, 7), codigo: 'so_evento', gravidade: 'aviso', detalhe: 'Há evento registrado, falta o XML da nota', chave: null, documento: `${s.rotulo}, ${e.n}` })
    for (const n of inutilizadaUsada) por({ alvo: `inut:${s.id}:${n}`, mes: (s.inutilizadas.find((i) => n >= i.ini && n <= i.fim)?.em ?? '').slice(0, 7), codigo: 'inutilizada_usada', gravidade: 'erro', detalhe: 'O número foi inutilizado e também tem nota', chave: null, documento: `${s.rotulo}, ${n}` })
  }
  return r.sort((a, b) => b.mes.localeCompare(a.mes) || (a.gravidade === b.gravidade ? 0 : a.gravidade === 'erro' ? -1 : 1) || a.documento.localeCompare(b.documento, 'pt-BR', { numeric: true }))
}

export type Estado = 'ok' | 'aviso' | 'erro' | 'cancelada' | 'inutilizada' | 'falta' | 'evento'
export interface Barra { ini: number; fim: number; estado: Estado; chave: string | null; valor: number; nome: string | null }
export interface Tira { id: string; rotulo: string; barras: Barra[] }
export interface Mes { mes: string; documentos: number; canceladas: number; saida: number; entrada: number; frete: number; icms: number; tiras: Tira[]; pendencias: Pendencia[] }

/** Estado de cada nota pela pendência mais grave ainda sem ciência. */
export function gravidades(lista: Pendencia[]): Map<string, Gravidade> {
  const m = new Map<string, Gravidade>()
  for (const p of lista) if (p.chave && !p.ciente && m.get(p.chave) !== 'erro') m.set(p.chave, p.gravidade)
  return m
}

type Linha = { chave: string; mes: string; tipo: string; modelo: string; serie: number; numero: number; emissao: string; emit_doc: string; emit_nome: string; dest_nome: string | null; total: number; icms: number; situacao: string; direcao: string }
export function arquivo(db: Db): Mes[] {
  const lista = series(db)
  const pend = pendencias(db, lista)
  const grav = gravidades(pend)
  const cientes = new Set(pend.filter((p) => p.ciente).map((p) => p.alvo))
  const notas = db.all<Linha>('SELECT chave, mes, tipo, modelo, serie, numero, emissao, emit_doc, emit_nome, dest_nome, total, icms, situacao, direcao FROM nota_v ORDER BY emissao, numero')
  const proprias = new Map(lista.map((s) => [s.id, s]))
  const porMes = Map.groupBy(notas, (n) => n.mes)
  const meses = [...new Set([...porMes.keys(), ...pend.map((p) => p.mes)])].filter(Boolean).sort().reverse()
  return meses.map((mes) => {
    const ns = porMes.get(mes) ?? []
    const vivas = ns.filter((n) => n.situacao !== 'cancelada' && n.situacao !== 'nao_autorizada')
    const soma = (direcao: string, campo: 'total' | 'icms' = 'total') => vivas.reduce((s, n) => s + (n.direcao === direcao ? n[campo] : 0), 0)
    const barra = (n: Linha): Barra => ({ ini: n.numero, fim: n.numero, chave: n.chave, valor: n.total, nome: n.direcao === 'saida' ? n.dest_nome : n.emit_nome, estado: n.situacao === 'cancelada' ? 'cancelada' : grav.get(n.chave) ?? 'ok' })
    const vaga = (ini: number, fim: number, estado: Estado): Barra => ({ ini, fim, estado, chave: null, valor: 0, nome: null })
    const tiras: Tira[] = []
    for (const s of proprias.values()) {
      const minhas = ns.filter((n) => `${n.emit_doc}:${n.modelo}:${n.serie}` === s.id).map(barra)
      const num = s.numeracao
      for (const f of num.furos) if ((f.anterior ?? f.seguinte)?.em.startsWith(mes)) minhas.push(vaga(f.ini, f.fim, cientes.has(`furo:${s.id}:${f.ini}-${f.fim}`) ? 'inutilizada' : 'falta'))
      for (const e of num.soEvento) if (e.em.startsWith(mes)) minhas.push(vaga(e.n, e.n, 'evento'))
      for (const i of s.inutilizadas) if (i.em?.startsWith(mes)) minhas.push(vaga(i.ini, i.fim, 'inutilizada'))
      if (minhas.length) tiras.push({ id: s.id, rotulo: s.rotulo, barras: minhas.sort((a, b) => a.ini - b.ini) })
    }
    const recebidas = ns.filter((n) => !proprias.has(`${n.emit_doc}:${n.modelo}:${n.serie}`))
    if (recebidas.length) tiras.push({ id: 'recebidas', rotulo: 'Recebidas', barras: recebidas.map(barra) })
    return { mes, documentos: ns.length, canceladas: ns.filter((n) => n.situacao === 'cancelada').length, saida: soma('saida'), entrada: soma('entrada'), frete: soma('frete'), icms: soma('saida', 'icms'), tiras, pendencias: pend.filter((p) => p.mes === mes) }
  })
}
