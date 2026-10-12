import type {BuilderOption,Placement} from "./types";
export type Slot="back"|"left"|"right"|"center"|"front"|"table";
export type CompanionVariant=Omit<Placement,"component_id">&{when_with:string;slot:Slot};
export interface OfficialLayer extends Placement {slot:Slot;visible:boolean;layout_priority:number;variant?:CompanionVariant}
export interface DemoConfiguration {product_id:string;scene_path:string|null;width_cm:number;height_cm:number;version:number;status:"draft"|"configured";layout:OfficialLayer[]}
export interface DemoViewport {span:number;offsetX:number;offsetY:number}
export const defaultScene="/images/builder-scene-v2.svg";
export const slots:Slot[]=["back","left","right","center","front","table"];
export function effectiveDemoLayout(config:DemoConfiguration,selected:string[]):OfficialLayer[]{
 const ids=new Set(selected);return selected.flatMap(id=>{const p=config.layout.find(p=>p.component_id===id);if(!p)return [];const variant=p.variant;return [{...p,...(variant&&ids.has(variant.when_with)?{x:variant.x,y:variant.y,scale:variant.scale,rotation:variant.rotation,z_index:variant.z_index,slot:variant.slot}:{})}];});
}
export function selectionSignature(layout:Placement[],date=""){return JSON.stringify([date,layout.map(p=>p.component_id)]);}
const anchors:Record<Slot,[number,number]>={back:[.5,.4],left:[.2,.53],right:[.8,.5],center:[.5,.68],front:[.5,.86],table:[.5,.7]};
const categorySlot:Record<string,Slot>={paineis:"back",baloes:"right",mesas:"center",suportes:"front",bandejas:"table",displays:"left",personagens:"front",numeros:"right",plantas:"left",extras:"front"};
/** Admin-only seed, never invoked by customer selection changes. Physical sizes remain fixed. */
export function generateDemo(options:BuilderOption[],area:Pick<DemoConfiguration,"width_cm"|"height_cm">&Partial<Pick<DemoConfiguration,"layout">>={width_cm:300,height_cm:240}):OfficialLayer[]{
 const counts=new Map<Slot,number>();
 const previous=new Map(area.layout?.map(p=>[p.component_id,p])||[]);
 const priority=(c:BuilderOption)=>previous.get(c.id)?.layout_priority??c.render_priority;
 return [...options].sort((a,b)=>priority(a)-priority(b)||a.binding.sort_order-b.binding.sort_order||a.id.localeCompare(b.id)).map(c=>{
  const slot=previous.get(c.id)?.slot||(c.preferred_slot!=="center"?c.preferred_slot:categorySlot[c.category]||"center") as Slot;
  const count=counts.get(slot)||0;counts.set(slot,count+1);const [x,y]=anchors[slot];
  const halfW=c.width_cm/area.width_cm/2,halfH=c.height_cm/area.height_cm/2;
  const offset=count===0?0:Math.ceil(count/2)*.04*(count%2?1:-1);
  return {component_id:c.id,x:Math.max(Math.min(halfW,.5),Math.min(1-Math.min(halfW,.5),x+offset)),y:Math.max(Math.min(halfH,.5),Math.min(1-Math.min(halfH,.5),y)),scale:1,rotation:0,z_index:c.default_z_index,slot,visible:c.binding.default_selected||c.binding.is_required||!c.binding.can_customer_remove||!c.can_remove,layout_priority:priority(c)};
 });
}
/** Uniform fit into a square, with letterbox space preserving physical proportions. */
export function demoViewport(options:BuilderOption[],config:DemoConfiguration):DemoViewport{
 let left=0,top=0,right=config.width_cm,bottom=config.height_cm;
 // Fit ALL prepared layers, including optional ones, so add/remove never moves the camera.
 for(const base of config.layout){const c=options.find(c=>c.id===base.component_id);if(!c)continue;for(const p of [base,...(base.variant?[base.variant]:[])]){const a=p.rotation*Math.PI/180,w=c.width_cm*p.scale/2,h=c.height_cm*p.scale/2,rx=Math.abs(w*Math.cos(a))+Math.abs(h*Math.sin(a)),ry=Math.abs(h*Math.cos(a))+Math.abs(w*Math.sin(a));left=Math.min(left,p.x*config.width_cm-rx);right=Math.max(right,p.x*config.width_cm+rx);top=Math.min(top,p.y*config.height_cm-ry);bottom=Math.max(bottom,p.y*config.height_cm+ry);}}
 const span=Math.max(right-left,bottom-top);return {span,offsetX:(span-(right-left))/2-left,offsetY:(span-(bottom-top))/2-top};
}
export function layerGeometry(c:Pick<BuilderOption,"width_cm"|"height_cm">,p:Placement,area:Pick<DemoConfiguration,"width_cm"|"height_cm">,viewport?:DemoViewport){
 const span=viewport?.span??Math.max(area.width_cm,area.height_cm),offsetX=viewport?.offsetX??(span-area.width_cm)/2,offsetY=viewport?.offsetY??(span-area.height_cm)/2;
 return {left:(offsetX+p.x*area.width_cm)/span*100,top:(offsetY+p.y*area.height_cm)/span*100,width:c.width_cm/span*100,height:c.height_cm/span*100,transform:`translate(-50%, -50%) rotate(${p.rotation}deg) scale(${p.scale})`};
}
export function placementWarnings(c:BuilderOption,p:Placement,area:Pick<DemoConfiguration,"width_cm"|"height_cm">){
 const warnings:string[]=[];const percent=Math.round((p.scale-1)*100);
 if(Math.abs(percent)>=30)warnings.push(`Este item está sendo exibido ${Math.abs(percent)}% ${percent>0?"maior":"menor"} que sua proporção física sugerida.`);
 const w=c.width_cm*p.scale/area.width_cm/2,h=c.height_cm*p.scale/area.height_cm/2;
 // Conservative rotated bounds; never silently crop to make it look denser.
 const angle=p.rotation*Math.PI/180,rx=Math.abs(w*Math.cos(angle))+Math.abs(h*area.height_cm/area.width_cm*Math.sin(angle)),ry=Math.abs(h*Math.cos(angle))+Math.abs(w*area.width_cm/area.height_cm*Math.sin(angle));
 if(p.x-rx<0||p.x+rx>1||p.y-ry<0||p.y+ry>1)warnings.push("Parte do item está fora da área física do cenário. Confira a composição.");return warnings;
}
