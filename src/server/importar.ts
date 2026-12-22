import { conferir, valorContabil } from '../core/conferir.ts'
import { ErroDeLeitura, lerDocumento, type Documento, type Nota } from '../core/nota.ts'
import { TIPO } from '../core/rotulos.ts'
import { ErroXml } from '../core/xml.ts'
import type { Db } from './db.ts'

export type SituacaoImportacao = 'nova' | 'atualizada' | 'evento' | 'inutilizacao' | 'repetida' | 'conflito' | 'recusada'
export interface Resultado { arquivo: string; situacao: SituacaoImportacao; mensagem: string; chave: string | null }

export const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const autorizacao = (n: Nota) => !n.protocolo ? 'sem_protocolo' : ['100', '150'].includes(n.protocolo.cStat) ? 'autorizada' : 'nao_autorizada'
const nome = (n: Nota) => `${TIPO[n.tipo]} ${n.numero}, série ${n.serie}`

function gravarNota(db: Db, n: Nota, xml: string, em: string) {
  db.run('DELETE FROM nota WHERE chave = ?', n.chave)
  const busca = semAcento([n.numero, n.chave, n.natureza, n.emit.nome, n.emit.doc, n.dest?.nome, n.dest?.doc, ...n.itens.flatMap((i) => [i.codigo, i.descricao])].filter(Boolean).join(' '))
  const { id } = db.run(
    `INSERT INTO nota (chave, tipo, modelo, serie, numero, emissao, mes, entrada, natureza, emit_doc, emit_nome, dest_doc, dest_nome, dest_uf, tomador, total, icms, autorizacao, busca, xml, importada_em)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    n.chave, n.tipo, n.modelo, n.serie, n.numero, n.emissao, n.emissao.slice(0, 7), n.entrada ? 1 : 0, n.natureza, n.emit.doc, n.emit.nome, n.dest?.doc ?? null, n.dest?.nome ?? null, n.dest?.uf ?? null, n.frete?.tomadorDoc ?? null,
    n.totais.nota, n.totais.icms, autorizacao(n), busca, xml, em)
  for (const i of n.itens) db.run('INSERT INTO item VALUES (?,?,?,?,?,?)', id, i.n, i.cfop, valorContabil(i), i.icms.base, i.icms.valor)
  const porCodigo = Map.groupBy(conferir(n).achados, (a) => a.codigo)
  for (const [codigo, as] of porCodigo) {
    const mais = as.length > 1 ? ` (e mais ${as.length - 1})` : ''
    db.run('INSERT INTO achado VALUES (?,?,?,?)', id, codigo, as.some((a) => a.gravidade === 'erro') ? 'erro' : 'aviso', as[0]!.detalhe + mais)
  }
  for (const c of new Set(n.referencias)) db.run('INSERT INTO citacao VALUES (?,?)', id, c)
}

function guardar(db: Db, doc: Documento, xml: string, em: string): Omit<Resultado, 'arquivo'> {
  if (doc.tipo === 'nota') {
    const n = doc.nota
    const antes = db.get<{ xml: string; autorizacao: string }>('SELECT xml, autorizacao FROM nota WHERE chave = ?', n.chave)
    if (antes?.xml === xml) return { situacao: 'repetida', mensagem: `${nome(n)} já estava no arquivo`, chave: n.chave }
    // O mesmo documento com o protocolo substitui o que chegou sem; qualquer outra diferença é suspeita e não sobrescreve.
    if (antes && !(antes.autorizacao === 'sem_protocolo' && n.protocolo)) return { situacao: 'conflito', mensagem: `${nome(n)}: conteúdo diferente do arquivado, mantido o antigo`, chave: n.chave }
    gravarNota(db, n, xml, em)
    return { situacao: antes ? 'atualizada' : 'nova', mensagem: antes ? `${nome(n)} recebeu o protocolo` : nome(n), chave: n.chave }
  }
  if (doc.tipo === 'evento') {
    const e = doc.evento
    const antes = db.get<{ registrado: number }>('SELECT registrado FROM evento WHERE chave = ? AND codigo = ? AND seq = ?', e.chave, e.codigo, e.seq)
    if (antes && (antes.registrado || !e.registrado)) return { situacao: 'repetida', mensagem: `${e.descricao} já estava no arquivo`, chave: e.chave }
    db.run(`INSERT INTO evento (chave, codigo, seq, em, descricao, texto, registrado, protocolo, xml) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT (chave, codigo, seq) DO UPDATE SET registrado = excluded.registrado, protocolo = excluded.protocolo, xml = excluded.xml`,
      e.chave, e.codigo, e.seq, e.em, e.descricao, e.texto, e.registrado ? 1 : 0, e.protocolo ?? null, xml)
    return { situacao: 'evento', mensagem: `${e.descricao}${e.registrado ? '' : ', sem registro no fisco'}`, chave: e.chave }
  }
  const i = doc.inutilizacao
  const rotulo = `Inutilização ${i.ini === i.fim ? i.ini : `${i.ini} a ${i.fim}`}, série ${i.serie}`
  const antes = db.get<{ registrada: number }>('SELECT registrada FROM inutilizacao WHERE cnpj = ? AND ano = ? AND modelo = ? AND serie = ? AND ini = ? AND fim = ?', i.cnpj, i.ano, i.modelo, i.serie, i.ini, i.fim)
  if (antes && (antes.registrada || !i.registrada)) return { situacao: 'repetida', mensagem: `${rotulo} já estava no arquivo`, chave: null }
  db.run(`INSERT INTO inutilizacao (cnpj, ano, modelo, serie, ini, fim, justificativa, registrada, protocolo, em, xml) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (cnpj, ano, modelo, serie, ini, fim) DO UPDATE SET registrada = excluded.registrada, protocolo = excluded.protocolo, em = excluded.em, xml = excluded.xml`,
    i.cnpj, i.ano, i.modelo, i.serie, i.ini, i.fim, i.justificativa, i.registrada ? 1 : 0, i.protocolo ?? null, i.em ?? null, xml)
  return { situacao: 'inutilizacao', mensagem: `${rotulo}${i.registrada ? '' : ', sem registro no fisco'}`, chave: null }
}

/** Um arquivo ruim não derruba o lote: vira uma linha recusada, com o motivo. */
export function importar(db: Db, arquivos: { nome: string; xml: string }[], agora: string, lote: string): Resultado[] {
  return db.tx(() => arquivos.map(({ nome: arquivo, xml }) => {
    let r: Omit<Resultado, 'arquivo'>
    try {
      r = guardar(db, lerDocumento(xml), xml, agora)
    } catch (e) {
      if (!(e instanceof ErroXml || e instanceof ErroDeLeitura)) throw e
      r = { situacao: 'recusada', mensagem: e.message, chave: null }
    }
    db.run('INSERT INTO importacao (lote, em, arquivo, situacao, mensagem, chave) VALUES (?,?,?,?,?,?)', lote, agora, arquivo, r.situacao, r.mensagem, r.chave)
    return { arquivo, ...r }
  }))
}
