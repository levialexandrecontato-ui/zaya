"use client";
import {useImperativeHandle,useRef,useState,type Ref} from "react";
import Image from "next/image";
import Link from "next/link";
import type {CommerceAdminData} from "@/lib/admin/commerce-data";
import {catalogImage} from "@/lib/catalog/images";
import {parseStockQuantity,type StockSaveResult} from "@/lib/builder/stock";
import {parseCatalogPrice} from "./ProductAddons";
import styles from "@/app/admin/admin.module.css";
type Binding={component_id:string;is_included:boolean;is_required:boolean;default_selected:boolean;price:string;can_customer_remove:boolean;alternative_slot:string;incompatible_with:string[];quantity_used:string};
export type ProductBuilderHandle={save:(product:string,base?:string[],draft?:boolean)=>Promise<void>;hasComponents:()=>boolean};
export function ProductBuilderBindings({data,productId,disabled,onStockSaved,ref}:{data:CommerceAdminData;productId?:string;disabled:boolean;onStockSaved?:(result:StockSaveResult)=>void;ref:Ref<ProductBuilderHandle>}){
 const make=(id:string):Binding=>({component_id:id,is_included:false,is_required:false,default_selected:false,can_customer_remove:true,alternative_slot:"",incompatible_with:[],price:"",quantity_used:"1"});
 const [rows,setRows]=useState<Binding[]>(()=>data.builderBindings.filter(b=>b.product_id===productId).map(b=>({...make(b.component_id),...b,quantity_used:String(b.quantity_used??1),alternative_slot:b.alternative_slot||"",price:b.price_override_cents===null?"":(b.price_override_cents/100).toFixed(2)})));
 const dirty=useRef(false);function change(next:Binding[]){dirty.current=true;setRows(next);}function patch(id:string,next:Partial<Binding>){change(rows.map(b=>b.component_id===id?{...b,...next}:b));}
 useImperativeHandle(ref,()=>({hasComponents:()=>rows.length>0,save:async(product,base,draft=false)=>{
  const initialBase=data.components.filter(c=>c.combo_id===data.products.find(p=>p.id===product)?.combo_id).map(c=>c.inventory_item_id).sort();
  if(!dirty.current&&!draft&&(base===undefined||JSON.stringify([...base].sort())===JSON.stringify(initialBase)))return;
  const bindings=rows.map((b,index)=>{const price=b.is_included?null:b.price.trim()?parseCatalogPrice(b.price):null;if(b.price.trim()&&price===null&&!b.is_included)throw new Error("Confira o preço do componente opcional.");const used=parseStockQuantity(b.quantity_used,1,100);if(used===null)throw new Error("Informe quantidade utilizada inteira entre 1 e 100.");return {component_id:b.component_id,quantity_used:used,is_included:b.is_included,is_required:b.is_required,default_selected:b.default_selected||b.is_required||b.is_included,price_override_cents:price,sort_order:index,can_customer_remove:b.is_required?false:b.can_customer_remove,alternative_slot:b.alternative_slot||null,incompatible_with:b.incompatible_with};});
  // Catalog never submits component type, capacity, resources or publication.
  const response=await fetch("/admin/api/builder",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"composition",product_id:product,draft,document:{bindings,component_resources:[],...(base?{base_resources:base}:{})}})}),result=await response.json();if(!response.ok)throw new Error(result.message||"Não foi possível salvar a composição.");onStockSaved?.(result);dirty.current=false;
 }}),[rows,onStockSaved,data.components,data.products]);
 const visible=data.visualComponents.filter(c=>c.is_active||rows.some(r=>r.component_id===c.id));
 return <details className={styles.editorGroup} open={rows.length>0}><summary>Composição</summary><section className={styles.editorSection}>
 <p>Escolha as peças e quantas unidades são usadas em uma decoração. Incluído/opcional e preço são decisões separadas do estoque.</p><Link href="/admin/componentes" target="_blank" rel="noreferrer">O estoque é gerenciado em Componentes.</Link>
 {visible.map(c=>{const row=rows.find(b=>b.component_id===c.id),stock=data.stock.find(s=>s.component_id===c.id);return <article className={styles.addonCard} key={c.id}>
 <div className={styles.compositionHeading}>{c.image_path&&<Image src={catalogImage(c.image_path)} alt="" width={72} height={72} sizes="72px"/>}<label className={styles.checkbox}><input disabled={disabled||(!c.is_active&&!row)} type="checkbox" checked={!!row} onChange={e=>change(e.target.checked?[...rows,make(c.id)]:rows.filter(b=>b.component_id!==c.id))}/>{c.title}{!c.is_active?" (inativo)":""}</label></div>
 <p>Estoque total: {stock?.controlled?`${stock.total} unidades`:"Não controlado"}</p><p>Disponível atualmente: {stock?.controlled?`${stock.available} unidades`:"Não controlado"}</p>
 {row&&<><label>Quantidade utilizada nesta decoração<input aria-label={`Quantidade utilizada de ${c.title}`} type="number" inputMode="numeric" pattern="[0-9]*" min={1} max={100} step={1} required disabled={disabled} value={row.quantity_used} onChange={e=>patch(c.id,{quantity_used:e.target.value})}/></label>
 {stock?.controlled&&Number(row.quantity_used)>Number(stock.total)&&<p className={styles.error}>O estoque total não atende a esta composição. Ajuste a quantidade ou salve como rascunho.</p>}
 <label>Tipo comercial<select aria-label={`Tipo de ${c.title}`} disabled={disabled} value={row.is_included?"included":"optional"} onChange={e=>patch(c.id,{is_included:e.target.value==="included",...(e.target.value==="included"?{default_selected:true,price:""}:{})})}><option value="included">Incluído no kit · preço base</option><option value="optional">Opcional · preço adicional</option></select></label>
 <label className={styles.checkbox}><input disabled={disabled} type="checkbox" checked={row.is_required} onChange={e=>patch(c.id,{is_required:e.target.checked,...(e.target.checked?{default_selected:true,can_customer_remove:false}:{})})}/>Obrigatório</label>
 <label className={styles.checkbox}><input disabled={disabled||row.is_required||row.is_included} type="checkbox" checked={row.default_selected||row.is_included} onChange={e=>patch(c.id,{default_selected:e.target.checked})}/>Selecionado por padrão</label>
 <label className={styles.checkbox}><input disabled={disabled||row.is_required||!c.can_remove} type="checkbox" checked={row.can_customer_remove&&!row.is_required&&c.can_remove} onChange={e=>patch(c.id,{can_customer_remove:e.target.checked})}/>Cliente pode remover</label>
 {!row.is_included&&c.inventory_kind!=="visual"&&<label>Preço adicional (R$)<input disabled={disabled} inputMode="decimal" value={row.price} placeholder={`Biblioteca: ${(c.price_cents/100).toFixed(2)}`} onChange={e=>patch(c.id,{price:e.target.value})}/></label>}
 <label>Slot alternativo<select disabled={disabled} value={row.alternative_slot} onChange={e=>patch(c.id,{alternative_slot:e.target.value})}><option value="">Sem alternativa</option>{["back","left","right","center","front","table"].map(s=><option key={s}>{s}</option>)}</select></label>
 <details><summary>Combinações incompatíveis</summary>{rows.filter(b=>b.component_id!==c.id).map(other=><label className={styles.checkbox} key={other.component_id}><input disabled={disabled} type="checkbox" checked={row.incompatible_with.includes(other.component_id)} onChange={e=>patch(c.id,{incompatible_with:e.target.checked?[...row.incompatible_with,other.component_id]:row.incompatible_with.filter(id=>id!==other.component_id)})}/>{data.visualComponents.find(o=>o.id===other.component_id)?.title}</label>)}</details>
 </>}
 </article>;})}{!visible.length&&<p>Cadastre os componentes ativos em Componentes para preparar a composição.</p>}
 </section></details>;
}
