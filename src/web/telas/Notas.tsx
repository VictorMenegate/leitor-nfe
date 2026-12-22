import { useEffect, useState } from 'react'
import { DIRECAO, TIPO } from '../../core/rotulos.ts'
import type { LinhaNota } from '../../server/consultas.ts'
import { horaLocal, mesAno, SeloSituacao } from '../comum.tsx'
import { baixar, useDados } from '../kit/api.ts'
import { data, dinheiro, numero } from '../kit/formato.ts'
import { ir, useRota } from '../kit/rota.ts'
import { Botao, Cartao, Estado, Selo, Tabela, tentar, Topo } from '../kit/ui.tsx'

interface Resposta { linhas: LinhaNota[]; quantas: number; paginas: number; soma: number; meses: string[]; cfops: string[] }
export function Notas() {
  const { busca } = useRota()
  const [q, setQ] = useState(busca.get('q') ?? '')
  const r = useDados<Resposta>(`/api/notas?${busca}`)
  // Os selects não podem sumir enquanto a próxima busca carrega.
  const [opcoes, setOpcoes] = useState<{ meses: string[]; cfops: string[] }>({ meses: [], cfops: [] })
  useEffect(() => { if (r.dados) setOpcoes({ meses: r.dados.meses, cfops: r.dados.cfops }) }, [r.dados])
  const mudar = (campo: string, valor: string) => {
    const b = new URLSearchParams(location.hash.split('?')[1] ?? '')
    if (valor) b.set(campo, valor); else b.delete(campo)
    if (campo !== 'pagina') b.delete('pagina')
    ir(`/notas${b.size ? `?${b}` : ''}`)
  }
  useEffect(() => {
    if (q === (busca.get('q') ?? '')) return
    const t = setTimeout(() => mudar('q', q), 250)
    return () => clearTimeout(t)
  }, [q])
  const pagina = Number(busca.get('pagina') ?? 1)
  const filtro = (campo: string, rotulo: string, itens: [string, string][]) => (
    <select aria-label={rotulo} value={busca.get(campo) ?? ''} onChange={(e) => mudar(campo, e.target.value)}><option value="">{rotulo}</option>{itens.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  )
  const d = r.dados
  return (
    <>
      <Topo titulo="Notas" sub={d ? `${numero(d.quantas)} ${d.quantas === 1 ? 'documento' : 'documentos'}, ${dinheiro(d.soma)} sem as canceladas` : ' '}><Botao onClick={() => void tentar(() => baixar(`/api/notas.csv?${busca}`, 'notas.csv'))}>Exportar CSV</Botao></Topo>
      <div className="filtros">
        <input type="search" aria-label="Buscar" placeholder="Número, chave, CNPJ, nome ou produto" value={q} onChange={(e) => setQ(e.target.value)} />
        {filtro('mes', 'Todos os meses', opcoes.meses.map((m) => [m, mesAno(m)]))}
        {filtro('tipo', 'Todos os tipos', Object.entries(TIPO))}
        {filtro('direcao', 'Entrada e saída', Object.entries(DIRECAO))}
        {filtro('situacao', 'Qualquer situação', [['pendente', 'Com pendência'], ['autorizada', 'Autorizada'], ['cancelada', 'Cancelada'], ['sem_protocolo', 'Sem protocolo'], ['nao_autorizada', 'Não autorizada']])}
        {filtro('cfop', 'Todo CFOP', opcoes.cfops.map((c) => [c, c]))}
      </div>
      <Cartao><Estado {...r}>
        <Tabela linhas={d?.linhas ?? []} chave={(l) => l.chave} aoAbrir={(l) => ir(`/notas/${l.chave}`)} vazio="Nenhuma nota com estes filtros" colunas={[
          { titulo: 'Documento', ver: (l) => <a className="doc" href={`#/notas/${l.chave}`}><b>{TIPO[l.tipo]} {l.numero}</b><small>Série {l.serie}</small></a> },
          { titulo: 'Emissão', ver: (l) => <>{data(l.emissao)}<small>{horaLocal(l.emissao)}</small></> },
          { titulo: 'Quem', ver: (l) => { const n = l.direcao === 'saida' ? l.dest_nome ?? 'Consumidor' : l.emit_nome; return <>{n}<small>{l.natureza}</small></> } },
          { titulo: 'Sentido', ver: (l) => DIRECAO[l.direcao] },
          { titulo: 'Situação', ver: (l) => <span className="linha-flex"><SeloSituacao s={l.situacao} />{l.gravidade && l.situacao !== 'sem_protocolo' && <Selo tom={l.gravidade === 'erro' ? 'ruim' : 'aviso'}>{l.gravidade === 'erro' ? 'Erro' : 'Aviso'}</Selo>}</span> },
          { titulo: 'Total', num: true, ver: (l) => <span className={l.situacao === 'cancelada' ? 'riscado' : ''}>{dinheiro(l.total)}</span> },
        ]} />
      </Estado></Cartao>
      {d && d.paginas > 1 && <div className="linha-flex paginas"><Botao pequeno disabled={pagina <= 1} onClick={() => mudar('pagina', String(pagina - 1))}>Anterior</Botao><span className="mudo">{pagina} de {d.paginas}</span><Botao pequeno disabled={pagina >= d.paginas} onClick={() => mudar('pagina', String(pagina + 1))}>Próxima</Botao></div>}
    </>
  )
}
