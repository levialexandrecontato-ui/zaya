"use client";
import { useImperativeHandle, useState, type Ref } from "react";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import { money } from "@/lib/commerce/types";
import { catalogRequest } from "./catalog-request";
import styles from "@/app/admin/admin.module.css";

type Addon = { key: string;id?: string;addon_product_id: string;price: string;is_active: boolean };
export type ProductAddonsHandle = { save: (product: string) => Promise<void> };
export function ProductAddons({ data, productId, disabled, ref }: {data: CommerceAdminData;productId?: string;disabled: boolean;ref: Ref<ProductAddonsHandle>}) {
  const [rows,setRows] = useState<Addon[]>(() => data.addons.filter(a => a.product_id===productId).map(a => ({ key:a.id,id:a.id,addon_product_id:a.addon_product_id,price:a.price_override_cents===null ? "" : (a.price_override_cents/100).toFixed(2),is_active:a.is_active })));
  const [removed,setRemoved] = useState<string[]>([]);
  const [initialOpen] = useState(rows.length > 0);
  const options = data.products.filter(p => p.id!==productId && data.components.some(c => c.combo_id===p.combo_id));
  const update = (key: string,fields: Partial<Addon>) => setRows(current => current.map(row => row.key===key ? {...row,...fields} : row));
  useImperativeHandle(ref,() => ({ save: async product => {
    for (const id of removed) {
      await catalogRequest({ action:"archive_addon",id,product_id:product });setRemoved(current => current.filter(value => value!==id));
    }
    for (let index=0;index<rows.length;index++) {
      const row=rows[index];
      if (!row.addon_product_id || row.addon_product_id===product) throw new Error("Escolha um produto diferente para cada adicional.");
      const cents = row.price.trim() ? parseCatalogPrice(row.price) : null;
      if (row.price.trim() && cents===null) throw new Error("Informe um preço válido para o adicional.");
      const result = await catalogRequest({ action:"addon",id:row.id || null,product_id:product,addon_product_id:row.addon_product_id,price_override_cents:cents,is_active:row.is_active,sort_order:index });
      update(row.key,{ id:result.addon.id });
    }
  } }),[rows,removed]);
  return <details className={styles.editorGroup} open={initialOpen}><summary id="product-addons-title">Adicionais disponíveis</summary><section className={styles.editorSection} aria-labelledby="product-addons-title">
    <p>Selecione opções extras que o cliente poderá adicionar à locação.</p>
    <p className={styles.fieldHelp}>Cada opção deve ser cadastrada como um produto com seus próprios itens de estoque. A seleção de extras no site será liberada em uma etapa futura.</p>
    {rows.map((row,index) => <article className={styles.addonCard} key={row.key}>
      <label>Adicional {index+1}<select aria-label={`Adicional ${index+1}`} required disabled={disabled || !!row.id} value={row.addon_product_id} onChange={event => update(row.key,{addon_product_id:event.target.value})}><option value="">Escolha um produto</option>{options.filter(p => p.id===row.addon_product_id || !rows.some(r => r.addon_product_id===p.id)).map(p => <option key={p.id} value={p.id}>{p.name} · {p.price_cents===null?"Preço ainda não definido":money(p.price_cents)}{!p.is_active ? " (inativo)" : ""}</option>)}</select></label>
      {row.addon_product_id && <p className={styles.fieldHelp}>Itens do adicional: {data.components.filter(c => c.combo_id===data.products.find(p => p.id===row.addon_product_id)?.combo_id).map(c => data.inventory.find(i => i.id===c.inventory_item_id)?.name).filter(Boolean).join(", ")}</p>}
      <label>Preço específico do adicional (R$)<input inputMode="decimal" maxLength={14} disabled={disabled} value={row.price} onChange={event => update(row.key,{price:event.target.value})} placeholder="Usar preço do produto"/></label>
      <label className={styles.checkbox}><input type="checkbox" disabled={disabled} checked={row.is_active} onChange={event => update(row.key,{is_active:event.target.checked})}/>Adicional ativo</label>
      <div className={styles.photoMove}><button type="button" disabled={disabled || index===0} aria-label={`Mover adicional ${index+1} para antes`} onClick={() => setRows(current => {const next=[...current];[next[index-1],next[index]]=[next[index],next[index-1]];return next;})}>↑ Antes</button><button type="button" disabled={disabled || index===rows.length-1} aria-label={`Mover adicional ${index+1} para depois`} onClick={() => setRows(current => {const next=[...current];[next[index+1],next[index]]=[next[index],next[index+1]];return next;})}>↓ Depois</button></div>
      <button type="button" disabled={disabled} onClick={() => {if (row.id) setRemoved(current => [...current,row.id!]);setRows(current => current.filter(r => r.key!==row.key));}}>Remover adicional {index+1}</button>
    </article>)}
    <button type="button" disabled={disabled || rows.length>=options.length} onClick={() => setRows(current => [...current,{ key:crypto.randomUUID(),addon_product_id:"",price:"",is_active:true }])}>Adicionar opção extra</button>
    {!options.length && <p>Cadastre outro produto com composição de estoque para oferecer como adicional.</p>}
  </section></details>;
}
export function parseCatalogPrice(value: string) {
  const price=value.replace(",",".").trim();if (!/^\d{1,10}(\.\d{1,2})?$/.test(price)) return null;
  const [whole,fraction=""]=price.split(".");return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
