import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import { catalogImage } from "./images";
import type { Category, Product } from "@/types/catalog";

export function publicSupabase() {
  const { url, publishableKey } = getSupabaseConfig();
  return createClient<Database>(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
// Request memoization only: admin changes appear on the next navigation/refresh.
// One nested query fetches all product images, avoiding image-per-record requests.
export const getCatalog = cache(async (): Promise<{ categories: Category[]; products: Product[]; error: boolean }> => {
  try {
    const db = publicSupabase();
    const [categories, products] = await Promise.all([
      db.from("categories").select("*").order("sort_order"),
      db.from("products").select("*,product_images(*)").order("sort_order"),
    ]);
    if (categories.error || products.error) return { categories: [], products: [], error: true };
    return {
      categories: categories.data.map(c => ({ id: c.id, name: c.name, slug: c.slug, image: catalogImage(c.image_path), sortOrder: c.sort_order, isActive: c.is_active })),
      products: products.data.filter(p => p.is_active && p.price_cents !== null && p.price_cents > 0).map(p => {
        const photos = p.product_images.filter(i => !i.archived_at).sort((a,b) => Number(b.is_primary)-Number(a.is_primary) || a.sort_order-b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
          .map(i => ({ id: i.id,src: catalogImage(i.storage_path),altText: i.alt_text,isPrimary: i.is_primary,sortOrder: i.sort_order }));
        return { id: p.id,name: p.name,slug: p.slug,description: p.description || "",price: p.price_cents!/100,categoryId: p.category_id,
          images: photos.map(i => i.src),photos,isFeatured: p.is_featured,isActive: p.is_active,sortOrder: p.sort_order };
      }), error: false,
    };
  } catch { return { categories: [], products: [], error: true }; }
});
