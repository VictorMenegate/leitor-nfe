import { describe, expect, test } from 'vitest'
import { montarChave } from '../src/core/chave.ts'
import { composicao, conferir, valorContabil } from '../src/core/conferir.ts'
import { csv, valorCsv } from '../src/core/csv.ts'
import { gerarCte, gerarEvento, gerarInutilizacao, gerarNota, type NotaExemplo } from '../src/core/gerador.ts'
import { lerDocumento, type Nota } from '../src/core/nota.ts'
import { analisar, faixa, type Uso } from '../src/core/numeracao.ts'

/** Nota escrita à mão, sem o gerador, para as duas pontas não errarem juntas. */
const CHAVE = montarChave({ uf: '35', anoMes: '2611', emitente: '11222333000181', modelo: '55', serie: 1, numero: 77, tpEmis: '1', codigo: '12345678' })
const FIXA = `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${CHAVE}" versao="4.00">
<ide><cUF>35</cUF><cNF>12345678</cNF><natOp>Venda</natOp><mod>55</mod><serie>1</serie><nNF>77</nNF><dhEmi>2026-11-30T23:30:00-03:00</dhEmi><tpNF>1</tpNF><idDest>2</idDest><tpEmis>1</tpEmis><tpAmb>2</tpAmb></ide>
<emit><CNPJ>11222333000181</CNPJ><xNome>Loja &amp; Cia</xNome><enderEmit><xLgr>Rua A</xLgr><nro>1</nro><UF>SP</UF></enderEmit></emit>
<dest><CPF>11144477735</CPF><xNome>Cliente</xNome><enderDest><UF>RJ</UF></enderDest></dest>
<det nItem="1"><prod><cProd>A</cProd><xProd>Resma</xProd><NCM>48025610</NCM><CFOP>6102</CFOP><uCom>UN</uCom><qCom>3.0000</qCom><vUnCom>33.3333</vUnCom><vProd>100.00</vProd><vFrete>10.00</vFrete><vDesc>5.00</vDesc><indTot>1</indTot></prod>
<imposto><ICMS><ICMS10><orig>0</orig><CST>10</CST><vBC>105.00</vBC><pICMS>12.00</pICMS><vICMS>12.60</vICMS><vICMSST>7.40</vICMSST></ICMS10></ICMS><IPI><IPITrib><CST>50</CST><vBC>95.00</vBC><pIPI>5.00</pIPI><vIPI>4.75</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>B</cProd><xProd>Catálogo</xProd><CFOP>6910</CFOP><uCom>UN</uCom><qCom>1</qCom><vUnCom>9.90</vUnCom><vProd>9.90</vProd><indTot>0</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS></imposto></det>
<total><ICMSTot><vBC>105.00</vBC><vICMS>12.60</vICMS><vST>7.40</vST><vProd>100.00</vProd><vFrete>10.00</vFrete><vDesc>5.00</vDesc><vIPI>4.75</vIPI><vNF>117.15</vNF></ICMSTot></total>
<transp><modFrete>0</modFrete></transp><cobr><fat><nFat>77</nFat><vLiq>117.15</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-12-30</dVenc><vDup>58.58</vDup></dup><dup><nDup>002</nDup><dVenc>2027-01-30</dVenc><vDup>58.57</vDup></dup></cobr>
<pag><detPag><tPag>01</tPag><vPag>120.00</vPag></detPag><vTroco>2.85</vTroco></pag></infNFe>
<Signature><SignedInfo><Reference><DigestValue>abc=</DigestValue></Reference></SignedInfo></Signature></NFe>
<protNFe><infProt><chNFe>${CHAVE}</chNFe><dhRecbto>2026-11-30T23:31:00-03:00</dhRecbto><nProt>135</nProt><digVal>abc=</digVal><cStat>100</cStat><xMotivo>Autorizado</xMotivo></infProt></protNFe></nfeProc>`
const ler = (xml: string): Nota => { const d = lerDocumento(xml); if (d.tipo !== 'nota') throw new Error(d.tipo); return d.nota }
const codigos = (xml: string) => conferir(ler(xml)).achados.map((a) => a.codigo)
const troca = (a: string, b: string) => { expect(FIXA).toContain(a); return FIXA.replace(a, b) }

describe('leitura da nota', () => {
  test('campos principais', () => {
    const n = ler(FIXA)
    expect(n).toMatchObject({ tipo: 'nfe', numero: 77, serie: 1, homologacao: true, entrada: false, natureza: 'Venda', emit: { nome: 'Loja & Cia', endereco: 'Rua A, 1' }, dest: { doc: '11144477735', uf: 'RJ' }, protocolo: { numero: '135', cStat: '100' }, troco: 285 })
    expect(n.itens[0]).toMatchObject({ quantidade: '3.0000', unitario: '33.3333', valor: 10000, cst: '010', st: 740, icms: { base: 10500, aliquota: '12.00', valor: 1260 } })
    expect(n.duplicatas.map((d) => d.valor)).toEqual([5858, 5857])
  })
  test('aceita a NFe sem o envelope e a data do leiaute antigo', () => {
    const so = FIXA.slice(FIXA.indexOf('<NFe>'), FIXA.indexOf('<protNFe>')).replace('<dhEmi>2026-11-30T23:30:00-03:00</dhEmi>', '<dEmi>2026-11-30</dEmi>')
    expect(ler(so)).toMatchObject({ emissao: '2026-11-30', protocolo: undefined })
    expect(codigos(so)).toEqual(['sem_protocolo'])
  })
  test.each([
    ['número', '<nNF>77</nNF>', '', 'Falta o campo nNF'], ['total', '<vNF>117.15</vNF>', '', 'vNF'], ['valor com vírgula', '<vNF>117.15</vNF>', '<vNF>117,15</vNF>', 'Número inválido'],
    ['quantidade em texto', '<qCom>1</qCom>', '<qCom>um</qCom>', 'qCom'], ['mês 13', '2026-11-30T23:30', '2026-13-30T23:30', 'Data inválida'], ['Id curto', `NFe${CHAVE}`, 'NFe123', 'Chave de acesso'], ['modelo', '<mod>55</mod>', '<mod>01</mod>', 'Modelo 01'],
  ])('recusa com motivo: %s', (_, a, b, msg) => expect(() => lerDocumento(troca(a, b))).toThrow(msg))
  test('outro XML qualquer', () => expect(() => lerDocumento('<rss/>')).toThrow('<rss> não é'))
})

describe('conferência', () => {
  test('nota certa passa em tudo; brinde com indTot 0 fica fora do total', () => {
    const n = ler(FIXA)
    expect(conferir(n).achados).toEqual([])
    expect(composicao(n)).toEqual([{ rotulo: 'Produtos', valor: 10000 }, { rotulo: 'Desconto', valor: -500 }, { rotulo: 'ICMS ST', valor: 740 }, { rotulo: 'Frete', valor: 1000 }, { rotulo: 'IPI', valor: 475 }])
    expect(n.itens.reduce((s, i) => s + valorContabil(i), 0)).toBe(n.totais.nota)
  })
  test.each([
    ['total', '<vNF>117.15</vNF>', '<vNF>117.16</vNF>', ['total_nota', 'pagamento']],
    ['soma dos produtos', '<vProd>100.00</vProd><vFrete>10.00</vFrete><vDesc>5.00</vDesc><vIPI>', '<vProd>101.00</vProd><vFrete>9.00</vFrete><vDesc>5.00</vDesc><vIPI>', ['soma_itens', 'soma_itens']],
    ['item', '<qCom>3.0000</qCom>', '<qCom>4.0000</qCom>', ['item_valor']],
    ['ICMS', '<pICMS>12.00</pICMS>', '<pICMS>18.00</pICMS>', ['imposto']],
    ['IPI', '<pIPI>5.00</pIPI>', '<pIPI>6.00</pIPI>', ['imposto']],
    ['CFOP', '<CFOP>6102</CFOP>', '<CFOP>5102</CFOP>', ['cfop']],
    ['parcelas', '<vDup>58.57</vDup>', '<vDup>58.56</vDup>', ['parcelas']],
    ['troco', '<vTroco>2.85</vTroco>', '', ['pagamento']],
    ['CNPJ do emitente', '<CNPJ>11222333000181</CNPJ>', '<CNPJ>11222333000182</CNPJ>', ['chave_divergente', 'documento']],
    ['CPF do cliente', '11144477735', '11144477734', ['documento']],
    ['número trocado', '<nNF>77</nNF>', '<nNF>78</nNF>', ['chave_divergente']],
    ['denegada', '<cStat>100</cStat>', '<cStat>302</cStat>', ['nao_autorizada']],
    ['protocolo de outra', `<chNFe>${CHAVE}</chNFe>`, `<chNFe>${'0'.repeat(44)}</chNFe>`, ['protocolo_divergente']],
    ['resumo trocado', '<digVal>abc=</digVal>', '<digVal>xyz=</digVal>', ['protocolo_divergente']],
  ])('acusa %s', (_, a, b, esperado) => expect(codigos(troca(a, b))).toEqual(esperado))
  test('um centavo de arredondamento no item é aceito, dois não', () => {
    expect(codigos(troca('<vUnCom>33.3333</vUnCom>', '<vUnCom>33.3300</vUnCom>'))).toEqual([])
    expect(codigos(troca('<vUnCom>33.3333</vUnCom>', '<vUnCom>33.3266</vUnCom>'))).toEqual(['item_valor'])
  })
  test('emissão às 23h30 do dia 30 fica em novembro, sem converter fuso', () => expect(codigos(FIXA)).not.toContain('chave_divergente'))
  test('autorizada fora do prazo (150) é autorizada', () => expect(codigos(troca('<cStat>100</cStat>', '<cStat>150</cStat>'))).toEqual([]))
  test('diferimento (CST 51) não é erro de conta', () => expect(codigos(FIXA.replaceAll('ICMS10>', 'ICMS51>').replace('<CST>10</CST>', '<CST>51</CST>').replace('<pICMS>12.00</pICMS>', '<pICMS>18.00</pICMS>'))).toEqual([]))
  test('ICMS desonerado só reduz o total quando a nota manda deduzir', () => {
    const com = (ind: string, total: string) => FIXA.replace('<vICMSST>7.40</vICMSST>', `<vICMSST>7.40</vICMSST><vICMSDeson>2.00</vICMSDeson>${ind}`).replace('<vST>7.40</vST>', '<vST>7.40</vST><vICMSDeson>2.00</vICMSDeson>').replaceAll('117.15', total)
    expect(codigos(com('', '117.15'))).toEqual([])
    expect(codigos(com('<indDeduzDeson>1</indDeduzDeson>', '117.15'))).toContain('total_nota')
    expect(codigos(com('<indDeduzDeson>1</indDeduzDeson>', '115.15'))).not.toContain('total_nota')
  })
  test('nota avulsa do fisco leva outro CNPJ na chave', () => {
    const chave = montarChave({ uf: '35', anoMes: '2611', emitente: '12ABC34501DE35', modelo: '55', serie: 890, numero: 77, tpEmis: '1', codigo: '12345678' })
    expect(codigos(FIXA.replaceAll(CHAVE, chave).replace('<serie>1<', '<serie>890<'))).toEqual([])
  })
})

const emit = { doc: '11222333000181', nome: 'Papelaria Exemplo', uf: 'SP', municipio: 'São Paulo' }
const dest = { doc: '12ABC34501DE35', nome: 'Ateliê "Cor" <SP>', uf: 'MG', municipio: 'Uberaba' }
const exemplo = (m: Partial<NotaExemplo> = {}) => gerarNota({ modelo: '55', serie: 1, numero: 10, codigo: 99, emissao: '2026-12-01T10:00:00-03:00', natureza: 'Venda', emit, dest, frete: 1999, parcelas: 3, itens: [{ codigo: '1', descricao: 'Caderno', ncm: '48202000', cfop: '6102', un: 'UN', qtd: '7.0000', unit: '12.3450', icms: '12.00', ipi: '3.25', desconto: 101 }, { codigo: '2', descricao: 'Lápis', ncm: '96091000', cfop: '6102', un: 'CX', qtd: '2.0000', unit: '31.9000', icms: '12.00' }], ...m })
describe('gerador de exemplos', () => {
  test('nota gerada confere, e o texto volta igual', () => {
    const { xml, chave } = exemplo()
    expect(conferir(ler(xml)).achados).toEqual([])
    expect(ler(xml)).toMatchObject({ chave, homologacao: true, dest: { nome: 'Ateliê "Cor" <SP>' } })
    expect(ler(xml).complemento).toContain('SEM VALOR FISCAL')
  })
  test.each([['total', 'total_nota'], ['icms', 'imposto'], ['parcela', 'parcelas'], ['sem_protocolo', 'sem_protocolo'], ['chave', 'chave_dv'], ['item', 'item_valor']] as const)('defeito %s é achado', (defeito, codigo) => expect(codigos(exemplo({ defeito }).xml)).toContain(codigo))
  test('CT-e com a nota transportada', () => {
    const nota = exemplo()
    const c = gerarCte({ serie: 1, numero: 5, codigo: 7, emissao: '2026-12-02T08:00:00-03:00', emit, rem: emit, dest, carga: nota.total, peso: '12.4000', fretePeso: 4210, adValorem: 333, notas: [nota.chave] })
    const n = ler(c.xml)
    expect(n).toMatchObject({ tipo: 'cte', referencias: [nota.chave], totais: { nota: 4543 }, frete: { tomador: 'Papelaria Exemplo', origem: 'São Paulo/SP', destino: 'Uberaba/MG' } })
    expect(conferir(n).achados).toEqual([])
    expect(codigos(c.xml.replace('<vComp>42.10', '<vComp>42.11'))).toEqual(['soma_itens'])
  })
  test('eventos e inutilização', () => {
    const { chave } = exemplo()
    const xml = gerarEvento({ chave, tipo: 'cancelamento', em: '2026-12-01T12:00:00-03:00', texto: 'Pedido duplicado' })
    expect(lerDocumento(xml)).toMatchObject({ evento: { chave, codigo: '110111', registrado: true, texto: 'Pedido duplicado' } })
    expect(lerDocumento(xml.replace('<cStat>135', '<cStat>573'))).toMatchObject({ evento: { registrado: false } })
    expect(lerDocumento(gerarEvento({ chave, tipo: 'correcao', seq: 2, em: '2026-12-01T12:00:00-03:00', texto: 'Volume' }))).toMatchObject({ evento: { codigo: '110110', seq: 2, texto: 'Volume' } })
    const inut = gerarInutilizacao({ emit, modelo: '55', serie: 1, ini: 5, fim: 8, em: '2026-12-01T12:00:00-03:00', justificativa: 'Falha' })
    expect(lerDocumento(inut)).toMatchObject({ inutilizacao: { ini: 5, fim: 8, registrada: true, cnpj: emit.doc } })
    expect(() => lerDocumento(inut.replaceAll('<nNFFin>8', '<nNFFin>4'))).toThrow('invertida')
  })
})

describe('numeração', () => {
  const u = (n: number, chave = `c${n}`): Uso => ({ n, chave, em: `2026-12-${String(Math.min(28, n)).padStart(2, '0')}` })
  test('sem notas não há série', () => expect(analisar([], [])).toBeNull())
  test('furos com os vizinhos, em qualquer ordem de chegada', () => {
    const r = analisar([u(9), u(3), u(4), u(7)], [])!
    expect(r.furos.map((f) => [faixa(f), f.quantos, f.anterior?.n, f.seguinte?.n])).toEqual([['5 a 6', 2, 4, 7], ['8', 1, 7, 9]])
    expect([r.primeiro, r.ultimo, r.usados]).toEqual([3, 9, 4])
  })
  test('inutilização fecha o furo inteiro ou parte dele', () => {
    expect(analisar([u(1), u(6)], [{ ini: 2, fim: 5 }])!.furos).toEqual([])
    expect(analisar([u(1), u(10)], [{ ini: 4, fim: 5 }, { ini: 5, fim: 7 }])!.furos.map(faixa)).toEqual(['2 a 3', '8 a 9'])
  })
  test('faixa inutilizada depois da última nota', () => expect(analisar([u(1)], [{ ini: 4, fim: 5 }])!.furos.map(faixa)).toEqual(['2 a 3']))
  test('evento sem nota explica o número, sem virar furo', () => {
    const r = analisar([u(1), u(3)], [], [u(2), u(2), u(3)])!
    expect(r.furos).toEqual([])
    expect(r.soEvento.map((e) => e.n)).toEqual([2])
  })
  test('número repetido só com chaves diferentes; inutilizado e usado', () => {
    expect(analisar([u(1), u(1), u(2, 'a'), u(2, 'b'), u(2, 'c')], [])!.repetidos).toEqual([2])
    expect(analisar([u(1), u(2)], [{ ini: 2, fim: 3 }])!.inutilizadaUsada).toEqual([2])
  })
  test('salto de centenas de milhões não percorre número a número', () => expect(analisar([u(1), u(999_999_999)], [])!.furos[0]!.quantos).toBe(999_999_997))
})

test('CSV: escapa, desarma fórmula e mantém número negativo', () => {
  expect(csv([['Nome', 'Valor'], ['=SOMA(A1)', valorCsv(-1050)], ['a;"b"', 3]])).toBe('\uFEFFNome;Valor\r\n\'=SOMA(A1);-10,50\r\n"a;""b""";3\r\n')
})
