"use client";
import { useImperativeHandle, useState, type Ref } from "react";
import Image from "next/image";
import Link from "next/link";
import type { CommerceAdminData } from "@/lib/admin/commerce-data";
import { catalogImage } from "@/lib/catalog/images";
import { parseStockQuantity } from "@/lib/builder/stock";
import styles from "@/app/admin/admin.module.css";

type Binding = { component_id: string; quantity_used: string };
export type ProductBuilderHandle = { bindings: () => { component_id: string; quantity_used: number }[] };
// The historical table name is retained. The current editor only defines a fixed kit.
export function ProductBuilderBindings({ data, productId, disabled, ref }: {
  data: CommerceAdminData; productId?: string; disabled: boolean; ref: Ref<ProductBuilderHandle>;
}) {
  const [rows, setRows] = useState<Binding[]>(() => data.builderBindings.filter(b => b.product_id === productId)
    .map(b => ({ component_id: b.component_id, quantity_used: String(b.quantity_used ?? 1) })));
  useImperativeHandle(ref, () => ({ bindings: () => rows.map(row => {
    const quantity = parseStockQuantity(row.quantity_used, 1, 100);
    if (quantity === null) throw new Error("Informe quantidade utilizada inteira entre 1 e 100.");
    return { component_id: row.component_id, quantity_used: quantity };
  }) }), [rows]);
  const visible = data.visualComponents.filter(c => c.is_active || rows.some(row => row.component_id === c.id));
  return <details className={styles.editorGroup} open><summary>Composição</summary><section className={styles.editorSection}>
    <p>Selecione o que está incluso e a quantidade utilizada. A composição define a disponibilidade; o preço total é o cadastrado nesta decoração.</p>
    <Link href="/admin/componentes" target="_blank" rel="noreferrer">Gerenciar estoque em Componentes</Link>
    {visible.map(component => {
      const row = rows.find(binding => binding.component_id === component.id), stock = data.stock.find(value => value.component_id === component.id);
      return <article className={styles.addonCard} key={component.id}><div className={styles.compositionHeading}>
        {component.image_path && <Image src={catalogImage(component.image_path)} alt="" width={72} height={72} sizes="72px"/>}
        <label className={styles.checkbox}><input type="checkbox" disabled={disabled || (!component.is_active && !row)} checked={!!row}
          onChange={event => setRows(previous => event.target.checked ? [...previous, { component_id: component.id, quantity_used: "1" }]
            : previous.filter(value => value.component_id !== component.id))}/>{component.title}{!component.is_active ? " (inativo)" : ""}</label>
      </div><p>Estoque total: {stock?.controlled ? `${stock.total} unidades` : "Não controlado"}</p>
        <p>Disponível atualmente: {stock?.controlled ? `${stock.available} unidades` : "Não controlado"}</p>
        {row && <><label>Quantidade utilizada nesta decoração<input aria-label={`Quantidade utilizada de ${component.title}`}
          type="number" inputMode="numeric" pattern="[0-9]*" min={1} max={100} step={1} required disabled={disabled} value={row.quantity_used}
          onChange={event => setRows(previous => previous.map(value => value.component_id === component.id ? { ...value, quantity_used: event.target.value } : value))}/></label>
          {stock?.controlled && Number(row.quantity_used) > Number(stock.total) && <p className={styles.error}>O estoque total não atende a esta composição. Ajuste a quantidade ou salve como rascunho.</p>}
        </>}
      </article>;
    })}{!visible.length && <p>Cadastre componentes ativos em Componentes para preparar a composição.</p>}
  </section></details>;
}
