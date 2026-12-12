import sharp from "sharp";
import { getCatalog } from "@/lib/catalog/data";

// Foto do produto em JPEG para o catálogo da Meta (o site guarda as fotos em WebP).
// Endereço: /feeds/meta/foto/<id do produto>-<posição>.jpg
export const revalidate = 86400;
export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const match = /^([0-9a-f-]{36})-(\d{1,2})\.jpg$/.exec((await params).file);
  if (!match) return new Response("Não encontrado", { status: 404 });
  const catalog = await getCatalog();
  const product = catalog.products.find(p => p.id === match[1] && p.isActive);
  const photos = product ? [...product.photos].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder) : [];
  const photo = photos[Number(match[2])];
  if (!photo) return new Response("Não encontrado", { status: 404 });
  const source = await fetch(new URL(photo.src, request.url), { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!source?.ok) return new Response("Foto indisponível", { status: 502, headers: { "Cache-Control": "no-store" } });
  const jpeg = await sharp(Buffer.from(await source.arrayBuffer())).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=86400" } });
}
