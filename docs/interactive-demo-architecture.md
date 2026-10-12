# Demonstração interativa — arquitetura

A foto comercial permanece intacta. A demonstração tem configuração por produto, com cenário, área física, versão e transformações oficiais. `width_cm` / `height_cm` já representam medidas reais e são reutilizadas. A biblioteca ganha tipo, origem da medida, profundidade opcional, slot preferencial e prioridade.

O cliente envia somente IDs de componentes e data. O gateway privado mantém a capacidade HttpOnly, drafts e revisão otimista. O banco usa as posições oficiais, exige itens obrigatórios, verifica relações e conflitos e recalcula preços e disponibilidade pelo fluxo existente. Mostrar/esconder não reorganiza os outros objetos. Uma variante opcional pode mudar a posição de uma camada na presença de um acompanhante explicitamente configurado pelo admin; frontend e backend resolvem a mesma regra. A câmera inclui posições principais/alternativas e permanece estável. Nenhum movimento visual reserva estoque.

O editor administrativo usa composição inicial determinística por categoria/tipo, dimensões e slots, sem análise externa da fotografia. Sobreposição da capa e controles numéricos/drag permitem ajuste final. A composição salva é a autoridade visual. Configurações anteriores não são substituídas sem confirmação. Cenários usam o bucket existente e prefixo exclusivo do produto; assets antigos permanecem para snapshots históricos.

Uma tabela `product_builder_layouts` armazena a configuração e a lista oficial de camadas. Não duplica drafts privados nem estoque. As relações produto/componente ganham permissão de remoção, alternativa de slot e incompatibilidades opcionais. RLS/FORCE, grants mínimos, auditoria e triggers de validação protegem inclusive gravações diretas pela Data API. Publicação exige composição completa e validada.

Compatibilidade: a migration importa os defaults das relações existentes, mantendo área antiga de 600×400 cm e todos os drafts/snapshots. Novas demonstrações usam área sugerida de 300×240 cm e preview quadrado com fit uniforme, sem distorcer proporções físicas. O snapshot novo inclui configuração oficial, cenário, medidas e seleção; snapshots anteriores seguem imutáveis.

Escopo de entrega: implementação e testes locais, sem push/deploy e sem alterar serviços remotos. A migration nova depende de aplicação posterior no projeto oficial antes da publicação. Advisors remotos nesta etapa descrevem o schema atualmente aplicado.
