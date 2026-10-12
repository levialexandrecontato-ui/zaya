import "server-only";
import {publicSupabase} from "@/lib/catalog/data";
import {catalogImage} from "@/lib/catalog/images";
import type {BuilderOption} from "./types";
export async function getBuilderOptions(product: string): Promise<BuilderOption[]> {
 try {const db=publicSupabase();const [{data,error},ready]=await Promise.all([db.from("product_builder_components").select("*,builder_components(*)").eq("product_id",product).is("archived_at",null).order("sort_order").limit(30),db.rpc("builder_ready",{p_product:product})]);
  if(error||ready.error||ready.data!==true)return [];return data.flatMap(({builder_components:c,...binding})=>c && c.image_path?[{...c,binding,image:catalogImage(c.image_path)}]:[]);
 }catch{return [];}
}
