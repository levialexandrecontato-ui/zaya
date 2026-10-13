# Contenção de criação de Orders — preparação local

Data: 13/10/2026, America/Sao_Paulo. Base: `a82631ccbb1145804f084a5e2d13f8a8b5c4057d`. Alterações no working tree, sem novo commit, push ou deploy.

Autorização desta etapa: preparar somente localmente a trava server-side de criação de Orders de Pix/cartão, com provider simulado. O Gate 1 continua suspenso. Esta preparação não remedia os dados comerciais divergentes.

## Comportamento implementado

`src/lib/checkout/payment-gate.ts` contém a configuração central server-only, fechada em código. Não lê envs, headers, cookies, body ou membership para liberar pagamentos. Sua ativação exige uma mudança de código revisada e autorização separada.

Três pontos aplicam a mesma política:

1. A rota POST `/api/cart/bookings/[publicCode]/deposit/[method]` responde HTTP 503 antes de ler body/capability, validar parâmetros, criar o store ou instanciar o cliente Mercado Pago.
2. `createDeposit` recusa antes de calcular o digest ou chamar `store.command('prepare')`; não cria tentativa, pagamento, lease de dispatch ou novo prazo de hold.
3. `createDepositOrder` recusa antes de construir o payload e chamar HTTP, protegendo também chamadas diretas ao cliente que não passem pelo serviço.

A resposta pública é: “Os pagamentos estão temporariamente indisponíveis. Tente novamente mais tarde.” Cache permanece `no-store`, conforme o helper existente.

GET de Orders, reconciliação/webhook existentes, validação de assinatura, ownership, guards/RLS e regras financeiras 50%/15/40/30 não foram alterados. Nenhum componente visual, Home, dado comercial ou migration foi modificado. A criação local de booking anterior à tentativa de pagamento permanece conforme a arquitetura existente; a contenção impede criação de cobrança, não redesenha esse fluxo.

## Arquivos para revisão

- `src/lib/checkout/payment-gate.ts` — política central e erro específico;
- `src/app/api/cart/bookings/[publicCode]/deposit/[method]/route.ts` — recusa antecipada;
- `src/lib/checkout/http.ts` — tradução do erro para HTTP 503;
- `src/lib/checkout/service.ts` — bloqueio antes do prepare;
- `src/lib/mercadopago/client.ts` — bloqueio antes de POST Order;
- `scripts/test-phase3b-provider.mjs` — verificação da recusa no serviço/cliente e preservação do GET/reconciliação;
- `scripts/check-phase3b-ui.mjs` — expectativas HTTP/UI atualizadas para a suspensão;
- este relatório.

## Validação executada

| Verificação | Resultado |
| --- | --- |
| Lint, zero warnings | Passou |
| TypeScript, sem ignorar erros | Passou |
| Provider/serviço | 26 grupos passaram, mocks somente |
| Banco local PGlite | 21 grupos passaram, banco descartável |
| Build Next de produção isolado e start local | Passaram |
| HTTP/UI compilado | 8 grupos passaram |
| Auditoria de secrets | Passou; fontes e bundle público verificados, sem valores exibidos |
| Diff/whitespace | Passou |

As ferramentas foram chamadas diretamente pelos binários já instalados. A primeira tentativa de pnpm/TypeScript na sandbox teve limitações de acesso aos links das dependências; a execução com o acesso necessário passou, sem instalação, atualização de pacote ou mudança de configuração TypeScript.

Testes significativos de contenção:

- Pix e cartão recusados no cliente com zero chamadas ao fetcher, inclusive retries;
- serviço recusado com zero comandos ao store e zero chamadas ao provider, mesmo diante de um mock capaz de retornar `send: true`;
- HTTP 503 com capability válida, quatro solicitações simultâneas, chamadas anônimas e flags de ativação forjadas em header/body;
- UI exibe a recusa, não gera QR Code e não cria Order após refresh;
- zero POSTs ao mock Orders e zero pagamentos/tentativas/receipts na fixture HTTP após todas as tentativas;
- GET/reconciliação de Orders existentes continuam testados com mock, incluindo estados conservadores, divergências e erros do provider;
- Home, admin login, refresh, Reservas, logout e proteção direta passaram na fixture;
- viewports 320×568, 375×667, 390×844, 430×932, 768×1024, 1024×768 e 1440×900 sem overflow;
- zero erros de página, secrets de fixture no bundle público ou efeito de envio WhatsApp.

O único GET contabilizado no mock HTTP foi a consulta de Order desconhecida usada para preservar a validação de erro do webhook; não foi uma consulta externa real. Cenários positivos de criação de Order/QR/confirmação na suíte UI não foram executados porque a política agora bloqueia criação. As regressões transacionais de banco e normalização/reconciliação continuam cobertas por fixtures locais.

## Limites e estado de produção

Produção permanece no código anterior; esta trava ainda NÃO protege o deployment publicado. Nenhum serviço remoto foi consultado ou alterado nesta preparação. Não houve chamada real à Orders API, Pix/cartão, envio Meta/WhatsApp, alteração de credenciais/envs, estoque, preço, composição, UUID ou histórico.

Nenhuma migration/Advisor remoto foi executado: o escopo é somente local e não houve mudança de schema. Os relatórios de execução local estão em `test-results/phase3b-provider.json`, `phase3b-database.json`, `phase3b-ui.json` e no relatório de secrets gerado pela auditoria.

O Gate 1 não foi retomado. A publicação desta contenção requer autorização própria. A reconstrução do estado comercial aprovado de Homem Aranha, a remediação, a investigação de autoria e a revisão mais ampla da rastreabilidade/harness remoto continuam pendentes; não foram substituídas por esta trava.
