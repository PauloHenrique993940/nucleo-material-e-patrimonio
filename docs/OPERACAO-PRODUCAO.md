# Operação de produção

## Migrações recentes

As migrations `202612120001_central_inventory_and_cautions` e `202612120002_stock_lots` adicionam contagens/cautelas centralizadas e controle de lotes. Antes de implantá-las, faça backup do banco e aplique em homologação. Em implantação, use `npm run db:deploy`; não use `prisma migrate dev` no banco de produção. A migration de lotes cria um lote `LEGADO-<código>` para cada saldo positivo existente e mantém a validade/fornecedor/preço que já estavam no cadastro. Esse lote não recebe validade histórica que não existia.

Entradas novas exigem número de lote. Fabricação e validade são opcionais quando o fornecedor não as informa. Saídas seguem FEFO, ignoram lotes vencidos e bloqueiam a baixa se o saldo remanescente estiver somente em lotes vencidos. Estornos vinculados recompõem os mesmos lotes. Ajustes positivos de inventário ficam registrados em lote de ajuste com validade desconhecida; ajustes negativos consomem saldo inclusive vencido para refletir a contagem aprovada.

Contagens são compartilhadas. A criação/edição produz rascunho; ADMIN/MANAGER aprovam e aplicam os ajustes. Na aplicação, o backend compara os saldos com o snapshot da contagem e aborta se algum mudou. Cautelas são compartilhadas e auditadas, sem movimentar saldo.

## Backup compatível com S3

Configure no ambiente do job:

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | PostgreSQL de origem |
| `BACKUP_S3_BUCKET` | Bucket privado de destino |
| `BACKUP_S3_PREFIX` | Prefixo, padrão `nucleo-postgres/` |
| `BACKUP_RETENTION_DAYS` | Retenção entre 1 e 3650 dias, padrão 30 |
| `AWS_REGION` | Região, padrão `us-east-1` |
| `BACKUP_S3_ENDPOINT` | Endpoint opcional para R2/MinIO |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credenciais quando o runner não usa identidade IAM |

Execute `npm run db:backup:s3`. O processo grava dump custom do PostgreSQL, checksum SHA-256 como metadado e manifesto de execução. O workflow diário está em `.github/workflows/postgres-backup.yml`. Configure os secrets/vars indicados no workflow e use runner protegido com `pg_dump` instalado. Credenciais devem ter acesso somente ao bucket/prefixo necessário.

O teste mensal de recuperação requer runner confiável com PostgreSQL local descartável, `pg_restore` e `psql`. Defina `RESTORE_DATABASE_URL` para banco local cujo nome termine em `_restore` ou `_restore_test` e `RESTORE_CONFIRM=RESTORE_TO_DISPOSABLE_DATABASE`, então execute `node scripts/restore-backup-test.mjs`. O script valida checksum, restaura nesse destino restrito e confere tabelas essenciais. A execução automatizada está em `.github/workflows/postgres-restore-test.yml`. Esse teste não substitui o ensaio operacional de recuperação completa e conferência funcional antes de voltar ao serviço.

## Limitações de homologação deste ciclo

Não foi possível aplicar migrations nem executar testes de integração neste ambiente: o PostgreSQL de teste configurado em `localhost:15432` não estava disponível e Docker não está instalado. Antes da produção, aplique as migrations em uma cópia de homologação, execute os testes de integração e um restore completo. Os workflows também precisam de secrets, vars e runner configurados no repositório.
