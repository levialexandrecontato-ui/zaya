export interface Category {
  id: string;
  name: string;
  slug: string;
  image: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  categoryId: string;
  images: string[];
  photos: { id: string; src: string; altText: string; isPrimary: boolean; sortOrder: number }[];
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
}
