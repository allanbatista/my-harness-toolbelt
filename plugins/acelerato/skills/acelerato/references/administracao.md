# Licenças, equipes, papéis e permissões

A API pública não altera licenças, papéis nem integrantes de equipe: `PUT /api/publica/usuarios/{usuarioKey}` não tem esses campos, e nenhuma rota `/api/publica/equipes` aceita escrita. O cliente faz essas alterações por HTTP, sem navegador, com os mesmos formulários da tela. Ele entra com `ACELERATO_EMAIL` e `ACELERATO_PASSWORD` de um administrador. As rotas internas respondem 302 para o login quando recebem Basic Auth com token.

## Comandos

```bash
python3 scripts/acelerato.py licencas incluir <usuarioKey> PROJETO|ATENDIMENTO [--simular]
python3 scripts/acelerato.py equipes incluir <equipeKey> <usuarioKey> [--simular]
python3 scripts/acelerato.py papeis listar
python3 scripts/acelerato.py papeis incluir <usuarioKey> <papelKey> [--simular]
```

- Para incluir na equipe um usuário sem licença, atribua antes a licença do `tipoDeEquipe`: `PROJETOS` usa `PROJETO`, `ATENDIMENTO` usa `ATENDIMENTO`. A equipe só aceita usuários licenciados.
- Licença consome vaga paga. Atribua só com autorização do usuário.
- `--simular` mostra a requisição sem enviá-la. Se a licença ou o vínculo já existir, nada é enviado e a resposta traz `alterado: false`.
- Depois de gravar, o cliente relê o formulário e falha se algo além do pretendido mudou ou se a alteração não foi aplicada.
- Ao atribuir a primeira licença, a flag "Seguidor de todos os tickets" das organizações é desmarcada, como na tela, porque só existe para usuários sem licença. A resposta informa em `seguidorDeTodosOsTicketsDesmarcado`. Avise o usuário.
- `papeis listar` mostra as permissões de cada papel. Atribua o papel mais restrito que resolva o pedido. Administrador (`papelKey` 1) dá acesso total: só com autorização expressa do usuário.
- `papeis incluir` mantém os papéis atuais. Ele recusa o papel Analista de Projeto e quem já o tem, porque só a tela aplica as regras de combinação desse papel.
- `licencas incluir` e `papeis incluir` recusam usuários com telefones, redes sociais, tags ou tipos de apontamento próprios. A tela monta esses campos por JavaScript, e enviar o formulário sem eles os apagaria. Nesse caso, altere em `/usuarios/<usuarioKey>`.

Para criar o usuário, use `POST /api/publica/usuarios`.

## Rotas

Mapeamento feito em 2026-12-21, comparando os formulários lidos por HTTP com os enviados pela tela.

| Ação | Leitura | Gravação (`application/x-www-form-urlencoded`) |
| :--- | :--- | :--- |
| Licença | `GET /usuarios/{usuarioKey}`, `#formUsuario` | `POST /usuarios/`, campo `licencas` repetido por licença |
| Papel | `GET /usuarios/{usuarioKey}`, `#formUsuario`; papéis em `GET /papeis/tipo/ADMINISTRATIVO.ajax` | `POST /usuarios/`, campo `papeis` repetido por `papelKey` |
| Integrante | `GET /equipes/{equipeKey}`, `#formEquipe` | `POST /equipes/`, um `integrantes[<usuarioKey>].usuarioKey=<usuarioKey>` por integrante |

As gravações substituem o cadastro inteiro. Reenvie todos os campos do formulário, inclusive `_csrf`: o que ficar de fora é apagado. Para mapear outra ação que só existe na tela, capture a requisição no DevTools, compare os campos com os do HTML e use `load_form` e `save_form` do cliente.

## Diagnóstico de "Você não possui permissão para realizar essa operação"

Este fluxo vale para o quadro, o dashboard ou as demandas de um projeto.

```bash
python3 scripts/acelerato.py call GET /api/publica/projetos/<projetoKey>          # equipeKey dona do projeto
python3 scripts/acelerato.py call GET /api/publica/equipes/<equipeKey>/usuarios   # integrantes atuais
python3 scripts/acelerato.py call GET /api/publica/usuarios -q licencas=PROJETO --all   # usuários com a licença
```

Se o usuário não estiver na equipe e não for administrador, a causa é a falta de vínculo. Inclua-o com os comandos acima.

## Diagnóstico de tag nova que não aparece para o usuário

A tela só oferece cadastrar uma tag inexistente a quem tem a permissão "Criar tags de ticket". Usar uma tag existente depende só de poder editar o ticket. Veja em `papeis listar` quais papéis têm a permissão. Se só o Administrador tiver, a alternativa de menor acesso é criar pela tela `/usuarios/<usuarioKey>` um papel com essa permissão e atribuí-lo.

## Conferência

- `GET /api/publica/usuarios/<usuarioKey>` traz `administrador: true` após o papel Administrador.
- `GET /api/publica/equipes/<equipeKey>/usuarios` passa a listar o usuário.
- `GET /api/publica/usuarios?licencas=PROJETO` passa a listar o usuário.
- O próprio usuário recarrega a tela que falhava.
