# Licenças, equipes e permissões

A API pública não altera licenças nem integrantes de equipe. `PUT /api/publica/usuarios/{usuarioKey}` não tem esses campos, e nenhuma rota `/api/publica/equipes` aceita escrita. Essas alterações passam pelas telas administrativas, que enviam formulários com a sessão do navegador e um token `_csrf`. As rotas internas (`/api/usuarios/...`, `/equipes/...`, `/usuarios/...`) respondem 302 para o login quando recebem Basic Auth com token.

## Diagnóstico de "Você não possui permissão para realizar essa operação"

Este fluxo vale para o quadro, o dashboard ou as demandas de um projeto.

```bash
A="python3 <skill>/scripts/acelerato.py"
$A call GET /api/publica/projetos/<projetoKey>          # equipeKey dona do projeto
$A call GET /api/publica/equipes/<equipeKey>/usuarios   # integrantes atuais
$A call GET /api/publica/usuarios/<usuarioKey>          # usuarioEquipes, administrador, gerente
```

Se o usuário não estiver em `equipes/<equipeKey>/usuarios` e não for administrador, a causa é a falta de vínculo com a equipe. A inclusão na equipe exige licença paga: a tela de equipe só oferece usuários licenciados, avisando "Apenas usuários pagos podem ser adicionados como integrantes de equipes". A API pública não expõe as licenças. Na sessão do navegador, `GET /api/usuarios/permissoes/perfil/<usuarioKey>` retorna `abaDemandas: false` quando falta a licença `PROJETO`.

## Alteração pela sessão do navegador

Atribuir licença consome vaga paga. Faça isso só com autorização expressa do usuário. Use uma sessão de administrador já autenticada pelo usuário e preencha os formulários pela própria página, para que o `_csrf` e os demais campos atuais sigam no POST.

| Ação | Tela | Formulário enviado |
| :--- | :--- | :--- |
| Atribuir licença | `/usuarios/<usuarioKey>` → Licenças | `POST /usuarios/` (`#formUsuario`), campo `licencas` repetido com `PROJETO` e/ou `ATENDIMENTO` |
| Incluir na equipe | `/equipes/<equipeKey>` → Novo integrante → Confirmar → Salvar | `POST /equipes/` (`#formEquipe`) com um `integrantes[<usuarioKey>].usuarioKey=<usuarioKey>` por integrante |

O POST de usuário reenvia o cadastro inteiro, e o de equipe, todos os integrantes. Enviar um formulário montado à mão apaga o que ficar de fora. Na página:

- Licença: `$('#licencas').select2('val', ['PROJETO'])`, depois `$('#licencas').trigger($.Event('change', {added: {id: 'PROJETO'}, val: ['PROJETO']}))` e clique no botão Salvar do formulário. Um `change` sem `added` lança `TypeError` no handler da página.
- Equipe: `showModalIntegrantes()`, `incluirIntegrante(<li data-usuario-key="<usuarioKey>">)`, `confirmarNovosIntegrantes()` e `salvar('<tipoDeEquipe>')`. Se o `li` do usuário não existir no modal, falta a licença.

Efeito colateral: a flag "Seguidor de todos os tickets" da organização só existe para usuários sem licença. Ao salvar a licença, a página a desmarca e o histórico registra a mudança de "sim" para "não". Informe isso ao usuário.

## Conferência

- `GET /api/publica/equipes/<equipeKey>/usuarios` passa a listar o usuário.
- Na sessão, `GET /api/usuarios/permissoes/perfil/<usuarioKey>` retorna `abaDemandas: true`.
- Na sessão, `GET /users/<usuarioKey>/log?pagina=1` registra "incluiu a licença do tipo PROJETO" e "incluiu o usuário na equipe".
- O próprio usuário recarrega a tela que falhava.
