# Homologação remota — composição por peças / Homem Aranha

Data: 12/10/2026. Executada após autorização específica para a migration e remediação preparadas no relatório `piece-stock-correction-report.md`. O usuário posteriormente dispensou o teste de concorrência que exige uma nova peça real, mantendo a proibição de inventar estoque.

## Destino e migration

Supabase oficial: **Zaya Fest**, `frprtjjqazxbtqdtjvkh`, região `sa-east-1`, estado saudável. Antes de escrever, o catálogo remoto foi comparado com as dez migrations anteriores: nenhuma divergência inesperada.

Aplicada exclusivamente pela CLI oficial, com dry-run que exigia uma única migration pendente:

`20261012180303_physical_piece_composition.sql`

Registrada uma única vez em `supabase_migrations.schema_migrations`, com nome `physical_piece_composition`. Histórico remoto agora contém onze migrations. SHA-256 do arquivo aplicado:

`ce229bbd4fd2fe72369eca17974db2b8749e56c53f647fe7c9a16e96573bad51`

O arquivo permaneceu idêntico após a aplicação. Migrations antigas intactas, sem DROP destrutivo, seeds, criação de estoque ou alteração de Vault/credenciais.

## Schema resultante

Comparação integral do catálogo oficial com o schema local aprovado: tabelas, colunas/defaults/NOT NULL, enums, constraints, índices, triggers, corpos/configurações/privilégios das functions, policies, grants, Storage, configurações financeiras e defaults de EXECUTE passaram.

Contagem da comparação: **24 tabelas públicas**, **234 constraints** (NOT NULL comparado nas colunas), **90 índices**, **123 triggers**, **54 funções selecionadas públicas/privadas**, **61 policies**, incluindo Storage. RLS e FORCE RLS permanecem em todas as tabelas públicas.

As duas novas colunas e suas constraints:

- `inventory_items.resource_kind`: `piece`/`aggregate`; agregado precisa estar inativo e retired; UUID agregado não pode virar peça.
- `builder_components.inventory_kind`: `rental`/`consumable`/`visual`; elemento puramente visual deve ter preço zero.

RPCs públicas novas: `admin_composition_check` e `admin_product_composition`, ambas SECURITY INVOKER, sem EXECUTE para anon/PUBLIC/service_role; authenticated pode chamar, mas autorização depende de membership administrativa ativa e sessão válida no servidor. A verificação privada `zaya_private.product_inventory_issues` não tem EXECUTE para os papéis da API.

Os guards `physical_composition_guard` nas seis tabelas observam o estado final da transação. Duplicações são recusadas mesmo em rascunho; outros problemas de estoque impedem publicação. Guard de ativação impede reativar produto com composição incompleta. Guard de identidade impede reaproveitar UUID agregado. Locks ordenados, matching de unidades equivalentes, exclusão GiST, TTL absoluto, snapshots, idempotência e regras financeiras foram preservados.

## Remediação efetivamente executada

Executado somente o roteiro preparado `scripts/remediate-homem-aranha.mjs --apply`. A checagem anterior confirmou ausência de ocupações/contratos ativos e compartilhamento inesperado dos componentes.

**HM001 — Kit Homem Aranha**:

- UUID preservado: `386833d1-aba9-40bc-862f-379ef0d22b12`.
- `is_active=false`, `status=retired`, `resource_kind=aggregate`.
- Vínculo agregado do combo e oito vínculos físicos dos componentes arquivados.
- Oito holds históricos preservados; zero ocupações vigentes; nenhuma linha histórica apagada.
- Reativação, mudança para `piece` e associação via RPC como peça de locação recusadas nos testes remotos.

**Decoração Homem Aranha**, `homem-aranha`:

- UUID preservado: `7bf7c927-15f1-4e04-9864-3a5298870c3f`.
- Produto `is_active=false`, composição `status=draft`.
- Os oito componentes foram temporariamente desabilitados no montador (`available_in_builder=false`).
- UUIDs, imagens, dimensões, posições, cenários, presets e flags comerciais preservados. O hash da geometria/cenário/dimensões é igual ao anterior.
- Os oito continuam opcionais, não obrigatórios e não selecionados por padrão. Nenhum preço comercial foi alterado.
- A concessão administrativa/membership, usuários, senhas e chaves não foram modificados. A remediação gerou registros de auditoria no banco.

| Componente | Incluído/opcional atual | Vínculo físico atual | Ação manual necessária |
| --- | --- | --- | --- |
| Aro Homem Aranha | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular aro/painel real |
| Baleiro | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular baleiro real |
| Balões Aranha | Opcional | Nenhum ativo; HM001 arquivado | Decidir consumível ou estrutura reutilizável; somente locação real exige unidade |
| Boneco Homem Aranha | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular boneco real |
| Mesa | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular mesa real |
| Número 6 LED | Opcional | Nenhum ativo; HM001 arquivado | Vincular LED real e configurar preço/alternativas; nenhum número hardcoded como obrigatório |
| Planta decoração | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular planta real |
| Suporte Bolo | Opcional | Nenhum ativo; HM001 arquivado | Definir regra comercial e vincular suporte real |

O admin precisa cadastrar as unidades reais, vincular recursos e decidir incluídos/opcionais/consumíveis antes de republicar. A decoração **não foi reativada**.

## Probes remotos e matriz RLS

Onze grupos passaram no novo roteiro remoto. Nenhum usuário, unidade de estoque, produto, objeto de Storage ou reserva foi criado para esses probes. As tentativas administrativas e o gateway de teste ficaram exclusivamente em uma transação com `ROLLBACK`; a verificação final confirmou o estado remediado intacto.

| Tabela | RLS/FORCE RLS | Anon escreve | Authenticated sem admin escreve | Admin |
| --- | --- | --- | --- | --- |
| inventory_items | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, constraints e identidade |
| combo_items | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, guards de composição |
| builder_components | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, validação do pool |
| component_inventory_resources | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, unicidade e publicação válida |
| product_builder_components | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, identidade e composição |
| product_builder_layouts | Ativos | Bloqueado | Bloqueado/zero linhas | Membership e sessão, versão e publicação válida |

Verificações remotas efetivas:

- HTTP Data API real com publishable key: Homem Aranha inativo não é exposto; `builder_ready=false`; novas RPCs e writes anônimos nas seis tabelas recusados.
- Admin: contexto SQL de uma sessão administrativa real já existente, com UUID/membership ativa, conseguiu consultar os oito problemas `MISSING_INVENTORY_RESOURCE` e salvar a configuração comercial inalterada apenas como rascunho incompleto no probe revertido. Nenhuma senha solicitada ou novo login/Auth criado.
- Publicação/reativação: recusadas pela RPC de composição, por UPDATE direto via permissões da Data API e pela RPC da demonstração quando seus guards diferidos são avaliados. Rascunhos incompletos são permitidos; publicação comercial válida não é.
- Duplicação: constraint de associação duplicada recusou repetição. A função de matching real recusou duas demandas com o mesmo UUID e sobreposição de um opcional com recurso obrigatório. UUIDs existentes foram usados apenas como identificadores do algoritmo; nenhuma unidade foi ativada/alocada nesses probes.
- IDOR administrativo: produto inexistente, componente de estoque não associado ao documento e tentativa de mudar identidade do vínculo recusados.
- Contexto authenticated sem membership/sessão administrativa, com metadados falsos de admin: RPCs e writes recusados; sem acesso a reservas/holds/auditoria de outros usuários; helper privado inacessível. Esse probe de papel SQL não foi apresentado como novo login de cliente via Auth.
- Anon: catálogo inativo oculto, seis tabelas sem permissão de escrita, RPCs admin/helper privado protegidos, gateway inválido recusado.
- Disponibilidade/hold: `builder_selection` retornou `PRODUCT_INACTIVE`; `commerce_cart(..., hold)` retornou `NEEDS_REVIEW` e item `PRODUCT_INACTIVE`; nenhum hold de HM001 criado.
- Auditoria real da aposentadoria/inativação confirmada. Grants, constraints, índices, policies e corpos das funções correspondem exatamente ao schema aprovado.

Não foi possível repetir uma locação positiva, hold positivo/expiração ou IDOR entre dois carrinhos ativos sobre peças reais, pois não há unidade individual ativa. Essas situações passaram na suíte local; não foram apresentadas como nova homologação positiva remota. Nenhum estoque de testes foi ativado/criado no projeto oficial.

**O teste remoto de concorrência com duas solicitações simultâneas sobre uma unidade física real ficou PENDENTE porque, após a aposentadoria do HM001, ainda não existe uma nova unidade física real cadastrada pelo admin. Nenhum estoque fictício foi criado para satisfazer o teste.**

Essa pendência foi mantida por orientação explícita posterior do usuário. O teste de duas requisições HTTP simultâneas passou no ambiente local isolado (um HELD e um NEEDS_REVIEW), cujo provider serializa transações; ele não substitui a prova remota com duas conexões PostgreSQL reais.

## Tipos, qualidade e runtime

Tipos oficiais gerados pela CLI a partir das 24 tabelas do projeto real, incluindo as novas colunas/RPCs. Removidos o arquivo e o gerador temporários de tipos pendentes; todos os imports utilizam `database.types.ts` oficial. Nenhum `any`/ignore de TypeScript foi usado para permitir build.

| Verificação | Resultado |
| --- | --- |
| Lint | Passou, sem warnings |
| TypeScript | Passou |
| Testes locais de backend/RLS/imagens/estado/composição | 110 grupos passaram |
| UI isolada da demonstração e comércio | 11 + 10 grupos passaram |
| Build local de produção | Passou, todas as rotas compiladas |
| Auditoria de secrets/fontes/bundle/logs | Passou; `.env` e credenciais não rastreados |
| Runtime local de produção + Supabase oficial | Home/SSR/imagens em 320, 375, 390, 430, 768, 1024, 1440; sem overflow/exceções |
| Produto/montador Homem Aranha inativo | Rotas públicas retornam 404 no runtime local conectado ao banco real |
| Proteção administrativa no runtime real | Anon redirecionado para login; API de composição 401; login/recovery renderizam, sem sessão recovery |
| Site já publicado, GET somente leitura | `https://www.zayafest.com.br`: Home 200, Homem Aranha/produto e montador 404, `/admin` 307 para login, `/admin/login` 200; nenhum deploy |

A Home e seus componentes visuais não foram editados. QA da demonstração preservou capa/referência, cenários, presets, transformações, variantes, animações, persistência e conversão WebP com alpha. Testes mobile incluíram emulação WebKit/iOS e Chromium/Android; não se trata de aparelhos físicos. Login/refresh/logout positivos foram revalidados na UI isolada; novo login real com senha não foi solicitado nesta etapa.

## Advisors após a mudança

- **Security Advisor:** zero ERROR; apenas o WARN conhecido [Leaked Password Protection Disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Cinco INFO de [RLS sem policy em tabelas privadas](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), com acesso direto bloqueado conforme a arquitetura existente.
- **Performance Advisor:** zero ERROR/WARN; treze INFO de [índices ainda não utilizados](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Nenhum índice removido.
- Nenhum novo ERROR/WARN crítico. Nenhuma alteração de Auth settings foi feita para suprimir o WARN conhecido.

## Encerramento e diferenças entre ambientes

Schema oficial e local aprovado sem divergência inesperada. Dados reais agora refletem somente a remediação autorizada. O frontend publicado na Vercel continua na versão anterior, porque **não houve push ou deploy**; a nova UX administrativa permanece local até uma futura autorização de publicação.

Branch local `main`, HEAD `23efb5cc313125cd3e8cb99b1b9b2152dcff63a3`; alterações de implementação, tipos e relatórios permanecem no workspace, sem novo commit nesta etapa. Nenhuma alteração de domínio, Vercel, variáveis, preços comerciais, decisões dos oito componentes, outros produtos, RLS, Mercado Pago, WhatsApp ou Fase 3.

Execução encerrada antes de qualquer push/deploy. Pendências: cadastro de peças reais, decisões comerciais manuais, posterior homologação dos fluxos positivos/concorrência remota com essas peças e eventual publicação sob nova autorização.
