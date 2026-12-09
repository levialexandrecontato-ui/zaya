"use client";

import { useEffect } from "react";

/** Liga o contorno de foco só quando a pessoa usa o teclado (Tab); toque/clique desliga. */
export function KeyboardFocus() {
  useEffect(() => {
    const root = document.documentElement;
    const key = (event: KeyboardEvent) => { if (event.key === "Tab") root.dataset.teclado = ""; };
    const pointer = () => { delete root.dataset.teclado; };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", pointer, true);
    return () => { window.removeEventListener("keydown", key, true); window.removeEventListener("pointerdown", pointer, true); };
  }, []);
  return null;
}
