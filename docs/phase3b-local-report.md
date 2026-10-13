# Zaya Fest — Fase 3B, implementação e homologação local

Base: `81323a28a9b1cb2a79b2458f0ce9ff1131facae2`, branch `main`. Esta etapa está no working tree, sem commit, push ou deploy. Destino futuro autorizado apenas quando houver nova aprovação: Supabase `frprtjjqazxbtqdtjvkh`, Vercel `zayafest/zaya`.

## 1. Arquitetura

Os contratos e pagamentos usam `bookings`, `booking_items`, `booking_status_history`, `payments`, `payment_attempts`, `availability_holds` e auditoria existentes. `src/lib/checkout` centraliza validação, ownership, persistência e orquestração; `src/lib/mercadopago` centraliza exclusivamente server-side a Orders API, centavos, assinatura e normalização.

A capability do gateway existente é conferida por hash no banco. O cookie HttpOnly/SameSite Strict `zaya-cart`, limitado a `/api/cart`, identifica a sessão. Por isso as rotas de booking/pagamento ficam em `/api/cart/bookings`. O `public_code` é identificador de apresentação, nunca autorização. Nenhuma service role nova foi introduzida.

## 2. Arquivos

Novos: `src/lib/checkout/{http,service,store,types,validation}.ts`, `src/lib/mercadopago/{client,money,order,signature}.ts`, `src/components/checkout/{Checkout,CardPayment}.tsx`, `src/components/checkout/checkout.module.css`, `/checkout`, `/reserva/[publicCode]`, rotas de criação/options/leitura/reconciliação/deposit e webhook Mercado Pago; migration abaixo; três roteiros de testes; este relatório e o preflight.

Alterados: `README.md`, `package.json`, `next.config.ts`, `CartProvider.tsx`, leitura/detalhe administrativo de reservas, overlay de tipos, fixture `commerce-http.mjs`, auditoria de secrets e reuso de build dos roteiros de UI das Fases 2/3A. Home/Header/Hero, CSS global, catálogo visual, configuração de Storage, migrations anteriores e tipos oficiais não foram redesenhados ou editados. O carrinho ganhou o link para dados após um hold válido.

Inventário completo (36 arquivos):

```text
README.md
next.config.ts
package.json
docs/phase3b-local-report.md
docs/phase3b-preflight-report.md
scripts/check-commerce-ui.mjs
scripts/check-phase3a-ui.mjs
scripts/check-phase3b-ui.mjs
scripts/check-secrets.mjs
scripts/test-phase3b-database.mjs
scripts/test-phase3b-provider.mjs
src/app/admin/(protected)/reservas/[publicCode]/page.tsx
src/app/api/cart/bookings/route.ts
src/app/api/cart/bookings/options/route.ts
src/app/api/cart/bookings/[publicCode]/route.ts
src/app/api/cart/bookings/[publicCode]/deposit/[method]/route.ts
src/app/api/webhooks/mercadopago/route.ts
src/app/checkout/page.tsx
src/app/reserva/[publicCode]/page.tsx
src/components/CartProvider.tsx
src/components/checkout/CardPayment.tsx
src/components/checkout/Checkout.tsx
src/components/checkout/checkout.module.css
src/lib/admin/reservations.ts
src/lib/checkout/http.ts
src/lib/checkout/service.ts
src/lib/checkout/store.ts
src/lib/checkout/types.ts
src/lib/checkout/validation.ts
src/lib/mercadopago/client.ts
src/lib/mercadopago/money.ts
src/lib/mercadopago/order.ts
src/lib/mercadopago/signature.ts
src/lib/supabase/database.client.types.ts
supabase/migrations/20261013003835_phase3b_deposit_orders.sql
tests/backend/commerce-http.mjs
```

## 3. Migration local e schema

`20261013003835_phase3b_deposit_orders.sql`, criada pelo fluxo da CLI, aplicada somente ao PostgreSQL descartável dos testes. Não aplicada no Supabase oficial.

- `booking_settings`: três prazos configuráveis, com defaults 15/40/30 e constraint de margem de pelo menos 10 minutos.
- `booking_items`: snapshot da composição reconciliada.
- `payment_attempts`: método, digest da requisição, referências/status sanitizados, início de dispatch, lease e retry-after.
- Índices únicos: sinal Mercado Pago por booking, uma tentativa financeira ativa por payment e referência de payment do provider.
- Tabelas privadas: `checkout_contracts` (snapshot/ownership/prazos/exception), `payment_receipts` (reconciliações sanitizadas append-only) e `checkout_rate_limits` (hash de escopo, janela, contador).
- Todas mantêm FORCE RLS e ausência de grants de tabela para anon/authenticated/service_role. Duas RPCs públicas mínimas: checkout via capability server-side, exceção administrativa via membership UUID e sessão Auth ativa.
- Guards preservam locks ordenados, exclusão física, identidade/histórico imutáveis e snapshots. O trigger de snapshot usa SECURITY DEFINER com `search_path=''` para ler o contrato privado, sem conceder acesso à tabela. O relógio interno usa `now()` em produção; somente o banco descartável substitui esse helper para testar expiração.

A migration verifica os trechos esperados das funções anteriores antes de substituí-los; divergência aborta a transação. Não edita arquivos históricos. Estratégia de rollback: antes de commit SQL, rollback integral; após aplicação futura, suspender novas cobranças, preservar pagamentos/receipts/holds e preparar migration corretiva revisada. Não executar DROP/down destrutivo em histórico financeiro.

## 4. Booking e composição

Resumo → dados → pagamento. O browser envia IDs, quantidades, seleção/draft, data e dados de contato validados. O backend verifica produto/categoria ativos, composição física, adicionais vinculados, período configurado, disponibilidade e holds; recalcula os valores e grava booking/itens/snapshots/ownership/endereços de contato/holds na mesma transação. Um request repetido retorna a mesma booking; request alterado na mesma capability exige revisão.

Adicionais usam a relação ativa atual e seu override comercial. Seus recursos físicos são separados e entram no mesmo conjunto de alocação. Posição visual não gera estoque ou pagamento. O sinal de 50% usa aritmética inteira: `(total_cents * 50 + 50) / 100`. Total de 201 centavos: sinal 101, saldo 100. O restante não é cobrado nesta fase.

## 5. Pix e prazos aprovados

| Regra do proprietário | Configuração no banco | Default |
|---|---|---|
| CART_HOLD_MINUTES | cart_hold_minutes | 15 |
| CHECKOUT_HOLD_MINUTES | checkout_hold_minutes | 40 |
| PIX_EXPIRATION_MINUTES | pix_expiration_minutes | 30 |

A primeira preparação financeira converte os holds existentes e fixa um prazo de checkout de 40 minutos. O contrato guarda os prazos, sem renovação em retries/refresh. A Order usa `processing_mode=automatic`, `id=pix`, `type=bank_transfer`, valor do sinal e `expiration_time=PT30M`.

A UI apresenta sinal, QR validado, copia e cola e duração de 30 minutos. Não apresenta o prazo do hold como vencimento do Pix. QR não é persistido no banco; refresh consulta a Order existente e o recupera. Relógio/vencimento do Pix não liberam estoque: uma consulta server-side deve comprovar encerramento sem crédito, o hold de 40 minutos deve ter expirado e nenhuma outra tentativa válida/incerta pode existir.

O dispatch é persistido uma única vez. Se não houver certeza de que a primeira criação foi aceita, não há novo POST automático que possa emitir um Pix de 30 minutos fora da margem inicial. Mantém a mesma identidade e estoque protegido; aguarda webhook/consulta com mapping conhecido ou análise administrativa. Depois de uma falha terminal, não é permitido gerar outro Pix novo no mesmo prazo imutável; cartão pode ser oferecido enquanto o contrato ainda permitir. Não há cancelamento/reembolso automático.

## 6. Cartão

MercadoPago.js v2 e Card Payment Brick oficiais, carregados somente ao escolher cartão. O SDK apresenta as parcelas permitidas pelo provider. A aplicação encaminha apenas token transitório, método, tipo e parcelas. `transaction_amount`, PAN, CVV e payer brutos do Brick não são aceitos pela rota. O backend calcula o sinal e usa o CPF/e-mail validados do contrato. O token não é persistido; apenas um digest vincula a identidade da tentativa. Timeout não é interpretado como pagamento rejeitado.

## 7. Idempotência

Uma UUID v4 persistida por tentativa é a `X-Idempotency-Key` e `external_reference`. O identificador não contém CPF/e-mail. Locks e índices únicos no banco protegem criação, tentativa ativa, mapping e crédito. Chamadas simultâneas recebem um único dispatch. Tentativa com identidade/payload alterado é rejeitada. Receipt único por hash de estado sanitizado evita duplicação; booking history e crédito não repetem em callbacks iguais ou fora de ordem.

## 8–9. Webhook e assinatura

POST `/api/webhooks/mercadopago`: assinatura primeiro, body limitado a 32 KiB, tópico `order`, IDs do query/body coerentes. O callback serve apenas como indicação. GET `/v1/orders/{id}` com credencial server-side é a fonte financeira.

HMAC SHA-256 manual reproduz o manifest do validator oficial atual do SDK Node: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`. Parser de header ignora case nos nomes `ts/v1`; IDs Orders preservam case, conforme o código oficial consultado. `ts` deve ser inteiro positivo e `v1` um digest hex válido, comparado em tempo constante. A aplicação exige os três campos, embora o validator genérico admita pares ausentes. Não impõe uma janela curta de idade que rejeitaria retries legítimos; proteção contra replay depende de GET da verdade atual e idempotência transacional.

O GET valida tipo online, modo automatic, contexto Brasil/BRL, mapping conhecido, external_reference, depósito esperado, quantidade/valor de transações e status reais. Order desconhecida não cria registro financeiro. Valor/ref divergente numa Order conhecida gera exceção sanitizada. Quando o provider ainda processa sem dados da transação, aguarda atualização; não cria receipt sem payment ID. Falha de GET/persistência retorna HTTP 503 para retry do provider; assinatura inválida 401; body inválido 400; evento aceito/ignorado 200.

## 10. Estados

| Orders API consultada | Estado interno / efeito |
|---|---|
| Order e payment `processed/accredited`, ambos com valor creditado exato | paid; tenta confirmação atômica com estoque |
| created/processing/action_required, sem crédito | processing ou espera por dados; nunca confirma/libera |
| failed/expired/canceled, ambos encerrados e sem crédito | failed; libera apenas após prazo e reconciliação de todas as tentativas relevantes |
| approved legado, status desconhecido, refund/chargeback ou crédito parcial | conservador/exception; nunca presume confirmação |
| paid após perda de disponibilidade | registra crédito + LATE_PAYMENT_NO_STOCK; booking não confirmada |

## 11. Transação de confirmação

Lock: carrinho → booking → payment → attempt → unidades físicas ordenadas. Validar contrato/mapping/valor; inserir receipt append-only; registrar payment/attempt paid; conferir unidades, blocos, holds e bookings concorrentes; preservar/reobter compromisso físico quando válido; confirmar booking; trigger gera history/audit. Falha em qualquer passo reverte tudo. Aprovação tardia sem estoque persiste o crédito e a exceção, sem inventar disponibilidade. Callback terminal de tentativa antiga não encerra uma tentativa nova em processamento.

O admin visualiza um aviso de exceção por RPC protegida; autenticação por e-mail não substitui membership UUID. Sem alteração de membership ou RLS. Nenhum gatilho comercial Meta foi ativado; nenhum envio WhatsApp faz parte do checkout.

## 12–16. Verificação

Homologação exclusivamente local aprovada. Evidência descartável em `test-results`; nenhum resultado remoto é alegado.

- Regressões existentes: **137 grupos** (21 foundation, 16 commerce, 16 catálogo/imagens, 25 builder/imagens/estado, 16 interactive/compatibilidade, 16 composição física, 27 Fase 3A).
- `pnpm test:phase3b`: **45 grupos aprovados**, 21 banco e 24 provider. Cobrem criação atômica, preço/adicionais, cents ímpares, IDOR, prazos, concorrência simulada, callbacks repetidos/fora de ordem, inatividade, rollback induzido, late credit e tentativa antiga/nova; Pix/cartão, idempotência, timeout, 400/401/403/409/429/500, JSON/ID inválidos, assinatura/case/ts, estados/desvios e Order assíncrona.
- `pnpm check:phase3b-ui`: **7 grupos aprovados**, build/start Next de produção isolado, handlers reais, API de dados executando RLS real, 320/375/390/430/768/1024/1440 px, QR/cópia/persistência sem nova Order, callbacks simultâneos, tokenização simulada, Home e admin/refresh/logout. Oito Orders exclusivamente mockadas; zero cobranças reais.
- `pnpm check:commerce-ui`: **10 grupos aprovados**, Home/imagens/galeria/data/disponibilidade/carrinho/CRUD admin/Storage/bloqueios/adição e logout. `pnpm check:phase3a-ui`: **11 grupos aprovados**, Auth/admin/membership/IDOR/Reservas/filtros/paginação/telefones e webhook Meta local, sem mensagens.
- `pnpm lint`: aprovado, zero erros/warnings. `pnpm typecheck`: aprovado. Nenhum ignore de TypeScript.
- Build: aprovado, `next build --webpack` em `.infra-temp/phase3b-qa`, fontes atuais e envs sintéticos; compilação, TypeScript, geração de páginas e `next start` testados. Não foi usado um build de produção com credenciais reais para os testes.
- `pnpm check:secrets .infra-temp/phase3b-qa/.next`: aprovado. Audita fontes novas, o artefato efetivamente compilado, arquivos/logs públicos e credenciais locais comparadas somente em memória. Não há .env, tokens, service role, PAN/CVV ou secrets versionados/expostos no browser.
- O roteiro HTTP/UI também compara as credenciais privadas sintéticas contra JavaScript e HTML públicos em memória; não escreve seus valores nos relatórios.
- `git diff --check`: aprovado. Nenhuma migration histórica, `.env`/`.env.local`/`.env.example`, lockfile, bucket, domínio ou credencial foi alterada. O texto do carrinho expirado não afirma liberação automática de um checkout financeiro.

Security/Performance Advisors remotos não foram executados nesta etapa exclusivamente local. Nenhum resultado remoto é alegado.

## 17–18. Riscos e pendências

1. Nenhuma homologação com API/SDK financeiro real. Brick é um double sem cartão; conta/credenciais test e aprovação real exigem etapa autorizada. Webhook ainda não foi configurado no painel Mercado Pago.
2. PGlite executa requests concorrentes enfileirados em uma conexão. Testa constraints/locks/estado/idempotência, mas não comprova contenção com duas conexões PostgreSQL independentes; repetir isso remotamente em cenário autorizado com unidade real.
3. Sem cron/job de reconciliação nesta fase. Orders válidas/incertas podem manter estoque protegido além de 40 minutos até webhook, consulta ou revisão admin. Orders sem mapping após timeout aguardam callback/análise; nenhum retry cego cria nova cobrança.
4. Ownership temporária: um checkout por capability, cookie de carrinho com sessão de duas horas, acompanhamento no mesmo navegador. Não há OTP ou recuperação em outro dispositivo. Mudanças de contatos que conflitem com profile existente exigem revisão; não sobrescrevem automaticamente dados de outra pessoa.
5. Endereço cadastrado é de contato, não contratação de entrega. A reserva guarda snapshot privado; o detalhe admin mantém a apresentação de cadastros atuais, explicitamente não um endereço contratual selecionado.
6. UI verificada em Chromium e viewports, sem alegar Safari iOS/Chrome Android físico ou emissão real. Home não foi redesenhada. Imagens de QR são fixtures locais, sem pagamento.
7. Tabela técnica de rate limit por minuto não tem limpeza agendada; planejar retenção/reconciliação futura na 3C. Não iniciar cron automaticamente.
8. Tipos oficiais ainda refletem o schema publicado; duas RPCs locais estão identificadas no overlay. Gerar novamente pela CLI oficial somente após migration remota autorizada.

## 19. Homologação remota futura — passos e gates

1. Aprovar diff, regra 15/40/30 e limitações acima; autorizar especificamente migration/homologação remota. Confirmar nome/ref/região e backup no projeto Zaya Fest `frprtjjqazxbtqdtjvkh`, `sa-east-1`; parar diante de divergência.
2. Revisar dry-run/migrations oficiais e aplicar somente `20261013003835_phase3b_deposit_orders.sql` pelo Supabase CLI. Conferir schema, guards, grants, RLS, constraints, índices, auditoria e preservação de estoque/histórico existentes.
3. Gerar os tipos oficiais e substituir o overlay local quando coberto. Rodar RLS/IDOR/admin/anon e duas conexões simultâneas com unidade real disponível, sem criar estoque comercial fictício.
4. Com autorização distinta, homologar Mercado Pago em ambiente de testes com valores inseridos somente em ambiente seguro, sem colar credenciais. Preservar nomes existentes `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`, `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY`. Não alterar valores Production implicitamente.
5. Autorizar commit/push/Preview separado, depois configurar no painel o tópico Order e callback HTTPS direto sem redirect; validar assinatura externa, Pix e cartão test, falha/incerteza/timeout, duplicates/late approval e registro admin. Testar a combinação Orders/Brick real e contextos da conta brasileira.
6. Rodar Advisors e repetir lint/typecheck/testes/build/secrets. Somente após aprovação financeira real autorizar Production e eventual cobrança real controlada. Não ativar Meta BOOKING_CREATED/DEPOSIT_CONFIRMED nesta sequência sem autorização específica.

Nada nesta etapa aplicou migration oficial, alterou envs/domínios/projeto, criou cobrança/Order real, enviou WhatsApp, mudou HM001/Homem Aranha, fez push/deploy ou iniciou Fase 3C.

Fontes primárias consultadas: [Pix Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix), [cartões/Brick](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/cards), [notificações Order](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/notifications), [estados Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/status/order-status), [validator oficial Node](https://github.com/mercadopago/sdk-nodejs/blob/master/src/utils/webhook/index.ts). Convenções Next lidas da documentação da versão instalada em `node_modules/next/dist/docs`.
