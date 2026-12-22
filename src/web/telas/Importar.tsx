import { useRef, useState } from 'react'
import type { SituacaoImportacao } from '../../server/importar.ts'
import { enviar } from '../comum.tsx'
import { baixar, useDados } from '../kit/api.ts'
import { dataHora } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Estado, Selo, Tabela, tentar, Topo, type Tom } from '../kit/ui.tsx'

interface Linha { id: number; lote: string; em: string; arquivo: string; situacao: SituacaoImportacao; mensagem: string; chave: string | null }
const S: Record<SituacaoImportacao, [string, Tom]> = { nova: ['Nova', 'bom'], atualizada: ['Atualizada', 'bom'], evento: ['Evento', 'destaque'], inutilizacao: ['Inutilização', 'destaque'], repetida: ['Repetida', 'neutro'], conflito: ['Conflito', 'aviso'], recusada: ['Recusada', 'ruim'] }
const EXEMPLOS: [string, string][] = [['nenhum', 'Nota certa'], ['total', 'Total errado'], ['icms', 'ICMS errado'], ['parcela', 'Parcelas erradas'], ['chave', 'Chave inválida'], ['sem_protocolo', 'Sem protocolo'], ['cancelamento', 'Cancelar a última nota']]

export function Importar({ aoMudar }: { aoMudar: () => void }) {
  const r = useDados<Linha[]>('/api/importacoes')
  const entrada = useRef<HTMLInputElement>(null)
  const [ocupado, setOcupado] = useState(false)
  const [defeito, setDefeito] = useState('nenhum')
  const mandar = async (fs: File[]) => { setOcupado(true); await enviar(fs, aoMudar); setOcupado(false); if (entrada.current) entrada.current.value = '' }
  const linhas = r.dados ?? []
  const lotes = [...Map.groupBy(linhas, (l) => l.lote).values()]
  return (
    <>
      <Topo titulo="Importar" />
      <div className="importar">
        <div className="bandeja">
          <div className="fenda" aria-hidden="true" />
          <h2>{ocupado ? 'Lendo…' : 'Solte os XML aqui'}</h2>
          <p>NF-e, NFC-e, CT-e, eventos e inutilizações</p>
          <Botao tipo="primario" disabled={ocupado} onClick={() => entrada.current?.click()}>Escolher arquivos</Botao>
          <input ref={entrada} hidden type="file" multiple accept=".xml,text/xml,application/xml" onChange={(e) => void mandar([...(e.target.files ?? [])])} />
        </div>
        <Cartao titulo="Sem XML à mão?">
          <div className="grade">
            <Campo rotulo="Exemplo" dica="Homologação, sem valor fiscal">{(id) => <select id={id} value={defeito} onChange={(e) => setDefeito(e.target.value)}>{EXEMPLOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}</Campo>
            <Botao onClick={() => void tentar(() => baixar(`/api/exemplo?defeito=${defeito}`, 'exemplo.xml'))}>Baixar exemplo</Botao>
          </div>
        </Cartao>
      </div>
      <Estado {...r}>
        {!lotes.length && <Cartao titulo="Histórico"><Tabela linhas={[]} colunas={[]} chave={() => 0} vazio="Nenhuma importação" /></Cartao>}
        {lotes.map((l) => (
          <Cartao key={l[0]!.lote} titulo={dataHora(l[0]!.em)} acao={<span className="mudo">{l.length === 100 ? 'últimos 100 arquivos' : l.length === 1 ? '1 arquivo' : `${l.length} arquivos`}</span>}>
            <Tabela linhas={l} chave={(x) => x.id} colunas={[
              { titulo: 'Resultado', largura: '120px', ver: (x) => <Selo tom={S[x.situacao][1]}>{S[x.situacao][0]}</Selo> },
              { titulo: 'Documento', ver: (x) => (x.chave && x.situacao !== 'recusada' ? <a href={`#/notas/${x.chave}`}>{x.mensagem}</a> : x.mensagem) },
              { titulo: 'Arquivo', ver: (x) => <span className="arquivo-nome" title={x.arquivo}>{x.arquivo}</span> },
            ]} />
          </Cartao>
        ))}
      </Estado>
    </>
  )
}
