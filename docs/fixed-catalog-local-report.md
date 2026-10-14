# Simplificação definitiva do Catálogo — homologação local

14/10/2026. Base: `8f356f34114d220eeea26ae77a2fe52d9f162682`, branch main. Implementação exclusivamente local. **Sem commit, push, deploy, migration remota, alteração de env ou acesso aos serviços oficiais nesta etapa.** Gate 1 continua suspenso; contenção financeira intacta.

## Resultados solicitados

1. **Arquivos alterados:** lista completa abaixo. O trabalho cobre formulário administrativo, composição fixa, página pública, carrinho, retirada dos adicionais do checkout, validação, uma migration nova e testes. Nenhuma fonte de integração Mercado Pago/Meta, webhook, credencial, configuração de ambiente, dependência ou Home foi alterada. O CSS compartilhado recebeu somente regras para a seção de inclusão da página de produto.

2. **Migration:** criada `20261014160000_fixed_catalog_rental.sql`, aplicada apenas nos bancos descartáveis locais. A auditoria do schema pelas migrations anteriores identificou `products.price_cents` como o preço oficial existente e seu NOT NULL como impedimento ao draft sem preço. Nenhuma migration antiga editada. Sem exclusão de tabela, registro, histórico ou UUID; sem backfill comercial.

3. **Preço final:** exclusivamente `products.price_cents`. Estoque, quantidade usada, preço individual, override, flags comerciais antigas e geometria não entram no total. O carrinho e o contrato leem o preço no banco; campos arbitrários do cliente são recusados.

4. **Draft sem preço:** campo vazio representa SQL NULL e “Preço ainda não definido”. Não é convertido em zero. Criar, salvar novamente e reabrir draft sem preço aprovados. Valores negativos e formato inválido recusados. Zero nunca é válido para publicação.

5. **Guard de publicação:** validação amigável no formulário/API, constraint de preço no banco e guard transacional de composição/ativação. Produto publicado exige preço positivo e composição válida, sem exigir cenário, imagem de componente ou demonstração. A constraint foi adicionada NOT VALID para preservar eventuais registros legados sem alteração; ela já verifica novas inserções/updates, e a leitura pública exige preço positivo. Validar a constraint integralmente requer o preflight remoto descrito no item 37.

6. **Nova decoração:** Informações → preço total → Fotos → Composição → Status. Inicia em rascunho; publicar é decisão explícita. Produto, preço, composição e status são gravados atomicamente pela RPC administrativa. Fotos usam a infraestrutura existente; falha parcial de upload mantém o ID para retry sem duplicar SKU.

7. **Editar decoração:** mesmo fluxo simples. Campos existentes de nome, slug, categoria, descrição, destaque e ordem do produto preservados. Salvar preço não cria recursos nem muda as quantidades, flags, overrides ou ordenação histórica dos vínculos. Adicionar/remover componentes continua uma edição explícita da composição.

8. **Página pública:** fotos próprias da decoração, nome, categoria, descrição, um preço final, data/disponibilidade e botão de carrinho. URL/slug preservados. Produtos inativos e sem preço público válido permanecem fora do catálogo.

9. **O que está incluso:** details/summary nativo, operável por teclado, com nome e quantidade de cada componente. Sem preço individual, estoque, unidade física, UUID de componente ou dados técnicos. Fotos preservam alt text e Next/Image.

10. **Componentes:** sistema operacional preservado. Gerencia classificação, capacidade, recursos físicos, histórico e auditoria. Valor individual passa a ser identificado como interno. Interface de posição, escala, cenário, permissões de personalização e montagem retirada. Campos históricos continuam internos; nenhum valor real foi reescrito.

11. **Estoque:** mesmo pool de UUIDs, revisão otimista, criação do delta e aposentadoria segura. Estoque 0 não inventa disponibilidade; controle desligado não apresenta quantidade artificial. Teste atual 0→1→5→3, desativar/reativar controle, recusa de revisão antiga e proteção de unidades comprometidas aprovados. `/admin/estoque` continua redirecionando para Componentes; entrada antiga não voltou ao menu.

12. **Composição:** somente seleção de componentes e quantidade utilizada 1–100. Cada vínculo não arquivado faz parte do combo fechado, independentemente das flags antigas de opcional/incluído; essas flags/overrides não são automaticamente regravadas. Todos os componentes são exigidos na disponibilidade. Mudanças de composição não recalculam o preço nem alteram capacidade física. Vínculos removidos são arquivados, não deletados.

13. **Snapshots:** payload de combo fechado com nome/preço total contratado, componentes/quantidades e unidades alocadas. Reutiliza armazenamento privado existente de drafts/snapshots, sem geometria ou preço individual no novo payload. O checkout existente consome o snapshot server-side sem alteração de provider/regras financeiras. Snapshots anteriores permanecem append-only; edição posterior do catálogo não muda o booking_item contratado. Teste com reserva exclusivamente local aprovado.

14. **Carrinho:** uma linha comercial por decoração. Persistência e remoção aprovadas. Dados antigos no localStorage são normalizados para produto/quantidade; seleções antigas não são enviadas. A resposta HTTP remove IDs de snapshots e preços individuais internos. Hold retry preserva prazo e identidades.

15. **Checkout:** resumo do produto fechado, sem ofertas/seleção de adicionais. Validação de itens aceita apenas produto e quantidade. Total/depósito continuam derivados no servidor; cálculos e prazos financeiros existentes não mudaram. O código e as funções do provider, reconciliação, confirmação e contenção foram preservados. Pix/cartão permanecem bloqueados antes de prepare/Order.

16. **Demonstração interativa:** retirada dos formulários, preview operacional atual e requisitos de publicação. Nenhuma posição histórica reconstruída ou sobrescrita pela migration.

17. **Montador/cenário:** retirados do fluxo público e administrativo atual. Link histórico `/decoracoes/[slug]/montar` redireciona para a decoração válida; produto inativo continua 404. API de seleção pública retorna 410 e grants de execução das RPCs públicas/privadas de seleção/draft foram revogados das roles de API. Nenhum editor novo ou feature flag foi criado.

18. **Adicionais disponíveis:** retirados de Nova/Editar e do checkout. Mutação administrativa de adicionais retorna 410; endpoint de ofertas não consulta o provider/banco para extras e devolve lista vazia após validar a sessão/carrinho. `addon_for`, preços arbitrários e seleção personalizada são recusados pelo cart transacional. Tabela/histórico preservados.

19. **Estruturas antigas:** componentes, recursos, combos legados, layouts, bindings, flags, overrides, imagens, auditoria, drafts/snapshots e contratos históricos preservados. A migration não modifica registros comerciais existentes. Defaults de estoque recém-publicados não foram alterados.

20. **Código morto:** A — controles retirados, consulta/seleção de extras e integração da UI com demonstração foram removidos com segurança; rotas históricas recebem redirect/410. B — `ProductDemo`, `ProductAddons`, módulos de scene/VisualBuilder, presets e helpers/RPCs administrativos antigos permanecem sem entrada no fluxo atual por compatibilidade e testes de contratos históricos; snapshots privados continuam necessários ao novo contrato fixo. C — eventual remoção de layouts, colunas visuais, relações de adicionais ou APIs administrativas antigas deve ser avaliada em migration futura, após inventário de dependências/histórico e nova autorização. Nada foi deletado indiscriminadamente.

21. **RLS:** preservada e leitura de dados técnicos reforçada. Anon não lê tabelas de componentes/bindings/layouts; authenticated comum não obtém linhas técnicas. Inclusão pública passa somente pela RPC segura com nomes/quantidades de produto público. FORCE RLS, membership por UUID e negação de acesso à auditoria/snapshots privados mantidos. Nenhum grant concedido para facilitar testes.

22. **IDOR:** testes de Auth/membership/sessão, metadata forjada, acesso a registros de terceiros e snapshots privados aprovados. Usuário comum não modifica preço/composição/estoque. Ownership de contrato local recusado para sessão diferente. `/admin` protegido após logout.

23. **Auditoria:** triggers existentes registram alterações de produto/preço, composição e publicação. Eventos de estoque privados mantêm before/after, UUIDs e administrador. Auditoria e snapshots append-only recusam UPDATE/DELETE. Nenhum histórico investigativo removido.

24. **Testes:** 216 grupos de regressão, 31 grupos novos e 11 grupos de navegador local aprovados (258 no total). Dos 216, 76 exercitam contratos visuais/ opcionais históricos explicitamente limitados ao schema anterior; 140 exercitam o schema atual. Não se usa o sucesso histórico como prova do novo modelo: os 31 novos casos e o smoke usam todas as migrations. Testes existentes de fundação foram ajustados para publicar fixtures completas; extras/adulteração agora verificam recusa. Suítes locais de provider usam somente mocks, sem Order real.

25. **Lint:** aprovado, zero warnings permitidos. Executado pelo binário instalado do ESLint, equivalente ao script lint do projeto.

26. **TypeScript:** aprovado com `tsc --noEmit`. Baseline oficial mantido; somente nullable de `products.price_cents` refletido localmente. Após rollout autorizado, regenerar tipos oficiais. Nenhum erro ignorado para build; nenhuma configuração de compilação relaxada. Execução direta do binário evitou o erro de acesso do pnpm às junctions do Windows.

27. **Build:** build Production Next.js com webpack aprovado no diretório isolado `.infra-temp/phase3b-qa`, sem arquivos de env copiados, contra Supabase sintético local. Fingerprint corresponde ao código atual. Smoke executado com `next start` desse build. Rede externa bloqueada no servidor e navegador do roteiro.

28. **Secrets audit:** aprovado em 261 fontes, 66 artefatos públicos e um log, sem findings na verificação registrada. Nenhum segredo impresso. `.env*`, builds, temporários, resultados e `.vercel` continuam ignorados. Novas fontes/testes/migration também são incluídos na varredura. Nenhuma env alterada.

29. **Mobile:** Chromium em 320/375/390/430/768/1024/1440; formulários, fotos, composição, footer de salvar, página pública, preço/CTA e ausência de overflow aprovados. WebKit público em 390px aprovado. Capturas inspecionadas localmente. Nenhum erro de página. Não se afirma teste em aparelho físico, teclado de sistema operacional ou Safari iOS real.

30. **Homem Aranha:** nenhum acesso mutável a esse produto; estado oficial informado e anteriormente homologado permanece sem alteração por este trabalho: inativo, draft, não reservável. Publicação futura exige preço total explícito e composição/estoque válidos, por decisão manual do admin. Não é necessário reconstruir preço library/override da Mesa para definir esse preço público.

31. **HM001:** não acessado como fixture nem alterado. Permanece aposentado/inativo, com UUID e histórico preservados conforme baseline aprovado. Proteção de agregado não reutilizável também validada com fixture isolada de outro código. Mesa e Número 6 LED reais não foram usados como fixtures.

32. **Contenção financeira:** `PAYMENT_CREATION_ENABLED=false` intacto. Smoke HTTP Pix/cartão retorna 503 controlado antes de prepare/provider. Gate 1 suspenso; não foi iniciada Fase 3C.

33. **Orders:** zero Orders reais/remotas. Mocks existentes exercitam respostas do provider exclusivamente em testes locais; nenhum pedido foi enviado ao Mercado Pago oficial.

34. **Cobranças:** zero cobranças reais, créditos ou reembolsos externos. Reservas/lançamentos usados pelas regressões são de bancos descartáveis locais, não produção.

35. **Mensagens:** zero mensagens externas. Nenhuma alteração de webhook, template, subscription, API version ou env Meta. Testes de Meta usam infraestrutura simulada existente.

36. **Riscos/pendências:** migration ainda não registrada no Supabase oficial e versão ainda não publicada, por instrução. Não houve nova consulta a dados reais nem Advisors remotos; não se afirma revalidação atual de estados oficiais. Concorrência HTTP local prova CAS e intents simultâneos, mas PGlite serializa SQL em um backend; teste nativo com duas conexões precisa de autorização futura. A constraint NOT VALID requer verificação/validação remota. Componentes legados opcionais serão tratados como parte do combo fechado sem regravar flags; o admin deve revisar as composições/preços reais antes de sua publicação. Não há decisão automática sobre Homem Aranha.

37. **Rollout recomendado:** somente após nova autorização. Fazer snapshot e comparar funções/grants com a base esperada; consultar em modo read-only produtos ativos com preço NULL/≤0 e composições/estoques legados. Se houver divergência, parar para decisão manual, sem backfill automático. Aplicar exclusivamente a nova migration, validar constraint após confirmar dados elegíveis, regenerar tipos oficiais, executar testes nativos/Advisors, publicar código e fazer smoke administrativo/público. Coordenar as gravações administrativas durante a transição de contrato. Preservar contenção/Gate 1, envs, Homem Aranha e HM001; nenhuma cobrança/mensagem deve ser criada para homologar o catálogo.

## Arquivos

```text
scripts/check-fixed-catalog-ui.mjs
scripts/test-fixed-catalog.mjs
scripts/test-fixed-catalog-regressions.mjs
scripts/test-backend.mjs
scripts/test-builder.mjs
scripts/test-catalog-admin.mjs
scripts/test-commerce.mjs
scripts/test-component-stock.mjs
scripts/test-interactive-demo-compatibility.mjs
scripts/test-interactive-demo.mjs
scripts/test-phase3b-database.mjs
scripts/test-piece-composition.mjs
src/app/admin/api/builder/route.ts
src/app/admin/api/commerce/route.ts
src/app/api/cart/bookings/options/route.ts
src/app/api/cart/builder/route.ts
src/app/api/cart/route.ts
src/app/decoracoes/[slug]/montar/page.tsx
src/app/decoracoes/[slug]/page.tsx
src/app/globals.css
src/components/CartProvider.tsx
src/components/ProductRental.tsx
src/components/admin/BuilderLibrary.tsx
src/components/admin/CommerceAdmin.tsx
src/components/admin/ProductAddons.tsx
src/components/admin/ProductBuilderBindings.tsx
src/components/admin/ProductEditor.tsx
src/components/checkout/Checkout.tsx
src/lib/browser-storage.ts
src/lib/catalog/data.ts
src/lib/catalog/price.ts
src/lib/checkout/validation.ts
src/lib/commerce/types.ts
src/lib/commerce/validation.ts
src/lib/supabase/database.types.ts
supabase/migrations/20261014160000_fixed_catalog_rental.sql
docs/fixed-catalog-local-report.md
```

## Execução/evidências

```text
node scripts/test-fixed-catalog-regressions.mjs
node scripts/test-fixed-catalog.mjs
node scripts/check-fixed-catalog-ui.mjs
node node_modules/eslint/bin/eslint.js . --max-warnings=0
node node_modules/typescript/bin/tsc --noEmit
node scripts/check-secrets.mjs .infra-temp/phase3b-qa/.next
```

O roteiro UI realiza/reutiliza build somente quando o fingerprint corresponde, inicia o servidor local, bloqueia rede externa, utiliza Auth/RLS/Storage sintéticos com migrations reais, verifica as sete larguras e encerra servidor/browser/banco ao terminar. Nenhuma autenticação real do admin é necessária para esse roteiro.

Artefatos ignorados em `test-results/`: `fixed-catalog-local.json`, `fixed-catalog-regressions.json`, `fixed-catalog-ui.json`, `secret-audit.json`, capturas em `fixed-catalog/`. Eles não contêm credenciais reais e não são enviados ao Git. A implementação e este relatório permanecem sem commit, conforme gate de saída.
