"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/admin/access";

const text = (value: FormDataEntryValue | null, max: number) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max) : "";
const uuid = /^[0-9a-f-]{36}$/;
async function db() { return (await requireAdmin()) as unknown as SupabaseClient; }
function done() { revalidatePath("/", "layout"); revalidatePath("/admin/avaliacoes"); }

export async function createTestimonial(form: FormData) {
  const customer_name = text(form.get("customer_name"), 80), body = text(form.get("body"), 600);
  if (customer_name.length < 2 || body.length < 5) return;
  await (await db()).from("testimonials").insert({ customer_name, body, is_published: form.has("is_published") });
  done();
}
export async function toggleTestimonial(form: FormData) {
  const id = String(form.get("id") ?? "");
  if (!uuid.test(id)) return;
  await (await db()).from("testimonials").update({ is_published: form.get("publish") === "1", updated_at: new Date().toISOString() }).eq("id", id);
  done();
}
export async function deleteTestimonial(form: FormData) {
  const id = String(form.get("id") ?? "");
  if (!uuid.test(id)) return;
  await (await db()).from("testimonials").delete().eq("id", id);
  done();
}
