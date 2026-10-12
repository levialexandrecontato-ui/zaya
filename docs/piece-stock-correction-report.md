# Correção da composição comercial e de estoque — Homem Aranha

> Registro da preparação antes da autorização específica. A execução autorizada e o estado real posterior constam em [piece-stock-remote-report.md](./piece-stock-remote-report.md); as pendências históricas descritas abaixo não representam o estado final.

Data: 12/10/2026. Projeto oficial: `frprtjjqazxbtqdtjvkh`, Zaya Fest, `sa-east-1`.

Implementação e homologação locais concluídas. A nova migration e a correção dos dados reais **não foram executadas**: a revisão automática de aprovação exigiu autorização específica para alterar guards/RPCs/publicação e aposentar o agregado em produção. Nenhum push, deploy, integração financeira, WhatsApp ou Fase 3 foi iniciado.

## Causa raiz e situação real

A consulta somente leitura confirmou que o combo exige HM001 e que os oito componentes visuais apontam para essa mesma unidade. Todos são opcionais, não obrigatórios e não selecionados por padrão. As oito camadas da composição oficial estão invisíveis. A tentativa de selecionar peças individualmente repete a demanda do agregado; a recusa do backend evita consumo duplicado.

HM001 (`386833d1-aba9-40bc-862f-379ef0d22b12`) continua ativo/available no Supabase real. Existem oito holds históricos, nenhuma ocupação vigente e nenhum booking_item histórico do produto/combo na consulta realizada. Nenhuma peça real adequada foi encontrada para substituir automaticamente o agregado; os demais registros de homologações anteriores estão arquivados/aposentados. Não foram reaproveitados.

| Componente real | Tipo atual | Estoque atual | Vínculo no modelo por peças | Decisão/ação necessária do admin |
| --- | --- | --- | --- | --- |
| Aro Homem Aranha | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir incluído/opcional e vincular aro/painel físico real |
| Baleiro | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir regra comercial e vincular baleiro físico real |
| Balões Aranha | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Decidir consumível ou estrutura reutilizável; vincular unidade somente se locação real |
| Boneco Homem Aranha | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir regra comercial e vincular boneco físico real |
| Mesa | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir regra comercial e vincular mesa física real |
| Número 6 LED | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Vincular LED real; configurar preço e eventual substituição por outros números |
| Planta decoração | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir regra comercial e vincular planta física real |
| Suporte Bolo | Opcional | Kit Homem Aranha HM001 | Inválido: agregado compartilhado | Definir regra comercial e vincular suporte físico real |

Os oito continuam `is_included=false`, `is_required=false`, `default_selected=false` em produção. Nenhuma classificação foi escolhida em nome do admin. UUIDs, imagens, dimensões, posições, cenários e presets reais permanecem intactos.

## Mudança local preparada

Migration: `supabase/migrations/20261012180303_physical_piece_composition.sql`. As dez migrations remotas anteriores não foram alteradas. A nova migration não cria unidades físicas, não semeia dados comerciais e não apaga tabelas/histórico.

- `inventory_items.resource_kind` distingue peça real e agregado legado. Agregado deve estar inativo/retired e seu UUID não pode voltar a representar uma peça.
- `builder_components.inventory_kind` distingue locação, consumível e visual. Consumível não bloqueia agenda; visual não bloqueia agenda e deve ter preço zero. Balões permanecem sem decisão comercial automática; não existe contagem fictícia de consumíveis.
- Admin → Catálogo → Editar decoração → Composição apresenta imagem, título, incluído/opcional, obrigatório, seleção inicial, remoção, preço adicional, modo de estoque, unidades físicas e situação do vínculo.
- O admin pode cadastrar unidades reais pelo estoque e vinculá-las. Retirar o último recurso de locação também desmarca a disponibilidade no montador. É possível salvar composição incompleta como rascunho inativo.
- Publicar/reativar/continuar com composição sem estoque válido é recusado pelo servidor, inclusive por alteração direta via Data API. O frontend apresenta “Vincule uma unidade de estoque antes de disponibilizar este item.”
- `admin_product_composition` salva vínculos/estoque/base atomicamente. `admin_composition_check` retorna problemas estruturais mediante autorização administrativa real. Guards diferidos validam o estado final da transação nas seis tabelas de composição/estoque.
- `DUPLICATE_INVENTORY_RESOURCE` é detectado antes do commit administrativo. Mensagem: “Este recurso de estoque já está sendo usado por outro item obrigatório desta decoração.”
- Uma peça do combo explicitamente representada por um componente incluído é contabilizada uma única vez. Base sem representação permanece obrigatória. Opcionais selecionados acrescentam suas unidades distintas; opcionais não selecionados não acrescentam estoque/preço.
- Pools de unidades equivalentes usam o matching existente: duas peças simultâneas precisam de unidades distintas. Alternativas visuais que compartilham pool só podem representar uma demanda quando o admin configura incompatibilidade explícita entre todas as alternativas; selecionar ambas é recusado.
- Números LED continuam componentes configuráveis. O número 6 não foi transformado em dependência estrutural do produto.
- O carrinho sem draft também utiliza a composição oficial inicialmente selecionada, impedindo omissão das peças incluídas em chamadas diretas.
- Preços e snapshots continuam calculados no servidor. Incluídos não recebem preço extra; consumível comercial pode acrescentar preço sem gerar hold de locação.
- Preservados os locks ordenados de recursos, matching, exclusão GiST, TTL absoluto, idempotência, bloqueios, snapshots, RLS, autenticação/membership e regras financeiras. Não houve alteração de Home/header/hero/assets.

## Remediação real proposta, ainda pendente

Script revisável: `scripts/remediate-homem-aranha.mjs`. A aplicação exige `--apply` e aprovação específica. O roteiro revalida projeto/ref, produto/slug, HM001, oito componentes, ausência de ocupações/contratos ativos e compartilhamentos antes de escrever.

Em uma transação, a proposta é deixar Homem Aranha inativo e sua composição em rascunho; desabilitar temporariamente os oito componentes no montador; arquivar somente seus vínculos com HM001 e o vínculo HM001 do combo; marcar HM001 inativo/retired/aggregate. Mantém UUIDs, holds históricos, assets, geometria e flags comerciais. Não cria peças. Depois o admin cadastra/vincula unidades reais e decide as regras comerciais antes de republicar.

Essa proposta **não foi aplicada**. HM001 e Homem Aranha permanecem no estado real descrito acima. A migration isolada também não corrige silenciosamente os dados atuais.

## Homologação local

| Verificação | Resultado |
| --- | --- |
| Lint, sem warnings | Passou |
| TypeScript | Passou, sem ignorar erros |
| Build de produção Next | Passou |
| Auditoria de secrets e bundle | Passou; nenhum arquivo `.env` rastreado/secret encontrado |
| Backend/RLS existente | 94 grupos passaram |
| Composição por peças | 16 grupos adicionais passaram |
| QA Next + PostgreSQL + RLS + provider local | 11 grupos da demonstração e 10 do comércio passaram |
| Viewports | 320, 375, 390, 430, 768, 1024 e 1440; sem overflow nos editores testados |
| WebKit/iOS e Chromium/Android | Emulação local passou; não representa teste em aparelho físico |
| Imagens | Upload autorizado PNG/JPG, conversão WebP/alpha, preview e preservação de assets passaram |
| Regressão visual | Presets, cenários, capa/referência, posições, variante acompanhada, animações e persistência passaram |
| Segurança UI | Admin por UUID/membership, refresh/logout/proteção, upload inválido/grande e anon bloqueados |

Casos novos: incluído com unidade própria; opcional com unidade própria; seleção/não seleção do LED; obrigatório/não removível; base representada uma vez; duas associações duplicadas; opcional sobreposto à base; preços sem duplicação; recurso ausente em rascunho; tentativa de publicar/reativar incompleto; mutação direta que tenta contornar guard; visual/consumível sem unidade de locação; componente compartilhado entre produtos com hold vigente; agregado sem reativação/reaproveitamento; hold expirado liberado sob lock; alternativas LED incompatíveis e publicação inicial incompatível recusadas.

Concorrência local: duas sessões HTTP independentes chamaram `/api/cart` simultaneamente para a mesma data/peças; exatamente uma recebeu `HELD`, a outra `NEEDS_REVIEW`; nenhuma unidade foi duplicada. O provider local serializa transações no PGlite. Portanto **o teste real com duas conexões PostgreSQL concorrentes da nova migration ainda está pendente**, assim como a nova homologação RLS/IDOR remota. A prova remota de concorrência da fase anterior não foi apresentada como prova desta mudança.

As seis tabelas solicitadas continuam com RLS/FORCE RLS nos testes locais: `inventory_items`, `combo_items`, `builder_components`, `component_inventory_resources`, `product_builder_components`, `product_builder_layouts`. Policies/grants existentes foram preservados; anon/usuário comum/metadados de admin falsificados não ganham autorização. Novas RPCs exigem membership validada no servidor. Nenhuma chave privilegiada foi adicionada ao frontend.

Os tipos oficiais existentes não foram editados manualmente nesta correção. `database.pending.types.ts` foi gerado do catálogo PostgreSQL descartável para as duas novas colunas/RPCs, sobre a base oficial existente. Após aplicar no projeto real, é necessário regenerar os tipos pela CLI oficial e remover essa ponte temporária. Isso permanece uma pendência antes de publicar.

## Advisors oficiais, consulta somente leitura

Executados novamente em 12/10/2026, no schema oficial **anterior à nova migration**:

- Security: zero ERROR; somente o WARN conhecido [Leaked Password Protection Disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Cinco INFO de RLS sem policy nas tabelas privadas, com acesso direto bloqueado por projeto.
- Performance: zero ERROR/WARN; treze INFO de [índices ainda não utilizados](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Nenhum índice foi removido.
- Nenhum novo ERROR/WARN crítico nessa consulta. Advisors **após a nova migration** ainda precisam ser executados; não é possível homologar remotamente um schema ainda não aplicado.

## Próximo passo que exige aprovação

Autorizar exclusivamente a migration `20261012180303_physical_piece_composition.sql` e a remediação descrita de Homem Aranha/HM001 no projeto `frprtjjqazxbtqdtjvkh`, seguida por tipos oficiais, schema/RLS/IDOR/concorrência remotos e Advisors. Sem cadastrar estoque fictício, escolher incluídos/consumíveis, push ou deploy.

A revisão automática de aprovação rejeitou essas ações por alterarem guards/RPCs/publicação e dados operacionais de estoque em produção sem autorização específica para a mudança preparada. A autorização solicitada é para esse escopo concreto; o projeto real continua sem alterações desta correção enquanto ela não for concedida.
