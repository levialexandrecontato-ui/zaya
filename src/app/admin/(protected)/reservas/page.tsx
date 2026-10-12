import Link from "next/link";
import { listReservations, reservationDate, reservationStatuses } from "@/lib/admin/reservations";
import { money } from "@/lib/commerce/types";
import styles from "../../admin.module.css";
import r from "../../reservations.module.css";

export default async function Reservations({ searchParams }: { searchParams: Promise<{ code?: string | string[]; status?: string | string[]; page?: string | string[] }> }) {
  const input = await searchParams, result = await listReservations(input);
  const code = typeof input.code === "string" ? input.code : "", status = typeof input.status === "string" ? input.status : "";
  const pageLink = (page: number) => `/admin/reservas?${new URLSearchParams({ code, status, page: String(page) })}`;
  return <><p className={styles.eyebrow}>Administração</p><h1 className={styles.title}>Reservas</h1><p className={styles.description}>Consulta do histórico existente. Esta etapa não cria reservas nem cobranças.</p>
    <form className={r.filters}><label>Código público<input name="code" defaultValue={code} maxLength={80} placeholder="ZF-000001"/></label><label>Status da reserva<select name="status" defaultValue={status}><option value="">Todos</option>{Object.entries(reservationStatuses).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select></label><button className="button-primary" type="submit">Filtrar</button><Link href="/admin/reservas">Limpar filtros</Link></form>
    {result.kind !== "ok" ? <p role="alert" className={styles.notice}>{result.kind === "invalid" ? "Confira o código público e o filtro de status." : "Não foi possível consultar as reservas. Tente novamente."}</p> : <>{!result.rows.length && <p className={styles.notice}>Nenhuma reserva encontrada.</p>}<div className={r.list}>{result.rows.map(row => <article className={styles.card} key={row.code}><h2><Link href={`/admin/reservas/${encodeURIComponent(row.code)}`}>{row.code}</Link></h2><dl className={r.facts}><div><dt>Cliente</dt><dd>{row.customer}</dd></div><div><dt>WhatsApp</dt><dd>{row.phone}</dd></div><div><dt>Decoração / produto</dt><dd>{row.products}</dd></div><div><dt>Data do evento</dt><dd>{reservationDate(row.eventDate)}</dd></div><div><dt>Valor total</dt><dd>{money(row.total)}</dd></div><div><dt>Status da reserva</dt><dd>{row.status}</dd></div><div><dt>Status financeiro</dt><dd>{row.financial}</dd></div><div><dt>Criada em</dt><dd>{reservationDate(row.createdAt, true)}</dd></div></dl><Link className="button-outline" href={`/admin/reservas/${encodeURIComponent(row.code)}`}>Ver reserva</Link></article>)}</div><nav className={r.actions} aria-label="Páginas das reservas">{result.page > 1 && <Link href={pageLink(result.page - 1)}>Anterior</Link>}<span>Página {result.page}</span>{result.hasNext && <Link href={pageLink(result.page + 1)}>Próxima</Link>}</nav></>}
  </>;
}
