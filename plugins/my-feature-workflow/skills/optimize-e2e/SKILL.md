---
name: optimize-e2e
description: Use ao reduzir o tempo de uma suíte E2E ou de seus lotes, compartilhar serviços de teste, paralelizar casos com isolamento ou substituir preparação cara por fixtures mantendo a cobertura do fluxo real.
---

# Reduzir o tempo dos testes E2E

## Medir o caminho atual

1. Identifique o comando habitual, o limite por lote e o efeito que cada fluxo precisa provar. Registre revisão, capacidade da máquina, configuração, preparação prévia e quais casos realmente executaram.
2. Cronometre cada lote desde a inicialização até o encerramento dos serviços que ele controla. Separe a preparação externa, como baixar imagens e instalar dependências. Compare base e candidato em condições equivalentes. Registre também tentativas, falhas e casos ignorados.
3. Meça a inicialização das dependências, a preparação dos dados e os casos mais lentos. Use essas durações para escolher o que compartilhar, paralelizar ou materializar.

## Compartilhar serviços e isolar estado

- Suba as dependências caras uma vez por lote. Distribua cada arquivo ou caso para um único executor, começando pelos de maior duração estimada para equilibrar a carga. Verifique que todos os casos previstos executaram uma vez.
- Compartilhe processos cuja configuração é compatível. Para PostgreSQL, migre um banco de referência uma vez, encerre suas conexões e clone um banco por executor a partir dele. Restaure as tabelas de cada banco entre casos conforme o contrato de teste e preserve o histórico de migrações. Separe também namespaces analíticos, filas, caixas de e-mail, arquivos temporários e artefatos conforme as dependências dos casos. Use contextos independentes por caso no navegador.
- Reserve uma instância própria para casos que reiniciam dependências, alteram configuração global ou precisam observar estado exclusivo. Planeje portas e nomes de projetos de contêiner exclusivos para execuções simultâneas, verifique disponibilidade antes de subir serviços e encerre apenas os recursos da execução. Mantenha a rede compartilhada ativa até o último executor terminar.
- Limite o paralelismo conforme CPU, memória e conexões disponíveis. Teste os lotes no modo em que serão usados e reduza a concorrência se a disputa por recursos piorar o tempo ou a estabilidade.

## Baratear a preparação preservando o fluxo

- Quando a criação de dados é só uma precondição, materialize no armazenamento de teste o estado persistido que o produto produziria. Preserve vínculos, escopo, estados e cardinalidade relevantes. Use dados sintéticos em serviços de teste.
- Exercite a entrada real do caso, como ação no navegador ou chamada HTTP, e verifique o efeito observado na mesma execução. Quando a geração é parte do contrato do caso, execute-a pelo gatilho real. Mantenha em integração a geração cara removida do setup E2E e confira seus efeitos persistidos.
- Investigue instabilidade antes de aumentar timeouts ou adicionar retries. Uma repetição limitada pode tratar uma falha transitória identificada em uma leitura idempotente. Preserve falhas de asserção e evite repetir gravações.

## Comprovar o ganho

Repita o comando habitual com o candidato e registre tempo, total executado e resultado por lote, incluindo o lote mais lento. Confira o encerramento dos serviços mesmo em caso de falha. Se o projeto controlar o orçamento automaticamente, reporte o estouro como falha e preserve o encerramento e os diagnósticos. Separe a medição local dos resultados de CI e explicite qualquer limitação à comparação com a base.

Para um caso concreto com PostgreSQL, navegador e geração de transferências, consulte [o exemplo do Numera](references/numera.md).
