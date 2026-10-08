"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminSections } from "@/lib/admin/navigation";
import styles from "@/app/admin/admin.module.css";

export function AdminNavigation() {
  const pathname = usePathname();
  return <nav className={styles.navigation} aria-label="Painel administrativo">
    {adminSections.map(section => {
      const href = `/admin${section.slug ? `/${section.slug}` : ""}`;
      return <Link key={href} href={href} prefetch={false} aria-current={pathname === href ? "page" : undefined}>{section.label}</Link>;
    })}
  </nav>;
}
