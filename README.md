# Leitor de NF-e

Arquivo de notas fiscais: lê o XML de NF-e, NFC-e e CT-e, confere as contas, mostra o DANFE e aponta os números que faltam em cada série.

![Arquivo por mês: cada série desenhada como código de barras, com vãos onde a numeração pulou](docs/inicio.png)

A empresa, os clientes, os fornecedores, as notas e os protocolos são fictícios, gerados em ambiente de homologação e sem valor fiscal. Não há integração com a Sefaz: o app só lê arquivos.

## O que faz

- **Arquivo por mês**: cada nota é uma barra, mais larga quanto maior o valor. Número pulado vira um vão, e as pendências do mês aparecem embaixo.
- **Importação** de vários XML de uma vez, arrastando para qualquer tela: notas, cancelamento, carta de correção, outros eventos e inutilização. Cada arquivo recebe o seu resultado, e um arquivo ruim não derruba o lote.
- **Conferência** da chave de acesso, do protocolo, de CNPJ e CPF, dos itens contra os totais, dos impostos, do CFOP e das parcelas.
- **DANFE em HTML**, pronto para imprimir em A4, com o Code 128 da chave em SVG. NFC-e sai como cupom e CT-e como DACTE simplificado.
- **Numeração**: faixas puladas, repetidas, inutilizadas e números de que só existe o evento. Dá para registrar ciência com o motivo.
- **CFOP** por sentido e mês, **busca** por número, chave, CNPJ, nome ou produto, e **CSV** dos dois.
- **XML de exemplo**, certo ou com defeito, para testar sem ter uma nota à mão.

![Nota com o total errado: o DANFE, a conferência e a conta que não fecha](docs/nota.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**Parser de XML próprio, e menor de propósito.** O arquivo vem de fora, e a parte perigosa do XML é a DTD. `src/core/xml.ts` recusa qualquer DOCTYPE, então não existe entidade externa nem expansão em cascata, e só aceita as cinco entidades padrão e as numéricas. Usa pilha própria, com limite de profundidade, de elementos e de tamanho, e o erro diz linha e coluna. Em troca, não valida contra o XSD: confere o que o app usa.

**Conta exata.** Quantidade e preço unitário chegam com até 10 casas decimais. A multiplicação é feita com BigInt e só o resultado vira centavos inteiros. Produto do item e imposto aceitam um centavo de diferença, porque cada emissor arredonda de um jeito; as somas dos totais não aceitam nenhuma.

**Letras na chave.** O CNPJ alfanumérico muda a chave de acesso e o código de barras. O dígito verificador usa o valor ASCII menos 48, que não altera o resultado das chaves antigas. No Code 128, a chave só de dígitos cabe toda no conjunto C; com letras, uma programação dinâmica escolhe onde trocar entre B e C para gerar o código mais curto. O teste decodifica as larguras das barras e compara com a chave.

**Furo é intervalo, e nem todo número ausente é furo.** A série é analisada como faixas, então um salto de milhões custa o mesmo que um de uma unidade. Inutilização fecha a faixa. Quando existe o cancelamento mas não a nota, o número aparece como “só o evento”, que é outro problema: o documento existe e falta o arquivo. A ciência vale para a faixa exata; se ela mudar, a pendência volta.

**O XML é a verdade, o resto é índice.** O texto original é guardado sem alteração e a ficha é relida dele. A mesma chave com conteúdo diferente não substitui a nota guardada: vira conflito. A exceção é o XML sem protocolo, que é trocado quando chega a versão autorizada. O que depende de mais de um documento (furo, número repetido, cancelamento) é calculado na leitura, por isso a ordem de chegada não importa.

O que ele não resolve:

- não verifica a assinatura digital nem consulta a situação na Sefaz; só compara o resumo assinado com o do protocolo, quando os dois estão no XML;
- não confere se alíquota, CST ou NCM são os certos para a operação, e lê IBS e CBS apenas para somar;
- não desenha o QR Code da NFC-e, e o DANFE não segue o leiaute oficial campo a campo;
- não lê ZIP, NFS-e, MDF-e nem CT-e OS;
- o leitor só foi testado com XML sintético, escrito à mão ou gerado pelo próprio app, e as barras não foram testadas com leitor físico;
- as pendências são recalculadas a cada consulta, o que serve a um arquivo pequeno; não foi medido com dezenas de milhares de notas;
- não tem login.

## Estrutura

```
src/core/     regras puras: XML, chave, Code 128, leitura, conferência, numeração e gerador de exemplos
src/server/   esquema, importação, cruzamentos, consultas e rotas (Hono + SQLite)
src/web/      telas em React
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

## Testes

`pnpm check` roda tipos, testes e build. A nota usada nos testes de conferência foi escrita à mão, sem o gerador, para que leitor e gerador não errem juntos.

`CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
