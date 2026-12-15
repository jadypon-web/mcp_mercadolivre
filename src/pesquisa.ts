// Pesquisa grátis de dados de produto (peso, medidas, NCM, CEST, EAN), feita
// aqui dentro do plugin: busca na internet sem chave e sem custo, abre as
// melhores páginas e devolve só um resumo curto. Gasta pouquíssimo token porque
// o Claude não precisa abrir navegador nem ler página.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const PULAR = /(youtube|youtu\.be|facebook|instagram|pinterest|tiktok|twitter|x\.com|reclameaqui|wikipedia|linkedin|olx\.com|shopee|aliexpress|amazon\.com\/s)/i;
const PARADA = new Set(["de", "da", "do", "das", "dos", "com", "para", "em", "e", "a", "o", "x", "un", "pç", "pc", "kit", "cx", "caixa"]);

export interface Achado {
  valor: string | number;
  site: string;
  parecido?: boolean;
}
export interface Resultado {
  achou: Record<string, Achado>;
  nao_achei: string[];
  paginas_lidas: number;
  ean_catalogo_nao_confirmado?: string;
  aviso?: string;
}

async function buscar(url: string, init: RequestInit = {}, ms = 9000, maxBytes = 900_000): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctl.signal,
      headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9", Accept: "text/html,*/*", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    if (ct && !/text|html|json|xml/i.test(ct)) throw new Error("não é página");
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.subarray(0, maxBytes).toString("utf8");
  } finally {
    clearTimeout(t);
  }
}

async function buscarPdf(url: string): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 12_000_000) throw new Error("pdf grande demais");
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(buf);
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join(" ") : text).replace(/\s+/g, " ").slice(0, 400_000);
  } finally {
    clearTimeout(t);
  }
}

function host(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

// ---------- resultados de busca ----------
export interface Res {
  url: string;
  titulo: string;
}
function limpa(t: string): string {
  return t.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ").trim();
}

export function linksDuckDuckGo(html: string): Res[] {
  const out: Res[] = [];
  for (const m of html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    let h = m[1].replace(/&amp;/g, "&");
    if (h.startsWith("//")) h = "https:" + h;
    try {
      const u = new URL(h);
      const real = u.searchParams.get("uddg");
      out.push({ url: real ? decodeURIComponent(real) : h, titulo: limpa(m[2]) });
    } catch {
      /* ignora */
    }
  }
  return out;
}

export function linksBing(html: string): Res[] {
  const out: Res[] = [];
  for (const m of html.matchAll(/<li class="b_algo"[\s\S]*?<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    let h = m[1].replace(/&amp;/g, "&");
    try {
      const u = new URL(h);
      const enc = u.searchParams.get("u");
      if (u.hostname.endsWith("bing.com") && enc && enc.startsWith("a1")) {
        h = Buffer.from(enc.slice(2).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      }
      if (/^https?:/i.test(h)) out.push({ url: h, titulo: limpa(m[2]) });
    } catch {
      /* ignora */
    }
  }
  return out;
}

function semAcento(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function tavily(q: string, notas: string[]): Promise<Res[]> {
  const key = (process.env.TAVILY_API_KEY ?? "").trim();
  if (!key || key.startsWith("${")) return [];
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query: q, search_depth: "basic", max_results: 8, include_answer: false, country: "brazil" }),
    });
    const data = (await res.json().catch(() => ({}))) as { results?: Array<{ url?: string; title?: string }>; detail?: unknown };
    if (!res.ok) {
      notas.push(`tavily: HTTP ${res.status}`);
      return [];
    }
    return (data.results ?? []).filter((r) => r.url).map((r) => ({ url: r.url as string, titulo: r.title ?? "" }));
  } catch (e) {
    notas.push(`tavily: ${(e as Error).message}`);
    return [];
  }
}

function chave(nome: string): string {
  const k = (process.env[nome] ?? "").trim();
  return !k || k.startsWith("${") ? "" : k;
}

async function serper(q: string, notas: string[]): Promise<Res[]> {
  const key = chave("SERPER_API_KEY");
  if (!key) return [];
  try {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": key },
      body: JSON.stringify({ q, gl: "br", hl: "pt-br", num: 10 }),
    });
    const data = (await res.json().catch(() => ({}))) as { organic?: Array<{ link?: string; title?: string }> };
    if (!res.ok) {
      notas.push(`serper: HTTP ${res.status}`);
      return [];
    }
    return (data.organic ?? []).filter((r) => r.link).map((r) => ({ url: r.link as string, titulo: r.title ?? "" }));
  } catch (e) {
    notas.push(`serper: ${(e as Error).message}`);
    return [];
  }
}

async function exa(q: string, notas: string[]): Promise<Res[]> {
  const key = chave("EXA_API_KEY");
  if (!key) return [];
  try {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify({ query: q, numResults: 8, type: "auto" }),
    });
    const data = (await res.json().catch(() => ({}))) as { results?: Array<{ url?: string; title?: string }> };
    if (!res.ok) {
      notas.push(`exa: HTTP ${res.status}`);
      return [];
    }
    return (data.results ?? []).filter((r) => r.url).map((r) => ({ url: r.url as string, titulo: r.title ?? "" }));
  } catch (e) {
    notas.push(`exa: ${(e as Error).message}`);
    return [];
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Insiste: cada fonte é tentada até 3 vezes (com pausa) antes de passar para a próxima.
async function insistir(nome: string, fn: () => Promise<Res[]>, notas: string[]): Promise<Res[]> {
  for (let i = 0; i < 3; i++) {
    const r = await fn();
    if (r.length) return r;
    if (i < 2) await espera(700 * (i + 1));
  }
  notas.push(`${nome}: sem resposta após 3 tentativas`);
  return [];
}

async function links(q: string, notas: string[]): Promise<Res[]> {
  // fontes com chave (grátis), na ordem; se uma não responder, tenta a próxima
  const fontes: Array<[string, () => Promise<Res[]>]> = [
    ["tavily", () => tavily(q, notas)],
    ["serper", () => serper(q, notas)],
    ["exa", () => exa(q, notas)],
  ];
  for (const [nome, fn] of fontes) {
    if (!chave(nome.toUpperCase() + "_API_KEY")) continue;
    const r = await insistir(nome, fn, notas);
    if (r.length) return r;
  }
  const qq = semAcento(q);
  try {
    const html = await buscar("https://html.duckduckgo.com/html/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `q=${encodeURIComponent(qq)}&kl=br-pt`,
    });
    const l = linksDuckDuckGo(html);
    if (l.length) return l;
    notas.push("ddg: sem resultados");
  } catch (e) {
    notas.push(`ddg: ${(e as Error).message}`);
  }
  try {
    const html = await buscar(`https://www.bing.com/search?q=${encodeURIComponent(qq)}&setlang=pt-BR&cc=BR&mkt=pt-BR`);
    const l = linksBing(html);
    if (l.length) return l;
    notas.push("bing: sem resultados");
  } catch (e) {
    notas.push(`bing: ${(e as Error).message}`);
  }
  return [];
}

// ---------- extração ----------
export function paraTexto(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|tr|h\d|br|td|th|dt|dd)>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

export function numero(s: string): number {
  let v = s.trim();
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  return parseFloat(v);
}

export function eanValido(c: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(c)) return false;
  if (c.length === 12 && /^(789|790)/.test(c)) return false; // EAN brasileiro cortado
  const d = c.split("").map(Number);
  const dv = d.pop()!;
  let soma = 0;
  d.reverse().forEach((n, i) => (soma += n * (i % 2 === 0 ? 3 : 1)));
  return (10 - (soma % 10)) % 10 === dv;
}

function tokens(produto: string): string[] {
  return Array.from(
    new Set(
      produto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2 && !PARADA.has(t) && !/^\d{6,}$/.test(t))
    )
  );
}

export function relevancia(produto: string, html: string): number {
  const tk = tokens(produto);
  if (!tk.length) return 0;
  const titulo = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") + " " + (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  const alvo = (titulo + " " + paraTexto(html).slice(0, 4000))
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return tk.filter((t) => alvo.includes(t)).length / tk.length;
}

export interface Campos {
  peso_g?: number;
  altura_cm?: number;
  largura_cm?: number;
  comprimento_cm?: number;
  diametro_cm?: number;
  ncm?: string;
  cest?: string;
  ean?: string;
}

export function extrair(html: string): Campos {
  return extrairDeTexto(paraTexto(html), html);
}

// Tabelas de ficha técnica de fabricante: "11793 REGISTRO ESFERA SOLD 25MM 10 160,5 7891960200028 7891960708609"
// (código, descrição, unidades por caixa, peso em gramas, EAN unitário, EAN da embalagem).
export function linhaDeTabela(texto: string, produto: string): { ean: string; ean_embalagem?: string; peso_g?: number; casou: number } | null {
  const tk = tokens(produto).filter((t) => !/^(pvc|tigre|amanco|krona|fortlev|docol)$/.test(t));
  let melhor: { ean: string; ean_embalagem?: string; peso_g?: number; casou: number } | null = null;
  for (const m of texto.matchAll(/(\d{1,4}(?:[.,]\d{1,2})?)\s+(789\d{10})(?:\s+(789\d{10}))?/g)) {
    if (!eanValido(m[2])) continue;
    const ini = Math.max(0, (m.index ?? 0) - 110);
    const antes = semAcento(texto.slice(ini, m.index ?? 0));
    const casou = tk.length ? tk.filter((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(antes) || antes.includes(t)).length / tk.length : 0;
    // medida/bitola do produto (ex.: 25mm, 3/4) tem que aparecer na linha
    const nums = tk.filter((t) => /\d/.test(t));
    if (!nums.every((t) => antes.includes(t))) continue;
    const peso = numero(m[1]);
    if (!melhor || casou > melhor.casou) {
      melhor = { ean: m[2], ean_embalagem: m[3] && eanValido(m[3]) ? m[3] : undefined, peso_g: peso > 0 && peso < 50000 ? peso : undefined, casou };
    }
  }
  return melhor && melhor.casou >= 0.75 ? melhor : null;
}

export function extrairDeTexto(textoBase: string, html = ""): Campos {
  let texto = textoBase;
  // dados estruturados escondidos no JSON da página (muitos sites carregam a ficha assim)
  const extra: string[] = [];
  for (const m of html.matchAll(/"(?:name|label|title|key)"\s*:\s*"(peso|altura|largura|comprimento|profundidade|di[âa]metro|ncm|cest|ean|gtin)[^"]{0,30}"\s*,\s*"(?:value|text|content)"\s*:\s*"([^"]{1,40})"/gi)) {
    extra.push(`${m[1]}: ${m[2]}`);
  }
  const w = html.match(/"weight"\s*:\s*(?:\{[^}]*?"value"\s*:\s*"?([\d.,]+)"?[^}]*?"unitCode"\s*:\s*"(KGM|GRM)"|"?([\d.,]+)\s*(kg|g)\b)/i);
  if (w) extra.push(w[1] ? `peso: ${w[1]} ${/KGM/i.test(w[2]) ? "kg" : "g"}` : `peso: ${w[3]} ${w[4]}`);
  if (extra.length) texto += " | " + extra.join(" | ");
  const c: Campos = {};

  // EAN: JSON-LD/atributos primeiro, depois "EAN: 789..."
  for (const m of html.matchAll(/["']gtin(?:8|12|13|14)?["']\s*:\s*["']?(\d{8,14})/gi)) {
    if (eanValido(m[1])) {
      c.ean = m[1];
      break;
    }
  }
  if (!c.ean) {
    for (const m of texto.matchAll(/(?:\bean\b|\bgtin\b|c[óo]digo de barras|c[óo]d\.? ?de barras)[^\d]{0,25}(\d{12,14})/gi)) {
      if (eanValido(m[1])) {
        c.ean = m[1];
        break;
      }
    }
  }

  const peso = texto.match(/peso(?: l[ií]quido| bruto| do produto| da embalagem| aproximado| unit[áa]rio)?[^\d]{0,22}([\d.,]+)\s*(kg|g|gramas|quilos?)\b/i);
  const pesoRot = texto.match(/peso(?: l[ií]quido| bruto| do produto| da embalagem| aproximado)?\s*\(?\s*(kg|g)\s*\)?[^\d]{0,15}([\d.,]+)/i);
  const pm = peso ? { n: numero(peso[1]), u: peso[2] } : pesoRot ? { n: numero(pesoRot[2]), u: pesoRot[1] } : null;
  if (pm) {
    let g = /^k|^quilo/i.test(pm.u) ? pm.n * 1000 : pm.n;
    if (!/^k|^quilo/i.test(pm.u) && g > 0 && g < 5) g = g * 1000; // "Peso (g) 0,23" em loja = 0,23 kg
    if (g > 0 && g < 200000) c.peso_g = Math.round(g * 10) / 10;
  }

  const medida = (rot: string): number | undefined => {
    const a = texto.match(new RegExp(`${rot}(?: do produto| da embalagem| total)?[^\\d]{0,22}([\\d.,]+)\\s*(mm|cm|m)\\b`, "i"));
    const b = texto.match(new RegExp(`${rot}(?: do produto| da embalagem| total)?\\s*\\(?\\s*(mm|cm|m)\\s*\\)?[^\\d]{0,15}([\\d.,]+)`, "i"));
    const m = a ? [a[0], a[1], a[2]] : b ? [b[0], b[2], b[1]] : null;
    if (!m) return undefined;
    const n = numero(m[1]);
    const cm = /^mm/i.test(m[2]) ? n / 10 : /^m$/i.test(m[2]) ? n * 100 : n;
    return cm > 0 && cm < 1000 ? Math.round(cm * 100) / 100 : undefined;
  };
  // "8 cm (largura) x 10 cm (comprimento) x 10 cm (altura)"
  const tri = [...texto.matchAll(/([\d.,]+)\s*(mm|cm)\s*\(\s*(largura|altura|comprimento|profundidade)\s*\)/gi)];
  for (const t of tri) {
    const n = numero(t[1]);
    const cm = /^mm/i.test(t[2]) ? n / 10 : n;
    const k = /larg/i.test(t[3]) ? "largura_cm" : /alt/i.test(t[3]) ? "altura_cm" : "comprimento_cm";
    if (cm > 0 && cm < 1000) (c as Record<string, number>)[k] = Math.round(cm * 100) / 100;
  }
  // "6cm x 9cm x 10cm" (ordem não informada: vale para a caixa, só o volume importa)
  const x3 = texto.match(/dimens[õo]es[^\d]{0,6}([\d.,]+)\s*(mm|cm)?\s*[x×]\s*([\d.,]+)\s*(?:mm|cm)?\s*[x×]\s*([\d.,]+)\s*(mm|cm)/i);
  if (x3 && c.altura_cm === undefined && c.largura_cm === undefined && c.comprimento_cm === undefined) {
    const f = /^mm/i.test(x3[5]) ? 0.1 : 1;
    const v = [x3[1], x3[3], x3[4]].map((t) => Math.round(numero(t) * f * 100) / 100);
    if (v.every((n) => n > 0 && n < 1000)) [c.altura_cm, c.largura_cm, c.comprimento_cm] = v;
  }
  c.altura_cm = c.altura_cm ?? medida("altura");
  c.largura_cm = c.largura_cm ?? medida("largura");
  c.comprimento_cm = c.comprimento_cm ?? medida("comprimento") ?? medida("profundidade");
  c.diametro_cm = medida("di[âa]metro");

  const ncm = texto.match(/\bncm\b[^\d]{0,15}(\d{4}\.?\d{2}\.?\d{2})/i);
  if (ncm) c.ncm = ncm[1].replace(/\./g, "");
  const cest = texto.match(/\bcest\b[^\d]{0,15}(\d{2}\.?\d{3}\.?\d{2})/i);
  if (cest) c.cest = cest[1].replace(/\./g, "");

  for (const k of Object.keys(c) as Array<keyof Campos>) if (c[k] === undefined) delete c[k];
  return c;
}

const ROTULO: Record<keyof Campos, string> = {
  peso_g: "peso (gramas)",
  altura_cm: "altura (cm)",
  largura_cm: "largura (cm)",
  comprimento_cm: "comprimento (cm)",
  diametro_cm: "diâmetro (cm)",
  ncm: "NCM",
  cest: "CEST",
  ean: "EAN",
};

export interface ItemCatalogo {
  name: string;
  attributes: Array<{ id?: string; name?: string; value?: string }>;
}

// Dados do catálogo do Mercado Livre (grátis, pela conta já conectada): EAN (GTIN) e,
// quando existir, peso e medidas. Só vale se o nome do catálogo combina com o produto.
export function dadosDoCatalogo(produto: string, itens: ItemCatalogo[]): { campos: Campos; exato: boolean; nome: string } | null {
  const tk = tokens(produto).filter((t) => t !== "pvc"); // "PVC" quase nunca está no nome do catálogo
  let melhor: { it: ItemCatalogo; casou: number } | null = null;
  for (const it of itens) {
    const alvo = semAcento(it.name ?? "");
    const casou = tk.filter((t) => alvo.includes(t)).length / Math.max(tk.length, 1);
    if (!melhor || casou > melhor.casou) melhor = { it, casou };
  }
  if (!melhor || melhor.casou < 0.6) return null;
  const exato = melhor.casou >= 0.85;
  const c: Campos = {};
  for (const a of melhor.it.attributes ?? []) {
    const rot = semAcento(`${a.id ?? ""} ${a.name ?? ""}`);
    const v = String(a.value ?? "");
    if (/gtin|ean|codigo de barras/.test(rot)) {
      const e = v.match(/\d{8,14}/g)?.find(eanValido);
      if (e && !c.ean) c.ean = e;
    } else if (/peso|weight/.test(rot)) {
      const m = v.match(/([\d.,]+)\s*(kg|g)\b/i);
      if (m) {
        const n = numero(m[1]);
        c.peso_g = /^k/i.test(m[2]) ? n * 1000 : n;
      }
    } else if (/altura|height/.test(rot)) {
      const m = v.match(/([\d.,]+)\s*(mm|cm|m)\b/i);
      if (m) c.altura_cm = (/^mm/i.test(m[2]) ? 0.1 : /^m$/i.test(m[2]) ? 100 : 1) * numero(m[1]);
    } else if (/largura|width/.test(rot)) {
      const m = v.match(/([\d.,]+)\s*(mm|cm|m)\b/i);
      if (m) c.largura_cm = (/^mm/i.test(m[2]) ? 0.1 : /^m$/i.test(m[2]) ? 100 : 1) * numero(m[1]);
    } else if (/comprimento|length/.test(rot)) {
      const m = v.match(/([\d.,]+)\s*(mm|cm|m)\b/i);
      if (m) c.comprimento_cm = (/^mm/i.test(m[2]) ? 0.1 : /^m$/i.test(m[2]) ? 100 : 1) * numero(m[1]);
    } else if (/\bncm\b/.test(rot)) {
      const d = v.replace(/\D/g, "");
      if (d.length === 8) c.ncm = d;
    }
  }
  return Object.keys(c).length ? { campos: c, exato, nome: melhor.it.name } : null;
}

export async function pesquisarDadosProduto(produto: string, catalogo?: (q: string) => Promise<ItemCatalogo[]>): Promise<Resultado> {
  const doCatalogo = catalogo ? catalogo(produto).catch(() => [] as ItemCatalogo[]) : Promise.resolve([] as ItemCatalogo[]);
  // código do fornecedor (ex.: 450890) não existe na internet: fora da busca e da comparação
  const limpo = produto.replace(/\b\d{6,}\b/g, " ").replace(/\s+/g, " ").trim() || produto;
  const consultas = [`${limpo} ficha técnica pdf`, limpo, `${limpo} comprar`];
  const tk = tokens(limpo);
  const notas: string[] = [];
  const amostra: string[] = [];
  const todos: Res[] = [];
  const urls: string[] = [];
  const escolher = (minimo: number) => {
    const vistos = new Set<string>();
    const out: string[] = [];
    for (const r of todos) {
      const h = host(r.url);
      const pdf = /\.pdf(\?|$)/i.test(r.url);
      if (PULAR.test(r.url) || (!pdf && vistos.has(h)) || vistos.has(r.url)) continue;
      // só abre resultado cujo título/endereço combina com o produto (evita site sem relação);
      // PDF de fabricante (ficha técnica) tem título genérico, então exige menos
      const alvo = semAcento(r.titulo + " " + r.url);
      const casou = tk.filter((t) => alvo.includes(t)).length / Math.max(tk.length, 1);
      if (casou < (pdf ? 0.15 : minimo)) continue;
      vistos.add(pdf ? r.url : h);
      out.push(r.url);
    }
    return out;
  };
  for (const q of consultas) {
    const lista = await links(q, notas);
    for (const r of lista) {
      if (amostra.length < 4) amostra.push(`${host(r.url)}: ${r.titulo.slice(0, 50)}`);
      todos.push(r);
    }
    if (escolher(0.5).length >= 6) break;
  }
  // se nenhum resultado combinou bem, aceita os que combinam um pouco menos
  urls.push(...(escolher(0.5).length ? escolher(0.5) : escolher(0.34)));
  const cat = dadosDoCatalogo(produto, await doCatalogo);
  if (!urls.length && !cat) {
    throw new Error(
      `A pesquisa grátis não achou página do produto (${notas.join(" | ").slice(0, 120)}; resultados: ${amostra.join(" ; ").slice(0, 300)}). Próximo passo: WebSearch e, por último, Gemini pelo Chrome.`
    );
  }

  interface Pag {
    u: string;
    pdf: boolean;
    texto: string;
    html: string;
    rel: number;
  }
  const paginas = await Promise.all(
    urls.slice(0, 6).map(async (u): Promise<Pag | null> => {
      try {
        if (/\.pdf(\?|$)/i.test(u)) {
          const texto = await buscarPdf(u);
          return { u, pdf: true, texto, html: "", rel: 1 };
        }
        const html = await buscar(u, {}, 8000);
        return { u, pdf: false, texto: paraTexto(html), html, rel: relevancia(limpo, html) };
      } catch {
        return null;
      }
    })
  );
  const lidas = paginas.filter((p): p is Pag => p !== null && p.texto.length > 300);

  const achou: Record<string, Achado> = {};
  const poe = (k: keyof Campos | "ean_embalagem", valor: string | number, site: string, parecido: boolean) => {
    const rot = k === "ean_embalagem" ? "EAN da embalagem" : ROTULO[k];
    if (!(rot in achou)) achou[rot] = { valor, site, ...(parecido ? { parecido: true } : {}) };
  };

  // 0º: catálogo do Mercado Livre
  if (cat) {
    for (const k of Object.keys(cat.campos) as Array<keyof Campos>) {
      if (k === "ean") continue; // EAN do catálogo do ML erra muito: só vale se outra fonte confirmar (abaixo)
      const v = cat.campos[k];
      poe(k, typeof v === "number" ? Math.round(v * 100) / 100 : String(v), "catálogo Mercado Livre", !cat.exato);
    }
  }
  // 1º: tabelas de ficha técnica de fabricante (EAN e peso oficiais do item exato)
  for (const p of lidas.filter((x) => x.pdf)) {
    const l = linhaDeTabela(p.texto, limpo);
    if (!l) continue;
    poe("ean", l.ean, host(p.u) + " (ficha técnica)", false);
    if (l.ean_embalagem) poe("ean_embalagem", l.ean_embalagem, host(p.u) + " (ficha técnica)", false);
    if (l.peso_g) poe("peso_g", l.peso_g, host(p.u) + " (ficha técnica)", false);
  }
  // 2º: páginas de loja/fabricante, da mais parecida com o produto para a menos.
  // Medidas (altura/largura/comprimento/diâmetro) saem TODAS da mesma página, para não
  // misturar a caixa de um site com a largura da fita de outro.
  const DIMS: Array<keyof Campos> = ["altura_cm", "largura_cm", "comprimento_cm", "diametro_cm"];
  const lojas = lidas
    .filter((x) => !x.pdf && x.rel >= 0.4)
    .sort((a, b) => b.rel - a.rel)
    .map((p) => ({ p, exato: p.rel >= 0.7, campos: extrairDeTexto(p.texto, p.html) }));
  const melhorDims = [...lojas]
    .filter((l) => DIMS.some((d) => d in l.campos) && !DIMS.some((d) => ROTULO[d] in achou))
    .sort((a, b) => DIMS.filter((d) => d in b.campos).length - DIMS.filter((d) => d in a.campos).length || Number(b.exato) - Number(a.exato))[0];
  if (melhorDims) {
    for (const d of DIMS) if (d in melhorDims.campos) poe(d, melhorDims.campos[d] as number, host(melhorDims.p.u), !melhorDims.exato);
  }
  for (const l of lojas) {
    for (const k of Object.keys(l.campos) as Array<keyof Campos>) {
      if (DIMS.includes(k)) continue;
      if (k === "ean" && !l.exato) continue; // EAN só de página do produto exato
      poe(k, l.campos[k] as string | number, host(l.p.u), !l.exato);
    }
  }
  // EAN do catálogo só vale se aparece em ficha técnica/página lida
  const eanCat = cat?.campos.ean;
  let eanNaoConf: string | undefined;
  if (eanCat) {
    const fonte = lidas.find((p) => p.texto.replace(/\D/g, " ").includes(eanCat) || p.texto.includes(eanCat));
    if (fonte && !("EAN" in achou)) poe("ean", eanCat, `catálogo Mercado Livre + ${host(fonte.u)}`, false);
    else if (!("EAN" in achou)) eanNaoConf = eanCat;
  }
  const camposTodos = [...(Object.values(ROTULO) as string[])];
  const nao_achei = camposTodos.filter((r) => !(r in achou));
  const diag = Object.keys(achou).length
    ? undefined
    : lidas.map((p) => `${host(p.u)}${p.pdf ? " (pdf)" : ""} rel=${p.rel.toFixed(2)} ${Math.round(p.texto.length / 1000)}kb`).slice(0, 8);
  return {
    ...(diag ? { diag } : {}),
    achou,
    nao_achei,
    paginas_lidas: lidas.length,
    ...(eanNaoConf ? { ean_catalogo_nao_confirmado: eanNaoConf, aviso: "EAN do catálogo do Mercado Livre NÃO está confirmado em outra fonte (o catálogo traz EAN errado com frequência): não use sem confirmar." } : {}),
    ...(!eanNaoConf && lidas.length === 0 && Object.keys(achou).length === 0 ? { aviso: "Abriu a busca mas nenhuma página respondeu (sites podem estar bloqueando)." } : {}),
  };
}
