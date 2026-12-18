# Modelo de tarefas e subtarefas

## Seção de tarefa no documento

```markdown
# T#: <nome curto da tarefa>
**Objetivo:** <o que muda quando a tarefa termina>.
**Entregável:** <o artefato ou estado entregue>.
**Critério de conclusão:** <condição observável que encerra a tarefa>.
**Depende de:** <T# e o motivo, ou "nenhuma tarefa">.
## Requisitos
  - <requisito verificável>
## Subtarefas
1.  **<Tipo>:** <o que fazer e o resultado>.
## Referências
  - <link ou acesso necessário>
```

A tabela-resumo do documento traz uma linha por tarefa: Tarefa, ERP, Entregável, Subtarefas e Depende de.

## Tipos de subtarefa

| Tipo | Quando usar | Resultado registrado na demanda |
| :--- | :--- | :--- |
| Investigação | Faltam informações para decidir ou executar | Resultado de discovery (Markdown, planilha etc.) anexado ou com link, com as conclusões |
| Especificação | Define o que será feito sem mudar a arquitetura | Definição registrada (planilha, documento ou descrição da demanda) |
| Especificação (RFC) | A implementação muda contrato, persistência, integração, infraestrutura ou outro elemento da arquitetura | RFC enxuta revisada pelo time antes da implementação |
| Implementação | Altera código, configuração ou infraestrutura | PR ou alteração entregue, com o link |
| Documentação | Registra o que foi entregue e como usar e operar | Link do documento ou README atualizado |

## Descrição da demanda de tarefa (HTML)

```html
<p><strong>Objetivo:</strong> ...</p>
<p><strong>Entregável:</strong> ...</p>
<p><strong>Critério de conclusão:</strong> ...</p>
<p><strong>Depende de:</strong> T2 (#chave) — motivo</p>
<p><strong>Requisitos:</strong></p>
<ul><li>...</li></ul>
<p><strong>Subtarefas:</strong></p>
<ul><li>T2.1 Investigação: ...</li></ul>
<p><strong>Referências:</strong></p>
<ul><li><a href="...">...</a></li></ul>
<p><strong>Documento de origem:</strong> <a href="...">título do documento</a></p>
```

## Descrição da subtarefa (texto)

```text
T2.1 Investigação: levantar as contas VR que devem estar integradas e a frequência esperada de envio de cada dataset. Resultado: lista das contas e frequências registrada na demanda. Concluída quando: todas as contas e datasets tiverem frequência definida.
```

Texto simples, até 5000 caracteres, sem `;`. Troque `;` do documento por vírgula ou ponto. Inclua o resultado esperado e, quando houver, o critério de conclusão e a dependência de outra subtarefa (`Depende de: T2.1`).

Copie o texto do documento sem resumir requisitos, valores, nomes de repositórios, recursos ou tabelas. Tabelas do documento (métricas, alertas, colunas) entram como `<table>` na tarefa que as contém.

## Numeração e títulos

- Tarefa: `T<n>: <nome>`, igual ao documento.
- Subtarefa: a descrição começa com `T<n>.<m> <Tipo>:`, com `m` na ordem do documento. Subtarefas por setor recebem o próximo número livre e o setor no assunto (`T1.3 Especificação: Dashboard Financeiro`).
- Não renumere demandas nem subtarefas já criadas. Uma subtarefa nova recebe o próximo número livre.
