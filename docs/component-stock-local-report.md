# Componentes, estoque e composição — relatório exclusivamente local

Data: 14/10/2026 (America/Sao_Paulo). Base: `main`, `9209bec709710c2fe0080be857fd1ea906ed6c9e`.

Este trabalho não foi commitado nem publicado. A migration nova foi executada somente em bancos descartáveis locais. Nenhum acesso de escrita ao Supabase oficial, GitHub, Vercel, Mercado Pago ou Meta foi realizado.

1. **Arquitetura final.** Componentes administra a capacidade física; Catálogo administra a composição e `quantity_used`. A capacidade é contada dos recursos físicos ativos vinculados, sem coluna de disponibilidade manual. `track_stock` é independente de classificação/preço. Para registros anteriores, `NULL` mantém a regra já existente; não há backfill de decisões comerciais. Novos componentes recebem configuração explícita. Os UUIDs internos, allocator, holds, bloqueios, bookings e reconciliação continuam na infraestrutura existente.

2. **Arquivos alterados/criados.**

   - `src/lib/admin/navigation.ts`
   - `src/app/admin/(protected)/[section]/page.tsx`
   - `src/app/admin/(protected)/componentes/page.tsx`
   - `src/app/admin/api/builder/route.ts`
   - `src/components/admin/BuilderLibrary.tsx`
   - `src/components/admin/CommerceAdmin.tsx`
   - `src/components/admin/ProductBuilderBindings.tsx`
   - `src/components/admin/ProductEditor.tsx`
   - `src/lib/admin/commerce-data.ts`
   - `src/lib/builder/admin.ts`
   - `src/lib/builder/stock.ts`
   - `src/lib/supabase/database.types.ts`
   - `tests/backend/commerce-http.mjs`
   - `tests/backend/remote-probe-guard.mjs`
   - `scripts/test-remote-probe-guard.mjs`
   - `scripts/test-component-stock.mjs`
   - `scripts/test-stock-migration-preservation.mjs`
   - `scripts/check-component-stock-ui.mjs`
   - `supabase/migrations/20261013170000_component_stock_capacity.sql`
   - este relatório.

   Artefatos/fixtures/build isolado ficam em `test-results/` e `.infra-temp/`, ignorados pelo Git. Nenhuma dependência ou variável de ambiente foi alterada.

3. **Migration.** Nova e aditiva, `20261013170000_component_stock_capacity.sql`; não aplicada remotamente. Acrescenta `track_stock`/`stock_revision`, `quantity_used`, vínculo interno `stock_component_id` e auditoria privada append-only. Atualiza as funções existentes de composição/alocação e seus guards, mantendo grants existentes. Adiciona RPCs admin de consulta, estoque, metadados e salvamento composto transacional. Não edita migrations anteriores, não faz DROP destrutivo nem transforma dados comerciais. Tipos receberam contratos locais aditivos claramente identificados; não são apresentados como regeneração remota oficial.

4. **Menu.** Estoque removido; demais entradas preservadas.

5. **Rota antiga.** `/admin/estoque` exige autorização administrativa e redireciona no servidor para `/admin/componentes`. A interface antiga de cadastro individual não permanece como operação duplicada.

6. **Quantidade em estoque.** Substitui Ordem no formulário de componente. Inteiro, mínimo zero, teclado numérico, validação no browser, HTTP e SQL. `sort_order` permanece no banco e não é alterado por uma operação de estoque. Capacidade limitada a 1.000 unidades por componente nesta versão.

7. **Controlar estoque.** Checkbox independente da classificação. Ligado: usa o pool físico. Desligado: mostra “Não controlado” e não exige unidades para a seleção visual. Desligar preserva unidades e histórico, descarta quantidade ainda não salva no formulário e é recusado se houver compromissos físicos protegidos. Não muda preço, tipo, override ou included/optional.

8. **Aumento.** Cria somente a diferença positiva, com UUIDs novos e vínculos internos auditados. Repetição com revisão antiga é rejeitada. Não reaproveita UUIDs aposentados. A criação do componente e da capacidade, quando solicitadas juntas, é atômica.

9. **Redução.** Aposenta somente unidades elegíveis. Se não houver suficientes, nenhuma mudança parcial ocorre e a resposta explica quantas unidades estão comprometidas. Estoque zero mantém o componente. Produtos já publicados podem ficar sem capacidade e, por isso, indisponíveis; o sistema não modifica sua publicação ou geometria para representar esse esgotamento.

10. **Aposentadoria.** Soft retirement: `is_active=false`, `status=retired`, vínculo arquivado. IDs e registros históricos permanecem. Holds válidos, holds convertidos protegidos pela reconciliação, bookings, bloqueios futuros/vigentes e vínculos compartilhados/legados impedem aposentadoria insegura. Unidades aposentadas não podem ser reativadas/reutilizadas. Não são removidos holds convertidos para facilitar uma redução.

11. **Disponibilidade.** Cards consultam o backend e mostram a disponibilidade **agora**. Isso não promete disponibilidade futura. A consulta por data continua usando o intervalo operacional completo, locks e allocator existentes. Cada demanda recebe UUID distinto e considera outras composições, holds, bookings e blocks; moving/resizing visual não reserva estoque.

12. **Catálogo.** Carrega componentes ativos e o resumo atual pela mesma RPC usada em Componentes. Componentes inativos já vinculados ficam identificados para revisão, sem serem oferecidos como novos itens. Após abrir novamente o Catálogo, uma alteração 4→6 aparece sem editar a decoração. Não há campo de capacidade nem seleção de recursos individuais na composição. Associações legadas de base permanecem internamente preservadas.

13. **Quantidade utilizada.** `quantity_used` por vínculo produto/componente, inteiro entre 1 e 100. Default 1 preserva o comportamento anterior; não é copiado do estoque. Quantidade 2 demanda duas unidades distintas, mesmo com apenas uma camada visual. Snapshots registram `quantity_used` e `physical_unit_ids`, mantendo compatibilidade com o campo singular anterior. Quantidade física não multiplica automaticamente preços nem duplica geometria. A regra comercial de preço por seleção permanece a anterior.

14. **Sem controle físico.** Mostra “Não controlado”, sem infinito artificial. Um consumível pode ter controle físico explicitamente ligado, e um locável pode ter controle desligado; classificação não decide a configuração explícita. A quantidade usada continua registrada, sem consumir unidades quando o controle está desligado.

15. **Fixtures/inativos.** Componentes ativos e não arquivados são o padrão. “Mostrar inativos/aposentados” revela os demais. Um novo componente permanece inicialmente inativo, e o formulário o revela no filtro após salvar, sem ativação automática. Recursos técnicos antigos/HM001 não são oferecidos como componentes. Testes novos usam UUIDs aleatórios em bancos locais descartáveis; a proteção do harness financeiro rejeita também as novas RPCs de escrita.

16. **Concorrência.** Revisão otimista com locks ordenados no SQL. Dois admins em sessões distintas enviaram solicitações HTTP simultâneas: aumento e redução deram um sucesso HTTP 200 e um conflito HTTP 409. Duas intenções de reserva disputando capacidade suficiente para apenas uma deram `HELD`/`NEEDS_REVIEW`, sem UUID duplicado. **Limite:** o protocolo local serializa SQL em um backend PGlite; isso simula os intents e valida resultados, mas não comprova comportamento com duas conexões nativas PostgreSQL. Homologação nativa paralela permanece pendente de autorização/ambiente adequado.

17. **RLS/IDOR.** RLS/FORCE RLS preservadas; nova auditoria privada também usa FORCE RLS e revoga acesso das roles de API. Autorização por UUID, membership ativa e sessão real do fixture; claims de metadata não concedem admin. Anon, authenticated comum e acesso direto à auditoria são recusados. Triggers exigem evento auditado na mesma transação para alterar capacidade gerenciada. Não há service role no frontend. O harness de probes recusa writes antes do transporte.

18. **Testes executados.**

   | Verificação local | Resultado |
   | --- | --- |
   | Estoque/composição/RLS/auditoria/booking com duas unidades | 27 grupos aprovados |
   | Preservação dos campos anteriores, geometry, preços, overrides e histórico | 4 grupos aprovados |
   | UI Componentes/Catálogo, sete larguras, concorrência HTTP, WebKit | 12 grupos aprovados |
   | Regressões backend, comércio, catálogo/upload, builder/imagens/state, demo/composição e Fase 3A | 137 grupos aprovados |
   | SQL da Fase 3B: holds, snapshots, reconciliação, IDOR e concorrência lógica | 21 grupos aprovados |
   | Harness de probes somente leitura | 4 grupos aprovados |
   | Checkout HTTP/UI com contenção ativa | 8 grupos aprovados |

   Os testes financeiros de regressão usam exclusivamente fixtures locais/provider simulado. O teste adicional de composição de duas unidades cria somente contrato local e liga os dois holds, sem prepare nem Order. A imagem pública/Home e os handlers financeiros/Meta não foram alterados.

   Reprodução: `node scripts/test-component-stock.mjs`, `node scripts/test-stock-migration-preservation.mjs`, `node scripts/check-component-stock-ui.mjs`, scripts de regressão existentes e `node scripts/check-phase3b-ui.mjs`. Os dois roteiros HTTP/UI usam as mesmas portas locais e devem executar em sequência.

19. **Lint.** `eslint . --max-warnings=0` aprovado, sem warnings.

20. **TypeScript.** `tsc --noEmit` aprovado com as dependências locais do pnpm acessíveis. Não foi desativada validação de tipos nem adicionado `ignoreBuildErrors`.

21. **Build.** Production Next.js `build --webpack` aprovado em cópia isolada de fontes/configuração, com variáveis sintéticas e Supabase HTTP local; servidor Production iniciado e usado nos smoke tests. Nenhum `.env` real foi copiado. Roteiros bloqueiam fetch externo. O frontend foi verificado em 320, 375, 390, 430, 768, 1024 e 1440 pixels, incluindo altura reduzida, scroll, botão salvar, abertura/fechamento e pista de teclado numérico. Não foi usado teclado/dispositivo físico. WebKit validou renderização do modal com sessão sintética injetada para loopback HTTP; **não** homologou login HTTPS/Safari físico. Flags Secure/HttpOnly da aplicação permaneceram intactas.

22. **Secrets audit.** Fontes, migration, contratos, scripts, documentação e bundle público local auditados sem exibir valores. `.env*`, `.infra-temp`, `.next`, `.vercel`, arquivos temporários e resultados continuam ignorados; nenhum secret foi acrescentado. Home, checkout, Mercado Pago, Meta, webhook e arquivos de configuração/env existentes permanecem fora do diff. `git diff --check` aprovado.

23. **Riscos/pendências.** Não publicar o código sem aplicar, após autorização específica, a migration correspondente no ambiente correto. Depois disso, gerar tipos oficiais e homologar RLS/Advisors/conexões paralelas reais. Por ser estritamente local, Advisors remotos não foram chamados. Aposentadoria de pools legados compartilhados ou com associações históricas ainda ativas pode exigir revisão manual, sem conversão automática de ownership. Limites: 1.000 unidades por componente, 100 usadas por componente e o teto pré-existente de 100 demandas físicas por alocação; não foram ampliadas regras financeiras/performance para excedê-los. Os exemplos atuais não excedem esses limites.

   Gate 1 permanece suspenso. Pendências anteriores permanecem: preço efetivo histórico da Mesa de R$ 40,00 comprovado, mas origem library/override não comprovada; layout anterior completo não comprovado. Exigem decisão manual/evidência e nova autorização, sem reconstrução ou restauração arbitrária.

24. **Homem Aranha.** Nenhuma escrita no projeto oficial. Portanto não houve alteração por este trabalho em sua classificação, preço, override, included/optional, geometria, publicação ou composition status. A fixture de preservação, sem usar UUIDs reais, confirmou decoração inativa/draft, dois locáveis/seis consumíveis e campos antigos byte-equivalentes ao aplicar a migration. O estado oficial informado pelo usuário continua sendo a referência, sem alegar uma nova verificação remota.

25. **HM001.** Não tocado no Supabase oficial. Migration não cria, atualiza ou reutiliza especificamente esse registro. Fixture local confirmou preservação de UUID de agregado aposentado, histórico de oito holds e vínculos arquivados, sem fabricar unidades. Nenhuma reativação/reutilização foi realizada.

26. **Contenção financeira.** `PAYMENT_CREATION_ENABLED=false` e handlers Pix/cartão permanecem inalterados. Regressão HTTP/UI confirmou 503 antes de prepare/provider; nenhuma liberação do Gate 1.

27. **Orders.** Zero Orders reais criadas por este trabalho. Roteiro HTTP de contenção também registrou zero criações no provider simulado. Não se afirma que toda a base histórica de produção tenha contagem zero, pois ela não foi consultada nesta tarefa local.

28. **Cobranças.** Zero cobranças reais. Nenhum dado de cartão, credencial de pagamento ou operação financeira real foi solicitado ou usado.

29. **Mensagens.** Zero mensagens reais. Meta/WhatsApp automático não ativado; nenhum envio para qualquer número. Testes de integração existentes utilizam providers locais simulados.

Trabalho encerrado na homologação local. Commit, push, deploy, migration remota e retomada do Gate 1 dependem de nova autorização.
