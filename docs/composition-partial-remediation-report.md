# Zaya Fest — remediação parcial comprovada e correção preventiva do harness

**Gate 1 continua SUSPENSO/BLOQUEADO. Contenção financeira ATIVA.** A origem das RPCs anteriores permanece classificada C; nenhuma atribuição de autoria foi feita. Este relatório documenta a autorização posterior para restaurar apenas tipos e status comprovados, substituindo a decisão de não remediar da investigação histórica.

## Remediação concluída

Supabase oficial: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. Transação concluída em **2026-10-13T16:06:57.298536+00:00** (13/10/2026 13:06:57, São Paulo). Foram modificados somente inventory_kind de Mesa e Número 6 LED e status da composição de Homem Aranha. O guard exige avanço da revisão: **8 → 9**; updated_at dos três registros avançou automaticamente. Nenhuma geometria, preço, UUID, quantidade, vínculo ou decisão included/optional foi alterada.

| UUID da entidade | Campo | Before | After | Evento imutável com motivo |
|---|---|---|---|---|
| f3ed805d-da59-4221-bd37-6bfd8c497326 | inventory_kind | visual | rental | f10c4f00-39c8-4948-954d-bb89978dabfc |
| bdfa185c-db07-4f2f-bd85-0a16ffbf0614 | inventory_kind | consumable | rental | 54f014bd-372c-49e8-8388-948d38aff5d0 |
| 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | status | configured | draft | 0519949c-1c1f-4965-b1fd-9c9a5b0e2376 |

Auditoria: motivo **composition_divergence_remediation** registrado em três novos eventos de public.audit_logs, action UPDATE, actor_type system, sem impersonar usuário Auth. A tabela aceita apenas nomes de campos em metadata; essa restrição foi preservada. Os valores before/after acima são o registro documental versionado vinculado aos IDs imutáveis dos eventos. Não foram armazenados valores arbitrários em changed_columns nem relaxadas constraints, RLS ou grants.

Eventos automáticos adicionais: 4d391d13-767d-41ae-9e84-5defd477a449, e1902413-7f31-43b2-b5ea-c14bcb7cda75, 3b3df57b-197c-495a-b769-a49d95c110af. Registram inventory_kind/updated_at dos dois componentes e status/version/updated_at do layout. Os quarenta eventos da janela investigada anterior permanecem no banco; nenhuma auditoria foi apagada, atualizada ou reescrita. Não houve migration ou novo schema.

## Campos deliberadamente congelados

- Mesa: **library price_cents=0; price_override_cents=0**. Não foi escolhida nenhuma combinação para recriar R$ 40,00.
- Preço efetivo histórico comprovado: R$ 40,00. Origem library/override não comprovada. Requer decisão/configuração manual do admin antes de publicação.
- Layout: JSON de posições, escalas, rotações, camadas, prioridades, visibilidade, dimensões 600×400 e scene_path null preservados integralmente. Geometria atual preservada; layout anterior completo não comprovado; revisão manual necessária.
- Os demais seis componentes permaneceram consumíveis, com todos os campos idênticos ao before, inclusive updated_at. As oito associações continuam opcionais, removíveis, sem seleção padrão e sem alteração de preços/overrides.

## Estado final

Mesa e Número 6 LED: **locáveis/rental**, biblioteca ativa e available_in_builder=false; nenhuma unidade física ativa inventada ou vinculada.

Homem Aranha, UUID 7bf7c927-15f1-4e04-9864-3a5298870c3f: **inativo, composição draft, revisão 9, não publicado e não reservável**. Preço base 20000 centavos preservado. As RPCs somente leitura retornam builder_ready=false e duas pendências MISSING_INVENTORY_RESOURCE, vinculadas exatamente a Mesa e Número 6 LED. Os guards de publicação permanecem ativos.

HM001, UUID 386833d1-aba9-40bc-862f-379ef0d22b12: **retired, inactive, aggregate**. UUID, oito holds históricos e oito vínculos arquivados preservados. Não foi reativado, excluído, reutilizado ou usado como estoque futuro. Produtos, inventory_items, vínculos físicos/comerciais, holds, regras financeiras e notificações tiveram hashes idênticos antes/depois; somente builder_components e product_builder_layouts mudaram entre as quinze tabelas verificadas, além dos seis novos eventos de auditoria.

## Correção preventiva publicada neste trabalho

Somente scripts, testes do harness e documentação. Nenhum arquivo src, migration, dependência, configuração Next.js, domínio, env ou credencial foi alterado. PAYMENT_CREATION_ENABLED=false permanece idêntico ao SHA de contenção b79c95a5f730e27e24ffaf0a6dd0a015bd8993f6.

scripts/check-phase3b-remote.mjs e scripts/check-piece-composition-remote.mjs validam o SQL **antes de credenciais/rede** e executam transações BEGIN READ ONLY. Nenhuma escrita comercial/RPC mutante é usada como prova remota. Tipos, composição, included/optional, biblioteca, overrides, stock bindings e status de publicação ficam protegidos pela transação read-only. Casos mutantes e financeiros usam somente PGlite/processos/HTTP fixtures locais isolados.

tests/backend/remote-probe-guard.mjs rejeita SQL de escrita/DDL, COMMIT, enfraquecimento de READ ONLY, EXECUTE de escrita e RPCs mutantes conhecidas. A validação textual é defesa adicional para SQL confiável do repositório; PostgreSQL READ ONLY é a barreira de execução.

tests/backend/financial-smoke-guard.mjs protege page requests e APIRequestContext; bloqueia escritas comerciais, uploads, carrinho, POSTs RPC e acesso direto aos provedores. O novo **scripts/check-financial-production-readonly.mjs** instala obrigatoriamente esse guard, desativa Service Workers e inspeciona somente rotas públicas/protegidas sem sessão. POST fica permitido apenas nas rotas existentes de login/logout; o roteiro publicado não efetua autenticação ou logout. Roteiros financeiros remotos devem usar esse guard; cenários mutantes devem continuar exclusivamente locais, nunca usando UUID comercial como fixture de produção.

Comandos seguros de inspeção: node scripts/check-phase3b-remote.mjs; node scripts/check-piece-composition-remote.mjs; node scripts/check-financial-production-readonly.mjs. Teste preventivo: node scripts/test-remote-probe-guard.mjs. Scripts de remediação em .infra-temp não são testes financeiros, não são enviados ao Git e não devem ser reexecutados: a transação autorizada já terminou e rejeita um baseline diferente.

## Homologação e qualidade

Lint, TypeScript e novo build de produção isolado: **PASS**. Testes locais: **137 grupos de regressões**, **21 grupos de banco financeiro local**, **4 grupos de guards**, **8 grupos de build/UI contenção** e **3 verificações do ensaio do SQL exato em fixture com UUIDs novos**: 173 verificações/grupos concluídos. Auditoria de secrets executada antes do commit; arquivos env, temporários, credenciais e build permanecem ignorados. Sem secrets em fontes/bundle/relatórios.

RLS/FORCE RLS, grants, guards físicos, RPCs, admin por UUID/session_id existente, anon e IDOR remotos: **PASS em READ ONLY**. Não-admin com metadata forjada não obtém membership nem dados alheios. Produto anônimo oculto e builder_ready=false. A disponibilidade permanece bloqueada por composição em draft e dois locáveis sem unidade real. Holds e histórico não foram tocados. Publicação inválida, transações de disponibilidade, concorrência e rollback passaram localmente. **Concorrência remota sobre unidade física real permanece pendente**, pois não existe uma unidade ativa cadastrada; nenhum estoque fictício foi criado. A validação administrativa remota é SQL sobre sessão existente; não é uma nova homologação manual de login.

Security Advisor: **0 ERROR; 1 WARN conhecido auth_leaked_password_protection; 9 INFO**. Performance Advisor: **0 ERROR; 0 WARN; 14 INFO unused_index**. Nenhum ERROR/WARN novo comparado à investigação anterior. Nenhuma proteção de Auth foi alterada.

## Contenção e publicação

Pix/cartão continuam bloqueados server-side antes de prepare, criação de Order e POST /v1/orders. Zero Orders/cobranças reais ou mensagens enviadas por este trabalho; nenhuma chamada Mercado Pago/Meta real foi executada. Banco oficial: bookings=0, payments=0, attempts=0, contracts=0, receipts=0. Os quatro notification_logs históricos permanecem inalterados; não são novos envios. Conta externa Mercado Pago não foi consultada. Metadados das envs Vercel e URL pública Supabase oficial verificados e preservados.

O SHA específico e deployment são registrados no relatório pós-publicação em test-results/partial-composition-publication-report.md e na resposta final, evitando incluir um SHA autorreferente neste documento. A publicação autorizada utiliza main, levialexandrecontato-ui/zaya, e Production de zayafest/zaya. Os smoke tests de produção não criam registros comerciais nem cobranças.

## Decisões manuais ainda necessárias

1. Definir/revisar **builder_components.price_cents da Mesa**.
2. Definir/revisar **product_builder_components.price_override_cents da Mesa**, documentando a combinação comercial desejada. Preço efetivo histórico R$ 40,00 é comprovado; a origem biblioteca/override não é.
3. Revisar/aprovar manualmente **product_builder_layouts.layout** atual (posições, escala, rotação, camadas, prioridades e visibilidade). O layout anterior completo não será reconstruído por inferência.

Antes de qualquer publicação comercial, também é necessário estoque físico real e vínculos válidos para os locáveis; isso não foi inventado nesta etapa. Nenhuma ativação de produto está autorizada por este relatório.

**Não retomar Gate 1 sem nova autorização. Não iniciar Mercado Pago, Pix/cartão, WhatsApp automático ou Fase 3C.** A execução termina após remediação, publicação preventiva e validação; nenhuma retomada financeira é automática.
