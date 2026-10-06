"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, Search, X } from "lucide-react";
import { Logo } from "./Logo";
import { DateSelector } from "./DateSelector";
import { Dialog } from "./Dialog";
import { products } from "@/data/products";

const navigation = [
  ["Início", "#inicio"], ["Decorações", "#decoracoes"], ["Como funciona", "#como-funciona"], ["Sobre", "#sobre"], ["Contato", "#contato"],
];

export function MobileMenu({ close }: { close: () => void }) {
  return <nav id="mobile-navigation" className="mobile-menu" aria-label="Menu principal mobile">
    {navigation.map(([name, href]) => <a href={href} key={href} onClick={close}>{name}<ArrowRight size={18} /></a>)}
  </nav>;
}

export function Header() {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [reservation, setReservation] = useState(false);
  const [query, setQuery] = useState("");
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function escape(event: KeyboardEvent) { if (event.key === "Escape") { setMenu(false); menuButton.current?.focus(); } }
    if (menu) document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [menu]);
  const matches = products.filter(product => product.name.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  return <header className="site-header">
    <div className="container header-inner">
      <a className="brand-link" href="#inicio" aria-label="Zaya Fest — Início"><Logo /></a>
      <nav className="desktop-navigation" aria-label="Menu principal">{navigation.map(([name, href], index) => <a className={index === 0 ? "active" : ""} href={href} key={href}>{name}</a>)}</nav>
      <div className="header-actions">
        <button className="icon-button" aria-label="Buscar decorações" onClick={() => setSearch(true)}><Search size={21} /></button>
        <DateSelector compact />
        <button className="button-primary reservation-button" onClick={() => setReservation(true)}>Minha reserva</button>
      </div>
      <button ref={menuButton} className="icon-button menu-toggle" aria-label={menu ? "Fechar menu" : "Abrir menu"} aria-expanded={menu} aria-controls="mobile-navigation" onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
    </div>
    {menu && <><MobileMenu close={() => setMenu(false)} /><div className="mobile-menu-actions"><button className="button-outline" onClick={() => { setMenu(false); setSearch(true); }}>Buscar decorações <Search size={18} /></button><button className="button-primary" onClick={() => { setMenu(false); setReservation(true); }}>Minha reserva</button></div></>}
    <Dialog open={search} onClose={() => setSearch(false)} title="Encontre sua decoração">
      <label htmlFor="decoration-search">Qual tema você procura?</label>
      <input autoComplete="off" id="decoration-search" placeholder="Marie, Stitch, 15 Anos…" type="search" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="search-results" aria-live="polite">{matches.length ? matches.map(product => <a key={product.id} href={`#produto-${product.id}`} onClick={() => setSearch(false)}>{product.name}<ArrowRight size={19} /></a>) : <p>Nenhum kit encontrado. Experimente outro tema.</p>}</div>
    </Dialog>
    <Dialog open={reservation} onClose={() => setReservation(false)} title="Sua próxima comemoração">
      <p>As reservas pelo site estarão disponíveis em breve. Por enquanto, encontre a decoração que combina com seu momento.</p>
      <a className="button-primary" href="#decoracoes" onClick={() => setReservation(false)}>Explorar decorações <ArrowRight size={19} /></a>
    </Dialog>
  </header>;
}
