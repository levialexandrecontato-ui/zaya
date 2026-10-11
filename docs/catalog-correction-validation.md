# Correção do catálogo da Fase 2 — homologação

Destino exclusivo: Supabase **Zaya Fest**, `frprtjjqazxbtqdtjvkh`, `sa-east-1`. Branch local: **main**, baseada na versão publicada `73f56701c848bddcd9fd6fcea11e02ca0f586434`. O remoto foi consultado e corresponde a essa base. Esta correção não executa push/deploy; o código novo necessita publicação posterior. O banco oficial já recebeu a migration compatível com a versão publicada.

## Implementação

O editor de decoração possui Informações, Fotos da decoração, Disponibilidade, Adicionais disponíveis e Exibição em seções recolhíveis. Salvar/fechar permanecem acessíveis; o modal respeita `100dvh` e safe areas. Seleção múltipla com previews funciona antes do primeiro salvamento. Estado parcial mantém o UUID criado e permite tentar novamente sem duplicar o produto. Descrições das fotos também são persistidas pelo salvamento geral.

As fotos continuam em `product_images`, no bucket existente `zaya-product-images`. Limite: **20 fotos ativas**, **5 MB por arquivo**, **40 milhões de pixels na decodificação**. O servidor confere extensão, MIME e conteúdo com o decoder sharp; orienta, remove EXIF e converte para WebP de até 2400 px. JPG/PNG/WebP foram testados; AVIF permanece permitido quando decodificável. Nome original não forma o caminho: `product/{UUID}/{UUID}.webp`.

A primeira foto é principal. A exclusão parcial existente impede duas principais ativas. RPC administrativa serializa operações com lock no produto e suporta principal, alt text, ordem e arquivamento. Remover a principal promove a primeira ativa por `sort_order`, criação e UUID. Arquivos arquivados são preservados; somente uploads novos sem registro podem ser removidos como compensação. Uma foto já registrada não é reenviada caso apenas a leitura posterior da galeria falhe. Reabrir o editor consulta a galeria atual.

Cards usam a principal e seu alt text. A página de produto oferece galeria com scroll-snap, navegação por toque/teclado e thumbnails; sem autoplay ou biblioteca de carrossel. Next/Image permite exclusivamente o host configurado e o caminho público do bucket, com redirects desativados. Logo, Hero e fotos locais das categorias mantêm os arquivos e comportamento visual aprovados. Produto e fotos vêm de consulta aninhada, sem N+1 de consultas por foto.

## Estoque e adicionais

**Itens de estoque usados por este kit** usa o texto solicitado e representa a composição obrigatória `products.combo_id → combos → combo_items → inventory_items`. Cada unidade física continua separada e participa da disponibilidade. Estoque não ganhou fotos comerciais obrigatórias.

**Adicionais disponíveis** usa o texto solicitado e associa SKUs separados através de `product_addons`: UUID, produto base, produto adicional, preço específico opcional em centavos, ativo, ordem, arquivamento e timestamps. O alvo precisa de composição física própria. O banco impede autorreferência, ciclos e troca dos produtos sob o mesmo UUID. Administração permite adicionar, remover, ativar/desativar, ordenar e alterar preço. Reintroduzir uma associação arquivada mantém seu UUID e histórico.

A escolha pública e a aplicação do preço específico estão **preparadas e documentadas, ainda não liberadas**. Nenhum extra é apresentado como disponível ao cliente. A futura seleção deve validar associação/estado/preço no servidor e enviar todos os SKUs selecionados à mesma transação de disponibilidade. Teste local comprovou que um extra com recurso ocupado é recusado, enquanto o kit base com composição independente continua disponível. Não houve alteração nas funções de disponibilidade, holds, locks ou exclusão GiST.

## Migration, RLS e Storage

Migration criada pela CLI oficial, revisada e aplicada com verificação do projeto, vínculo e dry-run:

`supabase/migrations/20261011223536_phase2_catalog_photos_and_addons.sql`.

As sete migrations anteriores permaneceram intactas. A assinatura publicada de `admin_product_image` continua compatível e passa a usar a RPC nova. Tipos TypeScript foram gerados pela CLI a partir do projeto oficial.

| Estrutura | Anon/usuário comum | Admin autorizado |
| --- | --- | --- |
| Produtos/fotos | Leitura do catálogo público ativo conforme policies existentes | CRUD permitido pelas policies administrativas |
| Estoque/composição | Sem administração | Composição obrigatória e estoque conforme regras existentes |
| `product_addons` | Anon sem grant de leitura; usuário comum sem linhas/mutações | SELECT/INSERT/UPDATE com membership e sessão válidas; sem DELETE |
| Storage comercial | Leitura pública | INSERT/UPDATE/DELETE conforme policies existentes |
| RPC de fotos | Anon sem EXECUTE; authenticated exige admin validado | Operações com conferência do produto e da foto |

Nova tabela usa ENABLE + FORCE RLS, três policies administrativas, grants explícitos e os guards de UUID/criação/truncate/auditoria existentes. Funções novas usam SECURITY INVOKER e `search_path` vazio. Auth continua baseado em Supabase Auth + membership privada + sessão viva, validado server-side e no banco. Nenhuma autorização por e-mail, flag React ou localStorage. Nenhuma service role na aplicação/browser.

O schema remoto corresponde ao local nas **12 seções** verificadas: **20 tabelas públicas, 168 constraints além de NOT NULL, 74 índices, 91 triggers, 25 funções de aplicação e 46 policies incluindo Storage**. Defaults de execução de funções futuras continuam fechados.

## Validação

| Verificação | Resultado |
| --- | --- |
| Lint | Passou, zero warnings |
| TypeScript | Passou, tipos oficiais; nenhum erro ignorado |
| Backend/RLS/integridade | 21 grupos passaram |
| Carrinho/disponibilidade/holds | 16 grupos passaram |
| Fotos/adicionais/estoque/RLS/IDOR | 13 grupos PostgreSQL passaram |
| Decoder de imagens | 3 grupos passaram |
| Comércio/admin no navegador | 10 grupos integrados passaram |
| Recovery/Auth | 20 grupos passaram; senha/usuários reais intactos |
| Home | 8 larguras, imagens/menu/data/filtro/busca/foco/movimento reduzido/404; sem erros |
| Configuração real anônima | 11 rotas admin protegidas; login em 5 larguras e recovery sem sessão recusado |
| Schema remoto | 12 seções correspondentes, RLS/grants/functions/Storage preservados |
| Sondagens remotas de catálogo | Data API anônima e contexto PostgreSQL sem sessão autorizada recusados; somente leitura |
| Build de produção | Passou; páginas dinâmicas e rotas compiladas |
| Secrets | Fontes, artefatos públicos e logs aprovados; `.env`/temporários/builds continuam ignorados |

Casos de fotos: múltiplas antes do primeiro save, preview, principal, troca, promoção após remoção, ordem, alt individual/global, galeria vazia, arquivamento, limite de 20, JPEG/PNG/WebP válidos, arquivo grande, MIME divergente, corrupção, UUID inválido, traversal e IDOR. Usuário comum autenticado e anon não podem fazer upload ou administrar adicionais. Estoque inclui associação/remoção com auditoria e rejeição de composição vazia/inválida. Adicionais incluem preço/ordem/ativação/arquivamento, preço negativo, ausência de composição, ciclos, associação imutável e recurso ocupado.

QA de editor/galeria: **320, 375, 390, 430, 768, 1024 e 1440 px**. Ações com pelo menos 44 px, sem overflow; salvar permanece acessível também com altura reduzida a 420 px para simular a área disponível com teclado. A Home inclui também 1920 px. Screenshots e resultados em `test-results/`, ignorados. Trata-se de Chromium automatizado, não teste em aparelho físico. O roteiro distingue cancelamentos normais de RSC (`net::ERR_ABORTED`) de erros HTTP/rede, que continuam causando falha.

O teste isolado limpa exclusivamente suas cópias de `src/public` dentro de `.infra-temp`, com verificação dos caminhos, para não compilar arquivos removidos do projeto. Fixtures, senhas e sessões sintéticas ficam somente no provider local. Nenhum dado comercial fictício, usuário Auth ou membership foi criado/modificado em produção nesta correção. Sondagens reais não substituem um novo teste manual de upload administrativo após publicação.

## Advisors e publicação

Security Advisor: **0 ERROR**, **1 WARN conhecido** `auth_leaked_password_protection`, **3 INFO** intencionais nas tabelas privadas sem policies. Não surgiu novo ERROR/WARN. [Proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) permanece desativada.

Performance Advisor: **0 ERROR/WARN**, **24 INFO** de índices sem uso, incluindo os índices novos. Nenhum índice de integridade foi removido para silenciar ausência de tráfego. [Documentação do Advisor](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

Nenhum domínio, projeto ou valor de Environment Variable da Vercel foi alterado. Nomes usados continuam `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `ZAYA_COMMERCE_GATEWAY_KEY` server-side. Variáveis Mercado Pago permanecem intocadas. Destino de futura publicação continua `zayafest/zaya`, `prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ`. SHA do commit local consta no relatório da conversa e pode ser obtido com `git log -1 --format=%H`. Não há novo deployment desta correção.

Fase 3, pagamentos, Mercado Pago, WhatsApp/Meta, OTP de cliente e checkout não foram iniciados. Próxima etapa de publicação exige enviar o commit e verificar o admin real na produção; escolha pública de adicionais continua uma evolução separada.

## Arquivos alterados

- Editor: `src/components/admin/CommerceAdmin.tsx`, `ProductEditor.tsx`, `ProductPhotos.tsx`, `ProductAddons.tsx`, `catalog-request.ts`; `src/app/admin/admin.module.css`, `src/app/globals.css`.
- APIs/dados: `src/app/admin/api/catalog-image/route.ts`, `src/app/admin/api/commerce/route.ts`, `src/lib/admin/commerce-data.ts`, `src/lib/admin/product-photos.ts`, `src/lib/catalog/uploads.ts`, `src/lib/catalog/data.ts`, `src/types/catalog.ts`, `src/lib/supabase/database.types.ts`.
- Catálogo/imagens: `src/components/ProductGallery.tsx`, `ProductRental.tsx`, `FeaturedProducts.tsx`, `CategorySection.tsx`, `Hero.tsx`, `Logo.tsx`; `next.config.ts`.
- Banco: a migration nova identificada acima.
- Testes: `scripts/test-catalog-admin.mjs`, `test-catalog-upload.mjs`, `check-catalog-real.mjs`, `check-commerce-ui.mjs`, `check-admin-recovery.mjs`, `check-ui.mjs`, `check-remote-schema.mjs`, `generate-db-types.mjs`, `test-backend.mjs`; `tests/backend/commerce-http.mjs`, `tests/backend/isolated-build.mjs`.
- Dependências/CI/documentação: `package.json`, `pnpm-lock.yaml`, `.github/workflows/ci.yml`, `README.md`, `docs/catalog-photos-addons.md`, este relatório. Sharp já instalado foi promovido a dependência de runtime, na mesma versão fixada; nenhum SDK financeiro foi adicionado.
