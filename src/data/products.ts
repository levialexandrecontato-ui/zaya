import type { Product } from "@/types/catalog";

const description = "Kit completo com painel, boleiras, bandejas e displays.";

export const products: Product[] = [
  { id: "marie", name: "Kit Marie", slug: "kit-marie", description, price: 149, categoryId: "kids", images: ["/images/marie.webp"], isFeatured: true, isActive: true, sortOrder: 0 },
  { id: "stitch", name: "Kit Stitch", slug: "kit-stitch", description, price: 149, categoryId: "kids", images: ["/images/stitch.webp"], isFeatured: true, isActive: true, sortOrder: 1 },
  { id: "15-anos", name: "Kit 15 Anos", slug: "kit-15-anos", description, price: 199, categoryId: "teen", images: ["/images/15-anos.webp"], isFeatured: true, isActive: true, sortOrder: 2 },
  { id: "boteco", name: "Kit Boteco", slug: "kit-boteco", description, price: 179, categoryId: "adulto", images: ["/images/boteco.webp"], isFeatured: true, isActive: true, sortOrder: 3 },
];

export const formatPrice = (price: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL", maximumFractionDigits: 0,
}).format(price);
