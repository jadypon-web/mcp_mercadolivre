import fs from "node:fs";
import path from "node:path";
import { findPhotosDir, fotoPequena, areaUtil } from "./photos.js";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
// Dados do fornecedor Casa Mimosa pela API pública do site (VTEX), sem
// navegador e sem gastar token com página: nome, marca, referência, EAN,
// preço (o maior entre preço e "de", regra do Khalil), fotos oficiais,
// especificações e link. As fotos daqui são a REFERÊNCIA do produto e vão
// primeiro no Buscador de Fotos (urls_imagem).

const BASE = "https://www.casamimosa.com.br/api/catalog_system/pub/products/search";

type Vtex = Record<string, any>;

// termo: busca de texto no caminho (/search/<termo>, o formato que o site aceita);
// fq: filtro por referência (?fq=alternateIds_RefId:<código>)
async function buscar(termo: string, fq?: string): Promise<Vtex[]> {
  const url = fq
    ? `${BASE}?fq=${encodeURIComponent(fq)}&_from=0&_to=5`
    : `${BASE}/${encodeURIComponent(termo)}?_from=0&_to=5`;
  let res: Response | null = null;
  for (let t = 0; t < 3 && !res; t++) {
    try {
      res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (JadyponHidro MCP)" },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
    }
  }
  if (!res) throw new Error("Site da Casa Mimosa não respondeu (3 tentativas). Tente de novo em 1 minuto.");
  if (!res.ok && res.status !== 206) return [];
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

function compacto(p: Vtex) {
  const item = (p.items ?? [])[0] ?? {};
  const oferta = item.sellers?.[0]?.commertialOffer ?? {};
  const preco = Math.max(Number(oferta.Price) || 0, Number(oferta.ListPrice) || 0);
  const specs: Record<string, string> = {};
  for (const nome of (p.allSpecifications ?? []) as string[]) {
    const v = p[nome];
    const t = Array.isArray(v) ? v.join(", ") : String(v ?? "");
    if (t && t.length < 120 && !/manual|bot(õ|o)es/i.test(nome)) specs[nome] = t;
    if (Object.keys(specs).length >= 15) break;
  }
  const fotos = ((item.images ?? []) as Array<{ imageUrl?: string }>)
    .map((i) => (i.imageUrl ?? "").split("?")[0])
    .filter(Boolean);
  const descricao = String(p.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return {
    nome: p.productName,
    marca: p.brand,
    referencia: p.productReference ?? item.referenceId?.[0]?.Value,
    ean: item.ean || undefined,
    custo_site: preco || undefined,
    disponivel: (oferta.AvailableQuantity ?? 0) > 0,
    unidades: item.unitMultiplier && item.unitMultiplier !== 1 ? item.unitMultiplier : undefined,
    fotos,
    especificacoes: Object.keys(specs).length ? specs : undefined,
    descricao: descricao ? descricao.slice(0, 600) : undefined,
    link: p.link,
  };
}

export async function dadosMimosa(busca: string, max = 3) {
  const q = busca.trim();
  let lista: Vtex[] = [];
  if (/^\d{3,}$/.test(q)) lista = await buscar("", `alternateIds_RefId:${q}`);
  if (!lista.length) lista = await buscar(q);
  if (!lista.length) {
    // nome longo às vezes não acha: tenta só as 4 primeiras palavras + marca/código
    const curto = q.split(/\s+/).slice(0, 4).join(" ");
    if (curto !== q) lista = await buscar(curto);
  }
  return {
    fonte: "Casa Mimosa (site, API pública)",
    produtos: lista.slice(0, max).map(compacto),
    regra:
      "Custo = custo_site (já é o maior preço). Fotos: passe TODAS em urls_imagem do Buscador de Fotos, na ordem, como referência; a 1ª é a principal. EAN daqui é do fornecedor: vale sem segunda fonte.",
  };
}

// Baixa as fotos oficiais do fornecedor direto na pasta de fotos (a 1ª é a
// foto base do anúncio). Não depende do Buscador de Fotos.
export async function salvarFotosFornecedor(urls: string[], pasta: string, nome: string) {
  const root = findPhotosDir();
  const dir = path.isAbsolute(pasta) ? pasta : root ? path.join(root, pasta) : null;
  if (!dir) throw new Error("Pasta Fotos d produtos não encontrada.");
  fs.mkdirSync(dir, { recursive: true });
  const salvas: string[] = [];
  const problemas: string[] = [];
  let i = 0;
  for (const url of urls.slice(0, 8)) {
    i++;
    try {
      let res: Response | null = null;
      for (let t = 0; t < 3 && !res; t++) {
        try { res = await fetch(url, { signal: AbortSignal.timeout(20000) }); } catch { await new Promise((r) => setTimeout(r, 1500)); }
      }
      if (!res || !res.ok) { problemas.push(`foto ${i}: não baixou`); continue; }
      const ext = /png/i.test(res.headers.get("content-type") ?? "") ? ".png" : ".jpg";
      let arq = path.join(dir, `${nome} fornecedor ${i}${ext}`);
      fs.writeFileSync(arq, Buffer.from(await res.arrayBuffer()));
      let p = fotoPequena(arq);
      if (p && ampliar(arq)) { if (/\.png$/i.test(arq)) arq = arq.replace(/\.png$/i, ".jpg"); p = fotoPequena(arq); }
      if (p) { fs.unlinkSync(arq); problemas.push(`foto ${i}: pequena demais ${p}`); continue; }
      salvas.push(path.basename(arq));
    } catch (e) {
      problemas.push(`foto ${i}: ${(e as Error).message.slice(0, 60)}`);
    }
  }
  return { pasta: dir, salvas, ...(problemas.length ? { problemas } : {}) };
}

// Foto oficial pequena (ex.: 340x314 na Casa Mimosa): amplia (bilinear) até o
// produto ter 500 px no lado maior e 250 no menor, no máximo 3x. Ela continua
// sendo a foto base do anúncio, como o Khalil pede.
function ampliar(arq: string): boolean {
  try {
    const buf = fs.readFileSync(arq);
    const png = buf[0] === 0x89;
    const img = png ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    const u = areaUtil(arq) ?? { w: img.width, h: img.height };
    const k = Math.max(520 / Math.max(u.w, u.h, 1), 260 / Math.max(Math.min(u.w, u.h), 1));
    if (k <= 1 || k > 3) return false;
    const W = Math.ceil(img.width * k), H = Math.ceil(img.height * k);
    const out = Buffer.alloc(W * H * 4, 255);
    const src = img.data, sw = img.width, sh = img.height;
    for (let y = 0; y < H; y++) {
      const fy = Math.min(sh - 1, (y + 0.5) / k - 0.5), y0 = Math.max(0, Math.floor(fy)), y1 = Math.min(sh - 1, y0 + 1), dy = Math.max(0, fy - y0);
      for (let x = 0; x < W; x++) {
        const fx = Math.min(sw - 1, (x + 0.5) / k - 0.5), x0 = Math.max(0, Math.floor(fx)), x1 = Math.min(sw - 1, x0 + 1), dx = Math.max(0, fx - x0);
        const o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = src[(y0 * sw + x0) * 4 + c], b = src[(y0 * sw + x1) * 4 + c], cc = src[(y1 * sw + x0) * 4 + c], d = src[(y1 * sw + x1) * 4 + c];
          out[o + c] = Math.round(a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + cc * (1 - dx) * dy + d * dx * dy);
        }
        out[o + 3] = 255;
      }
    }
    const novo = jpeg.encode({ data: out, width: W, height: H }, 92).data;
    fs.writeFileSync(png ? arq.replace(/\.png$/i, ".jpg") : arq, novo);
    if (png) fs.unlinkSync(arq);
    return true;
  } catch {
    return false;
  }
}
