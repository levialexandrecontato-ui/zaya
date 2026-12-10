"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { lockBodyScroll } from "@/lib/body-scroll";

export function Dialog({ open, onClose, title, children, className = "" }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const releaseScroll = useRef<(() => void) | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        releaseScroll.current = lockBodyScroll();
        dialog.showModal();
        // O foco vai para a própria janela (não para o X), sem anel de contorno ao abrir pelo toque.
        dialog.focus({ preventScroll: true });
        // Calcula o estilo "fechado" antes de abrir, para a entrada sempre animar.
        dialog.dataset.state = "closed";
        void dialog.getBoundingClientRect();
      }
      dialog.dataset.state = "open";
    } else if (dialog.open) {
      dialog.dataset.state = "closed";
      // Espera a animação de saída terminar (o carrinho desliza mais devagar que as janelas).
      const longest = Math.max(0, ...getComputedStyle(dialog).transitionDuration.split(",").map(v => parseFloat(v) * (v.trim().endsWith("ms") ? 1 : 1000)));
      const timer = setTimeout(() => dialog.close(), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : longest + 20);
      return () => clearTimeout(timer);
    }
  }, [open]);
  useEffect(() => () => { releaseScroll.current?.(); }, []);
  return (
    <dialog ref={ref} tabIndex={-1} className={`zaya-dialog ${className}`} aria-label={title} onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }} onClose={event => { event.stopPropagation(); releaseScroll.current?.(); releaseScroll.current = null; onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-content">
        <button type="button" className="icon-button dialog-close" aria-label="Fechar" onClick={onClose}><X /></button>
        <h2 className="dialog-title">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
