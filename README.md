# Zaya Fest

Next.js App Router, TypeScript, Tailwind CSS e Lucide, com infraestrutura preparada para GitHub, Vercel e Supabase. A Home mantém a identidade aprovada, com composição mobile voltada aos kits e dados demonstrativos. Não há reservas reais, autenticação, admin, pagamentos, tabelas ou uploads.

## Experiência mobile e próximas etapas

Header compacto, menu com overlay e saída animada, foco contido e rolagem do fundo bloqueada. Carrosséis usam scroll nativo com snap por proximidade, sem autoplay. Transições usam opacity/transform e respeitam redução de movimento; a entrada das seções usa um IntersectionObserver, sem listeners de scroll. O conteúdo permanece visível sem JavaScript.

Os seletores compartilham a data apenas em memória. Não consultam disponibilidade ou persistem uma reserva. Os textos de pagamento e WhatsApp descrevem um fluxo futuro, explicitamente sinalizado como em breve.

`CustomerStories` não renderiza com dados vazios; deve receber somente conteúdo real autorizado. `ReservationUI` prepara componentes visuais de progresso (Produto → Data → Dados pessoais → Retirada → Resumo → Pagamento → Confirmação) e uma barra inferior de preço/Reservar para páginas futuras de produto. Esses componentes não estão na Home e não executam checkout.

A publicação das alterações aguarda definição do projeto Vercel: o projeto original foi removido após seu primeiro deploy. O projeto atualmente chamado `zaya` serve outro site; não deve receber esta versão sem confirmar o destino.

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
pnpm build
pnpm start
```

O lint exige zero warnings. Erros de TypeScript não são ignorados. O workflow `.github/workflows/ci.yml` executa instalação com lockfile, lint, typecheck e build em pushes para `main` e pull requests, sem credenciais externas.

## Organização

- `src/app`: Home, metadata e estilos com tokens de marca.
- `src/components`: seções e controles reutilizáveis.
- `src/data`: categorias e kits demonstrativos.
- `src/types/catalog.ts`: contratos para integração futura.
- `src/lib/supabase`: configuração e clientes browser/servidor.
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

Os valores acima são fictícios; os nomes seguem a [documentação oficial](https://supabase.com/docs/guides/auth/server-side/creating-a-client). O cliente público não aceita chaves secret ou service_role. Nenhuma chave privilegiada é necessária nesta etapa; se usada futuramente, ficará exclusivamente no servidor, sem prefixo `NEXT_PUBLIC_`.

- `browser.ts`: `createBrowserClient` da integração oficial `@supabase/ssr`.
- `server.ts`: protegido por `server-only`, cliente anônimo por chamada, sem sessão persistente ou chave privilegiada.
- `config.ts`: valida as variáveis ao usar o cliente; não se conecta na importação ou no build.

Não há autenticação. Quando adicionada, o cliente do servidor precisará do adaptador oficial de cookies e do proxy de atualização de sessão em conjunto. O cliente atual não lê sessões de usuários.

### Testar configuração

```sh
pnpm check:supabase
```

O comando carrega os arquivos de ambiente como o Next.js e consulta o endpoint de configurações do serviço Auth usando a chave pública. Não cria usuários, sessões, tabelas ou registros. Não imprime a chave nem o corpo da resposta. Confirma conectividade e aceitação da chave, não permissões de tabelas ainda inexistentes. Falha com mensagem explícita se as variáveis estiverem ausentes, fictícias, inválidas ou forem recusadas. Não adiciona interface ou rota de diagnóstico na Home.

**Provisionamento pendente:** a criação de Zaya Fest na organização Retorna foi recusada pelo limite de dois projetos gratuitos ativos da conta. É preciso liberar uma vaga ou escolher um plano com capacidade adicional. Nenhum projeto existente foi alterado; não há conexão real validada ainda.

## Vercel

Importe `levialexandrecontato-ui/zaya` em uma conta/equipe autorizada, concedendo acesso ao repositório:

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
| Development | Projeto de desenvolvimento; `.env.local` no computador. |
| Preview | Projeto de testes quando existir. |
| Production | Projeto destinado à produção. |

Na fase atual sem escrita de dados, o mesmo projeto pode servir aos três ambientes por decisão explícita. Antes de operações de escrita, use projetos de teste separados da produção. URL e chave devem pertencer ao mesmo projeto.

Depois de mudar `NEXT_PUBLIC_`, faça novo deploy: o Next.js incorpora os valores públicos no build. Não é necessário configurar Auth redirects ou chaves secretas enquanto não houver login.

O projeto Vercel original foi configurado com Next.js, Node.js 24.x, checks obrigatórios no build e Corepack nos três ambientes, mas foi removido após o deploy. Essas configurações devem ser aplicadas ao destino confirmado para a Zaya Fest. A ausência de variáveis Supabase não bloqueia a publicação da Home atual. `.vercelignore` exclui arquivos de ambiente, autenticação local, temporários e builds do envio de arquivos para a Vercel.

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
