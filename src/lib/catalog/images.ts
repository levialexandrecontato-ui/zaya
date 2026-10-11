import { getSupabaseConfig } from "@/lib/supabase/config";

export const catalogBucket = "zaya-product-images";
const retainedCategoryPhotos = new Set(["kids", "teen", "adulto", "casal", "revelacao"]);
export function catalogImage(path: string | null | undefined) {
  if (!path) return "";
  if (path.startsWith("site/")) {
    const slug = path.slice(5).replace(/\.webp$/, "");
    return retainedCategoryPhotos.has(slug) ? `/images/${slug}.webp` : "";
  }
  const { url } = getSupabaseConfig();
  return `${url}/storage/v1/object/public/${catalogBucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
