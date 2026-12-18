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

| Tipo | Tag | Quando usar | Resultado registrado na demanda |
| :--- | :--- | :--- | :--- |
| Investigação | `investigacao` | Faltam informações para decidir ou executar | Resultado de discovery (Markdown, planilha etc.) anexado ou com link, com as conclusões |
| Especificação | `especificacao` | Define o que será feito sem mudar a arquitetura | Definição registrada (planilha, documento ou descrição da demanda) |
| Especificação (RFC) | `rfc` | A implementação muda contrato, persistência, integração, infraestrutura ou outro elemento da arquitetura | RFC enxuta revisada pelo time antes da implementação |
| Implementação | `implementacao` | Altera código, configuração ou infraestrutura | PR ou alteração entregue, com o link |
| Documentação | `documentacao` | Registra o que foi entregue e como usar e operar | Link do documento ou README atualizado |

## Descrição da demanda de tarefa (HTML)

```html
<p><strong>Objetivo:</strong> ...</p>
<p><strong>Entregável:</strong> ...</p>
<p><strong>Critério de conclusão:</strong> ...</p>
<p><strong>Depende de:</strong> T2 (#chave) — motivo</p>
<p><strong>Requisitos:</strong></p>
<ul><li>...</li></ul>
<p><strong>Subtarefas:</strong></p>
<ul><li>T2.1 Investigação: ... (#chave)</li></ul>
<p><strong>Referências:</strong></p>
<ul><li><a href="...">...</a></li></ul>
<p><strong>Documento de origem:</strong> <a href="...">título do documento</a></p>
```

## Descrição da demanda de subtarefa (HTML)

```html
<p><strong>Tarefa:</strong> T2: Integração consistente da VR (#chave)</p>
<p><strong>O que fazer:</strong> ...</p>
<p><strong>Resultado esperado:</strong> ...</p>
<p><strong>Critério de conclusão:</strong> ...</p>
<p><strong>Depende de:</strong> T2.1 (#chave), quando houver</p>
```

Copie o texto do documento sem resumir requisitos, valores, nomes de repositórios, recursos ou tabelas. Tabelas do documento (métricas, alertas, colunas) entram como `<table>` na tarefa que as contém.

## Numeração e títulos

- Tarefa: `T<n>: <nome>`, igual ao documento.
- Subtarefa: `T<n>.<m> <Tipo>: <assunto>`, com `m` na ordem do documento. Subtarefas por setor recebem o próximo número livre e o setor no assunto (`T1.3 Especificação: Dashboard Financeiro`).
- Não renumere demandas já criadas. Uma subtarefa nova recebe o próximo número livre.
