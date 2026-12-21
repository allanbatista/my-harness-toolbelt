---
name: manager-repetitive-work
description: Coordena tarefas repetitivas com uma skill do projeto que evolui a partir de falhas e métodos comprovados. Use quando o pedido incluir criar ou aprimorar essa orientação entre lotes da mesma operação.
---

# Manager de tarefas repetitivas

Leia [manager](../manager/SKILL.md) na mesma sessão raiz e siga seu contrato de delegação, aceite independente e retomada. Aplique o ciclo aos itens que compartilham procedimento e critérios de aceite.

## Prepare a skill da operação

1. Confirme a operação recorrente, os critérios de aceite, a prova por item e o escopo autorizado para criar ou atualizar a skill. Use a localização de skills do projeto ou `.agents/skills/<operacao>/SKILL.md` no Codex ou `.claude/skills/<operacao>/SKILL.md` no Claude Code.
2. Reutilize o `SKILL.md` da operação quando existir. Caso contrário, delegue sua autoria antes do primeiro item. Baseie as instruções iniciais no procedimento conhecido e em uma entrada representativa. Inclua as etapas comuns, as variações conhecidas e as checagens que o executor deve fazer antes de entregar.
3. Registre o caminho e a revisão da skill no acompanhamento existente do manager. Identifique a revisão pelo conteúdo atual, inclusive alterações locais, por exemplo com `sha256sum`. Em cada despacho ou retomada, passe o caminho e a revisão esperada e exija que o executor releia o arquivo e informe a revisão usada com a evidência do item. O validador recebe os critérios de aceite e a revisão correspondente.

## Propague toda falha a todos os despachos

1. Ao encontrar uma falha (modelo/provedor inválido, timeout, caminho/write set incorreto, symlink, instrução obsoleta, ferramenta ausente, segredo/PII em artefatos, afirmação divergente da evidência), identifique a causa raiz antes de retomar. Corrija o documento/artefato afetado e transforme a causa em regra verificável da skill.
2. Corrija a skill da operação uma única vez e propague a correção a todos os despachos, prompts em arquivo, filhos ativos e retomadas — não apenas ao item afetado.
3. Verifique a propagação de forma determinística: revise a revisão sha vigente em todos os prompts (`grep`/hash), o provedor/modelo qualificado aceito pelo registro, o `timeoutMs` explícito, os caminhos canônicos de escrita e a proibição de symlinks/diretórios fora da raiz.
4. Só então retome ou redespache os agentes, informando caminho, revisão esperada da skill e como continuar a partir do estado parcial preservado.
5. Registre no acompanhamento do manager a falha, a causa, a revisão nova da skill e os despachos corrigidos.

## Use a validação para reduzir erros

1. Aplique um procedimento novo ou alterado primeiro a um item representativo. O validador confere o resultado em modo somente leitura e registra critério, esperado, observado e evidência. Para falhas, confirme a causa. Se a instrução já cobre a causa ou o problema é específico do item, peça a correção com a revisão atual.
2. Atualize a skill quando uma causa puder se repetir ou um método comprovado melhorar uma checagem futura. Pause apenas os despachos que dependem da instrução em correção. Agrupe os achados do validador e delegue a revisão da instrução a um autor (`delegate`). Um único editor escreve na skill. Ao integrar, compare a revisão de partida com a versão vigente na base do projeto e reconcilie aprendizados de outras execuções antes de publicar pelo fluxo autorizado. Preserve os critérios de aceite originais.
3. Quando a revisão afetar o aceite de um item em curso, o validador devolve o diff, o item e a evidência via manager. Encaminhe a nova revisão ao executor conforme a [retomada em RUNTIME](../../references/RUNTIME.md#retomada-de-agentes). O executor relê a skill, corrige o item quando necessário e entrega nova prova. O validador confere a correção em modo somente leitura, pelos critérios originais.
4. Use a revisão atual no próximo item representativo e valide seu resultado antes de ampliar o lote afetado. Para itens em andamento com revisão anterior, reabra apenas as checagens afetadas e preserve as evidências válidas. Continue os itens independentes quando seus pré-requisitos estiverem estáveis.

Registre por lote e revisão quantos itens foram validados, quantos reprovaram na primeira passagem e quais causas reincidiram. Compare lotes equivalentes para orientar a escala e as próximas revisões. Feche o trabalho autorizado após o aceite independente do objetivo completo e preserve a skill no projeto para o próximo lote.
