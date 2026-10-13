# Fase 3B — Gate 1, banco oficial

Destino confirmado pela CLI: Zaya Fest, `frprtjjqazxbtqdtjvkh`, `sa-east-1`. Autorização específica do proprietário para migration, validação sem cobrança e publicação. Os resultados locais anteriores continuam em `phase3b-local-report.md`. Este documento registra o banco e os limites; SHA/deployment/smoke são registrados após o deploy no relatório de publicação.

## Migration e schema

Aplicada exclusivamente `20261013003835_phase3b_deposit_orders.sql` pelo fluxo oficial `db push`, precedido de dry-run com um único arquivo pendente. Registro remoto confirmado em `supabase_migrations.schema_migrations`. Nenhuma migration antiga editada, DROP destrutivo, mudança de domínio, credencial ou bucket.

Base pré-aplicação: 12 seções idênticas ao local. Após aplicação: as 12 seções novamente idênticas, incluindo corpos/search paths/grants das funções. Inventário: 24 tabelas públicas, 9 privadas, 285 constraints (NOT NULL pelas colunas), 106 índices, 134 triggers, 70 funções/RPCs do inventário, 61 policies incluindo Storage, 109 registros de grants de tabelas para os papéis de API. Todas as 33 tabelas de aplicação mantêm ENABLE + FORCE RLS.

Tipos TypeScript regenerados pela CLI oficial. O adaptador expressa apenas nullable de argumentos que a CLI trata como string; as duas RPCs novas já vêm dos tipos oficiais.

## Matriz de acesso

| Superfície | anon | authenticated comum | admin UUID com sessão ativa |
|---|---|---|---|
| Bookings/pagamentos/tentativas/holds | Sem leitura direta | RLS bloqueia dados alheios | Acesso administrativo existente |
| Três tabelas privadas novas | Sem grants | Sem grants | Sem grants diretos |
| checkout_command | Capability server-side válida; ownership para checkout | Sem execute | Não é endpoint administrativo |
| admin_checkout_exception | Sem execute | Membership recusa | Leitura sanitizada; código inexistente NULL |
| Helpers financeiros privados | Sem execute | Sem execute | Sem execute direto |

`service_role` não ganhou grants nas três tabelas ou nas duas RPCs. Nenhuma chave privilegiada é usada no frontend.

## Testes remotos sem cobrança

Novo roteiro: nove grupos aprovados, HTTP anon real e SQL em ROLLBACK. Registro, 15/40/30, margem/mínimo Pix, 50%/arredondamento/saldo inteiros, relógio normal, RLS/grants, capability, IDOR, metadata admin forjada, membership UUID com sessão real existente, códigos/Orders/tentativas inexistentes, entrada inválida e adulteração de total. Nenhuma booking/profile/tentativa/receipt financeiro/unidade física criada pelo roteiro.

Composição: 11 grupos aprovados em ROLLBACK; publicação inválida, duplicação física, admin/anon/IDOR, disponibilidade inativa e auditoria. HM001 mantém UUID/histórico, aggregate/retired/inativo. Homem Aranha inativo/layout draft; seis consumíveis e dois locáveis previamente confirmados. Inclusão/opcionalidade dos oito componentes não foi alterada.

Fase 3A: nove grupos aprovados em ROLLBACK; Auth/RLS/admin/IDOR, guards de destinatários e callbacks Meta técnicos. Nenhuma chamada Graph/envio. A opção já salva de destinatários foi preservada: é distinta de gatilhos comerciais. Checkout não chama o dispatcher; BOOKING_CREATED/DEPOSIT_CONFIRMED não foram ativados.

As primeiras execuções do novo roteiro foram corrigidas por usar `issue` como inicialização de carrinho e por confundir a opção de destinatários com gatilhos. Ajustes somente no teste; nenhuma correção improvisada em produção.

## Concorrência pendente

Zero unidades físicas ativas/disponíveis, bookings de checkout ou tentativas/Orders conhecidas no banco oficial. Sem fixture segura para A (dois holds no recurso), B (duas preparações no contrato) ou C (processamentos da mesma Order). Os três testes com duas conexões PostgreSQL independentes ficaram PENDENTES, conforme a exceção autorizada. Nenhum estoque/contrato fictício ou aprovação simulada no banco oficial. PGlite local não substitui contenção com duas conexões.

## Advisors e limites

Security: zero ERROR; único WARN conhecido `auth_leaked_password_protection`; nove INFO de RLS sem policy em tabelas privadas fechadas. Performance: zero ERROR/WARN; 14 INFO de índices sem uso observado. Não se abriu policy ou removeu proteção para ocultar INFO.

Production confirmada pelo ref oficial e nomes de variáveis, valores preservados: `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `ZAYA_COMMERCE_GATEWAY_KEY`. Variáveis Meta também preservadas.

Nenhuma Order/Pix/cartão/cobrança real, crédito simulado, refund ou WhatsApp. Configuração manual do webhook e simulação oficial sem cobrança dependem do gate após publicar a rota. Homologação financeira real exige nova autorização. Nenhuma Fase 3C iniciada.
