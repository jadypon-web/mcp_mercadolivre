// Reajuste geral de preços: cópia de segurança + simulação, e depois (só com
// confirmação) tirar da promoção e aplicar o novo preço cheio.
// O preço novo é sempre calculado sobre o preço cheio GUARDADO na simulação,
// então rodar de novo nunca soma o percentual duas vezes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { config } from "./config.js";
import { meliGet, meliGetWith, meliPut, meliDelete } from "./meli-client.js";
import { setWholesalePrices } from "./listing.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Result = { content: Array<{ type: "text"; text: string }>; isError?: boolean };
type Reg = (name: string, meta: { description: string; inputSchema: any }, handler: (a: any) => Promise<Result>) => void;

interface Linha {
  id: string; titulo: string; sku?: string;
  cheio: number; atual: number; novo: number;
  promocoes: string[]; fixas: string[];
  atacado: Array<{ min: number; preco: number; bruto?: unknown }>;
  variacoes: Array<{ id: number; preco: number }>;
  passa_79: boolean;
  feito?: boolean; erro?: string;
}
interface Plano { criado: string; percentual: number; linhas: Linha[]; falhas_leitura: Record<string, string>; csv?: string }

const out = (o: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(o) }] });
const msg = (e: any) => `${e?.message ?? e} ${e?.details ? JSON.stringify(e.details) : ""}`.trim().slice(0, 250);
const cent = (n: number) => Math.round(n * 100) / 100;
const pasta = () => path.join(path.dirname(config.tokensFile), "reajuste");
const arquivoPlano = () => path.join(pasta(), "plano.json");
const salvar = (p: Plano) => { fs.mkdirSync(pasta(), { recursive: true }); fs.writeFileSync(arquivoPlano(), JSON.stringify(p)); };
const ler = (): Plano | undefined => (fs.existsSync(arquivoPlano()) ? JSON.parse(fs.readFileSync(arquivoPlano(), "utf8")) : undefined);

let trabalho: { tipo: string; total: number; feitos: number; rodando: boolean; erro?: string } | undefined;

async function paralelo<T>(itens: T[], n: number, f: (x: T) => Promise<void>) {
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => { while (k < itens.length) await f(itens[k++]); }));
}

// O ML responde 409/429 "capacity constraints" quando há muitas chamadas: espera e tenta de novo.
async function insiste<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e: any) {
      if (i >= 6 || !/HTTP (409|429|5\d\d)|capacity|fetch failed/i.test(String(e?.message))) throw e;
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** i, 20_000)));
    }
  }
}

async function idsAtivos(): Promise<string[]> {
  const me = await meliGet<{ id: number }>("/users/me");
  const ids: string[] = [];
  let scroll: string | undefined;
  for (;;) {
    // search_type=scan: a busca normal para em 1000 anúncios
    const r = await insiste(() => meliGet<{ results?: string[]; scroll_id?: string }>(`/users/${me.id}/items/search`, { status: "active", search_type: "scan", limit: 100, scroll_id: scroll }));
    if (!r.results?.length) break;
    ids.push(...r.results);
    scroll = r.scroll_id;
    if (!scroll) break;
  }
  return [...new Set(ids)];
}

const promocoesDe = async (id: string): Promise<any[]> => {
  const r = await insiste(() => meliGet<any>(`/seller-promotions/items/${id}`, { app_version: "v2" }));
  return (Array.isArray(r) ? r : r?.results ?? []).filter((p: any) => ["started", "pending"].includes(p.status));
};
// Oferta relâmpago e oferta do dia já ativadas não podem ser removidas.
const fixa = (p: any) => (p.type === "LIGHTNING" || p.type === "DOD") && p.status === "started";

async function precos(id: string) {
  const r = await insiste(() => meliGetWith<{ prices?: any[] }>(`/items/${id}/prices`, { "show-all-prices": "true" }));
  const std = (r.prices ?? []).filter((p) => p.type === "standard");
  const regular = std.filter((p) => !p.conditions?.min_purchase_unit);
  const base = regular.find((p) => !(p.conditions?.context_restrictions ?? []).length) ?? regular[0];
  const promo = (r.prices ?? []).filter((p) => p.type === "promotion").map((p) => Number(p.amount));
  return {
    cheio: Number(base?.amount),
    promo: promo.length ? Math.min(...promo) : undefined,
    atacado: (r.prices ?? []).filter((p) => p.conditions?.min_purchase_unit).map((p) => ({ min: p.conditions.min_purchase_unit as number, preco: Number(p.amount) || 0, bruto: p })),
  };
}

function csv(p: Plano): string {
  const num = (n: number) => n.toFixed(2).replace(".", ",");
  const txt = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const linhas = [["anuncio", "sku", "titulo", "preco_cheio", "preco_hoje", "preco_novo", "promocoes", "atacado", "passa_de_79"].join(";")];
  for (const l of p.linhas) linhas.push([l.id, txt(l.sku), txt(l.titulo), num(l.cheio), num(l.atual), num(l.novo),
    txt(l.promocoes.join(", ")), txt(l.atacado.map((t) => (t.preco ? `${t.min}+ = ${num(t.preco)}` : `${t.min}+ = ${JSON.stringify(t.bruto)}`)).join(" | ")), l.passa_79 ? "SIM" : ""].join(";"));
  const downloads = path.join(os.homedir(), "Downloads");
  const dir = fs.existsSync(downloads) ? downloads : pasta();
  const arq = path.join(dir, `copia-precos-mercado-livre-${p.criado.slice(0, 19).replace(/[:T]/g, "-")}.csv`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(arq, "\ufeff" + linhas.join("\r\n"));
  return arq;
}

async function simular(percentual: number) {
  const ids = await idsAtivos();
  trabalho = { tipo: "simulacao", total: ids.length, feitos: 0, rodando: true };
  const plano: Plano = { criado: new Date().toISOString(), percentual, linhas: [], falhas_leitura: {} };
  const itens = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 20) {
    const r = await insiste(() => meliGet<any[]>("/items/bulk", { ids: ids.slice(i, i + 20).join(",") }));
    for (const e of r) { const it = e.body ?? e; if (it?.id) itens.set(it.id, it); }
  }
  const lerUm = async (id: string) => {
    try {
      const it = itens.get(id);
      if (!it) throw new Error("anúncio não veio na leitura em lote");
      const [pr, promos] = await Promise.all([precos(id), promocoesDe(id)]);
      const cheio = pr.cheio || Number(it.original_price ?? it.price);
      if (!cheio) throw new Error("sem preço cheio");
      const novo = cent(cheio * (1 + percentual / 100));
      plano.linhas.push({
        id, titulo: it.title, sku: it.seller_custom_field ?? it.attributes?.find((a: any) => a.id === "SELLER_SKU")?.value_name,
        cheio, atual: pr.promo ?? Number(it.price), novo,
        promocoes: promos.map((p) => `${p.type}${p.name ? ` (${p.name})` : ""}`), fixas: promos.filter(fixa).map((p) => String(p.type)),
        atacado: pr.atacado,
        variacoes: (it.variations ?? []).map((v: any) => ({ id: v.id, preco: Number(v.price) })),
        passa_79: cheio < 79 && novo >= 79,
      });
      delete plano.falhas_leitura[id];
    } catch (e) { plano.falhas_leitura[id] = msg(e); }
  };
  await paralelo(ids, 3, async (id) => { await lerUm(id); trabalho!.feitos++; });
  for (const id of Object.keys(plano.falhas_leitura)) await lerUm(id);
  plano.csv = csv(plano);
  salvar(plano);
}

async function reajustar(p: Plano, l: Linha) {
  let pr = await precos(l.id);
  const perto = (a: number, b: number) => Math.abs(a - b) < 0.011;
  if (!perto(pr.cheio, l.cheio) && !perto(pr.cheio, l.novo)) throw new Error(`preço mudou depois da cópia (agora ${pr.cheio}); não mexi`);
  let promos = await promocoesDe(l.id);
  if (promos.some(fixa)) throw new Error("tem oferta relâmpago/do dia ativa, que não dá para remover; não mexi");
  if (promos.length) {
    let primeiro: string | undefined;
    try { await meliDelete(`/seller-promotions/items/${l.id}`, { app_version: "v2" }); } catch (e) { primeiro = msg(e); }
    for (const x of await promocoesDe(l.id)) {
      try { await meliDelete(`/seller-promotions/items/${l.id}`, { app_version: "v2", promotion_type: x.type, promotion_id: x.id, offer_id: x.ref_id ?? x.offer_id }); }
      catch (e) { primeiro = msg(e); }
    }
    promos = await promocoesDe(l.id);
    if (promos.length) throw new Error(`não saiu de: ${promos.map((x) => x.type).join(", ")}; preço não alterado. ${primeiro ?? ""}`);
  }
  pr = await precos(l.id);
  if (!perto(pr.cheio, l.novo)) {
    let corpo: unknown = { price: l.novo };
    if (l.variacoes.length) {
      const it = await meliGet<any>(`/items/${l.id}`);
      if (new Set((it.variations ?? []).map((v: any) => Number(v.price))).size > 1) throw new Error("variações com preços diferentes; fazer à mão (saiu da promoção, preço não alterado)");
      corpo = { variations: (it.variations ?? []).map((v: any) => ({ id: v.id, price: l.novo })) };
    }
    await meliPut(`/items/${l.id}`, corpo);
    const depois = await precos(l.id);
    if (!perto(depois.cheio, l.novo)) throw new Error(`o ML não gravou o preço novo (ficou ${depois.cheio})`);
  }
  // Atacado em % acompanha o preço sozinho; só os de valor fixo precisam subir.
  const fixos = l.atacado.filter((t) => t.preco > 0);
  if (fixos.length) {
    try { await setWholesalePrices(l.id, fixos.map((t) => ({ min_quantity: t.min, price: cent(t.preco * (1 + p.percentual / 100)) }))); }
    catch (e) { throw new Error(`preço aplicado, mas o atacado falhou: ${msg(e)}`); }
  }
}

function resumo(p: Plano) {
  const erros: Record<string, string[]> = {};
  for (const l of p.linhas) if (l.erro) (erros[l.erro] ??= []).push(l.id);
  return {
    percentual: p.percentual, copia_de_seguranca: p.csv,
    anuncios: p.linhas.length, ja_reajustados: p.linhas.filter((l) => l.feito).length,
    em_promocao: p.linhas.filter((l) => l.promocoes.length).length,
    com_oferta_que_nao_sai: p.linhas.filter((l) => l.fixas.length).length,
    passam_de_79_reais: p.linhas.filter((l) => l.passa_79).length,
    com_atacado: p.linhas.filter((l) => l.atacado.length).length,
    falhas_de_leitura: Object.keys(p.falhas_leitura).length,
    exemplos: p.linhas.slice(0, 5).map((l) => ({ id: l.id, titulo: l.titulo.slice(0, 50), cheio: l.cheio, hoje: l.atual, novo: l.novo })),
    erros: Object.entries(erros).slice(0, 15).map(([erro, ids]) => ({ erro, quantos: ids.length, ids: ids.slice(0, 5) })),
  };
}

function emSegundoPlano(tipo: string, f: () => Promise<void>) {
  trabalho = { tipo, total: 0, feitos: 0, rodando: true };
  f().catch((e) => { trabalho!.erro = msg(e); }).finally(() => { trabalho!.rodando = false; });
}

export function registrarReajuste(registerTool: Reg) {
  registerTool("reajuste_simular", {
    description: "Somente leitura no ML. Faz a cópia de segurança (planilha CSV) de todos os anúncios ativos e simula o novo preço cheio = preço cheio + percentual. Roda em segundo plano: acompanhe com reajuste_status.",
    inputSchema: { percentual: z.number().min(0.1).max(100) },
  }, async ({ percentual }) => {
    if (trabalho?.rodando) return out({ aviso: "já tem um trabalho rodando", trabalho });
    if (ler()?.linhas.some((l) => l.feito)) return out({ aviso: "Já há anúncios reajustados neste plano. Simular de novo somaria o percentual duas vezes. Só apague plano.json se o dono pedir um reajuste novo.", pasta: pasta() });
    emSegundoPlano("simulacao", () => simular(percentual));
    return out({ iniciado: "simulacao" });
  });

  registerTool("reajuste_aplicar", {
    description: "ALTERA ANÚNCIOS REAIS: tira das promoções e aplica o preço novo da última simulação (atacado sobe junto). Só use com o 'sim' do dono no chat. Teste primeiro com quantidade=5.",
    inputSchema: { confirmacao: z.literal("SIM, ALTERAR OS ANUNCIOS"), quantidade: z.number().int().min(1).max(5000).optional(), item_ids: z.array(z.string()).optional() },
  }, async ({ quantidade, item_ids }) => {
    if (trabalho?.rodando) return out({ aviso: "já tem um trabalho rodando", trabalho });
    const p = ler();
    if (!p) return out({ aviso: "Rode reajuste_simular primeiro." });
    if (!quantidade && !item_ids?.length) return out({ aviso: "Informe quantidade (teste com 5) ou item_ids." });
    const alvo = p.linhas.filter((l) => !l.feito && (!item_ids?.length || item_ids.includes(l.id))).slice(0, quantidade);
    emSegundoPlano("aplicacao", async () => {
      trabalho!.total = alvo.length;
      await paralelo(alvo, 3, async (l) => {
        try { await reajustar(p, l); l.feito = true; delete l.erro; } catch (e) { l.erro = msg(e); }
        trabalho!.feitos++;
        salvar(p);
      });
    });
    return out({ iniciado: "aplicacao", anuncios: alvo.length, ids: alvo.slice(0, 10).map((l) => l.id) });
  });

  registerTool("reajuste_status", {
    description: "Somente leitura: andamento e resumo da simulação ou do reajuste.",
    inputSchema: {},
  }, async () => {
    const p = ler();
    return out({ trabalho, resumo: p && !trabalho?.rodando ? resumo(p) : undefined });
  });
}
