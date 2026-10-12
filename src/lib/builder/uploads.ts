import "server-only";
import sharp from "sharp";
export const maxBuilderBytes=4*1024*1024;
const formats:Record<string,{format:string;extension:string}>={"image/png":{format:"png",extension:"png"},"image/webp":{format:"webp",extension:"webp"},"image/avif":{format:"heif",extension:"avif"}};
export async function prepareBuilderImage(file:File):Promise<Buffer|null>{
 const rule=formats[file.type];if(!rule || !file.size || file.size>maxBuilderBytes || /[/\\\u0000]/.test(file.name) || file.name.split(".").at(-1)?.toLowerCase()!==rule.extension)return null;
 try {const decoder=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:25_000_000,failOn:"warning"});const meta=await decoder.metadata();
  if(meta.format!==rule.format || !meta.width || !meta.height || (meta.pages||1)>1 || (file.type==="image/avif"&&meta.compression!=="av1"))return null;
  // No flatten/background/removeAlpha: transparent input stays transparent.
  const bytes=await decoder.rotate().toColourspace("srgb").resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).webp({quality:88,alphaQuality:100,exact:true}).toBuffer();
  // WebP may omit an entirely opaque alpha channel; this preserves the same
  // alpha=255 mask and must not reject valid opaque RGBA images.
  return bytes.length<=maxBuilderBytes?bytes:null;
 }catch{return null;}
}
