import {sceneSize,type BuilderOption,type Placement} from "./types";
const load=(src:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const image=new Image();image.crossOrigin="anonymous";image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("Não foi possível carregar uma imagem para o preview."));image.src=src;});
export async function exportComposition(options:BuilderOption[],layout:Placement[]){
 const canvas=document.createElement("canvas");canvas.width=sceneSize.width;canvas.height=sceneSize.height;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Seu navegador não suporta a exportação.");
 ctx.drawImage(await load("/images/builder-scene-v1.svg"),0,0,canvas.width,canvas.height);
 const assets=await Promise.all(layout.map(async p=>{const c=options.find(c=>c.id===p.component_id);return c?{p,c,image:await load(c.image)}:null;}));
 for(const item of assets.filter(v=>v!==null).sort((a,b)=>a.p.z_index-b.p.z_index||a.p.component_id.localeCompare(b.p.component_id))){const {p,c,image}=item;const boundW=c.width_cm*2,boundH=c.height_cm*2,ratio=Math.min(boundW/image.naturalWidth,boundH/image.naturalHeight),w=image.naturalWidth*ratio,h=image.naturalHeight*ratio;ctx.save();ctx.translate(p.x*canvas.width,p.y*canvas.height);ctx.rotate(p.rotation*Math.PI/180);ctx.scale(p.scale,p.scale);ctx.drawImage(image,-w/2,-h/2,w,h);ctx.restore();}
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Não foi possível gerar o preview.")),"image/png"));
}
