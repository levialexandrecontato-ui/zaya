"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import { ProductPhotos, type ProductPhotosHandle } from "./ProductPhotos";
import { ProductAddons, parseCatalogPrice, type ProductAddonsHandle } from "./ProductAddons";
import { ProductBuilderBindings, type ProductBuilderHandle } from "./ProductBuilderBindings";
import {ProductDemo,type ProductDemoHandle} from "./ProductDemo";
import { catalogRequest } from "./catalog-request";
import styles from "@/app/admin/admin.module.css";

export function ProductEditor({ data,initialId,onBusy,onSaved,onClose }: {
  data: CommerceAdminData;initialId?: string;onBusy:(busy:boolean)=>void;onSaved:()=>void;onClose:()=>void;
}) {
  const initial=data.products.find(p=>p.id===initialId);
  const [productId,setProductId]=useState(initialId),[saving,setSaving]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[error,setError]=useState("");
  const photos=useRef<ProductPhotosHandle>(null),addons=useRef<ProductAddonsHandle>(null);
  const builder=useRef<ProductBuilderHandle>(null);
  const demo=useRef<ProductDemoHandle>(null);
  const selected=data.components.filter(c=>c.combo_id===initial?.combo_id).map(c=>c.inventory_item_id);
  const formRef=useRef<HTMLFormElement>(null);
  const busy=saving || photoBusy;
  function photoOperation(value:boolean) {setPhotoBusy(value);onBusy(value || saving);}
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setSaving(true);onBusy(true);setError("");
    const form=new FormData(event.currentTarget),get=(name:string)=>String(form.get(name)||"");
    try {
      const price=parseCatalogPrice(get("price"));if (price===null) throw new Error("Informe um preço válido com até duas casas decimais.");
      const submitter=event.nativeEvent instanceof SubmitEvent?event.nativeEvent.submitter:null;
      const draft=submitter instanceof HTMLButtonElement&&submitter.name==="draft"||!form.has("is_active"),base=form.getAll("resources").map(String);
      if (!base.length&&!builder.current?.hasComponents()&&!draft) throw new Error("Selecione uma peça real de estoque ou salve como rascunho.");
      if(productId)await builder.current?.save(productId,base,draft);
      const result=await catalogRequest({ action:"product",id:productId||null,name:get("name"),slug:get("slug"),description:get("description"),category_id:get("category_id"),price_cents:price,sort_order:Number(get("sort_order")),is_active:!draft&&(!builder.current?.hasComponents()||!!productId),is_featured:form.has("is_featured"),resources:base });
      // Retain the created ID after partial failure so retry cannot create duplicate SKUs.
      setProductId(result.id);
      await photos.current?.uploadPending(result.id);
      await addons.current?.save(result.id);
      if(!productId)await builder.current?.save(result.id,base,draft);
      await demo.current?.save(result.id);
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
      <label>Preço total da locação (R$)<input name="price" inputMode="decimal" required defaultValue={initial?(initial.price_cents/100).toFixed(2):""}/></label>
    </fieldset></details>
    <ProductPhotos ref={photos} initial={data.images.filter(i=>i.product_id===initialId)} productId={productId} disabled={saving} onBusy={photoOperation}/>
    <ProductDemo ref={demo} data={data} productId={productId} disabled={busy} onBusy={photoOperation} ensureBindings={async id=>{const base=formRef.current?new FormData(formRef.current).getAll("resources").map(String):undefined;await builder.current?.save(id,base);}}><ProductBuilderBindings ref={builder} data={data} productId={productId} disabled={busy} onStockSaved={result=>demo.current?.stockSaved(result)}/></ProductDemo>
    <details className={styles.editorGroup}><summary>Disponibilidade</summary><fieldset disabled={busy} className={styles.editorSection}><legend>Itens de estoque usados por este kit</legend>
      <p>Peças obrigatórias sem componente visual. Os itens incluídos da composição já representam suas próprias unidades; opcionais são considerados apenas quando selecionados.</p>
      {data.inventory.filter(i=>i.is_active&&i.resource_kind!=="aggregate" || selected.includes(i.id)).map(i=><label className={styles.checkbox} key={i.id}><input disabled={!i.is_active||i.resource_kind==="aggregate"} name="resources" value={i.id} type="checkbox" defaultChecked={selected.includes(i.id)&&i.is_active&&i.resource_kind!=="aggregate"}/>{i.name} · {i.internal_code}{!i.is_active?" (inativo)":""}{i.resource_kind==="aggregate"?" (legado agregado · não alugável)":""}</label>)}
      {!data.inventory.some(i=>i.is_active) && <p>Cadastre os recursos em <Link href="/admin/estoque">Estoque</Link> primeiro.</p>}
    </fieldset></details>
    <ProductAddons ref={addons} data={data} productId={productId} disabled={busy}/>
    <details className={styles.editorGroup}><summary>Exibição</summary><fieldset disabled={busy} className={styles.editorSection}>
      <label className={styles.checkbox}><input name="is_active" type="checkbox" defaultChecked={initial?.is_active!==false}/>Ativo no catálogo</label>
      <label className={styles.checkbox}><input name="is_featured" type="checkbox" defaultChecked={initial?.is_featured===true}/>Em destaque</label>
      <label>Ordem<input type="number" name="sort_order" required min={0} max={100000} defaultValue={initial?.sort_order||0}/></label>
    </fieldset></details>
    <footer className={`${styles.editorFooter} ${styles.compositionFooter}`}>{error && <p role="alert" className={styles.error}>{error}</p>}<div><button type="button" disabled={busy} onClick={onClose}>Fechar</button><button type="submit" name="draft" disabled={busy}>Salvar como rascunho</button><button type="submit" disabled={busy}>{saving?"Salvando…":"Salvar decoração"}</button></div></footer>
  </form>;
}
