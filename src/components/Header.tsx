"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, House, PartyPopper, Search, ShoppingBag, UserRound } from "lucide-react";
import Image from "next/image";
import { DateSelector } from "./DateSelector";
import { Dialog } from "./Dialog";
import type { Product } from "@/types/catalog";
import { useCart } from "./CartProvider";
import Link from "next/link";
import { lockBodyScroll } from "@/lib/body-scroll";

const navigation = [
  ["Início", "/#inicio"], ["Decorações", "/#decoracoes"], ["Como funciona", "/#como-funciona"], ["Sobre", "/#sobre"], ["Contato", "/#contato"], ["Minha conta", "/minha-conta"],
];

export function MobileMenu({ close, go }: { close: () => void; go?: (href: string) => boolean }) {
  return <nav id="mobile-navigation" className="mobile-menu" aria-label="Menu principal mobile">
    {navigation.map(([name, href], index) => <a href={href} key={href} style={{ "--link-index": index } as CSSProperties} onClick={event => { if (go?.(href)) event.preventDefault(); else close(); }}>{name}<ArrowRight size={20} /></a>)}
  </nav>;
}

export function Header({ products = [], dock = false }: { products?: Product[]; dock?: boolean }) {
  const cart = useCart();
  const [menu, setMenu] = useState(false);
  const [menuPresent, setMenuPresent] = useState(false);
  const [search, setSearch] = useState(false);
  const [reservation, setReservation] = useState(false);
  const [query, setQuery] = useState("");
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeMenu = useCallback(() => {
    setMenu(false);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setMenuPresent(false);
      menuButton.current?.focus({ preventScroll: true });
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
  }, []);
  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenuPresent(true);
    setMenu(true);
  };
  useEffect(() => {
    if (!menuPresent) return;
    const releaseScroll = lockBodyScroll();
    const background = [...document.querySelectorAll<HTMLElement>("main, .site-footer")];
    const inertStates = background.map(element => element.inert);
    background.forEach(element => { element.inert = true; });
    function keydown(event: KeyboardEvent) {
      // Native dialogs own keyboard/focus while the menu's exit finishes.
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") { event.preventDefault(); closeMenu(); }
      if (event.key !== "Tab") return;
      const elements = [...(header.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)") ?? [])].filter(element => element.getClientRects().length && !element.closest("[inert], dialog:not([open])"));
      const first = elements[0]; const last = elements.at(-1);
      if (!header.current?.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener("keydown", keydown);
    const desktop = window.matchMedia("(min-width: 1024px)");
    const resize = () => { if (desktop.matches) closeMenu(); };
    desktop.addEventListener("change", resize);
    return () => {
      releaseScroll();
      background.forEach((element, index) => { element.inert = inertStates[index]; });
      document.removeEventListener("keydown", keydown);
      desktop.removeEventListener("change", resize);
    };
  }, [menuPresent, closeMenu]);
  useEffect(() => {
    if (menu) header.current?.querySelector<HTMLElement>(".mobile-menu a")?.focus({ preventScroll: true });
  }, [menu]);
  // Na página inicial o logo grande do hero já aparece: o do cabeçalho só surge
  // quando o hero logo sai da tela (o CSS esconde enquanto data-past-hero não existe).
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    const heroLogo = document.querySelector(".hero .hero-logo");
    if (!heroLogo || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setPastHero(!entry.isIntersecting || entry.intersectionRatio < .2), { rootMargin: `-${header.current?.offsetHeight ?? 68}px 0px 0px 0px`, threshold: [0, .2, .4] });
    observer.observe(heroLogo);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); if (actionTimer.current) clearTimeout(actionTimer.current); }, []);
  const menuAction = (action: () => void) => {
    closeMenu();
    if (actionTimer.current) clearTimeout(actionTimer.current);
    actionTimer.current = setTimeout(action, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
  };
  // Com o menu aberto a página fica travada; ao tocar num atalho da própria
  // página, fecha o menu primeiro e só depois rola até a seção.
  const go = (href: string) => {
    const hash = href.startsWith("/#") ? href.slice(2) : "";
    const target = hash && window.location.pathname === "/" ? document.getElementById(hash) : null;
    if (!target) return false;
    menuAction(() => { target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); history.replaceState(null, "", `#${hash}`); });
    return true;
  };
  const matches = products.filter(product => product.name.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  const count = cart.items.reduce((n,i) => n+i.quantity,0);
  return <><header ref={header} className="site-header" data-past-hero={pastHero || undefined} role={menuPresent ? "dialog" : undefined} aria-modal={menuPresent || undefined} aria-label={menuPresent ? "Menu de navegação" : undefined}>
    <div className="container header-inner">
      <Link className="brand-link" href="/#inicio" aria-label="Zaya Fest — Início"><Image className="brand-wordmark" src="/images/logo-horizontal.webp" alt="Zaya Fest" width={900} height={189} priority /></Link>
      <nav className="desktop-navigation" aria-label="Menu principal">{navigation.map(([name, href], index) => <a className={index === 0 ? "active" : ""} href={href} key={href}>{name}</a>)}</nav>
      <div className="header-actions">
        <button className="icon-button" aria-label="Buscar decorações" onClick={() => setSearch(true)}><Search size={21} /></button>
        <DateSelector compact />
        <button className="icon-button cart-button" aria-label={`Abrir carrinho${cart.items.length ? `, ${cart.items.reduce((n,i) => n+i.quantity,0)} itens` : ""}`} onClick={cart.openCart}><ShoppingBag size={21}/>{cart.items.length>0 && <span className="cart-badge">{cart.items.reduce((n,i) => n+i.quantity,0)}</span>}</button>
        <button className="button-primary reservation-button" onClick={() => setReservation(true)}>Minha reserva</button>
      </div>
      {dock ? <Link className="icon-button mobile-account" href="/minha-conta" aria-label="Minha conta"><UserRound size={21}/></Link>
        : <button className="icon-button cart-button mobile-cart" aria-label={`Abrir carrinho${count ? `, ${count} itens` : ""}`} onClick={cart.openCart}><ShoppingBag size={21}/>{count>0 && <span className="cart-badge">{count}</span>}</button>}
      <button ref={menuButton} className="icon-button menu-toggle" aria-label={menu ? "Fechar menu" : "Abrir menu"} aria-expanded={menu} aria-controls="mobile-navigation" onClick={() => menu ? closeMenu() : openMenu()}><span className="hamburger" aria-hidden="true"><span /><span /><span /></span></button>
    </div>
    <div className="mobile-menu-layer" hidden={!menuPresent} data-open={menu}>
      <div className="mobile-menu-overlay" onClick={closeMenu} aria-hidden="true" />
      <div className="mobile-menu-panel" inert={!menu}>
        <MobileMenu close={closeMenu} go={go} />
        <div className="mobile-menu-actions"><button className="button-outline" onClick={() => menuAction(() => setSearch(true))}>Buscar decorações <Search size={18} /></button><button className="button-primary" onClick={() => menuAction(() => setReservation(true))}>Minha reserva</button></div>
      </div>
    </div>
    <Dialog open={search} onClose={() => setSearch(false)} title="Encontre sua decoração">
      <label htmlFor="decoration-search">Qual tema você procura?</label>
      <input autoComplete="off" id="decoration-search" placeholder="Marie, Stitch, 15 Anos…" type="search" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="search-results" aria-live="polite">{matches.length ? matches.map(product => <a key={product.id} href={`/decoracoes/${product.slug}`} onClick={() => setSearch(false)}>{product.name}<ArrowRight size={19} /></a>) : <p>Nenhum kit encontrado. Experimente outro tema.</p>}</div>
    </Dialog>
    <Dialog open={reservation} onClose={() => setReservation(false)} title="Sua próxima comemoração">
      <p>As reservas pelo site estarão disponíveis em breve. Por enquanto, encontre a decoração que combina com seu momento.</p>
      <a className="button-primary" href="#decoracoes" onClick={() => setReservation(false)}>Explorar decorações <ArrowRight size={19} /></a>
    </Dialog>
  </header>
  {/* Barra flutuante da referência (só no celular, na página inicial). */}
  {dock && <nav className="dock" aria-label="Atalhos">
    <div className="dock-pill glass">
      <a href="#inicio" className="dock-item" data-active="true" aria-label="Início"><House size={21}/></a>
      <a href="#decoracoes" className="dock-item" aria-label="Decorações"><PartyPopper size={21}/></a>
      <button type="button" className="dock-item" aria-label={`Abrir carrinho${count ? `, ${count} itens` : ""}`} onClick={cart.openCart}><ShoppingBag size={21}/>{count>0 && <span className="cart-badge">{count}</span>}</button>
    </div>
    <button type="button" className="dock-search glass" aria-label="Buscar decorações" onClick={() => setSearch(true)}><Search size={21}/></button>
  </nav>}
  </>;
}
