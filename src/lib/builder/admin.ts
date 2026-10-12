import "server-only";
import {requireAdmin} from "@/lib/admin/access";
export async function getBuilderAdminData(){const db=await requireAdmin();const [components,resources,inventory]=await Promise.all([db.from("builder_components").select("*").is("archived_at",null).order("sort_order").limit(1000),db.from("component_inventory_resources").select("*").is("archived_at",null).limit(10000),db.from("inventory_items").select("*").order("name").limit(1000)]);if(components.error||resources.error||inventory.error)return null;return {components:components.data,resources:resources.data,inventory:inventory.data};}
export type BuilderAdminData=NonNullable<Awaited<ReturnType<typeof getBuilderAdminData>>>;
