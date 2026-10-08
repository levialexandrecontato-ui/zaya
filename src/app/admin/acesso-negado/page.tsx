import Link from "next/link";
import styles from "../admin.module.css";

export default function AccessDenied() {
  return <main id="conteudo" className={styles.loginPage}><div className={styles.loginCard}>
    <p className={styles.eyebrow}>Zaya Fest · Administração</p><h1 className={styles.title}>Acesso não autorizado</h1>
    <p className={styles.description}>Esta conta não possui permissão administrativa.</p>
    <Link href="/admin/login" className={styles.backLink}>Usar outra conta</Link><br /><Link href="/" className={styles.backLink}>Voltar ao site</Link>
  </div></main>;
}
