/** Tabela consultada com texto vindo do XML: sem protótipo, “constructor” não acha nada. */
export const tabela = (t: Record<string, string>): Record<string, string> => Object.assign(Object.create(null), t)

export const SIGLA_UF = tabela({ 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' })
export const TIPO = tabela({ nfe: 'NF-e', nfce: 'NFC-e', cte: 'CT-e' })
export const PROBLEMA = tabela({
  chave_dv: 'Chave inválida', chave_divergente: 'Chave não bate', documento: 'CNPJ ou CPF inválido', item_valor: 'Item mal calculado', soma_itens: 'Soma não fecha', total_nota: 'Total não fecha',
  imposto: 'Imposto divergente', cfop: 'CFOP incoerente', parcelas: 'Parcelas não fecham', pagamento: 'Pagamento difere', sem_protocolo: 'Sem protocolo', nao_autorizada: 'Não autorizada', protocolo_divergente: 'Protocolo não bate',
  numero_repetido: 'Número repetido', furo: 'Número pulado', so_evento: 'Só o evento', inutilizada_usada: 'Inutilizada e usada', nota_citada: 'Nota citada ausente',
})
export const DIRECAO = tabela({ saida: 'Saída', entrada: 'Entrada', frete: 'Frete', terceiros: 'Terceiros' })
export const PAGAMENTO = tabela({ '01': 'Dinheiro', '02': 'Cheque', '03': 'Cartão de crédito', '04': 'Cartão de débito', '05': 'Crédito loja', '10': 'Vale-alimentação', '11': 'Vale-refeição', '14': 'Duplicata', '15': 'Boleto', '16': 'Depósito', '17': 'Pix', '18': 'Transferência', '19': 'Fidelidade', '20': 'Pix estático', '90': 'Sem pagamento', '99': 'Outros' })
export const FRETE = tabela({ '0': '0 Emitente', '1': '1 Destinatário', '2': '2 Terceiros', '3': '3 Próprio, emitente', '4': '4 Próprio, destinatário', '9': '9 Sem frete' })

const FINAL = tabela({
  '101': 'Venda de produção própria', '102': 'Venda ou compra de mercadoria', '403': 'Mercadoria com ICMS ST', '405': 'Venda com ICMS ST já retido', '108': 'Venda a não contribuinte', '353': 'Transporte para comércio',
  '202': 'Devolução de mercadoria', '411': 'Devolução com ICMS ST', '556': 'Material de uso e consumo', '551': 'Ativo imobilizado', '910': 'Bonificação, doação ou brinde', '911': 'Amostra grátis', '915': 'Remessa para conserto', '949': 'Outra saída ou entrada', '152': 'Transferência de mercadoria', '352': 'Transporte para indústria', '357': 'Transporte a não contribuinte', '933': 'Serviço com ISSQN',
})
const AMBITO = tabela({ '1': 'mesmo estado', '2': 'outro estado', '3': 'exterior', '5': 'mesmo estado', '6': 'outro estado', '7': 'exterior' })
export const descreverCfop = (c: string) => FINAL[c.slice(1)] ?? 'Outra operação'
export const ambitoCfop = (c: string) => AMBITO[c[0] ?? ''] ?? 'desconhecido'
