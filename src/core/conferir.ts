import { abrirChave, chaveValida, documentoValido } from './chave.ts'
import { ErroDecimal, percentual, vezes } from './decimal.ts'
import type { Item, Nota, Totais, Tributo } from './nota.ts'
import { SIGLA_UF } from './rotulos.ts'

export type Gravidade = 'erro' | 'aviso'
export type Codigo = 'chave_dv' | 'chave_divergente' | 'documento' | 'item_valor' | 'soma_itens' | 'total_nota' | 'imposto' | 'cfop' | 'parcelas' | 'pagamento' | 'sem_protocolo' | 'nao_autorizada' | 'protocolo_divergente'
export interface Achado { codigo: Codigo; gravidade: Gravidade; detalhe: string }
export interface Conferencia { grupos: { rotulo: string; achados: Achado[] }[]; achados: Achado[] }

const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const TOLERANCIA = 1
const soma = (itens: Item[], f: (i: Item) => number) => itens.reduce((s, i) => s + f(i), 0)

/** Parcelas que formam o total, com sinal. Item com indTot=0 não entra; serviço entra à parte. */
export function composicao(n: Nota): { rotulo: string; valor: number }[] {
  const t = n.totais
  const deduz = soma(n.itens, (i) => (i.deduzDesonerado ? i.desonerado : 0))
  return [
    { rotulo: n.tipo === 'cte' ? 'Prestação' : 'Produtos', valor: t.produtos }, { rotulo: 'Serviços', valor: t.servicos }, { rotulo: 'Desconto', valor: -t.desconto }, { rotulo: 'ICMS desonerado', valor: -deduz },
    { rotulo: 'ICMS ST', valor: t.st }, { rotulo: 'FCP ST', valor: t.fcpSt }, { rotulo: 'ICMS monofásico', valor: t.monoRetido }, { rotulo: 'Frete', valor: t.frete }, { rotulo: 'Seguro', valor: t.seguro },
    { rotulo: 'Outras despesas', valor: t.outros }, { rotulo: 'Imp. importação', valor: t.ii }, { rotulo: 'IPI', valor: t.ipi }, { rotulo: 'IPI devolvido', valor: t.ipiDevolvido },
  ].filter((p, i) => i === 0 || p.valor !== 0)
}
/** Quanto do total cabe a cada item; somado por CFOP, fecha com o total da nota. */
export const valorContabil = (i: Item) =>
  (i.somaNoTotal ? i.valor : 0) - i.desconto - (i.deduzDesonerado ? i.desonerado : 0) + i.st + i.fcpSt + i.monoRetido + i.frete + i.seguro + i.outros + i.ii + i.ipi.valor + i.ipiDevolvido

function conferirChave(n: Nota): Achado[] {
  const r: Achado[] = []
  if (!chaveValida(n.chave)) r.push({ codigo: 'chave_dv', gravidade: 'erro', detalhe: 'O dígito verificador da chave não confere' })
  const c = abrirChave(n.chave)!
  const difere: string[] = []
  if (c.uf !== n.uf || (n.emit.uf && SIGLA_UF[c.uf] !== n.emit.uf)) difere.push('UF')
  if (c.anoMes !== n.emissao.slice(2, 4) + n.emissao.slice(5, 7)) difere.push('mês de emissão')
  // Séries 890 a 899 são notas avulsas do fisco: a chave leva o CNPJ da secretaria.
  if (!(n.serie >= 890 && n.serie <= 899) && c.emitente !== n.emit.doc.padStart(14, '0')) difere.push('emitente')
  if (c.modelo !== n.modelo) difere.push('modelo')
  if (c.serie !== n.serie) difere.push('série')
  if (c.numero !== n.numero) difere.push('número')
  if (c.tpEmis !== n.tpEmis) difere.push('tipo de emissão')
  if (c.codigo !== n.codigo.padStart(8, '0')) difere.push('código numérico')
  if (difere.length) r.push({ codigo: 'chave_divergente', gravidade: 'erro', detalhe: `Chave e nota divergem em: ${difere.join(', ')}` })
  return r
}
function conferirPartes(n: Nota): Achado[] {
  const r: Achado[] = []
  if (!documentoValido(n.emit.doc)) r.push({ codigo: 'documento', gravidade: 'erro', detalhe: 'CNPJ ou CPF do emitente inválido' })
  if (n.dest?.doc && n.dest.uf !== 'EX' && !documentoValido(n.dest.doc)) r.push({ codigo: 'documento', gravidade: 'aviso', detalhe: 'CNPJ ou CPF do destinatário inválido' })
  return r
}
function conferirProtocolo(n: Nota): Achado[] {
  const p = n.protocolo
  if (!p) return [{ codigo: 'sem_protocolo', gravidade: 'erro', detalhe: 'XML sem o protocolo de autorização' }]
  const r: Achado[] = []
  if (p.cStat !== '100' && p.cStat !== '150') r.push({ codigo: 'nao_autorizada', gravidade: 'erro', detalhe: `Resposta ${p.cStat}: ${p.motivo}` })
  if (p.chave !== n.chave) r.push({ codigo: 'protocolo_divergente', gravidade: 'erro', detalhe: 'O protocolo é de outra chave' })
  else if (p.digest && n.digestAssinatura && p.digest !== n.digestAssinatura) r.push({ codigo: 'protocolo_divergente', gravidade: 'erro', detalhe: 'O resumo assinado não é o que foi autorizado' })
  return r
}
function conferirItens(n: Nota): Achado[] {
  const r: Achado[] = []
  for (const i of n.itens) {
    const conta = vezes(i.quantidade, i.unitario)
    if (Math.abs(conta - i.valor) > TOLERANCIA) r.push({ codigo: 'item_valor', gravidade: 'erro', detalhe: `Item ${i.n}: ${reais(conta)} calculado, ${reais(i.valor)} na nota` })
  }
  return r
}
function conferirTotais(n: Nota): Achado[] {
  const r: Achado[] = []
  if (n.tipo === 'cte') {
    const comp = n.frete!.componentes
    const s = comp.reduce((a, c) => a + c.valor, 0)
    return comp.length && s !== n.totais.nota ? [{ codigo: 'soma_itens', gravidade: 'erro', detalhe: `Componentes somam ${reais(s)}, prestação ${reais(n.totais.nota)}` }] : []
  }
  const bens = n.itens.filter((i) => !i.servico)
  const temServico = bens.length < n.itens.length
  const campos: [string, keyof Totais, number][] = [
    ['Produtos', 'produtos', soma(bens, (i) => (i.somaNoTotal ? i.valor : 0))],
    // Com serviço na nota, desconto, PIS e COFINS se dividem com o grupo do ISSQN: a soma simples acusaria à toa.
    ...(temServico ? [] : [
      ['Desconto', 'desconto', soma(bens, (i) => i.desconto)], ['PIS', 'pis', soma(bens, (i) => i.pis.valor)], ['COFINS', 'cofins', soma(bens, (i) => i.cofins.valor)],
      ['Frete', 'frete', soma(bens, (i) => i.frete)], ['Seguro', 'seguro', soma(bens, (i) => i.seguro)], ['Outras despesas', 'outros', soma(bens, (i) => i.outros)],
    ] as [string, keyof Totais, number][]),
    ['Base do ICMS', 'baseIcms', soma(bens, (i) => i.icms.base)], ['ICMS', 'icms', soma(bens, (i) => i.icms.valor)], ['ICMS desonerado', 'desonerado', soma(bens, (i) => i.desonerado)],
    ['ICMS ST', 'st', soma(bens, (i) => i.st)], ['FCP', 'fcp', soma(bens, (i) => i.fcp)], ['FCP ST', 'fcpSt', soma(bens, (i) => i.fcpSt)],
    ['IPI', 'ipi', soma(bens, (i) => i.ipi.valor)], ['Imp. importação', 'ii', soma(bens, (i) => i.ii)],
  ]
  if (n.totais.ibs !== undefined) campos.push(['IBS', 'ibs', soma(n.itens, (i) => i.ibs)], ['CBS', 'cbs', soma(n.itens, (i) => i.cbs)])
  for (const [rotulo, campo, calculado] of campos) {
    const informado = n.totais[campo] ?? 0
    if (calculado !== informado) r.push({ codigo: 'soma_itens', gravidade: 'erro', detalhe: `${rotulo}: itens somam ${reais(calculado)}, total diz ${reais(informado)}` })
  }
  const calculado = composicao(n).reduce((s, p) => s + p.valor, 0)
  if (calculado !== n.totais.nota) r.push({ codigo: 'total_nota', gravidade: 'erro', detalhe: `Parcelas somam ${reais(calculado)}, a nota diz ${reais(n.totais.nota)}` })
  return r
}
function conferirImpostos(n: Nota): Achado[] {
  const r: Achado[] = []
  const ver = (i: Item, nome: string, t: Tributo) => {
    if (t.aliquota === undefined) return
    const conta = percentual(t.base, t.aliquota)
    if (Math.abs(conta - t.valor) > TOLERANCIA) r.push({ codigo: 'imposto', gravidade: 'aviso', detalhe: `Item ${i.n}, ${nome}: ${reais(t.base)} × ${Number(t.aliquota).toLocaleString('pt-BR')}% dá ${reais(conta)}, a nota diz ${reais(t.valor)}` })
  }
  for (const i of n.itens) {
    // CST 51 é diferimento: o valor devido é menor que base vezes alíquota por definição.
    if (!i.cst.endsWith('51')) ver(i, 'ICMS', i.icms)
    ver(i, 'IPI', i.ipi)
    ver(i, 'PIS', i.pis)
    ver(i, 'COFINS', i.cofins)
  }
  return r
}
function conferirCfop(n: Nota): Achado[] {
  if (n.tipo === 'cte' || !n.destinoOperacao) return []
  const esperado = String(Number(n.destinoOperacao) + (n.entrada ? 0 : 4))
  const ruins = n.itens.filter((i) => i.cfop[0] !== esperado)
  if (!ruins.length) return []
  const destino = { 1: 'interna', 2: 'interestadual', 3: 'com o exterior' }[n.destinoOperacao] ?? '?'
  return [{ codigo: 'cfop', gravidade: 'aviso', detalhe: `Operação ${destino} pede CFOP ${esperado}.xxx; veio ${[...new Set(ruins.map((i) => i.cfop))].join(', ')}` }]
}
function conferirCobranca(n: Nota): Achado[] {
  const r: Achado[] = []
  const alvo = n.fatura?.liquido || n.totais.nota
  const dups = n.duplicatas.reduce((s, d) => s + d.valor, 0)
  if (n.duplicatas.length && dups !== alvo) r.push({ codigo: 'parcelas', gravidade: 'aviso', detalhe: `Parcelas somam ${reais(dups)}, a fatura é ${reais(alvo)}` })
  // 90 é “sem pagamento” (devolução, remessa).
  const pagos = n.pagamentos.filter((p) => p.forma !== '90')
  const pago = pagos.reduce((s, p) => s + p.valor, 0) - n.troco
  if (pagos.length && pago !== n.totais.nota) r.push({ codigo: 'pagamento', gravidade: 'aviso', detalhe: `Pagamento de ${reais(pago)}, a nota é ${reais(n.totais.nota)}` })
  return r
}

export function conferir(n: Nota): Conferencia {
  let grupos: Conferencia['grupos']
  try {
    grupos = [
      { rotulo: 'Chave de acesso', achados: conferirChave(n) }, { rotulo: 'Autorização', achados: conferirProtocolo(n) }, { rotulo: 'CNPJ e CPF', achados: conferirPartes(n) },
      { rotulo: n.tipo === 'cte' ? 'Componentes' : 'Totais × itens', achados: [...(n.tipo === 'cte' ? [] : conferirItens(n)), ...conferirTotais(n)] }, { rotulo: 'Impostos', achados: conferirImpostos(n) },
      ...(n.tipo === 'cte' ? [] : [{ rotulo: 'CFOP', achados: conferirCfop(n) }, { rotulo: 'Cobrança', achados: conferirCobranca(n) }]),
    ]
  } catch (e) {
    if (!(e instanceof ErroDecimal)) throw e
    grupos = [{ rotulo: 'Números', achados: [{ codigo: 'item_valor', gravidade: 'erro', detalhe: e.message }] }]
  }
  return { grupos, achados: grupos.flatMap((g) => g.achados) }
}
