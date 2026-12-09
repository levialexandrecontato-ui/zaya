import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { readRecoveryBody, recoveryResponse } from "@/lib/admin/recovery-http";
import { uuidPattern, validDate } from "@/lib/commerce/validation";
import type { Json } from "@/lib/supabase/database.types";
import { readProductPhotos } from "@/lib/admin/product-photos";

function text(value: unknown,min: number,max: number) { return typeof value === "string" && value.trim().length >= min && value.trim().length <= max; }
function integer(value: unknown,max: number) { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max; }
async function handlePost(request: NextRequest) {
  const access = await getAdminAccess();if (access.status !== "allowed") return recoveryResponse({ message: "Acesso administrativo necessário." },access.status === "forbidden" ? 403 : 401);
  const body = await readRecoveryBody(request);if (!body) return recoveryResponse({ message: "Solicitação inválida." },400);
  const db = access.supabase;const action = body.action;const id = body.id;
  if (id !== null && id !== undefined && (typeof id !== "string" || !uuidPattern.test(id))) return recoveryResponse({ message: "Identificador inválido." },400);
  const invalid = () => recoveryResponse({ message: "Confira os campos informados." },400);
  const failed = (code?: string) => recoveryResponse({ message: code === "23505" ? "Este slug ou código já está em uso." : code === "23P01" ? "Há uma locação ou disponibilidade temporária neste período. Escolha outro período." : "Não foi possível salvar. Confira os dados e tente novamente." },409);
  try {
    if (action === "photo") {
      if (typeof body.product_id !== "string" || !uuidPattern.test(body.product_id) || !["primary","archive","alt","reorder"].includes(String(body.mode))) return invalid();
      if (body.mode !== "reorder" && !id) return invalid();
      if (body.mode === "alt" && !text(body.alt_text,1,200)) return invalid();
      if (body.mode === "reorder" && (!Array.isArray(body.order) || body.order.length > 20 || body.order.some(v => typeof v !== "string" || !uuidPattern.test(v)) || new Set(body.order).size !== body.order.length)) return invalid();
      const { error } = await db.rpc("admin_product_photo", { p_product: body.product_id, p_action: String(body.mode), p_image: id ? String(id) : undefined, p_document: (body.mode === "alt" ? { alt_text: body.alt_text } : { order: body.order ?? [] }) as Json });
      if (error) return failed(error.code);
      const photos = await readProductPhotos(db, body.product_id);
      if (photos.error) return failed();
      return recoveryResponse({ message: "Fotos atualizadas.", images: photos.data });
    }
    if (action === "addon" || action === "archive_addon") {
      return recoveryResponse({message:"Adicionais não fazem parte do catálogo atual."},410);
    }
    if (action === "category" || action === "product") {
      if (!text(body.name,1,200) || !text(body.slug,1,160) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(body.slug)) || !text(body.description ?? "",0,5000) || !integer(body.sort_order,100000) || typeof body.is_active !== "boolean") return invalid();
      const document = { name: String(body.name).trim(),slug: String(body.slug),description: String(body.description || ""),sort_order: Number(body.sort_order),is_active: body.is_active };
      if (action === "category") {
        const query = id ? db.from("categories").update(document).eq("id",String(id)) : db.from("categories").insert(document);
        const { data,error } = await query.select("id").single();if (error) return failed(error.code);return recoveryResponse({ id: data.id,message: "Categoria salva." });
      }
      if (typeof body.category_id !== "string" || !uuidPattern.test(body.category_id) || (body.price_cents!==null&&!integer(body.price_cents,1000000000000)) || typeof body.is_featured !== "boolean" || !Array.isArray(body.resources) || body.resources.length > 50 || body.resources.some(r => typeof r !== "string" || !uuidPattern.test(r)) || new Set(body.resources).size !== body.resources.length) return invalid();
      if(body.is_active&&(body.price_cents===null||Number(body.price_cents)<=0))return recoveryResponse({message:"Defina o preço da locação antes de publicar esta decoração."},400);
      if(!Array.isArray(body.composition)||body.composition.length>30||body.composition.some(row=>!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).some(key=>!['component_id','quantity_used'].includes(key))||typeof row.component_id!=="string"||!uuidPattern.test(row.component_id)||!integer(row.quantity_used,100)||row.quantity_used<1)||new Set(body.composition.map(row=>row.component_id)).size!==body.composition.length)return invalid();
      const { data,error } = await db.rpc("admin_save_product",{ p_product: id ? String(id) : undefined,p_document: { ...document,category_id: body.category_id,price_cents: body.price_cents,is_featured: body.is_featured,composition:body.composition } as Json,p_resources: body.resources });
      if(error?.message==='RENTAL_PRICE_REQUIRED')return recoveryResponse({message:"Defina o preço da locação antes de publicar esta decoração."},400);
      if(error?.message==='COMPOSITION_INCOMPLETE')return recoveryResponse({message:"Confira os componentes e seu estoque antes de publicar. Você pode salvar como rascunho."},400);
      if (error) return failed(error.code);return recoveryResponse({ id: data,message: "Decoração e composição salvas." });
    }
    if (action === "inventory") {
      if (!text(body.name,1,200) || !text(body.internal_code,1,100) || !["available","maintenance","broken","retired"].includes(String(body.status)) || typeof body.is_active !== "boolean" || !text(body.notes ?? "",0,2000)) return invalid();
      const document = { name: String(body.name).trim(),internal_code: String(body.internal_code).trim(),status: String(body.status),is_active: body.is_active,notes: String(body.notes || "") };
      const query = id ? db.from("inventory_items").update(document).eq("id",String(id)) : db.from("inventory_items").insert(document);
      const { error } = await query.select("id").single();if (error) return failed(error.code);return recoveryResponse({ message: "Recurso salvo." });
    }
    if (action === "block") {
      if (typeof body.inventory_item_id !== "string" || !uuidPattern.test(body.inventory_item_id) || !text(body.reason,1,500) || typeof body.start_at !== "string" || typeof body.end_at !== "string") return invalid();
      const start = new Date(body.start_at),end = new Date(body.end_at);
      if (!validDate(body.start_at.slice(0,10)) || !validDate(body.end_at.slice(0,10)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.start_at) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.end_at) || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || +end-+start>366*86400000) return invalid();
      const day = (value: Date) => new Intl.DateTimeFormat("en-CA",{ timeZone: "America/Sao_Paulo",year: "numeric",month: "2-digit",day: "2-digit" }).format(value);
      const { data } = await db.auth.getUser();
      const { error } = await db.from("availability_blocks").insert({ inventory_item_id: body.inventory_item_id,reason: String(body.reason).trim(),start_at: start.toISOString(),end_at: end.toISOString(),start_date: day(start),end_date: day(end),created_by: data.user!.id });
      if (error) return failed(error.code);return recoveryResponse({ message: "Bloqueio criado." });
    }
    if (action === "release_block" && id) { const { error } = await db.from("availability_blocks").update({ released_at: new Date().toISOString() }).eq("id",String(id)).is("released_at",null).select("id").single();if (error) return failed(error.code);return recoveryResponse({ message: "Bloqueio liberado. O histórico foi preservado." }); }
    if (action === "settings") {
      const offset = (v: unknown,min: number,max: number) => typeof v==="number" && Number.isInteger(v) && v >= min && v <= max;
      const clock = (v: unknown) => typeof v==="string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
      if (!offset(body.pickup_day_offset,-30,0) || !offset(body.return_day_offset,0,30) || !clock(body.pickup_time) || !clock(body.return_time) || Number(body.pickup_day_offset)*1440+Number(String(body.pickup_time).slice(0,2))*60+Number(String(body.pickup_time).slice(3)) >= Number(body.return_day_offset)*1440+Number(String(body.return_time).slice(0,2))*60+Number(String(body.return_time).slice(3))) return invalid();
      const { data } = await db.auth.getUser();const { error } = await db.from("booking_settings").update({ pickup_day_offset: Number(body.pickup_day_offset),pickup_time: String(body.pickup_time),return_day_offset: Number(body.return_day_offset),return_time: String(body.return_time),updated_by: data.user!.id }).eq("singleton",true).select("id").single();if (error) return failed(error.code);return recoveryResponse({ message: "Período operacional salvo." });
    }
    if ((action === "primary_image" || action === "archive_image") && id) {
      const { error } = await db.rpc("admin_product_image",{ p_image: String(id),p_action: action === "primary_image" ? "primary" : "archive" });if (error) return failed(error.code);return recoveryResponse({ message: action === "primary_image" ? "Imagem principal definida." : "Imagem removida do catálogo. Arquivo preservado para referências históricas." });
    }
    return invalid();
  } catch { return recoveryResponse({ message: "Não foi possível concluir a operação. Tente novamente." },503); }
}
// Depois de qualquer alteração bem-sucedida, a vitrine em cache é refeita no próximo acesso.
export async function POST(request: NextRequest) {
  const response = await handlePost(request);
  if (response.status < 300) revalidatePath("/", "layout");
  return response;
}
