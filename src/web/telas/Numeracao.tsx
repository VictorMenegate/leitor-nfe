import { faixa, type Uso } from '../../core/numeracao.ts'
import type { Barra, Pendencia, Serie } from '../../server/leitura.ts'
import { Ciencia, Tira } from '../comum.tsx'
import { useDados } from '../kit/api.ts'
import { data, numero } from '../kit/formato.ts'
import { Botao, Cartao, Estado, Selo, Tabela, Topo, Vazio } from '../kit/ui.tsx'

interface Linha { id: string; numeros: string; ini: number; tipo: string; tom: 'ruim' | 'aviso' | 'neutro'; onde: React.ReactNode; p?: Pendencia }
const Vizinho = ({ u, sem }: { u?: Uso; sem: string }) => (u ? <a href={`#/notas/${u.chave}`}>{u.n}, {data(u.em)}</a> : <>{sem}</>)
function linhas(s: Serie, pend: Pendencia[]): Linha[] {
  const achar = (alvo: string) => pend.find((p) => p.alvo === alvo)
  return [
    ...s.numeracao.furos.map((f): Linha => { const p = achar(`furo:${s.id}:${f.ini}-${f.fim}`); return { id: `f${f.ini}`, ini: f.ini, numeros: faixa(f), tipo: 'Pulado', tom: 'ruim', p, onde: <>Entre <Vizinho u={f.anterior} sem="o início" /> e <Vizinho u={f.seguinte} sem="a inutilização" /></> } }),
    ...s.numeracao.soEvento.map((e): Linha => ({ id: `e${e.n}`, ini: e.n, numeros: String(e.n), tipo: 'Só evento', tom: 'aviso', p: achar(`evento:${e.chave}`), onde: `Evento de ${data(e.em)}, sem o XML da nota` })),
    ...s.numeracao.inutilizadaUsada.map((n): Linha => ({ id: `u${n}`, ini: n, numeros: String(n), tipo: 'Inutilizado e usado', tom: 'ruim', p: achar(`inut:${s.id}:${n}`), onde: 'Tem nota e tem inutilização' })),
    ...pend.filter((p) => p.codigo === 'numero_repetido' && p.chave?.slice(6, 25) === `${s.cnpj}${s.modelo}${String(s.serie).padStart(3, '0')}`).map((p): Linha => ({ id: p.alvo, ini: Number(p.chave!.slice(25, 34)), numeros: String(Number(p.chave!.slice(25, 34))), tipo: 'Repetido', tom: 'ruim', p, onde: <a href={`#/notas/${p.chave}`}>Chave final {p.chave!.slice(-8)}</a> })),
    ...s.inutilizadas.map((i): Linha => ({ id: `i${i.ini}`, ini: i.ini, numeros: faixa(i), tipo: 'Inutilizado', tom: 'neutro', onde: i.justificativa })),
  ].sort((a, b) => b.ini - a.ini)
}
export function Numeracao({ aoMudar, abrirEmpresas }: { aoMudar: () => void; abrirEmpresas: () => void }) {
  const r = useDados<{ series: (Serie & { barras: Barra[] })[]; pendencias: Pendencia[] }>('/api/numeracao')
  const lista = r.dados?.series ?? []
  const vistos = new Set(r.dados?.pendencias.filter((p) => p.ciente).map((p) => p.alvo))
  return (
    <>
      <Topo titulo="Numeração"><Botao onClick={abrirEmpresas}>Empresas</Botao></Topo>
      <Estado {...r}>
        {!lista.length && <Vazio>Nenhuma nota emitida pelas suas empresas</Vazio>}
        {lista.map((s) => {
          const faltam = s.numeracao.furos.reduce((t, f) => t + (vistos.has(`furo:${s.id}:${f.ini}-${f.fim}`) ? 0 : f.quantos), 0)
          return (
            <Cartao key={s.id} titulo={<>Série {s.rotulo}{new Set(lista.map((x) => x.cnpj)).size > 1 && <span className="mudo">, {s.empresa}</span>}</>} acao={faltam ? <Selo tom="ruim">{faltam === 1 ? 'Falta 1' : `Faltam ${numero(faltam)}`}</Selo> : <Selo tom="bom">Sem furo</Selo>}>
              <div className="regua"><div className="rolagem"><div style={{ minWidth: s.barras.length * 4 }}><Tira barras={s.barras} rotulo={s.rotulo} /><p><span>{s.barras[0]?.ini}</span><span>{numero(s.numeracao.usados)} notas</span><span>{s.numeracao.ultimo}</span></p></div></div></div>
              <Tabela linhas={linhas(s, r.dados!.pendencias)} chave={(l) => l.id} vazio="Sequência completa" colunas={[
                { titulo: 'Número', ver: (l) => <b className="nobr">{l.numeros}</b> }, { titulo: 'Situação', ver: (l) => <Selo tom={l.p?.ciente ? 'neutro' : l.tom}>{l.tipo}</Selo> },
                { titulo: 'Onde', ver: (l) => <>{l.onde}{l.p?.ciente && <small>“{l.p.ciente.motivo}”, {data(l.p.ciente.em)}</small>}</> }, { titulo: '', num: true, ver: (l) => l.p && <Ciencia p={l.p} aoMudar={aoMudar} /> },
              ]} />
            </Cartao>
          )
        })}
      </Estado>
    </>
  )
}
