"use client";
import { useEffect } from "react";

// Leve deslize e distorção da logo da capa ao rolar (desligado com movimento reduzido).
export function HeroLogoMotion() {
  useEffect(() => {
    const logo = document.querySelector<SVGElement>(".hero-logo");
    if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = Math.min(window.scrollY, window.innerHeight * 1.2);
      const skew = Math.max(-8, Math.min(8, y * .015));
      logo.style.transform = `translateY(${y * .12}px) skewX(${-skew}deg) scaleY(${1 + Math.min(y * .0004, .12)})`;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return null;
}
