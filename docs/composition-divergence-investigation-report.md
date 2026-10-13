# Zaya Fest — investigação da divergência de composição

Registro histórico anterior à autorização de remediação parcial. O resultado posterior está no [relatório de remediação parcial](<D:/Projetos/Site Zaya/docs/composition-partial-remediation-report.md>); os achados e o estado investigado abaixo foram preservados.

Concluído em 2026-10-13T15:47:48.868Z. **Gate 1 permanece BLOQUEADO. Não foi executada remediação remota.** A autorização condiciona qualquer escrita à comprovação de todos os valores anteriores; o preço da biblioteca e o override da Mesa, além do layout anterior completo, ainda não estão comprovados. Não houve commit, push, deploy, migration, alteração de envs ou início de outra fase.

Projeto consultado: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. Produção oficial: https://www.zayafest.com.br. SHA confirmado: **b79c95a5f730e27e24ffaf0a6dd0a015bd8993f6**. Deployment READY: **dpl_GUymRRCzyeqbFtLWkT3vqqruNUdj**, https://zaya-ex57bl3v5-zayafest.vercel.app.

## 1. Estado anterior comprovado e limites

O último estado anterior às RPCs de 13/10/2026 01:55–01:59 UTC tinha o produto inativo, configuração draft, oito vínculos opcionais, nenhum recurso físico ativo e HM001 aposentado. A configuração de seis consumíveis e dois locáveis foi confirmada pelo usuário após o relatório de publicação anterior. Esse relatório anterior, de 12/10 às 20:18 UTC, ainda descrevia oito locáveis; não se deve usá-lo integralmente como último baseline comercial.

¹ **Mesa e Número 6 LED eram os dois locáveis**, reconstruídos por UUID e sequência de auditoria, não apenas pela contagem 6/2. O relatório de publicação anterior comprovava oito locáveis. A auditoria por UUID mostra duas mudanças de inventory_kind para cada um antes da janela questionada: Mesa às 20:19:30 e 20:20:03 UTC; LED às 20:19:30 e 20:22:02 UTC de 12/10. Seus preços de biblioteca eram positivos nessa sequência (sem mudanças de preço nesse intervalo), e a constraint visual_not_chargeable impede visual com preço positivo. Assim, as duas transições entre rental/consumable retornam a rental. Na janela questionada, somente esses dois UUIDs têm inventory_kind alterado; os seis restantes não. Fontes: [piece-release-final.json](<D:/Projetos/Site Zaya/test-results/piece-release-final.json>), auditoria anterior e da janela em [composition-investigation-evidence.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-evidence.json>), constraint versionada 20261012180303, e confirmação do usuário sobre a edição anterior.

**Mesa tinha preço efetivo de 4000 centavos (R$ 40,00)** em sete drafts históricos. O último é de 12/10 às 17:56 UTC. Não houve mudança de price_cents da Mesa ou de seu price_override_cents entre esses drafts e a primeira RPC questionada. Isso comprova o preço efetivo imediatamente anterior, mas não distingue biblioteca/override. A fórmula server-side usa coalesce(override, biblioteca) quando não incluído. O override anterior podia ser null ou 4000; ambos produzem os mesmos drafts. A biblioteca anterior era positiva, mas seu valor exato não está registrado nessas fontes. Nenhuma hipótese foi escrita no banco.

| Draft histórico | Criado UTC | Atualizado UTC | Versão oficial | Preço efetivo Mesa, centavos |
|---|---|---|---|---|
| baa3ace3-6c67-4553-baa0-c05edc0921e8 | 2026-10-12T07:31:09.208502+00:00 | 2026-10-12T07:41:00.290432+00:00 | null | 4000 |
| f7d84a37-7cb0-4a72-8dee-fe577c7347c9 | 2026-10-12T15:23:42.422835+00:00 | 2026-10-12T15:23:43.385964+00:00 | 1 | 4000 |
| 128ad847-5b7f-48d0-8f1f-b0b70566c094 | 2026-10-12T15:28:48.214627+00:00 | 2026-10-12T15:28:58.647494+00:00 | 1 | 4000 |
| 63de66d5-a158-47e4-804f-8c804c2aaf1e | 2026-10-12T15:28:59.673537+00:00 | 2026-10-12T15:29:01.829699+00:00 | 1 | 4000 |
| 791f5e16-6a2b-493f-add2-d603ed088b26 | 2026-10-12T15:48:31.290485+00:00 | 2026-10-12T15:48:40.413633+00:00 | 1 | 4000 |
| 1f630271-c0c3-4fcb-a5af-b6eb1779a216 | 2026-10-12T15:48:41.182503+00:00 | 2026-10-12T15:48:43.327782+00:00 | 1 | 4000 |
| fd890f96-9055-4570-ba2b-5b9187dcb0b7 | 2026-10-12T17:56:21.209861+00:00 | 2026-10-12T17:56:32.214601+00:00 | null | 4000 |

Fonte: [composition-investigation-snapshots.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-snapshots.json>). Os três snapshots imutáveis encontrados pertencem a outros produtos de homologação; nenhum pertence a Homem Aranha. O relatório de remediação antigo guarda um hash do layout versão 2, mas não o JSON completo. Drafts pessoais antigos não comprovam a composição oficial imediatamente anterior às RPCs. A API de backups retornou zero backups listados e PITR desativado; a presença de metadados de backup físico não comprova que seja possível recuperar esses valores. Nenhum restore ou projeto de recuperação foi criado.

## 2. Diff before/after por registro

Preços em centavos. “Antes” é o estado imediatamente anterior à primeira RPC questionada. Valores não comprovados ficam explicitamente marcados.

| Componente | UUID biblioteca | Tipo anterior | Tipo atual | Biblioteca antes → atual | Override antes → atual | Preço efetivo antes → atual |
|---|---|---|---|---|---|---|
| Boneco Homem Aranha | 7cc25b96-1d03-4fb3-9b36-302b3447eafc | consumable | consumable | 1000 → 1000 | null → null | 1000 → 1000 |
| Baleiro | 79578754-007c-4800-9692-8086a37530a0 | consumable | consumable | 500 → 500 | null → null | 500 → 500 |
| Balões Aranha | eb718a07-2efc-4bf4-a5e4-711099949a2c | consumable | consumable | 1500 → 1500 | null → null | 1500 → 1500 |
| Suporte Bolo | 110307aa-3ab9-47ba-810b-419e3df57d59 | consumable | consumable | 500 → 500 | null → null | 500 → 500 |
| Planta decoração | 80f64353-0725-4b21-b50e-3bbb73790ab3 | consumable | consumable | 500 → 500 | 0 → 0 | 0 → 0 |
| Número 6 LED | bdfa185c-db07-4f2f-bd85-0a16ffbf0614 | rental¹ | consumable | 1000 → 1000 | null → null | 1000 → 1000 |
| Mesa | f3ed805d-da59-4221-bd37-6bfd8c497326 | rental¹ | visual | valor exato não provado → 0 | null ou 4000; não distinguível → 0 | 4000 → 0 |
| Aro Homem Aranha | b50f1c55-f2e2-47e3-87a7-b8ee98caf236 | consumable | consumable | 1000 → 1000 | null → null | 1000 → 1000 |

Fonte dos valores preservados: leitura atual mais changed_columns da auditoria por registro, que não mostra alteração desses campos na janela. Fonte dos preços antigos da Mesa: drafts e auditoria cronológica acima. Planta já tinha override 0 antes da janela; não se deve restaurar os 500 centavos dos drafts mais antigos, anteriores à edição de 20:20 UTC.

| Componente | UUID vínculo comercial | Ordem antes → atual | Incluído | Obrigatório | Selecionado por padrão | Removível pelo cliente |
|---|---|---|---|---|---|---|
| Boneco Homem Aranha | c1057a7e-418e-46a4-baad-7e534af89716 | 0 → 0 | false → false | false → false | false → false | true → true |
| Baleiro | d4999502-35cb-466b-8725-15509c674e4d | 1 → 1 | false → false | false → false | false → false | true → true |
| Balões Aranha | 5ab947d5-abe6-476f-a02e-d8bdc8486027 | 2 → 2 | false → false | false → false | false → false | true → true |
| Suporte Bolo | 10202b0b-20f2-4ba3-9e6f-63b3dbac8d38 | 3 → 3 | false → false | false → false | false → false | true → true |
| Planta decoração | 7703953d-f895-4dcd-b0ea-bbc66c0023fc | 4 → 4 | false → false | false → false | false → false | true → true |
| Número 6 LED | f90a53c6-fb6c-45d9-bf87-7edf1f6afb60 | 5 → 5 | false → false | false → false | false → false | true → true |
| Mesa | aeabf540-5177-4af2-8d33-eb654966e82c | 6 → 6 | false → false | false → false | false → false | true → true |
| Aro Homem Aranha | 7537e203-406c-40f3-8272-40e5f2ce094f | 7 → 7 | false → false | false → false | false → false | true → true |

Para os oito: is_active da biblioteca true → true; vínculo archived_at null → null; available_in_builder false → true na primeira RPC → false na última. Categoria, título, dimensões, imagem, movimento, resize, camadas e defaults da biblioteca não mudaram na janela. alternative_slot permaneceu null e incompatible_with permaneceu []. As alterações de updated_at estão listadas no anexo por registro. Mesa é o único vínculo cujo price_override_cents mudou. Os outros sete vínculos tiveram apenas updated_at atualizado.

**Quantidade e estoque:** não existe quantidade comercial independente no vínculo dessa arquitetura; há uma ocorrência de cada UUID no layout atual e nenhum recurso físico ativo por componente. Não se presume uma unidade disponível. Os oito vínculos históricos com HM001 estão arquivados desde 12/10 às 19:41:06 UTC e permaneceram preservados; nenhum componente ganhou uma unidade física. Nenhuma decisão included/optional foi alterada ou inventada nesta investigação.

| Outro registro/campo | Antes | Atual | Evidência |
|---|---|---|---|
| Produto is_active | false | false | auditoria apenas updated_at; leitura atual; relatório anterior |
| Produto price_cents | 20000 | 20000 | nenhum changed_columns de preço na janela |
| Layout status | draft | configured | auditoria status mudou somente na RPC demo; última composição fez configured → draft → configured |
| Layout JSON | **não recuperado integralmente** | oito posições atuais, todas visible=false | duas mudanças de layout auditadas; JSON atual no arquivo de evidências |
| Layout version | incrementos auditados; predecessor não preservado como snapshot completo | 8 | auditoria e código; nenhuma versão antiga foi regravada |
| Layout width_cm / height_cm / scene_path | 600 / 400 / null | 600 / 400 / null | campos não mudaram na janela |
| Vínculo de adicional a9cce4d9… | mesmos campos comerciais | mesmos campos comerciais | somente updated_at mudou |
| HM001 | retired / inactive / aggregate | retired / inactive / aggregate | não foi tocado na janela; oito holds históricos preservados |

O layout é **configured**, apesar do produto inativo. Portanto, o requisito de terminar em draft ainda está pendente; não foi declarado como cumprido nem aplicado parcialmente enquanto existem campos incertos.

## 3. RPCs e contexto

Foram encontrados treze POSTs administrativos na janela 01:45–02:05 UTC. Quatro responderam 200; três responderam 400 e seis 401. Os 401 não comprovam execução do corpo da função; os 400 não têm alterações persistidas correspondentes na auditoria.

| Timestamp UTC | Horário São Paulo | RPC | HTTP | Role JWT | Request ID |
|---|---|---|---|---|---|
| 2026-10-13T01:51:25.221000Z | 12/10/2026, 22:51:25 | admin_checkout_exception | 401 | não disponível | 01a132f5-1625-79ba-b860-0e51858ef7e8 |
| 2026-10-13T01:51:54.874000Z | 12/10/2026, 22:51:54 | admin_checkout_exception | 401 | não disponível | 01a132f5-89fa-7e2a-a49b-0f35a4dcdd17 |
| 2026-10-13T01:52:49.976000Z | 12/10/2026, 22:52:49 | admin_checkout_exception | 401 | não disponível | 01a132f6-6138-75d0-b687-85339e90c9b4 |
| 2026-10-13T01:52:58.697000Z | 12/10/2026, 22:52:58 | admin_composition_check | 401 | não disponível | 01a132f6-8349-7132-81ee-5aa6cfdcdd1b |
| 2026-10-13T01:52:58.773000Z | 12/10/2026, 22:52:58 | admin_product_composition | 401 | não disponível | 01a132f6-8395-7f0e-ad36-f183a158270d |
| 2026-10-13T01:53:08.676000Z | 12/10/2026, 22:53:08 | admin_notification_settings | 401 | não disponível | 01a132f6-aa44-79ee-a739-b69e9a3cfe0b |
| 2026-10-13T01:55:47.195000Z | 12/10/2026, 22:55:47 | admin_product_composition | 200 | authenticated | 01a132f9-157b-7bee-9f2f-77101baf8073 |
| 2026-10-13T01:55:48.318000Z | 12/10/2026, 22:55:48 | admin_save_product | 200 | authenticated | 01a132f9-19de-72fa-96c5-ea15dac05052 |
| 2026-10-13T01:58:17.820000Z | 12/10/2026, 22:58:17 | admin_product_demo | 200 | authenticated | 01a132fb-61dc-7193-96c3-b2b8687c869a |
| 2026-10-13T01:58:27.367000Z | 12/10/2026, 22:58:27 | admin_save_product | 400 | authenticated | 01a132fb-8727-7e2c-a363-6d1f18afcab6 |
| 2026-10-13T01:58:35.751000Z | 12/10/2026, 22:58:35 | admin_save_product | 400 | authenticated | 01a132fb-a7e7-74b0-9e0d-dde34e810f8d |
| 2026-10-13T01:58:44.810000Z | 12/10/2026, 22:58:44 | admin_product_composition | 400 | authenticated | 01a132fb-cb4a-77b2-a2bb-b83666522403 |
| 2026-10-13T01:58:52.496000Z | 12/10/2026, 22:58:52 | admin_product_composition | 200 | authenticated | 01a132fb-e950-70a4-b6c5-c201ab99fb79 |

Source: [composition-investigation-management.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-management.json>), que também contém logId e traceId sanitizados. Não foram persistidos headers, tokens, payloads ou credenciais. Os logs não disponibilizaram body/parameters. **Os parâmetros completos são desconhecidos.** Não se apresenta um JSON reconstruído como se fosse o request original.

As auditorias das alterações persistidas têm actor_type=admin e actor_id/auth.uid **0ff8b3d9-f929-433c-bedb-0e985ec2a0e8**, com membership administrativa ativa. O papel JWT das chamadas 200 era authenticated. Isso identifica o contexto de autorização utilizado, **não a pessoa ou ferramenta que iniciou o request**. As chamadas 200 foram classificadas como Node/rede Amazon; esse perfil também é compatível com um backend Vercel e não distingue navegador, automação ou comando manual.

Parâmetros/efeitos que o banco permite comprovar: produto alvo 7bf7c927-15f1-4e04-9864-3a5298870c3f e componentes/vínculos do anexo; primeira composição mudou Mesa e LED de rental para consumable e disponibilizou os oito componentes; última mudou Mesa para visual, zerou biblioteca e override da Mesa e removeu disponibilidade dos oito. O valor zero da biblioteca é aplicado pela RPC quando recebe inventory_kind=visual. Não há evidência de alteração dos demais preços.

## 4. Timestamps das transações

01:55:47.307187 UTC (12/10 22:55:47 São Paulo): composição, oito bibliotecas, oito vínculos, layout e updated_at do produto. 01:55:48.425403 UTC: produto updated_at. 01:55:49.805014 UTC: vínculo de adicional updated_at. 01:58:18.165938 UTC (12/10 22:58:18 São Paulo): demo mudou layout/status/version. 01:58:52.808695 UTC: segunda composição mudou Mesa, oito flags de disponibilidade, override e status/version. created_at dos audit logs identifica o início transacional; updated_at final pode ser alguns milissegundos posterior.

## 5. Causa raiz / confiança

**Classificação C — origem não determinável com os dados existentes.** O mecanismo SQL que zerou o preço da Mesa está identificado, assim como RPCs, UUIDs e sessão administrativa correspondente. Não foi localizado um vínculo verificável entre os request IDs e um script/comando iniciador.

A sequência composição → produto → adicional é compatível com ProductEditor.save; demo é compatível com ProductDemo.saveDemo. As rotas exigem membership server-side, e esses componentes não salvam automaticamente ao abrir o modal. Compatibilidade de sequência não comprova autoria. Não se atribui a alteração ao usuário, ao Codex ou a um script específico.

Limites: audit_logs registra apenas os nomes dos campos alterados, sem before/after; constraint restringe metadata a changed_columns. A inspeção limitada do histórico local da conversa no workspace não forneceu registros executáveis de tool calls/payloads para atribuição. Logs incompletos ou sem payload não demonstram ausência de execução. [Documentação oficial sobre filtros e correlação de logs](https://supabase.com/docs/guides/observability/advanced-log-filtering).

## 6. Arquivos examinados e riscos encontrados

Revisados os checkers Phase 3B e composição, SQL remoto, fixtures PGlite, scripts temporários de smoke/criação/cleanup, ProductEditor, ProductBuilderBindings, ProductDemo, rota /admin/api/builder e RPCs versionadas. A prova financeira remota antiga terminou antes da primeira alteração HTTP questionada; seus writes usavam uma única transação ROLLBACK. O smoke de navegador correspondente foi iniciado depois da janela das alterações. Esses fatos não identificam o iniciador das RPCs HTTP persistidas.

Encontrado risco concreto: os probes SQL antigos faziam UPDATEs e chamadas administrativas sobre registros comerciais dentro de ROLLBACK; a verificação superficial do final rollback não impedia writes intermediários. Os manifests históricos .infra-temp/builder-production-owned*.json incluem UUIDs que hoje são Mesa e Número 6 LED, embora tenham títulos temporários antigos. Eles **não são fontes válidas para restaurar valores comerciais nem autorização para cleanup atual**. Não foram reexecutados.

Nenhum arquivo foi comprovado como responsável pelas chamadas persistidas. Os corpos antigos dos scripts permanecem disponíveis, e os quatro originais versionados foram copiados com SHA256 para test-results/composition-harness-before antes da edição. Os relatórios remotos históricos também foram preservados nessa pasta antes de rodar os checkers novos.

## 7. Proteções locais adicionadas ao harness

Alterados scripts/check-phase3b-remote.mjs, scripts/check-piece-composition-remote.mjs e os dois SQLs em tests/backend. Agora usam BEGIN READ ONLY, consultas de metadata/RLS/grants e dados existentes; não invocam RPCs de mutação nem criam sessões Auth. O admin é validado via UUID/session_id já existente, em contexto SQL de leitura. Rejeição real de mutações/publicação/concorrência fica nas fixtures locais isoladas.

Novos tests/backend/remote-probe-guard.mjs, tests/backend/financial-smoke-guard.mjs e scripts/test-remote-probe-guard.mjs. A validação do SQL ocorre antes de carregar credenciais ou chamar a rede. Proíbe writes/DDL, enfraquecimento de READ ONLY, COMMIT, SQL dinâmico de escrita e RPCs mutantes conhecidas. PostgreSQL READ ONLY é a barreira de execução; a inspeção textual é defesa adicional para SQL confiável do repositório, não um parser de SQL arbitrário.

Guard HTTP instalado nos hosts locais Phase 3B e contenção: bloqueia POST/PATCH/DELETE comerciais, uploads, carrinho, RPCs Supabase e tráfego direto Mercado Pago/Meta. Protege page routing e APIRequestContext, que não passa pelo roteamento da página. Só preserva GET/HEAD/OPTIONS e POST nas rotas existentes de login/logout administrativo. Os smokes recusam iniciar sem guard. Os mutadores antigos .infra-temp/builder-production.mjs e .infra-temp/demo-admin-real.mjs foram colocados em quarentena local com erro antes de qualquer escrita; não podem ser reutilizados como fixtures comerciais sem revisão independente.

Testes do guard: quatro grupos passaram, inclusive UPDATE realmente recusado em banco PGlite READ ONLY (SQLSTATE 25006) e interceptação antes do transporte em ambos os caminhos Playwright. Os testes mutantes executados nesta investigação usaram bancos/processos locais com UUIDs próprios. Nenhum estoque foi criado no Supabase oficial.

## 8. Remediação executada

**Nenhuma.** Nenhum UPDATE/INSERT/DELETE remoto, migration, RPC comercial mutante, alteração Auth, remoção de histórico, auditoria de remediação fictícia ou mudança de UUID foi executado. Foram preservados os dados reais. Os hashes de quinze tabelas comerciais/estoque/financeiras/notificações ficaram idênticos entre 2026-10-13T15:32:32.558Z e 2026-10-13T15:43:52.277Z: [composition-investigation-db-before.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-db-before.json>) e [composition-investigation-db-after.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-db-after.json>).

Para concluir uma restauração, faltam evidência ou decisão explícita do admin sobre: **builder_components.price_cents da Mesa; product_builder_components.price_override_cents da Mesa; JSON oficial anterior de product_builder_layouts.layout (posições, escalas, camadas, prioridades, visibilidade)**. R$ 40,00 de preço efetivo está provado, mas não autoriza escolher arbitrariamente biblioteca 4000 + override null. Uma aprovação manual de novo estado deve ser distinguida de restauração histórica comprovada. Mudança para draft permanece pendente junto à remediação, conforme a condição de não escrever enquanto algum valor estiver incerto.

## 9. Outros produtos e entidades tocadas

A consulta de auditoria cobriu **todos os entity_type** no mesmo intervalo, não apenas Homem Aranha: quarenta eventos, dezenove entidades únicas. Nenhum produto diferente, inventory_item, vínculo físico, imagem, categoria, preço de outro produto, regra financeira ou booking aparece como modificado nessa janela. Isso é uma conclusão sobre a cobertura da auditoria consultada, não prova de inexistência de alterações que esse sistema não audita.

O adicional a9cce4d9-022b-4cbe-ba30-f980862ebf1b liga Homem Aranha ao produto antigo de homologação 8bc9974b-9e9f-4b99-be5a-84ac8970f08f; apenas updated_at do vínculo foi tocado. O produto adicional em si não teve evento na janela e não foi alterado nesta investigação.

Mesa e LED ainda têm vínculos **arquivados** com o produto antigo de homologação 2be9d177-1efc-4a0a-b09e-9c299607999a; não foi encontrado outro vínculo ativo. A mudança da biblioteca é global por UUID e atinge essa referência histórica de biblioteca, mas não alterou o produto antigo nem seus snapshots. Nenhuma limpeza retroativa foi feita. Fonte: [composition-investigation-scope.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-scope.json>).

| Entidade | UUID | Eventos | Primeiro UTC | Último UTC |
|---|---|---|---|---|
| builder_components | 110307aa-3ab9-47ba-810b-419e3df57d59 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | 79578754-007c-4800-9692-8086a37530a0 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | 7cc25b96-1d03-4fb3-9b36-302b3447eafc | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | 80f64353-0725-4b21-b50e-3bbb73790ab3 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | b50f1c55-f2e2-47e3-87a7-b8ee98caf236 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | bdfa185c-db07-4f2f-bd85-0a16ffbf0614 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | eb718a07-2efc-4bf4-a5e4-711099949a2c | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| builder_components | f3ed805d-da59-4221-bd37-6bfd8c497326 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_addons | a9cce4d9-022b-4cbe-ba30-f980862ebf1b | 1 | 2026-10-13T01:55:49.805014+00:00 | 2026-10-13T01:55:49.805014+00:00 |
| product_builder_components | 10202b0b-20f2-4ba3-9e6f-63b3dbac8d38 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | 5ab947d5-abe6-476f-a02e-d8bdc8486027 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | 7537e203-406c-40f3-8272-40e5f2ce094f | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | 7703953d-f895-4dcd-b0ea-bbc66c0023fc | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | aeabf540-5177-4af2-8d33-eb654966e82c | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | c1057a7e-418e-46a4-baad-7e534af89716 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | d4999502-35cb-466b-8725-15509c674e4d | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_components | f90a53c6-fb6c-45d9-bf87-7edf1f6afb60 | 2 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| product_builder_layouts | 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | 4 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:58:52.808695+00:00 |
| products | 7bf7c927-15f1-4e04-9864-3a5298870c3f | 3 | 2026-10-13T01:55:47.307187+00:00 | 2026-10-13T01:55:48.425403+00:00 |

## 10. Estado final de Homem Aranha e validações

UUID preservado **7bf7c927-15f1-4e04-9864-3a5298870c3f**. Produto inativo; preço base 20000; oito vínculos opcionais; sete consumíveis e Mesa visual; biblioteca Mesa 0, override 0; nenhuma unidade física ativa; **layout configured/version 8**, divergência ainda pendente. Anon não lê o produto e builder_ready=false; página /decoracoes/homem-aranha e montador retornam 404. Não é publicamente reservável. O estado draft pretendido não foi falsamente declarado como restaurado.

| Verificação | Resultado / limite |
|---|---|
| Lint / TypeScript | PASS, sem erros |
| Regressões locais | 137 grupos PASS, incluindo composição, estoque, publicação inválida, RLS/IDOR, admin/anon e auditoria |
| Banco financeiro local | 21 grupos PASS; idempotência, holds, concorrência, rollback e confirmação segura em fixtures; sem provider real |
| Guards do harness | 4 grupos PASS |
| Build produção isolado + UI contenção | PASS; 8 grupos; nenhum mock Order criado; Home/admin/session-refresh/logout local; sete larguras |
| Total local | 170 grupos PASS |
| Segurança remota READ ONLY | PASS; anon HTTP financeiro negado; FORCE RLS/grants; não-admin e forged metadata sem privilégios/IDOR; admin UUID/session existente reconhecido |
| Composição remota READ ONLY | PASS; oito componentes; HM001 aposentado; guards e auditoria presentes; anon builder_ready=false |
| Concorrência remota sobre peça real | PENDENTE: zero unidades físicas ativas; nenhum estoque fictício criado. Concorrência local passou, não substitui duas conexões remotas |
| Publicação inválida / writes admin comuns | PASS local; somente grants/guards inspecionados remotamente, sem repetir mutações comerciais em produção |
| Smoke público produção | PASS: Home, catálogo /#decoracoes, login, admin redirecionado sem sessão, Homem Aranha 404; zero erros de navegador |
| Smoke admin produção autenticado | Não repetido nesta investigação; validação administrativa SQL READ ONLY passou; login/refresh/logout passaram localmente |
| Runtime Vercel | 0 erros na última hora do deployment exato; não atribui RPCs antigas |
| Auditoria secrets | PASS em fontes e novo build público; envs ignoradas; nenhum valor exibido |
| Security Advisor | 0 ERROR, 1 WARN conhecido auth_leaked_password_protection, 9 INFO de RLS sem policy em tabelas privadas |
| Performance Advisor | 0 ERROR/WARN; 14 INFO unused_index |

Nenhum WARN/ERROR novo comparado ao baseline da Fase 3A; INFOs permanecem documentados, sem afrouxar RLS ou remover índices. Não foi alterada a configuração de proteção de senhas. Fontes: [composition-investigation-advisors.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-advisors.json>), [phase3b-regressions.json](<D:/Projetos/Site Zaya/test-results/phase3b-regressions.json>), [phase3b-database.json](<D:/Projetos/Site Zaya/test-results/phase3b-database.json>), [remote-probe-guard.json](<D:/Projetos/Site Zaya/test-results/remote-probe-guard.json>), [phase3b-ui.json](<D:/Projetos/Site Zaya/test-results/phase3b-ui.json>), [phase3b-remote.json](<D:/Projetos/Site Zaya/test-results/phase3b-remote.json>), [piece-composition-remote.json](<D:/Projetos/Site Zaya/test-results/piece-composition-remote.json>), [secret-audit.json](<D:/Projetos/Site Zaya/test-results/secret-audit.json>), [composition-investigation-production.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-production.json>). [Advisors oficiais Supabase](https://supabase.com/docs/guides/observability/advisors).

O primeiro roteiro público desta investigação esperava /decoracoes como catálogo. Essa página não existe na árvore local; o catálogo aprovado é a seção /#decoracoes. A asserção foi corrigida somente no roteiro, incluindo o tratamento da navegação de fragmento, sem alterar o site. A falha inicial ficou registrada em composition-investigation-production-route-assertion.json. Não é uma nova divergência entre código local e produção.

## 11. Estado final de HM001

UUID **386833d1-aba9-40bc-862f-379ef0d22b12** preservado; internal_code HM001; status retired; is_active=false; resource_kind=aggregate. Oito holds históricos mantidos; oito vínculos de componente arquivados preservados; nenhum vínculo físico ativo, reutilização de UUID, delete ou reativação. Fontes: [composition-investigation-final-state.json](<D:/Projetos/Site Zaya/test-results/composition-investigation-final-state.json>) e hashes before/after.

## 12. Contenção financeira

Permanece ativa no SHA **b79c95a5f730e27e24ffaf0a6dd0a015bd8993f6**. Confirmados deployment oficial READY, aliases e código do gate idêntico ao commit publicado: PAYMENT_CREATION_ENABLED=false. As alterações locais são somente harness e documentação; nenhum arquivo src, migration, env, credencial ou regra financeira foi modificado. Metadados de envs Vercel idênticos ao baseline da publicação da contenção. Nenhum teste remoto de Pix/cartão, chamada a provider, Order ou configuração de webhook foi realizado.

## 13. Zero Orders / cobranças / mensagens nesta investigação

Zero Orders criadas pela investigação; zero chamadas reais Mercado Pago; zero envs alteradas; zero mensagens Meta/WhatsApp enviadas. No banco oficial: bookings=0, payments=0, payment_attempts=0, checkout_contracts=0, payment_receipts=0. Há **quatro notification_logs históricos**, inalterados; não são novos envios. Hashes de holds e tabelas financeiras/notificações permaneceram iguais. O cadastro externo Mercado Pago não foi consultado; não se afirma auditar a conta externa ou envios ocorridos fora deste trabalho.

## 14. Recomendação e parada

**AINDA BLOQUEADO. Não retomar Gate 1.** Resolver as decisões/evidências ausentes da Mesa e do layout, revisar/aprovar a remediação mínima e validar seu resultado antes de qualquer nova autorização financeira. A origem das chamadas permanece classificada C; os novos guards locais mitigam a repetição pelos roteiros examinados, mas ainda não foram publicados. Não houve commit/push/deploy. Nenhuma Fase 3C ou próxima etapa foi iniciada.

## Anexo — campos alterados por evento auditado

Estes são os nomes de campos persistidos pela auditoria, não old/new values. A coluna anterior desconhecida não pode ser reconstruída somente dessa lista.

| Transação UTC | Tipo | UUID | changed_columns |
|---|---|---|---|
| 2026-10-13T01:55:47.307187+00:00 | builder_components | 79578754-007c-4800-9692-8086a37530a0 | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | aeabf540-5177-4af2-8d33-eb654966e82c | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | 7cc25b96-1d03-4fb3-9b36-302b3447eafc | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | 80f64353-0725-4b21-b50e-3bbb73790ab3 | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | bdfa185c-db07-4f2f-bd85-0a16ffbf0614 | available_in_builder, inventory_kind, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | products | 7bf7c927-15f1-4e04-9864-3a5298870c3f | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | eb718a07-2efc-4bf4-a5e4-711099949a2c | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | b50f1c55-f2e2-47e3-87a7-b8ee98caf236 | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | f3ed805d-da59-4221-bd37-6bfd8c497326 | available_in_builder, inventory_kind, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | 7703953d-f895-4dcd-b0ea-bbc66c0023fc | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | 10202b0b-20f2-4ba3-9e6f-63b3dbac8d38 | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | products | 7bf7c927-15f1-4e04-9864-3a5298870c3f | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | d4999502-35cb-466b-8725-15509c674e4d | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | 7537e203-406c-40f3-8272-40e5f2ce094f | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | builder_components | 110307aa-3ab9-47ba-810b-419e3df57d59 | available_in_builder, updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | 5ab947d5-abe6-476f-a02e-d8bdc8486027 | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | f90a53c6-fb6c-45d9-bf87-7edf1f6afb60 | updated_at |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_layouts | 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | layout, updated_at, version |
| 2026-10-13T01:55:47.307187+00:00 | product_builder_components | c1057a7e-418e-46a4-baad-7e534af89716 | updated_at |
| 2026-10-13T01:55:48.425403+00:00 | products | 7bf7c927-15f1-4e04-9864-3a5298870c3f | updated_at |
| 2026-10-13T01:55:49.805014+00:00 | product_addons | a9cce4d9-022b-4cbe-ba30-f980862ebf1b | updated_at |
| 2026-10-13T01:58:18.165938+00:00 | product_builder_layouts | 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | layout, status, updated_at, version |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | 7537e203-406c-40f3-8272-40e5f2ce094f | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | c1057a7e-418e-46a4-baad-7e534af89716 | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | aeabf540-5177-4af2-8d33-eb654966e82c | price_override_cents, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | 7703953d-f895-4dcd-b0ea-bbc66c0023fc | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | d4999502-35cb-466b-8725-15509c674e4d | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | f3ed805d-da59-4221-bd37-6bfd8c497326 | available_in_builder, inventory_kind, price_cents, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | b50f1c55-f2e2-47e3-87a7-b8ee98caf236 | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | 5ab947d5-abe6-476f-a02e-d8bdc8486027 | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | 7cc25b96-1d03-4fb3-9b36-302b3447eafc | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | 110307aa-3ab9-47ba-810b-419e3df57d59 | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | 79578754-007c-4800-9692-8086a37530a0 | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | 80f64353-0725-4b21-b50e-3bbb73790ab3 | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_layouts | 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | status, updated_at, version |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | f90a53c6-fb6c-45d9-bf87-7edf1f6afb60 | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_components | 10202b0b-20f2-4ba3-9e6f-63b3dbac8d38 | updated_at |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | eb718a07-2efc-4bf4-a5e4-711099949a2c | available_in_builder, updated_at |
| 2026-10-13T01:58:52.808695+00:00 | product_builder_layouts | 3922637e-b5db-4ae2-8464-f3cdb598b3d6 | status, updated_at, version |
| 2026-10-13T01:58:52.808695+00:00 | builder_components | bdfa185c-db07-4f2f-bd85-0a16ffbf0614 | available_in_builder, updated_at |
