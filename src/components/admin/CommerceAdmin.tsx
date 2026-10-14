"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Dialog } from "@/components/Dialog";
import { CalendarAdmin } from "./CalendarAdmin";
import { ProductEditor } from "./ProductEditor";
import { NotificationSettings } from "./NotificationSettings";
import { catalogImage } from "@/lib/catalog/images";
import { money } from "@/lib/commerce/types";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import styles from "@/app/admin/admin.module.css";

type Kind = "category" | "product" | "block";
type RecordValues = Record<string,string | number | boolean | null>;
const period = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR",{ timeZone: "America/Sao_Paulo",dateStyle: "short",timeStyle: "short" }) : "Período não definido";
export function CommerceAdmin({ section,data }: { section: string;data: CommerceAdminData }) {
  const router = useRouter();const [editor,setEditor] = useState<{ kind: Kind;record: RecordValues;key:string }>({ kind: "category",record: {},key:"initial" });const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);const [message,setMessage] = useState("");const [failure,setFailure] = useState(false);
  function edit(kind: Kind,record: RecordValues = {}) {setEditor({ kind,record,key:crypto.randomUUID() });setMessage("");setFailure(false);setOpen(true);}
  async function request(body: object) {
    const response = await fetch("/admin/api/commerce",{ method: "POST",headers: { "Content-Type": "application/json" },body: JSON.stringify(body) });const result = await response.json();if (!response.ok) throw new Error(result.message);return result;
  }
  async function operate(body: object) {setBusy(true);setMessage("");try {const result = await request(body);setMessage(result.message);setFailure(false);router.refresh();} catch(error) {setMessage(error instanceof Error ? error.message : "Tente novamente.");setFailure(true);} finally {setBusy(false);} }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setMessage("");const form = new FormData(event.currentTarget);const get = (name: string) => String(form.get(name) || "");
    const body: Record<string,unknown> = { action: editor.kind,id: editor.record.id || null };
    if (editor.kind==="category" || editor.kind==="product") Object.assign(body,{ name: get("name"),slug: get("slug"),description: get("description"),sort_order: Number(get("sort_order")),is_active: form.has("is_active") });
    if (editor.kind==="product") {
      const price = get("price").replace(",",".");if (!/^\d{1,10}(\.\d{1,2})?$/.test(price)) {setMessage("Informe um preço válido com até duas casas decimais.");setFailure(true);setBusy(false);return;}
      const [whole,fraction=""] = price.split(".");Object.assign(body,{ category_id: get("category_id"),price_cents: Number(whole)*100+Number(fraction.padEnd(2,"0")),is_featured: form.has("is_featured"),resources: form.getAll("resources") });
    }
    if (editor.kind==="block") Object.assign(body,{ inventory_item_id: get("inventory_item_id"),reason: get("reason"),start_at: `${get("start_at")}:00-03:00`,end_at: `${get("end_at")}:00-03:00` });
    try {const result = await request(body);setMessage(result.message);setFailure(false);setOpen(false);router.refresh();} catch(error) {setMessage(error instanceof Error ? error.message : "Não foi possível salvar.");setFailure(true);} finally {setBusy(false);}
  }
  async function upload(file: File | undefined) {
    if (!file || !editor.record.id) return;setBusy(true);setMessage("");const body = new FormData();body.set("file",file);body.set("id",String(editor.record.id));body.set("target",editor.kind);body.set("alt",String(editor.record.name));
    try {const response = await fetch("/admin/api/catalog-image",{ method: "POST",body });const result = await response.json();if (!response.ok) throw new Error(result.message);setMessage(result.message);setFailure(false);router.refresh();} catch(error) {setMessage(error instanceof Error ? error.message : "Não foi possível enviar.");setFailure(true);} finally {setBusy(false);}
  }
  const value = (name: string,fallback: string | number = "") => String(editor.record[name] ?? fallback);
  const feedback = message && <p role={failure ? "alert" : "status"} className={failure ? styles.error : styles.notice}>{message}</p>;
  const nameFields = <><label>Nome<input name="name" required maxLength={200} defaultValue={value("name")}/></label><label>Slug<input name="slug" aria-describedby="catalog-slug-help" required maxLength={160} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={value("slug")}/></label><small id="catalog-slug-help">Exemplo: festa-infantil. Alterar o slug muda o endereço público.</small><label>Descrição<textarea name="description" maxLength={5000} rows={4} defaultValue={value("description")}/></label><label>Ordem<input name="sort_order" type="number" required min={0} max={100000} defaultValue={value("sort_order",0)}/></label><label className={styles.checkbox}><input name="is_active" type="checkbox" defaultChecked={editor.record.is_active !== false}/>Ativo no catálogo</label></>;

  return <>{feedback}
    {section==="configuracoes" && <NotificationSettings enabled={data.settings.admin_notification_enabled} phone1={data.settings.admin_notification_phone_1} phone2={data.settings.admin_notification_phone_2}/>}
    {section==="catalogo" && <><div className={styles.toolbar}><button className="button-primary" onClick={() => edit("product")}>Nova decoração</button><button className="button-outline" onClick={() => edit("category")}>Nova categoria</button></div><h2>Categorias</h2><div className={styles.cards}>{data.categories.map(c => <article key={c.id} className={styles.card}><h3>{c.name}</h3><p>{c.is_active ? "Ativa" : "Inativa"} · Ordem {c.sort_order}</p><button className="button-outline" onClick={() => edit("category",c)}>Editar categoria</button></article>)}</div><h2 className={styles.subheading}>Decorações</h2><div className={styles.cards}>{data.products.map(p => <article key={p.id} className={styles.card}><h3>{p.name}</h3><p>{p.price_cents===null?"Preço ainda não definido":money(p.price_cents)} · {p.is_active ? "Publicada" : "Rascunho"}{p.is_featured ? " · Destaque" : ""}</p><p>{data.categories.find(c => c.id===p.category_id)?.name}</p><button className="button-outline" onClick={() => edit("product",p)}>Editar decoração</button></article>)}</div>{!data.products.length && <p className={styles.notice}>Cadastre as peças em Componentes e escolha a composição de cada decoração.</p>}</>}
    {section==="calendario" && <CalendarAdmin data={data} busy={busy} createBlock={() => edit("block")} releaseBlock={id => void operate({ action: "release_block",id })}/>}
    {section==="configuracoes" && <section className={styles.card}><h2>Retirada e devolução</h2><p>Defina o período operacional antes de liberar locações. Os dias são relativos à data da festa: -1 significa o dia anterior, 0 o mesmo dia, 1 o dia seguinte.</p><form className={styles.form} onSubmit={event => {event.preventDefault();const f = new FormData(event.currentTarget);void operate({ action: "settings",pickup_day_offset: Number(f.get("pickup_day_offset")),pickup_time: f.get("pickup_time"),return_day_offset: Number(f.get("return_day_offset")),return_time: f.get("return_time") });}}><label>Dia da retirada<input required type="number" name="pickup_day_offset" min={-30} max={0} defaultValue={data.settings.pickup_day_offset ?? ""}/></label><label>Horário da retirada<input required type="time" name="pickup_time" defaultValue={data.settings.pickup_time?.slice(0,5) || ""}/></label><label>Dia da devolução<input required type="number" name="return_day_offset" min={0} max={30} defaultValue={data.settings.return_day_offset ?? ""}/></label><label>Horário da devolução<input required type="time" name="return_time" defaultValue={data.settings.return_time?.slice(0,5) || ""}/></label><button disabled={busy}>Salvar período operacional</button></form><p className={styles.notice}>Sinal informativo: {data.settings.deposit_percentage}%. As regras financeiras da Fase 1 foram preservadas.</p></section>}
    {section==="auditoria" && <ul className={styles.list}>{data.audit.map(a => <li key={a.id}><span>{a.entity_type} · {a.action}<small>{period(a.created_at)}</small><small>{a.entity_id}</small></span></li>)}</ul>}
    <Dialog open={open} onClose={() => {if (!busy) setOpen(false);}} title={editor.kind==="category" ? "Categoria" : editor.kind==="product" ? "Decoração" : "Bloquear período"} className="admin-editor">
      {editor.kind==="product" ? <ProductEditor key={editor.key} data={data} initialId={editor.record.id ? String(editor.record.id) : undefined} onBusy={setBusy} onClose={() => {setOpen(false);router.refresh();}} onSaved={() => {setMessage("Decoração salva.");setFailure(false);setOpen(false);router.refresh();}}/> : <form key={editor.key} className={styles.form} onSubmit={save}>
        {editor.kind==="category" && nameFields}
        {editor.kind==="block" && <><label>Recurso<select aria-label="Recurso" name="inventory_item_id" required><option value="">Escolha o recurso</option>{data.inventory.filter(i=>i.is_active&&i.resource_kind!=="aggregate").map(i => <option value={i.id} key={i.id}>{i.name}</option>)}</select></label><label>Início (horário de Jacareí)<input type="datetime-local" name="start_at" required/></label><label>Fim (horário de Jacareí)<input type="datetime-local" name="end_at" required/></label><label>Motivo<textarea name="reason" required maxLength={500}/></label></>}
        {feedback}<button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
      </form>}
      {editor.record.id && editor.kind==="category" && <section className={styles.imageEditor}><h3>Imagem da categoria</h3><label>Adicionar foto (até 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={e => {void upload(e.target.files?.[0]);e.target.value="";}}/></label>{data.categories.find(c => c.id===editor.record.id)?.image_path && <Image src={catalogImage(String(data.categories.find(c => c.id===editor.record.id)?.image_path))} alt={value("name")} width={180} height={130}/>}</section>}
    </Dialog>
  </>;
}
