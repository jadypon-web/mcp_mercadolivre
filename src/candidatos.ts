// Avaliação de produtos candidatos a anúncio, feita aqui dentro (zero token):
// 1) já tenho anúncio parecido? (varre meus anúncios ativos e pausados, com cache)
// 2) quanto o catálogo do Mercado Livre vende e a que preço? (preço do vencedor do catálogo e vendidos)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

type Get = <T>(path: string, params?: Record<string, string | number | undefined>) => Promise<T>;

interface Meu {
  id: string;
  title: string;
  status: string;
  price: number;
}

let cache: { em: number; itens: Meu[] } | null = null;

function semAcento(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
const PARADA = new Set(["de", "da", "do", "das", "dos", "com", "para", "em", "e", "a", "o", "x", "un", "kit", "cx", "caixa"]);
function tokens(t: string): string[] {
  return Array.from(new Set(semAcento(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !PARADA.has(w))));
}
function casou(produto: string, titulo: string): number {
  const tk = tokens(produto);
  const alvo = semAcento(titulo);
  return tk.length ? tk.filter((t) => alvo.includes(t)).length / tk.length : 0;
}

async function paralelo<T, R>(lista: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(lista.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, lista.length) }, async () => {
      while (i < lista.length) {
        const k = i++;
        out[k] = await fn(lista[k]);
      }
    })
  );
  return out;
}

export const tentativas: string[] = [];

async function listarIds(get: Get, userId: number): Promise<string[]> {
  const ids = new Set<string>();
  for (const status of ["active", "paused"]) {
    let ok = false;
    // 1) modo "scan" (recomendado pelo Mercado Livre para listas grandes)
    try {
      let scroll: string | undefined;
      for (let n = 0; n < 30; n++) {
        const r = await get<{ results?: string[]; scroll_id?: string }>(`/users/${userId}/items/search`, {
          search_type: "scan",
          status,
          limit: 100,
          scroll_id: scroll,
        });
        const l = r.results ?? [];
        l.forEach((x) => ids.add(x));
        if (!l.length || !r.scroll_id) break;
        scroll = r.scroll_id;
      }
      ok = true;
    } catch (e) {
      tentativas.push(`scan/${status}: ${(e as Error).message.slice(0, 70)}`);
    }
    if (ok) continue;
    // 2) busca comum por páginas
    try {
      for (let offset = 0; offset < 1000; offset += 100) {
        const r = await get<{ results?: string[] }>(`/users/${userId}/items/search`, { status, limit: 100, offset });
        const l = r.results ?? [];
        l.forEach((x) => ids.add(x));
        if (l.length < 100) break;
      }
    } catch (e) {
      tentativas.push(`busca/${status}: ${(e as Error).message.slice(0, 70)}`);
    }
  }
  return [...ids];
}

export async function meusAnuncios(get: Get, userId: number, forcar = false): Promise<Meu[]> {
  if (!forcar && cache && Date.now() - cache.em < 10 * 60_000) return cache.itens;
  tentativas.length = 0;
  const ids = await listarIds(get, userId);
  const blocos: string[][] = [];
  for (let i = 0; i < ids.length; i += 20) blocos.push(ids.slice(i, i + 20)); // a API só aceita 20 por vez
  const partes = await paralelo(blocos, 4, async (b) => {
    for (const attrs of ["id,title,status,price", undefined]) {
      try {
        const m = await get<Array<{ code: number; body?: Record<string, unknown> }>>("/items", { ids: b.join(","), attributes: attrs });
        return m.filter((e) => e.code === 200 && e.body).map((e) => e.body as unknown as Meu);
      } catch (e) {
        tentativas.push(`itens: ${(e as Error).message.slice(0, 70)}`);
      }
    }
    return [] as Meu[];
  });
  const itens = partes.flat();
  if (itens.length) cache = { em: Date.now(), itens };
  return itens;
}

export interface Linha {
  produto: string;
  ja_tenho?: Array<{ id: string; titulo: string; status: string }>;
  catalogo?: string;
  preco_venda?: number;
  vendidos?: number;
  obs?: string;
}

export async function avaliarProdutos(get: Get, userId: number, produtos: string[]): Promise<{ meus_anuncios_lidos: number; fonte_dos_meus_anuncios: string; erros?: string[]; linhas: Linha[] }> {
  let meus: Meu[] = [];
  let erroMeus = "";
  try {
    meus = await meusAnuncios(get, userId);
  } catch (e) {
    erroMeus = (e as Error).message.slice(0, 120);
  }
  let fonte = "api";
  if (!meus.length) {
    // reserva: fichas dos produtos que já passaram pelo fluxo (guardadas neste computador)
    try {
      const dir = path.join(os.homedir(), ".mcp-mercadolivre", "fichas");
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
        const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { sku?: string; titulo?: string; nome_produto?: string };
        const t = j.titulo || j.nome_produto;
        if (t) meus.push({ id: `SKU ${j.sku ?? f.replace(/\.json$/, "")}`, title: t, status: "ficha", price: 0 });
      }
      fonte = "fichas locais (a API do Mercado Livre bloqueou a lista dos anúncios)";
    } catch {
      fonte = "nenhuma (API bloqueada e sem fichas): confira duplicados pelo painel do Mercado Livre";
    }
  }
  const linhas = await paralelo(produtos.slice(0, 30), 4, async (produto): Promise<Linha> => {
    const l: Linha = { produto };
    const parecidos = meus.filter((m) => casou(produto, m.title) >= 0.75).slice(0, 3);
    if (parecidos.length) l.ja_tenho = parecidos.map((m) => ({ id: m.id, titulo: m.title.slice(0, 60), status: m.status }));
    
    try {
      const busca = await get<{ results?: Array<{ id?: string; name?: string }> }>("/products/search", {
        site_id: "MLB",
        q: produto,
        limit: 5,
      });
      const melhor = (busca.results ?? [])
        .map((p) => ({ p, c: casou(produto, p.name ?? "") }))
        .sort((a, b) => b.c - a.c)[0];
      if (!melhor || melhor.c < 0.6 || !melhor.p.id) {
        l.obs = (l.obs ? l.obs + "; " : "") + "sem produto igual no catálogo (demanda não confirmada)";
        return l;
      }
      l.catalogo = `${melhor.p.id} ${String(melhor.p.name).slice(0, 50)}`;
      const det = await get<{ buy_box_winner?: { item_id?: string; price?: number } }>(`/products/${melhor.p.id}`);
      const bb = det.buy_box_winner;
      if (bb?.price) l.preco_venda = bb.price;
      if (bb?.item_id) {
        try {
          const it = await get<{ sold_quantity?: number; price?: number }>(`/items/${bb.item_id}`, { attributes: "id,price,sold_quantity" });
          if (typeof it.sold_quantity === "number") l.vendidos = it.sold_quantity;
          if (!l.preco_venda && it.price) l.preco_venda = it.price;
        } catch {
          /* vendidos não disponível */
        }
      }
    } catch (e) {
      l.obs = (l.obs ? l.obs + "; " : "") + `catálogo: ${(e as Error).message.slice(0, 80)}`;
    }
    return l;
  });
  return { meus_anuncios_lidos: meus.length, fonte_dos_meus_anuncios: fonte, ...(tentativas.length ? { erros: [...new Set(tentativas)].slice(0, 4) } : {}), linhas };
}
