import type {NextRequest} from "next/server";
import {publicSupabase} from "@/lib/catalog/data";
import {cartReference} from "@/lib/commerce/session";
import {readRecoveryBody,recoveryResponse} from "@/lib/admin/recovery-http";
import {uuidPattern,validDate} from "@/lib/commerce/validation";
import type {Json} from "@/lib/supabase/database.types";
export async function POST(request:NextRequest){
 const body=await readRecoveryBody(request);if(!body || typeof body.product_id!=="string" || !uuidPattern.test(body.product_id) || !["load","save","suggested"].includes(String(body.action)) || (body.event_date!=null&&!validDate(body.event_date)) || Object.keys(body).some(k=>!["product_id","action","revision","component_ids","event_date"].includes(k)))return recoveryResponse({message:"Confira sua composição."},400);
 if(body.action!=="load" && (!Number.isInteger(body.revision) || Number(body.revision)<0 || (body.action==="save"&&(!Array.isArray(body.component_ids)||body.component_ids.length>30||body.component_ids.some(id=>typeof id!=="string"||!uuidPattern.test(id))||new Set(body.component_ids).size!==body.component_ids.length))))return recoveryResponse({message:"Composição inválida."},400);
 const key=process.env.ZAYA_COMMERCE_GATEWAY_KEY;if(!key)return recoveryResponse({message:"O montador está temporariamente indisponível."},503);
 try{const {data,error}=await publicSupabase().rpc("builder_selection",{p_key:key,p_token:await cartReference(request),p_product:body.product_id,p_action:String(body.action),p_document:{revision:Number(body.revision??0),...(body.action==="save"?{component_ids:body.component_ids as Json}:{}),event_date:body.event_date??null}});
  if(error)return recoveryResponse({message:error.code==="42501"?"Sua sessão terminou. Recarregue a página.":"Confira os itens e suas posições antes de salvar."},error.code==="42501"?403:400);
  return recoveryResponse(data as object);
 }catch{return recoveryResponse({message:"Não foi possível salvar agora. Tente novamente."},503);}
}
