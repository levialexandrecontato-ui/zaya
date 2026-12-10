"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Boxes, CalendarDays, MessageSquareHeart, ClipboardList, ExternalLink, House, LayoutGrid, LogOut, Menu, ScrollText, Settings, X } from "lucide-react";
import { adminHref, adminSections } from "@/lib/admin/navigation";
import { logoutAdmin } from "@/app/admin/actions";
import styles from "@/app/admin/admin.module.css";

const icons: Record<string, typeof House> = { "": House, reservas: ClipboardList, calendario: CalendarDays, catalogo: LayoutGrid, componentes: Boxes, avaliacoes: MessageSquareHeart, configuracoes: Settings, auditoria: ScrollText };
const current = (pathname: string, slug: string) => slug ? pathname === adminHref(slug) || pathname.startsWith(`${adminHref(slug)}/`) : pathname === "/admin";
const visible = adminSections.filter(s => s.place !== "hidden");

/** Barra lateral no computador. */
export function AdminNavigation() {
  const pathname = usePathname();
  return <nav className={styles.navigation} aria-label="Painel administrativo">
    {visible.map(section => { const Icon = icons[section.slug] ?? House; return <Link key={section.slug} href={adminHref(section.slug)} prefetch={false} aria-current={current(pathname, section.slug) ? "page" : undefined}><Icon size={19} aria-hidden="true" />{section.label}</Link>; })}
  </nav>;
}

/** Barra inferior no celular, com "Mais" para as seções menos usadas. */
export function AdminTabBar() {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const extra = visible.filter(s => s.place === "more");
  const extraActive = extra.some(s => current(pathname, s.slug));
  return <>
    <nav className={styles.tabBar} aria-label="Painel administrativo">
      {visible.filter(s => s.place === "main").map(section => { const Icon = icons[section.slug] ?? House; return <Link key={section.slug} href={adminHref(section.slug)} prefetch={false} onClick={() => setMore(false)} aria-current={current(pathname, section.slug) ? "page" : undefined}><Icon size={22} aria-hidden="true" /><span>{section.label}</span></Link>; })}
      <button type="button" aria-expanded={more} aria-current={extraActive ? "page" : undefined} onClick={() => setMore(v => !v)}><Menu size={22} aria-hidden="true" /><span>Mais</span></button>
    </nav>
    {more && <div className={styles.moreLayer} onClick={() => setMore(false)}>
      <div className={styles.moreSheet} role="dialog" aria-label="Mais opções" onClick={e => e.stopPropagation()}>
        <div className={styles.moreHead}><strong>Mais opções</strong><button type="button" aria-label="Fechar" onClick={() => setMore(false)}><X size={20} /></button></div>
        {extra.map(section => { const Icon = icons[section.slug] ?? House; return <Link key={section.slug} href={adminHref(section.slug)} prefetch={false} onClick={() => setMore(false)} aria-current={current(pathname, section.slug) ? "page" : undefined}><Icon size={20} aria-hidden="true" /><span><b>{section.label}</b><small>{section.description}</small></span></Link>; })}
        <a href="/" target="_blank" rel="noopener"><ExternalLink size={20} aria-hidden="true" /><span><b>Ver site</b><small>Abre a loja em outra aba.</small></span></a>
        <form action={logoutAdmin}><button type="submit"><LogOut size={20} aria-hidden="true" /><span><b>Sair</b><small>Encerra o acesso neste aparelho.</small></span></button></form>
      </div>
    </div>}
  </>;
}
