import type { ReactNode } from 'react'
import { formatarChave, formatarDocumento } from '../../core/chave.ts'
import { barras } from '../../core/code128.ts'
import type { Nota, Parte } from '../../core/nota.ts'
import { FRETE, PAGAMENTO } from '../../core/rotulos.ts'
import { horaLocal } from '../comum.tsx'
import { data } from '../kit/formato.ts'

const v = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
/** Até 10 casas do XML, sem os zeros que só enchem a linha. */
const dec = (t: string, min = 0) => Number(t).toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: 10 })
const cep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, '$1-$2')

export function CodigoDeBarras({ chave }: { chave: string }) {
  const b = barras(chave)
  return <svg className="code128" viewBox={`0 0 ${b.largura} 40`} preserveAspectRatio="none" role="img" aria-label="Código de barras da chave" shapeRendering="crispEdges">{b.barras.map((x) => <rect key={x.x} x={x.x} width={x.l} height="40" />)}</svg>
}
const C = (p: { r: string; f?: number; num?: boolean; forte?: boolean; children?: ReactNode }) => <div className={`c ${p.num ? 'num' : ''}`} style={{ flexGrow: p.f ?? 1 }}><small>{p.r}</small><span className={p.forte ? 'forte' : ''}>{p.children || '\u00a0'}</span></div>
const L = ({ children }: { children: ReactNode }) => <div className="l">{children}</div>
const T = ({ children }: { children: ReactNode }) => <h3>{children}</h3>
const Marca = ({ nota, cancelada }: { nota: Nota; cancelada: boolean }) => (cancelada || nota.homologacao ? <div className="marca-dagua" aria-hidden="true">{cancelada ? 'CANCELADA' : 'SEM VALOR FISCAL'}</div> : null)
const Emitente = ({ e }: { e: Parte }) => <div className="emitente"><b>{e.nome}</b><span>{e.endereco}<br />{[e.bairro, `${e.municipio}/${e.uf}`].filter(Boolean).join(', ')}<br />{e.cep && `CEP ${cep(e.cep)}`}</span></div>
const Pessoa = ({ p }: { p: Parte }) => (
  <>
    <L><C r="Nome" f={6}>{p.nome}</C><C r="CNPJ ou CPF" f={2}>{formatarDocumento(p.doc)}</C><C r="Inscrição estadual" f={2}>{p.ie}</C></L>
    <L><C r="Endereço" f={5}>{p.endereco}</C><C r="Bairro" f={2}>{p.bairro}</C><C r="CEP">{cep(p.cep)}</C><C r="Município" f={2}>{p.municipio}</C><C r="UF" f={0.4}>{p.uf}</C></L>
  </>
)
const Chave = ({ n }: { n: Nota }) => <div className="chave"><CodigoDeBarras chave={n.chave} /><C r="Chave de acesso"><span className="mono">{formatarChave(n.chave)}</span></C><C r="Protocolo de autorização">{n.protocolo ? `${n.protocolo.numero}, ${data(n.protocolo.em)} ${horaLocal(n.protocolo.em)}` : 'Ausente no XML'}</C></div>

function Nfe({ n }: { n: Nota }) {
  const t = n.totais
  const tr = n.transporte
  return (
    <>
      <div className="l topo-danfe">
        <Emitente e={n.emit} />
        <div className="identidade"><b>DANFE</b><span>Documento auxiliar da nota fiscal eletrônica</span><span className="caixa">{n.entrada ? 0 : 1}</span><span>{n.entrada ? 'Entrada' : 'Saída'}</span><b>Nº {String(n.numero).padStart(9, '0').replace(/(\d{3})(?=\d)/g, '$1.')}</b><span>Série {n.serie}</span></div>
        <Chave n={n} />
      </div>
      <L><C r="Natureza da operação" f={3}>{n.natureza}</C><C r="Inscrição estadual">{n.emit.ie}</C><C r="CNPJ" f={1.4}>{formatarDocumento(n.emit.doc)}</C><C r="Emissão" f={1.2}>{data(n.emissao)} {horaLocal(n.emissao)}</C></L>
      {n.dest && <><T>Destinatário</T><Pessoa p={n.dest} /></>}
      {n.duplicatas.length > 0 && <><T>Fatura</T><L>{n.duplicatas.map((d) => <C key={d.numero} r={`${d.numero}, vence ${d.vence ? data(d.vence) : 'à vista'}`}>{v(d.valor)}</C>)}</L></>}
      <T>Cálculo do imposto</T>
      <L><C num r="Base do ICMS">{v(t.baseIcms)}</C><C num r="ICMS">{v(t.icms)}</C><C num r="Base do ICMS ST">{v(t.baseSt)}</C><C num r="ICMS ST">{v(t.st)}</C><C num r="PIS">{v(t.pis)}</C><C num r="COFINS">{v(t.cofins)}</C><C num r="Produtos">{v(t.produtos)}</C></L>
      <L><C num r="Frete">{v(t.frete)}</C><C num r="Seguro">{v(t.seguro)}</C><C num r="Desconto">{v(t.desconto)}</C><C num r="Outras despesas">{v(t.outros)}</C><C num r="IPI">{v(t.ipi)}</C>{t.ibs !== undefined && <C num r="IBS e CBS">{v(t.ibs + (t.cbs ?? 0))}</C>}<C num forte r="Total da nota">{v(t.nota)}</C></L>
      {tr && <><T>Transporte</T><L><C r="Transportador" f={3}>{tr.nome}</C><C r="Frete por conta" f={1.4}>{FRETE[tr.modalidade] ?? tr.modalidade}</C><C r="CNPJ ou CPF" f={1.6}>{tr.doc && formatarDocumento(tr.doc)}</C><C r="Volumes">{[tr.volumes, tr.especie].filter(Boolean).join(' ')}</C><C r="Peso bruto">{tr.pesoBruto && dec(tr.pesoBruto, 3)}</C></L></>}
      <T>Produtos</T>
      <table>
        <thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CST</th><th>CFOP</th><th>Un.</th><th className="num">Qtd.</th><th className="num">Unitário</th><th className="num">Total</th><th className="num">ICMS</th><th className="num">IPI</th><th className="num">%</th></tr></thead>
        <tbody>{n.itens.map((i) => <tr key={i.n}><td>{i.codigo}</td><td>{i.descricao}</td><td>{i.ncm}</td><td>{i.cst}</td><td>{i.cfop}</td><td>{i.unidade}</td><td className="num">{dec(i.quantidade)}</td><td className="num">{dec(i.unitario, 2)}</td><td className="num">{v(i.valor)}</td><td className="num">{v(i.icms.valor)}</td><td className="num">{v(i.ipi.valor)}</td><td className="num">{i.icms.aliquota && dec(i.icms.aliquota)}</td></tr>)}</tbody>
      </table>
      <T>Dados adicionais</T>
      <p className="complemento">{n.complemento}</p>
    </>
  )
}
function Nfce({ n }: { n: Nota }) {
  return (
    <>
      <Emitente e={n.emit} />
      <p>CNPJ {formatarDocumento(n.emit.doc)}</p>
      <h3>Documento auxiliar da NFC-e</h3>
      <table><tbody>{n.itens.map((i) => <tr key={i.n}><td>{i.descricao}<small>{dec(i.quantidade)} {i.unidade} × {dec(i.unitario, 2)}</small></td><td className="num">{v(i.valor)}</td></tr>)}</tbody></table>
      <dl>
        {n.totais.desconto > 0 && <div><dt>Desconto</dt><dd>{v(-n.totais.desconto)}</dd></div>}
        <div className="total"><dt>Total R$</dt><dd>{v(n.totais.nota)}</dd></div>
        {n.pagamentos.map((p, i) => <div key={i}><dt>{PAGAMENTO[p.forma] ?? 'Outros'}</dt><dd>{v(p.valor)}</dd></div>)}
        {n.troco > 0 && <div><dt>Troco</dt><dd>{v(n.troco)}</dd></div>}
      </dl>
      <p>{n.dest ? `${n.dest.nome}, ${formatarDocumento(n.dest.doc)}` : 'Consumidor não identificado'}</p>
      <p>NFC-e {n.numero}, série {n.serie}<br />{data(n.emissao)} {horaLocal(n.emissao)}</p>
      <Chave n={n} />
      <p className="complemento">{n.complemento}</p>
    </>
  )
}
function Cte({ n }: { n: Nota }) {
  const f = n.frete!
  return (
    <>
      <div className="l topo-danfe">
        <Emitente e={n.emit} />
        <div className="identidade"><b>DACTE</b><span>Documento auxiliar do conhecimento de transporte</span><b>Nº {n.numero}</b><span>Série {n.serie}</span></div>
        <Chave n={n} />
      </div>
      <L><C r="Natureza da prestação" f={3}>{n.natureza}</C><C r="CFOP">{n.itens[0]!.cfop}</C><C r="CNPJ" f={1.4}>{formatarDocumento(n.emit.doc)}</C><C r="Emissão" f={1.2}>{data(n.emissao)} {horaLocal(n.emissao)}</C></L>
      <L><C r="Início">{f.origem}</C><C r="Término">{f.destino}</C><C r="Tomador" f={2}>{f.tomador}</C></L>
      {f.remetente && <><T>Remetente</T><Pessoa p={f.remetente} /></>}
      {n.dest && <><T>Destinatário</T><Pessoa p={n.dest} /></>}
      <T>Carga</T>
      <L><C r="Produto" f={3}>{f.produto}</C><C num r="Peso, kg">{f.peso && dec(f.peso, 2)}</C><C num r="Valor da carga">{v(f.carga)}</C></L>
      <T>Prestação</T>
      <L>{f.componentes.map((c, i) => <C num key={i} r={c.nome}>{v(c.valor)}</C>)}<C num r="A receber">{v(f.receber)}</C><C num forte r="Total">{v(n.totais.nota)}</C></L>
      <L><C r="CST">{f.cst}</C><C num r="Base do ICMS">{v(f.icms.base)}</C><C num r="Alíquota %">{f.icms.aliquota && dec(f.icms.aliquota, 2)}</C><C num r="ICMS">{v(f.icms.valor)}</C></L>
      <T>Notas transportadas</T>
      {n.referencias.map((r) => <L key={r}><C r="Chave"><span className="mono">{formatarChave(r)}</span></C></L>)}
      <T>Observações</T>
      <p className="complemento">{n.complemento}</p>
    </>
  )
}
export const Danfe = ({ nota, cancelada }: { nota: Nota; cancelada: boolean }) => (
  <div className="rolagem mesa" tabIndex={0} role="region" aria-label="Documento">
    <article className={`danfe danfe-${nota.tipo}`}><Marca nota={nota} cancelada={cancelada} />{nota.tipo === 'nfce' ? <Nfce n={nota} /> : nota.tipo === 'cte' ? <Cte n={nota} /> : <Nfe n={nota} />}</article>
  </div>
)
