# Fase 2.5 — relatório local

Registro histórico do resultado local no commit `52cf0af1999cca705e15ca4551330424ab77b724`, anterior à autorização remota. A etapa posterior está documentada no [relatório de homologação remota](phase25-remote-report.md).

Implementação local concluída na branch `main`, sem push, deploy ou alteração de dados de produção. A aplicação da migration e a homologação remota permanecem pendentes de autorização. A produção continua na Fase 2.

## Arquitetura e experiência

React + SVG em camadas + Pointer Events, sem biblioteca de editor adicional. A decisão foi documentada antes da implementação: as ferramentas necessárias são imagens, seleção, drag, escala e camadas; Canvas é usado somente para exportar PNG. Cenário estático versionado `builder-scene-v1.svg`, com parede clara, piso neutro e iluminação suave.

Home, Header, Hero, cards e Footer não foram redesenhados. `/decoracoes/[slug]` mantém galeria, descrição, categoria, preço, data e disponibilidade. Produtos configurados oferecem **Montar minha decoração** e **Usar composição sugerida**. Produtos sem configuração válida mantêm o fluxo anterior; acesso direto ao montador apresenta retorno amigável.

O editor dedicado usa coordenadas normalizadas, escala limitada, camadas por grupo, controles por toque/teclado, restaurar, organizar, resumo e histórico de 40 operações. A entrada/saída, seleção e movimentação têm transições, com respeito a reduced motion. Undo/redo preserva obrigatórios e permissões. O total visual é estimativo; alteração de preço exige confirmação explícita do valor retornado pelo servidor.

Imagens da biblioteca usam lazy loading; o cenário usa variantes de 640 px e preloads dos selecionados e de até quatro itens da categoria atual. O drag altera somente a transformação SVG da camada por animation frame, sem escrita remota por frame. Persistência ocorre após a ação com debounce e fila serial. Não foram medidos FPS em aparelho físico.

## Migration e modelo

Nova migration: `supabase/migrations/20261012014403_phase25_visual_builder.sql`. As oito migrations anteriores permanecem intactas. Destino único preparado: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. A migration foi executada apenas no PostgreSQL isolado dos testes.

| Estrutura nova | Finalidade | Proteção |
| --- | --- | --- |
| `public.builder_components` | Biblioteca visual, asset, dimensões, defaults, preço e permissões | RLS + FORCE RLS; leitura pública somente de publicados; escrita por admin |
| `public.component_inventory_resources` | Pool de unidades físicas equivalentes | RLS + FORCE RLS; administração sem leitura pública |
| `public.product_builder_components` | Incluídos, obrigatórios, sugeridos e override por produto | RLS + FORCE RLS; leitura pública filtrada; escrita por admin |
| `zaya_private.builder_drafts` | Composição anônima, data, revisão e baseline de preço | Sem grants de tabela para API; posse validada pelo gateway/carrinho |
| `zaya_private.builder_snapshots` | Versões imutáveis da composição validada | Sem grants de tabela; append-only e bloqueio de truncate |

O schema isolado tem 23 tabelas públicas; o oficial ainda tem 20. Grants mínimos, constraints, índices nas FKs, IDs imutáveis e auditoria de alterações administrativas foram verificados nos testes. Não há tabela duplicada de estoque, carrinho, bookings ou holds.

Componente visual consome **uma** unidade disponível de seu pool. Recursos obrigatórios do kit sem representação visual continuam sendo alocados. Matching bipartido resolve pools sobrepostos; composição e unidades são verificadas na mesma transação do carrinho misto. Locks de unidades em ordem de UUID e a exclusão de períodos permanecem. Limites: 30 componentes por decoração, 20 drafts por carrinho e 100 seleções visuais no conjunto. Um conflito ou excesso de seleções evita executar o matching.

Preço base, incluídos, extras e overrides são resolvidos exclusivamente pelo banco. Nenhum preço/total/desconto do navegador é aceito. A seleção visual não cria hold. Continuar valida produto, componentes, data, período, unidades, bloqueios, bookings e holds, preservando o prazo existente sem renovação. A função anterior de carrinho é mantida e usada para itens sem draft.

Drafts são associados à capacidade aleatória HttpOnly do carrinho e protegidos contra IDOR e sobrescrita entre abas. Data e composição são recuperáveis mesmo com localStorage apagado; armazenamento sem espaço tem fallback em memória. A sessão anônima conserva o prazo absoluto já existente de duas horas. Snapshots privados guardam cenário versionado, geometria, assets, dimensões, preço base, preços dos componentes, flags comerciais e unidades escolhidas. Não foi criado booking; a arquitetura está preparada para a cópia histórica futura.

## Storage e administração

Mesmo bucket `zaya-product-images`, prefixo `builder-components/{component_id}/{uuid}.webp`. Pipeline independente aceita PNG, WebP e AVIF estáticos de até 4 MiB, valida MIME/extensão/decodificação/path, limita pixels e saída a 1600 px, remove metadados e preserva alpha. Não há flatten/background. Sharp foi alinhado a 0.35.5, também usado pelo Next instalado; a regressão de fotos comerciais passou.

Admin possui biblioteca Componentes, título/categoria/descrição, preço, dimensões, escala/camada, ativo/disponível, permissões, unidades equivalentes, preview e editor visual de posição. Upload real pelo formulário foi verificado no ambiente isolado, inclusive resultado WebP transparente. APIs exigem sessão e membership administrativa server-side, origem válida e RLS; anon e usuário comum foram recusados. Não houve mudança em Auth, membership ou variáveis existentes.

Variáveis utilizadas: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `ZAYA_COMMERCE_GATEWAY_KEY`. Nenhuma variável nova, service role no frontend ou integração Mercado Pago/WhatsApp/OTP.

## Qualidade e QA executados

| Verificação | Resultado |
| --- | --- |
| Lint / TypeScript | Passaram, sem ignorar erros |
| `pnpm build` | Passou, Next.js 16.3.8 / Turbopack |
| Backend / commerce / catalog | 53 grupos passaram |
| Builder SQL / imagens / estado | 17 + 4 + 4 grupos passaram |
| UI do montador | 14 grupos completos passaram |
| UI de regressão do comércio | 10 grupos completos passaram |
| Auditoria de secrets e diff | Passou; nenhuma credencial ou arquivo de ambiente real versionado |

QA do montador em Chromium com emulação Android: **320×568, 375×667, 390×844, 430×932, 768×1024 e 1440×1000**. Verificados ausência de overflow horizontal, footer e botões visíveis, modal admin e altura reduzida de 390×420 para simular teclado. WebKit com emulação iOS validou carga, seleção e footer. Reduced motion, localStorage sem espaço, recuperação com cache apagado, remoção animada, undo/redo, drag, escala, camadas, restaurar e exportação PNG real de 1200×800 passaram. Nenhuma exceção de navegador nos roteiros.

Preço alterado não criou hold antes da confirmação explícita. Depois da confirmação, o carrinho existente recebeu a composição validada; liberação/remoção passaram. Regressão cobriu Home, imagens, galeria/swipe, produto sem montador, data/disponibilidade, preço, carrinho, CRUD administrativo, adicionais, bloqueios, configurações, logout e proteção após logout. Alpha zero/parcial/opaco, PNG RGBA opaco e AVIF transparente foram verificados por decoder real.

Os testes executam as migrations reais em PostgreSQL/PGlite; somente serviços Auth/REST/Storage são fixtures locais. Testes de segundo visitante e pools sobrepostos passaram, mas **não substituem concorrência com duas conexões remotas**. Emulação de viewport/altura não substitui aparelho físico nem teclado real. Nenhum dado fictício foi cadastrado em produção.

Evidências ignoradas pelo Git: `test-results/builder-backend.json`, `builder-images.json`, `builder-state.json`, `builder-ui.json`, `commerce-ui.json`, `secret-audit.json`, screenshots `builder-*.png` e exportação `builder-export.png`.

## Advisors e pendências

Consulta somente de leitura confirmou o projeto oficial saudável, todas as tabelas de aplicação com RLS forçada e migration nova não aplicada.

Security Advisor atual: **0 ERROR**, **1 WARN conhecido** de [proteção contra senhas vazadas desativada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), e 3 INFO de tabelas privadas deliberadamente sem policies/grants públicos. Performance Advisor: **0 ERROR/WARN**, 20 INFO de índices ainda sem uso. Esses resultados são o **baseline anterior à migration**, não Advisors da Fase 2.5 aplicada.

Pendente: autorização para aplicar somente a migration nova no projeto oficial; comparar schema/grants/policies remotos, gerar tipos oficiais pela CLI, testar RLS/IDOR/concorrência com conexões reais e repetir Advisors após aplicação. Tipos locais do schema isolado são explicitamente provisórios. Não publicar o código antes dessa homologação e aprovação separada de push/deploy.

A revisão automática de aprovação rejeitou a aplicação remota por interpretar que o relatório local deve preceder qualquer publicação automática. Nenhuma migration nova foi aplicada e nenhuma tentativa por caminho alternativo foi feita. Não foi iniciada qualquer fase seguinte.
