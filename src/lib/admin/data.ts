import "server-only";
import { requireAdmin } from "./access";

export async function getBookingSettings() {
  const supabase = await requireAdmin();
  const { data, error } = await supabase.from("booking_settings")
    .select("deposit_percentage,balance_due_days,cancellation_days,nonpayment_refund_percentage_of_deposit,nonpayment_retention_percentage_of_deposit,customer_self_cancellation_enabled,business_timezone")
    .eq("singleton", true).single();
  if (error || !data) return null;
  return data;
}

export async function getAdminCatalog() {
  const supabase = await requireAdmin();
  const [categories, products] = await Promise.all([
    supabase.from("categories").select("id,name,is_active").order("sort_order"),
    supabase.from("products").select("id,name,price_cents,is_active,deleted_at").order("sort_order"),
  ]);
  if (categories.error || products.error) return null;
  return { categories: categories.data, products: products.data };
}
