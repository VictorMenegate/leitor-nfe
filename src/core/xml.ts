/**
 * Leitor de XML pequeno e fechado, para documento vindo de fora.
 * Não conhece DTD: sem DOCTYPE não há entidade externa nem expansão em cascata.
 * Usa pilha própria, então profundidade é limite de regra e não de memória.
 */
export interface No { nome: string; attrs: Map<string, string>; filhos: No[]; texto: string }

export class ErroXml extends Error {}

export const LIMITES = { tamanho: 2_000_000, profundidade: 32, nos: 60_000 }

const PREDEFINIDAS = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]])
const NOME = /[\p{L}_][\p{L}\p{N}_.\-]*(?::[\p{L}_][\p{L}\p{N}_.\-]*)?/uy
const PROIBIDO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/

export function lerXml(origem: string, limites: Partial<typeof LIMITES> = {}): No {
  const max = { ...LIMITES, ...limites }
  if (origem.length > max.tamanho) throw new ErroXml('Arquivo grande demais')
  const s = origem.charCodeAt(0) === 0xfeff ? origem.slice(1) : origem
  let i = 0
  let nos = 0
  let raiz: No | undefined
  const pilha: { no: No; tag: string }[] = []

  function falha(m: string, em = i): never {
    const antes = s.slice(0, em)
    const linha = antes.split('\n').length
    throw new ErroXml(`${m} (linha ${linha}, coluna ${em - antes.lastIndexOf('\n')})`)
  }
  const ate = (fim: string, de: number, oque: string) => {
    const f = s.indexOf(fim, de)
    if (f < 0) falha(`${oque} sem fim`)
    return f
  }
  const lerNome = () => {
    NOME.lastIndex = i
    const m = NOME.exec(s)
    if (!m) falha('Nome inválido')
    i += m[0].length
    return m[0]
  }
  const espacos = () => { while (i < s.length && ' \t\r\n'.includes(s[i]!)) i++ }
  const valor = (t: string, em: number) => !t.includes('&') ? t : t.replace(/&(?:#x([0-9a-fA-F]{1,6})|#(\d{1,7})|([A-Za-z]\w{0,20}));|&/g, (_, hex?: string, dec?: string, nome?: string) => {
    if (nome !== undefined) return PREDEFINIDAS.get(nome) ?? falha(`Entidade não permitida: ${nome}`, em)
    if (hex === undefined && dec === undefined) return falha('“&” solto no texto', em)
    const n = hex === undefined ? Number(dec) : parseInt(hex, 16)
    if (n === 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return falha('Caractere inválido', em)
    const c = String.fromCodePoint(n)
    return PROIBIDO.test(c) ? falha('Caractere inválido', em) : c
  })

  const ruim = PROIBIDO.exec(s)
  if (ruim) falha('Caractere de controle', ruim.index)
  if (!s.trim()) falha('Arquivo vazio')

  while (i < s.length) {
    const topo = pilha.at(-1)
    if (s[i] !== '<') {
      const f = s.indexOf('<', i)
      const fim = f < 0 ? s.length : f
      const bruto = s.slice(i, fim)
      if (topo) topo.no.texto += valor(bruto, i)
      else if (bruto.trim()) falha('Texto fora do elemento raiz')
      i = fim
    } else if (s.startsWith('<!--', i)) i = ate('-->', i + 4, 'Comentário') + 3
    else if (s.startsWith('<![CDATA[', i)) {
      if (!topo) falha('CDATA fora do elemento raiz')
      const f = ate(']]>', i + 9, 'CDATA')
      topo.no.texto += s.slice(i + 9, f)
      i = f + 3
    } else if (s.startsWith('<!', i)) falha('DOCTYPE não é aceito')
    else if (s.startsWith('<?', i)) i = ate('?>', i + 2, 'Instrução') + 2
    else if (s.startsWith('</', i)) {
      i += 2
      const tag = lerNome()
      espacos()
      if (!topo || topo.tag !== tag) falha(topo ? `Esperava </${topo.tag}>, veio </${tag}>` : `</${tag}> sem abertura`)
      if (s[i] !== '>') falha('Fechamento inválido')
      i++
      pilha.pop()
    } else {
      if (!topo && raiz) falha('Mais de um elemento raiz')
      if (pilha.length >= max.profundidade) falha('Elementos aninhados demais')
      if (++nos > max.nos) falha('Elementos demais')
      i++
      const tag = lerNome()
      const no: No = { nome: tag.slice(tag.indexOf(':') + 1), attrs: new Map(), filhos: [], texto: '' }
      for (;;) {
        const antes = i
        espacos()
        if (s[i] === '>' || s.startsWith('/>', i)) break
        if (i >= s.length) falha(`<${tag}> sem fim`)
        if (antes === i) falha('Faltou espaço antes do atributo')
        const atributo = lerNome()
        espacos()
        if (s[i] !== '=') falha(`Atributo ${atributo} sem valor`)
        i++
        espacos()
        const aspa = s[i]
        if (aspa !== '"' && aspa !== "'") falha(`Atributo ${atributo} sem aspas`)
        const f = ate(aspa, i + 1, 'Atributo')
        const bruto = s.slice(i + 1, f)
        if (bruto.includes('<')) falha('“<” dentro de atributo')
        if (no.attrs.has(atributo)) falha(`Atributo ${atributo} repetido`)
        no.attrs.set(atributo, valor(bruto, i))
        i = f + 1
      }
      if (topo) topo.no.filhos.push(no)
      else raiz = no
      if (s[i] === '/') i += 2
      else { pilha.push({ no, tag }); i++ }
    }
  }
  if (pilha.length) falha(`Faltou fechar <${pilha.at(-1)!.tag}>`)
  if (!raiz) falha('Nenhum elemento')
  return raiz
}

/** Caminho por nomes locais: achar(no, 'ide/nNF'). */
export function achar(no: No | undefined, caminho: string): No | undefined {
  let atual = no
  for (const p of caminho.split('/')) atual = atual?.filhos.find((f) => f.nome === p)
  return atual
}
export const todos = (no: No | undefined, nome: string) => no?.filhos.filter((f) => f.nome === nome) ?? []
export const texto = (no: No | undefined, caminho: string) => achar(no, caminho)?.texto.trim() || undefined

/** Respeita BOM e a codificação declarada; NF-e antiga às vezes vem em ISO-8859-1. */
export function decodificar(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  const inicio = new TextDecoder('latin1').decode(bytes.subarray(0, 200))
  const nome = /^(?:ï»¿)?<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(inicio)?.[1] ?? 'utf-8'
  try { return new TextDecoder(nome, { fatal: true }).decode(bytes) } catch { throw new ErroXml(`Texto não está em ${nome}`) }
}
