import assert from "node:assert/strict";
const { metaFeedXml, metaFeedItems } = await import("../src/lib/catalog/meta-feed.ts");
const cats = [{ id: "k", name: "Mini festas na mesa", slug: "mini-festas-na-mesa" }, { id: "a", name: "Adicionais", slug: "adicionais" }];
const photo = (src, isPrimary = false, sortOrder = 0) => ({ id: src, src, altText: "", isPrimary, sortOrder });
const products = [
  { id: "1", name: "Kit Prata", slug: "kit-prata", description: "Arco & balões <lindos>.", price: 55, categoryId: "k", photos: [photo("https://x/2.jpg", false, 1), photo("https://x/1.jpg", true)], isActive: true },
  { id: "2", name: "Arranjo", slug: "arranjo", description: "Arranjo.", price: 60, categoryId: "a", photos: [photo("https://x/3.jpg", true)], isActive: true },
  { id: "3", name: "Sem foto", slug: "sem-foto", description: "", price: 15, categoryId: "a", photos: [], isActive: true },
  { id: "4", name: "Inativo", slug: "inativo", description: "", price: 15, categoryId: "a", photos: [photo("https://x/4.jpg")], isActive: false },
];
const items = metaFeedItems(cats, products);
assert.deepEqual(items.map(i => i.id), ["1", "2"]);
assert.equal(items[0].title, "Kit Prata - Locação de decoração");
assert.equal(items[1].title, "Arranjo - Locação (adicional)");
assert.match(items[0].description, /^Locação de decoração para festa em Jacareí/);
assert.equal(items[0].image, "https://www.zayafest.com.br/feeds/meta/foto/1-0.jpg"); assert.deepEqual(items[0].more, ["https://www.zayafest.com.br/feeds/meta/foto/1-1.jpg"]);
assert.equal(items[0].price, "55.00 BRL");
assert.equal(items[0].link, "https://www.zayafest.com.br/decoracoes/kit-prata?utm_source=instagram&utm_medium=shopping");
const xml = metaFeedXml(cats, products);
assert.ok(xml.includes("Arco &amp; balões &lt;lindos&gt;.")); assert.ok(!xml.includes("<lindos>"));
assert.ok(xml.includes("<g:availability>in stock</g:availability>") && xml.includes("<g:brand>Zaya Fest</g:brand>"));
assert.ok(xml.includes("&amp;utm_medium=shopping"));
console.log("Meta feed passed: 2 items, escaping, photos, links.");
