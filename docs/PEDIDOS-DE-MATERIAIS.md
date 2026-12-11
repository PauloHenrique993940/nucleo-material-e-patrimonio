# Pedidos de materiais por coordenação

## Acesso

O menu **Pedidos de materiais** fica disponível aos usuários autenticados. Os setores existentes representam as coordenações. Vincule cada usuário ao setor correto em **Usuários**.

- ADMIN e MANAGER consultam todas as solicitações, solicitam para qualquer setor ativo e autorizam, recusam ou registram envio.
- OPERATOR e VIEWER solicitam para o próprio setor e consultam os pedidos desse setor, além dos pedidos que criaram. Não autorizam nem registram envios.
- Somente usuários vinculados ao setor solicitante podem confirmar o recebimento depois do envio, independentemente do perfil. Usuários da gestão vinculados a outro setor apenas aguardam a confirmação. A ação identifica o usuário no histórico.

Não há criação automática de contas, coordenações ou alterações de perfis.

## Fluxo

1. **Pendente**: o solicitante envia um pedido com finalidade e até 50 materiais distintos. O estoque não é reservado nem descontado nessa etapa.
2. **Autorizado**: o gestor confirma a autorização. Todos os itens são descontados na mesma transação, com saídas vinculadas ao pedido e auditoria. Um item sem saldo ou inativo impede a autorização completa. O pedido permanece pendente e nenhuma baixa é mantida.
3. **Enviado**: o gestor registra o envio ou entrega à coordenação. Não ocorre nova baixa.
4. **Recebido**: a coordenação confirma que recebeu e conferiu todos os itens. Não ocorre nova baixa.

Um pedido pendente também pode ser **Recusado**, com motivo obrigatório, ou **Cancelado**. Não há cancelamento depois da autorização; eventual correção de estoque deve seguir o procedimento existente de estorno de movimentações. Autorizar duas vezes o mesmo pedido retorna conflito e não repete a baixa.

O painel e os detalhes consultam o status a cada 5 segundos enquanto a página está ativa, sem recarregamento manual. O indicador do menu consulta os contadores a cada 15 segundos. Falhas de atualização são sinalizadas no painel. Não há WebSocket ou notificações externas.

## API autenticada

- `GET /api/material-requests/options`: coordenações que o usuário pode selecionar.
- `GET /api/material-requests?page=1&status=PENDING`: 25 pedidos por página, contadores e histórico, limitados ao acesso do usuário.
- `GET /api/material-requests/summary`: contadores limitados ao acesso do usuário.
- `GET /api/material-requests/:id`: detalhes, itens e histórico.
- `POST /api/material-requests`: `{ departmentId, purpose, items: [{ materialId, quantity }] }`.
- `POST /api/material-requests/:id/actions`: `{ action, note }`, com `authorize`, `reject`, `ship`, `receive` ou `cancel`.

A autorização bloqueia a linha do pedido e as linhas dos materiais em ordem estável, usando a mesma estratégia de bloqueio das movimentações existentes. Saldo, saídas, vínculos, status, eventos e auditoria são gravados na mesma transação. Itens guardam uma cópia do código, nome e unidade para preservar o histórico.

## Migração e publicação

A migração `202610240001_material_requests` adiciona três tabelas e um enum, sem remover tabelas ou dados existentes. Há restrição de quantidade positiva e chaves estrangeiras que preservam os vínculos de estoque e histórico.

Antes de publicar:

1. Validar a migração em um banco isolado de homologação.
2. Aplicar as migrações usando o procedimento existente (`npm run db:deploy`), com a conexão direta do ambiente pretendido. Não usar comandos de reset ou db push em produção.
3. Publicar o código após a migração.
4. Conferir com duas contas de setores diferentes a solicitação, autorização, saída de estoque, envio e recebimento.

A implementação não aplica automaticamente migrações ou alterações ao banco de produção.

## Validação local

- `npm test -w backend`: testes de regras de estoque, permissões, status e regressões. Os testes de rotas usam banco simulado.
- `npm run test:e2e -w frontend -- --config playwright.requests.config.ts`: testes Chromium com API simulada de envio de pedido, autorização, envio, recebimento, atualização automática e tela móvel; não acessam bancos reais.
- `npm run build` e `npm run lint -w frontend`.

A aplicação real de migrations e o comportamento concorrente no PostgreSQL precisam ser conferidos em homologação antes da ativação em produção. O Docker local estava indisponível durante a implementação.

## Link para as coordenações

Compartilhe `https://nucleo-material-e-patrimonio.vercel.app/pedidos`.

O link apresenta o login da coordenação e depois abre um portal dedicado, com solicitação e acompanhamento, sem o menu da gestão. O mesmo link atende a todos os setores; o usuário e seu vínculo de setor determinam os pedidos visíveis. Não é um formulário anônimo.

Cadastre cada acesso em **Usuários** com perfil **Consulta**, ativo e vinculado ao setor correspondente. O perfil Consulta também é encaminhado ao portal ao entrar pelo login geral. A gestão continua acessando `/material-requests`, onde há uma opção para copiar o link.

## Sistema solicitante da coordenação

O endereço `/pedidos` abre uma aplicação voltada à coordenação. Após entrar com login e senha próprios, o usuário encontra:

1. **Solicitar materiais**: catálogo pesquisável, quantidade por material e lista do pedido. É possível adicionar, aumentar, diminuir e remover materiais antes de enviar.
2. **Envio**: coordenação vinculada ao usuário, finalidade obrigatória e confirmação com número de protocolo.
3. **Meus pedidos**: status, histórico, cancelamento de pedidos pendentes e confirmação de recebimento dos enviados.

O catálogo é a tela inicial. A interface de solicitação não exibe ações de autorização ou envio do almoxarifado. Os pedidos são enviados à mesma API utilizada pelo painel de atendimento `/material-requests`.

Cada coordenação precisa de um usuário ativo com credenciais próprias, perfil Consulta e setor correspondente. Não há cadastro público automático de coordenações ou contas, nem senhas compartilhadas geradas pelo sistema.

## Alertas e atualização automática

A coordenação recebe avisos visuais de autorização, envio e recusa mesmo enquanto está no catálogo. A gestão recebe avisos de novas solicitações e recebimentos. Os avisos respeitam o mesmo isolamento de acesso dos pedidos.

- O sino mostra as novidades e permite abrir diretamente o pedido.
- O usuário pode ativar o sinal sonoro no sino, pelo botão **Ativar som**. A ativação exige uma interação no navegador e vale para a sessão aberta.
- Os avisos marcados como lidos são lembrados neste navegador por usuário. A lista exibe até os 100 eventos mais recentes dos últimos 7 dias.
- O resumo destaca pedidos pendentes, autorizados e aguardando recebimento, com acesso ao filtro correspondente.
- Avisos e status são consultados a cada 5 segundos, inclusive em segundo plano quando o navegador permite. Ao voltar à aba ou recuperar conexão, os dados são consultados novamente.
- Alterações feitas em outra aba do mesmo navegador também invalidam as consultas imediatamente.
- O catálogo consulta novamente os dados a cada 15 segundos enquanto está aberto, preservando o pedido em montagem.
- A barra informa a última atualização e sinaliza falha de conexão. Não há notificações por e-mail, push ou quando o navegador está fechado.

API adicional: `GET /api/material-requests/updates`, autenticada, retorna eventos recentes e contadores de status. Não há alteração de esquema ou nova migração para ativar os avisos.

## Confirmação de recebimento e atualização manual

A confirmação de recebimento exige que o usuário pertença à coordenação solicitante, independentemente do perfil ADMIN, MANAGER, OPERATOR ou VIEWER. Ser criador do pedido não dispensa o vínculo atual com o setor. O servidor bloqueia tentativas diretas fora dessa regra, sem alterar status nem saldo.

No painel da gestão de outro setor, um pedido enviado mostra **Aguardando a confirmação de recebimento pela coordenação solicitante**, sem botão de confirmação. A coordenação acessa **Meus pedidos**, abre o pedido enviado e confirma após conferir os materiais.

O ícone dos botões de atualização gira enquanto a consulta está em andamento. O botão fica temporariamente desabilitado para evitar consultas manuais sobrepostas.

## Acesso independente, pendrive e exclusão

O endereço `/pedidos` é hospedado na Vercel e funciona independentemente de o painel do almoxarifado ou o computador do administrador estarem abertos. A coordenação precisa de internet para entrar e enviar solicitações; a gestão pode consultar os pedidos posteriormente.

Nos detalhes de cada pedido:

- **Salvar PDF** gera uma cópia para consulta sem internet, com coordenação, solicitante, finalidade, materiais, quantidades, status e histórico de ações.
- **Salvar dados** gera um arquivo JSON com os mesmos dados estruturados, versão de formato e data de exportação. É uma cópia para armazenamento; não há importação ou atualização automática por esse arquivo.
- Para guardar no pendrive, o usuário escolhe a unidade ao salvar ou copia o arquivo baixado para ela. O site não grava silenciosamente em dispositivos USB.
- Os arquivos representam o estado do pedido na exportação. Para situação atual, consulte o sistema.

**Excluir pedido** pede a confirmação do número exato. Pedidos pendentes são cancelados e excluídos do painel. Pedidos recusados, cancelados ou recebidos podem ser retirados do painel. Pedidos autorizados ou em entrega não podem ser excluídos até concluir o recebimento.

A exclusão é lógica e global para o painel de gestão e a coordenação: os dados permanecem no banco para histórico e auditoria; saldos e saídas não são apagados ou alterados. Não há opção de restauração na interface nesta versão. Somente a gestão ou usuários vinculados à coordenação solicitante podem excluir.

Migração adicional: `202610240002_request_soft_delete`, que adiciona `MaterialRequest.deletedAt` e um índice, sem remover dados existentes.

## Tela exclusiva de login e saída

O login das coordenações fica em `/pedidos/login`, com título **Login de pedidos** e identificação **Portal das coordenações**. O endereço compartilhável `/pedidos` continua válido: sem sessão, ele abre esse login; após entrar, a coordenação acessa o catálogo de pedidos.

O botão **Sair** encerra a sessão e carrega `/pedidos/login` na mesma janela. O portal não exibe o link **Voltar à gestão**. O login administrativo permanece em `/login`.

## Credenciais e sessões separadas

As áreas agora exigem contas de tipos distintos:

- **Coordenação/pedidos**: usuário com perfil Consulta (`VIEWER`), com seu próprio e-mail ou matrícula, senha e setor. O login é `/pedidos/login`, usando `POST /api/auth/portal/login`.
- **Gestão do almoxarifado**: usuários ADMIN, MANAGER e OPERATOR. O login é `/login`, usando `POST /api/auth/login`.

A conta de gestão não é aceita no login do portal, e a conta de pedidos não é aceita na gestão, mesmo que a senha esteja correta. Para criar acessos das coordenações, use **Usuários → Novo cadastro → Coordenação — pedidos (Consulta)**. Use uma conta nova; não transforme a conta administrativa existente em conta de coordenação. E-mail, matrícula e senha são os da nova conta, sem copiar automaticamente credenciais da gestão.

Tokens, usuário lembrado e cache são separados por área. Sair do portal remove somente a sessão local de pedidos; a sessão de gestão de outra conta permanece disponível. A mudança não cria contas ou senhas automaticamente nem redefine senhas existentes. As antigas sessões de Consulta deverão entrar novamente pelo login de pedidos.

Os tokens novos identificam a área de acesso. As requisições autenticadas enviam `X-Access-Area: portal` ou `management`; o servidor rejeita tokens usados na área errada. Contas do portal só podem acessar o catálogo e seus pedidos, incluindo acompanhamento, exportação, exclusão permitida e confirmação de recebimento conforme o setor. Não podem acessar rotas administrativas mesmo chamando a API diretamente.

O vínculo de setor continua obrigatório para solicitar e confirmar recebimentos. A validação de recebimento por setor na gestão permanece aplicada a suas próprias contas, sem permitir usar a conta administrativa no login do portal.


### Acesso compartilhado das coordenações

Uma conta VIEWER com `sharedPortalAccess` usa credenciais exclusivas do portal. Ao entrar, escolhe uma coordenação ativa. O setor fica registrado na sessão do servidor, e as consultas, solicitações e confirmações são limitadas ao setor escolhido. Para mudar de setor, saia e entre novamente. Cada login possui uma sessão própria; sair não desconecta as demais coordenações. A senha comum é administrada pelo almoxarifado. A migração `202610240003_shared_portal_sessions` cria esse suporte sem alterar credenciais existentes.


### Arquivos locais e painel

Em Ver pedido, Salvar PDF e Salvar dados geram cópias para download. Em navegadores com File System Access (como Chrome e Edge), Salvar em uma pasta pede ao usuário uma pasta local ou pendrive e grava os dois arquivos. Nenhum arquivo é gravado sem a escolha e a permissão do usuário; arquivos com o mesmo número são atualizados. Nos demais navegadores, use os downloads e a configuração Perguntar onde salvar.

A lixeira na lista abre a confirmação pelo número do pedido. Pedidos autorizados ou em envio precisam concluir o recebimento antes da exclusão. Os demais respeitam as permissões de setor, mantendo o histórico e as movimentações. Os status usam texto, cor e ícone; a animação discreta respeita a preferência de movimento reduzido.


### Quantidades aprovadas

O Núcleo (Administrador/Gestor) informa a quantidade aprovada de cada item na autorização, inicialmente igual à solicitada. É permitido aprovar menos ou usar zero para não atender determinado item, mas ao menos um precisa ser positivo. Para não atender nenhum material, use Recusar pedido. Não é permitido aprovar mais do que foi solicitado.

A quantidade original fica preservada. A transação existente baixa e gera saídas apenas das quantidades aprovadas; itens com zero não geram movimentação. A coordenação acompanha solicitado/aprovado no pedido e confirma o recebimento das quantidades aprovadas. PDF, dados salvos e histórico incluem as quantidades. Pedidos já autorizados têm o aprovado preenchido a partir da saída existente, sem nova baixa.


### Saldo, identificação e navegação

O catálogo mostra o saldo disponível e bloqueia a adição de materiais com saldo zero. A API confere novamente o estoque na criação, mantendo bloqueios compartilhados de leitura até gravar o pedido, sem reservar ou baixar o estoque. Materiais solicitados anteriormente podem ficar indisponíveis; nesse caso, o envio informa que devem ser removidos.

O formulário permite informar o nome do solicitante (obrigatório na interface), gravado separadamente da conta autenticada e exibido na lista, no detalhe, no PDF e nos dados salvos. Contas compartilhadas começam com o nome em branco.

Ao mudar de página, os cartões anteriores permanecem visíveis durante o carregamento, os botões de navegação ficam temporariamente bloqueados e o catálogo retorna ao início com rolagem suave. A preferência de movimento reduzido é respeitada.


O catálogo de solicitação começa sem materiais. Digite o nome ou código para pesquisar. Ao mudar a busca, resultados anteriores são ocultados imediatamente; ao limpar, volta a orientação para pesquisar. A conservação dos cartões durante carregamento é usada somente ao navegar entre páginas da mesma pesquisa.
