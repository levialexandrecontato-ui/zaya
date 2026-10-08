# Recuperação de senha administrativa

Rota: `/admin/reset-password`. Projeto oficial: **Zaya Fest / frprtjjqazxbtqdtjvkh / sa-east-1**. Nenhuma migration, alteração de membership ou relaxamento de RLS foi necessário.

## Fluxo

1. “Esqueci minha senha” leva da tela administrativa à rota de recuperação. A solicitação usa `resetPasswordForEmail` oficial com **PKCE S256** e `redirectTo` explícito. A resposta não confirma se a conta existe, se é admin ou se o e-mail foi entregue. Os limites do Supabase Auth permanecem ativos.
2. O verifier fica em cookie SSR **HttpOnly**, com nome próprio e path `/admin/reset-password`. O link deve ser aberto no mesmo navegador/origem em que foi solicitado. Um link aberto sem verifier não permite o reset; a interface oferece solicitar outro.
3. O proxy encaminha somente o callback com `code` ao Route Handler. `exchangeCodeForSession` acontece no servidor, seguido de redirect para URL limpa, sem renderizar o código no HTML/React. Não há redirect aberto nem parâmetro `next` controlado pelo usuário.
4. A sessão é validada por `getClaims`, `getUser`, método assinado **recovery** recente e `current_admin_access`, que verifica UUID, membership ativa e sessão Auth viva. Sessão de senha normal, usuário comum, sessão expirada ou revogada não permitem usar o formulário.
5. O formulário exige senhas iguais de 12 a 256 caracteres, com maiúscula, minúscula, número e símbolo. A mesma validação roda no servidor. `updateUser({ password })` envia a senha somente ao Supabase Auth; não grava senha nas tabelas da Zaya, não cria coluna de senha nem logs de credenciais.
6. Sucesso encerra a sessão recovery com `signOut({ scope: 'local' })`, limpa cookies recovery e os cookies administrativos anteriores do navegador e leva a `/admin/login?senha=alterada`. Mensagem: **“Senha alterada com sucesso. Entre novamente.”** Se a finalização falhar, a interface informa a falha e não declara a sessão encerrada.

## Compatibilidade com links implícitos

Novos links gerados diretamente pelo painel Supabase podem usar fragmento. Somente a rota dedicada trata essa compatibilidade: o navegador remove o fragmento com `history.replaceState` **antes** de validar ou enviar a sessão via POST da mesma origem. Access/refresh tokens não passam por query, UI, localStorage, sessionStorage ou logs do aplicativo. O servidor verifica o JWT antes de `setSession`, evitando aceitar JWT expirado por refresh automático. A sessão importada ainda precisa passar pela autorização administrativa existente. O recovery link real previamente exposto na Home não foi lido, copiado, reutilizado ou registrado.

Sessões recovery usam cookie **zaya-recovery-auth**, separado de **zaya-admin-auth**, path restrito, HttpOnly, Secure em produção, SameSite=Lax e duração máxima de 15 minutos. A claim de recovery também deve ser recente. Refresh da página repete a verificação server-side. POSTs exigem Origin da própria aplicação e JSON limitado a 16 KiB. Respostas são privadas/no-store; Referrer-Policy é no-referrer.

O logging de desenvolvimento do Next 16 foi configurado para não registrar argumentos de Server Functions, URLs administrativas nem encaminhar console do navegador ao terminal. Isso protege também o formulário de login existente; lint, TypeScript e erros de build continuam sendo verificados normalmente.

`skipProxyUrlNormalize` preserva a origem exata dos callbacks, incluindo `127.0.0.1` em desenvolvimento. A verificação de Origin usa o Host efetivo da requisição; um redirect não troca esse host por `localhost` e perde os cookies PKCE. A duração de 15 minutos é imposta no adapter, pois o SSR aplica seu próprio maxAge padrão.

## URL Configuration aplicada

Site URL, usado como fallback para links do painel: `https://zayafest.com.br/admin/reset-password`.

Redirects exatos permitidos:

- `https://zayafest.com.br/admin/reset-password`
- `https://www.zayafest.com.br/admin/reset-password`
- `http://127.0.0.1:3000/admin/reset-password`
- `http://localhost:3000/admin/reset-password`

Os dois loopbacks são utilizados exclusivamente por `NODE_ENV=development`; nenhuma wildcard foi adicionada. No ambiente de produção, a aplicação escolhe somente as duas origens HTTPS, com fallback para o domínio principal. Em desenvolvimento com o Supabase local, `supabase/config.toml` também declara apenas os dois loopbacks. O arquivo production.toml mantém a política do projeto oficial.

O CLI aplicou somente Site URL/redirects declarados. A membership inteira foi comparada por fingerprint antes/depois e permaneceu idêntica: **1 usuário confirmado, 1 admin ativo**. O provedor de e-mail/senha que já estava habilitado remotamente foi preservado; `auth.enable_signup=false` continua bloqueando cadastro público. Nenhuma chave privilegiada foi usada para implementar/configurar este fluxo.

## Validação

`pnpm check:admin-recovery` cria uma cópia isolada da aplicação, sem arquivos .env reais, e executa um build de produção com fixture local de protocolo Auth e PostgreSQL real em WASM para as mesmas policies. O build de QA é inspecionado antes de enviar credenciais sintéticas, recusando qualquer URL de projeto Supabase remoto. A senha de teste e tokens sintéticos ficam apenas em memória; nenhuma senha real é alterada. Relatório: `test-results/admin-recovery.json`, ignorado pelo Git.

Casos cobertos: link válido/expirado/inválido/reutilizado; callback PKCE S256 e verifier; senhas diferentes/fracas no cliente e servidor; sessão comum recusada; CSRF; updateUser; encerramento da recuperação; sucesso no login com nova senha; `/admin`; refresh e logout; seis larguras responsivas; membership preservada e ausência de credenciais no output capturado.

Resultado em 07/10/2026: **20 grupos aprovados** nessa suíte isolada. Lint e TypeScript aprovados; os **21 grupos** de segurança/integridade PostgreSQL locais também passaram. A configuração Auth real foi aplicada e conferida exclusivamente no projeto oficial. A Home passou em oito larguras sem alterações de design.

Tipos de evidência devem permanecer separados: essa suíte prova a integração do aplicativo e RLS local, **não** a entrega SMTP nem uma troca de senha no Auth remoto. `test-results/recovery-config-real.json` comprova configuração real e preservação de membership. O teste final remoto com link novo depende de ação segura do administrador e da publicação das rotas nos domínios oficiais. Não declarar esse teste como executado sem fazê-lo.

Para validar o Auth real antes da publicação, execute `pnpm dev`, abra `http://127.0.0.1:3000/admin/reset-password`, solicite um **link novo** e abra-o na mesma origem/navegador. Digite a nova senha exclusivamente no formulário; verifique a mensagem de sucesso, o login com a nova senha, o `/admin`, refresh e logout. Nunca encaminhe a senha ou o link ao chat. O smoke de desenvolvimento confirmou formulário, navegação, URL limpa e bloqueio de sessão anônima. O teste anti-cache de produção usa `pnpm start`, pois Next dev substitui esse header por `no-cache, must-revalidate`.

Em 08/10/2026, o proprietário aprovou a homologação manual: recovery real, nova senha pelo Auth, login, membership e sessão persistente. Autorizou commit, push e publicação da Fase 1. O relatório de release registra deployment/SHA e smoke tests pós-publicação; não confundir essa evidência com os testes isolados. Nenhuma operação da Fase 2 implementada.

Referências oficiais: [recuperação de senha](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail), [Auth SSR e PKCE](https://supabase.com/docs/guides/auth/server-side/advanced-guide) e [claims JWT / método recovery](https://supabase.com/docs/guides/auth/jwt-fields).
