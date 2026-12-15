import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const BLOQUEADOS = ["shutterstock", "alamy", "istockphoto", "gettyimages", "depositphotos", "123rf", "dreamstime", "adobestock", "pinterest", "freepik", "vecteezy", "alamyimages"];
const MIN_LADO = 500;
const MINIMO_TOTAL = 3;
const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function get(url, headers = {}, ms = 15000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal: c.signal, redirect: "follow" }); }
  finally { clearTimeout(t); }
}

async function buscaDuck(q) {
  const r = await get(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`);
  const html = await r.text();
  const m = html.match(/vqd=["']?([\d-]+)["']?/);
  if (!m) throw new Error("sem vqd");
  const u = `https://duckduckgo.com/i.js?l=br-pt&o=json&q=${encodeURIComponent(q)}&vqd=${m[1]}&f=,,,,,&p=1`;
  const j = await (await get(u, { Referer: "https://duckduckgo.com/", Accept: "application/json" })).json();
  return (j.results || []).map(x => ({ url: x.image, w: x.width, h: x.height, fonte: x.source || x.url || "", titulo: x.title || "" }));
}

async function buscaBing(q) {
  const r = await get(`https://www.bing.com/images/async?q=${encodeURIComponent(q)}&first=0&count=40&adlt=off&mkt=pt-BR`);
  const html = (await r.text()).replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const out = [];
  for (const m of html.matchAll(/"murl":"(https?:[^"]+)"[^}]*?"t":"([^"]*)"/g)) out.push({ url: m[1], w: 0, h: 0, fonte: "", titulo: m[2] });
  if (!out.length) for (const m of html.matchAll(/"murl":"(https?:[^"]+)"/g)) out.push({ url: m[1], w: 0, h: 0, fonte: "", titulo: "" });
  return out;
}


// Impressão digital da imagem (dHash 9x8): fotos iguais ou quase iguais dão
// números muito próximos. Também mede o tamanho real e se o fundo é branco
// (bordas claras), que é o que o Mercado Livre quer na primeira foto.
function analisa(buf) {
  let img;
  try {
    if (buf[0] === 0xff && buf[1] === 0xd8) img = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    else if (buf[0] === 0x89 && buf[1] === 0x50) img = PNG.sync.read(buf);
    else return null;
  } catch { return null; }
  const { width: W, height: H, data } = img;
  // área do produto sem a margem branca/transparente (o ML mede isso)
  const claro = (x, y) => { const i = (y * W + x) * 4; return data[i + 3] < 20 || (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240); };
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  const pb = Math.max(1, Math.floor(Math.min(W, H) / 400));
  for (let y = 0; y < H; y += pb) for (let x = 0; x < W; x += pb) {
    if (claro(x, y)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const gray = (ax0, ay0, ax1, ay1) => {
    let t = 0, n = 0;
    for (let y = ay0; y < ay1; y++) for (let x = ax0; x < ax1; x++) {
      const i = (y * W + x) * 4;
      t += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; n++;
    }
    return n ? t / n : 0;
  };
  // impressão digital do RECORTE: a mesma foto com margem diferente (outra loja) dá o mesmo hash
  const g = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) {
    const ax0 = x0 + Math.floor(c * cw / 9), ay0 = y0 + Math.floor(r * ch / 8);
    g.push(gray(ax0, ay0, Math.max(x0 + Math.floor((c + 1) * cw / 9), ax0 + 1), Math.max(y0 + Math.floor((r + 1) * ch / 8), ay0 + 1)));
  }
  const bits = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) bits.push(g[r * 9 + c] > g[r * 9 + c + 1] ? 1 : 0);
  const bx = Math.max(1, Math.floor(W * 0.04)), by = Math.max(1, Math.floor(H * 0.04));
  let claros = 0, total = 0;
  const passo = Math.max(1, Math.floor(Math.min(W, H) / 200));
  for (let y = 0; y < H; y += passo) for (let x = 0; x < W; x += passo) {
    if (x >= bx && x < W - bx && y >= by && y < H - by) continue;
    const i = (y * W + x) * 4;
    if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) claros++;
    total++;
  }
  return { bits, w: W, h: H, cw, ch, branco: total ? claros / total : 0 };
}
// regra do Mercado Livre: produto (sem margem) com 500 px num lado e 250 no outro
const tamanhoOk = a => Math.max(a.cw, a.ch) >= 500 && Math.min(a.cw, a.ch) >= 250 && Math.max(a.w, a.h) / Math.min(a.w, a.h) <= 3;
function decodifica(buf) {
  try {
    if (buf[0] === 0xff && buf[1] === 0xd8) return jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    if (buf[0] === 0x89 && buf[1] === 0x50) return PNG.sync.read(buf);
  } catch {}
  return null;
}

// Uma imagem pequena com todas as fotos salvas, na ordem da lista, para o
// Claude OLHAR e confirmar que cada uma é exatamente o produto (barato: 1 imagem).
function mosaico(arquivos) {
  arquivos = arquivos.slice(0, 12);
  const T = 220, cols = Math.min(3, arquivos.length), rows = Math.ceil(arquivos.length / cols);
  const W = cols * T, H = rows * T, out = Buffer.alloc(W * H * 4, 255);
  arquivos.forEach((f, k) => {
    let img = null;
    try { img = decodifica(fs.readFileSync(f)); } catch {}
    const ox = (k % cols) * T, oy = Math.floor(k / cols) * T;
    // moldura cinza separando as fotos
    for (let i = 0; i < T; i++) for (const [x, y] of [[ox + i, oy], [ox + i, oy + T - 1], [ox, oy + i], [ox + T - 1, oy + i]]) {
      const j = (y * W + x) * 4; out[j] = out[j + 1] = out[j + 2] = 160;
    }
    if (!img) return;
    const esc = Math.min((T - 8) / img.width, (T - 8) / img.height);
    const w = Math.max(1, Math.floor(img.width * esc)), h = Math.max(1, Math.floor(img.height * esc));
    const dx = ox + Math.floor((T - w) / 2), dy = oy + Math.floor((T - h) / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / esc)), sy = Math.min(img.height - 1, Math.floor(y / esc));
      const si = (sy * img.width + sx) * 4, di = ((dy + y) * W + dx + x) * 4;
      out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
    }
  });
  return jpeg.encode({ data: out, width: W, height: H }, 70).data.toString("base64");
}


// ---------- Gemini: conferir se a foto é do MESMO produto da foto do fornecedor ----------
// chave: a do Buscador; se vazia, a do plugin do Mercado Livre (arquivo só do usuário)
// Fotos são trabalho do Claude, não do Gemini (decisão do Khalil, 15/12): o
// Buscador não chama o Gemini, a não ser que BUSCADOR_USAR_GEMINI=1. Assim
// não gasta crédito e fica rápido; o Claude confere a imagem que volta.
const GKEY = () => {
  if ((process.env.BUSCADOR_USAR_GEMINI || "").trim() !== "1") return "";
  const v = (process.env.GEMINI_API_KEY || "").trim();
  return v && !v.startsWith("${") ? v : "";
};
const GMODELOS = () => { const e = (process.env.GEMINI_MODELS || "").trim(); return e && !e.startsWith("${") ? e.split(",").map(x => x.trim()).filter(Boolean) : ["gemini-3.7-flash", "gemini-3.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"]; };

// reduz a imagem (lado maior 384: o Gemini cobra o mínimo por imagem até esse
// tamanho e ainda dá para comparar modelo, cor e formato) para gastar pouco
function reduz(buf, max = 384) {
  const img = decodifica(buf);
  if (!img) return null;
  const esc = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.floor(img.width * esc)), h = Math.max(1, Math.floor(img.height * esc));
  const out = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(img.width - 1, Math.floor(x / esc)), sy = Math.min(img.height - 1, Math.floor(y / esc));
    const si = (sy * img.width + sx) * 4, di = (y * w + x) * 4;
    out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
  }
  return jpeg.encode({ data: out, width: w, height: h }, 80).data;
}

// Economia: o Gemini 3 pensa no nível alto por padrão e cobra o pensamento.
// Comparar fotos e achar páginas não precisa disso.
const SEM_PENSAR = new Set();
async function gemini(parts, opc = {}) {
  const key = GKEY();
  if (!key) throw new Error("sem chave do Gemini");
  const erros = [];
  for (const m of GMODELOS()) {
    for (let t = 0; t < 2; t++) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0, maxOutputTokens: 1500, ...(SEM_PENSAR.has(m) ? {} : { thinkingConfig: { thinkingLevel: opc.search ? "low" : "minimal" } }) }, ...(opc.search ? { tools: [{ google_search: {} }] } : {}) }),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status === 404) break;
        if (r.status === 400 && /think/i.test(j?.error?.message || "") && !SEM_PENSAR.has(m)) { SEM_PENSAR.add(m); t--; continue; }
        if (r.status === 400 && /api key/i.test(j?.error?.message || "")) throw new Error("chave do Gemini inválida");
        if (r.status === 401 || r.status === 403) throw new Error("chave do Gemini recusada ou sem saldo");
        if (!r.ok) { erros.push(`${m}: HTTP ${r.status}`); await new Promise(z => setTimeout(z, 1200 * (t + 1))); continue; }
        const txt = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("");
        if (txt) {
          if (!opc.search) return txt;
          const links = (j.candidates?.[0]?.groundingMetadata?.groundingChunks || []).map(c => c.web?.uri).filter(Boolean);
          return { txt, links };
        }
      } catch (e) { if (/chave/.test(e.message)) throw e; erros.push(`${m}: ${e.message}`); }
    }
  }
  throw new Error("Gemini não respondeu: " + erros.join(" | ").slice(0, 200));
}

// Compara cada candidata com a foto do fornecedor (a referência, sempre certa).
// Devolve um Set com os números (0..n-1) das candidatas que são o MESMO produto.
async function conferirComReferencia(produto, refBuf, cands) {
  const ref = reduz(refBuf);
  if (!ref) throw new Error("não consegui ler a foto do fornecedor");
  const parts = [{ text:
    `Produto: ${produto}.\nA IMAGEM REF abaixo é a foto OFICIAL do fornecedor (sempre correta). Depois vêm as candidatas, numeradas.\n` +
    `Para cada candidata diga se mostra EXATAMENTE o mesmo produto da REF: mesma marca, mesmo modelo, mesmo formato, mesma cor e mesma medida/capacidade. ` +
    `Outro modelo da mesma linha, outra cor, outra medida, kit diferente, embalagem de outra marca, pessoa, ambiente sem o produto ou desenho = igual:false. Na dúvida, igual:false.\n` +
    `Responda SÓ com JSON: [{"n":0,"igual":true,"motivo":"curto"}, ...]` }, { text: "REF:" }, { inlineData: { mimeType: "image/jpeg", data: ref.toString("base64") } }];
  const ok = [];
  cands.forEach((c, i) => {
    const r = reduz(c.buf);
    if (!r) return;
    parts.push({ text: `Candidata ${i}:` }, { inlineData: { mimeType: "image/jpeg", data: r.toString("base64") } });
    ok.push(i);
  });
  if (!ok.length) return { iguais: new Set(), motivos: {} };
  const txt = await gemini(parts);
  const m = txt.match(/\[[\s\S]*\]/);
  if (!m) throw new Error("resposta do Gemini sem JSON");
  const arr = JSON.parse(m[0]);
  const iguais = new Set(), motivos = {};
  for (const x of arr) { if (x && Number.isInteger(x.n)) { motivos[x.n] = String(x.motivo || "").slice(0, 80); if (x.igual === true) iguais.add(x.n); } }
  return { iguais, motivos };
}


// Pergunta ao Gemini (com Google) onde estão as páginas do MODELO EXATO (fabricante, lojas grandes)
// e devolve os endereços (texto + páginas que ele usou na pesquisa).
async function paginasComGemini(produto, marca, modelo, codigo) {
  const r = await gemini([{ text:
    `Pesquise no Google (Brasil) páginas de produto do item EXATO: ${produto}${marca ? ", marca " + marca : ""}${modelo ? ", modelo/código " + modelo : ""}${codigo ? ", código do fornecedor " + codigo : ""}.\n` +
    `Quero até 6 endereços (URL completos) de páginas que mostrem fotos profissionais DESTE modelo: site do fabricante primeiro, depois Leroy Merlin, Telhanorte, Mercado Livre, Amazon, lojas de material de construção. ` +
    `Não inclua páginas de outro modelo, outra cor ou outra medida. Responda só com as URLs, uma por linha.` }], { search: true });
  const urls = [...String(r.txt).matchAll(/https?:\/\/[^\s)\]>"']+/g)].map(m => m[0].replace(/[.,;]+$/, ""));
  return [...new Set([...urls, ...r.links])].slice(0, 10);
}

// Imagens de uma página (og:image, JSON-LD e <img> grandes), para páginas achadas pelo Gemini
async function imagensDePagina(url, soPrincipal = false) {
  const r = await get(url, {}, 12000);
  const html = await r.text();
  const base = new URL(r.url || url);
  const achadas = [];
  const add = u => { try { const a = new URL(u.replace(/&amp;/g, "&"), base).href; if (/^https?:/.test(a) && !achadas.includes(a)) achadas.push(a); } catch {} };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)[^"']*["'][^>]+content=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)/gi)) add(m[1]);
  for (const m of html.matchAll(/"image"\s*:\s*(\[[^\]]*\]|"[^"]+")/g)) for (const u of m[1].matchAll(/"(https?:[^"]+)"/g)) add(u[1]);
  // sem o Gemini para conferir, só a foto principal da página (og:image / dados do produto)
  if (!soPrincipal) for (const m of html.matchAll(/<img[^>]+(?:data-zoom-image|data-large|data-src|src)=["']([^"']+\.(?:jpe?g|png)[^"']*)["']/gi)) add(m[1]);
  return achadas.filter(u => !/logo|icon|sprite|banner|avatar|placeholder|loading|badge|selo|google-?play|app-?store|apple|android|pagamento|payment|bandeira|cartao|cartoes|whatsapp|facebook|instagram|youtube|footer|rodape|qrcode|qr-code|frete|seguranca|certificado|reclame|ebit/i.test(u)).slice(0, 14);
}

function hashDe(buf) { const a = analisa(buf); return a ? a.bits : null; }
function distancia(a, b) { let d = 0; for (let i = 0; i < 64; i++) if (a[i] !== b[i]) d++; return d; }
const LIMITE_IGUAL = 10; // até 10 de 64 diferenças = mesma foto (mesma posição)
function repetida(h, lista) { return lista.some(o => distancia(h, o) <= LIMITE_IGUAL); }

function extDe(tipo, url) {
  if (/jpeg|jpg/.test(tipo)) return ".jpg";
  if (/png/.test(tipo)) return ".png";
  if (/webp/.test(tipo)) return ".webp";
  const m = url.split("?")[0].match(/\.(jpe?g|png|webp)$/i);
  return m ? "." + m[1].toLowerCase().replace("jpeg", "jpg") : ".jpg";
}

function nomeSeguro(s) {
  return s.normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "foto";
}

const BASE = path.join(os.homedir(), "OneDrive", "Área de Trabalho", "Fotos d produtos");

function pastaReal(p) {
  if (p.startsWith("~")) p = path.join(os.homedir(), p.slice(1));
  // caminho relativo (ex.: "Utilitários") fica dentro da pasta base "Fotos d produtos"
  return path.isAbsolute(p) ? path.resolve(p) : path.resolve(BASE, p);
}

function unico(dir, base, ext) {
  let f = path.join(dir, base + ext), n = 2;
  while (fs.existsSync(f)) f = path.join(dir, `${base} ${n++}${ext}`);
  return f;
}

// Foto oficial do fornecedor pequena ou com muita margem (ex.: 500x500 da
// Eletroleste com a peça no meio): recorta a margem branca (6% de folga),
// amplia até 800 px e centraliza num quadrado branco. Nunca é descartada.
function recortaAmplia(buf) {
  const img = decodifica(buf);
  if (!img) return null;
  const { width: sw, height: sh, data: src } = img;
  let x0 = sw, x1 = -1, y0 = sh, y1 = -1;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y * sw + x) * 4;
    if (src[i + 3] < 20 || (src[i] > 240 && src[i + 1] > 240 && src[i + 2] > 240)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.06);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(sw - 1, x1 + pad); y1 = Math.min(sh - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.max(1, Math.min(6, 800 / Math.max(cw, ch)));
  const W = Math.round(cw * k), H = Math.round(ch * k), L = Math.max(W, H);
  const out = Buffer.alloc(L * L * 4, 255), ox = Math.floor((L - W) / 2), oy = Math.floor((L - H) / 2);
  const at = (xx, yy, c) => { const i = ((y0 + yy) * sw + (x0 + xx)) * 4; return src[i + 3] < 20 ? 255 : src[i + c]; };
  for (let y = 0; y < H; y++) {
    const fy = Math.min(ch - 1, Math.max(0, (y + 0.5) / k - 0.5)), ya = Math.floor(fy), yb = Math.min(ch - 1, ya + 1), dy = fy - ya;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) / k - 0.5)), xa = Math.floor(fx), xb = Math.min(cw - 1, xa + 1), dx = fx - xa;
      const o = ((y + oy) * L + (x + ox)) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(at(xa, ya, c) * (1 - dx) * (1 - dy) + at(xb, ya, c) * dx * (1 - dy) + at(xa, yb, c) * (1 - dx) * dy + at(xb, yb, c) * dx * dy);
      out[o + 3] = 255;
    }
  }
  return Buffer.from(jpeg.encode({ data: out, width: L, height: L }, 92).data);
}

async function baixa(url, dir, base, hashes, oficial = false) {
  let r = null;
  for (let t = 0; t < 3 && !r; t++) {
    try { const x = await get(url, { Referer: new URL(url).origin + "/" }, 20000); if (x.ok) r = x; else if (x.status < 500) break; } catch {}
    if (!r) await new Promise(z => setTimeout(z, 1500 * (t + 1)));
  }
  const tipo = r?.headers.get("content-type") || "";
  if (!r || !tipo.startsWith("image/")) throw new Error("Não consegui baixar a imagem: " + url);
  let buf = Buffer.from(await r.arrayBuffer());
  let a = analisa(buf);
  if (!a) throw new Error("formato sem prévia (não dá para conferir): " + url);
  let ext = extDe(tipo, url);
  if (!tamanhoOk(a) && oficial) {
    const novo = recortaAmplia(buf);
    if (novo) { buf = novo; a = analisa(buf) || a; ext = ".jpg"; }
  }
  if (!tamanhoOk(a)) throw new Error("pequena para o ML: " + url);
  if (repetida(a.bits, hashes)) return null;
  const f = unico(dir, base, ext);
  fs.writeFileSync(f, buf);
  hashes.push(a.bits);
  return f;
}

async function salvar(produto, pasta, nomeArquivo, quantidade, urls = [], marca, modelo, paginas = [], codigo) {
  const dir = pastaReal(pasta);
  fs.mkdirSync(dir, { recursive: true });
  const base = nomeSeguro(nomeArquivo || produto);
  const salvos = [];
  const hashes = [];
  // fotos já existentes na pasta com o mesmo nome também contam, para não repetir
  const existentes = [];
  for (const nome of fs.readdirSync(dir)) {
    if (!nome.startsWith(base)) continue;
    existentes.push(path.join(dir, nome));
    try { const h = hashDe(fs.readFileSync(path.join(dir, nome))); if (h) hashes.push(h); } catch {}
  }
  const avisos = [];
  const fontes = {};
  let refBuf = null; // foto do fornecedor: a referência, sempre certa
  // fotos da fonte oficial (ex.: Eletroleste) primeiro; se uma falhar, segue com a busca
  for (const u of urls) {
    try { const f = await baixa(u, dir, base, hashes, true); if (f) { salvos.push(f); fontes[f] = "fonte oficial " + new URL(u).hostname; if (!refBuf) refBuf = fs.readFileSync(f); } }
    catch (e) { avisos.push(/sem prévia/.test(e.message) ? "foto de " + new URL(u).hostname + " sem prévia: não salva" : /pequena/.test(e.message) ? "foto de " + new URL(u).hostname + " pequena demais para o ML" : "sem foto em " + new URL(u).hostname); }
  }
  if (!refBuf && existentes.length) { try { refBuf = fs.readFileSync(existentes[0]); } catch {} }
  const comGemini = Boolean(GKEY() && refBuf);
  if (!refBuf) avisos.push("sem foto do fornecedor na pasta: confira com atenção se as fotos são do modelo exato");
  // mínimo de 3 fotos diferentes no total (regra dos anúncios)
  quantidade = Math.max(quantidade, MINIMO_TOTAL - salvos.length - existentes.length);
  if (quantidade <= 0) return { salvos, avisos, fontes, existentes };
  // Só entra imagem cujo título/página FALA do produto: tem a primeira palavra
  // do nome (o tipo: "soquete", "cinta"…), a marca (se informada) e pelo menos
  // metade das palavras. Sem título = descartada. Nunca completa com qualquer
  // imagem para chegar a 3 (foi assim que entrou foto de cantor num anúncio).
  const VAZIAS = new Set(["de", "da", "do", "das", "dos", "para", "com", "e", "em", "a", "o", "kit", "pol", "x"]);
  const palavras = norm(produto).split(" ").filter(w => w.length >= 2 && !VAZIAS.has(w));
  const tipo = palavras[0];
  const exigidas = [marca, modelo].filter(Boolean).map(norm);
  const nota = c => { const t = norm(c.titulo + " " + c.fonte); return palavras.filter(w => t.includes(w)).length; };
  const confiavel = c => {
    const t = norm(c.titulo + " " + c.fonte);
    if (!norm(c.titulo)) return false;
    if (tipo && !t.includes(tipo)) return false;
    if (exigidas.some(e => !t.includes(e))) return false;
    return nota(c) >= Math.ceil(palavras.length / 2);
  };
  let cands = [];
  // páginas achadas pelo Gemini (modelo exato): as imagens delas entram primeiro
  if (GKEY() && refBuf && paginas.length === 0) {
    try { paginas = [...paginas, ...(await paginasComGemini(produto, marca, modelo, codigo))]; } catch (e) { avisos.push("Gemini não achou páginas (" + String(e.message).slice(0, 60) + "): usei só a busca de imagens"); }
  }
  const listas = await Promise.all(paginas.slice(0, 8).map(async pg => {
    try { const host = new URL(pg).hostname; return (await imagensDePagina(pg, !comGemini)).map(u => ({ url: u, w: 0, h: 0, fonte: host, titulo: produto, pagina: true })); } catch { return []; }
  }));
  for (const l of listas) cands.push(...l);
  const bloq = c => !c.url || BLOQUEADOS.some(b => (c.url + c.fonte).toLowerCase().includes(b));
  cands = cands.filter(c => !bloq(c));
  if (!cands.length || cands.length < 6) {
    for (const fn of [buscaDuck, buscaBing]) {
      let l = [];
      try { l = await fn(produto); } catch { l = []; }
      // com foto do fornecedor + Gemini: aceita qualquer resultado (o Gemini confere); sem: só os que falam do produto
      l = l.filter(c => !bloq(c) && (comGemini || confiavel(c)));
      cands.push(...l);
      if (l.length) break;
    }
  }
  if (!cands.length) {
    if (salvos.length) return { salvos, avisos: [...avisos, "busca na internet sem resultado"], fontes, existentes };
    throw new Error("Nenhuma foto CONFIÁVEL achada para: " + produto + ". NÃO pergunte nem peça foto ao Khalil: chame de novo agora com outros termos (marca + modelo + código, nome popular, site do fabricante) até ter 3 fotos; se não existir foto real do modelo exato, use a IA de fotos do Mercado Livre. Não use foto de outro modelo.");
  }
  const grandes = cands.filter(c => !c.w || Math.min(c.w, c.h) >= MIN_LADO);
  const ordem = grandes
    .map((c, i) => ({ ...c, i, n: nota(c) }))
    .sort((a, b) => Number(!!b.pagina) - Number(!!a.pagina) || b.n - a.n || a.i - b.i)
    .slice(0, 24);
  // Baixa em lotes de 6 ao mesmo tempo (mais rápido), confere tamanho real e
  // repetição, e guarda as boas até ter o suficiente.
  const boas = [];
  for (let k = 0; k < ordem.length && boas.length < quantidade + (comGemini ? 6 : 2); k += 6) {
    const lote = await Promise.all(ordem.slice(k, k + 6).map(async c => {
      try {
        const r = await get(c.url, { Referer: new URL(c.url).origin + "/" }, 12000);
        const tipo = r.headers.get("content-type") || "";
        if (!r.ok || !tipo.startsWith("image/")) return null;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 15000) return null;
        const a = analisa(buf);
        if (!a) return null; // formato que não consigo conferir (ex.: webp)
        if (!tamanhoOk(a)) return null; // pequena demais para o ML (mede sem a margem branca)
        return { c, buf, tipo, a };
      } catch { return null; }
    }));
    for (const x of lote) {
      if (!x || repetida(x.a.bits, hashes)) continue; // mesma foto, mesma posição
      hashes.push(x.a.bits);
      boas.push(x);
    }
  }
  // Conferência: só fica a foto que o Gemini confirma ser o MESMO produto da foto do fornecedor.
  let boasOk = boas;
  if (comGemini && boas.length) {
    try {
      boasOk = [];
      const motivos = [];
      for (let k = 0; k < boas.length; k += 6) {
        const grupo = boas.slice(k, k + 6);
        const { iguais, motivos: mt } = await conferirComReferencia(produto, refBuf, grupo);
        grupo.forEach((x, i) => { if (iguais.has(i)) { x.conf = "conferida pelo Gemini: igual à foto do fornecedor"; boasOk.push(x); } else motivos.push(mt[i] || "diferente"); });
      }
      if (motivos.length) avisos.push(`${motivos.length} foto(s) da internet descartadas por não baterem com a do fornecedor`);
    } catch (e) {
      // sem conferir NÃO salva foto da internet: fica só a do fornecedor
      avisos.push("não consegui conferir as fotos da internet com o Gemini (" + String(e.message).slice(0, 80) + "): nenhuma foto da internet foi salva");
      boasOk = [];
    }
  }
  // Primeira foto: a de fundo branco mais relevante (o ML pede fundo branco).
  const escolhidas = boasOk.slice(0, Math.max(quantidade, 0));
  const iBranca = escolhidas.findIndex(x => x.a.branco >= 0.9);
  if (!salvos.length && iBranca > 0) escolhidas.unshift(...escolhidas.splice(iBranca, 1));
  for (const x of escolhidas) {
    const f = unico(dir, base, extDe(x.tipo, x.c.url));
    fs.writeFileSync(f, x.buf);
    salvos.push(f);
    fontes[f] = (x.c.titulo || "").slice(0, 70) + (x.c.fonte ? " | " + String(x.c.fonte).slice(0, 60) : "") + (x.conf ? " | " + x.conf : "");
  }
  if (!salvos.length && !existentes.length) throw new Error("Nenhuma foto CONFIÁVEL do produto (nenhum resultado fala do produto exato). NÃO peça foto ao Khalil: chame de novo agora com outros termos (marca + modelo + código, nome popular) até ter 3 fotos; sem foto real do modelo exato, use a IA de fotos do Mercado Livre. Não use foto de outro modelo.");
  const todas = [...existentes, ...salvos];
  if (!todas.some(f => { try { const a = analisa(fs.readFileSync(f)); return a && a.branco >= 0.9; } catch { return false; } })) {
    avisos.push("nenhuma com fundo branco");
  }
  if (todas.length < MINIMO_TOTAL) avisos.push(`só ${todas.length} foto(s) confiáveis; NÃO complete com outra imagem: OBRIGATÓRIO ter 3: chame de novo agora com outros termos (marca + modelo + código, nome popular) até completar; sem foto real do modelo exato, use a IA de fotos do Mercado Livre. NÃO pergunte ao Khalil`);
  return { salvos, avisos, fontes, existentes };
}

const server = new McpServer({ name: "buscador-fotos-ml", version: "1.12.1" });
server.tool(
  "salvar_foto_produto",
  "Busca fotos do MODELO EXATO, rápido e sem Gemini: usa como base as fotos do fornecedor já salvas na pasta (mesmo nome_arquivo; Eletroleste: também pelo codigo) e completa com fotos da internet cujo título/página cita a marca e o modelo. Nunca completa com outra imagem. Devolve UMA imagem com todas as fotos: o Claude olha e descarta (descartar_fotos) repetida, outro modelo, logo/selo, desenho ou ambiente. Chame 5 produtos ao mesmo tempo. Ainda faltando foto: IA de fotos do Mercado Livre (script_fotos_ia).",
  {
    produto: z.string().describe("Nome do produto: tipo primeiro (ex.: 'Soquete Vela 21mm Waft')"),
    pasta: z.string().describe("Subpasta de Fotos d produtos, ou caminho completo"),
    marca: z.string().optional().describe("Marca: a foto só entra se a página citar a marca"),
    modelo: z.string().optional().describe("Modelo/código do fabricante: a foto só entra se a página citar"),
    codigo: z.string().optional().describe("Código Eletroleste: salva a foto de lá também"),
    nome_arquivo: z.string().optional(),
    quantidade: z.number().int().min(0).max(10).optional().describe("Fotos extras (busca até 3 no total, só confiáveis)"),
    urls_imagem: z.array(z.string()).optional(),
    paginas_fotos: z.array(z.string()).optional().describe("Páginas com foto do modelo exato (fotos_paginas do preparar_lote / pesquisar_dados_produto): o plugin tira as imagens delas"),
    ver_fotos: z.boolean().optional().describe("Mostrar a imagem de conferência (padrão: só quando alguma foto não foi conferida pelo Gemini)"),
  },
  async ({ produto, pasta, marca, modelo, codigo, nome_arquivo, quantidade, urls_imagem, paginas_fotos, ver_fotos }) => {
    try {
      const urls = [...(urls_imagem || [])];
      if (codigo) urls.unshift(`https://www.eletroleste.com.br/images/produtos/${encodeURIComponent(codigo.trim())}_3.jpg`);
      const nome = nome_arquivo || (codigo ? `${produto} - ${codigo.trim()}` : produto);
      const r = await salvar(produto, pasta, nome, quantidade ?? 2, urls, marca, modelo, paginas_fotos || [], codigo);
      const { avisos, fontes } = r;
      // Fotos antigas com o mesmo nome também aparecem para conferir (pode ter sobrado foto errada).
      const f = [...(r.existentes || []).filter(x => fs.existsSync(x)), ...r.salvos];
      const lista = f.map((x, i) => `${i + 1}. ${path.basename(x)}  [${fontes?.[x] || "já estava na pasta"}]`).join("\n");
      const aviso = avisos.length ? "\nAVISO: " + avisos.join("; ") : "";
      const todasConferidas = r.salvos.length > 0 && r.salvos.every(x => /conferida pelo Gemini|fonte oficial/.test(fontes?.[x] || ""));
      const ver = ver_fotos === true || (ver_fotos !== false && !todasConferidas);
      const content = [{ type: "text", text: "OK " + path.dirname(f[0] || ".") + "\n" + lista + aviso +
        (ver ? "\nCONFIRA a imagem (fotos na ordem da lista, da esquerda para a direita): pessoa, outro produto, outra marca/medida, logo/selo ou desenho = descartar_fotos. Use na ficha só as que são EXATAMENTE o produto."
             : "\nTodas conferidas pelo Gemini contra a foto do fornecedor (sem imagem para economizar tokens).") }];
      if (ver) { try { content.push({ type: "image", data: mosaico(f), mimeType: "image/jpeg" }); } catch {} }
      return { content };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: String(e.message || e) }] };
    }
  }
);
server.tool(
  "descartar_fotos",
  "Apaga da pasta as fotos erradas (que não são exatamente o produto), para nunca irem para anúncio.",
  {
    pasta: z.string().describe("A mesma pasta usada em salvar_foto_produto"),
    arquivos: z.array(z.string()).min(1).describe("Nomes dos arquivos a apagar"),
  },
  async ({ pasta, arquivos }) => {
    const dir = pastaReal(pasta);
    const feitos = [], erros = [];
    for (const a of arquivos) {
      const f = path.resolve(dir, path.basename(a));
      if (!f.startsWith(dir + path.sep)) { erros.push(a); continue; }
      try { fs.unlinkSync(f); feitos.push(path.basename(f)); } catch { erros.push(a); }
    }
    return { content: [{ type: "text", text: `Apagadas: ${feitos.join(", ") || "nenhuma"}${erros.length ? "\nNão achei: " + erros.join(", ") : ""}` }] };
  }
);
await server.connect(new StdioServerTransport());
