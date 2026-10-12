import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.client.types";

export async function readProductPhotos(db: SupabaseClient<Database>, product: string) {
  return db.from("product_images").select("*").eq("product_id", product).is("archived_at", null)
    .order("sort_order").order("created_at").order("id").limit(20);
}
