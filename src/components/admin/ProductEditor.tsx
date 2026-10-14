"use client";
import { useRef, useState, type FormEvent } from "react";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import { ProductPhotos, type ProductPhotosHandle } from "./ProductPhotos";
import { parseCatalogPrice } from "@/lib/catalog/price";
import { ProductBuilderBindings, type ProductBuilderHandle } from "./ProductBuilderBindings";
import { catalogRequest } from "./catalog-request";
import styles from "@/app/admin/admin.module.css";

export function ProductEditor({ data,initialId,onBusy,onSaved,onClose }: {
  data: CommerceAdminData;initialId?: string;onBusy:(busy:boolean)=>void;onSaved:()=>void;onClose:()=>void;
}) {
  const initial=data.products.find(p=>p.id===initialId);
  const [productId,setProductId]=useState(initialId),[saving,setSaving]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[error,setError]=useState("");
  const photos=useRef<ProductPhotosHandle>(null);
  const builder=useRef<ProductBuilderHandle>(null);
  const selected=data.components.filter(c=>c.combo_id===initial?.combo_id).map(c=>c.inventory_item_id);
  const formRef=useRef<HTMLFormElement>(null);
  const busy=saving || photoBusy;
  function photoOperation(value:boolean) {setPhotoBusy(value);onBusy(value || saving);}
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setSaving(true);onBusy(true);setError("");
    const form=new FormData(event.currentTarget),get=(name:string)=>String(form.get(name)||"");
    try {
      const submitter=event.nativeEvent instanceof SubmitEvent?event.nativeEvent.submitter:null;
      const draft=submitter instanceof HTMLButtonElement&&submitter.name==="draft"||!form.has("is_active"),base=selected;
      const rawPrice=get("price").trim(),price=rawPrice?parseCatalogPrice(rawPrice):null;
      if(rawPrice&&price===null)throw new Error("Informe um preço válido com até duas casas decimais.");
      if(!draft&&(price===null||price<=0))throw new Error("Defina o preço da locação antes de publicar esta decoração.");
      const composition=builder.current?.bindings()||[];
      if(!base.length&&!composition.length&&!draft)throw new Error("Selecione a composição antes de publicar ou salve como rascunho.");
      // Product, price, publication and composition are committed atomically.
      const result=await catalogRequest({ action:"product",id:productId||null,name:get("name"),slug:get("slug"),description:get("description"),category_id:get("category_id"),price_cents:price,sort_order:Number(get("sort_order")),is_active:!draft,is_featured:form.has("is_featured"),resources:base,composition });
      // Retain the created ID after partial failure so retry cannot create duplicate SKUs.
      setProductId(result.id);
      await photos.current?.uploadPending(result.id);
      onSaved();
    } catch(failure) {setError(failure instanceof Error ? failure.message : "Não foi possível salvar. Tente novamente.");}
    finally {setSaving(false);onBusy(false);}
  }
  return <form ref={formRef} className={`${styles.form} ${styles.productForm}`} onSubmit={save}>
    <details className={styles.editorGroup} open><summary>Informações</summary><fieldset disabled={busy} className={styles.editorSection}>
      <label>Nome<input name="name" required maxLength={200} defaultValue={initial?.name||""}/></label>
      <label>Slug<input name="slug" required aria-describedby="product-slug-help" maxLength={160} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={initial?.slug||""}/></label><small id="product-slug-help">Exemplo: festa-infantil. Alterar o slug muda o endereço público.</small>
      <label>Descrição<textarea name="description" maxLength={5000} rows={3} defaultValue={initial?.description||""}/></label>
      <label>Categoria<select aria-label="Categoria" name="category_id" required defaultValue={initial?.category_id||""}><option value="">Escolha uma categoria</option>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}{!c.is_active?" (inativa)":""}</option>)}</select></label>
      <label>Preço total da locação (R$)<input name="price" inputMode="decimal" aria-describedby="rental-price-help" defaultValue={initial?.price_cents!=null?(initial.price_cents/100).toFixed(2):""}/></label>
      <small id="rental-price-help">Preço ainda não definido? Deixe vazio e salve como rascunho. Para publicar, informe um valor maior que zero.</small>
    </fieldset></details>
    <ProductPhotos ref={photos} initial={data.images.filter(i=>i.product_id===initialId)} productId={productId} disabled={saving} onBusy={photoOperation}/>
    <ProductBuilderBindings ref={builder} data={data} productId={productId} disabled={busy}/>
    <details className={styles.editorGroup} open><summary>Status</summary><fieldset disabled={busy} className={styles.editorSection}>
      <label className={styles.checkbox}><input name="is_active" type="checkbox" defaultChecked={initial?.is_active===true}/>Publicar no catálogo</label>
      <label className={styles.checkbox}><input name="is_featured" type="checkbox" defaultChecked={initial?.is_featured===true}/>Em destaque</label>
      <label>Ordem<input type="number" name="sort_order" required min={0} max={100000} defaultValue={initial?.sort_order||0}/></label>
    </fieldset></details>
    <footer className={`${styles.editorFooter} ${styles.compositionFooter}`}>{error && <p role="alert" className={styles.error}>{error}</p>}<div><button type="button" disabled={busy} onClick={onClose}>Fechar</button><button type="submit" name="draft" disabled={busy}>Salvar como rascunho</button><button type="submit" disabled={busy}>{saving?"Salvando…":"Salvar decoração"}</button></div></footer>
  </form>;
}
