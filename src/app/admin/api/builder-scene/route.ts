import {randomUUID} from "node:crypto";
import type {NextRequest} from "next/server";
import {getAdminAccess} from "@/lib/admin/access";
import {recoveryRequestOrigin,recoveryResponse} from "@/lib/admin/recovery-http";
import {uuidPattern} from "@/lib/commerce/validation";
import {catalogBucket} from "@/lib/catalog/images";
import {maxPhotoBytes,prepareCatalogPhoto} from "@/lib/catalog/uploads";
export async function POST(request:NextRequest){
 const access=await getAdminAccess();if(access.status!=="allowed")return recoveryResponse({message:"Acesso administrativo necessário."},access.status==="forbidden"?403:401);
 if(request.headers.get("origin")!==recoveryRequestOrigin(request)||!request.headers.get("content-type")?.startsWith("multipart/form-data")||!request.body)return recoveryResponse({message:"Envio inválido."},400);
 try{const chunks:Uint8Array[]=[],reader=request.body.getReader();let size=0;for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxPhotoBytes+65536){await reader.cancel();return recoveryResponse({message:"Use um cenário de até 5 MB."},413);}chunks.push(value);}
  const form=await new Request(request.url,{method:"POST",headers:{"Content-Type":request.headers.get("content-type")!},body:Buffer.concat(chunks)}).formData(),file=form.get("file"),id=form.get("id");
  if(!(file instanceof File)||typeof id!=="string"||!uuidPattern.test(id))return recoveryResponse({message:"Imagem ou decoração inválida."},400);
  if(file.size>maxPhotoBytes)return recoveryResponse({message:"Use um cenário de até 5 MB."},413);
  const {data:product,error}=await access.supabase.from("products").select("id").eq("id",id).is("deleted_at",null).single();if(error||!product)return recoveryResponse({message:"Decoração não encontrada."},404);
  const image=await prepareCatalogPhoto(file);if(!image)return recoveryResponse({message:"Use JPG, PNG, WebP ou AVIF estático de até 5 MB."},400);
  const path=`product-scenes/${id}/${randomUUID()}.webp`,upload=await access.supabase.storage.from(catalogBucket).upload(path,image,{contentType:"image/webp",upsert:false,cacheControl:"31536000"});if(upload.error)return recoveryResponse({message:"Não foi possível enviar o cenário."},503);
  // Association is saved atomically with the official composition; old assets are retained for snapshots.
  return recoveryResponse({path});
 }catch{return recoveryResponse({message:"Confira o arquivo do cenário."},400);}
}
