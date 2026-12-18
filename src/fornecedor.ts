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


// "Disponível" na API do site (AvailableQuantity) NÃO quer dizer pronto para
// retirar: produto de encomenda também aparece com quantidade (99999) e o site
// mostra "Disponibilidade: encomenda / Disponível em 90 dias". O sinal real é o
// prazo da simulação de entrega do carrinho: pronta entrega = 0 a 2 dias úteis
// (0bd = retirada); encomenda = 90 dias úteis ou mais.
const SIMULACAO = "https://www.casamimosa.com.br/api/checkout/pub/orderForms/simulation";

function diasDoPrazo(t: string): number | null {
  const m = String(t ?? "").trim().match(/^(\d+)\s*(bd|d|h|m)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return /^(h|m)$/i.test(m[2]) ? 0 : n;
}

export async function prazoMimosa(itemId: string): Promise<{ retirada: "imediata" | "ENCOMENDA" | "nao_confirmado"; prazo_dias?: number }> {
  for (let t = 0; t < 2; t++) {
    try {
      const res = await fetch(SIMULACAO, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0 (JadyponHidro MCP)" },
        body: JSON.stringify({ items: [{ id: String(itemId), quantity: 1, seller: "1" }], country: "BRA", postalCode: "03561010" }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const o: any = await res.json();
      const dias = ((o?.logisticsInfo?.[0]?.slas ?? []) as Array<{ shippingEstimate?: string }>)
        .map((x) => diasDoPrazo(x.shippingEstimate ?? ""))
        .filter((x): x is number => x !== null);
      if (!dias.length) continue;
      const menor = Math.min(...dias);
      return { retirada: menor <= 2 ? "imediata" : "ENCOMENDA", prazo_dias: menor };
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return { retirada: "nao_confirmado" };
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
    itemId: String(item.itemId ?? ""),
    em_estoque_site: (oferta.AvailableQuantity ?? 0) > 0,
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
    produtos: await Promise.all(
      lista.slice(0, max).map(async (p) => {
        const c = compacto(p);
        const r = c.itemId && c.em_estoque_site ? await prazoMimosa(c.itemId) : { retirada: "ENCOMENDA" as const };
        const { itemId: _i, em_estoque_site: _e, ...resto } = c;
        return {
          ...resto,
          disponivel: r.retirada === "imediata",
          retirada: r.retirada === "imediata" ? "imediata (pronta entrega)" : r.retirada === "ENCOMENDA" ? `ENCOMENDA${"prazo_dias" in r && r.prazo_dias ? ` (${r.prazo_dias} dias úteis)` : ""}: NÃO ANUNCIAR` : "não confirmado: confira o aviso Disponibilidade na página antes de anunciar",
        };
      })
    ),
    regra:
      "SÓ anuncie produto com retirada = imediata (pronta entrega, para o Khalil buscar na hora). ENCOMENDA ou não confirmado: não escolha, não cadastre, não anuncie. Custo = custo_site (já é o maior preço). Fotos: passe TODAS em urls_imagem do Buscador de Fotos, na ordem, como referência; a 1ª é a principal. EAN daqui é do fornecedor: vale sem segunda fonte.",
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
        try { res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36", Referer: new URL(url).origin + "/", Accept: "image/*" } }); } catch { await new Promise((r) => setTimeout(r, 1500)); }
      }
      if (!res || !res.ok || !/^image\//.test(res.headers.get("content-type") ?? "image/")) { problemas.push(`foto ${i}: não baixou (${res?.status ?? "sem resposta"})`); continue; }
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

// Foto oficial pequena ou com muita margem branca (ex.: 500x500 da
// Eletroleste com a peça no meio; 340x314 na Casa Mimosa): recorta a margem
// (deixa 6% de folga) e amplia até o lado maior ter 800 px. Ela continua sendo
// a foto base do anúncio, como o Khalil pede, e passa na regra do ML.
function ampliar(arq: string): boolean {
  try {
    const buf = fs.readFileSync(arq);
    const png = buf[0] === 0x89;
    const img = png ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    const { width: sw, height: sh, data: src } = img;
    // caixa do produto (sem fundo branco)
    let x0 = sw, x1 = -1, y0 = sh, y1 = -1;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      if ((src[i + 3] ?? 255) < 20 || (src[i] > 240 && src[i + 1] > 240 && src[i + 2] > 240)) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return false;
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.06);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(sw - 1, x1 + pad); y1 = Math.min(sh - 1, y1 + pad);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const k = Math.min(6, 800 / Math.max(cw, ch));
    if (k <= 1 && cw === sw && ch === sh) return false;
    const W = Math.max(1, Math.round(cw * Math.max(k, 1))), H = Math.max(1, Math.round(ch * Math.max(k, 1)));
    const kk = W / cw;
    const out = Buffer.alloc(W * H * 4, 255);
    for (let y = 0; y < H; y++) {
      const fy = Math.min(ch - 1, Math.max(0, (y + 0.5) / kk - 0.5)), ya = Math.floor(fy), yb = Math.min(ch - 1, ya + 1), dy = fy - ya;
      for (let x = 0; x < W; x++) {
        const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) / kk - 0.5)), xa = Math.floor(fx), xb = Math.min(cw - 1, xa + 1), dx = fx - xa;
        const o = (y * W + x) * 4;
        const at = (xx: number, yy: number, c: number) => {
          const i = ((y0 + yy) * sw + (x0 + xx)) * 4;
          return (src[i + 3] ?? 255) < 20 ? 255 : src[i + c];
        };
        for (let c = 0; c < 3; c++)
          out[o + c] = Math.round(at(xa, ya, c) * (1 - dx) * (1 - dy) + at(xb, ya, c) * dx * (1 - dy) + at(xa, yb, c) * (1 - dx) * dy + at(xb, yb, c) * dx * dy);
        out[o + 3] = 255;
      }
    }
    // fundo quadrado branco (o ML prefere foto quadrada)
    const L = Math.max(W, H), q = Buffer.alloc(L * L * 4, 255);
    const ox = Math.floor((L - W) / 2), oy = Math.floor((L - H) / 2);
    for (let y = 0; y < H; y++) out.copy(q, ((y + oy) * L + ox) * 4, y * W * 4, (y + 1) * W * 4);
    const novo = jpeg.encode({ data: q, width: L, height: L }, 92).data;
    fs.writeFileSync(png ? arq.replace(/\.png$/i, ".jpg") : arq, novo);
    if (png) fs.unlinkSync(arq);
    return true;
  } catch {
    return false;
  }
}
