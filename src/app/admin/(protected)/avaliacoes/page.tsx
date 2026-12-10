import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/admin/access";
import { createTestimonial, deleteTestimonial, toggleTestimonial } from "../../testimonials-actions";
import styles from "../../admin.module.css";

type Row = { id: string; customer_name: string; body: string; is_published: boolean };

export default async function Testimonials() {
  const db = (await requireAdmin()) as unknown as SupabaseClient;
  const { data, error } = await db.from("testimonials").select("id,customer_name,body,is_published").order("sort_order").order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as Row[];
  return <>
    <h1 className={styles.title}>Avaliações</h1>
    <p className={styles.description}>Depoimentos de clientes. Só os publicados aparecem no site, na seção “Quem alugou, amou”.</p>
    <section className={styles.card}><h2>Nova avaliação</h2>
      <form action={createTestimonial} className={styles.form}>
        <label>Nome do cliente<input name="customer_name" required minLength={2} maxLength={80} placeholder="Ex.: Flávia" /></label>
        <label>O que a pessoa disse<textarea name="body" required minLength={5} maxLength={600} rows={3} placeholder="Ex.: Ficou muito lindo, eu amei!" /></label>
        <label className={styles.checkbox}><input type="checkbox" name="is_published" defaultChecked />Publicar no site</label>
        <button type="submit">Salvar avaliação</button>
      </form>
    </section>
    {error ? <p role="alert" className={styles.notice}>Não foi possível carregar as avaliações.</p> : <ul className={styles.list} style={{ marginTop: 16 }}>{rows.map(row => <li key={row.id}>
      <span><strong>{row.customer_name}</strong><small>“{row.body}”</small><small>{row.is_published ? "✅ Publicada no site" : "Oculta"}</small></span>
      <span style={{ display: "flex", gap: 8 }}>
        <form action={toggleTestimonial}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="publish" value={row.is_published ? "0" : "1"} /><button className="button-outline" type="submit">{row.is_published ? "Ocultar" : "Publicar"}</button></form>
        <form action={deleteTestimonial}><input type="hidden" name="id" value={row.id} /><button className="button-outline" type="submit">Excluir</button></form>
      </span>
    </li>)}</ul>}
    {!error && !rows.length && <p className={styles.notice}>Nenhuma avaliação cadastrada ainda.</p>}
  </>;
}
