# Zaya Fest

Next.js 16.3.8 App Router, TypeScript, Tailwind CSS e Lucide. A Home mantém a identidade aprovada e seus dados demonstrativos. A Fase 1 prepara migrations PostgreSQL, RLS, snapshots, auditoria e painel administrativo protegido por Supabase Auth. Não há reservas públicas, checkout, pagamentos, OTP, notificações ou uploads reais.

Arquitetura e aplicação segura: [Backend — Fase 1](docs/backend-phase-1.md). Resultados, matriz RLS/grants e limites da evidência: [Relatório de homologação](docs/security-phase-1.md). Projeto oficial confirmado e linked: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. Quatro migrations aplicadas e schema real verificado. Recovery, nova senha, login e sessão administrativa homologados manualmente pelo proprietário em 08/10/2026. IDOR remoto entre duas contas reais permanece uma verificação complementar não executada; não criar outro projeto.

Recuperação administrativa: [fluxo de reset de senha](docs/admin-password-recovery.md). `/admin/reset-password` usa PKCE oficial, cookie recovery separado, validação server-side e compatibilidade com links implícitos. Site URL/redirects do projeto oficial foram atualizados; nenhum token do link real anterior foi reutilizado. `pnpm check:admin-recovery` testa o fluxo em cópia isolada sem credenciais reais.

## Experiência mobile e próximas etapas

Header compacto, menu com overlay e saída animada, foco contido e rolagem do fundo bloqueada. Carrosséis usam scroll nativo com snap por proximidade, sem autoplay. Transições usam opacity/transform e respeitam redução de movimento; a entrada das seções usa um IntersectionObserver, sem listeners de scroll. O conteúdo permanece visível sem JavaScript.

Os seletores compartilham a data apenas em memória. Não consultam disponibilidade ou persistem uma reserva. Os textos de pagamento e WhatsApp descrevem um fluxo futuro, explicitamente sinalizado como em breve.

`CustomerStories` não renderiza com dados vazios; deve receber somente conteúdo real autorizado. `ReservationUI` prepara componentes visuais de progresso (Produto → Data → Dados pessoais → Retirada → Resumo → Pagamento → Confirmação) e uma barra inferior de preço/Reservar para páginas futuras de produto. Esses componentes não estão na Home e não executam checkout.

Destino Vercel confirmado pela CLI: **zayafest/zaya**, Project ID **prj_TY0AWpOuRminv0CiB1Ax4vU5DlQQ**, Team ID **team_U5O0mT1XFkdOxqFpR4OeJsxN**, repositório `levialexandrecontato-ui/zaya`, branch `main`. Domínios: `zayafest.com.br` e `www.zayafest.com.br`. Publicação autorizada após homologação manual. O relatório de release registra o SHA, deployment e smoke tests efetivamente concluídos.

## Desenvolvimento

Requisitos: **Node.js 24.x** e **pnpm 11.25.0**, definidos em `.nvmrc` e `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abra http://127.0.0.1:3000. A Home funciona sem variáveis Supabase: os clientes só são inicializados quando chamados.

```sh
pnpm lint
pnpm typecheck
pnpm test:backend
pnpm build
pnpm check:secrets
pnpm start
# Em outro terminal, com o servidor acima em execução:
pnpm check:admin-anon-real
```

O lint exige zero warnings. Erros de TypeScript não são ignorados. O workflow `.github/workflows/ci.yml` executa instalação com lockfile, lint, typecheck, testes de banco/RLS, build e auditoria de secrets em pushes para `main` e pull requests, sem credenciais externas. Com pnpm start em outro terminal, check:admin-anon-real testa a proteção anônima no build configurado para o Supabase oficial. check:admin é exclusivamente simulado e recusa builds que incorporem URL Supabase real, para não enviar credenciais sintéticas ao serviço remoto. Chromium é necessário para QA.

## Organização

- `src/app`: Home, metadata e estilos com tokens de marca.
- `src/components`: seções e controles reutilizáveis.
- `src/data`: categorias e kits demonstrativos.
- `src/types/catalog.ts`: contratos para integração futura.
- `src/lib/supabase`: configuração, tipos gerados e clientes browser/SSR separados.
- `src/lib/admin`: autorização server-side, DAL de leitura e navegação.
- `src/app/admin`: login administrativo e 11 páginas protegidas, mobile-first.
- `supabase/migrations`: schema, segurança e Storage versionados.
- `scripts` e `tests/backend`: testes de RLS, integridade, admin e secrets.
- `docs`: arquitetura, segurança, instruções e pendências da Fase 1.
- `public/images`: logo fornecida e fotografias temporárias da referência.
- `public/fonts`: Lilita One e DM Sans locais, com licenças OFL.

## GitHub

Repositório: [levialexandrecontato-ui/zaya](https://github.com/levialexandrecontato-ui/zaya). Branch principal: `main`.

`.gitignore` exclui arquivos de ambiente, chaves privadas, dependências, builds, logs, temporários, resultados de testes e `.vercel`. Somente `.env.example`, com valores fictícios, deve ser versionado. As credenciais reais ficam no ambiente local ou no painel da Vercel.

## Supabase

Dependências oficiais `@supabase/supabase-js` e `@supabase/ssr`, com versões fixas e lockfile.

Copie `.env.example` para `.env.local` e substitua os valores pelo **Project URL** e uma chave **Publishable** do projeto:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_example_replace_me
```

Os valores acima são fictícios; os nomes seguem a [documentação oficial](https://supabase.com/docs/guides/auth/server-side/creating-a-client). O cliente público não aceita chaves secret ou service_role. A aplicação desta fase usa somente publishable + sessão validada; não requer chave privilegiada.

- `browser.ts`: `createBrowserClient` da integração oficial `@supabase/ssr`.
- `server.ts`: protegido por `server-only`, cliente SSR por request com sessão administrativa em cookies oficiais HttpOnly, chave publishable e RLS.
- `config.ts`: valida as variáveis ao usar o cliente; não se conecta na importação ou no build.
- `src/proxy.ts`: renovação de sessão e headers anti-cache apenas nas rotas `/admin`.

O admin usa e-mail e senha gerenciados pelo Auth, conforme autorizado. Não há cadastro público ou login de clientes. Cada página e consulta validam o usuário no Auth e verificam membership privada/sessão ativa no banco. Cliente comum não pode promover sua conta. Consulte a documentação para provisionar o primeiro admin sem inserir credenciais em migrations.

O único usuário confirmado do projeto oficial foi vinculado por UUID à membership administrativa e a concessão foi auditada. `pnpm check:admin-real` abre a tela local para autenticação manual direta e verifica rotas, cookies, RLS, auditoria, Storage, revogação e logout. Não lê nem grava a senha. Exige o servidor local iniciado com build de produção e configuração oficial.

`pnpm check:rls-idor-real` é operacional e exige autorização explícita: obtém temporariamente uma chave privilegiada em memória, cria duas contas Auth de QA, autentica suas sessões reais, prova RLS/IDOR com dados comerciais em transação revertida e exclui exclusivamente essas contas temporárias. Não adiciona chaves ao ambiente, não integra o código à aplicação e não roda em CI. A execução está pendente de autorização; o script está preparado para revisão.

### Testar configuração

```sh
pnpm check:supabase
```

O comando carrega os arquivos de ambiente como o Next.js e consulta o endpoint de configurações do serviço Auth usando a chave pública. Não cria usuários, sessões, tabelas ou registros. Não imprime a chave nem o corpo da resposta. Confirma conectividade e aceitação da chave; não substitui os testes de RLS. Falha com mensagem explícita se as variáveis estiverem ausentes, fictícias, inválidas ou forem recusadas. Não adiciona interface ou rota de diagnóstico na Home.

**Infraestrutura real configurada:** login manual concluído, ref/nome/região/estado confirmados, CLI linked, quatro migrations aplicadas e schema/RLS/grants comparados com o local. Somente o projeto Zaya foi alterado. `pnpm check:supabase-project` valida a identidade antes de operações. Não enviar secrets pelo chat.

O `.env.local` recebeu NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY obtidas diretamente do projeto oficial. Demais variáveis preservadas; o exemplo continua fictício. A conexão Auth e os testes anon/estruturais remotos passaram. Nenhuma chave privilegiada adicionada.

`pnpm db:types` já substituiu os tipos iniciais pelo output da CLI oficial do banco real. O comando interrompe se o destino divergir ou o schema estiver incompleto, preservando os tipos existentes. `pnpm check:remote-schema` compara todos os objetos com as migrations locais; `pnpm check:remote-supabase` testa anon e probes SQL com rollback. Probes não criam usuários Auth nem efetuam pagamentos; deixam apenas gaps esperados de sequence. Login e recovery reais foram aprovados manualmente; IDOR entre duas contas reais não foi executado.

`pnpm check:production` verifica Home, login/reset e onze rotas protegidas nos domínios oficiais sem autenticação. `pnpm check:production --authenticated` abre uma janela para o proprietário autenticar diretamente e verifica sessão, refresh, logout e bloqueio posterior de `/admin`. Não lê senhas, cookies ou tokens; não modifica membership. Resultados ficam em `test-results`, ignorados pelo Git. Para QA completo da Home publicada, use `PREVIEW_URL=https://zayafest.com.br pnpm check:ui` no shell apropriado.

## Vercel

O projeto existente `zayafest/zaya` já está vinculado ao repositório `levialexandrecontato-ui/zaya`. Não criar outra equipe ou outro projeto. Para revisar a configuração do próximo deploy:

- Framework: **Next.js**.
- Root Directory: raiz do repositório.
- Production Branch: **main**.
- Node.js: **24.x**.
- Build command: definido em `vercel.json`, `pnpm lint && pnpm typecheck && pnpm build`.
- Output Directory: padrão do Next.js, sem export estático.
- Variável de build `ENABLE_EXPERIMENTAL_COREPACK=1` para usar o pnpm fixado em `package.json`, conforme a [documentação da Vercel](https://vercel.com/docs/builds/configure-a-build#corepack).

Cadastre as variáveis em **Settings → Environment Variables**, nunca no código ou em `vercel.json`:

| Ambiente | URL e publishable key |
| --- | --- |
| Development | Ainda sem projeto Supabase de testes configurado. Não usar Retorna. |
| Preview | Ainda sem projeto Supabase de testes configurado. Não usar Retorna. |
| Production | URL e publishable oficiais configuradas e comparadas em memória. |

Se Preview/Development precisarem temporariamente do projeto oficial, documentar o compartilhamento antes de configurar e não realizar testes destrutivos. As duas variáveis públicas Supabase foram adicionadas em Production. As três variáveis Mercado Pago foram preservadas, confirmando seus metadados antes/depois; nenhum valor foi exibido. URL e chave pertencem ao mesmo projeto.

Depois de mudar `NEXT_PUBLIC_`, faça novo deploy: o Next.js incorpora os valores públicos no build. O login administrativo exige configurar o projeto Auth correto e uma membership autorizada; não exige chaves secretas. Não configure Preview com Auth/dados de produção sem decidir seu isolamento.

O projeto confirmado usa Node.js 24.x; o dashboard ainda informa Framework Other. `vercel.json` define Next.js e os checks obrigatórios para o próximo deploy. Nenhuma configuração de framework/build remoto foi alterada nesta homologação. `.vercelignore` exclui arquivos de ambiente, autenticação local, temporários e builds do envio de arquivos para a Vercel.

## Verificação visual

Com o site executando:

```sh
pnpm exec playwright install chromium
pnpm check:ui
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE` permite reutilizar um Chromium instalado. `PREVIEW_URL` permite verificar outra origem, inclusive o deploy público.

O roteiro verifica oito larguras de 320 a 1920 px, imagens, overflow, labels das categorias, menu, data, detalhes, filtros, busca, carrosséis, reserva demonstrativa, foco e movimento reduzido. Verifica console, requisições com erro e a resposta 404 para rota inexistente. Capturas e relatório ficam em `test-results/`, ignorado pelo Git.

## Imagens e conteúdo

As fotos têm a resolução da referência e os preços são ilustrativos. Os recortes estão comprimidos em WebP e são servidos com `next/image`, sem ampliação pelo otimizador. Substitua por fotos reais de maior resolução e reative a otimização em `next.config.ts` quando disponíveis.

Para trocar imagens, atualize os campos nos arquivos de `src/data` e a foto do hero em `src/components/Hero.tsx`. A logo está em `public/images/logo.png`; as cores em `:root` de `src/app/globals.css`.

Casal e Revelação têm estado vazio porque existem apenas quatro kits mockados. Instagram e WhatsApp aguardam os contatos oficiais. A data selecionada não consulta disponibilidade e não persiste ao recarregar.
