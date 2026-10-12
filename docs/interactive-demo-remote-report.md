# Homologação remota — Foto Interativa / Fase 2.5

Data: 12/10/2026. Implementação aprovada: 23efb5cc313125cd3e8cb99b1b9b2152dcff63a3, branch main.

A homologação técnica passou no Supabase oficial. Existe uma pendência comercial no produto real, descrita abaixo. Não houve push ou deploy. A nova aplicação foi testada em build Next de produção local, ligado ao banco real; isso não constitui publicação na Vercel.

## Destino e migration

Projeto Zaya Fest, ref frprtjjqazxbtqdtjvkh, sa-east-1, ACTIVE_HEALTHY. Identidade/região/link verificados antes da mutação. Aplicada exclusivamente 20261012080905_interactive_product_demo.sql, posterior a 20261012014403_phase25_visual_builder. Histórico oficial contém as dez migrations esperadas.

SHA-256 do SQL aprovado: 0d46579d494c7d02b452c345db498da91240d94df08194b5e41fba07b26adee0. Arquivo idêntico ao blob do SHA aprovado; nenhuma migration antiga foi editada. Revisão integral e dry-run da CLI identificaram exatamente uma migration pendente. Aplicação por Supabase CLI db push com ref explícito, linked, skip-vault e sem seed/roles/include-all. Nenhum DROP destrutivo, alteração de IDs históricos, remoção de locks/exclusões ou segredo no SQL.

Mudanças: product_builder_layouts; cinco atributos físicos/de preset em builder_components; três controles de vínculo em product_builder_components; official_version no draft privado; RPCs admin_product_demo e builder_selection; validação de layout/condicionais; snapshot versão 2. Vínculos existentes foram importados preservando os defaults, com área compatível de 600×400 cm. Drafts e snapshots históricos não foram apagados. A auditoria registra ator/colunas alteradas, não um histórico completo de cada layout anterior.

## Schema e tipos oficiais

As 12 seções de comparação passaram, antes e depois dos testes/limpeza: tabelas, colunas/NOT NULL, constraints, índices, triggers, functions, enums, policies, grants, configurações financeiras, bucket e privilégios padrão de funções. Zero diferença entre o schema remoto e as migrations locais.

24 tabelas públicas e cinco privadas com RLS + FORCE RLS; 223 constraints sem duplicar NOT NULL; 90 índices; 115 triggers; 47 funções de aplicação; 61 policies incluindo Storage. Contagens abrangem public e zaya_private conforme o comparador. Constraints GiST, bloqueios, locks ordenados e TTL continuam presentes. Funções futuras não concedem EXECUTE a PUBLIC por padrão.

Tipos regenerados por pnpm db:types diretamente do projeto oficial. O output oficial substituiu os tipos provisórios, sem ajustes manuais: formatação/campos/RPCs e relação única product_builder_layouts→products agora corretamente isOneToOne=true. Typecheck executado imediatamente e novamente ao final, ambos aprovados.

## Testes e evidências

| Roteiro | Resultado | Evidência local ignorada pelo Git |
|---|---|---|
| Configuração/segurança/estoque SQL remoto | passed; 16 grupos | test-results/interactive-demo-remote.json |
| Concorrência PostgreSQL: duas conexões | passed; 5 grupos | test-results/builder-concurrency-remote.json |
| Auth comum A/B, Data API e IDOR remoto | passed; 14 grupos | test-results/rls-idor-real.json |
| Produto comercial real e mobile | passed; 6 grupos | test-results/demo-public-real.json |
| Admin autenticado e uploads reais | passed; 7 grupos | test-results/demo-admin-real.json |
| Admin WebKit, Storage anon e logout | passed; 3 grupos | test-results/demo-final-real.json |
| Fluxo completo de kit QA isolado | passed; 4 grupos | test-results/demo-flow-real.json |
| Regressão foto/editor em banco isolado | passed; 8 grupos | test-results/interactive-demo-ui.json |
| Regressão comércio em banco isolado | passed; 10 grupos | test-results/commerce-ui.json |

Os testes SQL de configuração/segurança/estoque usam fixtures transacionais com ROLLBACK integral: sessão administrativa existente/fresca, versão otimista, layout completo, foreign UUID/scene/IDOR, payload apenas por IDs, required/incompatibilidade, configuração inativa, posições oficiais e condicionais, dimensões manuais preservadas, preço autoritativo, bloqueios, expiração, snapshot imutável e nenhum estoque reservado apenas por selecionar/mover visualmente.

Duas contas Auth temporárias reais, com tokens assinados/refresh, comprovaram ausência de admin mesmo com user_metadata falsificada. Login no admin e 11 rotas foram negados server-side; novos RPCs de configuração e INSERT de layout foram negados pela Data API. IDOR positivo/negativo A/B para profiles, addresses, bookings, items, payments e refunds passou em ambas as direções. Todas as contas/sessões temporárias foram removidas, preservando os dois usuários e duas memberships administrativas existentes. Nenhuma senha foi solicitada, copiada ou persistida.

O roteiro antigo de IDOR precisava de fixtures compatíveis com a Fase 2: holds com início/fim, bloqueio em intervalo distinto e UPDATE avaliado também por zero linhas afetadas sob RLS. Inserts de operações receberam documentos válidos para testar autorização, sem confundir erro de NOT NULL com proteção de acesso. Apenas o roteiro foi corrigido; grants/policies/constraints antigos permaneceram intactos. Diagnóstico da CLI limita-se a SQLSTATE e nomes de identificadores, sem saída bruta.

Concorrência: duas conexões PostgreSQL reais verificaram NOWAIT, espera sob lock e exclusão GiST, com rollback. Também houve duas requisições HTTP simultâneas ao carrinho do produto real e duas ao builder do kit QA: exatamente uma obteve HELD, a outra foi negada por indisponibilidade. Repetir o hold preservou expires_at; todos os holds das sessões de teste foram liberados.

Kit QA com unidades físicas próprias: foto interativa→seleção de incluído obrigatório/opcional→condicionais→refresh→Continuar→carrinho→preço server-side→hold→refresh/revalidação→liberação→remoção, além do snapshot oficial imutável e concorrência, passaram contra o Supabase real. O setup privilegiado desses fixtures ficou somente no processo Node; a aplicação/browser manteve seu cliente público e gateway server-side normais.

Admin real: login manual seguro, refresh, membership server-side, editor/capa/cenário, posições, undo/redo, posição condicionada independente e persistência/versionamento. PNG transparente foi enviado pela rota administrativa ao Storage oficial e recuperado como WebP com alpha e pixel transparente preservados. JPG de cenário foi convertido, associado ao próprio produto QA e removido da configuração. MIME inválido, arquivo grande e produto inexistente foram rejeitados. Storage anônimo e comum negaram uploads. Logout real, refresh após logout, acesso direto /admin/componentes/catalogo e API administrativa negados.

Home, catálogo, produto, fotos, galeria, data, disponibilidade, carrinho, estoque, adicionais, calendário/bloqueios e Auth também passaram nos 18 grupos de regressão de navegador com provider/banco isolados. Esses testes isolados não são apresentados como provas remotas. As rotas administrativas reais de estoque/calendário/configurações/auditoria/biblioteca renderizaram com os dados oficiais. A galeria do produto comercial tem uma foto; navegação com várias fotos/fallback foi coberta pelos testes isolados.

## Mobile e limites

Chromium e WebKit: 320, 375, 390, 430, 768, 1024 e 1440 px. Foto pública, opcional, resumo/drawer, modal/editor, scroll, ausência de overflow horizontal e rodapés com safe-area passaram. Altura reduzida de 420 px simulou o espaço do teclado; prefers-reduced-motion foi validado. Screenshots em test-results/demo-official/.

WebKit administrativo usou HTTPS efêmero de loopback porque cookies Secure não são enviados pelo WebKit no HTTP local. Certificado apenas de QA, sem mudança nos cookies/proteções da aplicação. Sessão transferida entre engines somente em memória. Isto é emulação WebKit/Chromium, não execução em aparelho iPhone/Android físico, nem confirmação de todas as versões de Safari.

## Advisors

Security: zero ERROR e nenhum WARN novo; apenas [Leaked Password Protection Disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), já conhecido. Cinco INFO de RLS sem policy em tabelas privadas correspondem à negação direta por design, com acesso pelos gateways autorizados.

Performance: zero ERROR/WARN; 15 INFO [unused_index](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index), contra 20 antes. Não foi removido nenhum índice para silenciar INFO; a comparação de schema confirma os índices esperados.

## Qualidade e secrets

Lint e TypeScript aprovados. 94 grupos locais backend/comércio/catalog/upload/builder/foto/compatibilidade e 18 grupos de navegador aprovados. Build Next de produção aprovado com os tipos oficiais, mantendo SSR e as rotas. Auditoria final verifica fontes, scripts, docs, migrations, arquivos rastreados e bundle público; nenhuma secret encontrada. .env/.env.local, arquivos temporários, chaves de teste e build continuam ignorados. Nenhum service_role/secret em NEXT_PUBLIC_ ou cliente browser. Sem ts-ignore/any acrescentado para ocultar incompatibilidade. Home/hero/design/componentes de produto não foram alterados nesta homologação.

Variáveis usadas apenas pelos nomes: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, ZAYA_COMMERCE_GATEWAY_KEY. Sem alteração nas variáveis existentes da Vercel/Supabase ou credenciais financeiras/Meta.

## Limpeza

Registros QA do editor e kit completo foram identificados por HOMOLOGACAO REMOTA, receberam UUIDs novos e foram arquivados/desativados. Zero produto/componente QA ativo; zero hold QA ativo. Unidades QA próprias retiradas de uso. Audits, snapshots, assets e referências históricas preservados. Não houve dados fictícios deixados como ofertas permanentes, reutilização de UUIDs ou alteração de usuários/memberships/cadastros comerciais existentes.

## Pendência comercial e gate de publicação

O produto real Decoração Homem Aranha tem oito bindings ativos, todos opcionais (is_included=false, is_required=false, default_selected=false). Cada componente utiliza uma unidade que já está na composição física obrigatória do kit. Assim, selecionar o opcional pede novamente a unidade obrigatória: o backend retorna COMPONENT_UNAVAILABLE e não reserva a mesma peça duas vezes. Esse comportamento foi confirmado por HTTP/navegador. A composição sugerida atual fica vazia por preservar esses defaults.

O admin precisa distinguir os itens já incluídos no kit dos opcionais com estoque adicional, revisar os vínculos/unidades, seleção sugerida e composição visual oficial. Não marquei automaticamente itens como incluídos nem alterei preço/estoque/cadastro comercial. A continuação positiva do produto comercial e sua fidelidade visual permanecem pendentes desse cadastro e de revalidação. O fluxo técnico positivo completo foi comprovado com kit QA isolado, não apresentado como aprovação da configuração comercial real.

A aplicação nova não está publicada. Testes reais ocorreram no build local de produção ligado ao Supabase oficial; o frontend da Vercel ainda é a versão anterior. SHA local HEAD permanece 23efb5cc313125cd3e8cb99b1b9b2152dcff63a3; a main remota verificada permanece 2d9a9e2744cfcb7bae03e865f2a30261b0fc2791. Alterações locais de tipos oficiais/roteiros/relatório estão sem commit. Nenhum push/deploy, alteração de domínios ou nova fase/integracão foi executado.

Homologação técnica concluída; gate comercial não é declarado integralmente aprovado. Publicação depende da aprovação explícita posterior, com a pendência de cadastro comercial acima registrada.

## Matriz de RLS/grants públicos

Grants permitem chegar à tabela; as policies ainda limitam linhas/ações. INSERT/UPDATE de operações exigem admin com membership e sessão fresca. SELECT de clientes exige ownership. Nenhuma concessão administrativa decorre apenas de login ou user_metadata. As cinco tabelas privadas negam acesso direto às roles API; gateways validam suas próprias capacidades.

| Tabela | RLS/FORCE | Grants anon | Grants authenticated | Policies |
|---|---|---|---|---|
| audit_logs | Sim/Sim | — | SELECT | admin_read |
| availability_blocks | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| availability_holds | Sim/Sim | — | SELECT | admin_read |
| booking_items | Sim/Sim | — | SELECT | authorized_read |
| booking_settings | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| booking_status_history | Sim/Sim | — | SELECT | admin_read |
| bookings | Sim/Sim | — | SELECT | authorized_read |
| builder_components | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, combined_read, public_read |
| categories | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, authorized_read, catalog_read |
| combo_items | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| combos | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, authorized_read, catalog_read |
| component_inventory_resources | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| customer_addresses | Sim/Sim | — | SELECT | authorized_read |
| inventory_items | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| notification_logs | Sim/Sim | — | SELECT | admin_read |
| payment_attempts | Sim/Sim | — | SELECT | admin_read |
| payments | Sim/Sim | — | SELECT | authorized_read |
| product_addons | Sim/Sim | — | INSERT, SELECT, UPDATE | admin_insert, admin_read, admin_update |
| product_builder_components | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, combined_read, public_read |
| product_builder_layouts | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, combined_read, public_read |
| product_images | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, authorized_read, catalog_read |
| products | Sim/Sim | SELECT | INSERT, SELECT, UPDATE | admin_insert, admin_update, authorized_read, catalog_read |
| profiles | Sim/Sim | — | SELECT | authorized_read |
| refunds | Sim/Sim | — | SELECT | authorized_read |
