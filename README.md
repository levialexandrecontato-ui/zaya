# Zaya Fest

Next.js 16.3.8, React 19, TypeScript, Tailwind CSS e Supabase. A Fase 2 conecta o catálogo real, o admin operacional, imagens comerciais, carrinho e disponibilidade transacional. A identidade aprovada da Home foi preservada.

Supabase oficial: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. Vercel: **zayafest/zaya**, projeto **prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ**. GitHub: [levialexandrecontato-ui/zaya](https://github.com/levialexandrecontato-ui/zaya), branch principal `main`. Domínios: `zayafest.com.br` e `www.zayafest.com.br`.

Arquitetura: [Fase 1](docs/backend-phase-1.md), [recovery administrativo](docs/admin-password-recovery.md), [Fase 2](docs/backend-phase-2.md). As funcionalidades financeiras, WhatsApp e OTP de clientes ficam para fases posteriores.

## Desenvolvimento

Requisitos: Node.js **24.x** e pnpm **11.25.0**.

```sh
pnpm install --frozen-lockfile
# Copiar .env.example para .env.local e configurar o projeto apropriado.
pnpm dev
```

Abra [localhost](http://127.0.0.1:3000). Sem configuração válida, o catálogo apresenta um estado amigável; nenhum mock se transforma em preço ou disponibilidade comercial.

```sh
pnpm lint
pnpm typecheck
pnpm test:backend
pnpm test:commerce
pnpm build
pnpm check:secrets
pnpm start
```

O lint exige zero warnings e erros TypeScript interrompem o build. O CI executa os mesmos checks sem credenciais externas. Instale Chromium com `pnpm exec playwright install chromium` para QA visual.

## Configuração segura

Variáveis necessárias:

| Nome | Uso |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL pública do projeto escolhido |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave publishable oficial |
| `ZAYA_COMMERCE_GATEWAY_KEY` | Segredo de 32 bytes em hexadecimal, exclusivamente server-side |

O cliente público recusa chaves privilegiadas. Clientes browser/SSR ficam em `src/lib/supabase`; código de consultas privadas é protegido por `server-only`. Nenhuma service role é necessária para a aplicação.

O gateway público de carrinho exige a chave própria de escopo limitado e seu hash SHA-256 correspondente em `zaya_private.commerce_gateway`. Somente o hash é armazenado no banco. Essa chave não permite CRUD administrativo, acesso a dados pessoais ou pagamentos. Uma instalação nova exige provisionamento seguro do par chave/hash; não inserir valores em migrations, README, argumentos de terminal ou chat. A instância oficial já foi provisionada e a variável foi adicionada como Secret da Vercel Production.

`.gitignore` e `.vercelignore` excluem ambientes reais, credenciais, temporários, logs, resultados e builds. Somente `.env.example`, com valores fictícios, é versionado. Nunca imprimir valores de variáveis ou respostas brutas de autenticação.

## Operação do catálogo

1. Entrar em `/admin/login` com a conta autorizada pelo proprietário. Supabase Auth sozinho não concede administração; a membership privada e a sessão são verificadas server-side e pelo banco.
2. Em **Estoque**, cadastrar cada unidade física com seu código próprio.
3. Em **Catálogo**, criar categorias e decorações, definir preço total em reais e selecionar **Itens de estoque usados por este kit**, que são obrigatórios para a disponibilidade. Em **Fotos da decoração**, selecionar várias fotos, descrever, escolher a principal e ordenar antes de salvar; fotos existentes também podem ser editadas, ordenadas e arquivadas.
4. Em **Configurações**, definir dias/horários de retirada e devolução relativos à festa. Enquanto estiverem vazios, a disponibilidade não é confirmada e nenhum hold pode ser criado.
5. Em **Calendário**, consultar recursos por data, criar bloqueios explícitos e liberá-los preservando o histórico.

As cinco categorias iniciais são Kids, Teen, Adulto, Casal e Revelação. Produtos, preços e recursos reais devem ser cadastrados pelo administrador; os antigos produtos demonstrativos foram removidos. Fotos iniciais das categorias e do Hero preservam os arquivos da identidade aprovada. Novas fotos comerciais usam o bucket existente `zaya-product-images`, com uploads somente administrativos.

A Home e `/decoracoes/[slug]` leem o Supabase em SSR dinâmico. `React.cache` compartilha consultas apenas dentro do request; alterações aparecem na próxima navegação/refresh. Uma consulta aninhada traz imagens dos produtos, evitando N+1. O admin busca somente as tabelas necessárias para cada seção.

**Adicionais disponíveis** associa outros produtos com composição física própria, separadamente dos itens obrigatórios. O admin pode ordenar, ativar, remover e definir preço específico. A escolha pública e a aplicação desse preço ainda não foram liberadas. A futura seleção deverá enviar todos os SKUs escolhidos para a mesma transação de disponibilidade; ver [modelagem de fotos e adicionais](docs/catalog-photos-addons.md).

O editor possui seções recolhíveis e ações por toque. Uploads passam por decoder real no servidor, limite de 5 MB e 40 milhões de pixels, orientação automática, remoção de EXIF e conversão para WebP de até 2400 px. Até 20 fotos ativas por produto; a primeira é principal e sua remoção promove a próxima por ordem, criação e UUID. O bucket existente continua público para leitura e restrito ao admin para escrita. Arquivos arquivados são preservados. Fotos comerciais usam Next/Image com domínio e caminho específicos; os arquivos visuais aprovados da Home mantêm seu comportamento anterior.

## Carrinho e disponibilidade

O navegador guarda somente IDs, quantidades e a data escolhida. O servidor recalcula preço, sinal informativo, composição, status e período a cada verificação. Mudança de preço exige confirmação explícita. A data é compartilhada entre Hero, produto e carrinho, inclusive após refresh.

**Continuar locação** revalida todos os itens e cria apenas holds temporários de 15 minutos. Não cria reserva financeira, checkout ou cobrança. Os intervalos são `[início, fim)` no fuso America/Sao_Paulo. Locks ordenados nas unidades físicas e exclusão GiST impedem ocupações incompatíveis; bloqueios e reservas existentes também são verificados. Alterar o período cria novos UUIDs. O prazo não aumenta com refresh ou repetição do pedido.

## Testes

| Comando | Evidência |
| --- | --- |
| `pnpm test:backend` | Schema, RLS, grants, integridade e auditoria da Fase 1 |
| `pnpm test:commerce` | PostgreSQL real em PGlite com todas as migrations; períodos, combos, holds, preço e permissões |
| `pnpm test:catalog` | RLS/IDOR de fotos e adicionais, principal/ordem/arquivamento, estoque e decoder real de imagens |
| `node scripts/check-catalog-real.mjs` | Data API e contexto SQL somente de leitura no projeto oficial, sem criar dados de teste |
| `pnpm check:commerce-ui` | Build isolado, Auth/REST local e PostgreSQL real; fluxo de catálogo/carrinho/admin em sete larguras |
| `pnpm check:admin-recovery` | Regressão do recovery em build isolado, sem credenciais reais |
| `pnpm check:ui` | Home, imagens, navegação, foco e movimento reduzido; requer servidor na porta 3000 ou `PREVIEW_URL` |
| `pnpm check:remote-schema` | Comparação integral do schema oficial com as migrations locais |
| `pnpm check:remote-supabase` | Anon via Data API real e probes estruturais com rollback |
| `node scripts/check-commerce-remote.mjs` | RLS/IDOR em contextos SQL e concorrência com duas conexões reais |
| `pnpm db:types` | Tipos oficiais gerados pela CLI do projeto real |
| `pnpm check:secrets` | Código, artefatos públicos e logs; comparações de secrets somente em memória |

Os testes isolados usam usuários sintéticos exclusivamente em provider local e recusam builds contendo URLs Supabase reais. Probes remotos usam UUIDs existentes em contextos SQL, sem criar/remover usuários Auth ou mudar memberships; isso testa as policies reais, mas não substitui autenticação HTTP assinada. O teste concorrente mantém um recurso técnico inativo/retirado e seu hold liberado para preservar a auditoria. Não executar testes operacionais no banco sem entender seu efeito.

Os antigos `check:admin-real` e `check:rls-idor-real` são ferramentas operacionais de homologação da Fase 1 e exigem autorização específica: não fazem parte do CI nem da Fase 2 automática.

## Vercel

Usar exclusivamente o projeto existente `zayafest/zaya`, Node 24.x, raiz do repositório e Production Branch `main`. `vercel.json` define Next.js e `pnpm lint && pnpm typecheck && pnpm build`. `ENABLE_EXPERIMENTAL_COREPACK=1` mantém o pnpm fixado.

Production contém as duas variáveis públicas Supabase e o segredo próprio do gateway. Development e Preview ainda exigem decisão de isolamento; não utilizar os projetos Retorna. As variáveis Mercado Pago existentes são preservadas e não usadas nesta fase. Toda mudança exige novo deployment para publicar o código e incorporar variáveis públicas.

## Montador visual — Fase 2.5

O montador tem rota própria `/decoracoes/[slug]/montar`. A Home continua levando à página da decoração. A evolução local agora usa uma **foto interativa**: o cliente seleciona itens e vê as posições oficiais do produto, sem ferramentas de edição. Em **Componentes**, cadastre imagens transparentes, tipo, medidas sugeridas/manuais e unidades físicas equivalentes. No editor da decoração, use **Componentes**, **Cenário do montador** e **Demonstração interativa**. O admin prepara, compara com a capa, ajusta e salva as posições; o cliente usa essa mesma composição.

Componente visual é separado do estoque: o servidor escolhe uma unidade disponível de seu pool. Recursos obrigatórios sem representação visual permanecem na composição física. O preço base não diminui ao remover um incluído permitido. A seleção não reserva estoque; continuar revalida todo o carrinho e cria apenas os holds existentes.

`pnpm test:builder` verifica compatibilidade, imagens transparentes e histórico. `pnpm test:interactive-demo` cobre composição oficial, IDs, cenários, dimensões, RLS/IDOR, snapshots e compatibilidade de dados anteriores. `pnpm check:interactive-demo-ui` executa o fluxo completo em build de produção isolado com fixtures exclusivamente locais. `pnpm check:commerce-ui` revalida os fluxos comerciais. Ver [nova arquitetura](docs/interactive-demo-architecture.md) e [relatório local](docs/interactive-demo-local-report.md).

A migration original `20261012014403_phase25_visual_builder.sql` está aplicada exclusivamente no Supabase oficial e a Fase 2.5 anterior está publicada. Ver [homologação remota](docs/phase25-remote-report.md).

A evolução **foto interativa** está somente local. A migration nova `20261012080905_interactive_product_demo.sql` foi testada em PostgreSQL isolado e ainda não foi aplicada remotamente. Antes de publicar, é necessário homologá-la no projeto oficial e gerar os tipos oficiais com `pnpm db:types`. Até lá, os tipos preservam a base oficial e incluem extensões locais explicitamente identificadas. `pnpm check:remote-schema` exige o schema novo; falhará enquanto essa migration estiver pendente. Nenhuma variável nova é necessária. Um `pnpm dev` apontado ao Supabase anterior não apresenta o admin/demo novos corretamente; use a homologação isolada para revisar esta etapa. Não fazer push/deploy sem a autorização correspondente.

Roteiros operacionais: `node scripts/check-builder-remote.mjs` e `node scripts/check-builder-concurrency-remote.mjs`. Exigem autorização de homologação no projeto oficial, sessão administrativa existente e, no teste de concorrência, uma unidade real disponível. Não fazem parte do CI automático; o segundo roteiro mantém um lock curto e depois reverte ambos os probes.

## Fase 3A — Reservas e fundação Meta

Reservas agora tem listagem e detalhe em `/admin/reservas/[publicCode]`, protegidos pela autorização administrativa existente. Configurações permite salvar um ou dois destinatários normalizados em E.164. A configuração não dispara mensagens nesta fase.

O registry, o cliente Cloud API e o webhook GET/POST ficam em `src/lib/notifications`. As seis variáveis Meta constam de `.env.example` e são exclusivamente server-side. Nenhum endpoint genérico de envio foi criado. O armazenamento usa a capability server-side já existente `ZAYA_COMMERCE_GATEWAY_KEY`, sem uma nova service role.

Execute `pnpm test:phase3a` e `pnpm check:phase3a-ui` para homologar com PostgreSQL e Auth/Data API descartáveis, sem acessar o Supabase oficial nem enviar mensagens reais. O segundo comando compila a aplicação de produção isolada e testa o handshake, HMAC, sessão administrativa e telas responsivas. `pnpm db:types` gera os tipos oficiais; `database.client.types.ts` acrescenta somente NULL aos argumentos de telefone já aceitos pela RPC SQL.

A migration `20261012202932_phase3a_admin_reservations_meta.sql` foi aplicada exclusivamente no Supabase oficial `frprtjjqazxbtqdtjvkh`, com schema/grants/RLS/RPCs homologados remotamente e tipos oficiais gerados. `node scripts/check-phase3a-remote.mjs` executa probes administrativos/Meta com rollback; requer autorização remota, vínculo oficial e sessão Auth administrativa existente. O roteiro não envia mensagens nem cria reservas/estoque. Ver [relatório local original](docs/phase3a-local-report.md) e [rollout remoto](docs/phase3a-remote-report.md). Configuração manual do webhook na Meta e envio controlado permanecem gates separados; não ativar gatilhos automáticos.

## Fase 3B — Gate 1, rollout sem cobrança

Checkout em `/checkout`, acompanhamento em `/reserva/[publicCode]` e webhook em `/api/webhooks/mercadopago`. As rotas do cliente ficam sob `/api/cart/bookings` para aproveitar o cookie HttpOnly do carrinho existente. O backend reconcilia composição, estoque, preços e sinal de 50%; nenhum valor do navegador autoriza cobrança. A confirmação depende de GET server-side da Orders API e de uma transação no banco.

A migration `20261013003835_phase3b_deposit_orders.sql`, aplicada no Supabase oficial após autorização específica, centraliza carrinho 15 minutos, checkout 40 minutos e Pix 30 minutos. Uma Order incerta mantém o estoque protegido; aprovação tardia sem disponibilidade registra exceção administrativa. Há apenas um checkout por capability de carrinho, com acompanhamento no mesmo navegador durante a sessão existente de duas horas. Não existe OTP/portal do cliente nesta fase.

Execute `pnpm test:phase3b` e `pnpm check:phase3b-ui`. O segundo cria um build de produção em `.infra-temp/phase3b-qa`, usa PostgreSQL/Auth/Data API/Orders HTTP locais e substitui o Brick por um simulador de tokenização, sem dados de cartão. Nenhum serviço de produção é usado. Audite esse artefato com `pnpm check:secrets .infra-temp/phase3b-qa/.next`. Resultados e capturas ficam em `test-results` e são ignorados pelo Git.

Variáveis preservadas: `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` exclusivamente no servidor; `NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY` somente para o SDK oficial no browser. Nenhum valor/env foi criado ou alterado. Tipos oficiais regenerados pelo Supabase CLI; o adaptador expressa somente argumentos nullable.

Ver [homologação local](docs/phase3b-local-report.md) e [banco oficial/Gate 1](docs/phase3b-gate1-database-report.md). `node scripts/check-phase3b-remote.mjs` exige autorização, vínculo oficial e sessão admin existente; seus probes usam ROLLBACK, sem bookings/estoque/crédito simulado. Configuração manual do webhook e teste oficial sem cobrança são gates posteriores à publicação. Order/cobrança real e gatilhos WhatsApp exigem nova autorização. Refund, saldo operacional, cron e Fase 3C continuam fora do escopo.

## Organização do código

- `src/app`: Home, produto, rotas do carrinho e admin.
- `src/components`: identidade da Home, seleção de data, carrinho, produto e editores administrativos.
- `src/lib/catalog`, `src/lib/commerce`: dados, imagens, contratos e validação.
- `src/lib/admin`, `src/lib/supabase`: autorização, consultas, clients SSR e tipos oficiais.
- `supabase/migrations`: histórico imutável das Fases 1 e 2.
- `scripts`, `tests/backend`: verificações e fixtures isoladas.
- `docs`: arquitetura e relatórios de homologação.
- `public/images`, `public/fonts`: identidade aprovada e fontes locais licenciadas.

Logo e Hero continuam em seus componentes/arquivos atuais. Produtos e fotos comerciais agora são gerenciados no admin, sem editar arquivos mockados. Conteúdo de depoimentos continua exigindo autorização real.
