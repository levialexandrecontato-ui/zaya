"use client";
import { useSyncExternalStore } from "react";
import { readCart, validDate } from "@/lib/commerce/validation";
import type { CartItem } from "@/lib/commerce/types";
function storageState<T>(key: string,parse: (value: string) => T,fallback: T) {
  let raw: string | null = null;let cached = fallback;let memoryOnly=false;
  function snapshot() {
    if(memoryOnly)return cached;
    try { const next = localStorage.getItem(key);if (next!==raw) {raw = next;cached = next===null ? fallback : parse(next);} } catch { /* Use in-memory state when storage is unavailable. */ }
    return cached;
  }
  function subscribe(listener: () => void) {
    const storage = (event: StorageEvent) => {if (event.key===key || event.key===null) listener();};
    window.addEventListener("storage",storage);window.addEventListener(key,listener);
    return () => { window.removeEventListener("storage",storage);window.removeEventListener(key,listener); };
  }
  function set(value: T | ((previous: T) => T)) {
    cached = typeof value==="function" ? (value as (previous: T) => T)(snapshot()) : value;
    raw = JSON.stringify(cached);try {localStorage.setItem(key,raw);} catch { memoryOnly=true; }
    window.dispatchEvent(new Event(key));
  }
  return function useStoredValue(): [T,typeof set] {return [useSyncExternalStore(subscribe,snapshot,() => fallback),set];};
}
// Historical selections become fixed product lines; custom drafts never leave storage.
export const useStoredCart = storageState<CartItem[]>("zaya-cart-items",raw => {try {const stored=JSON.parse(raw);return readCart(Array.isArray(stored)?stored.map(row=>({product_id:row?.product_id,quantity:row?.quantity})):stored)||[];} catch {return [];}},[]);
export const useStoredPartyDate = storageState<string>("zaya-party-date",raw => {try {const value = JSON.parse(raw);return validDate(value) ? value : "";} catch {return validDate(raw) ? raw : "";}},"");
