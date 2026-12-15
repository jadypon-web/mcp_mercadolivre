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

async function links(q: string, notas: string[]): Promise<Res[]> {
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
        .filter((t) => t.length >= 2 && !PARADA.has(t))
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
  let texto = paraTexto(html);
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
    const g = /^k|^quilo/i.test(pm.u) ? pm.n * 1000 : pm.n;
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
  c.altura_cm = medida("altura");
  c.largura_cm = medida("largura");
  c.comprimento_cm = medida("comprimento") ?? medida("profundidade");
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

export async function pesquisarDadosProduto(produto: string): Promise<Resultado> {
  const consultas = [produto, `${produto} comprar`, `${produto} ficha técnica`];
  const tk = tokens(produto);
  const vistos = new Set<string>();
  const urls: string[] = [];
  const notas: string[] = [];
  const amostra: string[] = [];
  for (const q of consultas) {
    const lista = await links(q, notas);
    for (const r of lista) {
      const h = host(r.url);
      if (amostra.length < 4) amostra.push(`${h}: ${r.titulo.slice(0, 50)}`);
      if (PULAR.test(r.url) || vistos.has(h)) continue;
      // só abre resultado cujo título/endereço combina com o produto (evita site sem relação)
      const alvo = semAcento(r.titulo + " " + r.url);
      const casou = tk.filter((t) => alvo.includes(t)).length / Math.max(tk.length, 1);
      if (casou < 0.5) continue;
      vistos.add(h);
      urls.push(r.url);
    }
    if (urls.length >= 6) break;
  }
  if (!urls.length) {
    throw new Error(
      `A pesquisa grátis não achou página do produto (${notas.join(" | ").slice(0, 120)}; resultados: ${amostra.join(" ; ").slice(0, 300)}). Próximo passo: WebSearch e, por último, Gemini pelo Chrome.`
    );
  }

  const paginas = await Promise.all(
    urls.slice(0, 6).map(async (u) => {
      try {
        const html = await buscar(u, {}, 8000);
        return { u, html, rel: relevancia(produto, html) };
      } catch {
        return null;
      }
    })
  );
  const lidas = paginas.filter((p): p is NonNullable<typeof p> => p !== null && p.html.length > 500);

  const achou: Record<string, Achado> = {};
  // páginas mais parecidas com o produto primeiro
  for (const p of lidas.sort((a, b) => b.rel - a.rel)) {
    if (p.rel < 0.4) continue;
    const exato = p.rel >= 0.7;
    const campos = extrair(p.html);
    for (const k of Object.keys(campos) as Array<keyof Campos>) {
      if (k === "ean" && !exato) continue; // EAN só de página do produto exato
      if (ROTULO[k] in achou) continue; // páginas já vêm da mais parecida para a menos
      achou[ROTULO[k]] = { valor: campos[k] as string | number, site: host(p.u), ...(exato ? {} : { parecido: true }) };
    }
  }
  const nao_achei = (Object.values(ROTULO) as string[]).filter((r) => !(r in achou));
  const diag = Object.keys(achou).length
    ? undefined
    : lidas.map((p) => `${host(p.u)} rel=${p.rel.toFixed(2)} ${Math.round(p.html.length / 1000)}kb ${Object.keys(extrair(p.html)).join("/") || "-"}`).slice(0, 8);
  return {
    ...(diag ? { diag } : {}),
    achou,
    nao_achei,
    paginas_lidas: lidas.length,
    ...(lidas.length === 0 ? { aviso: "Abriu a busca mas nenhuma página respondeu (sites podem estar bloqueando)." } : {}),
  };
}
