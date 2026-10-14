import "server-only";
import {requireAdmin} from "@/lib/admin/access";
import type {ComponentStock} from "./stock";
export async function getBuilderAdminData(){const db=await requireAdmin();const [components,stock]=await Promise.all([db.from("builder_components").select("*").order("sort_order").limit(1000),db.rpc("admin_component_stock_levels")]);if(components.error||stock.error||!Array.isArray(stock.data))return null;return {components:components.data,stock:stock.data as unknown as ComponentStock[]};}
export type BuilderAdminData=NonNullable<Awaited<ReturnType<typeof getBuilderAdminData>>>;
