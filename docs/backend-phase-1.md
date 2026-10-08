# Backend — Fase 1

Implementação local em Next.js **16.3.8**, React 19, Supabase JS **2.117.2**, SSR **0.12.7** e CLI **2.120.0**. A Home e seu catálogo demonstrativo permanecem intactos. Banco, Auth e Storage da Zaya devem pertencer a um projeto exclusivo; nenhum recurso da Retorna é utilizado.

O projeto oficial **frprtjjqazxbtqdtjvkh / Zaya Fest / sa-east-1** foi vinculado e recebeu as quatro migrations. O catálogo remoto em PostgreSQL **17.11** foi comparado em 12 seções com PostgreSQL **18.3** local via PGlite **0.5.8**. Existe um usuário Auth confirmado; sua membership administrativa foi concedida por UUID e auditada. As evidências reais de login, RLS/IDOR e Advisors estão no relatório de homologação, separadas dos testes que usam fixtures locais.

## Arquitetura

`/admin/login` → Server Action → Supabase Auth → sessão oficial SSR em cookie → `getUser()` no servidor → RPC invoker `current_admin_access()` → membership privada + sessão Auth existente → DAL → SELECT sob RLS → DTO mínimo → página server-rendered.

O navegador não define preço, percentual, total, status, ownership ou role. Não há endpoint público de criação de reservas, pagamentos ou reembolsos. Nenhum cliente comum, inclusive admin autenticado, recebe INSERT/UPDATE/DELETE nas tabelas comerciais. O painel desta fase consulta configurações e catálogo; outras telas indicam “Será implementado em fase posterior”.

`src/lib/supabase/server.ts` usa `server-only`, cliente por request, chave publishable e cookies oficiais. Os cookies administrativos são `HttpOnly`, `Secure` em produção, `SameSite=Lax`, com path `/admin` e nome próprio. O cliente browser existente é separado e não usa a sessão admin. O proxy se limita a `/admin`, renova sessões e preserva cookies/headers anti-cache da integração oficial. Layout, cada página, DAL e logout autorizam no servidor; não se confia apenas no layout ou proxy. As verificações usam React.cache somente durante a mesma renderização, sem cache compartilhado entre usuários.

## Modelagem

| Tabela | Relações / finalidade |
| --- | --- |
| profiles | UUID do cliente independente de Auth; `auth_user_id` nullable/UNIQUE → auth.users. Nome, e-mail normalizado, telefone E.164, CPF de 11 dígitos, arquivamento. |
| customer_addresses | customer_id → profiles; endereço opcional para contratação, CEP sem máscara, UF brasileira. |
| categories | Nome, slug UNIQUE, path de imagem, ordenação e ativo. Sem seed que duplique o catálogo visual. |
| products | category_id → categories; preço em centavos, slug UNIQUE, destaque e soft-delete. |
| product_images | product_id → products; path persistente, alt, ordenação, imagem principal única por produto e arquivamento. |
| inventory_items | Cada UUID representa uma unidade física individual; código interno UNIQUE, status e ativo. |
| combos | Oferta comercial, preço e slug UNIQUE; arquivamento. |
| combo_items | combo_id + inventory_item_id; combinação UNIQUE; quantity obrigatoriamente 1 porque o estoque é individualizado. |
| booking_settings | Singleton com UUID; configuração vigente e timezone comercial. |
| bookings | customer_id → profiles; UUID, código amigável, estado, data, valores derivados e snapshots do contrato. |
| booking_items | booking_id → bookings; exatamente um product_id ou combo_id; nome/preço contratados, quantity e total derivados. Append-only. |
| booking_status_history | booking_id → bookings; transições geradas automaticamente, ator e motivo estrutural. Append-only. |
| availability_holds | Unidade física/data, cliente OU UUID opaco de sessão, expiração, status e booking opcional. Sem tokens. |
| availability_blocks | Unidade/período inclusivo, motivo, autor e liberação. |
| payments | booking_id → bookings; operação financeira, tipo, valor, status, provedor e referência externa. |
| payment_attempts | payment_id → payments; nova tentativa = novo UUID; idempotency_key UNIQUE e referência por provedor. |
| refunds | FK composta `(payment_id,booking_id)` → payments garante que pagamento e reserva correspondam; operação separada. |
| notification_logs | Cliente/reserva, canal, chave de template, destino mascarado e estado. Sem conteúdo, token ou envio. |
| audit_logs | Entidade/UUID, operação, ator e apenas nomes de colunas modificadas. Append-only. |
| zaya_private.admin_memberships | Auth user UNIQUE, role admin, is_active; acesso direto revogado para todas as roles de API. |

Todas as FKs são RESTRICT, incluindo as relações com Auth. Excluir um usuário Auth vinculado exige uma estratégia futura de anonimização que preserve IDs e histórico. Não há CASCADE destrutivo. Endereços e imagens se arquivam; registros financeiros, holds, logs e contratos permanecem. Nenhuma tabela da Zaya aceita DELETE ou TRUNCATE pelos caminhos normais, mesmo via uma role privilegiada com DML. O proprietário/superuser do banco pode alterar a estrutura ou desativar triggers: esse acesso operacional não pode ser concedido ao painel.

## IDs, dinheiro e contratos

UUIDs usam `gen_random_uuid()`, PKs UNIQUE e triggers de imutabilidade de `id`/`created_at`. Sem remoção física, os registros retêm permanentemente seus IDs. `public_code` é separado da PK, UNIQUE e gerado por sequence bigint NO CYCLE: `ZF-000001`, `ZF-1000000`. Nunca utiliza contagem de linhas. Gaps por rollback são esperados; a sequence não deve ser reiniciada em produção.

Dinheiro é bigint em centavos; percentuais inteiros entre 0 e 100. Preços são limitados a 10¹² centavos e totais a 10¹⁵, dentro da faixa exata de Number usada no transporte JSON. Multiplicações/rounding acontecem no PostgreSQL, sem float. Sinal arredonda uma única vez para o centavo mais próximo; saldo = total − sinal. Divisão por 100 na UI é somente formatação, não cálculo contratual.

Uma nova reserva inicia draft e copia regras do singleton no banco, ignorando snapshots, total ou status fornecidos. Os itens obtêm nome/preço diretamente do catálogo ativo; o banco bloqueia a reserva com `FOR UPDATE`, calcula os itens e soma o total. Os itens são append-only e só entram em draft. Depois disso, contratos, datas e snapshots não podem ser reescritos. Alterações do catálogo/settings não afetam contratos antigos. Alterações de status geram histórico e timestamps, sem executar cobranças ou cancelamento automático. A máquina completa de transições/reconciliação será definida antes da fase transacional.

A migration contém os únicos defaults comerciais: sinal 50%, saldo 10 dias antes, cancelamento até 10 dias antes **inclusive**, e reembolso/retenção por inadimplência 50%/50% **do sinal**. Cada reserva guarda esses percentuais, prazos, habilitação do cancelamento e timezone. `event_date` é DATE; deadlines são colunas geradas. Timestamps são timestamptz. As futuras ações deverão comparar o dia atual em `America/Sao_Paulo`, nunca o timezone do navegador. No exemplo evento 30/deadline 20, dia 20 é elegível e dia 21 não. Nenhuma rotina de reembolso está ativa.

Holds ativos **ou convertidos** possuem índice UNIQUE por unidade/data. A passagem do relógio não libera um hold automaticamente; transação futura deverá marcá-lo expired/released. Essa proteção não implementa disponibilidade completa: ainda faltam a coordenação transacional com períodos bloqueados, duração/retirada/devolução e criação de contrato. Nenhuma promessa de disponibilidade é exibida ao cliente nesta fase.

## RLS, roles e auditoria

Todas as 19 tabelas públicas e a membership privada têm ENABLE + FORCE RLS. FORCE também sujeita proprietários comuns a RLS; superusers/BYPASSRLS continuam exceções do PostgreSQL. Grants são explícitos, inclusive após revogar os defaults do Supabase. Novos objetos começam sem grants automáticos.

Anônimos leem apenas catálogo ativo: categories, products, product_images e combos. Clientes autenticados leem seu profile, endereços, bookings, booking_items, payments e refunds, via auth.uid() → auth_user_id → relacionamento. CPF nunca fica público; somente o titular ou admin autorizado podem ler seu perfil. Não há grants de escrita genérica para clientes/admin. Sem policy explícita, não há acesso.

`admin_read` permite SELECT apenas após consulta à membership **e** à sessão em auth.sessions associada ao auth.uid()/session_id. Contas anônimas, banidas ou excluídas são recusadas; sessões com not_after vencido também. Não se consulta user_metadata/app_metadata para autorizar. Uma membership inativa ou logout revoga o acesso imediatamente. A única role desta fase é admin; concessão/revogação acontece por SQL operacional autorizado, sem API de autopromoção. O vínculo sessão/JWT segue a [documentação de sessões](https://supabase.com/docs/guides/auth/sessions); os campos de conta são os do [modelo oficial Auth](https://github.com/supabase/auth/blob/master/internal/models/user.go).

A role service_role recebe DML mínimo para futuras operações server-side: SELECT nas tabelas, INSERT/UPDATE nas tabelas operacionais, somente INSERT em booking_items e nenhuma escrita em audit_logs/status_history. DELETE/TRUNCATE nunca são concedidos. Ela não acessa memberships. **Nenhuma chave service/secret é usada ou requerida pela aplicação desta fase**. O harness operacional RLS/IDOR requer autorização explícita para obter uma chave privilegiada apenas na memória do processo local, provisionar duas contas Auth temporárias e removê-las ao terminar; não configura essa chave no aplicativo, no browser ou na Vercel. Um futuro backend privilegiado precisará autenticar/autorizar cada operação antes de usar uma credencial BYPASSRLS; a modelagem não substitui essa validação.

Há três funções SECURITY DEFINER, todas em `zaya_private`, com `search_path=''`, tabelas qualificadas e EXECUTE revogado por padrão: lookup de admin (sem parâmetros, valida identidade/sessão internamente), gravação de auditoria e histórico automático. Só o lookup tem EXECUTE para authenticated, para uso nas policies/RPC invoker. Triggers não são RPCs. As demais funções são invoker. `zaya_private` jamais deve integrar as exposed schemas da Data API.

Auditoria é gravada na mesma transação das mudanças, incluindo preço/configurações/cliente/estoque/bloqueios/contratos/operações financeiras/memberships. Metadata contém apenas `changed_columns`; não contém valores anteriores/novos, CPF, senha, OTP, cartão, tokens ou claims. Auditoria e histórico não aceitam edição ou remoção. Eventos de autenticação pertencem aos logs nativos do Supabase Auth; nenhuma credencial é registrada pelo aplicativo.

Storage prepara `zaya-product-images`, público para servir fotos comerciais, máximo 5 MiB e MIME JPEG/PNG/WebP/AVIF. Leitura é separada da escrita; INSERT/UPDATE/DELETE exigem admin real e o bucket correto. Não há upload na UI. Não colocar dados pessoais nesse bucket público.

## Executar e reproduzir

```sh
pnpm install --frozen-lockfile
pnpm test:backend
pnpm lint
pnpm typecheck
pnpm build
pnpm check:secrets
pnpm start
# Em outro terminal:
pnpm check:admin-anon-real
pnpm check:ui
```

`test:backend` roda PostgreSQL real em WASM, descartável e sem rede/credenciais. Somente os schemas de plataforma Auth/Storage são fixtures. As migrations da Zaya rodam integralmente. Os tipos iniciais vieram desse catálogo local. Agora `pnpm db:types` usa exclusivamente a CLI oficial e o projeto remoto verificado; executar após aplicar as migrations e confirmar o link. Não substitui os tipos existentes se a verificação falhar.

`check:admin` é um harness simulado e recusa builds que já incorporem uma URL Supabase real, pois NEXT_PUBLIC_ é fixado no build. Nunca enviar credenciais sintéticas para produção. `check:admin-anon-real` usa o servidor local em produção configurado para o projeto oficial, sem autenticar usuário fictício. Testes de conta autorizada exigem login real seguro. Playwright exige Chromium instalado (`pnpm exec playwright install chromium`). Resultados/inventário JSON, logs e capturas ficam em test-results, ignorado pelo Git/Vercel.

Com Docker instalado, o CLI também permite um stack Supabase completo:

```sh
pnpm exec supabase start
pnpm exec supabase db reset --local --no-seed
```

Reset é apenas para o banco **local descartável**; destrói seus dados locais. Não executar `db reset --linked` ou remoto. O config.toml local desabilita signup/usuário anônimo, exige senha forte para criação de usuários e deixa schemas privados fora da API. Esse arquivo NÃO comprova nem aplica automaticamente as mesmas configurações no projeto hospedado.

## Aplicar somente no projeto exclusivo Zaya Fest

1. Usar exclusivamente o projeto já criado e informado pelo responsável: **Zaya Fest**, ref **frprtjjqazxbtqdtjvkh**, região **sa-east-1**, URL **https://frprtjjqazxbtqdtjvkh.supabase.co**. Não criar outro projeto; não usar Retorna Saas ou Retorna Preview.
2. Autenticar o CLI (`pnpm exec supabase login`) e executar `pnpm check:supabase-project`. O script consulta metadata remota e recusa ref/nome/região divergentes, projeto inacessível ou não saudável. Somente depois de aprovado: `pnpm exec supabase link --project-ref frprtjjqazxbtqdtjvkh`. Nunca informar senha/token como argumento do shell, arquivo versionado ou mensagem de chat.
3. Auditar schemas, tabelas, migrations, grants e policies existentes antes da aplicação. Estas migrations iniciais esperam ausência dos objetos Zaya; se houver estrutura prévia, criar evolução incremental, não sobrescrever/resetar.
4. Repetir `pnpm check:supabase-project`, confirmar que `supabase/.temp/project-ref` contém o ref oficial e executar `pnpm exec supabase db push --linked --dry-run --skip-vault`. As três migrations iniciais e a corretiva 20261007212223 foram aplicadas pelo CLI; histórico local/remoto coincidente. A corretiva consolida policies SELECT sem ampliar acesso e fecha EXECUTE global para funções futuras. Nenhuma migration histórica foi reescrita.
5. Repetir a inspeção de RLS/grants/constraints/índices/funções/triggers (`supabase/security-inspection.sql`) e advisors no projeto real. Testar anon, dois clientes e admin com sessões reais; fixtures locais não bastam para declarar o remoto aprovado.
6. Configurar Auth do projeto real: email/password para administradores provisionados, signup público/anonymous desligados nesta fase, limites de login e proteção contra abuso revisados. Senhas são gerenciadas pelo Auth, nunca em profiles. Não há signup/OTP/reset no site.
7. Criar o primeiro administrador pelo Auth em ambiente seguro; obter seu UUID real e conceder membership por SQL parametrizado ou editor seguro. A linha recebe novo UUID nativo. Não colocar senha, email pessoal ou UUID de usuário real na migration/seed.

Concessão operacional (placeholder ilustrativo, não executar literalmente):

```sql
insert into zaya_private.admin_memberships(user_id) values (:auth_user_uuid);
-- Revogar, preservando identidade/histórico:
update zaya_private.admin_memberships set is_active = false where user_id = :auth_user_uuid;
```

## Ambiente e próximos passos

Só duas variáveis são necessárias: NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, ambas do projeto correto. Colocar os valores reais em .env.local ou no ambiente autorizado da Vercel. .env.example contém apenas valores fictícios; futuros secrets estão comentados, sem prefixo público. Nunca commitar .env, .env.local, config de login, chaves ou dumps com dados pessoais. `pnpm check:supabase` confirma endpoint Auth sem imprimir chave/corpo.

Produção e testes precisam de isolamento de dados. Preview que use o Auth de produção pode abrir sessões reais; preferir projeto/branch exclusivo de testes antes de ativar o login remoto em Preview. Ainda não há ambiente de testes configurado; nunca usar Retorna. Após alterar NEXT_PUBLIC_, rebuild/deploy. Destino Vercel confirmado pela CLI: zayafest/zaya, ID prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ. Vínculo local corrigido; URL e publishable oficiais configuradas em Production e verificadas em memória. Mercado Pago preservado; nenhum deploy executado.

Não foram implementados OTP, Mercado Pago, WhatsApp, carrinho, checkout, reservas públicas, webhooks, pagamentos, reembolsos, notificações, automações ou uploads reais. A Fase 2 exige revisão dessa fundação e novas operações backend autenticadas, com transições/limites de reembolso/disponibilidade/idempotência calculados no servidor e protegidos transacionalmente.
