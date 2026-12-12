# Fase 3A — relatório local

**Registro da homologação local original.** O rollout remoto foi autorizado posteriormente; a migration foi aplicada e os tipos oficiais gerados. O overlay/generator locais mencionados neste registro foram substituídos pelos tipos oficiais e um ajuste de nullable args da RPC. Estado atual e gates de publicação: [relatório remoto](phase3a-remote-report.md).

Base oficial: `f8e5e3687720c10a6013c480c568ce91c8e4baf8`, branch `main`.

Destino futuro exclusivo: Supabase Zaya Fest `frprtjjqazxbtqdtjvkh`; Vercel `zayafest/zaya`. Nesta etapa não houve acesso/mutação em banco de produção, push, deploy, provisionamento de envs Meta, verificação na Meta ou envio real.

## Reservas

- Listagem server-side, 50 registros por página, ordenação estável por criação/UUID interno, filtro exato por código público e status do schema existente. Links usam apenas `public_code`.
- Dados: cliente, WhatsApp mascarado, nomes históricos dos itens, evento, total, status da reserva, resumo dos pagamentos registrados e criação. Não há CPF/endereço/UUID exibidos na listagem.
- Detalhe autenticado: cliente, telefone normalizado, e-mail/CPF existentes, endereços cadastrados, itens e preços históricos, total/sinal/saldo previstos, vencimento, retirada/devolução, criação/confirmação, histórico de status, pagamentos e últimos 100 eventos de auditoria da reserva/itens/pagamentos.
- `requireAdmin` precede a resolução do código em ambas as consultas. Auth é verificado no servidor, seguido de membership ativa e sessão Auth válida no banco. Código conhecido, e-mail e claims editáveis não concedem autorização.
- O schema não tem endereço escolhido/snapshot vinculado à reserva. A interface identifica os endereços como cadastros atuais do cliente. Não foi inventada uma coluna de endereço contratual.
- Não há coluna `financial_status`. A tela resume os pagamentos existentes sem criar um estado financeiro persistido, presumir quitação ou modificar regras/valores.
- `Falar no WhatsApp` gera somente `https://wa.me/` + dígitos validados. `Copiar número` usa Clipboard com fallback amigável; não envia mensagens.

## Destinatários administrativos

Reutiliza `booking_settings`, cuja leitura/escrita já é administrativa e protegida por RLS. A nova RPC `admin_notification_settings` exige a autorização existente, é SECURITY INVOKER e atualiza apenas os três campos de notificação e o autor da alteração.

Número 1 é exigido para habilitar destinatários; Número 2 é opcional e depende do primeiro. `libphonenumber-js@1.13.15`, metadata completa (`max`), valida Brasil/internacional, sem extração de texto arbitrário/extensões. Armazena E.164, não a formatação digitada, e rejeita duplicatas após normalização. Para internacional, a interface orienta usar +código de país.

A constraint do banco valida estrutura E.164, existência do principal e distinção; a validação de país/número ocorre no handler server-side. Auditoria existente registra nomes de colunas, não os números. Nenhum endpoint público lê estes destinatários. O flag configurável prepara a próxima etapa: não há gatilho automático nesta implementação.

## Migration local

`supabase/migrations/20261012202932_phase3a_admin_reservations_meta.sql`, criada pelo fluxo oficial `supabase migration new`, aplicada somente em PostgreSQL descartável.

SHA-256 do arquivo: `af2e87b3783303df8c1772be4ce2b4592e169c9e635af199b6d9d21ff092499f`. O schema local resultante tem 24 tabelas públicas e 6 privadas, todas com FORCE RLS. As 61 policies existentes foram preservadas; nenhuma policy nova de acesso público aos destinatários/recibos foi adicionada.

- `booking_settings`: `admin_notification_enabled`, `admin_notification_phone_1`, `admin_notification_phone_2`; constraints de destinatários e RPC admin.
- `bookings`: índice de leitura administrativa `(created_at DESC,id)`; nenhuma coluna/regra comercial alterada.
- `notification_logs`: reutiliza `provider_reference` como provider message ID. Adiciona provider, recipient E.164, language/event, chave de idempotência, hash de payload, accepted/delivered/read/failed timestamps, erro sanitizado e updated_at.
- `customer_id` passa a aceitar NULL exclusivamente para notificação administrativa Meta com destinatário válido; não se cria um cliente fictício. CHECK usa comparação NULL-safe. As leituras de notification_logs continuam administrativas, inclusive quando a mensagem se relaciona à reserva de um cliente.
- Status acrescentam `delivered` e `read`, preservando os antigos. Identidade/contexto e provider ID são imutáveis; estados de entrega não regridem. Idempotency key é UNIQUE; `(provider,provider_reference)` tem unicidade parcial.
- Nova tabela **privada** `zaya_private.meta_webhook_events`: fingerprint SHA-256, provider message ID, kind/status, timestamp, código numérico sanitizado e vínculo opcional ao log. Não guarda raw body, texto inbound, contatos ou tokens. FORCE RLS, nenhum grant direto para anon/authenticated/service_role, proteção contra DELETE/TRUNCATE e alteração de identidade.
- RPCs `meta_notification_command` e `meta_whatsapp_ingest`: wrappers públicos SECURITY INVOKER e implementações privadas com search_path vazio. As implementações privadas precisam operar sobre o ledger fechado; por isso usam SECURITY DEFINER com capability obrigatória verificada **antes** de qualquer processamento.
- A capability é a `ZAYA_COMMERCE_GATEWAY_KEY` server-side existente, com hash no gateway privado. Não foi criado cliente service role, secret key ou nova variável privilegiada. RPCs não executam rede, pagamentos, reservas nem alterações no estoque; o wrapper não é uma API de envio.
- Não foram editadas migrations antigas, enfraquecidas policies ou alteradas memberships. O único DROP substitui a constraint de status por outra que mantém todos os estados anteriores; nenhum dado/tabela é apagado.

O arquivo `database.types.ts` oficial permanece inalterado. `database.phase3a.types.ts` é um overlay gerado do catálogo PostgreSQL descartável por `scripts/generate-phase3a-local-types.mjs`. Depois da aplicação remota autorizada, será necessário gerar os novos tipos oficiais e retirar o overlay.

## Templates aprovados

Fonte: definição do painel Meta fornecida pelo proprietário nesta conversa. Nomes centralizados em `src/lib/notifications/templates.ts`, marcado server-only.

| Template | Language / header | Body, na ordem exata | Evento futuro |
|---|---|---|---|
| `zaya_nova_locacao_admin_v2` | pt_BR / Nova Locação | cliente, decoração, data, total BRL, status, public_code | BOOKING_CREATED |
| `zaya_locacao_confirmada_admin` | pt_BR / Locação confirmada | cliente, decoração, data, total BRL, sinal recebido BRL, public_code | DEPOSIT_CONFIRMED |

Ambos: botão **Ver reserva**, URL dinâmica, índice **0**, parâmetro dinâmico **1**, base `https://zayafest.com.br/admin/reservas/`. O payload envia um parâmetro `text` com **somente o sufixo public_code**, separado dos seis parâmetros do body. Não envia URL completa nem UUID. Cabeçalhos estáticos não precisam de componente dinâmico.

Os exemplos ABC123/ZAYA-2026 da aprovação Meta não alteram a constraint comercial já existente. Reservas reais continuam usando `ZF-` seguido de no mínimo seis dígitos. O sexto parâmetro do body deve corresponder ao sufixo do botão.

## Cliente Meta

`sendWhatsAppTemplate` é server-only, sem chamador comercial ou endpoint de envio nesta fase. Valida destinatário já normalizado, registry, seis parâmetros não vazios e limitados, public code e idempotency key. Usa endpoint HTTPS fixo Graph, versão configurável e ID numérico; token somente em Authorization Bearer, nunca query string.

Antes da chamada, persiste a intenção/hash. UNIQUE + row lock garantem que a mesma chave não envie novamente, inclusive após timeout ambíguo. Resposta válida registra provider ID; erros preservam somente classificação e código numérico. Falha de persistência após aceitação gera `RECONCILIATION_REQUIRED`, sem retry automático. Timeout, falha de rede e resposta inválida são estruturados, sem retornar conteúdo bruto, telefone ou credenciais em erros. A persistência Supabase tem timeout de cinco segundos; Graph até dez segundos, teto de quinze.

Env names somente:

```
META_WHATSAPP_ACCESS_TOKEN
META_WHATSAPP_PHONE_NUMBER_ID
META_WHATSAPP_BUSINESS_ACCOUNT_ID
META_WHATSAPP_APP_SECRET
META_WHATSAPP_VERIFY_TOKEN
META_WHATSAPP_API_VERSION
```

Somente placeholders foram adicionados a `.env.example`; `.env.local`, envs Vercel e credenciais existentes não foram alterados.

## Webhook

- `GET /api/webhooks/meta-whatsapp`: subscribe + verify token correspondente + challenge presente retornam 200 com challenge textual exato. Comparação de hashes em tempo constante; demais casos 403. Não há cache ou logs da aplicação contendo verify token.
- `POST`: lê no máximo 256 KiB; HMAC SHA-256 de APP_SECRET sobre **os bytes originais**, comparação timing-safe com `X-Hub-Signature-256`, antes de decodificar/parsear JSON. Ausente/inválida/tampered: 401, sem processamento. JSON inválido assinado: 400. Body/lote excessivo: 413.
- Filtra WABA e phone number ID configurados; configuração incompleta não é reconhecida como entrega bem-sucedida (503). Somente sent/delivered/read/failed e recibos inbound mínimos, timestamps plausíveis, IDs/códigos seguros. Unknown/missing ID são ignorados; dados extras e conteúdo inbound descartados. Nenhuma automação comercial.
- Eventos válidos só recebem 200 após persistência. Banco indisponível retorna 503 para permitir retry do provedor. Ledger UNIQUE de fingerprint identifica kind + message ID + status + timestamp; repetição não reaplica efeitos.
- Row locks serializam atualização da mensagem; delivered/read não regridem com callback atrasado. Recibo recebido antes do provider ID fica no ledger e é reconciliado quando o ID é registrado.
- A configuração Next omite requisições admin e webhook, inclusive handshake, dos incoming request logs. O verify token via query é exigência desse protocolo GET; access token e APP_SECRET nunca são parâmetros de URL.

## Verificações

Resultados detalhados são gerados pelos comandos em `test-results`, diretório ignorado no Git. Fixtures de Auth/Data API e segredos aleatórios são somente locais; não foram reutilizados secrets de produção.

- `pnpm test:phase3a`: **27 grupos aprovados**, 14 banco/RLS/idempotência + 13 Meta/telefones/HMAC/erros.
- Regressão: **110 grupos aprovados** — foundation 21, commerce 16, catálogo/imagens 16, builder/imagens/estado 25, interactive/compatibilidade 16, composição física 16.
- `pnpm check:phase3a-ui`: **11 grupos aprovados** — GET HTTP 200/body exatamente `123456`, HMAC POST real local sobre JSON com whitespace, duplicatas/tamper, anon/common/admin, IDOR/código inexistente/UUID, listagem mascarada/detalhe/cópia/WhatsApp/refresh, 52 reservas descartáveis com paginação 50/2, filtros/empty state/parâmetros repetidos, um/dois telefones e erros, proteção de Origin, revogação/logout e Home. Telas 320, 375, 390, 430, 768 e 1440 px sem overflow ou exceções de navegador.
- `pnpm check:commerce-ui`: **10 grupos aprovados** — Home/imagens/carrinho em sete larguras, data/disponibilidade/preço/hold/refresh/conflitos/inativação, CRUD local de catálogo/fotos/adicionais/estoque, autorização administrativa, upload/bloqueios/configurações/logout. Zero exceções no navegador e nenhum secret no log do servidor.
- Lint e TypeScript aprovados; build de produção Next 16.3.8 aprovado, incluindo novas rotas dinâmicas. Auditoria de secrets: **212 arquivos de fonte, 25 artefatos públicos e 1 log**, zero findings; nenhum valor impresso. `.env.local`, builds e resultados continuam ignorados. `git diff --check` aprovado.
- Revisão de escopo confirmou URL local para o Supabase oficial, Home/assets/migrations antigas/tipos oficiais intactos. HEAD continua no commit base; alterações estão somente no working tree, sem novo commit/push/deploy.

A fixture HTTP foi ajustada para representar DATE como `YYYY-MM-DD`, exatamente como PostgREST, evitando que a serialização de Date do PGlite simulasse um deslocamento de dia por fuso. O roteiro confirma o dia do evento no detalhe. Captura local revisada: `test-results/phase3a-detail-mobile.png` (somente dados sintéticos).

## Pendências e limite da homologação

1. Aplicar esta migration **somente após autorização específica**, confirmar schema remoto e gerar tipos oficiais. Não rodamos Advisors remotos nesta etapa local.
2. Provisionar as seis envs Meta pelo canal seguro, confirmar versão Graph/IDs/permissões reais e validar templates/entregas reais em etapa autorizada. Nada foi enviado à Meta.
3. Antes de habilitar gatilhos, definir a origem server-side dos seis valores e a estratégia de reconciliação de envio ambíguo; não habilitar retry cego.
4. Não existe endereço contratual da reserva nem status financeiro agregado persistido; limites informados na UI. Nenhum dado foi inventado.
5. Testes de UI usam Chromium com viewports mobile, não hardware Safari iOS/Chrome Android. A fase foi homologada localmente, não em produção.

Mercado Pago, cobrança, webhook de pagamento, saldo/cancelamento/reembolso operacional, cron e notificações automáticas não foram implementados. Nenhuma próxima fase foi iniciada. Produção/HM001/Homem Aranha não receberam alteração nesta etapa.

## Arquivos desta etapa (32)

```
.env.example
README.md
docs/phase3a-local-report.md
next.config.ts
package.json
pnpm-lock.yaml
scripts/check-commerce-ui.mjs
scripts/check-phase3a-ui.mjs
scripts/generate-phase3a-local-types.mjs
scripts/phase3a-ts-loader.mjs
scripts/phase3a-ts-register.mjs
scripts/test-phase3a-database.mjs
scripts/test-phase3a-meta.mjs
src/app/admin/(protected)/reservas/[publicCode]/page.tsx
src/app/admin/(protected)/reservas/page.tsx
src/app/admin/api/notifications/route.ts
src/app/admin/reservations.module.css
src/app/api/webhooks/meta-whatsapp/route.ts
src/components/admin/CommerceAdmin.tsx
src/components/admin/CustomerPhone.tsx
src/components/admin/NotificationSettings.tsx
src/lib/admin/product-photos.ts
src/lib/admin/reservations.ts
src/lib/notifications/meta.ts
src/lib/notifications/phone.ts
src/lib/notifications/store.ts
src/lib/notifications/templates.ts
src/lib/notifications/webhook.ts
src/lib/supabase/database.phase3a.types.ts
src/lib/supabase/server.ts
supabase/migrations/20261012202932_phase3a_admin_reservations_meta.sql
tests/backend/commerce-http.mjs
```

O ajuste em `check-commerce-ui.mjs` permite reutilizar o build isolado da Fase 3A **somente** quando o fingerprint do código/configuração coincide; o Supabase fixture continua em loopback, sem produção. Nenhum arquivo `.env`/`.env.local`, credencial, `.next`, imagem temporária ou resultado de teste será versionado.

Referências técnicas primárias consultadas: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [repositório oficial de exemplos Meta](https://github.com/fbsamples/whatsapp-api-examples), [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js). As páginas diretas developers.facebook.com retornaram 429 durante a consulta; a aprovação dos parâmetros vem da definição fornecida pelo proprietário, não de uma alegada verificação remota de templates.
