import { formatoChave } from './chave.ts'
import { ErroDecimal, paraCentavos } from './decimal.ts'
import { tabela } from './rotulos.ts'
import { achar, lerXml, texto, todos, type No } from './xml.ts'

export type Tipo = 'nfe' | 'nfce' | 'cte'
export interface Parte { doc: string; nome: string; fantasia?: string; ie?: string; endereco: string; bairro: string; municipio: string; uf: string; cep: string; fone: string }
export interface Tributo { base: number; aliquota?: string; valor: number }
export interface Item {
  n: number; codigo: string; descricao: string; ncm: string; cfop: string; unidade: string
  /** Texto do XML: têm mais casas que o centavo. */
  quantidade: string; unitario: string
  valor: number; desconto: number; frete: number; seguro: number; outros: number
  somaNoTotal: boolean; servico: boolean
  cst: string; icms: Tributo; desonerado: number; deduzDesonerado: boolean; st: number; fcp: number; fcpSt: number; monoRetido: number
  ipi: Tributo; ipiDevolvido: number; ii: number; pis: Tributo; cofins: Tributo; ibs: number; cbs: number
}
export interface Totais {
  baseIcms: number; icms: number; desonerado: number; fcp: number; baseSt: number; st: number; fcpSt: number; monoRetido: number
  produtos: number; frete: number; seguro: number; desconto: number; ii: number; ipi: number; ipiDevolvido: number
  pis: number; cofins: number; outros: number; servicos: number; nota: number; ibs?: number; cbs?: number
}
export interface Protocolo { numero: string; cStat: string; motivo: string; em: string; chave: string; digest?: string }
export interface Frete { modal: string; origem: string; destino: string; tomador: string; tomadorDoc?: string; remetente?: Parte; carga: number; produto: string; peso?: string; componentes: { nome: string; valor: number }[]; receber: number; icms: Tributo; cst: string }
export interface Nota {
  tipo: Tipo; chave: string; uf: string; modelo: string; serie: number; numero: number; codigo: string; tpEmis: string
  homologacao: boolean; entrada: boolean; destinoOperacao?: string; natureza: string; emissao: string; saida?: string
  emit: Parte; dest?: Parte; itens: Item[]; totais: Totais
  transporte?: { modalidade: string; nome?: string; doc?: string; uf?: string; placa?: string; volumes?: string; especie?: string; pesoBruto?: string; pesoLiquido?: string }
  fatura?: { numero: string; liquido: number }; duplicatas: { numero: string; vence: string; valor: number }[]
  pagamentos: { forma: string; valor: number }[]; troco: number
  complemento: string; protocolo?: Protocolo; digestAssinatura?: string
  /** Chaves citadas: NF-e transportada (CT-e) ou nota referenciada (NF-e). */
  referencias: string[]; frete?: Frete
}
export interface Evento { chave: string; codigo: string; seq: number; em: string; descricao: string; texto: string; registrado: boolean; protocolo?: string }
export interface Inutilizacao { cnpj: string; ano: string; modelo: string; serie: number; ini: number; fim: number; justificativa: string; registrada: boolean; protocolo?: string; em?: string }
export type Documento = { tipo: 'nota'; nota: Nota } | { tipo: 'evento'; evento: Evento } | { tipo: 'inutilizacao'; inutilizacao: Inutilizacao }

export class ErroDeLeitura extends Error {}

function exigir(no: No | undefined, caminho: string): string {
  return texto(no, caminho) ?? (() => { throw new ErroDeLeitura(`Falta o campo ${caminho}`) })()
}
function inteiro(no: No | undefined, caminho: string): number {
  const t = exigir(no, caminho)
  if (!/^\d{1,9}$/.test(t)) throw new ErroDeLeitura(`${caminho} não é um número inteiro`)
  return Number(t)
}
function dataHora(no: No | undefined, caminho: string, antigo?: string): string {
  const t = texto(no, caminho) ?? (antigo && texto(no, antigo)) ?? exigir(no, caminho)
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T\d{2}:\d{2}:\d{2}([+-]\d{2}:\d{2}|Z)?)?$/.test(t)) throw new ErroDeLeitura(`Data inválida em ${caminho}`)
  return t
}
const din = (no: No | undefined, caminho: string) => {
  try { return paraCentavos(texto(no, caminho)) } catch (e) { throw e instanceof ErroDecimal ? new ErroDeLeitura(`${caminho}: ${e.message}`) : e }
}

function cfop(no: No | undefined): string {
  const c = exigir(no, 'CFOP')
  if (!/^[1-7]\d{3}$/.test(c)) throw new ErroDeLeitura(`CFOP inválido: ${c.slice(0, 10)}`)
  return c
}
function parte(no: No, endereco: string): Parte {
  const e = achar(no, endereco)
  return {
    doc: texto(no, 'CNPJ') ?? texto(no, 'CPF') ?? texto(no, 'idEstrangeiro') ?? '', nome: texto(no, 'xNome') ?? 'Sem nome', fantasia: texto(no, 'xFant'), ie: texto(no, 'IE'),
    endereco: [texto(e, 'xLgr'), texto(e, 'nro'), texto(e, 'xCpl')].filter(Boolean).join(', '),
    bairro: texto(e, 'xBairro') ?? '', municipio: texto(e, 'xMun') ?? '', uf: texto(e, 'UF') ?? '', cep: texto(e, 'CEP') ?? '', fone: texto(e, 'fone') ?? texto(no, 'fone') ?? '',
  }
}
const tributo = (g: No | undefined, aliq: string, valor: string): Tributo => ({ base: din(g, 'vBC'), aliquota: texto(g, aliq), valor: din(g, valor) })

function item(det: No, i: number): Item {
  const p = achar(det, 'prod')
  const imposto = achar(det, 'imposto')
  const icms = achar(imposto, 'ICMS')?.filhos[0]
  const pis = achar(imposto, 'PIS')?.filhos[0]
  const cofins = achar(imposto, 'COFINS')?.filhos[0]
  const quantidade = exigir(p, 'qCom')
  const unitario = exigir(p, 'vUnCom')
  din(p, 'qCom'); din(p, 'vUnCom')
  return {
    n: Number(det.attrs.get('nItem')) || i + 1, codigo: texto(p, 'cProd') ?? '', descricao: exigir(p, 'xProd'), ncm: texto(p, 'NCM') ?? '', cfop: cfop(p), unidade: texto(p, 'uCom') ?? '',
    quantidade, unitario, valor: din(p, 'vProd'), desconto: din(p, 'vDesc'), frete: din(p, 'vFrete'), seguro: din(p, 'vSeg'), outros: din(p, 'vOutro'),
    somaNoTotal: texto(p, 'indTot') !== '0', servico: !!achar(imposto, 'ISSQN'),
    cst: (texto(icms, 'orig') ?? '') + (texto(icms, 'CST') ?? texto(icms, 'CSOSN') ?? ''), icms: tributo(icms, 'pICMS', 'vICMS'),
    desonerado: din(icms, 'vICMSDeson'), deduzDesonerado: texto(icms, 'indDeduzDeson') === '1',
    st: din(icms, 'vICMSST'), fcp: din(icms, 'vFCP'), fcpSt: din(icms, 'vFCPST'), monoRetido: din(icms, 'vICMSMonoReten'),
    ipi: tributo(achar(imposto, 'IPI/IPITrib'), 'pIPI', 'vIPI'), ipiDevolvido: din(det, 'impostoDevol/IPI/vIPIDevol'), ii: din(imposto, 'II/vII'),
    pis: tributo(pis, 'pPIS', 'vPIS'), cofins: tributo(cofins, 'pCOFINS', 'vCOFINS'),
    ibs: din(imposto, 'IBSCBS/gIBSCBS/vIBS'), cbs: din(imposto, 'IBSCBS/gIBSCBS/gCBS/vCBS'),
  }
}

function protocolo(proc: No, prot: string, ch: string): Protocolo | undefined {
  const p = achar(proc, `${prot}/infProt`)
  if (!p) return undefined
  return { numero: texto(p, 'nProt') ?? '', cStat: exigir(p, 'cStat'), motivo: texto(p, 'xMotivo') ?? '', em: texto(p, 'dhRecbto') ?? '', chave: texto(p, ch) ?? '', digest: texto(p, 'digVal') }
}
function chaveDoId(inf: No, prefixo: string): string {
  const id = inf.attrs.get('Id') ?? ''
  const chave = id.startsWith(prefixo) ? id.slice(prefixo.length) : ''
  if (!formatoChave(chave)) throw new ErroDeLeitura('Chave de acesso ausente ou fora do formato')
  return chave
}
function basico(ide: No | undefined, numero: string, codigo: string) {
  return {
    uf: exigir(ide, 'cUF'), modelo: exigir(ide, 'mod'), serie: inteiro(ide, 'serie'), numero: inteiro(ide, numero), codigo: exigir(ide, codigo),
    tpEmis: texto(ide, 'tpEmis') ?? '1', homologacao: texto(ide, 'tpAmb') === '2', natureza: texto(ide, 'natOp') ?? '',
  }
}

function lerNfe(raiz: No): Nota {
  const nfe = raiz.nome === 'NFe' ? raiz : achar(raiz, 'NFe')
  const inf = achar(nfe, 'infNFe')
  if (!inf) throw new ErroDeLeitura('Falta o grupo infNFe')
  const ide = achar(inf, 'ide')
  const emit = achar(inf, 'emit')
  if (!emit) throw new ErroDeLeitura('Falta o emitente')
  const dest = achar(inf, 'dest')
  const base = basico(ide, 'nNF', 'cNF')
  if (base.modelo !== '55' && base.modelo !== '65') throw new ErroDeLeitura(`Modelo ${base.modelo} não é NF-e nem NFC-e`)
  const itens = todos(inf, 'det').map(item)
  if (!itens.length) throw new ErroDeLeitura('Nota sem itens')
  const t = achar(inf, 'total/ICMSTot')
  exigir(t, 'vNF')
  const transp = achar(inf, 'transp')
  const vol = achar(transp, 'vol')
  const novos = achar(inf, 'total/IBSCBSTot')
  return {
    tipo: base.modelo === '65' ? 'nfce' : 'nfe', chave: chaveDoId(inf, 'NFe'), ...base,
    entrada: texto(ide, 'tpNF') === '0', destinoOperacao: texto(ide, 'idDest'), emissao: dataHora(ide, 'dhEmi', 'dEmi'), saida: texto(ide, 'dhSaiEnt'),
    emit: parte(emit, 'enderEmit'), dest: dest && parte(dest, 'enderDest'), itens,
    totais: {
      baseIcms: din(t, 'vBC'), icms: din(t, 'vICMS'), desonerado: din(t, 'vICMSDeson'), fcp: din(t, 'vFCP'), baseSt: din(t, 'vBCST'), st: din(t, 'vST'), fcpSt: din(t, 'vFCPST'), monoRetido: din(t, 'vICMSMonoReten'),
      produtos: din(t, 'vProd'), frete: din(t, 'vFrete'), seguro: din(t, 'vSeg'), desconto: din(t, 'vDesc'), ii: din(t, 'vII'), ipi: din(t, 'vIPI'), ipiDevolvido: din(t, 'vIPIDevol'),
      pis: din(t, 'vPIS'), cofins: din(t, 'vCOFINS'), outros: din(t, 'vOutro'), servicos: din(inf, 'total/ISSQNtot/vServ'), nota: din(t, 'vNF'),
      ...(novos ? { ibs: din(novos, 'gIBS/vIBS'), cbs: din(novos, 'gCBS/vCBS') } : {}),
    },
    transporte: transp && {
      modalidade: texto(transp, 'modFrete') ?? '9', nome: texto(transp, 'transporta/xNome'), doc: texto(transp, 'transporta/CNPJ') ?? texto(transp, 'transporta/CPF'), uf: texto(transp, 'transporta/UF'),
      placa: texto(transp, 'veicTransp/placa'), volumes: texto(vol, 'qVol'), especie: texto(vol, 'esp'), pesoBruto: texto(vol, 'pesoB'), pesoLiquido: texto(vol, 'pesoL'),
    },
    fatura: achar(inf, 'cobr/fat') && { numero: texto(inf, 'cobr/fat/nFat') ?? '', liquido: din(inf, 'cobr/fat/vLiq') },
    duplicatas: todos(achar(inf, 'cobr'), 'dup').map((d) => ({ numero: texto(d, 'nDup') ?? '', vence: texto(d, 'dVenc') ?? '', valor: din(d, 'vDup') })),
    pagamentos: todos(achar(inf, 'pag'), 'detPag').map((d) => ({ forma: texto(d, 'tPag') ?? '99', valor: din(d, 'vPag') })), troco: din(inf, 'pag/vTroco'),
    complemento: [texto(inf, 'infAdic/infAdFisco'), texto(inf, 'infAdic/infCpl')].filter(Boolean).join('\n'),
    protocolo: protocolo(raiz, 'protNFe', 'chNFe'), digestAssinatura: texto(nfe, 'Signature/SignedInfo/Reference/DigestValue'),
    referencias: todos(ide, 'NFref').map((r) => texto(r, 'refNFe')).filter((r) => r !== undefined),
  }
}

const TOMADOR = tabela({ 0: 'rem', 1: 'exped', 2: 'receb', 3: 'dest' })
function lerCte(raiz: No): Nota {
  const cte = raiz.nome === 'CTe' ? raiz : achar(raiz, 'CTe')
  const inf = achar(cte, 'infCte')
  if (!inf) throw new ErroDeLeitura('Falta o grupo infCte')
  const ide = achar(inf, 'ide')
  const emit = achar(inf, 'emit')
  if (!emit) throw new ErroDeLeitura('Falta o emitente')
  const base = basico(ide, 'nCT', 'cCT')
  if (base.modelo !== '57') throw new ErroDeLeitura(`Modelo ${base.modelo} de CT-e não é lido`)
  const rem = achar(inf, 'rem')
  const dest = achar(inf, 'dest')
  const outro = achar(ide, 'toma4')
  const indicado = TOMADOR[texto(ide, 'toma3/toma') ?? '']
  const toma = outro ?? (indicado ? achar(inf, indicado) : undefined)
  const icms = achar(inf, 'imp/ICMS')?.filhos[0]
  const norm = achar(inf, 'infCTeNorm')
  exigir(inf, 'vPrest/vTPrest')
  const zero = { base: 0, valor: 0 }
  const total = din(inf, 'vPrest/vTPrest')
  const imposto = tributo(icms, 'pICMS', 'vICMS')
  const natureza = base.natureza || 'Prestação de serviço de transporte'
  return {
    tipo: 'cte', chave: chaveDoId(inf, 'CTe'), ...base, natureza, entrada: false, emissao: dataHora(ide, 'dhEmi'),
    emit: parte(emit, 'enderEmit'), dest: dest && parte(dest, 'enderDest'),
    // Um CT-e tem um CFOP só; virar item deixa a apuração por CFOP igual para os três tipos.
    itens: [{ n: 1, codigo: '', descricao: natureza, ncm: '', cfop: cfop(ide), unidade: 'SV', quantidade: '1', unitario: texto(inf, 'vPrest/vTPrest')!, valor: total, desconto: 0, frete: 0, seguro: 0, outros: 0, somaNoTotal: true, servico: false, cst: texto(icms, 'CST') ?? '', icms: imposto, desonerado: 0, deduzDesonerado: false, st: 0, fcp: 0, fcpSt: 0, monoRetido: 0, ipi: zero, ipiDevolvido: 0, ii: 0, pis: zero, cofins: zero, ibs: 0, cbs: 0 }],
    totais: { baseIcms: imposto.base, icms: imposto.valor, desonerado: 0, fcp: 0, baseSt: 0, st: 0, fcpSt: 0, monoRetido: 0, produtos: total, frete: 0, seguro: 0, desconto: 0, ii: 0, ipi: 0, ipiDevolvido: 0, pis: 0, cofins: 0, outros: 0, servicos: 0, nota: total },
    duplicatas: [], pagamentos: [], troco: 0, complemento: texto(inf, 'compl/xObs') ?? '',
    protocolo: protocolo(raiz, 'protCTe', 'chCTe'), digestAssinatura: texto(cte, 'Signature/SignedInfo/Reference/DigestValue'),
    referencias: todos(achar(norm, 'infDoc'), 'infNFe').map((n) => texto(n, 'chave')).filter((c) => c !== undefined),
    frete: {
      modal: texto(ide, 'modal') ?? '', origem: `${texto(ide, 'xMunIni') ?? ''}/${texto(ide, 'UFIni') ?? ''}`, destino: `${texto(ide, 'xMunFim') ?? ''}/${texto(ide, 'UFFim') ?? ''}`,
      tomador: texto(toma, 'xNome') ?? 'Não informado', tomadorDoc: texto(toma, 'CNPJ') ?? texto(toma, 'CPF'), remetente: rem && parte(rem, 'enderReme'), carga: din(norm, 'infCarga/vCarga'), produto: texto(norm, 'infCarga/proPred') ?? '', peso: texto(norm, 'infCarga/infQ/qCarga'),
      componentes: todos(achar(inf, 'vPrest'), 'Comp').map((c) => ({ nome: texto(c, 'xNome') ?? '', valor: din(c, 'vComp') })), receber: din(inf, 'vPrest/vRec'), icms: imposto, cst: texto(icms, 'CST') ?? '',
    },
  }
}

function lerEvento(raiz: No): Evento {
  const evento = ['evento', 'eventoCTe'].includes(raiz.nome) ? raiz : achar(raiz, 'evento') ?? achar(raiz, 'eventoCTe')
  const inf = achar(evento, 'infEvento')
  if (!inf) throw new ErroDeLeitura('Falta o grupo infEvento')
  const chave = texto(inf, 'chNFe') ?? exigir(inf, 'chCTe')
  if (!formatoChave(chave)) throw new ErroDeLeitura('Evento com chave fora do formato')
  const det = achar(inf, 'detEvento')
  const corpo = texto(det, 'descEvento') ? det : det?.filhos[0]
  const ret = achar(raiz, 'retEvento/infEvento') ?? achar(raiz, 'retEventoCTe/infEvento')
  return {
    chave, codigo: exigir(inf, 'tpEvento'), seq: inteiro(inf, 'nSeqEvento'), em: dataHora(inf, 'dhEvento'), descricao: texto(corpo, 'descEvento') ?? 'Evento',
    texto: texto(corpo, 'xCorrecao') ?? texto(corpo, 'xJust') ?? '', registrado: ['135', '136', '155'].includes(texto(ret, 'cStat') ?? ''), protocolo: texto(ret, 'nProt'),
  }
}
function lerInutilizacao(raiz: No): Inutilizacao {
  const inf = achar(raiz.nome.toLowerCase() === 'procinutnfe' ? achar(raiz, 'inutNFe') : raiz, 'infInut')
  if (!inf) throw new ErroDeLeitura('Falta o grupo infInut')
  const ini = inteiro(inf, 'nNFIni')
  const fim = inteiro(inf, 'nNFFin')
  if (fim < ini) throw new ErroDeLeitura('Faixa inutilizada invertida')
  const ret = achar(raiz, 'retInutNFe/infInut')
  return { cnpj: exigir(inf, 'CNPJ'), ano: exigir(inf, 'ano'), modelo: exigir(inf, 'mod'), serie: inteiro(inf, 'serie'), ini, fim, justificativa: texto(inf, 'xJust') ?? '', registrada: texto(ret, 'cStat') === '102', protocolo: texto(ret, 'nProt'), em: texto(ret, 'dhRecbto') }
}

export function lerDocumento(origem: string): Documento {
  const raiz = lerXml(origem)
  switch (raiz.nome.toLowerCase()) {
    case 'nfeproc': case 'nfe': return { tipo: 'nota', nota: lerNfe(raiz) }
    case 'cteproc': case 'cte': return { tipo: 'nota', nota: lerCte(raiz) }
    case 'proceventonfe': case 'evento': case 'proceventocte': case 'eventocte': return { tipo: 'evento', evento: lerEvento(raiz) }
    case 'procinutnfe': case 'inutnfe': return { tipo: 'inutilizacao', inutilizacao: lerInutilizacao(raiz) }
    default: throw new ErroDeLeitura(`<${raiz.nome.slice(0, 40)}> não é NF-e, NFC-e, CT-e, evento ou inutilização`)
  }
}
