"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, useLayoutEffect } from "react";
import { ArrowRight, MessageCircle, Search, ShoppingBag } from "lucide-react";
import Image from "next/image";
import { DateSelector } from "./DateSelector";
import { Dialog } from "./Dialog";
import type { Product } from "@/types/catalog";
import { useCart } from "./CartProvider";
import Link from "next/link";
import { lockBodyScroll } from "@/lib/body-scroll";
import { formatPrice } from "@/lib/catalog/price";
import { whatsappLink } from "@/lib/contact";

const navigation = [
  ["Início", "/#inicio"], ["Decorações", "/#decoracoes"], ["Como funciona", "/#como-funciona"], ["Sobre", "/#sobre"], ["Contato", "/#contato"],
];

export function MobileMenu({ close, go }: { close: () => void; go?: (href: string) => boolean }) {
  return <nav id="mobile-navigation" className="mobile-menu" aria-label="Menu principal mobile">
    {navigation.map(([name, href], index) => <a href={href} key={href} style={{ "--link-index": index } as CSSProperties} onClick={event => { if (go?.(href)) event.preventDefault(); else close(); }}>{name}<ArrowRight size={20} /></a>)}
  </nav>;
}

export function Header({ products = [] }: { products?: Product[] }) {
  const cart = useCart();
  const [menu, setMenu] = useState(false);
  const [menuPresent, setMenuPresent] = useState(false);
  const [search, setSearch] = useState(false);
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
  const layer = useRef<HTMLDivElement>(null);
  const opening = useRef(false);
  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    opening.current = true;
    setMenuPresent(true);
  };
  // Mostra a camada já "fechada" e só então abre, para o menu deslizar em vez de aparecer de uma vez.
  useLayoutEffect(() => {
    if (!menuPresent || !opening.current) return;
    opening.current = false;
    void layer.current?.getBoundingClientRect();
    setMenu(true);
  }, [menuPresent]);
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
    if (menu) header.current?.querySelector<HTMLElement>(".mobile-menu-panel")?.focus({ preventScroll: true });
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
  // Rolou a página: o cabeçalho vira uma barra compacta de vidro fosco, legível sobre qualquer foto.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => { frame = 0; setScrolled(window.scrollY > 24); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update(); window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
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
  // A busca é por tema, mas os kits não têm tema fixo: todo kit é montado no tema
  // que a cliente escolher. Nome de kit encontra o kit; qualquer outro texto vira tema.
  const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const term = plain(query);
  const live = products.filter(product => product.isActive);
  const matches = term ? live.filter(product => plain(product.name).includes(term)) : live;
  const theme = query.trim().slice(0, 60);
  const count = cart.items.reduce((n,i) => n+i.quantity,0);
  return <><header ref={header} className="site-header" data-past-hero={pastHero || undefined} data-scrolled={scrolled || undefined} role={menuPresent ? "dialog" : undefined} aria-modal={menuPresent || undefined} aria-label={menuPresent ? "Menu de navegação" : undefined}>
    <div className="container header-inner">
      <Link className="brand-link" href="/#inicio" aria-label="Zaya Fest — Início"><Image className="brand-wordmark" src="/images/logo-horizontal.webp" alt="Zaya Fest" width={900} height={189} priority /></Link>
      <nav className="desktop-navigation" aria-label="Menu principal">{navigation.map(([name, href], index) => <a className={index === 0 ? "active" : ""} href={href} key={href}>{name}</a>)}</nav>
      <div className="header-actions">
        <button className="icon-button" aria-label="Buscar decorações" onClick={() => setSearch(true)}><Search size={21} /></button>
        <DateSelector compact />
        <button className="icon-button cart-button" aria-label={`Abrir carrinho${count ? `, ${count} ${count === 1 ? "item" : "itens"}` : ""}`} onClick={cart.openCart}><ShoppingBag size={21}/>{cart.items.length>0 && <span className="cart-badge">{cart.items.reduce((n,i) => n+i.quantity,0)}</span>}</button>
        <Link className="button-primary reservation-button" href="/minha-conta">Minhas reservas</Link>
      </div>
      <button className="icon-button cart-button mobile-cart" aria-label={`Abrir carrinho${count ? `, ${count} ${count === 1 ? "item" : "itens"}` : ""}`} onClick={cart.openCart}><ShoppingBag size={21}/>{count>0 && <span className="cart-badge">{count}</span>}</button>
      <button ref={menuButton} className="icon-button menu-toggle" aria-label={menu ? "Fechar menu" : "Abrir menu"} aria-expanded={menu} aria-controls="mobile-navigation" onClick={() => menu ? closeMenu() : openMenu()}><span className="hamburger" aria-hidden="true"><span /><span /><span /></span></button>
    </div>
    <div ref={layer} className="mobile-menu-layer" hidden={!menuPresent} data-open={menu}>
      <div className="mobile-menu-overlay" onClick={closeMenu} aria-hidden="true" />
      <div className="mobile-menu-panel" inert={!menu} tabIndex={-1}>
        <MobileMenu close={closeMenu} go={go} />
        <div className="mobile-menu-actions"><button className="button-outline" onClick={() => menuAction(() => setSearch(true))}>Buscar decorações <Search size={18} /></button><Link className="button-primary" href="/minha-conta" onClick={closeMenu}>Minhas reservas</Link></div>
      </div>
    </div>
    <Dialog open={search} onClose={() => setSearch(false)} title="Encontre sua decoração">
      <label htmlFor="decoration-search">Qual tema você procura?</label>
      <input autoComplete="off" id="decoration-search" placeholder="Mario, Princesas, Stitch, Safari…" type="search" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="search-results" aria-live="polite">
        {term && !matches.length && <p className="search-theme">Montamos o tema <strong>{theme}</strong> em qualquer kit. Escolha o kit e informe o tema na reserva:</p>}
        {(matches.length ? matches : live).map(product => <Link key={product.id} href={`/decoracoes/${product.slug}`} transitionTypes={["nav-forward"]} onClick={() => setSearch(false)}><span>{product.name}<small>{formatPrice(product.price)}</small></span><ArrowRight size={19} /></Link>)}
        {term && !matches.length && <a className="search-whatsapp" href={whatsappLink(`Olá! Quero uma decoração com o tema ${theme}. Pode me ajudar?`)} target="_blank" rel="noopener"><MessageCircle size={18} /> Falar sobre o tema {theme} no WhatsApp</a>}
      </div>
    </Dialog>
  </header>
  </>;
}
