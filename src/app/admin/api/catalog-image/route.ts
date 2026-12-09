import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { recoveryRequestOrigin, recoveryResponse } from "@/lib/admin/recovery-http";
import { uuidPattern } from "@/lib/commerce/validation";
import { catalogBucket } from "@/lib/catalog/images";
import { prepareCatalogPhoto, maxPhotoBytes } from "@/lib/catalog/uploads";
import { readProductPhotos } from "@/lib/admin/product-photos";

export async function GET(request: NextRequest) {
  const access = await getAdminAccess();
  if (access.status !== "allowed") return recoveryResponse({ message: "Acesso administrativo necessário." }, access.status === "forbidden" ? 403 : 401);
  const id = request.nextUrl.searchParams.get("product_id");
  if (!id || !uuidPattern.test(id)) return recoveryResponse({ message: "Identificador inválido." }, 400);
  const { data, error } = await readProductPhotos(access.supabase, id);
  return error ? recoveryResponse({ message: "Não foi possível carregar as fotos." }, 503) : recoveryResponse({ images: data });
}
async function handlePost(request: NextRequest) {
  const access = await getAdminAccess();if (access.status !== "allowed") return recoveryResponse({ message: "Acesso administrativo necessário." },access.status === "forbidden" ? 403 : 401);
  if (request.headers.get("origin") !== recoveryRequestOrigin(request) || !request.headers.get("content-type")?.startsWith("multipart/form-data") || !request.body || Number(request.headers.get("content-length") || 0)>6*1024*1024) return recoveryResponse({ message: "Envio inválido." },400);
  try {
    const reader = request.body.getReader();const chunks: Uint8Array[] = [];let size = 0;
    for (;;) { const { value,done } = await reader.read();if (done) break;size+=value.byteLength;if (size>6*1024*1024) {await reader.cancel();return recoveryResponse({ message: "Use uma imagem de até 5 MB." },413);}chunks.push(value); }
    const bytes = Buffer.concat(chunks);
    const form = await new Request(request.url,{ method: "POST",headers: { "Content-Type": request.headers.get("content-type")! },body: bytes }).formData();
    const file = form.get("file");const target = form.get("target");const id = form.get("id");const alt = form.get("alt");
    if (file instanceof File && file.size > maxPhotoBytes) return recoveryResponse({ message: "Use uma imagem de até 5 MB." }, 413);
    if (!(file instanceof File) || typeof id!=="string" || !uuidPattern.test(id) || !["product","category"].includes(String(target)) || typeof alt!=="string" || !alt.trim() || alt.length>200) return recoveryResponse({ message: "Use JPG, PNG, WebP ou AVIF de até 5 MB e uma descrição da foto." },400);
    const image = await prepareCatalogPhoto(file);
    if (!image) return recoveryResponse({ message: "Arquivo inválido. Use uma foto JPG, PNG, WebP ou AVIF de até 5 MB, sem animação." },400);
    const db = access.supabase;const { data: entity,error: entityError } = target==="product" ? await db.from("products").select("id").eq("id",id).single() : await db.from("categories").select("id").eq("id",id).single();
    if (!entity || entityError) return recoveryResponse({ message: "Cadastro não encontrado." },404);
    if (target === "product") {
      const current = await readProductPhotos(db, id);
      if (current.error || current.data.length >= 20) return recoveryResponse({ message: "O limite é de 20 fotos por decoração." },409);
    }
    const path = `${target}/${id}/${randomUUID()}.webp`;
    const { error: uploadError } = await db.storage.from(catalogBucket).upload(path,image,{ contentType: "image/webp",upsert: false,cacheControl: "31536000" });
    if (uploadError) return recoveryResponse({ message: "Não foi possível enviar a imagem." },503);
    const { data, error } = target==="product" ? await db.rpc("admin_product_photo", { p_product: id, p_action: "register", p_document: { storage_path: path, alt_text: alt.trim() } }) : await db.from("categories").update({ image_path: path }).eq("id",id).select("id").single();
    if (error) { await db.storage.from(catalogBucket).remove([path]);return recoveryResponse({ message: "A imagem não pôde ser vinculada ao cadastro." },409); }
    if (target === "product") {
      const album = await readProductPhotos(db,id);
      if (album.error) return recoveryResponse({ registered: true, id: data, message: "Foto registrada. Reabra a decoração para atualizar a galeria." },503);
      return recoveryResponse({ id: data, message: "Imagem adicionada ao catálogo.", images: album.data });
    }
    return recoveryResponse({ message: "Imagem adicionada ao catálogo." });
  } catch { return recoveryResponse({ message: "Não foi possível processar a imagem. Tente novamente." },400); }
}
// Depois de qualquer alteração bem-sucedida, a vitrine em cache é refeita no próximo acesso.
export async function POST(request: NextRequest) {
  const response = await handlePost(request);
  if (response.status < 300) revalidatePath("/", "layout");
  return response;
}
