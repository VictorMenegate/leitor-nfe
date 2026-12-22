import { montarChave } from './chave.ts'
import { paraXml, percentual, ratear, vezes } from './decimal.ts'
import { SIGLA_UF } from './rotulos.ts'

/** XML de exemplo no leiaute 4.00, sempre em homologação e sem assinatura: serve para testar, não para emitir. */
export interface PessoaExemplo { doc: string; nome: string; uf: string; municipio: string; endereco?: string; bairro?: string; cep?: string; ie?: string; fone?: string }
export interface ItemExemplo { codigo: string; descricao: string; ncm: string; cfop: string; un: string; qtd: string; unit: string; icms: string; ipi?: string; desconto?: number }
export type Defeito = 'total' | 'icms' | 'parcela' | 'sem_protocolo' | 'chave' | 'item'
export interface NotaExemplo {
  modelo: '55' | '65'; serie: number; numero: number; codigo: number; emissao: string; natureza: string
  emit: PessoaExemplo; dest?: PessoaExemplo; itens: ItemExemplo[]; frete?: number; parcelas?: number; forma?: string; transportadora?: PessoaExemplo; volumes?: number; obs?: string; defeito?: Defeito
}
const AVISO = 'EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
const NS = 'xmlns="http://www.portalfiscal.inf.br/nfe"'
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const tag = (n: string, v: string | number | undefined) => (v === undefined || v === '' ? '' : `<${n}>${esc(String(v))}</${n}>`)
const din = (n: string, c: number, sempre = true) => (sempre || c ? `<${n}>${paraXml(c)}</${n}>` : '')
const COD_UF = Object.fromEntries(Object.entries(SIGLA_UF).map(([c, s]) => [s, c]))
const soma = (v: number[]) => v.reduce((a, b) => a + b, 0)
const pessoa = (no: string, ender: string, p: PessoaExemplo) =>
  `<${no}>${tag(p.doc.length === 11 ? 'CPF' : 'CNPJ', p.doc)}${tag('xNome', p.nome)}<${ender}>${tag('xLgr', p.endereco ?? 'Rua de Exemplo')}${tag('nro', '100')}${tag('xBairro', p.bairro ?? 'Centro')}${tag('xMun', p.municipio)}${tag('UF', p.uf)}${tag('CEP', p.cep ?? '01000000')}${tag('fone', p.fone)}</${ender}>${tag('IE', p.ie)}</${no}>`
const protocoloFalso = (numero: number, codigo: number) => `9${String(numero).padStart(6, '0')}${String(codigo).padStart(8, '0')}`

export function chaveExemplo(n: Pick<NotaExemplo, 'modelo' | 'serie' | 'numero' | 'codigo' | 'emissao' | 'emit'>): string {
  return montarChave({ uf: COD_UF[n.emit.uf]!, anoMes: n.emissao.slice(2, 4) + n.emissao.slice(5, 7), emitente: n.emit.doc, modelo: n.modelo, serie: n.serie, numero: n.numero, tpEmis: '1', codigo: String(n.codigo) })
}

export function gerarNota(n: NotaExemplo): { chave: string; xml: string; total: number } {
  let chave = chaveExemplo(n)
  if (n.defeito === 'chave') chave = chave.slice(0, 43) + ((Number(chave[43]) + 1) % 10)
  const brutos = n.itens.map((i) => vezes(i.qtd, i.unit))
  const fretes = ratear(n.frete ?? 0, brutos)
  const linhas = n.itens.map((i, k) => {
    const valor = brutos[k]! + (n.defeito === 'item' && k === 0 ? 1000 : 0)
    const base = valor - (i.desconto ?? 0) + fretes[k]!
    const bruto = valor - (i.desconto ?? 0)
    const icms = percentual(base, i.icms) + (n.defeito === 'icms' && k === 0 ? 137 : 0)
    return { i, valor, base, bruto, icms, ipi: i.ipi ? percentual(bruto, i.ipi) : 0, pis: percentual(bruto, '1.65'), cofins: percentual(bruto, '7.60'), ibs: percentual(bruto, '0.10'), cbs: percentual(bruto, '0.90'), frete: fretes[k]!, desconto: i.desconto ?? 0 }
  })
  const t = (f: (l: (typeof linhas)[number]) => number) => soma(linhas.map(f))
  const certo = t((l) => l.bruto + l.frete + l.ipi)
  const total = certo + (n.defeito === 'total' ? 1890 : 0)
  const interno = !n.dest || n.dest.uf === n.emit.uf
  const det = linhas.map((l, k) => `<det nItem="${k + 1}"><prod>${tag('cProd', l.i.codigo)}<cEAN>SEM GTIN</cEAN>${tag('xProd', l.i.descricao)}${tag('NCM', l.i.ncm)}${tag('CFOP', l.i.cfop)}${tag('uCom', l.i.un)}${tag('qCom', l.i.qtd)}${tag('vUnCom', l.i.unit)}${din('vProd', l.valor)}<cEANTrib>SEM GTIN</cEANTrib>${tag('uTrib', l.i.un)}${tag('qTrib', l.i.qtd)}${tag('vUnTrib', l.i.unit)}${din('vFrete', l.frete, false)}${din('vDesc', l.desconto, false)}<indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST><modBC>3</modBC>${din('vBC', l.base)}${tag('pICMS', l.i.icms)}${din('vICMS', l.icms)}</ICMS00></ICMS>${l.i.ipi ? `<IPI><cEnq>999</cEnq><IPITrib><CST>50</CST>${din('vBC', l.bruto)}${tag('pIPI', l.i.ipi)}${din('vIPI', l.ipi)}</IPITrib></IPI>` : ''}<PIS><PISAliq><CST>01</CST>${din('vBC', l.bruto)}<pPIS>1.65</pPIS>${din('vPIS', l.pis)}</PISAliq></PIS><COFINS><COFINSAliq><CST>01</CST>${din('vBC', l.bruto)}<pCOFINS>7.60</pCOFINS>${din('vCOFINS', l.cofins)}</COFINSAliq></COFINS><IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS>${din('vBC', l.bruto)}<gIBSUF><pIBSUF>0.10</pIBSUF>${din('vIBSUF', l.ibs)}</gIBSUF><gIBSMun><pIBSMun>0.00</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>${din('vIBS', l.ibs)}<gCBS><pCBS>0.90</pCBS>${din('vCBS', l.cbs)}</gCBS></gIBSCBS></IBSCBS></imposto></det>`).join('')
  const icmsTot = `<ICMSTot>${din('vBC', t((l) => l.base))}${din('vICMS', t((l) => l.icms))}<vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>${din('vProd', t((l) => l.valor))}${din('vFrete', n.frete ?? 0)}<vSeg>0.00</vSeg>${din('vDesc', t((l) => l.desconto))}<vII>0.00</vII>${din('vIPI', t((l) => l.ipi))}<vIPIDevol>0.00</vIPIDevol>${din('vPIS', t((l) => l.pis))}${din('vCOFINS', t((l) => l.cofins))}<vOutro>0.00</vOutro>${din('vNF', total)}</ICMSTot><IBSCBSTot>${din('vBCIBSCBS', t((l) => l.bruto))}<gIBS>${din('vIBS', t((l) => l.ibs))}</gIBS><gCBS>${din('vCBS', t((l) => l.cbs))}</gCBS></IBSCBSTot>`
  const partes = n.parcelas ? ratear(total, Array(n.parcelas).fill(1)) : []
  if (n.defeito === 'parcela' && partes.length) partes[partes.length - 1]! -= 500
  const vence = (k: number) => new Date(Date.parse(`${n.emissao.slice(0, 10)}T00:00:00Z`) + (k + 1) * 30 * 864e5).toISOString().slice(0, 10)
  const cobr = partes.length ? `<cobr><fat>${tag('nFat', n.numero)}${din('vOrig', total)}<vDesc>0.00</vDesc>${din('vLiq', total)}</fat>${partes.map((v, k) => `<dup>${tag('nDup', String(k + 1).padStart(3, '0'))}${tag('dVenc', vence(k))}${din('vDup', v)}</dup>`).join('')}</cobr>` : ''
  const tr = n.transportadora
  const transp = `<transp><modFrete>${tr || n.frete ? 0 : 9}</modFrete>${tr ? `<transporta>${tag('CNPJ', tr.doc)}${tag('xNome', tr.nome)}${tag('UF', tr.uf)}</transporta>` : ''}${n.volumes ? `<vol>${tag('qVol', n.volumes)}<esp>CAIXA</esp>${tag('pesoL', `${n.volumes * 4}.200`)}${tag('pesoB', `${n.volumes * 4}.800`)}</vol>` : ''}</transp>`
  const xml = `<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00" ${NS}><NFe ${NS}><infNFe versao="4.00" Id="NFe${chave}"><ide>${tag('cUF', COD_UF[n.emit.uf])}${tag('cNF', String(n.codigo).padStart(8, '0'))}${tag('natOp', n.natureza)}${tag('mod', n.modelo)}${tag('serie', n.serie)}${tag('nNF', n.numero)}${tag('dhEmi', n.emissao)}${n.modelo === '55' ? tag('dhSaiEnt', n.emissao) : ''}<tpNF>1</tpNF><idDest>${interno ? 1 : 2}</idDest><tpImp>${n.modelo === '65' ? 4 : 1}</tpImp><tpEmis>1</tpEmis>${tag('cDV', chave[43])}<tpAmb>2</tpAmb><finNFe>1</finNFe><indFinal>${n.modelo === '65' ? 1 : 0}</indFinal><indPres>1</indPres><procEmi>0</procEmi><verProc>exemplo</verProc></ide>${pessoa('emit', 'enderEmit', n.emit)}${n.dest ? pessoa('dest', 'enderDest', n.dest) : ''}${det}<total>${icmsTot}</total>${transp}${cobr}<pag><detPag>${tag('tPag', n.forma ?? (partes.length ? '15' : '17'))}${din('vPag', total)}</detPag></pag><infAdic>${tag('infCpl', [AVISO, n.obs].filter(Boolean).join('. '))}</infAdic></infNFe></NFe>${n.defeito === 'sem_protocolo' ? '' : `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>EXEMPLO</verAplic>${tag('chNFe', chave)}${tag('dhRecbto', n.emissao)}${tag('nProt', protocoloFalso(n.numero, n.codigo))}<cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>`}</nfeProc>`
  return { chave, xml, total }
}

export interface CteExemplo { serie: number; numero: number; codigo: number; emissao: string; emit: PessoaExemplo; rem: PessoaExemplo; dest: PessoaExemplo; carga: number; peso: string; fretePeso: number; adValorem: number; notas: string[] }
export function gerarCte(c: CteExemplo): { chave: string; xml: string; total: number } {
  const chave = montarChave({ uf: COD_UF[c.emit.uf]!, anoMes: c.emissao.slice(2, 4) + c.emissao.slice(5, 7), emitente: c.emit.doc, modelo: '57', serie: c.serie, numero: c.numero, tpEmis: '1', codigo: String(c.codigo) })
  const total = c.fretePeso + c.adValorem
  const ns = 'xmlns="http://www.portalfiscal.inf.br/cte"'
  const cfop = c.rem.uf === c.dest.uf ? '5353' : '6353'
  const xml = `<?xml version="1.0" encoding="UTF-8"?><cteProc versao="4.00" ${ns}><CTe ${ns}><infCte versao="4.00" Id="CTe${chave}"><ide>${tag('cUF', COD_UF[c.emit.uf])}${tag('cCT', String(c.codigo).padStart(8, '0'))}${tag('CFOP', cfop)}<natOp>Prestação de serviço de transporte</natOp><mod>57</mod>${tag('serie', c.serie)}${tag('nCT', c.numero)}${tag('dhEmi', c.emissao)}<tpImp>1</tpImp><tpEmis>1</tpEmis>${tag('cDV', chave[43])}<tpAmb>2</tpAmb><tpCTe>0</tpCTe><modal>01</modal><tpServ>0</tpServ>${tag('xMunIni', c.rem.municipio)}${tag('UFIni', c.rem.uf)}${tag('xMunFim', c.dest.municipio)}${tag('UFFim', c.dest.uf)}<toma3><toma>0</toma></toma3></ide><compl>${tag('xObs', AVISO)}</compl>${pessoa('emit', 'enderEmit', c.emit)}${pessoa('rem', 'enderReme', c.rem)}${pessoa('dest', 'enderDest', c.dest)}<vPrest>${din('vTPrest', total)}${din('vRec', total)}<Comp><xNome>Frete peso</xNome>${din('vComp', c.fretePeso)}</Comp><Comp><xNome>Ad valorem</xNome>${din('vComp', c.adValorem)}</Comp></vPrest><imp><ICMS><ICMS00><CST>00</CST>${din('vBC', total)}<pICMS>12.00</pICMS>${din('vICMS', percentual(total, '12.00'))}</ICMS00></ICMS></imp><infCTeNorm><infCarga>${din('vCarga', c.carga)}<proPred>Papelaria</proPred><infQ><cUnid>01</cUnid><tpMed>PESO BRUTO</tpMed>${tag('qCarga', c.peso)}</infQ></infCarga><infDoc>${c.notas.map((n) => `<infNFe>${tag('chave', n)}</infNFe>`).join('')}</infDoc></infCTeNorm></infCte></CTe><protCTe versao="4.00"><infProt><tpAmb>2</tpAmb>${tag('chCTe', chave)}${tag('dhRecbto', c.emissao)}${tag('nProt', protocoloFalso(c.numero, c.codigo))}<cStat>100</cStat><xMotivo>Autorizado o uso do CT-e</xMotivo></infProt></protCTe></cteProc>`
  return { chave, xml, total }
}

export function gerarEvento(e: { chave: string; tipo: 'cancelamento' | 'correcao'; seq?: number; em: string; texto: string }): string {
  const cancela = e.tipo === 'cancelamento'
  const codigo = cancela ? '110111' : '110110'
  const seq = e.seq ?? 1
  return `<?xml version="1.0" encoding="UTF-8"?><procEventoNFe versao="1.00" ${NS}><evento versao="1.00"><infEvento Id="ID${codigo}${e.chave}${String(seq).padStart(2, '0')}">${tag('cOrgao', e.chave.slice(0, 2))}<tpAmb>2</tpAmb>${tag('CNPJ', e.chave.slice(6, 20))}${tag('chNFe', e.chave)}${tag('dhEvento', e.em)}${tag('tpEvento', codigo)}${tag('nSeqEvento', seq)}<verEvento>1.00</verEvento><detEvento versao="1.00">${cancela ? `<descEvento>Cancelamento</descEvento>${tag('xJust', e.texto)}` : `<descEvento>Carta de Correção</descEvento>${tag('xCorrecao', e.texto)}`}</detEvento></infEvento></evento><retEvento versao="1.00"><infEvento><tpAmb>2</tpAmb><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo>${tag('chNFe', e.chave)}${tag('tpEvento', codigo)}${tag('nSeqEvento', seq)}${tag('dhRegEvento', e.em)}${tag('nProt', `8${e.chave.slice(28, 43)}`.slice(0, 15))}</infEvento></retEvento></procEventoNFe>`
}
export function gerarInutilizacao(i: { emit: PessoaExemplo; modelo: string; serie: number; ini: number; fim: number; em: string; justificativa: string }): string {
  const corpo = `<tpAmb>2</tpAmb>${tag('cUF', COD_UF[i.emit.uf])}${tag('ano', i.em.slice(2, 4))}${tag('CNPJ', i.emit.doc)}${tag('mod', i.modelo)}${tag('serie', i.serie)}${tag('nNFIni', i.ini)}${tag('nNFFin', i.fim)}`
  return `<?xml version="1.0" encoding="UTF-8"?><ProcInutNFe versao="4.00" ${NS}><inutNFe versao="4.00"><infInut><xServ>INUTILIZAR</xServ>${corpo}${tag('xJust', i.justificativa)}</infInut></inutNFe><retInutNFe versao="4.00"><infInut><cStat>102</cStat><xMotivo>Inutilizacao de numero homologado</xMotivo>${corpo}${tag('dhRecbto', i.em)}${tag('nProt', protocoloFalso(i.ini, i.fim))}</infInut></retInutNFe></ProcInutNFe>`
}
