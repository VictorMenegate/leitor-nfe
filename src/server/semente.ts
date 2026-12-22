import { gerarCte, gerarEvento, gerarInutilizacao, gerarNota, chaveExemplo, type Defeito, type ItemExemplo, type NotaExemplo, type PessoaExemplo } from '../core/gerador.ts'
import type { Db } from './db.ts'
import { importar } from './importar.ts'

export const EMPRESA: PessoaExemplo = { doc: '11222333000181', nome: 'Papelaria Aurora Ltda', uf: 'SP', municipio: 'São Paulo', endereco: 'Rua dos Lápis', bairro: 'Vila Exemplo', cep: '01000010', ie: '111000111000', fone: '11900000001' }
export const CLIENTES: PessoaExemplo[] = [
  { doc: '22333444000181', nome: 'Café Ponto Nove Ltda', uf: 'SP', municipio: 'Campinas' }, { doc: '33444555000181', nome: 'Estúdio Traço Livre ME', uf: 'MG', municipio: 'Belo Horizonte' },
  { doc: '44555666000181', nome: 'Curso Horizonte Ltda', uf: 'PR', municipio: 'Curitiba' }, { doc: '55666777000181', nome: 'Contábil Maré Alta', uf: 'RJ', municipio: 'Niterói' },
  { doc: '66777888000181', nome: 'Floricultura Dália', uf: 'SP', municipio: 'Santos' }, { doc: '77888999000181', nome: 'Oficina de Cadernos Ypê', uf: 'SC', municipio: 'Joinville' }, { doc: '88999000000198', nome: 'Livraria Quintal & Cia', uf: 'RS', municipio: 'Pelotas' },
]
const FORNECEDORES: PessoaExemplo[] = [
  { doc: '12ABC34501DE35', nome: 'Gráfica Girassol S.A.', uf: 'SP', municipio: 'Sorocaba' }, { doc: '99000111000165', nome: 'Papéis Serra Azul Ltda', uf: 'PR', municipio: 'Londrina' }, { doc: '10203040000194', nome: 'Tintas Arara Ltda', uf: 'MG', municipio: 'Uberaba' },
]
const TRANSPORTADORA: PessoaExemplo = { doc: '20304050000170', nome: 'Rota Sul Transportes', uf: 'SP', municipio: 'Osasco' }
const CPFS: PessoaExemplo[] = [{ doc: '111222333', nome: 'Helena Prado', uf: 'SP', municipio: 'São Paulo' }, { doc: '222333444', nome: 'Tomás Alencar', uf: 'SP', municipio: 'São Paulo' }]
export const PRODUTOS = [
  { codigo: 'CAD-200', descricao: 'Caderno espiral 200 folhas', ncm: '48202000', un: 'UN', unit: '28.9000' }, { codigo: 'PAP-A4', descricao: 'Papel sulfite A4 75 g, resma', ncm: '48025610', un: 'PCT', unit: '27.4500' },
  { codigo: 'CAN-AZ', descricao: 'Caneta esferográfica azul, caixa 50', ncm: '96081000', un: 'CX', unit: '46.8000' }, { codigo: 'LAP-24', descricao: 'Lápis de cor aquarelável 24 cores', ncm: '96091000', un: 'EST', unit: '64.9000' },
  { codigo: 'AGE-27', descricao: 'Agenda diária capa dura', ncm: '48201000', un: 'UN', unit: '52.3500' }, { codigo: 'NAN-08', descricao: 'Caneta nanquim 0,8 mm', ncm: '96082000', un: 'UN', unit: '17.9500' },
  { codigo: 'BLO-A3', descricao: 'Bloco de desenho A3 180 g', ncm: '48114900', un: 'UN', unit: '39.7000' }, { codigo: 'ENV-25', descricao: 'Envelope kraft 25 × 35, pacote 100', ncm: '48171000', un: 'PCT', unit: '71.2000' },
  { codigo: 'FIT-45', descricao: 'Fita adesiva 45 mm × 100 m', ncm: '39191010', un: 'RL', unit: '8.4500' }, { codigo: 'GRA-26', descricao: 'Grampeador 26/6 de mesa', ncm: '84729040', un: 'UN', unit: '36.6000' },
]

/** Dados fictícios, sempre os mesmos para o mesmo dia. Só entra com o banco vazio, e pelo mesmo caminho de quem importa. */
export function semear(db: Db, agora = new Date()) {
  if (db.get('SELECT 1 FROM empresa LIMIT 1') || db.get('SELECT 1 FROM nota LIMIT 1')) return
  let s = 20_260_131
  const sorte = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32 }
  const entre = (a: number, b: number) => a + Math.floor(sorte() * (b - a + 1))
  const um = <T,>(l: readonly T[]) => l[Math.floor(sorte() * l.length)]!
  const codigo = () => entre(10_000_000, 99_999_999)
  const local = new Date(agora.getTime() - 3 * 36e5)
  const depois = (iso: string, horas: number) => `${new Date(Math.min(Date.parse(iso) + horas * 36e5, agora.getTime()) - 3 * 36e5).toISOString().slice(0, 19)}-03:00`

  const arquivos: { nome: string; xml: string }[] = []
  const guardar = (nome: string, xml: string) => { arquivos.push({ nome: `${nome}.xml`, xml }) }
  const itens = (quantos: number, qtd: number, interno: boolean, cfop?: string): ItemExemplo[] => {
    const inicio = entre(0, PRODUTOS.length - 1)
    return Array.from({ length: quantos }, (_, k) => {
      const p = PRODUTOS[(inicio + k * 3) % PRODUTOS.length]!
      return { ...p, qtd: `${entre(1, qtd)}.0000`, cfop: cfop ?? (interno ? '5102' : '6102'), icms: interno ? '18.00' : '12.00' }
    })
  }
  let nNfe = 1180
  let nNfce = 8420
  let nCompra = 30_410
  let nCte = 7710

  for (let k = 0; k < 6; k++) {
    const mes = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 5 + k, 1))
    const ano = mes.getUTCFullYear()
    const m = mes.getUTCMonth()
    const atual = k === 5
    const dias = atual ? local.getUTCDate() : new Date(Date.UTC(ano, m + 1, 0)).getUTCDate()
    const limite = agora.getTime() - 60_000
    const horarios = (n: number) => Array.from({ length: n }, () => {
      const seg = (entre(1, dias) - 1) * 86_400 + entre(9 * 3600, 18 * 3600)
      const t = Math.min(Date.UTC(ano, m, 1) + seg * 1000 + 3 * 36e5, limite)
      return Math.max(t, Date.UTC(ano, m, 1, 3))
    }).sort((a, b) => a - b).map((t) => `${new Date(t - 3 * 36e5).toISOString().slice(0, 19)}-03:00`)
    const conta = (n: number) => (atual ? Math.max(6, Math.round((n * dias) / 31)) : n)

    const emitidas = horarios(conta(24 + entre(0, 6)))
    emitidas.forEach((emissao, i) => {
      nNfe++
      if (k === 1 && i === 9) {
        guardar(`inutilizacao-${nNfe}`, gerarInutilizacao({ emit: EMPRESA, modelo: '55', serie: 1, ini: nNfe, fim: nNfe + 2, em: emissao, justificativa: 'Falha no sistema ao reservar a numeração' }))
        nNfe += 3
      }
      if (k === 4 && i === 14) nNfe += 2
      const brinde = i === 6 && k % 2 === 1
      const dest = um(CLIENTES)
      const interno = dest.uf === EMPRESA.uf
      const defeito: Defeito | undefined = k === 4 && i === 5 ? 'icms' : k === 4 && i === 19 ? 'parcela' : k === 3 && i === 17 ? 'total' : atual && i === emitidas.length - 1 ? 'sem_protocolo' : undefined
      const entrega = !interno || sorte() < 0.4
      const lista = itens(entre(1, 5), 18, interno, brinde ? (interno ? '5910' : '6910') : undefined)
      if (k === 2 && i === 11) for (const x of lista) x.cfop = interno ? '6102' : '5102'
      if (sorte() < 0.3) lista[0]!.desconto = entre(50, 900)
      const spec: NotaExemplo = {
        modelo: '55', serie: 1, numero: nNfe, codigo: codigo(), emissao, natureza: brinde ? 'Remessa em bonificação' : 'Venda de mercadoria', emit: EMPRESA, dest, itens: lista,
        frete: entrega ? entre(1500, 7800) : 0, parcelas: brinde ? 0 : entre(1, 3), forma: brinde ? '17' : undefined, transportadora: entrega ? TRANSPORTADORA : undefined, volumes: entrega ? entre(1, 5) : undefined, obs: `Pedido ${4000 + nNfe}`, defeito: defeito === 'parcela' ? undefined : defeito,
      }
      if (defeito === 'parcela') Object.assign(spec, { parcelas: 3, defeito })
      // A nota some e fica só o cancelamento dela: caso comum quando o XML não foi guardado na hora.
      if (k === 3 && i === 8) return guardar(`cancelamento-${nNfe}`, gerarEvento({ chave: chaveExemplo(spec), tipo: 'cancelamento', em: depois(emissao, 2), texto: 'Cliente desistiu antes da saída da mercadoria' }))
      const { chave, xml, total } = gerarNota(spec)
      guardar(chave, xml)
      if ((k === 2 && i === 4) || (k === 4 && i === 10) || (atual && i === 2)) guardar(`cancelamento-${nNfe}`, gerarEvento({ chave, tipo: 'cancelamento', em: depois(emissao, 3), texto: 'Pedido feito em duplicidade pelo cliente' }))
      else if (entrega && sorte() < 0.45) {
        const peso = entre(250, 1800)
        guardar(`cte-${++nCte}`, gerarCte({ serie: 2, numero: nCte, codigo: codigo(), emissao: depois(emissao, 5), emit: TRANSPORTADORA, rem: EMPRESA, dest, carga: total, peso: `${(peso / 100).toFixed(2)}00`, fretePeso: 1200 + peso * 2, adValorem: Math.round(total * 0.004) + 90, notas: [chave] }).xml)
      }
      if ((k === 2 && i === 15) || (atual && i === 4)) guardar(`carta-${nNfe}`, gerarEvento({ chave, tipo: 'correcao', em: depois(emissao, 20), texto: 'Onde se lê “2 volumes” na embalagem, leia-se “3 volumes”. Os demais dados permanecem.' }))
      if (k === 3 && i === 12) { const outra = gerarNota({ ...spec, codigo: codigo(), emissao: depois(emissao, 1), dest: CLIENTES[0]!, itens: itens(2, 6, true), defeito: undefined }); guardar(outra.chave, outra.xml) }
    })

    horarios(conta(30 + entre(0, 8))).forEach((emissao, i) => {
      nNfce++
      if ((k === 4 && i === 21) || (k === 3 && i === 25)) nNfce++
      const c = sorte() < 0.25 ? um(CPFS) : undefined
      const { chave, xml } = gerarNota({ modelo: '65', serie: 1, numero: nNfce, codigo: codigo(), emissao, natureza: 'Venda no balcão', emit: EMPRESA, dest: c && { ...c, doc: c.doc === '111222333' ? '11122233396' : '22233344405' }, itens: itens(entre(1, 3), 3, true), forma: um(['01', '03', '04', '17', '17']) })
      guardar(chave, xml)
    })

    horarios(conta(6)).forEach((emissao, i) => {
      nCompra += entre(3, 60)
      const emit = FORNECEDORES[(i + k) % FORNECEDORES.length]!
      const interno = emit.uf === EMPRESA.uf
      const { chave, xml } = gerarNota({
        modelo: '55', serie: 3, numero: nCompra, codigo: codigo(), emissao, natureza: 'Venda de produção própria', emit, dest: EMPRESA, parcelas: entre(1, 3), frete: entre(0, 1) * entre(4000, 12_000), obs: `Pedido de compra ${700 + nCompra % 97}`,
        itens: itens(entre(2, 4), 40, interno, interno ? '5101' : '6101').map((x) => ({ ...x, unit: `${(Number(x.unit) * 0.55).toFixed(4)}`, ipi: '5.00' })), defeito: k === 2 && i === 3 ? 'total' : undefined,
      })
      guardar(chave, xml)
    })
  }

  db.tx(() => {
    db.run('INSERT INTO empresa VALUES (?,?)', EMPRESA.doc, EMPRESA.nome)
    importar(db, arquivos, agora.toISOString(), 'exemplo')
    const visto = db.get<{ alvo: string }>(`SELECT 'nota:' || n.chave || ':' || a.codigo alvo FROM achado a JOIN nota n ON n.id = a.nota_id WHERE a.codigo = 'cfop' LIMIT 1`)
    if (visto) db.run('INSERT INTO ciencia VALUES (?,?,?)', visto.alvo, 'Corrigido na escrituração pelo contador', agora.toISOString())
  })
}
