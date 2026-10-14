# Validação do rollout — Componentes, estoque e composição

14/10/2026. Supabase exclusivo: `frprtjjqazxbtqdtjvkh` / Zaya Fest / `sa-east-1`.

Aplicada somente `20261013170000_component_stock_capacity.sql`, pelo `supabase db push --linked` após dry-run com exatamente esse arquivo. As treze migrations anteriores permaneceram registradas e seus arquivos não foram editados. A confirmação consultada na CLI instalada usa SQL posicional/arquivo, sem a opção inexistente `--sql`.

O snapshot anterior contém os objetos comerciais afetados, contagens e hashes operacionais. As seis funções substituídas foram comparadas com o schema produzido pelas migrations anteriores antes da aplicação: todas correspondem. A migration adicionou apenas os campos padrão `track_stock=NULL`, `stock_revision=0`, `quantity_used=1` e `stock_component_id=NULL` aos registros anteriores; não alterou seus campos antigos ou timestamps.

Após a migration e após os testes, todos os registros comerciais anteriores e hashes de holds, bookings e blocks foram comparados novamente. Preços, overrides, included/optional, classificação, geometrias e publicação permaneceram iguais. Mesa e Número 6 LED continuam locáveis. Homem Aranha continua inativo/draft, não reservável. HM001 continua aposentado/inativo, com UUID e histórico preservados.

O teste nativo executou consultas oficiais da CLI via Management API contra **PostgreSQL 17.11**, em duas transações independentes `READ COMMITTED`. PIDs distintos e intervalos de execução sobrepostos foram registrados para os cinco casos:

| Caso | Resultado |
| --- | --- |
| Aumento concorrente | Uma alteração salva, outra recusada por revisão desatualizada; nenhum UUID duplicado |
| Redução concorrente | Uma alteração salva, outra recusada por revisão desatualizada; nenhuma aposentadoria dupla |
| Redução com dois holds válidos | Recusada abaixo da capacidade comprometida; locks físicos preservados |
| Disputa de reserva provisória via allocator e hold | Apenas uma transação consegue o compromisso físico |
| Disputa direta do mesmo recurso | Apenas um hold válido; constraint recusa a tentativa concorrente |

Não foram utilizadas reservas pagas ou produtos comerciais reais como fixtures. O teste de alocação física chamou helpers server-private e constraints existentes pelo operador de banco; as RPCs de estoque foram exercidas sob role `authenticated` com membership/sessão verificadas. Os testes de anon/authenticated comum/IDOR mantiveram as respectivas roles e proteções. Não houve mudança de grants ou RLS para facilitar os testes.

Foi criado um componente técnico identificado e sempre inativo, com categoria não pública e três produtos inativos. Sua identidade foi registrada antes da criação; o roteiro armou a limpeza antes do transporte. Ao terminar, as dez unidades técnicas foram aposentadas, holds liberados, bloqueio técnico liberado, componente e vínculos arquivados, produtos excluídos logicamente e categoria mantida inativa. UUIDs, auditoria e histórico foram preservados. Nada aparece na operação padrão de Componentes ou no catálogo público.

Os treze grupos remotos também confirmaram `0→1→5→3`, criação somente do delta, quantidade usada independente do estoque, controle desligado sem números artificiais, bloqueio impedindo aposentadoria e o cenário de capacidade4/comprometida2: demandas1/2 disponíveis, demanda3 indisponível, outro período com quatro unidades livres. O allocator veio do servidor/banco; não houve reserva por movimento visual.

RLS/FORCE RLS, policies, grants, constraints, índices e triggers foram inspecionados. A auditoria privada é append-only, inacessível às roles de API, e registrou before/after de quantidade, unidades criadas/aposentadas, administrador, origem e timestamp. Auth users/memberships não foram modificados pelos testes. Os tipos TypeScript foram regenerados pela CLI oficial depois da migration.

As quatro RPCs administrativas novas recusaram a role `authenticated` sem membership, inclusive metadata forjada, antes de qualquer escrita, dentro de uma transação **READ ONLY**. Anon também foi recusado; acesso indevido a holds e à auditoria privada foi bloqueado.

**Advisors:** nenhum ERROR. Security: dez INFO e cinco WARN; quatro WARN novos `authenticated_security_definer_function_executable` nas RPCs `admin_component_details`, `admin_component_save`, `admin_component_stock` e `admin_component_stock_levels`, mais o WARN conhecido de senhas vazadas. O acesso authenticated dessas RPCs é intencional para administradores; todas verificam membership/UUID/sessão e search_path fixo. O teste remoto confirmou recusa de usuários comuns. Não foi observada elevação de privilégio ou novo WARN crítico; os alertas continuam documentados, sem afirmar que só existe o aviso antigo. Performance: dezessete INFO, nenhum WARN/ERROR, incluindo orientação sobre índice de FK e índices ainda sem uso. Nenhuma migration adicional foi aplicada para silenciar Advisors.

O relatório local descreve os 213 grupos de testes, arquitetura, limites e arquivos. Nesta etapa eles são reexecutados com os contratos oficiais antes do commit, junto de lint, TypeScript, build Production e secrets audit. Os testes nativos acrescentam treze grupos e as provas de duas conexões.

O SHA, deployment READY, smoke Production, metadados de envs e runtime são registrados nos artefatos de release `test-results/component-stock-commit.json`, `component-stock-deployment.json`, `component-stock-admin-production.json`, `component-stock-public-production.json` e no relatório final entregue após publicação. Snapshots/resultados técnicos ficam ignorados pelo Git; não contêm credenciais e não são enviados ao repositório.

Gate 1 financeiro permanece suspenso e `PAYMENT_CREATION_ENABLED=false` permanece intacto. Nenhuma integração financeira/Meta, env, template, subscription, webhook ou API version foi alterada. Nenhuma Order, cobrança, mensagem, refund ou funcionalidade de Fase 3C foi criada. Preço library/override histórico da Mesa e layout anterior não comprovados continuam exigindo revisão manual/evidência e nova autorização antes de retomada financeira.
