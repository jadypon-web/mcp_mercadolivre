import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { meliPostForm } from "./meli-client.js";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

// Fotos locais: o usuário guarda as fotos de cada produto numa pasta do
// computador ("foto de produtos"). Em vez de mandar a imagem pelo chat
// (caro em tokens), o conector lê o arquivo direto da pasta.

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const SKIP_DIRS = new Set(["appdata", "node_modules", "windows", "program files", "program files (x86)"]);
const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function expandPath(p: string): string {
  return p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p;
}

function isDirEntry(dir: string, e: fs.Dirent): boolean {
  return e.isDirectory() || (e.isSymbolicLink() && isDir(path.join(dir, e.name)));
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function listDir(p: string): fs.Dirent[] {
  try {
    return fs.readdirSync(p, { withFileTypes: true });
  } catch {
    return [];
  }
}

let photosDirCache: string | null | undefined;

// ML_PHOTOS_DIR manda; senão procura uma pasta com "foto" e "produto" no nome
// dentro da pasta do usuário (inclusive OneDrive, Área de Trabalho, Documentos).
export function findPhotosDir(): string | null {
  if (photosDirCache !== undefined) return photosDirCache;
  const env = process.env.ML_PHOTOS_DIR;
  if (env && isDir(expandPath(env))) {
    photosDirCache = expandPath(env);
    return photosDirCache;
  }
  const home = os.homedir();
  // Atalhos comuns no Windows: Área de Trabalho dentro do OneDrive.
  for (const base of [process.env.OneDrive, process.env.OneDriveConsumer, process.env.OneDriveCommercial, path.join(home, "OneDrive")]) {
    if (!base) continue;
    for (const desk of ["Área de Trabalho", "Desktop"]) {
      const d = path.join(base, desk);
      for (const e of listDir(d)) {
        const n = norm(e.name);
        if (isDirEntry(d, e) && n.includes("foto") && n.includes("produto")) {
          photosDirCache = path.join(d, e.name);
          return photosDirCache;
        }
      }
    }
  }
  const queue: Array<{ dir: string; depth: number }> = [{ dir: home, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift()!;
    for (const e of listDir(dir)) {
      if (!isDirEntry(dir, e)) continue;
      const name = norm(e.name);
      if (name.startsWith(".") || SKIP_DIRS.has(name)) continue;
      if (name.includes("foto") && name.includes("produto")) {
        photosDirCache = path.join(dir, e.name);
        return photosDirCache;
      }
      if (depth < 3) queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
    }
  }
  photosDirCache = null;
  return null;
}

function imagesIn(dir: string): string[] {
  return listDir(dir)
    .filter((e) => e.isFile() && IMAGE_EXT.has(path.extname(e.name).toLowerCase()))
    .map((e) => path.join(dir, e.name))
    .sort((a, b) =>
      path.basename(a).localeCompare(path.basename(b), "pt-BR", { numeric: true })
    );
}

function findFile(root: string, wanted: string, maxDepth = 4): string | null {
  const target = norm(wanted);
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift()!;
    for (const e of listDir(dir)) {
      if (e.isFile() && norm(e.name) === target) return path.join(dir, e.name);
      if (e.isDirectory() && depth < maxDepth) queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
    }
  }
  return null;
}

// Acha a subpasta do produto (ex.: "9003" casa com "9003", "SKU 9003", "9003 - Torneira").
function findProductFolder(root: string, name: string): string | null {
  const target = norm(name);
  const exact: string[] = [];
  const partial: string[] = [];
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift()!;
    for (const e of listDir(dir)) {
      if (!e.isDirectory()) continue;
      const n = norm(e.name);
      const full = path.join(dir, e.name);
      if (n === target) exact.push(full);
      else if (n.includes(target)) partial.push(full);
      if (depth < 3) queue.push({ dir: full, depth: depth + 1 });
    }
  }
  return exact[0] ?? partial[0] ?? null;
}

const uploaded = new Map<string, string>();

async function uploadFile(file: string): Promise<string> {
  const stat = fs.statSync(file);
  const key = `${file}:${stat.mtimeMs}`;
  const hit = uploaded.get(key);
  if (hit) return hit;
  const ext = path.extname(file).toLowerCase();
  const buffer = fs.readFileSync(file);
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(buffer)], { type: MIME[ext] ?? "application/octet-stream" }),
    path.basename(file)
  );
  const pic = await meliPostForm<Record<string, unknown>>("/pictures", form);
  const id = String(pic.id);
  uploaded.set(key, id);
  return id;
}

const URL_RE = /^https?:\/\//i;
const PICTURE_ID_RE = /^\d+-MLB\d+_\d+$/i;

export function isLocalImageRef(ref: string): boolean {
  return !URL_RE.test(ref) && !PICTURE_ID_RE.test(ref) && IMAGE_EXT.has(path.extname(ref).toLowerCase());
}

// Aceita: URL, id de foto, caminho de arquivo, nome de arquivo (procurado na
// pasta de fotos) ou pasta inteira (todas as imagens, em ordem de nome).

// Tamanho da imagem lendo só o cabeçalho (JPEG, PNG, WEBP, GIF). O Mercado
// Livre recusa o anúncio inteiro se UMA foto tiver menos de 500 px num lado
// e 250 no outro; então a foto pequena é tirada antes de publicar.
export function imageSize(file: string): { w: number; h: number } | null {
  try {
    const fd = fs.openSync(file, "r");
    const b = Buffer.alloc(65536);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    fs.closeSync(fd);
    if (n > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (n > 10 && b.toString("ascii", 0, 3) === "GIF") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
    if (n > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
      const t = b.toString("ascii", 12, 16);
      if (t === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (t === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      if (t === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < n) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* sem tamanho: deixa o ML decidir */ }
  return null;
}

// Tamanho do PRODUTO na foto, sem a margem branca: o Mercado Livre corta o
// fundo branco e mede o que sobra (no teste, uma foto 600x600 com a peça fina
// no meio foi recusada). Precisa de 500 px num lado e 250 no outro.
export function areaUtil(file: string): { w: number; h: number } | null {
  try {
    const buf = fs.readFileSync(file);
    let img: { width: number; height: number; data: Uint8Array | Buffer } | null = null;
    if (buf[0] === 0xff && buf[1] === 0xd8) img = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    else if (buf[0] === 0x89 && buf[1] === 0x50) img = PNG.sync.read(buf);
    if (!img) return null;
    const { width: W, height: H, data } = img;
    const claro = (x: number, y: number) => {
      const i = (y * W + x) * 4;
      return (data[i + 3] ?? 255) < 20 || (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240);
    };
    let x0 = W, x1 = -1, y0 = H, y1 = -1;
    const passo = Math.max(1, Math.floor(Math.min(W, H) / 400));
    for (let y = 0; y < H; y += passo) for (let x = 0; x < W; x += passo) {
      if (claro(x, y)) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return { w: 0, h: 0 };
    return { w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch {
    return null;
  }
}

export function fotoPequena(file: string): string | null {
  const s = imageSize(file);
  if (!s) return null;
  const ok = (w: number, h: number) => Math.max(w, h) >= 500 && Math.min(w, h) >= 250;
  if (!ok(s.w, s.h)) return `${path.basename(file)} (${s.w}x${s.h} px)`;
  const u = areaUtil(file);
  if (u && !ok(u.w, u.h)) return `${path.basename(file)} (produto ocupa só ${u.w}x${u.h} px sem a margem branca)`;
  return null;
}

// descartadas: recebe as fotos tiradas por serem pequenas demais. Era uma lista
// única do plugin e, com 3 anúncios publicando juntos, um pegava o aviso do outro.

export async function resolvePictureRefs(
  refs: string[] | undefined,
  folder: string | undefined,
  descartadas: string[] = []
): Promise<string[]> {
  const out: string[] = [];
  const files: string[] = [];
  const order: Array<string | { file: string }> = [];
  const root = findPhotosDir();

  if (folder) {
    let dir: string | null = isDir(expandPath(folder)) ? expandPath(folder) : null;
    if (!dir && root) dir = findProductFolder(root, folder);
    if (!dir) {
      throw new Error(
        `Pasta de fotos "${folder}" não encontrada${root ? ` dentro de ${root}` : " (pasta de fotos de produtos não localizada; defina ML_PHOTOS_DIR)"}.`
      );
    }
    const imgs = imagesIn(dir);
    if (imgs.length === 0) throw new Error(`A pasta ${dir} não tem imagens.`);
    for (const f of imgs) order.push({ file: f });
  }

  for (const ref of refs ?? []) {
    if (URL_RE.test(ref) || PICTURE_ID_RE.test(ref) || !IMAGE_EXT.has(path.extname(ref).toLowerCase())) {
      order.push(ref);
      continue;
    }
    let file: string | null = fs.existsSync(expandPath(ref)) ? expandPath(ref) : null;
    if (!file && root) file = findFile(root, path.basename(ref));
    if (!file) throw new Error(`Foto "${ref}" não encontrada${root ? ` em ${root}` : ""}.`);
    order.push({ file });
  }

  for (let k = order.length - 1; k >= 0; k--) {
    const item = order[k];
    if (typeof item === "string") continue;
    const p = fotoPequena(item.file);
    if (p) { descartadas.unshift(p); order.splice(k, 1); }
  }
  for (const item of order) if (typeof item !== "string") files.push(item.file);
  const ids = await Promise.all(files.map(uploadFile));
  let i = 0;
  for (const item of order) out.push(typeof item === "string" ? item : ids[i++]);
  return out;
}

// Fotos salvas pelo Buscador de Fotos com o nome do produto: acha todas as
// imagens cujo nome tem todas as palavras do produto (sem acento, sem
// maiúsculas), em qualquer subpasta de "Fotos d produtos".
export function findImagesByName(query: string, max = 10): string[] {
  const root = findPhotosDir();
  if (!root) return [];
  const words = norm(query)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 2);
  if (!words.length) return [];
  const found: string[] = [];
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift()!;
    for (const e of listDir(dir)) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < 4) queue.push({ dir: full, depth: depth + 1 });
        continue;
      }
      if (!IMAGE_EXT.has(path.extname(e.name).toLowerCase())) continue;
      const n = norm(path.parse(e.name).name).replace(/[^a-z0-9]+/g, " ");
      const compact = n.replace(/ /g, "");
      if (words.every((w) => n.includes(w) || compact.includes(w))) found.push(full);
    }
  }
  return found
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b), "pt-BR", { numeric: true }))
    .slice(0, max);
}
