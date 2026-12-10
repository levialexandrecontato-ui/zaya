import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { AdminNavigation, AdminTabBar } from "./AdminNavigation";
import { logoutAdmin } from "@/app/admin/actions";
import styles from "@/app/admin/admin.module.css";

export function AdminShell({ children }: { children: React.ReactNode }) {
  return <div className={styles.shell}>
    <header className={styles.header}>
      <Link href="/admin" className={styles.brand}>Zaya Fest <span>Admin</span></Link>
      <div className={styles.headerActions}>
        <a href="/" target="_blank" rel="noopener" aria-label="Ver site"><ExternalLink size={18} aria-hidden="true" /><span>Ver site</span></a>
        <form action={logoutAdmin}><button type="submit" aria-label="Sair"><LogOut size={18} aria-hidden="true" /><span>Sair</span></button></form>
      </div>
    </header>
    <div className={styles.workspace}><aside className={styles.sidebar}><AdminNavigation /></aside><main id="conteudo" className={styles.content}>{children}</main></div>
    <AdminTabBar />
  </div>;
}
