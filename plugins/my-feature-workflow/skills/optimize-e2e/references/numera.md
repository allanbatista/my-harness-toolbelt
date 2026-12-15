# Numera — cinco lotes de até dez minutos

O alvo era executar cada lote localmente em até dez minutos. A suíte usava navegador, API, PostgreSQL e dependências analíticas. O custo incluía inicializações repetidas de serviços e geração de transferências usadas somente para preparar casos de interface.

- Os lotes reaproveitaram os serviços. Executores usaram bancos PostgreSQL clonados de um banco já migrado e bancos Doris separados. Casos que gerenciavam serviços próprios continuaram isolados. A divisão por arquivo considerou a duração esperada.
- No cenário VT-31, a fixture materializou 1.102 variantes. A interface foi exercitada para seleções de 101 e 1.001 variantes, verificando que a tentativa inválida não enviava a requisição POST nem persistia um lote. O caso de integração PL-21 manteve a geração real e a verificação dos registros.
- A rede compartilhada permaneceu ativa até o último executor terminar. Isso evita que o encerramento de um executor interrompa a navegação em outro.

Medição local do candidato em máquina de 16 CPUs, Node 24.22.1 e pnpm 12.16.1, com dependências e imagens preparadas.

| Lote | Casos aprovados | Tempo |
| --- | ---: | ---: |
| data | 52/52 | 4min28s |
| plan | 49/49 | 5min32s |
| platform | 102/102 | 4min38s |
| review | 86/86 | 3min26s |
| sync | 65/65 | 3min59s |

Os 354 casos E2E e os 59 testes de integração passaram. Os tempos publicados no CI anterior usaram outro ambiente e servem como referência do problema, sem fornecer uma comparação direta de desempenho. [PR do Numera com o escopo e a evidência](https://github.com/allanbatista/numera-all-in-one/pull/16).
