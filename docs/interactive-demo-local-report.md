# Homologação local — Foto interativa da decoração

Entrega em `main`, baseada em `2d9a9e2744cfcb7bae03e865f2a30261b0fc2791`. O SHA final desta entrega é informado na resposta e pode ser consultado com `git rev-parse HEAD`.

**Somente local. Sem push, deploy, migration remota, alteração de variáveis ou cadastro de dados em produção.** Supabase verificado: Zaya Fest / `frprtjjqazxbtqdtjvkh` / `sa-east-1`. Destinos GitHub e Vercel permanecem `levialexandrecontato-ui/zaya` e `zayafest/zaya`. Nenhuma integração ou regra financeira da Fase 3 foi iniciada.

## Arquitetura e experiência pública

`/decoracoes/[slug]/montar` apresenta camadas DOM/CSS com Next/Image, em preview quadrado, usando exatamente as posições oficiais do produto. A câmera considera todos os itens preparados, inclusive opcionais, mantém fit uniforme sem recortes e não muda ao selecionar/remover. Medidas físicas definem o tamanho relativo; resolução do arquivo não determina centímetros.

O cliente vê **Sua decoração**, itens incluídos/obrigatórios, remoção dos permitidos e **Você também pode adicionar**, com categorias e preços estimados. Um incluído removido pode ser adicionado novamente. Obrigatórios não podem ser removidos; retirar um incluído não concede desconto. Opcionais entram nas posições preparadas, sem reorganizar os demais. Combinações incompatíveis são bloqueadas na UI e no banco. O admin pode configurar uma posição principal e uma alternativa condicionada à presença de um acompanhante do mesmo produto; somente as camadas com essa regra mudam. A mesma seleção resolve a mesma variante no frontend e no banco. A câmera considera ambas as posições e não muda ao selecionar itens.

Arrastar, redimensionar, rotação, camadas, undo/redo, organizar e exportar desapareceram do público. Entrada/saída usam fade e escala `.94 → 1`, com reduced motion. Há categorias por toque, targets de pelo menos 44px, rodapé acessível, `100dvh`, safe-area e o texto: “Prévia ilustrativa. As proporções representam aproximadamente os itens reais.”

O browser envia somente IDs, revisão e data. O gateway valida origem, limites, UUIDs, capacidade de sessão e relações; o banco deriva geometria, preço e disponibilidade. Drafts continuam privados, com revisão otimista e persistência no servidor. Carregamento cancelado não injeta estado de uma instância anterior. Alteração da versão oficial exige atualização da demonstração antes de continuar. Continuar valida o carrinho inteiro e usa os holds existentes.

## Admin, capa e composição

O editor da decoração organiza Informações, Fotos, Cenário do montador, Componentes, Demonstração interativa, Disponibilidade e Exibição, preservando também os adicionais anteriores.

**Montar demonstração / Editar demonstração** carrega os vínculos e a capa principal salva. A composição inicial é determinística por categoria/tipo, medidas, slots, prioridade, ordem e vínculos. Os slots e prioridades anteriores são reutilizados; posições salvas são preservadas ao abrir. Gerar novamente exige confirmação explícita. Não há reconhecimento automático da fotografia nem serviço externo de IA; o admin faz o alinhamento final com os assets reais.

O editor oferece referência com opacidade de 0 a 100% (40% inicial), comparação por overlay, drag com atualização DOM por frame, campos de posição/escala/rotação/camada/slot/prioridade, centralização, alinhamento, restauração de item/última versão e undo/redo. **Posição quando acompanhado / Na companhia de** permite escolher o componente e editar sua posição alternativa; **Posição quando sozinho** mantém a posição principal. Somente salvar faz a mutação da composição. Ajustes muito distantes da escala física e posições fora da área mostram avisos. Salvar e reabrir preserva transformações por produto, sem alterar os defaults globais do componente.

A composição oficial usa camada por `component_id`, com `x/y`, escala, rotação, camada, slot, visibilidade inicial e prioridade. Itens não selecionados ficam representados no editor para preparar suas posições. A versão é otimista e alterações administrativas são auditadas pelo modelo existente (ator e colunas alteradas). Fechamento/cancelamento dos modais aninhados não fecha o editor de produto nem submete o formulário por acidente.

## Cenários, medidas e Storage

O cenário neutro `builder-scene-v2.svg` é o padrão para novas demonstrações, com área inicial de 300×240 cm configurável. O asset antigo `builder-scene-v1.svg` e a área de 600×400 cm são mantidos nas composições importadas e nos snapshots anteriores.

Cenário próprio oferece upload, preview, substituição e volta ao padrão. Usa o bucket existente `zaya-product-images`, em `product-scenes/{product_id}/{uuid}.webp`. JPG/PNG/WebP/AVIF estático, até 5 MB e 40 milhões de pixels: decode completo, orientação, remoção de metadata e WebP otimizado. O cenário é associado na mesma gravação da configuração; assets antigos não são apagados e continuam disponíveis para histórico.

Componentes continuam em `builder-components/{component_id}/{uuid}.webp`, com PNG/WebP/AVIF até 4 MB, limite de pixels e preservação de alpha. O teste HTTP enviou PNG transparente pelo admin, recebeu WebP com alpha e confirmou pixel transparente. Upload anônimo foi negado no endpoint e diretamente no Storage; MIME inválido e payload de 6 MB foram rejeitados.

Os campos existentes `width_cm` / `height_cm` são as medidas reais. Foram adicionados `depth_cm`, `component_type`, `dimension_source`, `preferred_slot` e `render_priority`. Presets implementados para os painéis, arranjos/arcos, mesas, pedestais, bandejas, displays/personagens, números e plantas especificados. Categoria e tipo são distintos. Medida manual não muda ao trocar tipo; **Restaurar tamanho sugerido** é explícito. Teste confirmou proporção 4:1 entre 120 e 30 cm.

## Banco, segurança e compatibilidade

Nova migration local: `20261012080905_interactive_product_demo.sql`, criada pela CLI oficial. Nenhuma migration anterior foi editada.

- `product_builder_layouts`: uma configuração por produto, cenário, área física, status, versão e lista oficial de camadas. FK para produto com índice UNIQUE, além da PK.
- Biblioteca: tipo, origem da dimensão, profundidade, slot e prioridade, sem duplicar medidas existentes.
- Vínculos: `can_customer_remove`, `alternative_slot` e `incompatible_with` com validação de vínculo/IDs.
- Draft privado: versão oficial utilizada. Dados históricos não são apagados.
- RPC administrativa invoker com sessão/membership fresca, revisão otimista, proteção de produto/IDs e validação por trigger também para gravação direta na Data API.
- RPC de seleção protegida pela chave de gateway server-side e capacidade de carrinho; o cliente não fornece preço/geometria confiável.

RLS e FORCE RLS em todas as 24 tabelas públicas locais. Anon: SELECT de composição configurada de produto público. Authenticated: leitura pública ou admin; INSERT/UPDATE dependem de admin fresco. Sem DELETE/TRUNCATE ou grants novos para service role. Funções privadas começam sem EXECUTE público e as permissões do gateway são explícitas. Constraints, triggers, auditoria e índices existentes de estoque/holds são preservados.

A migration importa cuidadosamente os defaults dos vínculos existentes, preservando área antiga, drafts, snapshots e assets. Preços server-side, matching de unidades físicas, locks ordenados, exclusão GiST, períodos e prazo dos holds são mantidos. O snapshot novo captura configuração oficial, cenário, medidas físicas/efetivas, transformações canônicas e seleção. Snapshots antigos continuam imutáveis.

Os tipos mantêm a base oficial da CLI e incluem extensões geradas a partir do PostgreSQL local. A geração oficial do schema novo depende da aplicação remota da migration. `pnpm db:types` recusa substituir os tipos por um schema remoto ainda incompleto.

## Evidências locais

| Verificação | Resultado |
| --- | --- |
| Lint com zero warnings | Passou |
| TypeScript sem ignorar erros | Passou |
| Build de produção | Passou |
| Auditoria de secrets (source e bundle público) | Passou, valores não exibidos |
| Backend/Fase 1 | 21 grupos passaram |
| Comércio/intervalos/holds | 16 grupos passaram |
| Catálogo/adicionais/imagens | 16 grupos passaram |
| Compatibilidade do builder, alpha e histórico | 25 grupos passaram |
| Foto interativa/modelo/presets/IDOR/variantes | 15 grupos passaram |
| Migration com dados anteriores | Passou, drafts/snapshots preservados |
| Roteiro público/admin da foto interativa | 8 grupos passaram |
| Regressão comercial no navegador | 10 grupos passaram |

Testes executam todas as migrations, RLS e constraints em PostgreSQL isolado, com Next em modo produção e provider HTTP local. Recursos/usuários/arquivos sintéticos só existem nessas fixtures locais. Dois visitantes disputando o mesmo estoque produziram um hold e uma indisponibilidade, com exclusão e prazo preservados; esta etapa não reexecutou probes de concorrência em conexões remotas do Supabase.

Viewports públicos: 320×568, 375×667, 390×844, 430×932, 768×1024, 1024 e 1440. Admin também testado em 320/375/390/430/768 e altura reduzida de 420px. Chromium com Android/touch e WebKit com iOS/reduced motion; emulação, não aparelhos físicos. Nenhuma exceção de browser nos roteiros aprovados. Imagens comerciais, galeria swipe, Next/Image, foto principal, addons, calendário/bloqueios, persistência, Auth comum/admin e logout/proteção revalidados.

QA visual: capturas em `test-results/interactive-demo/`, incluindo comparação com a capa no admin e preview público. Fixtures procedurais verificam ferramentas, medidas, fit, posição e transparência; não constituem homologação da fidelidade das decorações comerciais reais. Essa fidelidade exige vincular os recortes reais e aprovar a composição no admin. Não foi feita afirmação de reconstrução exata ou matching por IA.

## Advisors oficiais e pendências

Security Advisor do projeto oficial: **0 ERROR**, **1 WARN** conhecido de [proteção contra senhas vazadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), e 5 INFO das tabelas privadas sem policies (isoladas da API e sem grants).

Performance Advisor: **0 ERROR / WARN**, 20 INFO de [índices ainda sem uso registrado](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Nenhum novo WARN crítico no schema remoto atual.

Esses Advisors descrevem o schema atualmente aplicado; não substituem Advisors após a migration nova. Para homologação remota/publicação posterior: aplicar exclusivamente a migration no projeto oficial, gerar os tipos oficiais, comparar schema, reexecutar RLS/IDOR/concorrência e Advisors; configurar composições reais e testar em aparelhos físicos. **Nenhum push/deploy foi executado nesta entrega.**
