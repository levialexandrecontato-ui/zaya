import type {NextRequest} from "next/server";
import {getAdminAccess} from "@/lib/admin/access";
import {readRecoveryBody,recoveryResponse} from "@/lib/admin/recovery-http";
import {uuidPattern} from "@/lib/commerce/validation";
import type {Json} from "@/lib/supabase/database.types";
export async function POST(request:NextRequest){const access=await getAdminAccess();if(access.status!=="allowed")return recoveryResponse({message:"Acesso administrativo necessário."},access.status==="forbidden"?403:401);
 const body=await readRecoveryBody(request);if(!body || (body.id!==undefined&&body.id!==null&&(typeof body.id!=="string"||!uuidPattern.test(body.id))))return recoveryResponse({message:"Cadastro inválido."},400);
 try{if(body.action==="component"){
  if(!Array.isArray(body.resources)||body.resources.length>100||body.resources.some(r=>typeof r!=="string"||!uuidPattern.test(r))||!body.document||typeof body.document!=="object"||Array.isArray(body.document))return recoveryResponse({message:"Confira os dados e o estoque."},400);
  const {data,error}=await access.supabase.rpc("admin_builder_component",{p_document:body.document as Json,p_resources:body.resources,p_id:typeof body.id==="string"?body.id:undefined});
  return error?recoveryResponse({message:"Não foi possível salvar. Confira imagem, estoque, dimensões, escala e camada."},400):recoveryResponse({id:data});
 }
 if(body.action==="bindings"&&typeof body.product_id==="string"&&uuidPattern.test(body.product_id)&&Array.isArray(body.bindings)&&body.bindings.length<=30){const {error}=await access.supabase.rpc("admin_product_builder",{p_product:body.product_id,p_bindings:body.bindings as Json});return error?recoveryResponse({message:"Confira os componentes vinculados."},400):recoveryResponse({status:"saved"});}
 return recoveryResponse({message:"Operação inválida."},400);
 }catch{return recoveryResponse({message:"Não foi possível concluir o cadastro."},503);}
}
