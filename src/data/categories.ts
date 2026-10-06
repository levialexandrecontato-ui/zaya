import type { Category } from "@/types/catalog";

export const categories: Category[] = [
  { id: "kids", name: "Kids", slug: "kids", image: "/images/kids.webp", sortOrder: 0, isActive: true },
  { id: "teen", name: "Teen", slug: "teen", image: "/images/teen.webp", sortOrder: 1, isActive: true },
  { id: "adulto", name: "Adulto", slug: "adulto", image: "/images/adulto.webp", sortOrder: 2, isActive: true },
  { id: "casal", name: "Casal", slug: "casal", image: "/images/casal.webp", sortOrder: 3, isActive: true },
  { id: "revelacao", name: "Revelação", slug: "revelacao", image: "/images/revelacao.webp", sortOrder: 4, isActive: true },
];
