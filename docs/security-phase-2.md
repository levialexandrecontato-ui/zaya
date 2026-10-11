# Homologação da Fase 2 — Zaya Fest

Data: 11/10/2026. Destinos: Supabase **frprtjjqazxbtqdtjvkh / Zaya Fest / sa-east-1**, Vercel **zayafest/zaya / prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ**, GitHub **levialexandrecontato-ui/zaya**, checkout `main`.

Este relatório registra a implementação da Fase 2. A publicação de produção anterior pertence à Fase 1; não constitui deployment deste código. Nenhum projeto Retorna, usuário Auth ou membership administrativa foi alterado.

## Banco e migrations

As quatro migrations homologadas da Fase 1 permanecem intactas. Três novas migrations, criadas pela CLI oficial e aplicadas exclusivamente ao projeto confirmado:

1. `20261011193745_phase2_catalog_availability.sql`: vínculo produto/composição, períodos operacionais configuráveis, intervalos e proteção de concorrência, CRUD com RLS, RPCs e cinco categorias iniciais.
2. `20261011200134_phase2_guard_cart_history.sql`: inspeção de produto preserva a cotação anterior; recursos antigos do carrinho também entram na ordem global de locks.
3. `20261011202145_phase2_confirm_quotes_and_restore_holds.sql`: confirmação explícita de preços alterados e restauração de holds existentes sem renovar prazo ou UUIDs.

Comparação integral remoto/local aprovada em 12 seções: enums, grants, tabelas, colunas, índices, Storage, policies, configurações, triggers, functions, constraints e privilégios padrão de functions futuras. Inventário final: **19 tabelas públicas, 3 privadas, 160 constraints além de NOT NULL, 70 índices, 85 triggers, 22 functions de aplicação e 43 policies incluindo Storage**. Todas as tabelas de aplicação usam RLS e FORCE RLS. Tipos TypeScript gerados pela CLI oficial do projeto real.

Tabelas reutilizadas diretamente: `categories`, `products`, `product_images`, `inventory_items`, `combos`, `combo_items`, `availability_blocks`, `availability_holds`, `booking_settings`, `bookings`, `booking_items` e `audit_logs`. As demais estruturas financeiras/pessoais da Fase 1 continuam preservadas. Novas tabelas somente privadas: `commerce_gateway` e `commerce_carts`; nenhuma tabela pública duplicada.

Novas RPCs públicas:

| RPC | Autorização e finalidade |
| --- | --- |
| `catalog_components` | Leitura dos nomes incluídos em produto público ativo; não expõe inventário interno |
| `commerce_cart` | Gateway anônimo restrito, chave exclusiva do servidor, identidade de carrinho e validação transacional |
| `admin_set_product_components` | Membership/sessão administrativa, RLS e composição atômica |
| `admin_save_product` | Salva produto e composição na mesma transação; rollback integral em erro |
| `admin_product_image` | Define principal ou arquiva imagem, sem DELETE destrutivo |

Wrappers públicos usam SECURITY INVOKER. Functions privadas que precisam consultar/ocupar recursos usam SECURITY DEFINER com `search_path` vazio, nomes qualificados e validação explícita da capacidade concedida. Nenhuma chave service role ou API com privilégio administrativo genérico foi introduzida. A aplicação não desativa RLS nem abre grants nas tabelas sensíveis para anon.

Novas proteções: FK `products.combo_id`; índice parcial `products_composition`; índice parcial `availability_holds_session`; exclusion constraint GiST `availability_holds_no_overlap` sobre recurso UUID e intervalo `[start_at,end_at)` para holds ativos/convertidos; checks de completude do período operacional e validade/finidade dos intervalos; triggers de período imutável de booking/hold/block e lock de composição. `btree_gist` usa schema `extensions`. Os guards originais de UUID, criação, histórico e auditoria continuam ativos.

## Admin

Catálogo permite criar/editar categorias, nome, slug, descrição, ordem e ativação; criar/editar produtos, preço, categoria, descrição, ordem, destaque e composição física. Desativação substitui exclusão de categorias/produtos. Estoque representa cada unidade física com UUID/código próprio e situação operacional.

Uploads usam o bucket comercial existente `zaya-product-images`. MIME, extensão, tamanho até 5 MB e assinatura binária são verificados no servidor. Caminhos usam UUID da entidade e UUID novo por arquivo; upload não sobrescreve objetos. Remover imagem arquiva o registro e preserva o arquivo para referências históricas. Principal é alterada atomicamente. Falha de vinculação remove somente o objeto novo órfão.

Calendário usa data e lista cronológica, com recursos, holds, bloqueios e reservas futuras. A indicação de conflitos registrados não substitui a verificação comercial do período completo. Bloqueios exigem início/fim, recurso e motivo; sua liberação preserva UUID, intervalo e histórico. Configurações editam somente a regra operacional nesta UI. Auditoria é somente leitura.

Cada página, DAL e ação administrativa verifica Supabase Auth + membership privada ativa + sessão válida; nenhuma decisão usa e-mail, flag ou localStorage. Auditoria deriva ator do Auth e não armazena senhas/secrets ou valores pessoais nos metadados de alterações.

## Catálogo, cache e Home

Categorias/produtos vêm do Supabase real. Dependências dos mocks foram removidas. As cinco categorias iniciais preservam as fotografias aprovadas; **nenhum produto, preço ou recurso comercial fictício foi cadastrado**. O admin deve inserir os dados reais antes de abrir o fluxo ao público.

SSR dinâmico na Home e no produto, com `React.cache` apenas dentro do request. Categorias e produtos são consultados em paralelo; imagens vêm na consulta aninhada dos produtos, sem N+1. Alterações aparecem na próxima navegação/refresh. O DAL administrativo consulta somente as tabelas necessárias à seção. Estados vazios/falha são explícitos e não substituídos por mocks.

Logo, cores, header pastel, Hero, tipografia e fotografias da Home foram preservados. Adições funcionais: carrinho no header, catálogo real e navegação para `/decoracoes/[slug]`. O produto possui galeria, preço total, descrição, categoria, componentes, data e ações objetivas.

## Carrinho e disponibilidade

LocalStorage contém somente `product_id`, `quantity` e data escolhida. Preços, totais, status, disponibilidade e confirmação nunca vêm desse armazenamento. Um cookie HttpOnly/SameSite Strict, restrito a `/api/cart`, guarda uma referência aleatória; o banco privado guarda apenas seu hash e expiração absoluta de duas horas. A chave exclusiva do gateway fica no servidor, com hash no banco; nenhum secret entra no bundle público.

Backend valida UUIDs, quantidade, duplicidade, data existente, limites de tamanho, produto/categoria/composição ativos, recursos físicos, bloqueios, reservas e holds. O preço é relido em `products.price_cents`; o sinal e restante informativos usam `booking_settings.deposit_percentage`. Mudança de preço permanece `PRICE_CHANGED` em refreshs automáticos até confirmação explícita. Mesmo essa confirmação revalida disponibilidade.

Recursos do carrinho e de sua ocupação anterior são bloqueados em ordem crescente de UUID. Produto, categoria, composição e componentes ficam protegidos na mesma transação. Um combo exige todos os recursos; dois produtos que compartilham uma unidade não podem ocupar essa unidade duas vezes no mesmo carrinho. Cada unidade física aceita quantidade um; várias unidades devem ser cadastradas individualmente.

Intervalos são semiabertos `[início,fim)` no fuso configurado. Sobreposição exata, parcial ou total impede avanço; intervalos imediatamente anterior/posterior são permitidos. Reservas antigas sem período definido são tratadas conservadoramente. Guards de banco serializam bloqueios e holds sobre o mesmo recurso, além da exclusion constraint.

**Continuar locação** cria somente holds de 15 minutos, com UUID próprio por recurso e tentativa própria. Pedidos repetidos e refresh preservam UUIDs/prazo; alterar período libera ocupação anterior e cria nova identidade. O deadline do carrinho não é renovado pelo frontend. Holds vencidos deixam de impedir a disponibilidade e são finalizados sob lock na próxima verificação; a agenda filtra os vencidos. O timestamp continua preservado para histórico. Nenhum checkout ou booking financeiro é criado.

## Matriz RLS e grants

| Tabelas | Anon | Authenticated comum | Admin com membership/sessão |
| --- | --- | --- | --- |
| `categories`, `products`, `product_images` | SELECT do catálogo ativo | Mesmo catálogo público | SELECT + INSERT/UPDATE sob RLS |
| `inventory_items`, `combos`, `combo_items`, `availability_blocks`, `booking_settings` | Sem acesso direto | Sem gerenciamento/leitura administrativa | SELECT + INSERT/UPDATE sob RLS; API restringe ações desta fase |
| `availability_holds` | Sem acesso direto | Somente leitura própria prevista na Fase 1 | Leitura administrativa; ocupação pública somente via gateway validado |
| `profiles`, `customer_addresses`, `bookings`, `booking_items`, `booking_status_history`, `payments`, `payment_attempts`, `refunds`, `notification_logs` | Negado | SELECT próprio conforme policies da Fase 1 | SELECT administrativo; escrita financeira permanece fora desta fase |
| `audit_logs` | Negado | Sem administração | SELECT; INSERT/UPDATE/DELETE diretos negados |
| `admin_memberships`, `commerce_gateway`, `commerce_carts` privados | Negado | Negado | Sem CRUD pela Data API; functions guardadas acessam somente o necessário |
| Storage comercial | Leitura pública | Leitura pública | INSERT/UPDATE/DELETE de objetos comerciais sob RLS |

Os três avisos INFO de RLS sem policies nas tabelas privadas são intencionais: deny-all na Data API. Não se adicionam policies permissivas para silenciar o Advisor. Privilégios padrão de novas functions continuam negando execução pública indiscriminada.

## Testes e limites da evidência

- `test:backend`: 21 grupos de schema, RLS, grants, integridade, identidade, snapshots e auditoria em PostgreSQL local descartável.
- `test:commerce`: 16 grupos de preço autoritativo, período não configurado, entradas inválidas, produto/categoria inativos, confirmação de preço, hold ativo/vencido, nova identidade ao mudar período, expiração absoluta, combo, conflitos/adjacência e autorização.
- `check:remote-schema`: comparação completa de objetos reais com todas as migrations locais aprovada.
- `check:remote-supabase`: Data API anônima real e probes SQL estruturais com rollback aprovados.
- `check-commerce-remote`: IDOR nos dois sentidos com UUIDs existentes, roles/claims SQL, permissões administrativas com membership/sessão real existente e auditoria. Transação revertida; nenhuma conta Auth ou membership criada/alterada. Esses contextos SQL não são um login HTTP com token assinado.
- Concorrência remota: duas conexões independentes disputaram o mesmo recurso/intervalo; uma aceitou e outra foi bloqueada. Um recurso técnico inativo/retirado e seu hold liberado permanecem para conservar auditoria e identidade. Não aparecem no catálogo público.
- QA de navegador: build de produção isolado, protocolo Auth/REST local e migrations/RLS PostgreSQL reais. Senhas sintéticas nunca são enviadas ao Supabase oficial. O recovery real da Fase 1 continua homologado manualmente pelo proprietário.

QA integrado aprovado em sete grupos: Home/catalogo e carrinho nas larguras 320, 375, 390, 430, 768, 1024 e 1440; produto/data/adicionar/quantidade/sinal/hold; persistência, conflito surgido depois do carrinho, confirmação de preço, desativação e remoção; cliente comum recusado e CRUD administrativo autorizado; preço/ordem/destaque/categoria; upload com formato recusado, foto válida, principal e arquivamento; agenda/configuração/logout. Nenhuma exceção no navegador ou credencial no output do servidor.

Regressão de recovery aprovada em 20 grupos no provider isolado, incluindo AMR, membership, PKCE, expiração/reuso, senhas diferentes/fracas, troca, novo login, refresh e logout. Com configuração oficial, 11 rotas administrativas recusaram anon; login/recovery sem sessão passaram em 375, 390, 430, 768 e 1440 sem erros de console.

Home final aprovada em 320, 375, 390, 430, 768, 1024, 1440 e 1920: imagens, ausência de overflow, menu, carrosséis, data, filtro, busca, carrinho, reserva futura, foco, transições, redução de movimento e texto ampliado. Console/requests sem erros; rota inexistente retorna 404. Escape respeita o campo search nativo, e o menu deixa teclado/foco para dialogs enquanto encerra sua saída.

## Qualidade final

| Check | Resultado |
| --- | --- |
| Lint completo e revisão dos últimos arquivos | Aprovado, zero warnings |
| TypeScript e tipos oficiais | Aprovado |
| PostgreSQL local | 21 grupos base + 16 grupos de comércio aprovados |
| RLS/IDOR e concorrência remotos | Aprovados, com limites de Auth descritos acima |
| Comércio/admin no navegador | 7 grupos integrados aprovados |
| Recovery administrativo | 20 grupos aprovados |
| Home/rotas/configuração real | 8 larguras da Home e 11 rotas protegidas aprovadas |
| Build de produção Next.js | Aprovado; rotas de aplicação renderizadas server-side |
| Auditoria de secrets | Aprovada em código, 20 artefatos públicos e logs; nenhum valor exibido |
| Diff e migrations anteriores | Sem erros de whitespace; quatro migrations anteriores intactas |

Relatórios e screenshots ficam em `test-results/`, ignorados pelo Git. Build final executado localmente em `http://127.0.0.1:3100` para os smoke tests; isso não é uma URL pública.

## Advisors

Security Advisor: **zero ERROR**, um WARN preexistente `auth_leaked_password_protection` e três INFO intencionais `rls_enabled_no_policy` nas tabelas privadas. [Proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) permanece desativada; nenhuma mudança de plano foi feita.

Performance Advisor: **zero ERROR/WARN**, 23 INFO de índices sem uso no banco ainda sem operação comercial. [Orientação do Advisor](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Índices de integridade/segurança não foram removidos para silenciar avisos de ausência de tráfego.

## Configuração e pendências

Nomes configurados: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `ZAYA_COMMERCE_GATEWAY_KEY`. O último é Secret server-side da Vercel Production. As três variáveis Mercado Pago existentes foram preservadas; somente seus metadados foram comparados, sem ler/exibir valores ou chamar API financeira.

O proprietário escolheu manter retirada/devolução configurável: os quatro campos operacionais **continuam NULL no banco oficial**. Configurá-los no admin antes de liberar locações. Cadastrar recursos, produtos, preços e fotos comerciais reais. Preview/Development ainda exigem decisão de isolamento; não usar projetos Retorna.

Fases futuras: Mercado Pago, Pix/cartão, webhook financeiro, WhatsApp API, OTP/conta do cliente, confirmação financeira, cancelamento, reembolso, saldo e notificações automáticas. Nenhuma delas foi iniciada.

Código versionado localmente em `main`; o SHA efetivo pode ser consultado com `git log -1 --format=%H` e consta no relatório final da conversa. **Push para GitHub e deployment de produção da Fase 2 não foram executados.** As migrations e a variável server-side de Production já estão preparadas no destino oficial.
