import Link from "next/link";
import { AdminNavigation } from "./AdminNavigation";
import { logoutAdmin } from "@/app/admin/actions";
import styles from "@/app/admin/admin.module.css";

export function AdminShell({ children }: { children: React.ReactNode }) {
  return <div className={styles.shell}>
    <header className={styles.header}>
      <Link href="/admin" className={styles.brand}>Zaya Fest <span>Admin</span></Link>
      <div className={styles.headerActions}><Link href="/">Ver site</Link><form action={logoutAdmin}><button type="submit">Sair</button></form></div>
    </header>
    <div className={styles.workspace}><aside className={styles.sidebar}><AdminNavigation /></aside><main id="conteudo" className={styles.content}>{children}</main></div>
  </div>;
}
