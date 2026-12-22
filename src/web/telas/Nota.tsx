import { useState } from 'react'
import type { Conferencia } from '../../core/conferir.ts'
import type { Nota as TNota } from '../../core/nota.ts'
import { DIRECAO, TIPO } from '../../core/rotulos.ts'
import type { Pendencia } from '../../server/leitura.ts'
import { Ciencia, horaLocal, SeloSituacao } from '../comum.tsx'
import { api, baixar, useDados } from '../kit/api.ts'
import { data, dinheiro } from '../kit/formato.ts'
import { ir } from '../kit/rota.ts'
import { Botao, Cartao, Dialogo, Estado, tentar, Topo } from '../kit/ui.tsx'
import { Danfe } from './Danfe.tsx'

interface Ligada { chave: string; tipo: string; numero: number; emit_nome: string; total: number }
interface Ficha {
  nota: TNota; situacao: string; direcao: string; importada: string; conferencia: Conferencia['grupos']; composicao: { rotulo: string; valor: number }[]; pendencias: Pendencia[]
  eventos: { codigo: string; seq: number; em: string; descricao: string; texto: string; registrado: number; protocolo: string | null }[]; cita: { chave: string; nota: Ligada | null }[]; citadaPor: Ligada[]
}
const Liga = ({ l }: { l: Ligada }) => <li><a href={`#/notas/${l.chave}`}>{TIPO[l.tipo]} {l.numero}</a><span>{dinheiro(l.total)}</span></li>

export function Nota({ chave, aoMudar }: { chave: string; aoMudar: () => void }) {
  const r = useDados<Ficha>(`/api/notas/${encodeURIComponent(chave)}`)
  const [excluir, setExcluir] = useState(false)
  const mudou = () => { aoMudar(); void r.recarregar() }
  if (!r.dados) return <><Topo titulo="Nota" /><Estado {...r}>{null}</Estado></>
  const { nota: n, ...f } = r.dados
  const soma = f.composicao.reduce((s, p) => s + p.valor, 0)
  const apagar = () => void tentar(() => api(`/api/notas/${chave}`, 'DELETE'), 'Nota excluída').then((ok) => { if (ok) { aoMudar(); ir('/notas') } })
  return (
    <>
      <Topo titulo={`${TIPO[n.tipo]} ${n.numero}`} sub={<><SeloSituacao s={f.situacao} /> {DIRECAO[f.direcao]}, {data(n.emissao)}, {dinheiro(n.totais.nota)}</>}>
        <Botao tipo="perigo" onClick={() => setExcluir(true)}>Excluir</Botao>
        <Botao onClick={() => void tentar(() => baixar(`/api/notas/${chave}/xml`, `${chave}.xml`))}>Baixar XML</Botao>
        <Botao tipo="primario" onClick={() => print()}>Imprimir</Botao>
      </Topo>
      <div className="ficha">
        <Danfe nota={n} cancelada={f.situacao === 'cancelada'} />
        <aside>
          {f.pendencias.length > 0 && <Cartao titulo="Pendências"><ul className="pendencias">{f.pendencias.map((p) => (
            <li key={p.alvo} className={p.ciente ? 'vista' : `p-${p.gravidade}`}><b>{p.titulo}</b><p>{p.detalhe}</p>{p.ciente && <p className="mudo">“{p.ciente.motivo}”, {data(p.ciente.em)}</p>}<Ciencia p={p} aoMudar={mudou} /></li>
          ))}</ul></Cartao>}
          <Cartao titulo="Conferência"><ul className="conferencia">{f.conferencia.map((g) => {
            const pior = g.achados.some((a) => a.gravidade === 'erro') ? 'erro' : g.achados.length ? 'aviso' : 'ok'
            return <li key={g.rotulo} className={`v-${pior}`}><span>{g.rotulo}</span><b>{pior === 'ok' ? 'Confere' : pior === 'erro' ? 'Erro' : 'Aviso'}</b>{f.pendencias.length === 0 && g.achados.map((a, i) => <small key={i}>{a.detalhe}</small>)}</li>
          })}</ul></Cartao>
          <Cartao titulo="Conta do total"><dl className="conta">
            {f.composicao.map((p) => <div key={p.rotulo}><dt>{p.rotulo}</dt><dd>{dinheiro(p.valor)}</dd></div>)}
            <div className="soma"><dt>Soma</dt><dd>{dinheiro(soma)}</dd></div>
            {soma !== n.totais.nota && <><div><dt>Na nota</dt><dd>{dinheiro(n.totais.nota)}</dd></div><div className="tom-ruim"><dt>Diferença</dt><dd>{dinheiro(n.totais.nota - soma)}</dd></div></>}
          </dl></Cartao>
          {f.eventos.length > 0 && <Cartao titulo="Eventos"><ul className="eventos">{f.eventos.map((e) => <li key={`${e.codigo}${e.seq}`}><b>{e.descricao}{e.codigo === '110110' && ` ${e.seq}`}</b><small>{data(e.em)} {horaLocal(e.em)}{e.registrado ? '' : ', sem registro'}</small><p>{e.texto}</p></li>)}</ul></Cartao>}
          {(f.cita.length > 0 || f.citadaPor.length > 0) && <Cartao titulo="Ligações"><ul className="ligacoes">{f.cita.map((c) => c.nota ? <Liga key={c.chave} l={c.nota} /> : <li key={c.chave}><span>Nota {Number(c.chave.slice(25, 34))}</span><span className="mudo">fora do arquivo</span></li>)}{f.citadaPor.map((l) => <Liga key={l.chave} l={l} />)}</ul></Cartao>}
        </aside>
      </div>
      {excluir && <Dialogo titulo={`Excluir ${TIPO[n.tipo]} ${n.numero}?`} aoFechar={() => setExcluir(false)} pe={<><Botao onClick={() => setExcluir(false)}>Voltar</Botao><Botao tipo="perigo" onClick={apagar}>Excluir</Botao></>}><p>O XML sai do arquivo e o número volta a contar como pulado, se for seu.</p></Dialogo>}
    </>
  )
}
