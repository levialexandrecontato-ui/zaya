import "server-only";
import { requireAdmin } from "./access";
import type {ComponentStock} from "@/lib/builder/stock";
export async function getCommerceAdminData(section: string) {
  const db = await requireAdmin();
  const catalog = section==="catalogo",agenda = section==="calendario";
  const empty = { data: [],error: null };
  const [categories,products,images,inventory,components,blocks,bookings,settings,audit,holds,bookingItems,addons,visualComponents,builderBindings,demos,visualResources,stock] = await Promise.all([
    catalog ? db.from("categories").select("*").order("sort_order").limit(1000) : empty,
    catalog || agenda ? db.from("products").select("*").is("deleted_at",null).order("sort_order").limit(1000) : empty,
    catalog ? db.from("product_images").select("*").is("archived_at",null).order("sort_order").limit(1000) : empty,
    catalog || agenda ? db.from("inventory_items").select("*").order("name").limit(1000) : empty,
    catalog || agenda ? db.from("combo_items").select("combo_id,inventory_item_id").is("archived_at",null).limit(5000) : empty,
    agenda ? db.from("availability_blocks").select("*").order("start_date").limit(1000) : empty,
    agenda ? db.from("bookings").select("id,public_code,event_date,status,start_at,end_at").order("event_date").limit(1000) : empty,
    db.from("booking_settings").select("*").eq("singleton",true).single(),
    section==="auditoria" ? db.from("audit_logs").select("id,action,entity_type,entity_id,metadata,created_at").order("created_at",{ ascending: false }).limit(100) : empty,
    agenda ? db.from("availability_holds").select("id,inventory_item_id,event_date,start_at,end_at,status,expires_at").or(`status.eq.converted,and(status.eq.active,expires_at.gt.${new Date().toISOString()})`).order("start_at").limit(1000) : empty,
    agenda ? db.from("booking_items").select("booking_id,product_id,combo_id").limit(5000) : empty,
    catalog ? db.from("product_addons").select("*").is("archived_at",null).order("sort_order").limit(5000) : empty,
    catalog ? db.from("builder_components").select("*").is("archived_at",null).order("sort_order").limit(1000) : empty,
    catalog ? db.from("product_builder_components").select("*").is("archived_at",null).order("sort_order").limit(5000) : empty,
    catalog ? db.from("product_builder_layouts").select("*").limit(1000) : empty,
    catalog ? db.from("component_inventory_resources").select("*").is("archived_at",null).limit(10000) : empty,
    catalog ? db.rpc("admin_component_stock_levels") : empty,
  ]);
  if ([categories,products,images,inventory,components,blocks,bookings,settings,audit,holds,bookingItems,addons,visualComponents,builderBindings,demos,visualResources,stock].some(q => q.error)) return null;
  return { categories: categories.data!,products: products.data!,images: images.data!,inventory: inventory.data!,components: components.data!,blocks: blocks.data!,bookings: bookings.data!,settings: settings.data!,audit: audit.data!,holds: holds.data!,bookingItems: bookingItems.data!,addons: addons.data!,visualComponents:visualComponents.data!,builderBindings:builderBindings.data!,demos:demos.data!,visualResources:visualResources.data!,stock:(stock.data||[]) as unknown as ComponentStock[] };
}
export type CommerceAdminData = NonNullable<Awaited<ReturnType<typeof getCommerceAdminData>>>;
