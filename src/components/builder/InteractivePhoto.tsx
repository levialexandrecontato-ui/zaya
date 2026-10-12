import Image from "next/image";
import {demoViewport,effectiveDemoLayout,layerGeometry,defaultScene,type DemoConfiguration} from "@/lib/builder/demo";
import type {BuilderOption,Placement} from "@/lib/builder/types";
import styles from "./photo.module.css";
export function InteractivePhoto({options,layout,configuration,scene,removing=[]}:{options:BuilderOption[];layout:Placement[];configuration:DemoConfiguration;scene?:string;removing?:string[]}){
 const viewport=demoViewport(options,configuration);
 return <div className={styles.photo} role="img" aria-label="Prévia da sua decoração"><Image src={scene||defaultScene} alt="" fill sizes="(min-width: 900px) 650px, 100vw" loading="eager" className={styles.background}/>{effectiveDemoLayout(configuration,layout.map(p=>p.component_id)).sort((a,b)=>a.z_index-b.z_index||a.component_id.localeCompare(b.component_id)).map(p=>{const c=options.find(c=>c.id===p.component_id);if(!c)return null;const g=layerGeometry(c,p,configuration,viewport);return <div key={c.id} data-component-id={c.id} className={styles.position} style={{left:`${g.left}%`,top:`${g.top}%`,width:`${g.width}%`,height:`${g.height}%`,transform:g.transform,zIndex:p.z_index}}><div className={`${styles.asset} ${removing.includes(c.id)?styles.leaving:""}`}><Image src={c.image} alt="" fill sizes="(min-width: 900px) 400px, 65vw" loading="eager" style={{objectFit:"contain"}}/></div></div>;})}</div>;
}
