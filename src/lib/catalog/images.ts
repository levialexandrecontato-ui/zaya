import { getSupabaseConfig } from "@/lib/supabase/config";

export const catalogBucket = "zaya-product-images";
const retainedCategoryPhotos = new Set(["kids", "teen", "adulto", "casal", "revelacao"]);
// Fotos do catálogo de kits servidas pelo próprio site (public/images/catalogo).
const catalogPhotos = new Set(["kit-bronze", "kit-prata", "kit-ouro", "kit-diamante", "kit-luxo", "arranjo-de-baloes-personalizado"]);
export function catalogImage(path: string | null | undefined) {
  if (!path) return "";
  if (path.startsWith("site/")) {
    if (path.startsWith("site/catalogo/")) {
      const photo = path.slice(14).replace(/\.webp$/, "");
      return catalogPhotos.has(photo) ? `/images/catalogo/${photo}.webp` : "";
    }
    const slug = path.slice(5).replace(/\.webp$/, "");
    return retainedCategoryPhotos.has(slug) ? `/images/${slug}.webp` : "";
  }
  const { url } = getSupabaseConfig();
  return `${url}/storage/v1/object/public/${catalogBucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
