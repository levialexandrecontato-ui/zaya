# Catálogo simplificado — validação do rollout

Em 14/10/2026, a migration `20261014160000_fixed_catalog_rental.sql` foi aplicada exclusivamente ao Supabase oficial `frprtjjqazxbtqdtjvkh` (Zaya Fest, sa-east-1). A constraint existente `published_rental_price` foi validada com autorização específica adicional. Tipos TypeScript regenerados do projeto oficial.

O preço da decoração é próprio e independente dos componentes. Rascunho aceita NULL; publicação exige preço positivo e composição válida. Componentes e suas quantidades continuam determinando a disponibilidade física. Inclusões públicas mostram apenas nome e quantidade. Montador, demonstração e adicionais saem do fluxo operacional; estruturas e histórico permanecem preservados.

Os guards A–G, preço, composição, snapshots, RLS, admin/anon, IDOR e audit trail passaram em transação revertida com fixtures técnicas isoladas. Duas conexões nativas simultâneas validaram um único vencedor para hold físico e um único vencedor para a revisão de estoque. Bloqueios e proteção de imagens também foram validados remotamente dentro de ROLLBACK. Nenhuma credencial/env foi alterada; o gateway existente foi utilizado somente em memória.

Snapshot antes/depois confirmou todos os campos, UUIDs e timestamps originais de 11 tabelas comerciais intactos, bem como reservas, bloqueios e holds preexistentes. Homem Aranha permanece inativo/draft; HM001 permanece aposentado/inativo, com identidade e histórico preservados. As fixtures técnicas são identificadas, isoladas e têm capacidade aposentada; serão desativadas/arquivadas após o smoke de produção.

Validação local após gerar tipos oficiais: 216 regressões (140 no schema atual e 76 de compatibilidade histórica), 31 testes novos, 11 grupos de navegador, lint, TypeScript, build Production e auditoria de secrets aprovados. Larguras 320, 375, 390, 430, 768, 1024 e 1440; WebKit 390. O build corresponde ao fingerprint do código atual.

Security Advisor: 10 INFO e 5 WARN, sem ERROR e sem novo WARN. Quatro avisos conhecidos de execução authenticated das RPCs administrativas de componentes são protegidos por autorização server-side; o outro aviso é a proteção contra senhas vazadas desativada. Performance Advisor: 15 INFO, zero WARN/ERROR.

Publicação autorizada somente em main de `levialexandrecontato-ui/zaya`, Vercel `zayafest/zaya`. O resultado definitivo de deployment, smoke público/admin, imagens, carrinho, responsividade, cleanup e runtime será registrado nos artefatos ignorados de homologação após READY; este documento não antecipa esses resultados.

Contenção financeira permanece ativa, Gate 1 suspenso. Zero Orders, cobranças, reembolsos ou mensagens externas nesta etapa. Nenhuma integração Mercado Pago/Meta, alteração de credenciais/envs ou Fase 3C foi incluída. Produtos comerciais requerem revisão/configuração manual antes de publicação; Homem Aranha não será reativado automaticamente.
