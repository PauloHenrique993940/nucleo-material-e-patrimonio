# Manual completo do projeto

Núcleo de Material e Patrimônio

Manual de uso, administração e manutenção técnica. Edição de 23/10/2026. Baseado nos arquivos locais do projeto, versão declarada 1.0.0. Os exemplos são ilustrativos e não representam dados reais. A publicação pode estar em uma revisão diferente do código analisado.

## Como surgiu e como este manual deve ser usado

A finalidade observada no projeto é reunir o controle de almoxarifado e patrimônio em um portal: identificar materiais, saber o saldo disponível, registrar quem recebeu ou distribuiu itens e localizar bens por setor e responsável. Essa motivação é uma interpretação das funcionalidades e dos documentos do repositório. Não foram encontrados relato formal dos idealizadores, data anterior de concepção ou identificação documental de uma instituição solicitante; esses dados não devem ser apresentados como fatos.

O histórico Git disponível começa em 06/10/2026, com a configuração do sistema para Vercel e Neon. Essa é a primeira evidência versionada disponível, e não uma prova da data em que a ideia nasceu. Na mesma data, o histórico registra melhorias de interface, exclusões, validade, documentos e arquitetura. Em 09/10/2026, aparecem QR Code para materiais e atualização automática dos gráficos. Em 21/10/2026, constam personalização de fontes e cores, melhorias de login e segurança, editor de documentos, exportações Excel e a central de inventário, reposição e validades. A evolução registrada amplia o controle básico para apoiar conferência física, identificação dos itens e planejamento da reposição.

Para aprender a operar, leia os capítulos 3 a 19 e reproduza o exemplo do capítulo 31 em ambiente de treinamento. Para instalar ou manter, consulte os capítulos 20 a 30. A matriz de perfis explica quais ações cada conta pode realizar. O capítulo 32 reúne os limites atuais; o capítulo 33 identifica as fontes. Os procedimentos refletem o código local consultado e podem diferir de uma publicação anterior.

### Início rápido para a primeira operação

1. Obtenha sua conta com o administrador e entre com e-mail ou matrícula.
2. Confira seu perfil. Se precisar preparar fornecedores e setores, solicite a atuação do administrador.
3. Consulte os cadastros existentes para evitar duplicidade; prepare a categoria do material.
4. Cadastre um material com código, nome, unidade, limites e localização. Utilize saldo inicial somente se tiver uma contagem conferida e o campo estiver disponível no formulário.
5. Registre o recebimento em Entrada e confira o saldo e o histórico.
6. Registre a entrega ao setor em Saída e confira destinatário, quantidade e novo saldo.
7. Caso encontre erro, peça a um gestor ou administrador que avalie o estorno. Verifique o resultado antes de lançar novamente.
8. Emita o relatório disponível para seu perfil e, quando necessário, gere o documento administrativo correspondente.

Se a finalidade for cadastrar um equipamento individual, utilize Patrimônio e um tombamento único; a movimentação entre setores é feita por transferência patrimonial.

## 1. Apresentação e finalidade

O Núcleo de Material e Patrimônio é um portal administrativo para controlar materiais de consumo, recebimentos, distribuição aos setores e bens patrimoniais. O sistema reúne cadastro, saldo disponível, movimentações, responsáveis, relatórios e auditoria em uma aplicação acessada pelo navegador.

Materiais representam itens controlados por quantidade, como papel e suprimentos. Patrimônios representam bens individualizados por tombamento, como computadores e mobiliário. Uma saída de material reduz uma quantidade; uma transferência patrimonial muda a vinculação de um bem a um setor e responsável.

Este manual atende operadores de almoxarifado, gestores, usuários de consulta, administradores e equipe técnica. Os capítulos iniciais explicam o uso cotidiano; os capítulos finais detalham arquitetura, API, instalação e manutenção.

## 2. Visão geral do funcionamento

O usuário entra com e-mail ou matrícula e senha. A interface apresenta os menus permitidos pelo perfil. Ao salvar um cadastro ou confirmar uma operação, o navegador envia uma requisição à API. A API verifica a sessão, as permissões e os dados; em seguida, consulta ou grava no PostgreSQL por meio do Prisma.

Fluxo principal: Navegador > Interface React > API Express > Validação e autorização > Prisma > PostgreSQL. Na resposta, os dados percorrem o caminho inverso e atualizam a tela. PDF e Excel são produzidos no navegador a partir das informações consultadas.

Em uma movimentação, saldo, lançamento e auditoria são gravados na mesma transação. Se uma etapa falhar, a operação é cancelada. Um bloqueio no registro do material organiza solicitações simultâneas e evita que duas saídas consumam o mesmo saldo disponível.

O sistema depende de conexão com a API para consultar e gravar dados. Alguns dados de preferência e rascunhos de contagem ficam no navegador. Eles não constituem sincronização offline do banco.

## 3. Perfis e permissões

| Operação | Administrador | Gestor | Operador | Consulta |
| --- | --- | --- | --- | --- |
| Consultar dashboard e cadastros comuns | Sim | Sim | Sim | Sim |
| Cadastrar/editar materiais e categorias | Sim | Sim | Sim | Não |
| Registrar entrada e saída | Sim | Sim | Sim | Não |
| Estornar movimentações | Sim | Sim | Não | Não |
| Cadastrar/transferir patrimônio | Sim | Sim | Não | Não |
| Gravar fornecedores e setores | Sim | Não | Não | Não |
| Acessar relatórios | Sim | Sim | Não | Sim |
| Gerenciar usuários e auditoria | Sim | Não | Não | Não |
| Excluir materiais e categorias | Sim | Não | Não | Não |
| Cadastrar/editar equipe em Quem somos | Sim | Sim | Não | Não |

Os nomes internos são ADMIN, MANAGER, OPERATOR e VIEWER. A API verifica as permissões em cada operação protegida. A disponibilidade de botões também depende do perfil. Um usuário pode conseguir consultar um cadastro sem ter autorização para alterá-lo.

## 4. Acesso, senha e sessão

1. Abra o endereço fornecido pela administração. O README registra https://nucleo-material-e-patrimonio.vercel.app como ambiente publicado; sua disponibilidade não foi verificada para esta edição.
2. Informe e-mail ou matrícula e senha. Após a autenticação, confira seu nome e perfil na interface.
3. Use o menu lateral para acessar os módulos. Em telas pequenas, abra o menu pelo botão correspondente.
4. Ao concluir o trabalho, utilize Sair, especialmente em computadores compartilhados.

O token de acesso expira em oito horas. Não há refresh token; após expiração, é necessário entrar novamente. O logout revoga todas as sessões da conta. Inativação, exclusão, alterações de permissão e mudanças de senha também podem invalidar o acesso.

Para recuperar a senha, use a opção de recuperação na tela de login e informe o e-mail. O envio depende de SMTP configurado. O link é de uso único e expira em 30 minutos. A resposta de solicitação é genérica para não revelar se uma conta existe.

Em Configurações, a alteração de senha exige a senha atual. A nova senha deve ter pelo menos 12 caracteres, até 72 caracteres e até 72 bytes em UTF-8. Letras acentuadas podem ocupar mais de um byte. Após a troca, faça novo login.

## 5. Navegação e recursos comuns

O menu reúne Dashboard, Materiais, Central de estoque, Entrada, Saída, Movimentações, Patrimônio, Categorias, Fornecedores, Setores, Relatórios, Usuários, Auditoria, Configurações e Quem somos. A lista visível depende do perfil.

A busca global, no cabeçalho, começa com pelo menos dois caracteres e procura materiais, bens, fornecedores e setores. Os resultados têm limite de oito itens por recurso. Para uma busca detalhada, abra a listagem correspondente e aplique seus filtros.

O botão de atualização consulta novamente os dados ativos na tela. O seletor de tema alterna claro e escuro. O sino reúne alertas de materiais ativos com saldo menor ou igual ao mínimo, incluindo zero. As mensagens de confirmação e erro orientam o resultado das operações.

Campos obrigatórios devem ser preenchidos antes do envio. Leia a confirmação de operações que alteram o estoque. Quando houver erro, confira a mensagem antes de reenviar; se a conexão cair durante a confirmação, consulte o histórico para verificar se o lançamento foi concluído.

## 6. Dashboard e interpretação dos indicadores

O dashboard apresenta oito indicadores: materiais cadastrados, itens em estoque, estoque baixo, sem estoque, entradas no mês, saídas no mês, valor do estoque e bens patrimoniais. As consultas são atualizadas a cada 30 segundos enquanto o painel está ativo.

| Gráfico | Leitura |
| --- | --- |
| Entradas e saídas | Quantidades mensais movimentadas nos últimos 12 meses |
| Materiais por categoria | Distribuição dos cadastros ativos entre categorias |
| Mais movimentados | Materiais com maior quantidade movimentada no período |
| Evolução do estoque | Saldo agregado reconstruído pelo livro de movimentações |

Materiais inativos não entram nos indicadores atuais. O histórico de evolução considera o livro completo. Entradas e saídas mensais usam a data operacional; a evolução do saldo usa a data de criação do lançamento. Um lançamento retroativo pode, portanto, aparecer em referências temporais diferentes nos gráficos.

O valor do estoque reflete saldo e preço unitário cadastrado. Não deve ser interpretado como demonstração contábil com depreciação, custo médio ou avaliação por lotes. Quantidades agregadas também podem somar unidades de medida distintas; consulte o detalhamento por material para decisões operacionais.

## 7. Cadastros de apoio

Prepare categorias, setores e fornecedores antes dos lançamentos. Categorias agrupam materiais e bens. Setores representam unidades que recebem materiais ou mantêm patrimônio. Fornecedores identificam a origem dos itens.

| Cadastro | Principais informações |
| --- | --- |
| Categoria | Nome, descrição e situação ativa |
| Fornecedor | Nome, CNPJ de 14 dígitos, nome fantasia, telefone, e-mail, endereço, responsável e observações |
| Setor | Nome, sigla, responsável, telefone, e-mail e situação ativa |

Administrador gerencia fornecedores e setores; administrador, gestor e operador podem gravar categorias. Para evitar novas utilizações de um cadastro sem perder referências, avalie a inativação disponível no formulário.

A exclusão de categoria é administrativa. Se houver materiais ou bens vinculados, selecione outra categoria ativa para receber esses registros. A transferência de vínculos e a exclusão ocorrem juntas. A categoria de destino deve ser diferente da removida.

Nos detalhes de fornecedores e setores, consulte os históricos disponíveis para localizar recebimentos e distribuições. Não crie vários cadastros para contornar uma restrição de unicidade: procure primeiro o registro existente.

## 8. Materiais: cadastro e consulta

1. Acesse Materiais e abra o formulário de inclusão.
2. Preencha código, nome, descrição, categoria e unidade para manter o cadastro claro e pesquisável.
3. Defina estoque mínimo e máximo, preço unitário, fornecedor, localização e prateleira, conforme aplicável.
4. Informe código de barras, validade e observações quando existirem.
5. Se utilizar saldo inicial, confira a quantidade antes de salvar. Consulte o cadastro e o movimento gerado após a confirmação.

O código deve ser único. Código de barras também possui unicidade quando informado. O máximo deve ser maior ou igual ao mínimo, ambos não negativos. Quantidades são inteiras; para fracionamento, é necessário definir uma unidade de controle compatível com essa regra.

No código atual, código, nome e categoria podem ser omitidos na API: são gerados código MAT-UUID, nome derivado do código e categoria Sem categoria. A unidade padrão é UN. Para uso administrativo, preencher os dados descritivos facilita consultas, relatórios e identificação física.

O cadastro atual aceita initialBalance, inteiro não negativo, com padrão zero. Um valor positivo cria uma entrada de saldo inicial e auditoria dentro da mesma transação do cadastro. Depois disso, a edição comum não altera diretamente a quantidade: use entradas, saídas e estornos.

Na listagem, pesquise por texto e aplique filtros de categoria, fornecedor, situação ativa, estoque e validade. A tela de materiais carrega 15 registros por página; busca, filtros, ordenação e totalização são executados no PostgreSQL antes da paginação. Confira os filtros quando um item parecer ausente.

### 8.1. Situação do estoque

| Situação | Regra |
| --- | --- |
| Sem estoque | Quantidade igual a zero |
| Crítico | Saldo positivo até o mínimo e até o maior entre 1 e a parte inteira de 25% do mínimo |
| Baixo | Saldo positivo até o mínimo, fora da faixa crítica |
| Normal | Saldo acima do mínimo |

Exemplo: com mínimo 20, saldos de 1 a 5 são críticos; de 6 a 20 são baixos; acima de 20 são normais; zero é sem estoque. O estoque máximo é referência de planejamento, não garantia de bloqueio de recebimentos acima desse valor.

### 8.2. Validade

A validade é opcional e pertence ao cadastro do material. A classificação usa o dia em America/Sao_Paulo: vencido antes de hoje; próximo do vencimento de hoje até 30 dias inclusive; válido acima de 30 dias; sem validade quando a data não existe.

Não há controle separado por lote. Um material vencido recebe indicação, mas o vencimento não bloqueia automaticamente a movimentação. Quando houver lotes com datas diferentes, a equipe deve definir um procedimento operacional adequado ao limite atual do sistema.

## 9. Registrar entrada de material

1. Abra Entrada e selecione o material, digitando código, usando leitor ou escolhendo na lista.
2. Informe quantidade inteira positiva e data da operação quando aplicável.
3. Preencha fornecedor, nota fiscal, número do processo, preço unitário do lançamento, responsável pelo recebimento e observações disponíveis.
4. Envie o formulário, revise a confirmação e confirme a movimentação.
5. Verifique a mensagem de sucesso, o novo saldo e o histórico em Movimentações.

Exemplo ilustrativo: saldo anterior 10, entrada 30, saldo posterior 40. A pessoa informada como recebedora é um dado operacional; a autoria do lançamento é sempre a conta autenticada.

O preço informado na entrada fica registrado no lançamento. Não presuma que ele implemente automaticamente custo médio ou substitua o preço cadastrado: confira o cadastro ao administrar o valor de referência do material.

## 10. Registrar saída de material

1. Abra Saída e localize o material por código, código de barras, QR Code ou lista.
2. Confira o saldo atual e informe quantidade positiva e data.
3. Selecione o setor solicitante e preencha responsáveis pela retirada e entrega.
4. Informe número da solicitação, finalidade e observações quando existirem.
5. Revise a confirmação e conclua. Confira o saldo e o lançamento no histórico.

Exemplo ilustrativo: saldo anterior 40, saída 7, saldo posterior 33. Uma tentativa de retirar 41 unidades quando há 40 é recusada. A interface faz uma conferência inicial e a API verifica novamente dentro da transação, protegendo contra alterações simultâneas.

O custo unitário da saída é o valor cadastrado no material no momento da operação. O usuário autenticado é registrado como operador, independentemente dos nomes preenchidos nos campos de retirada e entrega.

## 11. Movimentações e estorno

A tela Movimentações permite conferir entradas, saídas e correções. Utilize os filtros de período, tipo, material, categoria, setor, fornecedor e responsável disponíveis no fluxo. O registro mantém quantidade, saldo anterior, saldo posterior, datas e autoria.

Para corrigir um lançamento, administrador ou gestor deve localizar a operação, acionar o estorno e informar um motivo com pelo menos cinco caracteres. O sistema gera outra movimentação de tipo inverso e a vincula à original. Não há edição ou exclusão comum de movimento.

Uma entrada de 10 unidades é corrigida por uma saída de estorno de 10. Uma saída de 4 é corrigida por uma entrada de estorno de 4. A operação original permanece identificada. Só é permitido um estorno por original, e um estorno não pode ser estornado.

O estorno de entrada exige saldo suficiente. Se parte do recebimento já tiver sido consumida, investigue os lançamentos relacionados antes de realizar qualquer ajuste. Para registrar dados corretos após um erro, confira o resultado do estorno e faça o lançamento adequado conforme o procedimento do setor.

## 12. Central de estoque: contagem, reposição e validades

A Central de estoque reúne apoio à contagem física, planejamento de reposição e consulta de validades. Utilize filtros para restringir os materiais analisados e confira os resultados antes de exportar.

Na contagem, registre a quantidade encontrada. O rascunho guarda a contagem, o saldo esperado no momento e a data. A divergência é quantidade contada menos saldo esperado. Exemplo: esperado 15, contado 12, divergência -3.

Se o saldo atual mudar depois da contagem, o sistema sinaliza que a referência ficou desatualizada. Faça nova conferência antes de decidir um ajuste. Os rascunhos ficam no armazenamento local do navegador, separados por usuário. Podem ser perdidos ao limpar os dados do navegador ou trocar de computador; não alteram saldo e não equivalem a inventário homologado.

O planejamento considera materiais ativos com quantidade menor ou igual ao mínimo. O alvo é o maior valor entre máximo cadastrado e mínimo + 1. A sugestão é alvo menos saldo, limitada a zero; o custo estimado é sugestão multiplicada pelo preço unitário cadastrado, arredondado para centavos.

Exemplo: mínimo 10, máximo 50, saldo 8 e preço R$ 2,00 geram sugestão de 42 unidades e R$ 84,00. Material acima do mínimo não recebe reposição sugerida por essa regra. A sugestão não cria pedido de compra nem registra entrada.

A exportação Excel pode reunir inventário, reposição e validades em três abas. Abrange os registros filtrados, além da página visível. Confira o conjunto selecionado e proteja arquivos que contenham informações administrativas.

## 13. Patrimônio e transferências

Cadastre bens com tombamento único, nome, descrição, categoria, marca, modelo, número de série, aquisição, valor, condição, localização, setor, responsável e dados complementares disponíveis. Administrador e gestor podem cadastrar e alterar patrimônio.

| Estado interno | Significado |
| --- | --- |
| IN_USE | Em uso |
| AVAILABLE | Disponível |
| MAINTENANCE | Em manutenção |
| TRANSFERRED | Transferido |
| DISPOSED | Baixado |

Para mudar o setor, use a transferência patrimonial. Informe destino, responsável e observações; dados complementares de matrícula e telefone podem acompanhar o responsável. Origem e destino devem ser diferentes, o setor de destino deve estar ativo e o bem não pode estar baixado.

A transferência cria histórico com origem, destino, data, usuário e responsável; atualiza a vinculação do bem e sua situação para TRANSFERRED. A edição comum do cadastro não pode trocar o setor. Consulte o histórico do bem para acompanhar a movimentação patrimonial.

O valor patrimonial é um dado de cadastro. O modelo atual não implementa cálculo automático de depreciação ou integração contábil.

## 14. Etiquetas, QR Code e leitura

O projeto dispõe de geração de códigos de barras CODE128 e etiquetas QR Code. Utilize os recursos de etiqueta do material para imprimir ou baixar a imagem. O editor de etiqueta permite ajustes conforme as opções da interface.

O QR Code contém uma fotografia dos dados do cadastro: identificador, código, nome, descrição, quantidade, unidade, limites, localização, preço, validade e informações complementares. A quantidade impressa corresponde ao momento de geração. Ao ler a etiqueta em Entrada ou Saída, o sistema identifica o cadastro e usa os dados atuais consultados no sistema; o servidor valida o saldo novamente.

Um QR não vence por prazo, mas pode apontar para material inativo ou removido. Textos muito extensos podem exceder sua capacidade. Como a etiqueta incorpora dados administrativos, avalie o conteúdo antes de afixá-la em locais de acesso público.

Para câmera, abra o portal por HTTPS ou localhost, autorize a câmera e aponte para a etiqueta. A implementação atual usa @zxing/browser, com preferência pela câmera traseira. Não depende exclusivamente da API nativa BarcodeDetector mencionada em documentação anterior.

Leitores USB que funcionam como teclado podem preencher o campo de código e enviar Enter. Também é possível digitar e clicar em Localizar. Se o material não for encontrado, confira código, situação ativa e qualidade da etiqueta.

## 15. Relatórios e exportações

Administrador, gestor e consulta acessam Relatórios. Escolha o tipo, preencha o período quando aplicável, gere o resultado e confira a tabela. Utilize PDF, Excel ou impressão conforme a finalidade. A emissão é registrada na auditoria.

| Relatório | Finalidade |
| --- | --- |
| Estoque atual | Cadastros e saldos atuais |
| Abaixo do estoque mínimo | Materiais na faixa de reposição |
| Materiais sem estoque | Itens com quantidade zero |
| Entradas | Recebimentos no período |
| Saídas | Distribuições no período |
| Movimentações | Livro de operações, incluindo estornos identificados |
| Consumo por setor | Distribuição efetiva por unidade |
| Consumo por período | Consumo no intervalo informado |
| Materiais mais utilizados | Classificação por consumo |
| Fornecedores | Cadastro atual de fornecedores |
| Patrimônios | Bens, com período relacionado à aquisição |
| Histórico patrimonial | Transferências no período |

Estoque e fornecedores representam o estado atual; selecionar um período não reconstrói inventário antigo. Movimentações e transferências usam sua data operacional. Bens são filtrados pela aquisição quando o período se aplica.

O consumo considera saídas efetivas e desconta estornos de saída no período. Estornos de entrada não representam consumo. Códigos distinguem materiais com nomes iguais. A leitura de números exige atenção ao período escolhido, especialmente quando o lançamento e seu estorno caem em intervalos diferentes.

PDF e XLSX são gerados no navegador por jsPDF/AutoTable e ExcelJS. Exportações extensas podem consumir memória e tempo. Há também recursos de Excel com múltiplos relatórios e abas por categoria.

## 16. Documentos administrativos e editor

A biblioteca disponibiliza modelos de requisição, entrega, responsabilidade, transferência e inventário. Escolha o modelo, preencha identificação, itens, datas, responsáveis e campos de assinatura e gere o PDF. Revise o documento antes de utilizá-lo no procedimento administrativo.

O editor de documentos oferece formatação e exportação. Ele auxilia a elaboração do arquivo, mas não substitui os módulos transacionais. Gerar um termo de transferência não transfere o bem no banco; gerar uma entrega não registra uma saída. Execute também a operação correspondente quando houver alteração real de estoque ou patrimônio.

Campos de assinatura em PDF são espaços de formalização; não representam, por si só, assinatura digital certificada ou aprovação eletrônica no sistema.

## 17. Usuários, perfil e equipe

Administrador cadastra usuários com nome, e-mail, matrícula, senha e perfil. Dados complementares incluem telefone, cargo, setor, foto e observações. E-mail e matrícula são únicos. Conceda o perfil compatível com as atividades de cada pessoa e revise contas ativas periodicamente.

Na edição administrativa, mudanças de perfil e situação invalidam sessões conforme as regras do backend. A exclusão de outro usuário é lógica: inativa a conta, define deletedAt, revoga sessões e preserva autoria nos históricos. E-mail e matrícula permanecem reservados. O administrador não pode excluir a própria conta.

Em Configurações, Meu perfil permite atualizar os dados pessoais previstos no formulário. A foto aceita JPG, PNG ou WebP de até 5 MB no navegador; é convertida em JPEG 192 x 192 e enviada como data URL limitada a 60.000 caracteres. A API valida o formato JPEG e rejeita conteúdo incompatível.

Quem somos apresenta a equipe. Administrador e gestor podem cadastrar ou editar servidores com nome e cargo obrigatórios, além de matrícula, setor, telefone, e-mail, apresentação e foto. Matrícula, quando informada, é única. Esse diretório não cria conta de login nem modifica permissões de usuários.

## 18. Auditoria e exclusões administrativas

A auditoria registra operações com usuário, tipo, identificador do registro, IP quando disponível e data. Inclui eventos como login, cadastros, alterações, movimentações, transferências, senhas e emissão de relatórios. A consulta é exclusiva do administrador e retorna até mil registros mais recentes.

Na remoção de material com preservação, o cadastro é inativado e marcado com deletedAt; o histórico permanece e o código continua reservado. Na exclusão definitiva, o administrador precisa confirmar o código; o material e suas movimentações são apagados na mesma transação. A operação de exclusão é registrada em auditoria.

O código atual também permite ao administrador excluir um registro de auditoria com confirmação EXCLUIR ou limpar toda a auditoria com LIMPAR AUDITORIA. Há exceção transacional específica no banco para essas ações. Portanto, a auditoria tem proteção contra alterações comuns, mas não é imutável diante dessas funções administrativas.

A exclusão definitiva de movimentos muda a base de relatórios e da reconstrução histórica. A limpeza de auditoria elimina evidências disponíveis no sistema. Utilize as confirmações somente após avaliar o efeito e o procedimento de retenção adotado pela organização.

## 19. Alertas e rotina recomendada

Os alertas de estoque incluem materiais ativos, não removidos, com saldo até o mínimo. O sino mostra saldo, unidade e limite e permite abrir o cadastro correspondente. Os dados são consultados a cada 15 segundos enquanto a tela está ativa, ao retomar o foco e após alterações.

Há avisos ao entrar, quando um novo item passa à faixa baixa e quando um item baixo esgota. Avisos iguais não se repetem a cada consulta. Depois de uma reposição acima do mínimo, uma nova queda pode gerar outro aviso. Não há envio automático de alertas por e-mail ou WhatsApp.

Rotina de abertura: entrar, verificar alertas, conferir prioridades de reposição e consultar validades. Durante o expediente: registrar recebimentos e distribuições na data correta, conferindo responsáveis e documentos. No fechamento: revisar movimentos, investigar divergências e emitir relatórios necessários. Em períodos definidos pelo setor: realizar contagem física e revisar cadastros, limites e acessos.

## 20. Tecnologias e responsabilidades

As versões abaixo refletem as declarações dos package.json consultados. Faixas com ^ permitem atualizações compatíveis; o package-lock.json determina a resolução exata de uma instalação.

Na prática, React monta as telas e TypeScript ajuda a detectar incompatibilidades durante o desenvolvimento. Vite inicia o ambiente local e prepara os arquivos da interface para publicação. React Router liga cada endereço à tela correspondente, enquanto TanStack Query consulta a API e atualiza os resultados após alterações. React Hook Form administra os formulários e Zod verifica os formatos e regras de entrada.

No servidor, Node.js executa o código e Express organiza os endpoints HTTP. Prisma traduz as operações da aplicação para o modelo relacional do PostgreSQL; migrations registram a evolução dessa estrutura. JWT identifica a sessão nas requisições e bcrypt protege as senhas por hash. O token não substitui a autorização: o backend verifica também a conta e o perfil atual.

jsPDF e AutoTable montam os documentos PDF; ExcelJS prepara planilhas; Recharts desenha gráficos. JsBarcode e qrcode geram identificadores visuais, e ZXing os lê pela câmera. Esses recursos conectam a consulta digital à identificação física dos materiais. Docker Compose prepara o banco de desenvolvimento; a configuração de produção utiliza Vercel para interface/API e Neon para PostgreSQL. SMTP é um serviço configurável para recuperar senhas.

| Tecnologia | Papel no projeto |
| --- | --- |
| React 19 e React DOM | Componentes, estado e renderização da interface |
| TypeScript 5.9 | Tipagem estática no frontend e backend |
| Vite 7.3.6 | Desenvolvimento e build do frontend |
| React Router 7 | Navegação da aplicação de página única |
| TanStack Query 5 | Consultas, cache e invalidação após alterações |
| React Hook Form 7 e Zod 3 | Formulários e validação de dados |
| Tailwind CSS 4 e CSS do projeto | Estilos, responsividade e aparência |
| Recharts 3 e Lucide React | Gráficos e ícones |
| jsPDF 4 e AutoTable 5 | Geração de PDFs e tabelas |
| ExcelJS 4 | Planilhas XLSX e múltiplas abas |
| JsBarcode 3, qrcode 1 e ZXing Browser | Barras, QR Code e leitura por câmera |
| DOMPurify 3 | Sanitização de conteúdo HTML nos recursos do editor |
| Node.js e Express 5 | Execução da API HTTP |
| Prisma 6.19 e PostgreSQL | Mapeamento relacional, consultas e persistência |
| jsonwebtoken 9 e bcryptjs 3 | Token assinado e hash de senha |
| Helmet, CORS e express-rate-limit | Cabeçalhos, origem permitida e limites de requisição |
| Nodemailer 10 | Envio de recuperação por SMTP |
| Swagger UI e OpenAPI | Documentação interativa dos endpoints |
| Vitest, Supertest e Playwright | Testes unitários, integração e navegador |
| ESLint e Prettier | Análise estática e padronização |
| npm workspaces e concurrently | Organização do monorepo e processos locais |
| Docker Compose, Vercel e Neon | Banco local e configuração de hospedagem |

## 21. Estrutura e arquitetura técnica

| Caminho | Conteúdo |
| --- | --- |
| frontend/src/pages | Telas dos módulos |
| frontend/src/components | Formulários, modais, etiquetas e documentos |
| frontend/src/contexts | Sessão, tema e notificações |
| frontend/src/layouts | Menu, cabeçalho e estrutura comum |
| frontend/src/schemas | Definições dos formulários de cadastro |
| frontend/src/services | Cliente HTTP que inclui Bearer token |
| frontend/src/utils | Formatação, validade, QR e exportações |
| backend/src/routes | Endpoints por domínio |
| backend/src/controllers | Fluxo de autenticação |
| backend/src/middlewares | Autorização e tratamento de erros |
| backend/src/schemas | Validação das requisições |
| backend/src/services | Regras transacionais de movimentação |
| backend/src/repositories | Cliente Prisma e consultas de materiais |
| backend/prisma | Modelo, migrations e seed |
| api/index.js | Entrada Express como função na Vercel |
| scripts | Setup, migrations, testes, importações e backup |
| docs | Documentação de uso e técnica |

Entities reutiliza uma página de cadastros com campos definidos por recurso. As páginas principais são carregadas sob demanda por React.lazy. TanStack Query mantém os resultados e invalida consultas após alterações, permitindo atualizar materiais, dashboard e movimentos.

Localmente, Vite atende na porta 5173 e encaminha /api ao Express na porta 3001. Em produção, a configuração entrega frontend/dist e reescreve /api para api/index.js. As demais rotas da interface retornam index.html para resolução pelo React Router.

## 22. Modelo de dados e integridade

| Entidade | Finalidade e relações |
| --- | --- |
| Role | Define perfil associado aos usuários |
| User | Identidade, hash de senha, situação e versão de sessão |
| Category | Classifica materiais e bens |
| Supplier | Fornecedor ligado a materiais e recebimentos |
| Department | Setor ligado a usuários, saídas e patrimônio |
| Material | Código, saldo, limites, preço, validade e localização |
| StockMovement | Material, tipo, quantidade, saldos, datas, usuário e estorno |
| Patrimony | Tombamento, aquisição, valor, setor e responsável |
| PatrimonyTransfer | Bem, origem, destino, usuário e data |
| AuditLog | Operação, usuário, identificador, IP e data |
| PasswordReset | Hash do token de recuperação, prazo e utilização |
| TeamMember | Diretório institucional independente das contas |

Os identificadores usam UUID. Quantidades são Int e valores monetários usam Decimal(14,2). A API recebe dinheiro como número não negativo e pode devolver Decimal serializado como string. Integrações devem converter e formatar os valores de maneira explícita.

Restrições únicas protegem códigos, códigos de barras, tombamentos, e-mails e matrículas conforme o modelo. Chaves estrangeiras mantêm vínculos entre registros. StockMovement guarda previousBalance e currentBalance; reversalOfId permite vincular um único estorno ao original.

O serviço de estoque utiliza SELECT FOR UPDATE dentro da transação. Triggers e restrições do banco protegem saldos e históricos. As exclusões administrativas descritas neste manual usam exceções delimitadas por configuração transacional; não equivalem a liberação geral de alteração dos registros históricos.

AuditLog.recordId é um identificador textual, sem chave estrangeira genérica. Assim, a auditoria pode continuar identificando uma exclusão mesmo quando o objeto já não existe.

## 23. API REST para manutenção e integração

Base local: http://localhost:3001/api. Envie JSON e, após login, Authorization: Bearer <token>. Swagger: /api/docs. Documento OpenAPI: /api/openapi.json. Saúde: /api/health, com verificação de conexão ao banco.

| Método e rota relativos a /api | Finalidade |
| --- | --- |
| POST /auth/login | Login com login e password; retorna token e user |
| GET /auth/me | Conta autenticada |
| PUT /auth/profile | Atualização do próprio perfil |
| POST /auth/logout | Revogação das sessões |
| POST /auth/forgot-password | Solicitação de recuperação |
| POST /auth/reset-password | Redefinição com token de uso único |
| POST /auth/change-password | Troca com senha atual |
| GET/POST /materials; PUT/DELETE /materials/:id | Consulta e manutenção de materiais |
| GET/POST /categories; PUT/DELETE /categories/:id | Categorias, com remanejamento na exclusão |
| GET/POST /suppliers e /departments | Consulta e inclusão de cadastros de apoio |
| PUT /suppliers/:id e /departments/:id | Atualização dos cadastros de apoio |
| GET/POST /assets; PUT /assets/:id | Cadastro patrimonial |
| POST /assets/:id/transfer; GET /transfers | Transferência e histórico geral |
| GET/POST /movements | Consulta e registro de entradas/saídas |
| POST /movements/:id/reverse | Correção por operação inversa |
| GET /dashboard; GET /alerts; GET /search | Indicadores, alertas e busca |
| GET /reports/:kind | Dados dos doze tipos de relatório |
| GET/POST /users; PUT/DELETE /users/:id | Administração de contas |
| GET /audit; DELETE /audit ou /audit/:id | Consulta e remoção administrativa da auditoria |
| GET/POST /team; PUT /team/:id | Diretório de equipe |

Históricos específicos: GET /suppliers/:id/history, /departments/:id/history e /assets/:id/history. A autorização continua obrigatória conforme o recurso e o método.

GET /materials aceita q, categoryId, supplierId, active, stock, expiry, sort, order, page e pageSize. Com page retorna rows, total, page e pageSize; sem page retorna uma lista. pageSize é limitado a 100. A busca paginada abrange descrição, localização, prateleira, observações, unidade, categoria e fornecedor, além da identificação.

GET /movements oferece filtros from, to, type, materialId, categoryId, departmentId, supplierId, userId e paginação. Datas de integração devem seguir os formatos esperados pelo schema; o campo de validade usa YYYY-MM-DD e as datas de operação usam ISO.

### 23.1. Exemplos de requisição

```json
POST /api/auth/login
{ "login": "matricula-ou-email", "password": "senha-da-conta" }
```

```json
POST /api/movements
{
  "materialId": "UUID-DO-MATERIAL",
  "type": "OUT",
  "quantity": 2,
  "date": "2026-10-22T12:00:00.000Z",
  "departmentId": "UUID-DO-SETOR",
  "receiver": "Responsável pela retirada",
  "deliverer": "Responsável pela entrega",
  "requestNumber": "SOL-001",
  "purpose": "Uso administrativo",
  "notes": "Exemplo ilustrativo"
}
```

Substitua os marcadores por UUIDs reais de cadastros ativos. Para entrada, utilize IN e os campos supplierId, invoice, process, unitPrice e receiver conforme necessário. O campo userId não deve ser escolhido pelo cliente; a autoria vem da sessão.

### 23.2. Erros e tratamento

| Código | Interpretação e ação |
| --- | --- |
| 400 | Dados inválidos: conferir campos e formato |
| 401 | Sessão ausente, expirada ou revogada: entrar novamente |
| 403 | Perfil sem autorização: encaminhar ao responsável habilitado |
| 404 | Registro não encontrado: atualizar e verificar identificador |
| 409 | Conflito, duplicidade, vínculo ou saldo insuficiente: conferir regra |
| 429 | Limite de requisições: aguardar o intervalo aplicável |
| 500 | Falha interna: registrar contexto e consultar logs técnicos |

O formato de erro é um objeto com message em português. Erros internos não devem expor senha, segredo ou stack trace ao navegador.

## 24. Instalação e execução local

Requisitos documentados: Node.js 22.12 ou superior, npm e Docker Desktop com containers Linux; um PostgreSQL externo pode substituir o container. Execute os comandos abaixo na raiz do repositório. No PowerShell, npm.cmd e npx.cmd evitam bloqueios de scripts .ps1.

```powershell
npm.cmd install
npm.cmd run setup
docker compose up -d db
npm.cmd run db:generate -w backend
npm.cmd run db:deploy
npm.cmd run db:seed
npm.cmd run dev
```

O setup cria backend/.env com segredo JWT e senha administrativa aleatórios, preservando arquivo já existente. O seed usa o banco configurado: confirme que a conexão é a desejada antes de executá-lo. Ele é idempotente e não redefine senhas existentes. SEED_DEMO_DATA=false permite preparar perfis e administrador sem cadastros demonstrativos.

Acesse frontend em http://localhost:5173, API em http://localhost:3001/api e Swagger em http://localhost:3001/api/docs. A conta inicial documentada é admin@nucleo.local ou matrícula 0001, salvo personalização no ambiente. Consulte SEED_ADMIN_PASSWORD no arquivo local; nenhuma senha real é incluída neste manual.

O Compose publica PostgreSQL apenas em 127.0.0.1:15432 por padrão. Credenciais padrão do container são de desenvolvimento. Para banco externo, ajuste DATABASE_URL e use o processo de conexão e backup correspondente.

Para encerrar o desenvolvimento, interrompa os processos no terminal. Parar o container não é o mesmo que apagar o volume; não remova volumes com dados que precisem ser preservados.

## 25. Variáveis de ambiente

backend/.env concentra configuração privada da API. frontend/.env contém apenas configuração pública. Valores VITE_* podem aparecer no código entregue ao navegador; nunca coloque neles credenciais do banco, senha SMTP ou JWT_SECRET.

| Variável | Uso |
| --- | --- |
| DATABASE_URL | Conexão PostgreSQL usada pelo Prisma |
| DIRECT_URL | Conexão opcional para migrations pelo script da raiz |
| JWT_SECRET | Segredo de assinatura, pelo menos 32 caracteres |
| FRONTEND_URL | Origem CORS e base de links de recuperação |
| PORT | Porta da API, padrão 3001 |
| SEED_ADMIN_EMAIL | E-mail administrativo inicial |
| SEED_ADMIN_PASSWORD | Senha inicial, com mínimo de 12 caracteres |
| SEED_DEMO_DATA | false evita dados demonstrativos |
| TEST_DATABASE_URL | Banco isolado de integração e E2E |
| SMTP_HOST e SMTP_FROM | Host e remetente de recuperação |
| SMTP_PORT e SMTP_SECURE | Porta e TLS direto, quando aplicável |
| SMTP_USER e SMTP_PASSWORD | Credenciais do servidor de e-mail |
| VITE_API_URL | Base pública da API; padrão /api |
| POSTGRES_PASSWORD e POSTGRES_PORT | Configuração do container local |

As variáveis do Compose podem ficar no .env da raiz. Ajustar a senha do Compose não altera a senha de um volume PostgreSQL já inicializado. Mantenha DATABASE_URL e TEST_DATABASE_URL compatíveis com porta, usuário, banco e senha do ambiente escolhido.

SMTP usa porta 587 por padrão; SMTP_SECURE=true representa TLS direto, normalmente na porta 465, conforme o provedor configurado. Valide o envio em ambiente controlado antes de depender da recuperação de acesso.

## 26. Publicação configurada: Vercel e Neon

Este capítulo descreve a configuração existente no repositório, sem executar publicação. A Vercel serve a interface e a função Express; Neon fornece PostgreSQL persistente. vercel.json define build, encaminhamento de /api e cabeçalhos. api/index.js adapta a entrada do backend.

O build:vercel gera o cliente Prisma e compila os workspaces. O build não aplica migrations. Configure as conexões e aplique alterações do banco antes de disponibilizar código que dependa delas. O script db:deploy usa DIRECT_URL quando definida e, caso contrário, DATABASE_URL.

Sequência operacional: vincular o projeto de hospedagem; configurar variáveis do ambiente correto; preparar backup e revisão da alteração; aplicar migrations; publicar; verificar login, saúde da API e operação representativa. Para o projeto já vinculado e configurado, os comandos documentados são:

```powershell
npm.cmd run db:deploy
npx.cmd vercel deploy --prod
```

Não utilize esses comandos sem conferir a conexão alvo e o projeto vinculado. Reverter a versão do frontend/backend não desfaz automaticamente uma migration. Mudanças de schema exigem estratégia compatível de recuperação ou correção posterior.

Os detalhes próprios da implantação estão em docs/VERCEL_NEON.md. Este manual registra o comportamento do projeto, sem validar preços, limites comerciais ou estado atual das contas externas.

## 27. Segurança implementada e limites

A autenticação usa JWT assinado com HS256 e verificação de identificação, expiração e versão de sessão. O backend confere conta ativa, não excluída e perfil atual. O frontend guarda o token no localStorage; a segurança do navegador e a prevenção de injeção de scripts continuam relevantes.

Senhas são armazenadas como hash bcrypt, com custo 12 na criação observada. Tokens de recuperação são armazenados como hash, possuem prazo e uso único. Zod valida entradas; Helmet adiciona cabeçalhos; CORS limita a origem configurada. Respostas da API usam Cache-Control: no-store.

Há limite global de 300 requisições por minuto por IP. Login limita dez tentativas por IP em 15 minutos e vinte falhas por identificação em 15 minutos. A troca de senha limita dez tentativas por usuário em 15 minutos. Os contadores ficam em memória: reinícios os zeram e instâncias distintas não compartilham o limite.

vercel.json inclui política de conteúdo, bloqueio de enquadramento, HSTS e restrições de permissões. Câmera é permitida para leitura; microfone e geolocalização são bloqueados. Os cabeçalhos dependem da publicação para vigorar no ambiente hospedado. Se a API mudar para outra origem, revise connect-src e CORS.

Use HTTPS, segredos exclusivos por ambiente, credenciais com acesso restrito e backups protegidos. O suporte a múltiplas instâncias exige mecanismo compartilhado para limitação coordenada. Essas medidas fazem parte da operação contínua e não significam garantia absoluta de segurança.

## 28. Testes e verificação técnica

| Comando | Objetivo |
| --- | --- |
| npm.cmd run build | Compilar frontend e backend |
| npm.cmd run lint | Executar análise estática |
| npm.cmd test | Rodar testes unitários dos workspaces |
| npm.cmd run test:prepare | Preparar banco isolado de testes |
| npm.cmd run test:integration | Executar integração com PostgreSQL |
| npx.cmd playwright install chromium | Instalar navegador de E2E |
| npm.cmd run test:e2e | Verificar fluxos pelo navegador |
| npm.cmd run format:check | Conferir formatação |

Antes de preparar ou rodar integração e E2E, configure TEST_DATABASE_URL para um banco diferente do aplicativo e de produção. O fluxo documentado prepara nucleo_test. As portas isoladas 41731 e 41735 devem estar livres para E2E.

Os testes existentes cobrem regras de estoque, status, validade, autenticação, perfis, cadastros e operações administrativas; a integração verifica transações, concorrência, estorno, restrições, transferências, relatórios e recuperação. O Playwright cobre navegação e fluxos do navegador. A existência das suítes não comprova sua execução nesta edição do manual.

Para homologação operacional, faça em banco isolado: criar material; registrar entrada; registrar saída; tentar saída maior que o saldo; estornar com perfil habilitado; conferir relatório; transferir um bem; testar acesso de consulta; conferir autoria. Os documentos administrativos devem ser revisados pela equipe que os utilizará.

## 29. Backup, restauração e manutenção

O comando npm.cmd run db:backup gera arquivo PostgreSQL em formato custom na pasta backups, ignorada pelo Git. Requer o container db em execução. Para PostgreSQL externo, utilize pg_dump com conexão administrada do ambiente ou procedimento compatível do provedor.

Defina periodicidade conforme o volume de trabalho e a perda tolerável de dados. Mantenha cópias fora da máquina de execução e restrinja o acesso, pois o banco contém dados de pessoas, contas e operações administrativas.

Para restaurar, prepare um banco novo e isolado, utilize pg_restore com o arquivo selecionado, confira schema e dados e valide os principais fluxos. Só substitua a conexão de um ambiente existente depois da conferência. A existência de um arquivo de backup não comprova que ele seja restaurável.

A manutenção inclui acompanhar falhas da API, disponibilidade do banco, espaço e conexões, envio SMTP, dependências e validade dos backups. Migrations ficam versionadas em backend/prisma/migrations. Atualize manual, API e OpenAPI quando campos, regras ou permissões mudarem.

## 30. Problemas comuns e encaminhamento

| Sintoma | Verificação inicial |
| --- | --- |
| Login recusado | Conferir e-mail/matrícula, senha, conta ativa e mensagem de limite |
| Sessão encerrada | Entrar novamente; senha, perfil ou situação podem ter mudado |
| Botão ou menu ausente | Conferir o perfil e a matriz de permissões |
| Saldo insuficiente | Atualizar o material e consultar movimentos recentes |
| Cadastro não aparece | Limpar filtros, conferir situação e remoção lógica |
| Código, matrícula ou e-mail duplicado | Procurar registro existente, inclusive removido logicamente |
| Recuperação indisponível | Conferir SMTP com a equipe técnica |
| Câmera não abre | Usar HTTPS/localhost e revisar permissão de câmera |
| QR não localiza | Conferir material ativo, etiqueta e atualização da consulta |
| Falha ao gerar QR | Reduzir textos excessivos do cadastro |
| Contagem divergente/desatualizada | Verificar movimentos após a contagem e recontar |
| PDF/Excel demora | Reduzir consulta e verificar recursos do navegador |
| API sem conexão ao banco | Conferir serviço, porta, variável e logs sem expor segredos |
| Frontend sem API | Conferir processo Express, proxy e VITE_API_URL |
| npm bloqueado no PowerShell | Utilizar npm.cmd e npx.cmd |
| Relatórios com números diferentes | Conferir filtros, conceito do indicador e referência de data |

Ao encaminhar uma falha, informe módulo, horário com fuso, operação, mensagem e identificador do registro quando possível. Não envie senha, token JWT ou URL de banco com credenciais. Antes de repetir um lançamento após erro de conexão, consulte o histórico para evitar duplicidade.

## 31. Exemplo completo de operação

Cenário ilustrativo: o setor administrativo precisa receber e distribuir resmas de papel. O administrador prepara o setor e o fornecedor. Um operador cadastra PAP-001, unidade UN, mínimo 10, máximo 50 e valor de referência R$ 25,00, sem saldo inicial.

O operador registra entrada de 40 unidades com nota fiscal e responsável pelo recebimento. O saldo passa de zero para 40. Depois registra saída de oito para o setor, com data, retirante e entregador. O saldo passa para 32 e a autoria fica ligada à conta do operador.

Ao identificar que a saída correta era seis, um gestor estorna a saída de oito com motivo explicativo. O saldo retorna a 40. Em seguida, registra-se a saída correta de seis; o saldo final é 34. O histórico mantém a saída original, o estorno e a nova saída.

Em outra data, o saldo chega a oito. Com mínimo 10 e máximo 50, aparece alerta e a reposição sugere 42 unidades. Ao preço cadastrado de R$ 25,00, o custo estimado é R$ 1.050,00. A sugestão é planejamento; a entrada só ocorrerá quando o recebimento real for registrado.

Se a contagem física encontrar sete enquanto o esperado era oito, a divergência será -1. Investigue a origem e adote o procedimento de correção autorizado. O rascunho de contagem não modifica o saldo automaticamente.

## 32. Limites funcionais e glossário

Limites atuais: validade por material, sem lotes; contagem física como rascunho local; ausência de inventário retroativo nos relatórios de estoque; sugestões de reposição sem pedido de compra automático; modelos PDF sem execução de movimentação; exportações no navegador; limites de requisição em memória; ausência de cálculo contábil completo e de assinatura digital certificada nos modelos.

| Termo | Definição |
| --- | --- |
| API REST | Interface HTTP usada pela tela e integrações |
| SPA | Aplicação cuja navegação é resolvida principalmente no navegador |
| JWT | Token assinado usado para autenticar requisições |
| RBAC | Autorização baseada em perfil de acesso |
| ORM | Camada que mapeia modelos do código para o banco |
| Transação | Conjunto de alterações confirmado ou cancelado em bloco |
| Migration | Alteração versionada da estrutura do banco |
| Seed | Rotina de preparação de dados iniciais |
| Estorno | Operação inversa vinculada ao lançamento original |
| Tombamento | Identificação única de um bem patrimonial |
| Exclusão lógica | Ocultação/inativação com preservação do registro |
| SMTP | Protocolo utilizado no envio de e-mail |
| UUID | Identificador utilizado nos registros do sistema |
| E2E | Teste de um fluxo completo pelo navegador |

## 33. Fontes e atualização deste manual

Foram consultados README.md; package.json da raiz e dos workspaces; docs/API.md; docs/ARCHITECTURE.md; docs/ENVIRONMENT.md; docs/REQUIREMENTS.md; docs/SEGURANCA-E-ALERTAS.md; backend/prisma/schema.prisma; rotas de catalog, administration e demais recursos; schemas; serviços de estoque; páginas, componentes e utilitários do frontend.

O manual prioriza o código atual quando os documentos divergem. Pontos corrigidos na interpretação: cadastro aceita saldo inicial e campos com fallback; exclusão de material possui modo com preservação e modo definitivo; auditoria permite remoção administrativa confirmada; câmera usa ZXing; materiais têm paginação no servidor; equipe institucional é independente das contas de acesso.

Este documento resulta de análise estática do projeto. Não certifica a disponibilidade do ambiente publicado, o estado de seus dados, a execução de testes ou a conformidade com procedimentos internos. Para atualizar o PDF após editar esta fonte, execute node scripts/generate-manual.mjs na raiz do repositório.
