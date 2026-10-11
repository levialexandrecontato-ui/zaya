import "server-only";
import sharp from "sharp";

export const maxPhotoBytes = 5 * 1024 * 1024;
const formats: Record<string, { extensions: string[]; format: string }> = {
  "image/jpeg": { extensions: ["jpg", "jpeg"], format: "jpeg" },
  "image/png": { extensions: ["png"], format: "png" },
  "image/webp": { extensions: ["webp"], format: "webp" },
  "image/avif": { extensions: ["avif"], format: "heif" },
};

// Decode the complete image rather than trusting a MIME label or magic bytes.
// Resize, orient and strip EXIF before any bytes enter the public bucket.
export async function prepareCatalogPhoto(file: File): Promise<Buffer | null> {
  const rule = formats[file.type];
  if (!rule || !file.size || file.size > maxPhotoBytes || /[/\\\u0000]/.test(file.name)
    || !rule.extensions.includes(file.name.split(".").at(-1)?.toLowerCase() || "")) return null;
  try {
    const source = Buffer.from(await file.arrayBuffer());
    const image = sharp(source, { limitInputPixels: 40_000_000, failOn: "warning" });
    const info = await image.metadata();
    if (info.format !== rule.format || !info.width || !info.height || (info.pages || 1) > 1
      || (file.type === "image/avif" && info.compression !== "av1")) return null;
    const optimized = await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    return optimized.length <= maxPhotoBytes ? optimized : null;
  } catch { return null; }
}
