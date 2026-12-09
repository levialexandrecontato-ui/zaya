import { revalidatePath } from "next/cache";
import {randomUUID} from "node:crypto";
import type {NextRequest} from "next/server";
import {getAdminAccess} from "@/lib/admin/access";
import {recoveryRequestOrigin,recoveryResponse} from "@/lib/admin/recovery-http";
import {uuidPattern} from "@/lib/commerce/validation";
import {catalogBucket} from "@/lib/catalog/images";
import {maxBuilderBytes,prepareBuilderImage} from "@/lib/builder/uploads";
async function handlePost(request:NextRequest){const access=await getAdminAccess();if(access.status!=="allowed")return recoveryResponse({message:"Acesso administrativo necessário."},access.status==="forbidden"?403:401);
 if(request.headers.get("origin")!==recoveryRequestOrigin(request)||!request.headers.get("content-type")?.startsWith("multipart/form-data")||!request.body)return recoveryResponse({message:"Envio inválido."},400);
 try{const chunks:Uint8Array[]=[],reader=request.body.getReader();let size=0;for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBuilderBytes+65536){await reader.cancel();return recoveryResponse({message:"Use uma imagem de até 4 MB."},413);}chunks.push(value);}
  const form=await new Request(request.url,{method:"POST",headers:{"Content-Type":request.headers.get("content-type")!},body:Buffer.concat(chunks)}).formData(),file=form.get("file"),id=form.get("id");
  if(!(file instanceof File)||typeof id!=="string"||!uuidPattern.test(id))return recoveryResponse({message:"Imagem ou componente inválido."},400);
  if(file.size>maxBuilderBytes)return recoveryResponse({message:"Use uma imagem de até 4 MB."},413);
  const image=await prepareBuilderImage(file);if(!image)return recoveryResponse({message:"Use PNG, WebP ou AVIF estático de até 4 MB. A transparência será preservada."},400);
  const {data:component,error:entityError}=await access.supabase.from("builder_components").select("id").eq("id",id).is("archived_at",null).single();if(entityError||!component)return recoveryResponse({message:"Componente não encontrado."},404);
  const path=`builder-components/${id}/${randomUUID()}.webp`,db=access.supabase;const upload=await db.storage.from(catalogBucket).upload(path,image,{contentType:"image/webp",upsert:false,cacheControl:"31536000"});if(upload.error)return recoveryResponse({message:"Não foi possível enviar a imagem."},503);
  const {error}=await db.rpc("admin_builder_image",{p_component:id,p_path:path});if(error){await db.storage.from(catalogBucket).remove([path]);return recoveryResponse({message:"Não foi possível vincular a imagem."},409);}return recoveryResponse({path});
 }catch{return recoveryResponse({message:"Arquivo inválido. Confira a imagem e tente novamente."},400);}
}
// Depois de qualquer alteração bem-sucedida, a vitrine em cache é refeita no próximo acesso.
export async function POST(request: NextRequest) {
  const response = await handlePost(request);
  if (response.status < 300) revalidatePath("/", "layout");
  return response;
}
