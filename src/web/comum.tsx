import { useState } from 'react'
import { decodificar, LIMITES } from '../core/xml.ts'
import type { Barra, Pendencia } from '../server/leitura.ts'
import type { Resultado } from '../server/importar.ts'
import { api } from './kit/api.ts'
import { dinheiro } from './kit/formato.ts'
import { ir } from './kit/rota.ts'
import { avisar, Botao, Campo, Dialogo, Selo, tentar, type Tom } from './kit/ui.tsx'

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
export const nomeMes = (m: string) => MESES[Number(m.slice(5, 7)) - 1] ?? m
export const mesAno = (m: string) => `${nomeMes(m)} de ${m.slice(0, 4)}`
/** A hora impressa é a do emitente, como está no XML; converter mudaria o dia da nota. */
export const horaLocal = (iso: string) => iso.slice(11, 16)

export const SITUACAO: Record<string, { rotulo: string; tom: Tom }> = {
  autorizada: { rotulo: 'Autorizada', tom: 'bom' }, cancelada: { rotulo: 'Cancelada', tom: 'neutro' }, sem_protocolo: { rotulo: 'Sem protocolo', tom: 'ruim' }, nao_autorizada: { rotulo: 'Não autorizada', tom: 'ruim' },
}
export const SeloSituacao = ({ s }: { s: string }) => <Selo tom={SITUACAO[s]?.tom}>{SITUACAO[s]?.rotulo ?? s}</Selo>

const ESTADO: Record<Barra['estado'], string> = { ok: '', aviso: 'com aviso', erro: 'com erro', cancelada: 'cancelada', inutilizada: 'número justificado', falta: 'número pulado', evento: 'só o evento' }
/** A série desenhada como código de barras: cada nota é uma barra, mais larga quanto maior o valor; número pulado é um vão. */
export function Tira({ barras, rotulo }: { barras: Barra[]; rotulo: string }) {
  const falhas = barras.filter((b) => b.estado === 'falta').length
  return (
    <div className="tira" role="img" aria-label={`${rotulo}: ${barras.length} posições${falhas ? `, ${falhas} com número pulado` : ''}`}>
      {barras.map((b, i) => {
        const w = b.valor ? 1.5 + Math.min(8, Math.sqrt(b.valor / 100) / 7) : 4 + Math.min(8, (b.fim - b.ini) * 4)
        const n = b.ini === b.fim ? b.ini : `${b.ini} a ${b.fim}`
        return <i key={`${b.chave ?? 'x'}${b.ini}${i}`} className={`b-${b.estado}`} style={{ flexGrow: w, maxWidth: w * 2.6 }} title={[n, b.nome, b.valor ? dinheiro(b.valor) : '', ESTADO[b.estado]].filter(Boolean).join(', ')} onClick={() => ir(b.chave ? `/notas/${b.chave}` : '/numeracao')} />
      })}
    </div>
  )
}

/** Lê os bytes na codificação declarada e manda em lotes que cabem no limite da API. */
export async function enviar(lista: Iterable<File>, depois: () => void) {
  const arquivos: { nome: string; xml: string }[] = []
  for (const f of lista) {
    try {
      if (f.size > LIMITES.tamanho) throw new Error('grande demais')
      arquivos.push({ nome: f.name.slice(0, 200), xml: decodificar(new Uint8Array(await f.arrayBuffer())) })
    } catch (e) { avisar(`${f.name}: ${(e as Error).message}`, 'ruim') }
  }
  const lotes: (typeof arquivos)[] = []
  let peso = 0
  for (const a of arquivos) {
    const ultimo = lotes.at(-1)
    if (!ultimo || ultimo.length === 50 || peso + a.xml.length > 5_000_000) { lotes.push([a]); peso = a.xml.length } else { ultimo.push(a); peso += a.xml.length }
  }
  const r: Resultado[] = []
  const ok = await tentar(async () => { for (const l of lotes) r.push(...(await api<{ resultados: Resultado[] }>('/api/importar', 'POST', { arquivos: l })).resultados) })
  if (r.length) {
    const novos = r.filter((x) => ['nova', 'atualizada', 'evento', 'inutilizacao'].includes(x.situacao)).length
    if (ok) avisar(`${novos} de ${r.length} ${r.length === 1 ? 'arquivo entrou' : 'arquivos entraram'}`, novos === r.length ? 'bom' : 'aviso')
    depois()
    ir('/importar')
  }
}

export function Ciencia({ p, aoMudar }: { p: Pendencia; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState('')
  if (p.ciente) return <Botao pequeno onClick={() => void tentar(() => api(`/api/ciencias?alvo=${encodeURIComponent(p.alvo)}`, 'DELETE').then(aoMudar), 'Pendência reaberta')}>Reabrir</Botao>
  const gravar = () => void tentar(() => api('/api/ciencias', 'POST', { alvo: p.alvo, motivo }).then(aoMudar), 'Ciência registrada').then((ok) => { if (ok) setAberto(false) })
  return (
    <>
      <Botao pequeno onClick={() => setAberto(true)}>Dar ciência</Botao>
      {aberto && (
        <Dialogo titulo={`${p.titulo}: ${p.documento}`} aoFechar={() => setAberto(false)} pe={<><Botao onClick={() => setAberto(false)}>Voltar</Botao><Botao tipo="primario" disabled={motivo.trim().length < 3} onClick={gravar}>Registrar</Botao></>}>
          <p className="mudo">{p.detalhe}</p>
          <Campo rotulo="Motivo">{(id) => <textarea id={id} rows={3} maxLength={300} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
        </Dialogo>
      )}
    </>
  )
}
