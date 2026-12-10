// "main" aparece na barra inferior do celular; "more" fica em "Mais"; "hidden" ainda não tem tela pronta.
export const adminSections = [
  { slug: "", label: "Início", place: "main", description: "Resumo das próximas festas e pagamentos." },
  { slug: "reservas", label: "Pedidos", place: "main", description: "Todas as reservas, com busca por pedido, CPF ou telefone." },
  { slug: "calendario", label: "Agenda", place: "main", description: "Festas e bloqueios por data." },
  { slug: "catalogo", label: "Catálogo", place: "main", description: "Kits, adicionais, preços e fotos." },
  { slug: "componentes", label: "Componentes", place: "more", description: "Peças, imagens e quantidades em estoque." },
  { slug: "avaliacoes", label: "Avaliações", place: "more", description: "Depoimentos de clientes mostrados no site." },
  { slug: "configuracoes", label: "Configurações", place: "more", description: "Avisos no WhatsApp e horários de retirada e devolução." },
  { slug: "auditoria", label: "Auditoria", place: "more", description: "Registro técnico das alterações." },
  { slug: "clientes", label: "Clientes", place: "hidden", description: "Dados e histórico dos clientes." },
  { slug: "pagamentos", label: "Pagamentos", place: "hidden", description: "Pagamentos e tentativas de cobrança." },
  { slug: "reembolsos", label: "Reembolsos", place: "hidden", description: "Histórico das operações de reembolso." },
  { slug: "mensagens", label: "Mensagens", place: "hidden", description: "Registros das notificações." },
] as const;
export const adminHref = (slug: string) => `/admin${slug ? `/${slug}` : ""}`;
