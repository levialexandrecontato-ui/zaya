# Fase 3B — auditoria inicial e decisão resolvida

Data: 12/10/2026, America/Sao_Paulo.
Base local auditada: `81323a28a9b1cb2a79b2458f0ce9ff1131facae2`, branch `main`.

## Resultado

Registro histórico da auditoria anterior à implementação: o prazo atual de hold era incompatível com o vencimento mínimo documentado para Pix na Orders API. A implementação foi interrompida e a regra foi posteriormente autorizada pelo proprietário, conforme registrado abaixo.

O gate do pedido determina: “Se durante a implementação descobrir incompatibilidade entre as regras atuais da Zaya e o schema: PARE antes de inventar uma regra comercial.”

## Estruturas existentes inspecionadas

| Estrutura | Comportamento atual relevante |
|---|---|
| bookings | Total em bigint; sinal/saldo gerados pelo banco; contrato e período imutáveis; public_code ZF sequencial, que não deve servir como autorização |
| booking_items | Snapshot de nome/preço no INSERT; total recalculado por trigger; itens congelados quando a reserva deixa draft |
| booking_status_history | Append-only, preenchido por trigger em transições reais |
| availability_holds | Estados active/converted/expired/released; intervalos protegidos por exclusão e locks nas unidades; expiry isolado não equivale a liberação segura |
| payments | Relação com booking; finalidade deposit/balance/other; amount_cents bigint; referência do provider única e identidade financeira imutável |
| payment_attempts | Relação com payment; idempotency_key única; provider_reference único por provider; tentativas encerradas não podem ser reutilizadas |
| refunds | Estrutura existente; implementação de reembolso fora do escopo solicitado |
| booking_settings | Sinal inicial de 50%; retirada/devolução configuráveis; snapshots no contrato |
| audit_logs | Append-only; registra operação e nomes de colunas alteradas, sem valores secretos ou PII |
| commerce_carts | Capability server-only existente, sessão opaca com hash no banco; sessão de duas horas; primeiro hold de 15 minutos, sem prorrogação em retry |
| builder_drafts / builder_snapshots | Seleção, preço e unidades físicas reconciliados no banco; snapshots privados existentes a aproveitar |

Estados de booking incluem `draft`, `held`, `awaiting_deposit`, `confirmed`; pending/processing de pagamento não equivalem a confirmação. Estados internos de payment incluem `pending`, `processing`, `paid`, `failed`, `expired`, `cancelled`. A identificação da Order e a reconciliação devem aproveitar payments/payment_attempts, sem criar uma arquitetura financeira paralela.

O snapshot de booking_items atualmente deriva o preço do produto/combo; uma implementação de seleção com adicionais precisará preservar os guards e associar a composição/preço reconciliados pelo backend. Isso exige revisão técnica na nova migration local, sem confiar no preço do browser.

## Sinal e arredondamento já definidos

`deposit_cents = (total_cents * deposit_percentage_snapshot + 50) / 100`, com aritmética inteira no PostgreSQL.

Para 50%, total de 201 centavos resulta em sinal de 101 centavos e saldo de 100 centavos. Não é necessário inventar uma nova regra de arredondamento.

## Divergência bloqueadora

O fluxo de hold vigente, em `supabase/migrations/20261012180303_physical_piece_composition.sql:261`, usa `now() + interval '15 minutes'` e mantém a validade original nos retries.

A [documentação oficial de Pix na Orders API](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix), consultada em 12/10/2026, estabelece `transactions.payments.expiration_time` com mínimo de 30 minutos e máximo de 30 dias; sem configurar, o padrão é 24 horas.

Liberar o estoque após 15 minutos permitiria que um cliente ainda pagasse um Pix válido depois da perda da garantia física. Enviar um Pix com duração de 15 minutos contrariaria o limite documentado. Não será adotada nenhuma dessas alternativas.

Também é necessário definir a liberação diante de uma Order ainda pendente/incerta após o prazo. Relógio, redirecionamento do browser ou body do webhook não comprovam ausência de pagamento. Uma aprovação tardia não pode confirmar estoque ocupado por outra reserva.

## Proposta inicial e decisão do proprietário

- Preservar o hold atual de carrinho de 15 minutos.
- A proposta inicial de checkout de 60 minutos foi substituída pelo proprietário por **40 minutos**; o Pix tem validade de **30 minutos**, com margem operacional de **10 minutos**.
- Criar o compromisso uma única vez, sem prorrogar em refresh, retry ou tentativa duplicada.
- Liberar somente após reconciliação server-side comprovar que a Order terminou sem crédito; não liberar automaticamente uma situação financeira incerta apenas pelo relógio.
- Em divergência ou aprovação após perda da garantia física, impedir confirmação automática e registrar ocorrência para revisão administrativa, sem cancelamento comercial ou reembolso automático.

Decisão explícita do proprietário: `CART_HOLD_MINUTES = 15`, `CHECKOUT_HOLD_MINUTES = 40`, `PIX_EXPIRATION_MINUTES = 30`. A extensão ocorre uma única vez ao iniciar a Order. Retry não renova os prazos. Após o vencimento, consultar o estado real da Order; liberar apenas diante de encerramento sem crédito e ausência de tentativa válida/incerta. Aprovação tardia sem disponibilidade registra o crédito e uma exceção, sem confirmar ou reembolsar automaticamente.

## Limites respeitados

Na auditoria inicial, somente este relatório havia sido adicionado. Após a autorização, a implementação continuou exclusivamente local, com nova migration em banco descartável e API financeira mockada. Nenhuma migration remota, alteração de envs, push, deploy, cobrança, reserva de produção ou envio Meta foi autorizado.

Os resultados finais substituem este estado preliminar e estão em [phase3b-local-report.md](phase3b-local-report.md).

## Próximo passo

A divergência de prazo foi resolvida. Manter o gate de saída: nenhuma migration no projeto oficial, push, deploy, Order real, cobrança ou gatilho Meta sem nova autorização específica.
