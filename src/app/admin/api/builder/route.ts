import { revalidatePath } from "next/cache";
import type {NextRequest} from "next/server";
import {getAdminAccess} from "@/lib/admin/access";
import {readRecoveryBody,recoveryResponse} from "@/lib/admin/recovery-http";
import {uuidPattern} from "@/lib/commerce/validation";
import type {Json} from "@/lib/supabase/database.types";
import {catalogImage} from "@/lib/catalog/images";
import {stockError,parseStockQuantity} from "@/lib/builder/stock";
export async function GET(request:NextRequest){
 const access=await getAdminAccess();if(access.status!=="allowed")return recoveryResponse({message:"Acesso administrativo necessário."},access.status==="forbidden"?403:401);
 const id=request.nextUrl.searchParams.get("product_id");if(!id||!uuidPattern.test(id))return recoveryResponse({message:"Decoração inválida."},400);
 const db=access.supabase,[product,bindings,config,photos]=await Promise.all([db.from("products").select("id").eq("id",id).is("deleted_at",null).single(),db.from("product_builder_components").select("*,builder_components(*)").eq("product_id",id).is("archived_at",null).order("sort_order").limit(30),db.from("product_builder_layouts").select("*").eq("product_id",id).maybeSingle(),db.from("product_images").select("*").eq("product_id",id).is("archived_at",null).order("sort_order").limit(20)]);
 if(product.error||!product.data)return recoveryResponse({message:"Decoração não encontrada."},404);if(bindings.error||config.error||photos.error)return recoveryResponse({message:"Não foi possível carregar a demonstração."},503);
 const cover=photos.data.find(p=>p.is_primary)||photos.data[0];return recoveryResponse({configuration:config.data,cover:cover?catalogImage(cover.storage_path):null,options:bindings.data.flatMap(({builder_components:c,...binding})=>c?[{...c,binding,image:c.image_path?catalogImage(c.image_path):""}]:[])});
}
async function handlePost(request:NextRequest){const access=await getAdminAccess();if(access.status!=="allowed")return recoveryResponse({message:"Acesso administrativo necessário."},access.status==="forbidden"?403:401);
 const body=await readRecoveryBody(request);if(!body || (body.id!==undefined&&body.id!==null&&(typeof body.id!=="string"||!uuidPattern.test(body.id))))return recoveryResponse({message:"Cadastro inválido."},400);
 if(['demo','bindings','composition'].includes(String(body.action)))return recoveryResponse({message:"Edite a composição fixa no Catálogo."},410);
 try{
 if(body.action==="component_save"){
  if(!body.document||typeof body.document!=="object"||Array.isArray(body.document)||typeof body.quantity!=="number"||parseStockQuantity(body.quantity)===null||typeof body.controlled!=="boolean"||typeof body.revision!=="number"||!Number.isSafeInteger(body.revision)||body.revision<0)return recoveryResponse({message:"Confira os dados e a quantidade em estoque."},400);
  const {data,error}=await access.supabase.rpc("admin_component_save",{p_document:body.document as Json,p_quantity:body.quantity,p_controlled:body.controlled,p_revision:body.revision,p_id:typeof body.id==="string"?body.id:undefined});return error?recoveryResponse({message:stockError(error.message)},error.code==="40001"?409:400):recoveryResponse(data as object);
 }
 if(body.action==="component_stock"){
  if(typeof body.id!=="string"||typeof body.quantity!=="number"||parseStockQuantity(body.quantity)===null||typeof body.controlled!=="boolean"||typeof body.revision!=="number"||!Number.isSafeInteger(body.revision)||body.revision<0)return recoveryResponse({message:"Informe quantidade e controle de estoque válidos."},400);
  const {data,error}=await access.supabase.rpc("admin_component_stock",{p_component:body.id,p_quantity:body.quantity,p_controlled:body.controlled,p_revision:body.revision});return error?recoveryResponse({message:stockError(error.message)},error.code==="40001"?409:400):recoveryResponse(data as object);
 }
 if(body.action==="component_details"){
  if(!body.document||typeof body.document!=="object"||Array.isArray(body.document))return recoveryResponse({message:"Confira os dados do componente."},400);
  const {data,error}=await access.supabase.rpc("admin_component_details",{p_document:body.document as Json,p_id:typeof body.id==="string"?body.id:undefined});return error?recoveryResponse({message:stockError(error.message)},400):recoveryResponse({id:data});
 }
 if(body.action==="component"){
  if(!Array.isArray(body.resources)||body.resources.length>100||body.resources.some(r=>typeof r!=="string"||!uuidPattern.test(r))||!body.document||typeof body.document!=="object"||Array.isArray(body.document))return recoveryResponse({message:"Confira os dados e o estoque."},400);
  const {data,error}=await access.supabase.rpc("admin_builder_component",{p_document:body.document as Json,p_resources:body.resources,p_id:typeof body.id==="string"?body.id:undefined});
  return error?recoveryResponse({message:stockError(error.message)},400):recoveryResponse({id:data});
 }
 if(body.action==="composition"&&typeof body.product_id==="string"&&uuidPattern.test(body.product_id)&&body.document&&typeof body.document==="object"&&!Array.isArray(body.document)&&typeof body.draft==="boolean"){
  const {data,error}=await access.supabase.rpc("admin_product_composition",{p_product:body.product_id,p_document:body.document as Json,p_draft:body.draft});return error?recoveryResponse({message:stockError(error.message)},400):recoveryResponse(data as object);
 }
 if(body.action==="bindings"&&typeof body.product_id==="string"&&uuidPattern.test(body.product_id)&&Array.isArray(body.bindings)&&body.bindings.length<=30){const {error}=await access.supabase.rpc("admin_product_builder",{p_product:body.product_id,p_bindings:body.bindings as Json});return error?recoveryResponse({message:"Confira os componentes vinculados."},400):recoveryResponse({status:"saved"});}
 if(body.action==="demo"&&typeof body.product_id==="string"&&uuidPattern.test(body.product_id)&&Number.isInteger(body.revision)&&Number(body.revision)>=0&&body.document&&typeof body.document==="object"&&!Array.isArray(body.document)){
  const {data,error}=await access.supabase.rpc("admin_product_demo",{p_product:body.product_id,p_document:body.document as Json,p_revision:Number(body.revision)});return error?recoveryResponse({message:"Confira cenário, componentes vinculados e posições da demonstração."},400):recoveryResponse(data as object);
 }
 return recoveryResponse({message:"Operação inválida."},400);
 }catch{return recoveryResponse({message:"Não foi possível concluir o cadastro."},503);}
}
// Depois de qualquer alteração bem-sucedida, a vitrine em cache é refeita no próximo acesso.
export async function POST(request: NextRequest) {
  const response = await handlePost(request);
  if (response.status < 300) revalidatePath("/", "layout");
  return response;
}
