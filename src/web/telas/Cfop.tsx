import { useState } from 'react'
import { mesAno } from '../comum.tsx'
import { baixar, useDados } from '../kit/api.ts'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Cartao, Estado, Tabela, tentar, Topo, Vazio } from '../kit/ui.tsx'

interface Linha { cfop: string; notas: number; valor: number; base: number; icms: number; descricao: string; grupo: string; direcao: string }
export function Cfop() {
  const [mes, setMes] = useState('')
  const [meses, setMeses] = useState<string[]>([])
  const r = useDados<{ linhas: Linha[]; meses: string[] }>(`/api/cfops?mes=${mes}`)
  if (r.dados && r.dados.meses.length !== meses.length) setMeses(r.dados.meses)
  const filtro = (l: Linha) => `/notas?direcao=${l.direcao}&cfop=${l.cfop}${mes && `&mes=${mes}`}`
  const linhas = r.dados?.linhas ?? []
  return (
    <>
      <Topo titulo="Por CFOP">
        <select aria-label="Mês" value={mes} onChange={(e) => setMes(e.target.value)}><option value="">Todos os meses</option>{meses.map((m) => <option key={m} value={m}>{mesAno(m)}</option>)}</select>
        <Botao onClick={() => void tentar(() => baixar(`/api/cfops.csv?mes=${mes}`, 'cfop.csv'))}>Exportar CSV</Botao>
      </Topo>
      <Estado {...r}>
        {!linhas.length && <Vazio>Nenhuma nota neste mês</Vazio>}
        {[...Map.groupBy(linhas, (l) => l.grupo)].map(([grupo, ls]) => {
          const total = ls.reduce((s, l) => s + l.valor, 0)
          return (
            <Cartao key={grupo} titulo={grupo} acao={<b className="num">{dinheiro(total)}</b>}>
              <Tabela linhas={ls} chave={(l) => l.cfop} aoAbrir={(l) => ir(filtro(l))} colunas={[
                { titulo: 'CFOP', largura: '40%', ver: (l) => <a className="doc" href={`#${filtro(l)}`}><b>{l.cfop[0]}.{l.cfop.slice(1)}</b><small>{l.descricao}</small></a> },
                { titulo: 'Notas', num: true, ver: (l) => numero(l.notas) },
                { titulo: 'Parte', largura: '20%', ver: (l) => <span className="parte" title={pct(total ? l.valor / total : 0)}><i style={{ width: `${total ? (l.valor / total) * 100 : 0}%` }} /></span> },
                { titulo: 'Valor', num: true, ver: (l) => dinheiro(l.valor) }, { titulo: 'Base ICMS', num: true, ver: (l) => dinheiro(l.base) }, { titulo: 'ICMS', num: true, ver: (l) => dinheiro(l.icms) },
              ]} />
            </Cartao>
          )
        })}
      </Estado>
    </>
  )
}
