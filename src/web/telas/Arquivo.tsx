import type { Mes, Pendencia } from '../../server/leitura.ts'
import { mesAno, nomeMes, Tira } from '../comum.tsx'
import { useDados } from '../kit/api.ts'
import { dinheiro, numero } from '../kit/formato.ts'
import { Estado, Topo, Vazio } from '../kit/ui.tsx'

const FAIXAS = new Set(['furo', 'so_evento', 'inutilizada_usada'])
function Problemas({ mes, lista }: { mes: string; lista: Pendencia[] }) {
  const abertas = lista.filter((p) => !p.ciente)
  if (!abertas.length) return <p className="em-ordem">Em ordem</p>
  return (
    <ul className="problemas">
      {[...Map.groupBy(abertas, (p) => p.codigo)].map(([codigo, ps]) => {
        const p = ps[0]!
        const para = FAIXAS.has(codigo) ? '/numeracao' : ps.length === 1 ? `/notas/${p.chave}` : `/notas?mes=${mes}&situacao=pendente`
        return <li key={codigo}><a href={`#${para}`} className={`p-${ps.some((x) => x.gravidade === 'erro') ? 'erro' : 'aviso'}`} title={p.detalhe}><b>{p.titulo}</b>{ps.length === 1 ? p.documento : `${ps.length} ${codigo === 'furo' ? 'faixas' : 'documentos'}`}</a></li>
      })}
    </ul>
  )
}

export function Arquivo() {
  const r = useDados<{ meses: Mes[] }>('/api/arquivo')
  const meses = r.dados?.meses ?? []
  const docs = meses.reduce((s, m) => s + m.documentos, 0)
  const ordem = meses.filter((m) => m.pendencias.every((p) => p.ciente)).length
  return (
    <>
      <Topo titulo="Arquivo fiscal" sub={meses.length ? `${numero(docs)} documentos, ${ordem} de ${meses.length} meses em ordem` : undefined}><a className="btn btn-primario" href="#/importar">Importar XML</a></Topo>
      <Estado {...r}>
        {!meses.length ? <Vazio>Nenhum XML guardado. <a href="#/importar">Importar o primeiro</a></Vazio> : (
          <>
            <ul className="legenda" aria-label="Legenda"><li><i className="b-ok" />Certa</li><li><i className="b-aviso" />Aviso</li><li><i className="b-erro" />Erro</li><li><i className="b-cancelada" />Cancelada</li><li><i className="b-falta" />Pulada</li><li><i className="b-inutilizada" />Justificada</li><li><i className="b-evento" />Só evento</li></ul>
            {meses.map((m) => (
              <section key={m.mes} className="mes" aria-label={mesAno(m.mes)}>
                <header><h2><a href={`#/notas?mes=${m.mes}`}>{nomeMes(m.mes)}</a></h2><p>{m.mes.slice(0, 4)}</p><p>{numero(m.documentos)} docs{m.canceladas > 0 && `, ${m.canceladas} canc.`}</p></header>
                <div className="tiras">{m.tiras.map((t) => <div key={t.id}><span>{t.rotulo}</span><Tira barras={t.barras} rotulo={t.rotulo} /></div>)}</div>
                <dl><div><dt>Saídas</dt><dd>{dinheiro(m.saida)}</dd></div><div><dt>Entradas</dt><dd>{dinheiro(m.entrada)}</dd></div><div><dt>Fretes</dt><dd>{dinheiro(m.frete)}</dd></div><div><dt>ICMS saída</dt><dd>{dinheiro(m.icms)}</dd></div></dl>
                <Problemas mes={m.mes} lista={m.pendencias} />
              </section>
            ))}
          </>
        )}
      </Estado>
    </>
  )
}
