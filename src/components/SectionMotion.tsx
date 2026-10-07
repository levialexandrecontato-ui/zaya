"use client";

import { useEffect } from "react";

export function SectionMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove("reveal-pending");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.05 });
    const sections = [...document.querySelectorAll<HTMLElement>("main > section:not(.hero)")];
    for (const section of sections) {
      if (section.getBoundingClientRect().top < window.innerHeight) continue;
      section.classList.add("section-reveal", "reveal-pending");
      observer.observe(section);
    }
    return () => { observer.disconnect(); sections.forEach(section => section.classList.remove("reveal-pending")); };
  }, []);
  return null;
}
