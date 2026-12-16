// Baixa uma foto, reduz e devolve em JPEG (base64) para o Claude VER a imagem na resposta da ferramenta.
// Só usa jpeg-js e pngjs (já no plugin). WEBP não é lido aqui: tenta a mesma foto em .jpg.
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

export type Miniatura = { data: string; mimeType: "image/jpeg" };

function decodificar(buf: Buffer): { width: number; height: number; data: Uint8Array } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) {
    const j = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 256 });
    return { width: j.width, height: j.height, data: j.data };
  }
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    const p = PNG.sync.read(buf);
    return { width: p.width, height: p.height, data: p.data };
  }
  return null; // webp/outro
}

// Reduz por média de blocos (rápido e suficiente para comparar produto) e cola em fundo branco.
function reduzir(img: { width: number; height: number; data: Uint8Array }, max: number) {
  const k = Math.max(1, Math.ceil(Math.max(img.width, img.height) / max));
  const w = Math.max(1, Math.floor(img.width / k)), h = Math.max(1, Math.floor(img.height / k));
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
      const i = ((y * k + dy) * img.width + (x * k + dx)) * 4;
      const a = img.data[i + 3] / 255;
      r += img.data[i] * a + 255 * (1 - a); g += img.data[i + 1] * a + 255 * (1 - a); b += img.data[i + 2] * a + 255 * (1 - a); n++;
    }
    const o = (y * w + x) * 4;
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out };
}

async function baixar(url: string): Promise<Buffer | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0" } });
  if (!r.ok) return null;
  return Buffer.from(await r.arrayBuffer());
}

export async function miniatura(url: string, max = 480): Promise<Miniatura | null> {
  const tentativas = [url];
  if (/\.webp(\?|$)/i.test(url)) tentativas.push(url.replace(/\.webp(\?|$)/i, ".jpg$1"));
  for (const u of tentativas) {
    try {
      const buf = await baixar(u);
      if (!buf) continue;
      const img = decodificar(buf);
      if (!img) continue;
      const peq = reduzir(img, max);
      return { data: Buffer.from(jpeg.encode(peq, 80).data).toString("base64"), mimeType: "image/jpeg" };
    } catch { /* tenta a próxima */ }
  }
  return null;
}
