import { notFound,redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { getCommerceAdminData } from "@/lib/admin/commerce-data";
import { adminSections } from "@/lib/admin/navigation";
import { CommerceAdmin } from "@/components/admin/CommerceAdmin";
import styles from "../../admin.module.css";
export default async function AdminSection({ params }: { params: Promise<{ section: string }> }) {
  await requireAdmin();const { section } = await params;if(section==="estoque")redirect("/admin/componentes");const entry = adminSections.find(i => i.slug===section);if (!entry) notFound();
  const implemented = ["catalogo","calendario","configuracoes","auditoria"].includes(section);
  const data = implemented ? await getCommerceAdminData(section) : null;
  return <><p className={styles.eyebrow}>Administração</p><h1 className={styles.title}>{entry.label}</h1><p className={styles.description}>{entry.description}</p>{implemented ? data ? <CommerceAdmin section={section} data={data}/> : <p role="alert" className={styles.notice}>Não foi possível consultar os dados. Tente novamente em instantes.</p> : <section className={styles.card}><p className={styles.placeholder}>Será implementado em fase posterior</p></section>}</>;
}
