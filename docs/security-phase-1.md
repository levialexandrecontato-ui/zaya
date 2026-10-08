# Homologação da Fase 1 — Supabase real

Atualização: 08/10/2026. **Schema e infraestrutura validados; recovery, nova senha, login administrativo, membership e persistência de sessão aprovados manualmente pelo proprietário.** Commit, push e produção autorizados explicitamente após essa homologação. Não iniciar Fase 2. Os identificadores da publicação e smoke tests são registrados no relatório de release; IDOR remoto entre duas contas reais não foi executado.

## Destinos confirmados

Supabase: **Zaya Fest**, ref **frprtjjqazxbtqdtjvkh**, região **sa-east-1**, URL **https://frprtjjqazxbtqdtjvkh.supabase.co**. Nome/ref/região/estado confirmados programaticamente pela CLI oficial após login manual; link confirmado no arquivo ignorado supabase/.temp/project-ref. PostgreSQL remoto **17.11**. Nenhum projeto adicional criado; nenhum projeto Retorna utilizado ou alterado. Nenhuma referência ao projeto antigo encontrada na busca textual do workspace, incluindo ocultos/ignorados/build, excluindo dependências e objetos Git binários.

Vercel: **zayafest/zaya**, Team ID **team_U5O0mT1XFkdOxqFpR4OeJsxN**, Project ID **prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ**. Confirmados pela CLI autenticada, com scope explícito, repositório levialexandrecontato-ui/zaya e branch main. Vínculo local corrigido pelo comando oficial link, sem criar projeto/equipe. Domínios zayafest.com.br e www.zayafest.com.br encontrados nesse projeto. MCP retornou 404; fallback CLI confirmou o recurso correto.

## Migrations e schema version

- 20261007174106_foundation_schema.sql: aplicada; versão local/remota coincidente.
- 20261007174108_foundation_security.sql: aplicada; versão local/remota coincidente.
- 20261007174110_product_image_storage.sql: aplicada; versão local/remota coincidente.
- 20261007212223_harden_defaults_and_consolidate_read_policies.sql: aplicada; versão local/remota coincidente.

Schema version: **20261007212223**. Três migrations iniciais aplicadas após inspeção de banco vazio e dry-run. A quarta é corretiva: consolida leitura authenticated mantendo exatamente o OR anterior e revoga EXECUTE global implícito de funções futuras. As três históricas não foram reescritas. Nenhum DROP/TRUNCATE de dados existentes.

## Comparação local versus real

- enums: passed.
- grants: passed.
- tables: passed.
- columns: passed.
- indexes: passed.
- storage: passed.
- policies: passed.
- settings: passed.
- triggers: passed.
- functions: passed.
- constraints: passed.
- future_functions_public_execute: passed.

**19 tabelas públicas + 1 privada**, **198 colunas**, **144 constraints PK/FK/UNIQUE/CHECK** (c: 81, f: 26, p: 20, u: 17), **152 colunas NOT NULL**, **65 índices**, **80 triggers físicos**, **12 funções** e **0 enums**. Estados usam CHECK textual. Comparação inclui nomes, tipos, nulabilidade, defaults/colunas geradas, definições de constraints/índices/triggers/funções, policies, grants e Storage. PostgreSQL 18 local representa NOT NULL em pg_constraint; PostgreSQL 17 usa pg_attribute. Comparação normaliza esse detalhe sem omitir a validação.

Os 80 triggers incluem 60 triggers por linha e 20 de TRUNCATE. A antiga contagem de 60 via information_schema.triggers omitia os eventos TRUNCATE. Funções: current_admin_access, append_only, freeze_financial_identity, is_admin, next_booking_code, protect_identity, recalculate_draft_total, record_audit, record_booking_status, snapshot_booking, snapshot_booking_item, touch_updated_at. Nenhuma função futura começa com EXECUTE para PUBLIC.

## Matriz RLS e grants reais

23 policies públicas + 4 Storage = **27 policies**. Todas as 20 tabelas Zaya têm ENABLE + FORCE RLS. 75 grants relevantes revisados. A role service_role tem BYPASSRLS, mas nenhuma chave service/secret é usada pelo aplicativo; a inspeção operacional usa a CLI. Sem DELETE/TRUNCATE nas tabelas Zaya. Nenhuma escrita genérica authenticated.

| Tabela | RLS / FORCE | Policies SELECT | anon | cliente authenticated | admin autorizado | grants anon | grants authenticated | grants service_role |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| public.audit_logs | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | SELECT |
| public.availability_blocks | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.availability_holds | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.booking_items | sim / sim | authorized_read | não | própria reserva | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT |
| public.booking_settings | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.booking_status_history | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | SELECT |
| public.bookings | sim / sim | authorized_read | não | próprio cliente | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.categories | sim / sim | authorized_read, catalog_read | catálogo ativo | catálogo ativo | SELECT, membership + sessão | SELECT | SELECT | INSERT, SELECT, UPDATE |
| public.combo_items | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.combos | sim / sim | authorized_read, catalog_read | catálogo ativo | catálogo ativo | SELECT, membership + sessão | SELECT | SELECT | INSERT, SELECT, UPDATE |
| public.customer_addresses | sim / sim | authorized_read | não | próprio cliente | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.inventory_items | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.notification_logs | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.payment_attempts | sim / sim | admin_read | não | não | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.payments | sim / sim | authorized_read | não | própria reserva | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.product_images | sim / sim | authorized_read, catalog_read | catálogo ativo | catálogo ativo | SELECT, membership + sessão | SELECT | SELECT | INSERT, SELECT, UPDATE |
| public.products | sim / sim | authorized_read, catalog_read | catálogo ativo | catálogo ativo | SELECT, membership + sessão | SELECT | SELECT | INSERT, SELECT, UPDATE |
| public.profiles | sim / sim | authorized_read | não | próprio Auth UUID | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| public.refunds | sim / sim | authorized_read | não | própria reserva | SELECT, membership + sessão | nenhum | SELECT | INSERT, SELECT, UPDATE |
| zaya_private.admin_memberships | sim / sim | nenhuma (deny) | não | não | sem acesso direto | nenhum | nenhum | nenhum |

Storage zaya-product-images: público para assets comerciais, 5 MiB, JPEG/PNG/WebP/AVIF. Leitura do bucket comercial; INSERT/UPDATE/DELETE exigem admin/membership/sessão e bucket correto. UPDATE tem USING + WITH CHECK. Nenhuma imagem da Home alterada, nenhum produto real enviado. zaya_private permanece fora das exposed schemas. O lookup admin é SECURITY DEFINER privado, search_path vazio e EXECUTE restrito; não confia em user_metadata.

## Regras comerciais, snapshots e auditoria

Singleton real confirmado: deposit_percentage=50, balance_due_days=10, cancellation_days=10, nonpayment_refund_percentage_of_deposit=50, nonpayment_retention_percentage_of_deposit=50, customer_self_cancellation_enabled=true; timezone America/Sao_Paulo. CHECKs 0–100/soma 100; snapshots/deadlines gerados e imutáveis. Dinheiro em centavos, UUIDs separados, código público UNIQUE por sequence NO CYCLE. Não há cobrança, checkout ou reserva pública.

Probes SQL reais rodaram integralmente dentro de transação com ROLLBACK: colisões de UUID/public_code/payment/refund/idempotency, dinheiro/percentuais/soma inválidos, identidade imutável, snapshot preservado após alteração transitória de configuração, audit gerado automaticamente com nomes de colunas e sem valores sensíveis. Não persistiram fixtures, produtos, contratos, pagamentos, refunds ou objetos Storage. A sequence pode ter gaps de nextval, que não faz rollback; não foi reiniciada e não reutiliza códigos. Esse teste de auditoria usa actor system; auditoria atribuída a admin real ainda depende de login/admin.

## Testes reais de acesso

Data API com URL/publishable oficial: anon recebe 42501 nas 15 tabelas sensíveis; lê somente quatro tabelas de catálogo; não altera settings nem executa RPC admin. Signup público confirmado desabilitado. PostgreSQL real: role authenticated sem identidade não lê profiles/bookings/payments/refunds, não recebe admin, não altera financeiro/settings/audit e não grava Storage. Leitura comercial de metadata Storage verificada com linha temporária revertida.

**Esses probes não comprovam Auth real autorizado nem IDOR A/B com dois usuários Auth reais.** Nenhuma credencial fictícia ou conta Auth de teste foi criada. Os testes locais A/B/admin continuam separados das evidências reais.

Auth real: consulta após a nova confirmação retornou **1 usuário confirmado** no projeto oficial. O UUID foi obtido internamente e vinculado a **1 membership administrativa ativa**, sem e-mail como chave de autorização. O trigger gerou **1 registro de concessão em auditoria**, com actor system e nomes das colunas, verificado na mesma transação operacional. Nenhuma senha foi solicitada no chat, lida ou armazenada. Cadastro público/anonymous desabilitados, senha mínima 12 com complexidade, secure_password_change ativo, site_url de produção correto. Config parcial production.toml aplicada pelo CLI; propriedades não declaradas foram preservadas (inclusive MFA habilitado). Sessão + membership privada são necessárias; Auth sozinho não concede admin. Evidência: test-results/admin-grant-real.json.

Admin com configuração real: 11 rotas anônimas redirecionam server-side ao login, anti-cache, sem dados; login verificado em 375/390/430/768/1440 px sem overflow/erros de console. O proprietário confirmou recovery real, troca de senha, login administrativo, membership e sessão persistente. Smoke de login/refresh/logout após a publicação é evidência distinta. Conta comum e IDOR A/B com sessões reais, revogação operacional e mutações Storage de admin não foram executados; os testes locais comprovam essas regras com fixtures.

## Vercel e ambiente

| Variável | Ambiente | Status |
| --- | --- | --- |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | production | configurada; valor comparado em memória com projeto oficial |
| NEXT_PUBLIC_SUPABASE_URL | production | configurada; valor comparado em memória com projeto oficial |
| MERCADO_PAGO_WEBHOOK_SECRET | production | preservada; type/target/updatedAt inalterados |
| MERCADO_PAGO_ACCESS_TOKEN | production | preservada; type/target/updatedAt inalterados |
| NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY | production | preservada; type/target/updatedAt inalterados |

.env.local: somente URL/publishable atualizadas; OIDC e outras variáveis preservadas. .env.example somente placeholders. Nenhum SUPABASE_SECRET_KEY/service key adicionado. Preview/Development não foram conectados ao banco de outro produto; ainda sem projeto Supabase de testes. Se houver compartilhamento temporário do oficial, documentar e não fazer testes destrutivos. Não puxar env inteiro sobre credenciais locais. Production contém as duas variáveis públicas Supabase e preserva as três Mercado Pago; `ENABLE_EXPERIMENTAL_COREPACK` foi configurada para respeitar o pnpm fixado. O relatório de release identifica a publicação efetivamente concluída.

## Advisors — todos os níveis revisados

Os 10 avisos WARN multiple_permissive_policies foram resolvidos na migration 20261007212223; [remediação oficial](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies). A execução mais recente, após criar o usuário, retornou **Security: 0 ERROR, 1 WARN, 1 INFO. Performance: 0 ERROR/WARN, 24 INFO.** O WARN adicional é auth_leaked_password_protection: proteção contra senhas vazadas desativada. A [documentação oficial](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) disponibiliza esse recurso a partir do plano Pro. Nenhum plano/cobrança foi alterado; não declarar zero WARN. Nenhum RLS foi desabilitado, nenhum grant ampliado para silenciar avisos.

| Issue / objeto | Severidade | Correção / decisão | Status | Referência |
| --- | --- | --- | --- | --- |
| auth_leaked_password_protection: Supabase Auth | WARN | Proteção contra senhas vazadas desativada; recurso Pro ou superior. Não houve upgrade/alteração de cobrança. | Pendente de configuração/plano | [Remediação](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) |
| rls_enabled_no_policy: zaya_private.admin_memberships | INFO | Preservado: schema privado não exposto, nenhum grant API e acesso direto negado. Membership só pelo helper privado. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) |
| unused_index: customer_addresses_customer | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: products_category | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: product_images_product | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: combo_items_inventory | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: bookings_customer | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: bookings_event_date | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_items_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_items_product | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_items_combo | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_status_history_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: availability_holds_customer | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: availability_holds_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: availability_holds_expiry | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: availability_blocks_period | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: availability_blocks_actor | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: payments_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: payment_attempts_payment | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: refunds_payment_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: refunds_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: notification_logs_customer | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: notification_logs_booking | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: audit_logs_actor | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_status_history_actor | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |
| unused_index: booking_settings_actor | INFO | Preservado: banco novo sem tráfego; índice sustenta FK, ownership, filtros ou prazos. Não remover com base apenas em estatística vazia. | Revisado | [Remediação](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) |

## Qualidade e artefatos

Lint zero warnings, TypeScript strict, 21 grupos PostgreSQL locais, comparação remota completa, testes anon/estruturais remotos e build aprovados. Tipos substituídos pelo output oficial da CLI a partir do projeto real (PostgREST 14.18), não pelo gerador local anterior. Home sem alterações de fonte/design; QA inclui oito larguras, imagens, rotas, menu, filtros, data, foco e movimento reduzido. Uma corrida no teste de CTA mobile foi identificada: ele media translateY durante a animação de entrada; passou a aguardar animation.finished sem alterar a UI nem remover assertions. Auditoria de fontes/browser/HTML/maps/logs sem exposição de secrets; .env.local ignorado; git diff --check revisado.

Evidências reproduzíveis ignoradas pelo Git: remote-schema.json, remote-anon.json, remote-structural.json, admin-anon-real.json, advisors-final.json, vercel-env-metadata-final.json, backend-security.json, secret-audit.json e capturas QA em test-results. Não publicar logs ou credenciais locais.

## Pendências para concluir integralmente

O ajuste posterior de recuperação administrativa está documentado em [admin-password-recovery.md](admin-password-recovery.md). Site URL e redirects do projeto oficial agora apontam para `/admin/reset-password`; membership/RLS permanecem idênticos. O fluxo de reset passou em 20 grupos de integração isolada, incluindo PKCE e nova senha, sem trocar a senha real. Isso não substitui as pendências remotas abaixo.

1. Concessão concluída: 1 usuário confirmado, 1 membership ativa por UUID e concessão auditada. Recovery/login/membership/persistência aprovados manualmente pelo proprietário em 08/10/2026. Confirmar smoke de produção sem ler a senha ou alterar a membership.
2. Provar conta comum recusada e isolamento/IDOR A/B com duas contas reais e seus UUIDs válidos. O script check-rls-idor-real.mjs foi preparado; a revisão automática bloqueou o acesso à chave privilegiada e criação/exclusão das contas temporárias por exigir autorização explícita. Autorização solicitada, sem contas de teste criadas. Não usar fixtures locais para declarar esse requisito aprovado.
3. Revisar o WARN auth_leaked_password_protection no painel Auth; não autorizar upgrade pago implicitamente.
4. Completar o teste de audit atribuído a admin e mutações Storage autorizadas.
5. O proprietário aprovou a homologação manual e autorizou expressamente commit na main, push e publicação da Fase 1 em 08/10/2026. As verificações complementares não executadas acima continuam documentadas, sem serem declaradas aprovadas. Não iniciar Fase 2.
