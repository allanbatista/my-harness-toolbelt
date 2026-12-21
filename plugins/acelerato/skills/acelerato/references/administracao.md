# Licenças, equipes e permissões

A API pública não altera licenças nem integrantes de equipe: `PUT /api/publica/usuarios/{usuarioKey}` não tem esses campos, e nenhuma rota `/api/publica/equipes` aceita escrita. O cliente faz essas alterações por HTTP, sem navegador, com os mesmos formulários da tela. Ele entra com `ACELERATO_EMAIL` e `ACELERATO_PASSWORD` de um administrador. As rotas internas respondem 302 para o login quando recebem Basic Auth com token.

## Comandos

```bash
python3 scripts/acelerato.py licencas incluir <usuarioKey> PROJETO|ATENDIMENTO [--simular]
python3 scripts/acelerato.py equipes incluir <equipeKey> <usuarioKey> [--simular]
```

- Para incluir na equipe um usuário sem licença, atribua antes a licença do `tipoDeEquipe`: `PROJETOS` usa `PROJETO`, `ATENDIMENTO` usa `ATENDIMENTO`. A equipe só aceita usuários licenciados.
- Licença consome vaga paga. Atribua só com autorização do usuário.
- `--simular` mostra a requisição sem enviá-la. Se a licença ou o vínculo já existir, nada é enviado e a resposta traz `alterado: false`.
- Depois de gravar, o cliente relê o formulário e falha se algo além do pretendido mudou ou se a alteração não foi aplicada.
- Ao atribuir a primeira licença, a flag "Seguidor de todos os tickets" das organizações é desmarcada, como na tela, porque só existe para usuários sem licença. A resposta informa em `seguidorDeTodosOsTicketsDesmarcado`. Avise o usuário.
- `licencas incluir` recusa usuários com telefones, redes sociais, tags ou tipos de apontamento próprios. A tela monta esses campos por JavaScript, e enviar o formulário sem eles os apagaria. Nesse caso, altere em `/usuarios/<usuarioKey>`.

Para criar o usuário, use `POST /api/publica/usuarios`.

## Rotas

Mapeamento feito em 2026-12-21, comparando os formulários lidos por HTTP com os enviados pela tela.

| Ação | Leitura | Gravação (`application/x-www-form-urlencoded`) |
| :--- | :--- | :--- |
| Licença | `GET /usuarios/{usuarioKey}`, `#formUsuario` | `POST /usuarios/`, campo `licencas` repetido por licença |
| Integrante | `GET /equipes/{equipeKey}`, `#formEquipe` | `POST /equipes/`, um `integrantes[<usuarioKey>].usuarioKey=<usuarioKey>` por integrante |

As duas gravações substituem o cadastro inteiro. Reenvie todos os campos do formulário, inclusive `_csrf`: o que ficar de fora é apagado. Para mapear outra ação que só existe na tela, capture a requisição no DevTools, compare os campos com os do HTML e use `load_form` e `save_form` do cliente.

## Diagnóstico de "Você não possui permissão para realizar essa operação"

Este fluxo vale para o quadro, o dashboard ou as demandas de um projeto.

```bash
python3 scripts/acelerato.py call GET /api/publica/projetos/<projetoKey>          # equipeKey dona do projeto
python3 scripts/acelerato.py call GET /api/publica/equipes/<equipeKey>/usuarios   # integrantes atuais
python3 scripts/acelerato.py call GET /api/publica/usuarios -q licencas=PROJETO --all   # usuários com a licença
```

Se o usuário não estiver na equipe e não for administrador, a causa é a falta de vínculo. Inclua-o com os comandos acima.

## Conferência

- `GET /api/publica/equipes/<equipeKey>/usuarios` passa a listar o usuário.
- `GET /api/publica/usuarios?licencas=PROJETO` passa a listar o usuário.
- O próprio usuário recarrega a tela que falhava.
