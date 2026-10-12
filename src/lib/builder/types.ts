import type { Database } from "@/lib/supabase/database.types";
export type BuilderComponent = Database["public"]["Tables"]["builder_components"]["Row"];
export type BuilderBinding = Database["public"]["Tables"]["product_builder_components"]["Row"];
export interface BuilderOption extends BuilderComponent { binding: BuilderBinding; image: string }
export interface Placement { component_id: string;x: number;y: number;scale: number;rotation: number;z_index: number }
export interface BuilderDraft { status: "SAVED" | "DRAFT_CONFLICT" | "PRODUCT_INACTIVE";id: string;revision: number;event_date?:string|null;layout: Placement[];unavailable?:{component_id:string;title:string;can_remove:boolean}[] }
export const builderCategories = [
 {id:"paineis",label:"Painéis",layer:10},{id:"baloes",label:"Balões",layer:20},{id:"mesas",label:"Mesas",layer:30},
 {id:"suportes",label:"Suportes",layer:40},{id:"displays",label:"Displays",layer:50},{id:"bandejas",label:"Bandejas",layer:40},
 {id:"numeros",label:"Números",layer:60},{id:"plantas",label:"Plantas",layer:60},{id:"personagens",label:"Personagens",layer:70},{id:"extras",label:"Extras",layer:80},
] as const;
export const sceneSize = {width:1200,height:800,widthCm:600,heightCm:400};
export function sceneAsset(src:string){return src.startsWith("blob:")?src:`/_next/image?url=${encodeURIComponent(src)}&w=640&q=85`;}
export function layoutSignature(layout:Placement[],date=""){return JSON.stringify([date,layout.map(p=>[p.component_id,Math.round(Number(p.x)*100000)/100000,Math.round(Number(p.y)*100000)/100000,Math.round(Number(p.scale)*100000)/100000,Number(p.rotation),Number(p.z_index)])]);}
export function defaultPlacement(c: BuilderComponent): Placement { return {component_id:c.id,x:c.default_x,y:c.default_y,scale:c.default_scale,rotation:c.default_rotation,z_index:c.default_z_index}; }
export function fixed(c: BuilderOption) { return c.binding.is_required || !c.can_remove || c.binding.can_customer_remove===false; }
export function suggested(options: BuilderOption[]) { return options.filter(c=>c.binding.default_selected || fixed(c)).map(defaultPlacement); }
export function estimate(base: number,options: BuilderOption[],layout: Placement[]) { return base+layout.reduce((sum,p)=>{const c=options.find(c=>c.id===p.component_id);return sum+(c && !c.binding.is_included ? c.binding.price_override_cents ?? c.price_cents : 0);},0); }
