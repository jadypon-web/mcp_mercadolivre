// Reparador de anúncios: comparação entre o anúncio do vendedor e um produto
// do catálogo. Regra do dono: só liga quando é EXATAMENTE o mesmo produto.
// Texto diferente do ML não quer dizer produto diferente, mas quantidade
// (unidade x kit), voltagem, potência, medida, cor, marca ou modelo sim.
// Na dúvida, NÃO liga: vai para o dono decidir.

type Attr = { id?: string; value_name?: string | null; value?: string | null };
export type Veredito = "mesmo" | "incerto" | "diferente";

export const norm = (s: unknown): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const gtinNorm = (s: unknown) => String(s ?? "").replace(/\D/g, "").replace(/^0+/, "");
const nums = (s: unknown) =>
  (String(s ?? "").replace(/,/g, ".").match(/\d+(\.\d+)?/g) || []).map(Number);

function medida(v: unknown): { n: number; t: string } | null {
  const s = String(v ?? "").toLowerCase().replace(/,/g, ".");
  const m = s.match(/(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*(mm|cm|m\b|"|''|pol|in|w|kw|v|kg|g\b|l\b|ml)?/);
  if (!m) return null;
  let n = Number(m[1]);
  if (m[2]) n = n / Number(m[2]);
  const u = m[3] || "";
  const conv: Record<string, [number, string]> = {
    cm: [10, "len"], m: [1000, "len"], mm: [1, "len"], '"': [25.4, "len"], "''": [25.4, "len"],
    pol: [25.4, "len"], in: [25.4, "len"], kw: [1000, "w"], w: [1, "w"], kg: [1000, "g"], g: [1, "g"],
    l: [1000, "ml"], ml: [1, "ml"], v: [1, "v"],
  };
  const c = conv[u];
  return c ? { n: n * c[0], t: c[1] } : { n, t: "" };
}

// Quantidade de peças vendidas, tirada do título/nome (kit 10, 100 unidades, cento, caixa com 50...).
export function quantidade(texto: unknown): number | null {
  const s = String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const pads = [
    /\bkit\s*(?:com|c\/)?\s*(\d+)/,
    /\b(\d+)\s*(?:unidades|unidade|unids?|und|un|pecas|peca|pcs|pc)\b/,
    /\b(?:caixa|cx|pacote|pct|embalagem)\s*(?:com|c\/)?\s*(\d+)/,
    /\b(?:com|c\/)\s*(\d+)\s*(?:unidades|unid|und|un|pecas|pcs)\b/,
  ];
  for (const p of pads) {
    const m = s.match(p);
    if (m) return Number(m[1]);
  }
  if (/\bcento\b/.test(s)) return 100;
  if (/\bmilheiro\b/.test(s)) return 1000;
  if (/\bpar\b/.test(s)) return 2;
  return null;
}

const CRITICOS = [
  "UNITS_PER_PACK", "SALE_FORMAT", "PACKAGE_QUANTITY", "VOLTAGE", "MAX_SUPPORTED_VOLTAGE", "POWER",
  "DIAMETER", "NOMINAL_DIAMETER", "LENGTH", "WIDTH", "HEIGHT", "CAPACITY", "SIZE", "THREAD_SIZE",
  "GAUGE", "COLOR", "MAIN_COLOR", "PRESSURE", "FLOW_RATE",
];
const DUROS = ["UNITS_PER_PACK", "SALE_FORMAT", "PACKAGE_QUANTITY", "VOLTAGE", "MAX_SUPPORTED_VOLTAGE", "POWER", "QUANTIDADE"];
const FRACOS = ["MATERIAL", "HEAD_MATERIAL", "HANDLE_MATERIALS", "LINE", "FINISH", "SHAPE"];

export function attrMap(list: Attr[] | undefined): Record<string, string> {
  const m: Record<string, string> = {};
  for (const a of list || []) {
    const v = a?.value_name ?? a?.value;
    if (a?.id && v != null && v !== "") m[a.id] = String(v);
  }
  return m;
}

function iguaisValor(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true;
  const ma = medida(a), mb = medida(b);
  if (ma && mb && ma.t && ma.t === mb.t) return Math.abs(ma.n - mb.n) <= Math.max(1, 0.03 * Math.max(ma.n, mb.n));
  const na = nums(a), nb = nums(b);
  if (na.length && nb.length) return na.length === nb.length && na.every((x, i) => Math.abs(x - nb[i]) < 1e-9);
  return false;
}

export interface Comparacao {
  veredito: Veredito;
  motivos: string[];
  conflitos: string[];
  avisos: string[];
}

export function comparar(
  item: { title?: string; attributes?: Attr[] },
  produto: { name?: string; attributes?: Attr[] }
): Comparacao {
  const A = attrMap(item.attributes), B = attrMap(produto.attributes);
  const motivos: string[] = [], conflitos: string[] = [], avisos: string[] = [];

  const gA = gtinNorm(A.GTIN), gB = gtinNorm(B.GTIN);
  const gtinIgual = !!gA && !!gB && gA === gB;
  if (gA && gB) {
    if (gtinIgual) motivos.push(`código de barras igual (${A.GTIN})`);
    else conflitos.push(`GTIN: ${A.GTIN} x ${B.GTIN}`);
  } else avisos.push("código de barras ausente em um dos lados");

  let marcaOk: boolean | null = null;
  const bA = norm(A.BRAND), bB = norm(B.BRAND);
  if (bA && bB) {
    marcaOk = bA === bB || bA.includes(bB) || bB.includes(bA);
    if (marcaOk) motivos.push(`marca igual (${A.BRAND})`);
    else conflitos.push(`MARCA: ${A.BRAND} x ${B.BRAND}`);
  }

  let modeloOk: boolean | null = null;
  const mA = norm(A.MODEL), mB = norm(B.MODEL);
  if (mA && mB) {
    if (mA === mB) { modeloOk = true; motivos.push(`modelo igual (${A.MODEL})`); }
    else if (mA.includes(mB) || mB.includes(mA)) avisos.push(`modelo parecido, não idêntico (${A.MODEL} x ${B.MODEL})`);
    else { modeloOk = false; conflitos.push(`MODELO: ${A.MODEL} x ${B.MODEL}`); }
  }

  // Quantidade: o mesmo código de base pode ser unidade num lado e kit no outro.
  const qA = Number(A.UNITS_PER_PACK) || quantidade(item.title);
  const qB = Number(B.UNITS_PER_PACK) || quantidade(produto.name);
  if (qA && qB && qA !== qB) conflitos.push(`QUANTIDADE: ${qA} x ${qB}`);
  else if ((qA && qA > 1 && !qB) || (qB && qB > 1 && !qA))
    avisos.push(`quantidade só aparece de um lado (${qA ?? "?"} x ${qB ?? "?"}) — pode ser unidade x kit`);
  else if (qA && qB) motivos.push(`mesma quantidade (${qA})`);

  for (const id of CRITICOS) {
    if (id === "UNITS_PER_PACK") continue;
    if (A[id] && B[id] && !iguaisValor(A[id], B[id])) conflitos.push(`${id}: ${A[id]} x ${B[id]}`);
  }
  for (const id of FRACOS) {
    if (A[id] && B[id] && !iguaisValor(A[id], B[id])) avisos.push(`${id} escrito diferente: ${A[id]} x ${B[id]}`);
  }

  const duro = conflitos.some((c) => DUROS.some((d) => c.startsWith(d + ":")));
  const qtdDuvida = avisos.some((a) => a.startsWith("quantidade só aparece"));
  let veredito: Veredito;
  if (conflitos.length) {
    veredito = !duro && gtinIgual && conflitos.length <= 1 && marcaOk !== false ? "incerto" : "diferente";
  } else if (qtdDuvida) {
    veredito = "incerto";
  } else if (gtinIgual && marcaOk !== false) {
    veredito = "mesmo";
  } else if (marcaOk === true && modeloOk === true) {
    veredito = "mesmo";
  } else {
    veredito = "incerto";
  }
  return { veredito, motivos, conflitos, avisos };
}
