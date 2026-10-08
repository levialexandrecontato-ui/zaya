import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin/access";
import { loginAdmin } from "../actions";
import styles from "../admin.module.css";

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ erro?: string; senha?: string }> }) {
  const access = await getAdminAccess();
  if (access.status === "allowed") redirect("/admin");
  const { erro, senha } = await searchParams;
  const configured = access.status !== "unconfigured";
  return <main id="conteudo" className={styles.loginPage}><div className={styles.loginCard}>
    <p className={styles.eyebrow}>Zaya Fest · Administração</p><h1 className={styles.title}>Acesso administrativo</h1>
    <p className={styles.description}>Entre com a conta autorizada para administrar a Zaya Fest.</p>
    {configured ? <>
      {senha === "alterada" ? <p role="status" className={styles.notice}>Senha alterada com sucesso. Entre novamente.</p> : null}
      {erro === "acesso" ? <p role="alert" className={styles.error}>Não foi possível autorizar o acesso. Verifique suas credenciais e a permissão administrativa.</p> : null}
      {access.status === "unavailable" ? <p role="alert" className={styles.error}>O acesso está indisponível no momento. Tente novamente mais tarde.</p> : null}
      <form action={loginAdmin} className={styles.form}>
        <label htmlFor="admin-email">E-mail<input id="admin-email" name="email" type="email" autoComplete="username" required maxLength={254} /></label>
        <label htmlFor="admin-password">Senha<input id="admin-password" name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
        <button type="submit">Entrar</button>
      </form>
      <Link href="/admin/reset-password" className={styles.backLink} prefetch={false}>Esqueci minha senha</Link>
    </> : <p className={styles.notice}>O acesso administrativo aguarda a configuração do projeto Supabase exclusivo da Zaya Fest.</p>}
    <Link href="/" className={styles.backLink}>Voltar ao site</Link>
  </div></main>;
}
