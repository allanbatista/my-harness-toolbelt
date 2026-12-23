---
name: prd
description: Cria PRDs como Google Docs a partir do `Template de documento padrão`, na pasta `PRDs/AAAA/MM` do Google Drive, com imagens, requisitos com aceite e até 4 páginas, aprovados por um revisor independente. Use para escrever, registrar ou atualizar um PRD; decisão técnica pertence a `rfc`, e spec e plano do workflow pertencem a `spec` e `plan`.
---

# PRD

Escreva um PRD curto que permita ao time entender o problema, o que será entregue e como saber que funcionou. A entrega é um Google Doc com os estilos do template padrão, guardado em `PRDs/AAAA/MM/` no Meu Drive do usuário. A skill não exige `.features`, plano ou validação do workflow e não altera código.

## Pré-requisitos

- Use os conectores Google Drive e Google Docs da sessão, conforme [RUNTIME.md](../../references/RUNTIME.md#equivalência-entre-runtimes). Sem eles, registre `blocked` com o conector ausente. Não entregue o PRD em Markdown, DOCX, PDF ou outro editor.
- Localize no Drive o Google Doc com título exato `Template de documento padrão` e a pasta `PRDs` na raiz do Meu Drive. Confira título e dono nos resultados, porque a busca também devolve títulos parecidos. Pastas de PRD de outras pessoas não servem. Se faltar um deles ou houver mais de um candidato, pergunte ao usuário. Não recrie, não renomeie e não edite o template.

## Conteúdo

- Use somente fatos do pedido, dos materiais indicados e das decisões registradas. Se as fontes não bastarem para o problema, o escopo e o aceite, ou se faltar o caminho de uma imagem citada, pergunte antes de criar. Não invente metas, prazos, responsáveis ou números. Dado de exemplo é identificado como fictício.
- Escreva para quem usa e para quem decide. Descreva comportamento e resultado. Código, nomes de arquivos, tabelas, filas e passos de deploy ficam fora.
- Use estas seções, nesta ordem:
  1. **Resumo:** o que muda para o usuário, em até 3 frases.
  2. **Problema:** o que acontece hoje e quem é afetado.
  3. **Escopo:** o que entra na primeira entrega e o que fica para depois.
  4. **Como funciona:** um caso concreto do início ao fim, com imagens. Uma parte importante da funcionalidade pode ter seção própria logo depois.
  5. **Requisitos:** tabela com `Código`, `O sistema deve` e `Aceite`. Cada linha tem um comportamento e um resultado que se possa observar.
  6. **Como medir:** indicadores de sucesso. Sem meta definida, diga de onde ela virá.
  7. **Decisões:** as pendentes, com recomendação e motivo. Sem pendências, as tomadas que mudam o escopo.
- Inclua imagens quando houver tela ou fluxo: o mock, a captura ou o diagrama que o usuário aprovou. Cada uma tem legenda numerada, texto alternativo e relação com o texto. Elas mostram só o que está no escopo.
- Corte introduções, repetições entre seções e adjetivos sem dado. Use frases com menos de 25 palavras e parágrafos de até 3 frases.

## Criar o documento

1. Use a data local do usuário. Dentro de `PRDs`, localize ou crie a pasta do ano (`AAAA`) e, dentro dela, a do mês (`MM`, com dois dígitos). Pesquise antes de criar para não duplicar pastas. Busque o título em todo o Drive do usuário, inclusive fora de `PRDs`. Se já houver PRD da mesma funcionalidade, pergunte se é para atualizá-lo ou criar outro.
2. O documento herda o compartilhamento da pasta `PRDs` assim que é criado nela, antes da revisão. Informe ao usuário, antes de criar, quem terá acesso. Se o usuário pediu um PRD privado, crie na raiz do Meu Drive e informe o motivo.
3. Use o título `PRD: <funcionalidade>` e o caminho conforme as imagens:
   - **Sem imagens:** copie o template para a pasta do mês e substitua todo o texto de exemplo.
   - **Com imagens locais:** o conector só insere imagem de URL pública, então não publique a imagem para contornar isso. Exporte o template em DOCX (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), grave em arquivo temporário o conteúdo recebido em base64, monte o conteúdo e as imagens no corpo desse arquivo, mantendo estilos, cabeçalho e rodapé da página e logotipo, e envie-o para a pasta do mês com conversão para Google Doc.
4. O documento abre com título, subtítulo com o objetivo em uma frase e uma linha com `Autor` (o usuário), `Atualizado em` (`AAAA-MM-DD`) e `Status` (`Rascunho`). Use os estilos nomeados do template.
5. Mudança em PRD existente é feita no mesmo documento, para manter o link. Imagem local nova ou trocada não entra por essa via: entregue o arquivo e o ponto exato para o usuário inseri-la, ou crie outro documento se ele preferir. Antes de cada lote de edição, leia o documento e condicione o lote à revisão lida; lotes só de substituição de texto dispensam a condição. Calcule índices em unidades UTF-16 e aplique as edições do fim para o início.

## Verificar

1. Releia o documento: nenhum texto de exemplo do template pode restar, e o título do arquivo contém o título da página.
2. Exporte para PDF pelo Drive e conte as páginas; a contagem de outro editor pode diferir. O limite de 4 páginas é o padrão e cede a um pedido do usuário. Acima dele, corte ou reordene conteúdo e reduza imagens que continuem legíveis; não reduza fonte, margem ou espaçamento.
3. Inspecione as páginas renderizadas: imagens nítidas e junto das legendas, tabelas, cabeçalho e listas sem cortes ou sobreposições.
4. Compare texto, imagens e requisitos entre si e com as fontes. Corrija promessa fora do escopo, requisito sem aceite observável e fato sem fonte.

## Revisão independente

1. Delegue a revisão a um `reviewer` que não escreveu o PRD, em modo somente leitura, conforme [Delegação](../../references/RUNTIME.md#delegação) e [Papéis e modelos](../../references/RUNTIME.md#papéis-e-modelos). Envie o link do documento, a revisão lida, o pedido literal, as fontes e as regras de Conteúdo desta skill, sem conclusões, resumo do PRD ou veredito esperado.
2. O reviewer lê o documento e as fontes por conta própria, exporta o PDF e encerra cada rodada com `APPROVED` ou `FINDINGS`, com veredito por critério: fidelidade às fontes, sem fato inventado nem decisão omitida; escopo coerente entre texto, imagens e requisitos; aceite observável em cada requisito; ausência de detalhes de implementação e de repetições; seções e estilos; limite de páginas e renderização sem cortes. Cada achado cita o trecho, a regra e a fonte.
3. Corrija os achados e devolva ao mesmo reviewer a nova revisão e o que mudou, até `APPROVED`. Leve ao usuário, com os dois argumentos, o achado de que discordar. Sem reviewer disponível ou após três rodadas sem aprovação, entregue como `blocked`, com os achados abertos. Não aprove o próprio PRD.

## Entregar

Entregue o link do documento, a pasta `PRDs/AAAA/MM`, quem tem acesso por herança da pasta, o número de páginas, as decisões pendentes, o número de rodadas e o veredito do reviewer. Não altere permissões sem pedido.
