# Fase 2 — catálogo e início da locação

## Auditoria e proposta

As 19 tabelas públicas da Fase 1 são reutilizadas. O projeto oficial estava sem categorias, produtos, recursos, combos, reservas ou holds no início desta fase. Nenhum preço ou disponibilidade dos mocks é convertido em oferta comercial.

`products.combo_id` conecta a oferta comercial à composição existente em `combos`/`combo_items`. Um kit usa a mesma composição, com um ou mais recursos; cada `inventory_items` é uma unidade física, conforme a regra original `quantity = 1`. O preço público vem exclusivamente de `products.price_cents`; o preço legado de `combos` não é usado no carrinho. Componentes compartilhados tornam ofertas mutuamente indisponíveis no mesmo intervalo.

A operação de retirada/devolução fica configurável em `booking_settings`. Sem configuração completa, o sistema permite navegar e manter o carrinho, mas não confirma disponibilidade nem cria holds. Nenhuma duração operacional é presumida. Intervalos são `[start_at, end_at)`, no fuso America/Sao_Paulo: devolver exatamente quando começa outra retirada não representa sobreposição.

Cada hold e bloqueio tem UUID e intervalo imutáveis. Alterar o período exige cancelar/liberar e criar outro registro. Expiração libera holds sob lock. A exclusão GiST impede sobreposição de holds ativos/convertidos; locks nas unidades físicas serializam holds e bloqueios entre tabelas. A composição e os preços são revalidados na mesma transação.

## Fronteiras de autorização

CRUD administrativo usa a sessão real do usuário, RLS e `zaya_private.is_admin()`. O servidor também verifica a membership antes de cada ação. Auditoria existente continua registrando somente nomes de colunas, nunca valores pessoais, senhas ou credenciais.

O navegador persiste somente IDs, quantidades e a data. Um cookie HttpOnly contém uma referência aleatória de carrinho; o banco armazena seu hash, com expiração absoluta. Preços anteriores para detectar mudanças ficam no banco privado, não no localStorage.

O início de locação anônimo precisa executar uma operação estritamente limitada de estoque, sem conceder escrita nas tabelas ao papel anon. Uma chave própria do gateway, `ZAYA_COMMERCE_GATEWAY_KEY`, existe apenas no servidor; somente seu hash é provisionado no schema privado. A RPC pública é SECURITY INVOKER e chama uma função privada com privilégio mínimo de aplicação: valida a chave do gateway, referência do carrinho, prazo, conteúdo e intervalos antes de consultar ou alterar holds. Não é uma service role, não autoriza CRUD administrativo, dados pessoais, reservas financeiras ou pagamentos. Nenhum cliente público recebe essa chave. As rotas validam origem, tamanho e formato; erros retornados não incluem respostas brutas do provider.

As quatro migrations homologadas permanecem intactas. Mudanças estruturais usam nova migration criada pela CLI oficial. Não existem integrações financeiras, OTP de clientes, envio de WhatsApp ou execução de cancelamentos/reembolsos nesta fase.
