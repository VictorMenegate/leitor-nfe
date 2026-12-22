import { useState } from 'react'
import { formatarDocumento } from '../../core/chave.ts'
import { api } from '../kit/api.ts'
import { Botao, Campo, Dialogo, tentar } from '../kit/ui.tsx'

export interface Empresa { cnpj: string; nome: string }
export function Empresas({ lista, aoFechar, aoMudar }: { lista: Empresa[]; aoFechar: () => void; aoMudar: () => void }) {
  const [cnpj, setCnpj] = useState('')
  const [nome, setNome] = useState('')
  const incluir = () => void tentar(() => api('/api/empresas', 'POST', { cnpj, nome }).then(aoMudar), 'Empresa incluída').then((ok) => { if (ok) { setCnpj(''); setNome('') } })
  return (
    <Dialogo titulo="Minhas empresas" aoFechar={aoFechar}>
      <p className="mudo">A numeração é conferida só para estes CNPJs.</p>
      {lista.map((e) => (
        <div key={e.cnpj} className="linha-flex"><div className="cresce">{e.nome}<br /><small className="mudo">{formatarDocumento(e.cnpj)}</small></div>
          <Botao pequeno tipo="perigo" onClick={() => void tentar(() => api(`/api/empresas/${e.cnpj}`, 'DELETE').then(aoMudar), 'Empresa retirada')}>Retirar</Botao></div>
      ))}
      <form className="grade g3" onSubmit={(e) => { e.preventDefault(); incluir() }}>
        <Campo rotulo="CNPJ">{(id) => <input id={id} value={cnpj} maxLength={20} onChange={(e) => setCnpj(e.target.value)} />}</Campo>
        <Campo rotulo="Nome">{(id) => <input id={id} value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Botao type="submit" disabled={!cnpj.trim() || !nome.trim()}>Incluir</Botao>
      </form>
    </Dialogo>
  )
}
