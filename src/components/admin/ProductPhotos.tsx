"use client";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import Image from "next/image";
import type { Database } from "@/lib/supabase/database.types";
import { catalogImage } from "@/lib/catalog/images";
import { catalogRequest } from "./catalog-request";
import styles from "@/app/admin/admin.module.css";

type Photo = Database["public"]["Tables"]["product_images"]["Row"];
type Pending = { key: string; file: File; preview: string; alt: string; status: "Pronta para enviar" | "Enviando…" | "Falha no envio" };
export type ProductPhotosHandle = { uploadPending: (product: string) => Promise<void> };

export function ProductPhotos({ initial, productId, disabled, onBusy, ref }: {
  initial: Photo[]; productId?: string; disabled: boolean; onBusy: (busy: boolean) => void; ref: Ref<ProductPhotosHandle>;
}) {
  const [photos, setPhotos] = useState(initial);
  const [pending, setPending] = useState<Pending[]>([]);
  const [primary, setPrimary] = useState<string | null>(null);
  const [altEdits, setAltEdits] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [initialProduct] = useState(productId);
  const [loading,setLoading] = useState(!!productId);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef(new Map<string,string>());
  const locked = disabled || busy || loading;
  useEffect(() => {
    if (!initialProduct) return;
    const abort = new AbortController();
    fetch(`/admin/api/catalog-image?product_id=${initialProduct}`,{ signal: abort.signal,cache: "no-store" })
      .then(async response => {if (!response.ok) throw new Error();return response.json();})
      .then(result => {if (!Array.isArray(result.images)) throw new Error();if (!abort.signal.aborted) setPhotos(result.images);})
      .catch(() => {if (!abort.signal.aborted) setError("Não foi possível atualizar as fotos. Feche e abra a decoração para tentar novamente.");})
      .finally(() => {if (!abort.signal.aborted) setLoading(false);});
    return () => abort.abort();
  },[initialProduct]);
  useEffect(() => {
    const owned = previews.current;
    return () => { for (const url of owned.values()) URL.revokeObjectURL(url); owned.clear(); };
  }, []);

  function discard(key: string) {
    const url = previews.current.get(key); if (url) URL.revokeObjectURL(url);
    previews.current.delete(key);setPending(current => current.filter(p => p.key !== key));
    setPrimary(current => current === key ? null : current);
  }
  function select(files: File[]) {
    setError("");
    if (photos.length + pending.length + files.length > 20) {setError("O limite é de 20 fotos por decoração.");return;}
    if (files.some(file => !["image/jpeg","image/png","image/webp","image/avif"].includes(file.type) || !file.size || file.size > 5*1024*1024)) {setError("Selecione fotos JPG, PNG, WebP ou AVIF de até 5 MB cada.");return;}
    const additions = files.map(file => {
      const key = crypto.randomUUID(), preview = URL.createObjectURL(file);previews.current.set(key,preview);
      return { key, file, preview, alt: "", status: "Pronta para enviar" as const };
    });
    setPending(current => [...current,...additions]);
  }
  async function mutate(body: object) {
    if (!productId) return;
    setBusy(true);onBusy(true);setError("");
    try { const result = await catalogRequest({ action: "photo",product_id: productId,...body });if (!Array.isArray(result.images)) throw new Error("Reabra a decoração para atualizar as fotos.");setPhotos(result.images); }
    catch (failure) {setError(failure instanceof Error ? failure.message : "Não foi possível atualizar as fotos.");}
    finally {setBusy(false);onBusy(false);}
  }
  function movePending(index: number, offset: number) {
    setPending(current => {const next = [...current];[next[index],next[index+offset]] = [next[index+offset],next[index]];return next;});
  }
  useImperativeHandle(ref, () => ({ uploadPending: async product => {
    if (pending.some(p => !p.alt.trim() || p.alt.trim().length > 200)) throw new Error("Preencha a descrição de cada foto antes de salvar.");
    const changed = photos.filter(photo => altEdits[photo.id] !== undefined && altEdits[photo.id] !== photo.alt_text);
    if (changed.some(photo => !altEdits[photo.id].trim())) throw new Error("Preencha a descrição de cada foto antes de salvar.");
    setError("");
    for (const photo of changed) {
      const result = await catalogRequest({ action: "photo",product_id: product,id: photo.id,mode: "alt",alt_text: altEdits[photo.id] });
      if (!Array.isArray(result.images)) throw new Error("Reabra a decoração para atualizar as fotos.");
      setPhotos(result.images);
    }
    for (const photo of pending) {
      setPending(current => current.map(p => p.key === photo.key ? {...p,status: "Enviando…"} : p));
      try {
        const body = new FormData();body.set("file",photo.file);body.set("id",product);body.set("target","product");body.set("alt",photo.alt.trim());
        const response = await fetch("/admin/api/catalog-image",{ method: "POST",body });const result = await response.json();
        if (result.registered) discard(photo.key);
        if (!response.ok || !Array.isArray(result.images)) throw new Error(result.message || "Não foi possível enviar esta foto.");
        setPhotos(result.images);discard(photo.key);
        if (primary === photo.key) {
          const updated = await catalogRequest({ action: "photo",product_id: product,id: result.id,mode: "primary" });setPhotos(updated.images);
        }
      } catch(failure) {
        setPending(current => current.map(p => p.key === photo.key ? {...p,status: "Falha no envio"} : p));
        const message = failure instanceof Error ? failure.message : "Não foi possível enviar a foto. Tente novamente.";
        setError(message);throw new Error(message);
      }
    }
  } }), [pending,primary,photos,altEdits]);

  return <details className={styles.editorGroup} open><summary id="product-photos-title">Fotos da decoração</summary><section className={styles.editorSection} aria-labelledby="product-photos-title">
    <p>Até 20 fotos. JPG, PNG, WebP ou AVIF de até 5 MB cada. As novas fotos serão enviadas ao salvar.</p>
    <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Selecionar fotos da decoração" hidden disabled={locked} onChange={event => {select(Array.from(event.target.files || []));event.target.value="";}}/>
    <button type="button" disabled={locked || photos.length + pending.length >= 20} className={styles.addPhotos} onClick={() => input.current?.click()}>Adicionar fotos</button>
    {loading && <p role="status">Carregando fotos…</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!photos.length && !pending.length && <p className={styles.emptyPhotos}>Esta decoração ainda não tem fotos.</p>}
    <div className={styles.photoGrid}>{photos.map((photo,index) => <article className={styles.photoCard} key={photo.id}>
      <Image src={catalogImage(photo.storage_path)} alt={photo.alt_text} width={256} height={192} sizes="(max-width: 430px) 85vw, 240px"/>
      <strong>{photo.is_primary ? "Principal" : `Foto ${index+1}`}</strong>
      <label>Descrição da foto {index+1}<input maxLength={200} disabled={locked} value={altEdits[photo.id] ?? photo.alt_text} onChange={event => setAltEdits(current => ({...current,[photo.id]:event.target.value}))}/></label>
      <button type="button" disabled={locked || !(altEdits[photo.id] ?? photo.alt_text).trim()} onClick={() => void mutate({ id: photo.id,mode: "alt",alt_text: altEdits[photo.id] ?? photo.alt_text })}>Salvar descrição</button>
      <button type="button" disabled={locked || photo.is_primary} onClick={() => void mutate({ id: photo.id,mode: "primary" })}>{photo.is_primary ? "Foto principal" : "Tornar principal"}</button>
      <div className={styles.photoMove}><button type="button" aria-label={`Mover foto ${index+1} para antes`} disabled={locked || index===0} onClick={() => {const next = photos.map(p => p.id);[next[index],next[index-1]] = [next[index-1],next[index]];void mutate({ mode: "reorder",order: next });}}>↑ Antes</button><button type="button" aria-label={`Mover foto ${index+1} para depois`} disabled={locked || index===photos.length-1} onClick={() => {const next = photos.map(p => p.id);[next[index],next[index+1]] = [next[index+1],next[index]];void mutate({ mode: "reorder",order: next });}}>↓ Depois</button></div>
      <button type="button" disabled={locked} onClick={() => void mutate({ id: photo.id,mode: "archive" })}>Remover foto {index+1}</button>
    </article>)}{pending.map((photo,index) => <article className={styles.photoCard} key={photo.key}>
      <Image src={photo.preview} alt={photo.alt || `Prévia da nova foto ${index+1}`} width={256} height={192} unoptimized/>
      <strong>{primary===photo.key ? "Será a principal" : `Nova foto ${index+1}`}</strong><small role="status">{photo.status}</small>
      <label>Descrição da nova foto {index+1}<input required maxLength={200} disabled={locked} value={photo.alt} onChange={event => setPending(current => current.map(p => p.key===photo.key ? {...p,alt:event.target.value} : p))}/></label>
      <button type="button" disabled={locked || primary===photo.key} onClick={() => setPrimary(photo.key)}>Usar como principal</button>
      <div className={styles.photoMove}><button type="button" aria-label={`Mover nova foto ${index+1} para antes`} disabled={locked || index===0} onClick={() => movePending(index,-1)}>↑ Antes</button><button type="button" aria-label={`Mover nova foto ${index+1} para depois`} disabled={locked || index===pending.length-1} onClick={() => movePending(index,1)}>↓ Depois</button></div>
      <button type="button" disabled={locked} onClick={() => discard(photo.key)}>Remover nova foto {index+1}</button>
    </article>)}</div>
  </section></details>;
}
