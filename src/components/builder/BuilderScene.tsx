"use client";
import {memo,useRef,type PointerEvent} from "react";
import {normalize} from "@/lib/builder/state";
import {sceneSize,sceneAsset,type BuilderOption,type Placement} from "@/lib/builder/types";
import styles from "./builder.module.css";
interface LayerProps {option:BuilderOption;placement:Placement;selected:boolean;removing:boolean;onSelect:(id:string)=>void;onChange:(p:Placement)=>void}
function transform(p:Placement){return `translate(${p.x*sceneSize.width} ${p.y*sceneSize.height}) rotate(${p.rotation}) scale(${p.scale})`;}
const Layer=memo(function Layer({option:c,placement:p,selected,removing,onSelect,onChange}:LayerProps){
 const drag=useRef<{x:number;y:number;start:Placement;latest:Placement;frame:number}|null>(null);
 const width=c.width_cm*2,height=c.height_cm*2;
 function point(event:PointerEvent<SVGGElement>){const svg=event.currentTarget.ownerSVGElement!,matrix=svg.getScreenCTM();const pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;return matrix?pt.matrixTransform(matrix.inverse()):pt;}
 function start(event:PointerEvent<SVGGElement>){event.stopPropagation();onSelect(c.id);if(!c.can_move||removing)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);event.currentTarget.dataset.dragging="true";const pt=point(event);drag.current={x:pt.x,y:pt.y,start:p,latest:p,frame:0};}
 function move(event:PointerEvent<SVGGElement>){const state=drag.current;if(!state)return;event.preventDefault();const pt=point(event);state.latest=normalize({...state.start,x:state.start.x+(pt.x-state.x)/sceneSize.width,y:state.start.y+(pt.y-state.y)/sceneSize.height},c);if(!state.frame){const element=event.currentTarget;state.frame=requestAnimationFrame(()=>{element.setAttribute("transform",transform(state.latest));state.frame=0;});}}
 function end(event:PointerEvent<SVGGElement>){const state=drag.current;if(!state)return;cancelAnimationFrame(state.frame);event.currentTarget.setAttribute("transform",transform(state.latest));drag.current=null;delete event.currentTarget.dataset.dragging;onChange(state.latest);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}
 return <g transform={transform(p)} className={`${styles.layer} ${selected?styles.selected:""} ${removing?styles.leaving:""}`} role="button" tabIndex={0} aria-label={`Selecionar ${c.title}`} aria-pressed={selected} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(c.id);}const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(direction&&c.can_move){e.preventDefault();onSelect(c.id);onChange(normalize({...p,x:p.x+direction[0]*.01,y:p.y+direction[1]*.01},c));}}}>
  <g className={styles.layerContent}><image href={sceneAsset(c.image)} x={-width/2} y={-height/2} width={width} height={height} preserveAspectRatio="xMidYMid meet"/><rect className={styles.selection} x={-width/2-5} y={-height/2-5} width={width+10} height={height+10} rx={12} fill="none" vectorEffect="non-scaling-stroke"/></g>
 </g>;
});
export function BuilderScene({options,layout,selected,removing=[],onSelect,onChange}:{options:BuilderOption[];layout:Placement[];selected:string|null;removing?:string[];onSelect:(id:string)=>void;onChange:(p:Placement)=>void}){
 return <svg className={styles.scene} viewBox={`0 0 ${sceneSize.width} ${sceneSize.height}`} aria-label="Cenário da sua decoração" role="group"><image href="/images/builder-scene-v1.svg" width={sceneSize.width} height={sceneSize.height}/>{[...layout].sort((a,b)=>a.z_index-b.z_index||a.component_id.localeCompare(b.component_id)).map(p=>{const c=options.find(c=>c.id===p.component_id);return c?<Layer key={p.component_id} option={c} placement={p} selected={selected===c.id} removing={removing.includes(c.id)} onSelect={onSelect} onChange={onChange}/>:null;})}</svg>;
}
