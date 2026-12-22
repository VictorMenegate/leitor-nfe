import { useCallback, useEffect, useState } from 'react'
import { enviar } from './comum.tsx'
import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Casca, Topo, Vazio } from './kit/ui.tsx'
import { Arquivo } from './telas/Arquivo.tsx'
import { Cfop } from './telas/Cfop.tsx'
import { Empresas, type Empresa } from './telas/Empresas.tsx'
import { Importar } from './telas/Importar.tsx'
import { Nota } from './telas/Nota.tsx'
import { Notas } from './telas/Notas.tsx'
import { Numeracao } from './telas/Numeracao.tsx'

export function App() {
  const { partes } = useRota()
  const [versao, setVersao] = useState(0)
  const [solta, setSolta] = useState(false)
  const [empresas, setEmpresas] = useState(false)
  const conta = useDados<{ notas: number; furos: number; empresas: Empresa[] }>('/api/contagem')
  const { recarregar } = conta
  const mudou = useCallback(() => { setVersao((v) => v + 1); void recarregar() }, [recarregar])

  // Soltar XML vale em qualquer tela.
  useEffect(() => {
    let dentro = 0
    const tem = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const entra = (e: DragEvent) => { if (tem(e)) { dentro++; setSolta(true) } }
    const sai = (e: DragEvent) => { if (tem(e) && --dentro <= 0) { dentro = 0; setSolta(false) } }
    const sobre = (e: DragEvent) => { if (tem(e)) e.preventDefault() }
    const larga = (e: DragEvent) => { if (!tem(e)) return; e.preventDefault(); dentro = 0; setSolta(false); void enviar([...e.dataTransfer!.files], mudou) }
    addEventListener('dragenter', entra); addEventListener('dragleave', sai); addEventListener('dragover', sobre); addEventListener('drop', larga)
    return () => { removeEventListener('dragenter', entra); removeEventListener('dragleave', sai); removeEventListener('dragover', sobre); removeEventListener('drop', larga) }
  }, [mudou])

  const [tela, id] = partes
  const lista = conta.dados?.empresas ?? []
  return (
    <Casca nome="Leitor de NF-e" itens={[{ para: '/', rotulo: 'Arquivo' }, { para: '/notas', rotulo: 'Notas', conta: conta.dados?.notas }, { para: '/numeracao', rotulo: 'Numeração', conta: conta.dados?.furos }, { para: '/cfop', rotulo: 'CFOP' }, { para: '/importar', rotulo: 'Importar' }]}
      rodape={<button type="button" className="empresa" onClick={() => setEmpresas(true)}>{lista[0]?.nome ?? 'Informar empresa'}{lista.length > 1 && ` e mais ${lista.length - 1}`}</button>}>
      {!tela ? <Arquivo key={versao} />
        : tela === 'notas' && id ? <Nota key={id} chave={id} aoMudar={mudou} />
        : tela === 'notas' ? <Notas key={versao} />
        : tela === 'numeracao' ? <Numeracao key={versao} aoMudar={mudou} abrirEmpresas={() => setEmpresas(true)} />
        : tela === 'cfop' ? <Cfop key={versao} />
        : tela === 'importar' ? <Importar key={versao} aoMudar={mudou} />
        : <><Topo titulo="Página não encontrada" /><Vazio><a href="#/">Ir para o arquivo</a></Vazio></>}
      {solta && <div className="soltar" aria-hidden="true"><span>Solte os XML</span></div>}
      {empresas && <Empresas lista={lista} aoFechar={() => setEmpresas(false)} aoMudar={mudou} />}
    </Casca>
  )
}
