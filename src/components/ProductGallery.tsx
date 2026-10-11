"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { Product } from "@/types/catalog";

export function ProductGallery({ photos }: { photos: Product["photos"] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active,setActive] = useState(0);
  useEffect(() => {
    const node = track.current;if (!node || !photos.length) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.find(entry => entry.isIntersecting && entry.intersectionRatio >= .6);
      if (visible) setActive(Number((visible.target as HTMLElement).dataset.index));
    },{ root: node,threshold: [.6] });
    for (const item of node.children) observer.observe(item);
    return () => observer.disconnect();
  },[photos.length]);
  function show(index: number) {
    const node = track.current,slide = node?.children[index] as HTMLElement | undefined;
    if (node && slide) node.scrollTo({ left: slide.offsetLeft,behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  return <section aria-label="Fotos da decoração" className="product-gallery">
    {photos.length ? <div ref={track} className="gallery-track" tabIndex={0} aria-label="Galeria: deslize para ver mais fotos">{photos.map((photo,index) => <div key={photo.id} data-index={index} className="rental-photo" role="group" aria-label={`Foto ${index+1} de ${photos.length}`}><Image src={photo.src} alt={photo.altText} fill sizes="(max-width: 767px) 92vw, (max-width: 1200px) 50vw, 620px" preload={index===0}/></div>)}</div> : <div className="rental-photo"><span className="photo-placeholder">Fotografia em breve</span></div>}
    {photos.length > 1 && <><div className="gallery-controls"><button type="button" aria-label="Foto anterior" disabled={active===0} onClick={() => show(active-1)}>←</button><span aria-live="polite">{active+1} / {photos.length}</span><button type="button" aria-label="Próxima foto" disabled={active===photos.length-1} onClick={() => show(active+1)}>→</button></div><div className="rental-thumbnails">{photos.map((photo,index) => <button type="button" key={photo.id} aria-label={`Ver foto ${index+1}`} aria-pressed={index===active} onClick={() => show(index)}><Image src={photo.src} alt="" width={80} height={80} sizes="80px"/></button>)}</div></>}
  </section>;
}
