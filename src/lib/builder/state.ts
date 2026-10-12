import {builderCategories,defaultPlacement,fixed,layoutSignature,type BuilderOption,type Placement} from "./types";
export interface BuilderHistory { past: Placement[][];present: Placement[];future: Placement[][] }
export function normalize(p: Placement,c: BuilderOption): Placement {
 const layer=builderCategories.find(k=>k.id===c.category)?.layer ?? 80;
 const safe=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.round(Math.max(min,Math.min(max,value))*100000)/100000:fallback;
 return {component_id:c.id,x:c.can_move?safe(p.x,0,1,c.default_x):c.default_x,y:c.can_move?safe(p.y,0,1,c.default_y):c.default_y,scale:c.can_resize?safe(p.scale,c.min_scale,c.max_scale,c.default_scale):c.default_scale,rotation:c.default_rotation,z_index:c.can_change_layer?Math.round(safe(p.z_index,layer,layer+9,c.default_z_index)):c.default_z_index};
}
export function commit(state: BuilderHistory,present: Placement[]): BuilderHistory {if(layoutSignature(present)===layoutSignature(state.present))return state;return {past:[...state.past,state.present].slice(-40),present,future:[]};}
export function historyStep(state: BuilderHistory,direction:"undo"|"redo",options:BuilderOption[]): BuilderHistory {
 const next=direction==="undo"?state.past.at(-1):state.future[0];if(!next || options.some(c=>fixed(c)&&!next.some(p=>p.component_id===c.id)))return state;
 return direction==="undo"?{past:state.past.slice(0,-1),present:next,future:[state.present,...state.future].slice(0,40)}:{past:[...state.past,state.present].slice(-40),present:next,future:state.future.slice(1)};
}
export function restore(layout:Placement[],options:BuilderOption[],id?:string) { return layout.map(p=>{const c=options.find(c=>c.id===p.component_id);return c && (!id || p.component_id===id)?defaultPlacement(c):p;}); }
