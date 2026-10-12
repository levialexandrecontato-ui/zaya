# Fase 3A — homologação remota e preparação da publicação

Data: 12/10/2026 (America/Sao_Paulo).

A migration e a homologação específica da Fase 3A passaram. O rollout foi interrompido quando a regressão anterior pressupôs oito componentes locáveis. O proprietário confirmou que seis consumíveis e dois locáveis são intencionais e autorizou **somente ajustar o roteiro**, sem alterar dados. A regressão ajustada passou e a publicação foi retomada.

Este documento registra a preparação versionada antes do commit. O SHA/deployment efetivos e os testes pós-deploy serão registrados em `test-results/phase3a-release-report.md`, artefato local ignorado no Git, evitando misturar metadados de publicação com a implementação que os originou.

## Executado e confirmado

| Item | Resultado |
|---|---|
| Supabase | Zaya Fest / `frprtjjqazxbtqdtjvkh` / `sa-east-1`, saudável |
| Migration aplicada | `20261012202932_phase3a_admin_reservations_meta.sql` |
| SHA-256 da migration | `af2e87b3783303df8c1772be4ce2b4592e169c9e635af199b6d9d21ff092499f` |
| Histórico remoto | 12 migrations; somente a nova Fase 3A aplicada |
| Antes da aplicação | Baseline anterior passou nas 12 seções de comparação |
| Após a aplicação | 12 seções remoto/local aprovadas: tabelas, colunas, constraints, índices, triggers, funções, enums, RLS/policies, grants, settings, Storage e defaults de funções |
| Schema resultante | 24 tabelas públicas + 6 privadas, FORCE RLS, 260 constraints (NOT NULL comparado separadamente), 97 índices, 128 triggers, 62 funções comparadas, 61 policies incluindo Storage |
| Tipos | `database.types.ts` gerado pela CLI oficial do projeto real; overlay local removido |
| Ajuste tipado necessário | `database.client.types.ts` apenas expressa NULL nos argumentos de telefone já aceitos pela RPC. Nenhuma tabela/coluna é definida fora dos tipos oficiais; TypeScript aprovado |
| Meta envs Vercel | As seis variáveis exigidas já existem em Production; somente nomes/metadados inspecionados, valores não exibidos ou alterados |
| Vercel | Team `zayafest`, projeto `zaya`, ID `prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ`, vínculo local confirmado |

O dry-run confirmou uma única migration pendente. O wrapper foi corrigido localmente para reconhecer o dígito no nome `phase3a`; as primeiras verificações interromperam antes de aplicar DDL. A aplicação usou CLI oficial, ref explícito, `--skip-vault`, sem seed ou alteração de migrations antigas.

## Homologação específica da Fase 3A: aprovada

`node scripts/check-phase3a-remote.mjs`: **9 grupos aprovados**.

- HTTP real anon: booking_settings/notification_logs/bookings e RPC administrativa negados; chave gateway incorreta rejeitada; produto inativo oculto e builder indisponível.
- Roles SQL: anon e authenticated sem membership/sessão válida não acessam configuração/logs/reservas; metadata forjada não promove admin.
- Admin com UUID, membership e sessão Auth real existente validado; RPC aceita desabilitar/limpar com NULL, um ou dois telefones E.164 distintos; rejeita principal ausente, duplicatas e formato inválido.
- Prepare idempotente/contexto imutável, provider ID, callbacks sent/delivered/read/failed, duplicatas e estados fora de ordem; reconciliação de callback anterior ao registro do provider ID.
- Inbound somente metadados mínimos, conteúdo inesperado rejeitado, sem automação. Grants privados fechados, auditoria sem números de telefone.

Os probes de configuração/logs usaram **BEGIN/ROLLBACK**; nenhuma configuração de telefone, notificação de teste, chave gateway, reserva, produto ou estoque persistiu. O primeiro probe tentou inserir no gateway singleton já existente e foi bloqueado pela PK; o roteiro foi ajustado para hash estritamente transacional, restaurado por rollback. Nenhuma credencial real foi lida/impressa nesses probes e nenhum request Graph foi enviado.

Estado remoto confirmado: zero reservas, zero notification_logs e zero recibos Meta após os probes; telefones administrativos ainda não cadastrados, notificações desabilitadas. HM001 mantém UUID, estado aposentado/inativo e oito referências históricas de holds.

## Interrupção resolvida por confirmação do proprietário

O roteiro anterior `tests/backend/piece-composition-remote.sql`, usado na homologação da correção de estoque, pressupõe **oito componentes rental** e exige oito ocorrências de `MISSING_INVENTORY_RESOURCE`.

Os dados atuais são:

| Dado | Estado observado |
|---|---|
| Componentes vinculados ao Homem Aranha | 8 |
| `inventory_kind = consumable` | 6 |
| `inventory_kind = rental` | 2 |
| Pendências retornadas pelo guard | 2 × `MISSING_INVENTORY_RESOURCE` |
| Flags incluído/obrigatório/default selecionado | Nenhuma ativada |
| Vínculos físicos ativos | 0 |
| Produto | Inativo |
| Composição | Rascunho, versão 4 |
| HM001 | Aggregate, retired, inativo |
| Outras unidades | 3 peças, todas retired/inativas |

A regressão parou em `admin_draft`, SQLSTATE `P0001`, na assertion que esperava oito pendências. O schema/funções coincidem com as migrations aprovadas; a diferença está na classificação comercial atual dos componentes. Não há evidência de que a migration da Fase 3A tenha alterado essas classificações, e nenhum cadastro foi corrigido/reclassificado pelo agente.

## Ajuste do teste autorizado e executado

O proprietário confirmou **seis consumíveis e dois locáveis** e autorizou ajustar somente o roteiro de regressão. O teste passou com:

1. Calcular as pendências esperadas a partir dos componentes rental e seus vínculos reais, preservando a validação de publicação incompleta.
2. Usar os dois componentes rental nos probes de recurso legado/duplicação.
3. Comparar a configuração antes/depois e executar os probes com rollback.
4. Não alterar produto, preços, flags comerciais, estoque, migrations ou guards em produção.

Não criar unidade fictícia para teste positivo de concorrência. Ainda não há peça real ativa/disponível; permanece pendente a concorrência positiva sobre unidade física real. As exclusões/algoritmos continuam cobertos pelos testes locais, mas isso não substitui o teste remoto positivo.

## Advisors

- Security: **0 ERROR, 1 WARN conhecido**, leaked password protection. [Remediação oficial](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- Security INFO: 6 tabelas privadas com RLS e sem policies/grants diretos, incluindo o novo ledger fechado. [Descrição do aviso](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).
- Performance: **0 ERROR / 0 WARN**, 16 INFO de índices ainda não usados, incluindo os três índices novos de leitura/recibos. [Descrição do aviso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

Nenhum novo ERROR/WARN. Nenhuma correção automática de Advisor foi feita.

## Qualidade e regressão aprovadas antes da publicação

- 137 grupos locais aprovados: foundation 21, commerce 16, catálogo/imagens 16, builder/imagens/estado 25, interactive/compatibilidade 16, composição física 16, Fase 3A 27.
- Regressão remota de composição/disponibilidade/holds/admin/anon/IDOR: 11 grupos aprovados com rollback, sem alteração persistente de produto, estoque ou classificação comercial.
- Browser real com login manual: 10 grupos de preflight aprovados — refresh, Dashboard, Reservas, Catálogo, Componentes, Estoque, Configurações, produto inativo/rascunho, HM001 aposentado e Home; zero erros, zero saves.
- Lint, TypeScript e build Next 16.3.8 aprovados. Uma execução com sete bancos locais simultâneos excedeu a memória; as suites afetadas foram reexecutadas isoladamente e aprovadas, sem mudança em código para ignorar testes.
- Auditoria de secrets local: 214 fontes, 25 artefatos públicos e 1 log, zero findings. `.env.local`, `.infra-temp`, `.vercel`, resultados e builds continuam ignorados; apenas `.env.example` com placeholders será versionado.

## Gates após a publicação

- Commit/push/deployment: execução autorizada na main oficial e Vercel zayafest/zaya; resultado efetivo no relatório de release local.
- Smoke da nova interface, login/logout e runtime logs: executar após READY.
- GET handshake externo, POST de produção e configuração manual Meta: executar depois do deploy. As seis envs Meta existentes estão marcadas Sensitive: valores não recuperáveis pela API/CLI. Não alterar/recriar credenciais para testar; entrada manual somente em terminal seguro, se necessária.
- Templates reais: **nenhum envio**; dependem da confirmação manual de webhook aceita pela Meta.
- Gatilhos comerciais/MP/clientes/cron/cancelamentos/reembolsos: **não ativados**.

A janela de homologação está autenticada e a sessão permanece somente em memória até o smoke pós-deploy. Nenhuma senha/token/cookie foi lido ou persistido pelo roteiro. O teste real de templates deve esperar a confirmação manual de que a Meta aceitou o webhook e um destinatário administrativo controlado; não ativar gatilhos.
