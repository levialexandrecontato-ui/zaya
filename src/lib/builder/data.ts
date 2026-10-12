import "server-only";
import {publicSupabase} from "@/lib/catalog/data";
import {catalogImage} from "@/lib/catalog/images";
import type {BuilderOption} from "./types";
import type {DemoConfiguration} from "./demo";
export async function getProductDemo(product:string):Promise<DemoConfiguration|null>{
 try{const {data,error}=await publicSupabase().from("product_builder_layouts").select("*").eq("product_id",product).eq("status","configured").maybeSingle();return error||!data?null:{...data,status:"configured",layout:data.layout as unknown as DemoConfiguration["layout"]};}catch{return null;}
}
export async function getBuilderOptions(product: string): Promise<BuilderOption[]> {
 try {const db=publicSupabase();const [{data,error},ready,configuration]=await Promise.all([db.from("product_builder_components").select("*,builder_components(*)").eq("product_id",product).is("archived_at",null).order("sort_order").limit(30),db.rpc("builder_ready",{p_product:product}),getProductDemo(product)]);
  if(error||ready.error||ready.data!==true||!configuration)return [];return data.flatMap(({builder_components:c,...binding})=>{const p=configuration.layout.find(p=>p.component_id===c?.id);return c&&c.image_path&&p?[{...c,binding:{...binding,default_selected:p.visible},default_x:p.x,default_y:p.y,default_scale:p.scale,default_rotation:p.rotation,default_z_index:p.z_index,image:catalogImage(c.image_path)}]:[];});
 }catch{return [];}
}
