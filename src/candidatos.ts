// Avaliação de produtos candidatos a anúncio, feita aqui dentro (zero token):
// 1) já tenho anúncio parecido? (varre meus anúncios ativos e pausados, com cache)
// 2) quanto o catálogo do Mercado Livre vende e a que preço? (preço do vencedor do catálogo e vendidos)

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

export async function meusAnuncios(get: Get, userId: number, forcar = false): Promise<Meu[]> {
  if (!forcar && cache && Date.now() - cache.em < 10 * 60_000) return cache.itens;
  const ids: string[] = [];
  for (const status of ["active", "paused"]) {
    for (let offset = 0; offset < 1000; offset += 100) {
      const r = await get<{ results?: string[] }>(`/users/${userId}/items/search`, { status, limit: 100, offset });
      const l = r.results ?? [];
      ids.push(...l);
      if (l.length < 100) break;
    }
  }
  const blocos: string[][] = [];
  for (let i = 0; i < ids.length; i += 20) blocos.push(ids.slice(i, i + 20)); // a API só aceita 20 por vez
  const partes = await paralelo(blocos, 4, async (b) => {
    const m = await get<Array<{ code: number; body?: Record<string, unknown> }>>("/items", {
      ids: b.join(","),
      attributes: "id,title,status,price",
    });
    return m.filter((e) => e.code === 200 && e.body).map((e) => e.body as unknown as Meu);
  });
  const itens = partes.flat();
  cache = { em: Date.now(), itens };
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

export async function avaliarProdutos(get: Get, userId: number, produtos: string[]): Promise<{ meus_anuncios_lidos: number; linhas: Linha[] }> {
  let meus: Meu[] = [];
  let erroMeus = "";
  try {
    meus = await meusAnuncios(get, userId);
  } catch (e) {
    erroMeus = (e as Error).message.slice(0, 120);
  }
  const linhas = await paralelo(produtos.slice(0, 30), 4, async (produto): Promise<Linha> => {
    const l: Linha = { produto };
    const parecidos = meus.filter((m) => casou(produto, m.title) >= 0.75).slice(0, 3);
    if (parecidos.length) l.ja_tenho = parecidos.map((m) => ({ id: m.id, titulo: m.title.slice(0, 60), status: m.status }));
    else if (erroMeus) l.obs = `não consegui ler meus anúncios: ${erroMeus}`;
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
  return { meus_anuncios_lidos: meus.length, linhas };
}
