// Mercado Livre, Gemini, busca e Casa Mimosa de mentira (carregado com --import). Nada sai para a internet.
import fs from "node:fs";
const log = (x) => fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify(x) + "\n");
const J = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...h } });
const itens = new Map([["MLB1", { id: "MLB1", title: "Joelho 90 Soldavel 25mm Krona", status: "active", price: 10, shipping: { logistic_type: "drop_off" }, attributes: [{ id: "SELLER_SKU", value_name: "555" }], tags: [], pictures: [{ id: "1" }], category_id: "MLB99", sale_terms: [] }], ...["100", "200", "300"].map((r) => ["MLB7" + r, { id: "MLB7" + r, title: "P", status: "active", price: 9, shipping: {}, attributes: [{ id: "SELLER_SKU", value_name: r + "00" }] }])]);
let n = 100, gem = 0;
const attrs = [
  { id: "BRAND", name: "Marca", tags: { required: true } }, { id: "MODEL", name: "Modelo", tags: { required: true } },
  { id: "GTIN", name: "Código universal", tags: { conditional_required: true } }, { id: "MATERIAL", name: "Material", tags: {}, values: [{ id: "7", name: "PVC" }] },
];
globalThis.fetch = async (u, init = {}) => {
  const url = new URL(String(u)); const p = url.pathname, q = url.searchParams, m = init.method ?? "GET";
  const body = typeof init.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : undefined;
  log({ m, h: url.hostname, p, q: Object.fromEntries(q), body });
  if (!init.signal) log({ SEM_TIMEOUT: p });
  if (url.hostname === "generativelanguage.googleapis.com") {
    gem++;
    if (process.env.GEM === "dia") return J({ error: { message: "Quota exceeded per day", details: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] } }, 429);
    if (process.env.GEM === "minuto" && gem <= 2) return J({ error: { message: "Quota", details: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }, { retryDelay: "1s" }] } }, 429);
    const t = body.contents[0].parts[0].text; let r = "{}";
    if (t.includes("Você escreve anúncios")) r = JSON.stringify({ titulo: "Registro Esfera Soldável 25mm Krona Água Fria Pvc Residencial Hidráulica", descricao: "desc", atributos: { MATERIAL: "PVC" } });
    else if (t.includes("Preencha as características")) r = JSON.stringify({ MATERIAL: "PVC", GTIN: "7891234567895" });
    return J({ candidates: [{ content: { parts: [{ text: r }] } }] });
  }
  if (url.hostname.includes("duckduckgo") || url.hostname.includes("bing")) return new Response("<html></html>", { headers: { "content-type": "text/html" } });
  if (url.hostname.includes("eletroleste")) return new Response(fs.readFileSync(process.env.MOCK_JPG), { headers: { "content-type": "image/jpeg" } });
  if (url.hostname.includes("casamimosa")) {
    if (p.includes("simulation")) return J({ logisticsInfo: [{ slas: [{ shippingEstimate: body.items[0].id === "i200" ? "90bd" : "0bd" }] }] });
    const ref = (q.get("fq") ?? p).match(/\d+/)?.[0];
    if (ref === "300") return J([{ productName: "Outro", productReference: "999", items: [{ itemId: "i200", sellers: [{ commertialOffer: { Price: 1, AvailableQuantity: 9 } }], images: [] }] }]);
    return J([{ productName: "P" + ref, productReference: ref, items: [{ itemId: "i" + ref, sellers: [{ commertialOffer: { Price: 1, AvailableQuantity: 9 } }], images: [] }] }]);
  }
  if (p === "/users/me") return J({ id: 1, tags: [] });
  if (p === "/items" && m === "GET") return J({ message: "Gone" }, 410);
  if (p === "/items/bulk") return J(q.get("ids").split(",").map((i) => itens.get(i)).filter(Boolean).map((i) => (q.get("attributes") ? { id: i.id } : i)));
  if (p === "/users/1/items/search") {
    const s = q.get("seller_sku");
    const r = [...itens.values()].filter((i) => (!s || i.attributes?.some((a) => a.id === "SELLER_SKU" && a.value_name === s)) && (!q.get("status") || i.status === q.get("status")));
    return J({ results: q.get("scroll_id") ? [] : r.map((i) => i.id), paging: { total: r.length } });
  }
  if (p === "/products/search") return J({ results: [
    { id: "MLB50", name: "Registro Esfera Soldável 250mm Krona", attributes: [{ id: "BRAND", value_name: "Krona" }, { id: "GTIN", value_name: "7891234567895" }] },
    { id: "MLB51", name: "Kit 10 Registro Esfera Soldável 25mm Krona", attributes: [{ id: "BRAND", value_name: "Krona" }, { id: "GTIN", value_name: "7891234567895" }] },
    ...(process.env.SEM_EXATO ? [] : [{ id: "MLB52", name: "Registro Esfera Soldável 25mm Krona", attributes: [{ id: "BRAND", value_name: "Krona" }, { id: "GTIN", value_name: "07891000315507" }, { id: "WEIGHT", value_name: "90 g" }, { id: "HEIGHT", value_name: "5 cm" }, { id: "WIDTH", value_name: "6 cm" }, { id: "LENGTH", value_name: "9 cm" }] }]),
  ] });
  if (p.endsWith("/domain_discovery/search")) return J([{ category_id: "MLB99", category_name: "Registros" }]);
  if (p === "/categories/MLB99/attributes") return J(attrs);
  if (p === "/categories/MLB99") return J({ settings: { max_title_length: 60 } });
  if (p.endsWith("/listing_prices")) { const v = +q.get("price"); return J([{ listing_type_id: q.get("listing_type_id"), sale_fee_amount: v * 0.115, sale_fee_details: { percentage_fee: 11.5, fixed_fee: 0 } }]); }
  if (p.endsWith("/shipping_options/free")) return process.env.SEM_FRETE ? J({}) : J({ coverage: { all_country: { list_cost: +q.get("item_price") >= 79 ? 15.05 : 8.75 } } });
  if (p === "/pictures/items/upload" || p === "/pictures") return J({ id: `9-MLB${n++}_1` });
  if (p === "/items" && m === "POST") { const id = "MLB" + n++; itens.set(id, { ...body, id, status: "active", permalink: "http://x/" + id, tags: [] }); return J(itens.get(id)); }
  const it = p.match(/^\/items\/(MLB\d+)(\/.*)?$/);
  if (it) {
    if (it[2] === "/description") return J({ plain_text: "x" });
    if (it[2] === "/prices") return J({ prices: [{ id: "1", type: "standard", amount: itens.get(it[1])?.price ?? 10, currency_id: "BRL" }, ...(itens.get(it[1])?.atacado ?? [])] });
    if (it[2]?.includes("quantity")) { if (!process.env.ATACADO_SOME) itens.get(it[1]).atacado = body.prices.filter((x) => x.conditions); return J({}); }
    if (!it[2] && m === "PUT") { Object.assign(itens.get(it[1]), body); return J(itens.get(it[1])); }
    if (!it[2]) return J(itens.get(it[1]) ?? {});
  }
  if (p.startsWith("/flex/")) return J({});
  return J({ message: "mock 404 " + p }, 404);
};
