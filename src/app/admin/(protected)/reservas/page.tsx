import Link from "next/link";
import { listReservations } from "@/lib/admin/reservations";
import { AdminSearch, ReservationCard } from "@/components/admin/ReservationParts";
import styles from "../../admin.module.css";
import r from "../../reservations.module.css";

const filters = [["", "Todos"], ["awaiting_deposit", "Aguardando sinal"], ["confirmed", "Sinal pago"], ["balance_pending", "Falta o restante"], ["fully_paid", "Pagos"], ["completed", "Concluídos"], ["cancelled", "Cancelados"]] as const;

export default async function Reservations({ searchParams }: { searchParams: Promise<{ q?: string | string[]; code?: string | string[]; status?: string | string[]; page?: string | string[] }> }) {
  const input = await searchParams;
  let result: Awaited<ReturnType<typeof listReservations>>;
  try { result = await listReservations(input); } catch { result = { kind: "unavailable" }; }
  const q = typeof input.q === "string" ? input.q : typeof input.code === "string" ? input.code : "", status = typeof input.status === "string" ? input.status : "";
  const link = (next: { status?: string; page?: number }) => { const params = new URLSearchParams(); if (q) params.set("q", q); const s = next.status ?? status; if (s) params.set("status", s); if (next.page && next.page > 1) params.set("page", String(next.page)); const text = params.toString(); return `/admin/reservas${text ? `?${text}` : ""}`; };
  return <>
    <h1 className={styles.title}>Pedidos</h1>
    <AdminSearch value={q} status={status} />
    <nav className={r.chips} aria-label="Filtrar por situação">{filters.map(([value, label]) => <Link key={value} href={link({ status: value })} aria-current={status === value ? "true" : undefined}>{label}</Link>)}</nav>
    {q && <p className={r.searching}>Resultados para <strong>“{q}”</strong> · <Link href={status ? `/admin/reservas?status=${status}` : "/admin/reservas"}>limpar busca</Link></p>}
    {result.kind !== "ok" ? <p role="alert" className={styles.notice}>{result.kind === "invalid" ? "Não entendi a busca. Digite o número do pedido (ex.: 19 ou ZF-000019), o CPF, o telefone ou o nome do cliente." : "Não foi possível consultar os pedidos. Tente novamente."}</p> : <>
      {!result.rows.length ? <p className={styles.notice}>Nenhum pedido encontrado{q ? " para essa busca" : ""}.</p> : <div className={r.list}>{result.rows.map(row => <ReservationCard key={row.code} row={row} />)}</div>}
      {(result.page > 1 || result.hasNext) && <nav className={r.pager} aria-label="Páginas">{result.page > 1 ? <Link href={link({ page: result.page - 1 })}>← Anterior</Link> : <span />}<span>Página {result.page}</span>{result.hasNext ? <Link href={link({ page: result.page + 1 })}>Próxima →</Link> : <span />}</nav>}
    </>}
  </>;
}
