import Link from "next/link";
import { adminOverview } from "@/lib/admin/reservations";
import { AdminSearch, ReservationCard } from "@/components/admin/ReservationParts";
import styles from "../admin.module.css";
import r from "../reservations.module.css";

export default async function AdminDashboard() {
  const overview = await adminOverview();
  const stats = overview.kind === "ok" ? [
    { label: "Festas nos próximos 7 dias", value: overview.counts.thisWeek, href: "/admin/calendario" },
    { label: "Aguardando sinal", value: overview.counts.awaiting, href: "/admin/reservas?status=awaiting_deposit" },
    { label: "Sinal pago, falta o restante", value: overview.counts.balance, href: "/admin/reservas?status=confirmed" },
    { label: "Festas agendadas", value: overview.counts.upcoming, href: "/admin/reservas" },
  ] : [];
  return <>
    <h1 className={styles.title}>Olá! 👋</h1>
    <p className={styles.description}>Encontre um pedido ou veja as próximas festas.</p>
    <AdminSearch />
    {overview.kind !== "ok" ? <p role="alert" className={styles.notice}>Não foi possível carregar o resumo. Tente novamente em instantes.</p> : <>
      <div className={r.stats}>{stats.map(s => <Link key={s.label} href={s.href} className={r.stat}><strong>{s.value}</strong><span>{s.label}</span></Link>)}</div>
      <div className={r.sectionHead}><h2>Próximas festas</h2><Link href="/admin/reservas">Ver todos</Link></div>
      {overview.next.length ? <div className={r.list}>{overview.next.map(row => <ReservationCard key={row.code} row={row} />)}</div> : <p className={styles.notice}>Nenhuma festa agendada a partir de hoje.</p>}
    </>}
  </>;
}
