// Etiquetas curtas e verdadeiras a partir do que vem no kit (sem "restam poucos").
export type KitItem = { name: string; quantity: number };
export function kitTags(items: KitItem[]) {
  const names = items.map(i => i.name.toLocaleLowerCase("pt-BR"));
  const tags: string[] = [];
  if (names.some(n => n.includes("arco de balões"))) tags.push("Arco de balões");
  if (names.some(n => n.startsWith("mesa"))) tags.push("Com mesa");
  if (names.some(n => n.includes("nome"))) tags.push("Nome personalizado");
  return tags.slice(0, 2);
}
export function itemCount(items: KitItem[]) { return items.reduce((total, item) => total + item.quantity, 0); }
