# Fase 2.5 — arquitetura antes da implementação

O montador usa React com SVG em camadas e Pointer Events. A cena é um SVG estático de parede/piso claros. SVG foi escolhido em vez de React Konva porque esta versão precisa de imagens, seleção, drag e escala, sem desenho livre: evita dependência adicional, mantém SSR do App Router e permite uma UI acessível paralela. A imagem final é exportada por Canvas 2D apenas sob demanda; o editor não depende de Canvas no servidor.

## Modelagem e compatibilidade

Novas estruturas: `builder_components`, `component_inventory_resources` e `product_builder_components`. Componente visual é um modelo de apresentação, enquanto seus recursos são unidades físicas alternativas. Uma seleção consome uma unidade disponível desse pool; nunca todas. Recursos sem representação visual na composição comercial continuam obrigatórios. Componentes incluídos representam os respectivos recursos do kit e podem substituí-los por uma unidade equivalente disponível. Remover um incluído permitido não gera desconto: preservamos o preço base e as regras financeiras.

Rascunhos ficam em `zaya_private.builder_drafts`, associados ao carrinho privado já existente. O browser recebe apenas UUID do draft e versão; a posse depende da capacidade aleatória HttpOnly do carrinho, que nunca é enviada em JSON nem exposta ao editor. Há controle de revisão para impedir sobrescrita silenciosa entre abas. Posições são normalizadas, com escala e camada limitadas pelas configurações atuais do componente. Máximo: 30 componentes por composição e 40 operações no histórico local.

O item do carrinho existente ganha somente `builder_draft_id` opcional. Sem esse campo, o gateway delega à função homologada da Fase 2, preservada sem alteração. Carrinhos mistos são cotados e alocados em uma única transação, com os mesmos locks ordenados de unidades físicas, exclusão de sobreposição, bloqueios, bookings e holds. Não há uma segunda tabela de estoque, carrinho, reservas ou holds. Alterações visuais não reservam nada. Continuar chama o gateway existente com ação hold para o carrinho inteiro antes de abrir o carrinho.

Preço base mais extras é resolvido exclusivamente no banco. O browser envia IDs e coordenadas, nunca preços. Uma cotação anterior é mantida para detectar PRICE_CHANGED até confirmação explícita. O snapshot inclui títulos, assets, dimensões, coordenadas, preços atuais, data e unidades escolhidas. Versões ficam na tabela privada append-only `builder_snapshots`, sem alteração de versões anteriores; o draft referencia a última composição validada. Uma futura reserva copiará esse snapshot; não há criação de booking, pagamento, OTP ou WhatsApp nesta fase. A alocação usa matching bipartido com caminhos aumentantes para resolver pools sobrepostos sem depender de uma escolha gulosa. O carrinho aceita até 100 componentes visuais no conjunto de suas composições.

## Segurança e mídia

Mesma autorização administrativa por UUID/membership/sessão real. Escritas administrativas são SECURITY INVOKER com RLS, auditoria, IDs imutáveis e arquivamento. Funções privadas de draft/cotação usam a capacidade server-side já existente, sem service role no frontend. Tabelas novas têm RLS e FORCE RLS; links físicos e drafts não têm leitura pública. Grants mínimos e índices nas FKs.

Usamos o bucket existente e paths `builder-components/{component_id}/{uuid}.webp`. Um pipeline dedicado aceita PNG/WebP/AVIF estáticos, verifica extensão/MIME/decodificação/tamanho, remove metadados e preserva alpha. Componente ativo e disponível exige asset válido registrado. Não se altera o pipeline de fotos comerciais nem o bucket.

## UX e verificações previstas

Home intacta. Produto mantém galeria/data/disponibilidade; com configuração válida oferece os dois caminhos para a rota dedicada `/decoracoes/[slug]/montar`. Sem configuração mantém o fluxo atual. O editor usa 100dvh, safe areas, cena central, seletor inferior por categorias, resumo e footer sticky. Drag pinta somente a camada ativa por frame; persistência após a ação, com debounce. Há undo/redo, escala por controle, camadas por grupo, restaurar, organizar, animações de entrada/saída e reduced motion.

Admin ganha biblioteca Componentes, upload transparente, relação a unidades físicas, campos comerciais e editor visual de defaults; produto ganha vínculos e regras de seleção. QA incluirá 320x568, 375x667, 390x844, 430x932, 768x1024, Chromium/WebKit quando disponíveis, altura reduzida, testes de estado, alpha, RLS/IDOR e concorrência. Teste emulador não será apresentado como teste de dispositivo físico.

Novas migrations somente; nenhuma migration aplicada será editada. Aplicação remota exclusivamente em `frprtjjqazxbtqdtjvkh`, depois de testes SQL isolados. Não haverá push ou deploy automático.

## Estado de homologação

A implementação e os testes usam a migration nova em PostgreSQL isolado. A revisão automática de aprovação bloqueou sua aplicação remota por interpretar que o relatório local deve preceder qualquer publicação. A migration não foi executada no projeto oficial; a autorização será solicitada com o resultado local concreto. Os tipos do schema isolado estão identificados como provisórios e serão substituídos pela CLI oficial depois da aplicação autorizada.

A transparência é verificada por pixels com alpha zero, parcial e opaco, incluindo PNG e AVIF. Sharp foi alinhado em 0.35.5 com a versão usada pelo Next instalado, eliminando duas versões nativas diferentes. O upload do montador não usa flatten nem background; fotos comerciais mantêm o pipeline anterior e têm sua própria regressão.

O snapshot referencia `/images/builder-scene-v1.svg` e inclui preço base, componentes, incluído/obrigatório, preços resolvidos e unidades físicas selecionadas. Mudanças futuras no cenário devem criar outra versão do asset. Imagens antigas são preservadas, permitindo reconstrução da versão histórica. Exportação PNG é um preview visual, sem criar booking ou upload de arquivos de cliente.

Referências consultadas: [Pointer Events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events), [React Konva](https://konvajs.org/docs/react/index.html), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e documentação local da versão instalada do Next.js.
