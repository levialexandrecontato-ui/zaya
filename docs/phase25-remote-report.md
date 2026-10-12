# Fase 2.5 — homologação remota

Homologação concluída em 12/10/2026, após autorização explícita para aplicar somente a migration e validar o Supabase oficial. **Nenhum push ou deploy realizado.** A aplicação publicada continua na Fase 2; o montador permanece no checkout local até aprovação separada de publicação.

## Destino e migration

- Projeto: **Zaya Fest**.
- Ref: **frprtjjqazxbtqdtjvkh**.
- Região: **sa-east-1**.
- Migration aplicada: `20261012014403_phase25_visual_builder.sql`.
- SHA-256 do arquivo aplicado: `c68c00f97b0ee41d3e23b0c1e8330a66d166d072227de162d320b26ad5966e29`.
- As oito migrations anteriores permaneceram intactas. Dry-run da CLI confirmou apenas a nova migration pendente antes da aplicação.
- Nenhuma outra instância Supabase, equipe/projeto Vercel, domínio ou variável de ambiente foi alterada.

Fluxo oficial da CLI, com ref explícito e projeto verificado antes de aplicar. Tipos de `src/lib/supabase/database.types.ts` substituídos pela geração oficial das 23 tabelas públicas, com PostgREST 14.18. Não são mais tipos provisórios.

## Schema e RLS

Comparação integral remoto/local passou para tabelas, colunas, constraints, índices, triggers, functions, enums, policies, grants, configuração financeira, Storage e default privileges. Inventário: **23 tabelas públicas, 205 constraints (NOT NULL comparado separadamente), 88 índices, 109 triggers, 41 functions e 57 policies incluindo Storage**. As tabelas públicas e privadas da aplicação mantêm RLS e FORCE RLS.

| Estrutura nova | Anon | Authenticated sem sessão admin válida | Admin com membership/sessão válidas |
| --- | --- | --- | --- |
| `builder_components` | Leitura apenas de publicados | Mesma leitura pública; escrita negada | Select/insert/update, com auditoria |
| `product_builder_components` | Leitura filtrada de produtos/componentes publicados | Mesma leitura pública; escrita negada | Select/insert/update, com auditoria |
| `component_inventory_resources` | Sem grant de leitura | Sem linhas administrativas visíveis; escrita negada | Select/insert/update |
| `zaya_private.builder_drafts` | Sem acesso direto | Sem acesso direto | Sem acesso direto pela API |
| `zaya_private.builder_snapshots` | Sem acesso direto | Sem acesso direto | Sem acesso direto pela API |

Drafts/cotações/holds usam as funções privadas com capacidade do gateway e posse do carrinho, nunca acesso direto às tabelas privadas. Snapshots são append-only, IDs imutáveis e paths limitados ao componente. Login ou claims de `role`/`user_metadata` sozinhos não concedem administração. As memberships existentes não foram alteradas.

## Probes remotos

**15 grupos passaram**, usando HTTPS/Data API real para anon e contextos PostgreSQL reais para os testes administrativos e de carrinho:

- leitura pública dos componentes/vínculos publicados;
- recusa de links físicos, RPCs administrativos e bypass de gateway por anon;
- CRUD de componentes, imagem registrada, pool e vínculos por membership/sessão administrativa existentes, com auditoria;
- recusa de escrita/preço/estoque por identidade authenticated sem sessão administrativa e por metadata falsificada;
- layout inválido, obrigatório removido, UUID alheio, preço injetado e revisão obsoleta recusados;
- draft recuperado do backend; IDOR entre carrinhos recusado;
- preço base/override resolvidos no servidor, preservando 50% de sinal;
- carrinho legado sem draft funciona através da função pública, sem regressão;
- PRICE_CHANGED persiste até confirmação explícita, inclusive após salvar posição;
- uma unidade física por componente; repetir hold não amplia prazo;
- segundo carrinho não sobrealoca o pool ocupado;
- snapshot versionado, derivado do servidor e imutável;
- componente inativo, bloqueios físicos, path traversal e asset não registrado recusados.

Todas as fixtures desses probes existiram somente dentro de uma transação finalizada com **ROLLBACK**, incluindo metadados temporários de Storage. Nenhum arquivo físico foi enviado ao Storage. A capability sintética do gateway foi restrita à própria transação; o hash oficial permaneceu visível às demais conexões e foi restaurado pelo rollback. Não foram lidos/exibidos tokens, senhas ou valores de secrets, criados usuários Auth ou alteradas memberships.

Há duas identidades Auth existentes e ambas têm membership administrativa. O contexto de recusa utiliza uma identidade existente sem `session_id` administrativo válido. Isso verifica as policies e a validação de sessão, mas **não representa login HTTP com token assinado de uma conta comum sem membership**. Nenhuma conta ou credencial foi inventada para suprir esse cenário.

## Concorrência

Duas conexões reais PostgreSQL passaram em um teste com uma unidade real disponível e transações revertidas:

1. A primeira conexão adquiriu lock da unidade e inseriu um hold temporário.
2. A segunda recebeu recusa com NOWAIT enquanto o lock estava ocupado.
3. A alocação bloqueante esperou a liberação após rollback da primeira conexão.
4. A exclusão GiST real recusou outro hold sobreposto.
5. A segunda transação também foi revertida; consulta posterior confirmou zero holds técnicos persistidos.

Esse teste verifica os locks/exclusão compartilhados pelo montador. Como o primeiro hold é revertido, a segunda alocação pode ocorrer depois da liberação; não se afirma que dois holds comerciais foram confirmados simultaneamente. O cenário de segundo carrinho com pool já ocupado também passou no probe remoto transacional.

Consulta posterior confirmou zero componentes, vínculos, drafts, snapshots e assets de montador de teste; zero categorias/unidades dos probes. Nenhum produto fictício foi cadastrado permanentemente.

## Advisors após migration e probes

- **Security:** 0 ERROR; somente 1 WARN já conhecido, [Leaked Password Protection Disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Não alterado nesta etapa.
- 5 INFO de RLS sem policies em tabelas privadas, intencionais e sem grants diretos; incluem os dois novos armazenamentos privados.
- **Performance:** 0 ERROR/WARN; 21 INFO de [índices ainda sem uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index) na consulta final. Não removidos índices necessários à integridade/FKs.

## Qualidade e publicação

Lint, typecheck, os 78 grupos locais e build de produção passaram novamente com os tipos oficiais. Auditoria de secrets passou sobre código, artefatos públicos e logs, sem imprimir valores. Os 24 grupos de UI já aprovados no relatório local cobrem montador, mobile, upload, exportação, carrinho e regressão administrativa; não houve mudança de comportamento visual nesta etapa.

A Home, identidade visual, Auth admin, regras financeiras e integrações permanecem no escopo aprovado. Nenhuma Fase 3, Mercado Pago, WhatsApp ou OTP foi iniciada.

Pendências para publicação: aprovação específica de push/deploy e cadastro real dos componentes transparentes/pools/vínculos pelo proprietário. Smoke tests browser e upload administrativo no montador publicado dependem desse deploy e da configuração real; não foram apresentados como já realizados. Testes em aparelhos físicos e login HTTP de conta realmente sem membership continuam distintos dos testes emuladores/contextos SQL.

Evidências locais ignoradas pelo Git: `test-results/builder-migration.json`, `remote-schema.json`, `builder-remote.json`, `builder-concurrency-remote.json`, `builder-advisors-final.json` e `secret-audit.json`. Consulte `git rev-parse HEAD` para o SHA local final; não há deployment novo associado.
