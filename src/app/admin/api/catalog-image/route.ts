import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { recoveryRequestOrigin, recoveryResponse } from "@/lib/admin/recovery-http";
import { uuidPattern } from "@/lib/commerce/validation";
import { catalogBucket } from "@/lib/catalog/images";

const mimeExtensions: Record<string,string[]> = { "image/jpeg": ["jpg","jpeg"],"image/png": ["png"],"image/webp": ["webp"],"image/avif": ["avif"] };
function validSignature(data: Uint8Array,mime: string) {
  const header = Buffer.from(data.slice(0,32));
  if (mime === "image/jpeg") return header[0]===255 && header[1]===216 && header[2]===255;
  if (mime === "image/png") return header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === "image/webp") return header.toString("ascii",0,4)==="RIFF" && header.toString("ascii",8,12)==="WEBP";
  return header.toString("ascii",4,8)==="ftyp" && /avif|avis/.test(header.toString("ascii",8,32));
}
export async function POST(request: NextRequest) {
  const access = await getAdminAccess();if (access.status !== "allowed") return recoveryResponse({ message: "Acesso administrativo necessário." },access.status === "forbidden" ? 403 : 401);
  if (request.headers.get("origin") !== recoveryRequestOrigin(request) || !request.headers.get("content-type")?.startsWith("multipart/form-data") || !request.body || Number(request.headers.get("content-length") || 0)>6*1024*1024) return recoveryResponse({ message: "Envio inválido." },400);
  try {
    const reader = request.body.getReader();const chunks: Uint8Array[] = [];let size = 0;
    for (;;) { const { value,done } = await reader.read();if (done) break;size+=value.byteLength;if (size>6*1024*1024) {await reader.cancel();return recoveryResponse({ message: "Use uma imagem de até 5 MB." },413);}chunks.push(value); }
    const bytes = Buffer.concat(chunks);
    const form = await new Request(request.url,{ method: "POST",headers: { "Content-Type": request.headers.get("content-type")! },body: bytes }).formData();
    const file = form.get("file");const target = form.get("target");const id = form.get("id");const alt = form.get("alt");
    if (!(file instanceof File) || !file.size || file.size>5242880 || !mimeExtensions[file.type] || !mimeExtensions[file.type].includes(file.name.split(".").at(-1)?.toLowerCase() || "") || typeof id!=="string" || !uuidPattern.test(id) || !["product","category"].includes(String(target)) || typeof alt!=="string" || !alt.trim() || alt.length>200) return recoveryResponse({ message: "Use JPG, PNG, WebP ou AVIF de até 5 MB e uma descrição da foto." },400);
    const image = new Uint8Array(await file.arrayBuffer());if (!validSignature(image,file.type)) return recoveryResponse({ message: "O conteúdo do arquivo não corresponde ao formato informado." },400);
    const db = access.supabase;const { data: entity,error: entityError } = target==="product" ? await db.from("products").select("id").eq("id",id).single() : await db.from("categories").select("id").eq("id",id).single();
    if (!entity || entityError) return recoveryResponse({ message: "Cadastro não encontrado." },404);
    const path = `${target}/${id}/${randomUUID()}.${mimeExtensions[file.type][0]}`;
    const { error: uploadError } = await db.storage.from(catalogBucket).upload(path,image,{ contentType: file.type,upsert: false,cacheControl: "31536000" });
    if (uploadError) return recoveryResponse({ message: "Não foi possível enviar a imagem." },503);
    const { error } = target==="product" ? await db.from("product_images").insert({ product_id: id,storage_path: path,alt_text: alt.trim(),is_primary: false }) : await db.from("categories").update({ image_path: path }).eq("id",id).select("id").single();
    if (error) { await db.storage.from(catalogBucket).remove([path]);return recoveryResponse({ message: "A imagem não pôde ser vinculada ao cadastro." },409); }
    return recoveryResponse({ message: "Imagem adicionada ao catálogo." });
  } catch { return recoveryResponse({ message: "Não foi possível processar a imagem. Tente novamente." },400); }
}
