import { requireAdmin } from "@/lib/admin/access";
import styles from "../admin.module.css";

export default async function AdminDashboard() {
  await requireAdmin();
  return <>
    <p className={styles.eyebrow}>Fundação · Fase 1</p><h1 className={styles.title}>Dashboard</h1>
    <p className={styles.description}>A base administrativa está preparada. As operações serão disponibilizadas nas próximas fases.</p>
    <div className={styles.cards}>
      <section className={styles.card}><h2>Regras comerciais</h2><p>Consulte em Configurações os percentuais e prazos definidos no banco.</p></section>
      <section className={styles.card}><h2>Catálogo</h2><p>Consulte as categorias e os produtos cadastrados no banco. A Home mantém seu catálogo visual aprovado.</p></section>
      <section className={styles.card}><h2>Operações</h2><p className={styles.placeholder}>Será implementado em fase posterior</p></section>
    </div>
  </>;
}
