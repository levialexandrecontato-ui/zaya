import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const output = path.resolve("public/images");
await mkdir(output, { recursive: true });
const reference = "C:/Users/levia/OneDrive/Área de Trabalho/referencia.jpeg";
const logo = "C:/Users/levia/OneDrive/Área de Trabalho/logo Zaya.png";
const meta = await sharp(reference).metadata();
console.log("Reference", meta.width, meta.height);
// Temporary photographic crops from the supplied reference, not official kit photos.
const crops = {
  hero: [516, 80, 373, 372],
  kids: [34, 489, 169, 222],
  teen: [228, 489, 175, 222],
  adulto: [430, 489, 175, 222],
  casal: [632, 489, 172, 222],
  revelacao: [830, 489, 161, 222],
  marie: [44, 899, 221, 163],
  stitch: [286, 899, 222, 163],
  "15-anos": [531, 899, 218, 163],
  boteco: [772, 899, 190, 163],
};
for (const [name, [left, top, width, height]] of Object.entries(crops)) {
  await sharp(reference).extract({ left, top, width, height }).webp({ quality: 90 }).toFile(path.join(output, `${name}.webp`));
}
await sharp(logo).trim({ threshold: 15 }).resize({ width: 880, withoutEnlargement: true }).png({ compressionLevel: 9 }).toFile(path.join(output, "logo.png"));
console.log("Assets prepared");
