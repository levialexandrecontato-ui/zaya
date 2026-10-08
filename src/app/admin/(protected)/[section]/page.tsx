import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/access";
import { getBookingSettings, getAdminCatalog } from "@/lib/admin/data";
import { adminSections } from "@/lib/admin/navigation";
import styles from "../../admin.module.css";

export default async function AdminSection({ params }: { params: Promise<{ section: string }> }) {
  // The page and every data function authorize independently of the layout.
  await requireAdmin();
  const { section } = await params;
  const entry = adminSections.find(item => item.slug === section);
  if (!entry) notFound();
  let content: React.ReactNode = <section className={styles.card}><p className={styles.placeholder}>Será implementado em fase posterior</p></section>;
  if (section === "configuracoes") {
    const settings = await getBookingSettings();
    content = settings ? <>
      <dl className={styles.settings}>
        <div><dt>Sinal sobre o total</dt><dd>{settings.deposit_percentage}%</dd></div>
        <div><dt>Prazo do saldo antes da festa</dt><dd>{settings.balance_due_days} dias</dd></div>
        <div><dt>Prazo de cancelamento antes da festa</dt><dd>{settings.cancellation_days} dias</dd></div>
        <div><dt>Reembolso por inadimplência sobre o sinal</dt><dd>{settings.nonpayment_refund_percentage_of_deposit}%</dd></div>
        <div><dt>Retenção por inadimplência sobre o sinal</dt><dd>{settings.nonpayment_retention_percentage_of_deposit}%</dd></div>
        <div><dt>Cancelamento pelo cliente</dt><dd>{settings.customer_self_cancellation_enabled ? "Habilitado" : "Desabilitado"}</dd></div>
      </dl>
      <p className={styles.notice}>O dia limite de cancelamento é inclusive. Estas regras são copiadas para cada novo contrato, preservando reservas antigas. Fuso comercial: {settings.business_timezone}. Edição e execução das regras serão implementadas em fase posterior.</p>
    </> : <p role="alert" className={styles.notice}>Não foi possível consultar as configurações. Verifique se as migrations foram aplicadas no projeto correto.</p>;
  }
  if (section === "catalogo") {
    const catalog = await getAdminCatalog();
    content = catalog ? <div className={styles.cards}>
      <section className={styles.card}><h2>Categorias</h2>{catalog.categories.length ? <ul className={styles.list}>{catalog.categories.map(category => <li key={category.id}><span>{category.name}<small>{category.is_active ? "Ativa" : "Arquivada"}</small></span></li>)}</ul> : <p>Nenhuma categoria cadastrada no banco.</p>}</section>
      <section className={styles.card}><h2>Produtos</h2>{catalog.products.length ? <ul className={styles.list}>{catalog.products.map(product => <li key={product.id}><span>{product.name}<small>{product.is_active && !product.deleted_at ? "Ativo" : "Arquivado"}</small></span><strong>{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(product.price_cents / 100)}</strong></li>)}</ul> : <p>Nenhum produto cadastrado no banco.</p>}</section>
    </div> : <p role="alert" className={styles.notice}>Não foi possível consultar o catálogo.</p>;
  }
  return <><p className={styles.eyebrow}>Administração</p><h1 className={styles.title}>{entry.label}</h1><p className={styles.description}>{entry.description}</p>{content}</>;
}
