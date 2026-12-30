// Reparador de anúncios com problema (acréscimo; não altera nenhuma função antiga).
// Filtros: pendentes para corrigir, para vender novamente, inativos por
// descumprir políticas, ganhar da concorrência e elegíveis para concorrência.
// NÃO trata "próximos a serem pausados".
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { config } from "./config.js";
import { recusaSemAprovacao } from "./trava.js";
import { meliGet, meliPost, meliPut, itensEmLote, MeliApiError } from "./meli-client.js";
import { comparar, attrMap, quantidade, type Comparacao } from "./reparador-comparar.js";
import { miniatura } from "./imagens.js";

type Result = { content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }>; isError?: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reg = (name: string, meta: { description: string; inputSchema: any }, handler: (a: any) => Promise<Result>) => void;
type Item = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const SITE = "MLB";
const out = (o: unknown): Result => ({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }] });
const erro = (e: unknown): Result => {
  let m = e instanceof Error ? e.message : String(e);
  if (e instanceof MeliApiError && e.details !== undefined) m += ` | ${JSON.stringify(e.details).slice(0, 400)}`;
  return { content: [{ type: "text", text: `Error: ${m}` }], isError: true };
};
const semHtml = (t: unknown) => (t == null ? undefined : String(t).replace(/<li>/gi, " • ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
const curto = (t: unknown, n = 70) => { const x = String(t ?? ""); return x.length > n ? x.slice(0, n - 1) + "…" : x; };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);
async function tenta<T>(f: () => Promise<T>): Promise<{ ok: true; v: T } | { ok: false; e: string }> {
  try { return { ok: true, v: await f() }; } catch (e) { return { ok: false, e: msg(e) }; }
}

// ---------- relatório da sessão ----------
type Linha = Record<string, unknown>;
const rel = { feitos: [] as Linha[], navegador: [] as Linha[], duvidas: [] as Linha[], precos: [] as Linha[], erros: [] as Linha[] };
const anotar = (t: keyof typeof rel, o: Linha) => rel[t].push(o);

let uid: number | undefined;
async function userId(): Promise<number> {
  uid ??= (await meliGet<{ id: number }>("/users/me")).id;
  return uid;
}
const attr = (it: Item, id: string) => (it.attributes || []).find((a: Item) => a.id === id)?.value_name;

function slim(it: Item) {
  if (!it || !it.id) return it;
  return {
    id: it.id, titulo: it.title, status: it.status, sub_status: it.sub_status,
    tags: (it.tags || []).filter((x: string) => /moderation|catalog|poor_quality|forbidden|incomplete|waiting|warning|penalty|kit/i.test(x)),
    preco: it.price, catalogo: it.catalog_listing, catalog_product_id: it.catalog_product_id,
    variacoes: (it.variations || []).length || undefined, gtin: attr(it, "GTIN"), marca: attr(it, "BRAND"), modelo: attr(it, "MODEL"),
  };
}

async function bulk(ids: string[]): Promise<Item[]> {
  const r = await tenta(() => itensEmLote(ids));
  if (r.ok) return r.v;
  anotar("erros", { acao: "ler anúncios em lote", erro: r.e });
  return [];
}

async function buscarIds(q: Record<string, string>): Promise<string[]> {
  const u = await userId();
  const ids: string[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const r = await meliGet<{ results?: string[]; paging?: { total?: number } }>(`/users/${u}/items/search`, { ...q, limit: 100, offset });
    const l = r.results || [];
    ids.push(...l);
    if (l.length < 100 || ids.length >= (r.paging?.total || 0)) break;
  }
  return ids;
}

function classificar(it: Item, motivo?: string): string {
  const ss: string[] = it.sub_status || [];
  const tags: string[] = it.tags || [];
  if (ss.includes("forbidden") || ss.includes("deleted")) return "inativos_politicas";
  if (it.status === "under_review" || it.status === "paused") {
    if (motivo && /cat[aá]logo|que compete|compet/i.test(motivo)) return "para_vender_novamente";
    if (motivo) return "pendentes_corrigir";
    if (tags.includes("catalog_listing_eligible") || tags.some((t) => /catalog|opt_obey/i.test(t)) || it.catalog_product_id) return "para_vender_novamente";
    return "pendentes_corrigir";
  }
  return "outro";
}

// ---------- infrações (fonte da lista de pendentes) ----------
type Infracao = { item: string; data?: string; motivo?: string; como_corrigir?: string; secao?: string };
// max era 200: com ~500 infrações na conta, mais da metade nem aparecia na lista
async function infracoesTodas(desde?: string, max = 2000): Promise<Infracao[]> {
  const u = await userId();
  const d = desde || new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const res: Infracao[] = [];
  for (let offset = 0; offset < max; offset += 20) {
    const r = await meliGet<{ infractions?: Item[] | null; paging?: { total?: number } }>(`/moderations/infractions/${u}`, { language: "PT", date_created_since: d, limit: 20, offset });
    const l = r.infractions || [];
    for (const i of l) {
      const item = i.element_id || i.related_item_id;
      if (!item || !/^MLB\d+$/.test(String(item))) continue;
      res.push({
        item: String(item), data: String(i.date_created || "").slice(0, 10),
        motivo: semHtml(i.reason || (i.wordings || []).find((w: Item) => w.type === "REASON")?.value),
        como_corrigir: semHtml(i.remedy || (i.wordings || []).find((w: Item) => w.type === "REMEDY")?.value),
        secao: i.section_name || (i.evidences || [])[0]?.section_name,
      });
    }
    if (l.length < 20 || offset + 20 >= (r.paging?.total || 0)) break;
  }
  return res;
}

// ---------- catálogo ----------
const produtoCache = new Map<string, Item | null>();
async function produto(id: string): Promise<Item | null> {
  if (!produtoCache.has(id)) {
    const r = await tenta(() => meliGet<Item>(`/products/${id}`));
    produtoCache.set(id, r.ok ? r.v : null);
  }
  return produtoCache.get(id) ?? null;
}

const achadosPorGtin = new Set<string>();
async function candidatos(item: Item): Promise<Array<[string, string]>> {
  const vistos = new Map<string, string>();
  if (item.catalog_product_id) vistos.set(item.catalog_product_id, "sugestao_do_ml");
  const gtin = attr(item, "GTIN"), marca = attr(item, "BRAND"), modelo = attr(item, "MODEL");
  const buscas: Array<[string, Record<string, string>]> = [];
  if (gtin) buscas.push(["codigo_barras", { product_identifier: gtin }]);
  if (marca && modelo) buscas.push(["marca_modelo", { q: `${marca} ${modelo}` }]);
  buscas.push(["titulo", { q: item.title }]);
  for (const [origem, b] of buscas) {
    const r = await tenta(() => meliGet<{ results?: Item[] }>("/products/search", { status: "active", site_id: SITE, domain_id: item.domain_id, ...b, limit: 5 }));
    if (r.ok) for (const p of r.v.results || []) {
      if (origem === "codigo_barras") achadosPorGtin.add(`${item.id}|${p.id}`);
      if (!vistos.has(p.id)) vistos.set(p.id, origem);
    }
    if (vistos.size >= 8) break;
  }
  return [...vistos.entries()].slice(0, 8);
}

// Cada variação (cor/tamanho) é comparada separadamente.
function comVariacao(item: Item, v?: Item): Item {
  if (!v) return item;
  const combos = (v.attribute_combinations || []) as Item[];
  const ids = new Set([...combos, ...((v.attributes || []) as Item[])].map((a) => a.id));
  return {
    ...item,
    id: `${item.id}:${v.id}`,
    title: `${item.title} ${combos.map((c) => c.value_name).filter(Boolean).join(" ")}`.trim(),
    attributes: [...(item.attributes || []).filter((a: Item) => !ids.has(a.id)), ...(v.attributes || []), ...combos],
    price: v.price ?? item.price,
    catalog_product_id: v.catalog_product_id ?? item.catalog_product_id,
    pictures: (v.picture_ids || []).length ? (item.pictures || []).filter((p: Item) => (v.picture_ids || []).includes(p.id)) : item.pictures,
  };
}
const temProvaGtin = (c: Comparacao) => c.motivos.some((m) => m.includes("código de barras"));

const ATTRS_LADO = ["GTIN", "BRAND", "MODEL", "UNITS_PER_PACK", "SALE_FORMAT", "VOLTAGE", "POWER", "DIAMETER", "LENGTH", "WIDTH", "HEIGHT", "CAPACITY", "COLOR", "MATERIAL"];
function lado(titulo: string, attrs: Item[] | undefined, foto: string | undefined, link: string) {
  const A = attrMap(attrs);
  const d: Record<string, string> = {};
  for (const k of ATTRS_LADO) if (A[k]) d[k] = A[k];
  const q = Number(A.UNITS_PER_PACK) || quantidade(titulo);
  return { titulo, quantidade: q ?? "não informa", ...d, foto, link };
}

// Monta a comparação lado a lado para o dono decidir.
function paraDono(item: Item, p: Item, c: Comparacao) {
  return {
    anuncio: item.id,
    veredito: c.veredito,
    nosso_produto: lado(item.title, item.attributes, item.pictures?.[0]?.secure_url || item.pictures?.[0]?.url, item.permalink),
    produto_catalogo: lado(p.name, p.attributes, p.pictures?.[0]?.url, `https://www.mercadolivre.com.br/p/${p.id}`),
    catalog_product_id: p.id,
    bate: c.motivos,
    nao_bate: c.conflitos,
    atencao: c.avisos,
    // Para levar ao dono SÓ depois de comparar as fotos: uma linha e as duas fotos.
    fotos: { nosso: item.pictures?.[0]?.secure_url || item.pictures?.[0]?.url, catalogo: p.pictures?.[0]?.url },
    resumo: `${item.id} x ${p.id}: ${curto(c.conflitos[0] || c.avisos[0] || "sem prova suficiente de que é o mesmo produto", 110)}`,
  };
}

async function analisar(item_id: string) {
  const ir = await tenta(() => meliGet<Item>(`/items/${item_id}`));
  if (!ir.ok) return [{ item: item_id, erro: ir.e }];
  const vars = (ir.v.variations || []) as Item[];
  if (!vars.length) return [await analisarUm(ir.v)];
  const res = [];
  for (const v of vars) res.push({ variation_id: v.id, ...(await analisarUm(comVariacao(ir.v, v))) });
  return res;
}

// O ML só deixa ligar ao produto que ELE associou ao anúncio (catalog_product_id) ou aos filhos dele.
async function alvosPermitidos(item: Item): Promise<Item[]> {
  if (!item.catalog_product_id) return [];
  const p = await produto(item.catalog_product_id);
  if (!p) return [];
  const filhos: Item[] = [];
  for (const id of (p.children_ids || []).slice(0, 10)) { const f = await produto(id); if (f) filhos.push(f); }
  return filhos.length ? filhos : [p];
}

async function marcarGtin(item: Item) {
  const gtin = attr(item, "GTIN");
  if (!gtin) return;
  const r = await tenta(() => meliGet<{ results?: Item[] }>("/products/search", { status: "active", site_id: SITE, product_identifier: gtin, limit: 5 }));
  if (r.ok) for (const p of r.v.results || []) achadosPorGtin.add(`${item.id}|${p.id}`);
}

const cmp = (item: Item, p: Item) =>
  comparar(item, p, { achadoPeloGtin: achadosPorGtin.has(`${item.id}|${p.id}`), precoNosso: item.price, precoCatalogo: p.buy_box_winner?.price });

const fotoId = (u: unknown) => String(u ?? "").match(/D_(?:NQ_NP_)?(\d+-ML[A-Z]\d+)/)?.[1];
const fotosIdenticas = (item: Item, p: Item) => {
  const a = new Set((item.pictures || []).map((x: Item) => fotoId(x.secure_url || x.url)).filter(Boolean));
  return (p.pictures || []).some((x: Item) => a.has(fotoId(x.url)));
};

async function analisarUm(item: Item) {
  await marcarGtin(item);
  const alvos = await alvosPermitidos(item);
  const ordem = { mesmo: 0, incerto: 1, diferente: 2 } as const;
  const lista = alvos.map((p) => ({ p, c: cmp(item, p) })).sort((a, b) => ordem[a.c.veredito] - ordem[b.c.veredito]);
  const melhor = lista[0];
  const variosMesmo = lista.filter((x) => x.c.veredito === "mesmo").length > 1;
  let resultado: string = melhor ? melhor.c.veredito : "sem_sugestao_do_ml";
  if (variosMesmo) resultado = "incerto";

  // Se o ML associou o produto errado, procura o certo para o dono escolher no navegador.
  let certo: { id: string; nome: string } | undefined;
  if (resultado !== "mesmo") {
    for (const [pid] of await candidatos(item)) {
      if (alvos.some((a) => a.id === pid)) continue;
      const p = await produto(pid);
      if (p && cmp(item, p).veredito === "mesmo") { certo = { id: p.id, nome: p.name }; break; }
    }
  }
  if (resultado === "incerto" && melhor) anotar("duvidas", paraDono(item, melhor.p, melhor.c));
  if (resultado === "diferente" || resultado === "sem_sugestao_do_ml")
    anotar("navegador", {
      item: item.id, titulo: item.title,
      motivo: resultado === "sem_sugestao_do_ml" ? "o ML não associou produto do catálogo"
        : `o ML associou outro produto (${melhor!.p.id} ${curto(melhor!.p.name, 50)}: ${melhor!.c.conflitos.slice(0, 2).join("; ")}) — marcar "não é o mesmo produto"`,
      ...(certo ? { produto_certo_no_catalogo: `${certo.id} ${curto(certo.nome, 60)}` } : {}),
    });
  return {
    anuncio: item.id,
    titulo: curto(item.title),
    resultado,
    catalogo: melhor ? `${melhor.p.id} ${curto(melhor.p.name)}` : undefined,
    porque: melhor ? [...melhor.c.conflitos, ...(resultado === "mesmo" ? melhor.c.motivos : melhor.c.avisos)].slice(0, 4) : undefined,
    ...(certo ? { produto_certo_no_catalogo: `${certo.id} ${curto(certo.nome)} (ligar pelo navegador)` } : {}),
    ...(variosMesmo ? { atencao: "mais de um produto do catálogo parece igual: compare as fotos de cada um (reparar_fotos) e só leve ao dono se continuar em dúvida" } : {}),
    ...(resultado === "mesmo" && melhor && !temProvaGtin(melhor.c) ? { conferir_fotos: true } : {}),
    ...(melhor && fotosIdenticas(item, melhor.p) ? { fotos_identicas: "as fotos do catálogo são os mesmos arquivos das nossas" } : {}),
  };
}

const ROTEIRO = `ROTEIRO — CONSERTAR ANÚNCIOS COM PROBLEMA (JadyponHidro)

Regras do dono:
- Vá até o FIM sem pedir confirmação de passos óbvios e sem narrar cada passo; no final revise um por um e entregue o resumo.
- NUNCA ligue um anúncio a um produto do catálogo que não seja EXATAMENTE o mesmo produto.
  O mesmo código de barras pode ser unidade de um lado e kit com 10 do outro: confira a QUANTIDADE sempre.
  Texto diferente do ML não quer dizer produto diferente (o ML escreve do jeito dele), por isso confira tudo:
  código de barras, marca, modelo, quantidade, tipo de peça (Tê, Joelho, Luva...), material (PVC, galvanizado, latão...),
  ligação (rosca/soldável, BSP/NPT, macho/fêmea), linha (esgoto/água), bitola/mm/ângulo, voltagem, potência, cor e fotos.
  Preço muito diferente do catálogo costuma ser kit x unidade: vira dúvida.
- REGRA DO "DIFERENTE" (vale sempre): se o nosso anúncio e o catálogo discordam em QUALQUER dado que dá para medir ou comparar —
  milímetros, centímetros, litros, voltagem, potência, quantidade (unidade x kit), código de modelo diferente, linha/série diferente
  (ex.: Master x Basic) — o resultado é "diferente" NA HORA. Esse caso NÃO vira dúvida, NÃO vai ao dono e NÃO se liga.
  Só é "incerto" (dúvida) quando NADA mensurável discorda. Se o texto diverge mas tudo que dá para medir bate, VOCÊ compara as fotos.
  Anúncio com variações: cada variação é comparada e ligada separadamente (variation_id).
- FOTOS: VOCÊ compara as fotos dos dois lados, sozinho (reparar_fotos devolve as imagens na própria resposta).
  NUNCA peça ao dono para conferir fotos, abrir página de fotos ou decidir olhando imagens, e NUNCA gere página/arquivo
  de fotos para ele abrir. Compare produto, modelo, cor, acabamento, formato, embalagem e quantidade nas imagens.
- DÚVIDA que continuar DEPOIS de você olhar as fotos vai para o dono, no chat, uma por linha: nosso anúncio x produto do catálogo,
  as duas fotos (os dois links) e o motivo em UMA linha (use o campo "resumo" de reparar_duvidas). Espere ele dizer o que fazer.
  Só ligue um caso "diferente", ou "incerto" que ainda tenha dúvida, depois do "sim" dele para aquele par.
  Caso que as fotos e os dados confirmam que é o mesmo produto você resolve sozinho (passo 3) e NÃO leva ao dono.
- Preço, título, fotos, atacado e dados de anúncio publicado: só com o "sim" do dono. Não pergunte um por um: junte tudo numa
  tabela só (anúncio | como está | como fica), peça UM "sim" e aplique com aprovado_pelo_dono=true.
- Pesquisa de dado que falta: no máximo 3 tentativas por produto; depois vai para o relatório.
- Não trate "Próximos a serem pausados".
- O que não der pela API vai para o relatório; o dono faz pelo navegador.

Passos:
0. reparar_testar_api (primeira vez ou se der erro).
1. reparar_listar (todos).
2. PENDENTES PARA CORRIGIR: reparar_infracoes(item_ids) → prepare só o que foi apontado (fotos, ficha técnica, título), ponha todos na tabela única, e depois do "sim" aplique com reparar_editar → reparar_reativar se continuar pausado. Se a API não aceitar, reparar_anotar.
3. PARA VENDER NOVAMENTE e ELEGÍVEL PARA CONCORRÊNCIA: reparar_comparar_catalogo em lotes de até 20 →
   - "mesmo" com prova pelo código de barras: reparar_ligar_catalogo.
   - "mesmo" com conferir_fotos=true (sem código de barras): reparar_fotos → VOCÊ compara as imagens que vêm na resposta.
     Se forem o mesmo produto, reparar_ligar_catalogo com fotos_conferidas=true. Se houver qualquer diferença, vira dúvida para o dono.
   - "incerto": reparar_fotos → VOCÊ compara as imagens. Se as fotos e os dados confirmam o mesmo produto (inclusive quando a única
     diferença é texto: cor/acabamento/linha/nome do modelo), reparar_ligar_catalogo com fotos_conferidas=true (o plugin só aceita
     se não houver conflito de quantidade, medida, voltagem, potência ou tipo de peça). Se as fotos mostram produto diferente ou a
     dúvida continua, NÃO ligue: o caso fica em reparar_duvidas e vai ao dono com as duas fotos e o motivo em uma linha.
   - "diferente" (qualquer medida, voltagem, potência, quantidade, código de modelo ou linha/série que discorda) / "sem_sugestao_do_ml":
     NÃO ligue e NÃO leve ao dono como dúvida; fica no relatório para o dono marcar "não é o mesmo produto" no navegador
     (se aparecer produto_certo_no_catalogo, é o produto que o dono escolhe lá).
   Atenção: o ML só aceita ligar ao produto que ELE associou ao anúncio (ou aos filhos dele). O plugin já compara só com esses.
4. INATIVOS POR DESCUMPRIR POLÍTICAS: só reparar_infracoes e anotar o motivo (não dá para recuperar).
5. GANHAR DA CONCORRÊNCIA: reparar_concorrencia em lotes de até 50; não mude preço, as sugestões vão para o dono aprovar.
6. reparar_conferir em todos os anúncios mexidos.
7. Mostre ao dono só o que sobrou: reparar_duvidas (só as dúvidas que continuaram depois de você olhar as fotos, uma linha cada, com as duas fotos
   e o motivo) e reparar_relatorio (feito / fazer no navegador / preços para aprovar / erros). Nunca gere página de fotos.`;

export function registrarReparador(registerTool: Reg): void {
  registerTool("reparar_roteiro", {
    description: "LER PRIMEIRO para consertar anúncios com problema (pendentes, vender novamente, inativos, concorrência, elegíveis). Passo a passo e regras do dono.",
    inputSchema: {},
  }, async () => out(ROTEIRO));

  registerTool("reparar_testar_api", {
    description: "Somente leitura. Testa cada endereço da API usado pelo reparador e diz o que funciona.",
    inputSchema: {},
  }, async () => {
    try {
      const u = await userId();
      const r: Record<string, string> = {};
      const t = async (nome: string, f: () => Promise<unknown>) => { const x = await tenta(f); r[nome] = x.ok ? "OK" : `ERRO: ${x.e}`; return x; };
      const rev = await t("listar_em_revisao", () => meliGet<{ results?: string[] }>(`/users/${u}/items/search`, { status: "under_review", limit: 5 }));
      await t("listar_pausados_penalidade", () => meliGet(`/users/${u}/items/search`, { status: "paused", tags: "moderation_penalty", limit: 1 }));
      const el = await t("listar_elegiveis", () => meliGet<{ results?: string[] }>(`/users/${u}/items/search`, { tags: "catalog_listing_eligible", status: "active", limit: 2 }));
      const cat = await t("listar_catalogo", () => meliGet<{ results?: string[] }>(`/users/${u}/items/search`, { catalog_listing: "true", status: "active", limit: 1 }));
      const ids = [
        ...(rev.ok ? (rev.v as { results?: string[] }).results || [] : []),
        ...(el.ok ? (el.v as { results?: string[] }).results || [] : []),
      ];
      if (ids.length) await t("anuncios_em_lote", () => meliGet("/items/bulk", { ids: ids.slice(0, 2).join(",") }));
      await t("infracoes", () => meliGet(`/moderations/infractions/${u}`, { language: "PT", limit: 1 }));
      if (ids[0]) await t("ultima_moderacao", () => meliGet(`/moderations/last_moderation/${ids[0]}-ITM`));
      const eid = el.ok ? ((el.v as { results?: string[] }).results || [])[0] : undefined;
      if (eid) await t("elegibilidade", () => meliGet(`/items/${eid}/catalog_listing_eligibility`));
      const cid = cat.ok ? ((cat.v as { results?: string[] }).results || [])[0] : undefined;
      if (cid) await t("preco_para_ganhar", () => meliGet(`/items/${cid}/price_to_win`, { siteId: SITE, version: "v2" }));
      await t("busca_catalogo", () => meliGet("/products/search", { status: "active", site_id: SITE, q: "registro esfera 3/4", limit: 1 }));
      return out({ user_id: u, resultado: r });
    } catch (e) { return erro(e); }
  });

  registerTool("reparar_listar", {
    description: "Somente leitura. Lista anúncios por filtro: pendentes_corrigir, para_vender_novamente, inativos_politicas, concorrencia, elegiveis_concorrencia.",
    inputSchema: { tipo: z.enum(["pendentes_corrigir", "para_vender_novamente", "inativos_politicas", "concorrencia", "elegiveis_concorrencia", "todos"]).default("todos") },
  }, async ({ tipo }) => {
    try {
      const quer = (k: string) => tipo === "todos" || tipo === k;
      const g: Record<string, unknown[]> = { pendentes_corrigir: [], para_vender_novamente: [], inativos_politicas: [], concorrencia: [], elegiveis_concorrencia: [] };
      const erros: Record<string, string> = {};
      if (quer("pendentes_corrigir") || quer("para_vender_novamente") || quer("inativos_politicas")) {
        // A busca por status=under_review volta vazia: a lista sai das infrações (90 dias) + busca.
        const inf = new Map<string, Infracao>();
        const ri = await tenta(() => infracoesTodas());
        if (ri.ok) { for (const i of ri.v) if (!inf.has(i.item)) inf.set(i.item, i); }
        else erros.infracoes = ri.e;
        const ids = new Set<string>(inf.keys());
        for (const q of [{ status: "under_review" }, { status: "paused", tags: "moderation_penalty" }] as Array<Record<string, string>>) {
          const r = await tenta(() => buscarIds(q));
          if (r.ok) r.v.forEach((i) => ids.add(i)); else erros[JSON.stringify(q)] = r.e;
        }
        for (const it of await bulk([...ids])) {
          if (it.status !== "under_review" && it.status !== "paused") continue; // já resolvido
          const ssub: string[] = it.sub_status || [];
          if (it.status === "paused" && (ssub.includes("paused_by_seller") || ssub.includes("out_of_stock")) && !(it.tags || []).includes("moderation_penalty")) continue; // pausado por você ou sem estoque
          const i = inf.get(it.id);
          const c = classificar(it, i?.motivo);
          if (g[c] && quer(c)) g[c].push({ id: it.id, titulo: curto(it.title, 60), status: `${it.status}/${(it.sub_status || []).join(",")}`, motivo: i?.motivo, como_corrigir: i?.como_corrigir, secao: i?.secao });
        }
      }
      if (quer("concorrencia")) { const r = await tenta(() => buscarIds({ catalog_listing: "true", status: "active" })); if (r.ok) g.concorrencia = r.v; else erros.concorrencia = r.e; }
      if (quer("elegiveis_concorrencia")) {
        const r = await tenta(() => buscarIds({ tags: "catalog_listing_eligible", status: "active" }));
        if (!r.ok) erros.elegiveis = r.e;
        else {
          // Só os que ainda podem entrar no catálogo (READY_FOR_OPTIN); os que já competem saem.
          const prontos: string[] = [], outros: Record<string, number> = {}, falhas = new Map<string, string>();
          const olhar = async (id: string) => {
            const e = await tenta(() => meliGet<Item>(`/items/${id}/catalog_listing_eligibility`));
            if (!e.ok) { falhas.set(id, e.e); return; }
            falhas.delete(id);
            const x = e.v;
            const st = x.status || (x.variations || []).map((v: Item) => v.status).find((s: string) => s === "READY_FOR_OPTIN") || "SEM_STATUS";
            const pronto = st === "READY_FOR_OPTIN" || (x.variations || []).some((v: Item) => v.status === "READY_FOR_OPTIN");
            if (pronto) prontos.push(id); else outros[st] = (outros[st] || 0) + 1;
          };
          for (let i = 0; i < r.v.length; i += 8) await Promise.all(r.v.slice(i, i + 8).map(olhar));
          // Quem não respondeu: tenta de novo, um por vez, com pausa. Nada some em silêncio.
          for (const id of [...falhas.keys()]) { await new Promise((ok) => setTimeout(ok, 600)); await olhar(id); }
          g.elegiveis_concorrencia = prontos; // nunca devolve a lista sem filtro
          const somaOutros = Object.values(outros).reduce((a, b) => a + b, 0);
          erros.conferencia = `${r.v.length} com a etiqueta = ${prontos.length} prontos + ${somaOutros} fora da lista + ${falhas.size} sem resposta`;
          if (somaOutros) erros.fora_da_lista = JSON.stringify(outros);
          if (falhas.size) erros.elegibilidade_sem_resposta = [...falhas].map(([id, m]) => `${id}: ${m}`).join(" | ");
        }
      }
      return out({ resumo: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.length])), grupos: g, erros });
    } catch (e) { return erro(e); }
  });

  registerTool("reparar_infracoes", {
    description: "Somente leitura. Motivo de cada infração e como corrigir. Com item_ids, traz a última moderação de cada anúncio.",
    inputSchema: { item_ids: z.array(z.string()).max(30).optional(), desde: z.string().optional() },
  }, async ({ item_ids, desde }) => {
    try {
      if (item_ids?.length) {
        const res = [];
        for (const id of item_ids) {
          const r = await tenta(() => meliGet<Item[]>(`/moderations/last_moderation/${id}-ITM`));
          if (!r.ok) { res.push({ item: id, erro: r.e }); continue; }
          res.push(...(Array.isArray(r.v) ? r.v : [r.v]).map((m: Item) => ({
            item: id, filtro: m.name, data: String(m.date_created || "").slice(0, 10),
            motivo: semHtml((m.wordings || []).find((w: Item) => w.type === "REASON")?.value),
            como_corrigir: semHtml((m.wordings || []).find((w: Item) => w.type === "REMEDY")?.value),
            onde: (m.evidences || []).map((e: Item) => `${e.section_name}: ${curto(e.text_matched, 60)}`),
          })));
        }
        return out(res);
      }
      return out(await infracoesTodas(desde));
    } catch (e) { return erro(e); }
  });

  registerTool("reparar_comparar_catalogo", {
    description: "Somente leitura. Compara anúncios com o catálogo (sugestão do ML, código de barras, marca+modelo, título), conferindo QUANTIDADE (unidade x kit). Veredito: mesmo / incerto / diferente. REGRA: qualquer discordância em dado mensurável (mm, cm, litros, voltagem, potência, quantidade unidade x kit, código de modelo, linha/série como Master x Basic) = 'diferente' na hora, sem passar por dúvida; 'incerto' só quando nada mensurável discorda. Nos incertos (e nos 'mesmo' sem código de barras) VOCÊ compara as fotos com reparar_fotos antes de decidir; só o que continuar em dúvida depois das fotos fica em reparar_duvidas para o dono. Nunca peça ao dono para olhar fotos nem gere página de fotos.",
    inputSchema: { item_ids: z.array(z.string()).min(1).max(20) },
  }, async ({ item_ids }) => {
    const res = [];
    for (const id of item_ids) res.push(...(await analisar(id)));
    return out(res);
  });

  registerTool("reparar_duvidas", {
    description: "Somente leitura. Casos ainda em dúvida (os que você ligou depois de comparar as fotos já saem daqui). Antes de mostrar ao dono, compare as fotos com reparar_fotos e tire o que as fotos resolvem; mostre só o que continuar em dúvida, uma linha por caso: nosso anúncio x catálogo, as duas fotos (campo 'fotos') e o motivo (campo 'resumo'). Nunca gere página de fotos.",
    inputSchema: {},
  }, async () => out({ total: rel.duvidas.length, casos: rel.duvidas }));

  registerTool("reparar_ligar_catalogo", {
    description: "ESCREVE: liga o anúncio ao catálogo. O plugin compara de novo e só liga se for 'mesmo'. 'Incerto' liga com fotos_conferidas=true quando VOCÊ comparou as fotos (reparar_fotos) e elas confirmam o mesmo produto e não há conflito de quantidade, medida, voltagem, potência ou tipo de peça. 'Diferente', ou incerto que continuou em dúvida, só com aprovado_pelo_dono=true, depois do 'sim' do dono no chat para este par.",
    inputSchema: { item_id: z.string(), catalog_product_id: z.string(), variation_id: z.number().optional(), aprovado_pelo_dono: z.boolean().default(false), fotos_conferidas: z.boolean().default(false) },
  }, async ({ item_id, catalog_product_id, variation_id, aprovado_pelo_dono, fotos_conferidas }) => {
    try {
      const bruto = await meliGet<Item>(`/items/${item_id}`);
      if ((bruto.variations || []).length && !variation_id) return out({ recusado: true, motivo: "Anúncio tem variações: informe variation_id (cada variação é comparada separadamente)." });
      const item = comVariacao(bruto, (bruto.variations || []).find((v: Item) => v.id === variation_id));
      const alvos = await alvosPermitidos(item);
      const p = alvos.find((a) => a.id === catalog_product_id) || (item.catalog_product_id === catalog_product_id ? await produto(catalog_product_id) : null);
      if (!p) return out({ recusado: true, motivo: `O ML só deixa ligar este anúncio ao produto que ele associou (${item.catalog_product_id || "nenhum"}${alvos.length ? `; opções: ${alvos.map((a) => a.id).join(", ")}` : ""}). Outro produto só pelo navegador.` });
      await marcarGtin(item);
      const c = cmp(item, p);
      // Incerto + fotos comparadas por você: só passa se os conflitos forem de TEXTO (cor, acabamento, linha, material;
      // nome do modelo só quando o ML achou pelo código de barras). Quantidade, medida, voltagem, potência e tipo de peça nunca.
      const soTexto = c.conflitos.every((x) => /^(COLOR|MAIN_COLOR|FINISH|MATERIAL|LINE)\b/i.test(x) || (/^MODELO\b/i.test(x) && temProvaGtin(c)));
      const fotoLibera = fotos_conferidas && c.veredito === "incerto" && soTexto;
      if (c.veredito !== "mesmo" && !aprovado_pelo_dono && !fotoLibera) {
        if (!rel.duvidas.some((d) => d.anuncio === item_id && d.catalog_product_id === catalog_product_id)) anotar("duvidas", paraDono(item, p, c));
        return out({ recusado: true, veredito: c.veredito, nao_bate: c.conflitos, atencao: c.avisos, motivo: "Não é certeza que é o mesmo produto. Compare as fotos você mesmo (reparar_fotos); se confirmam e não há conflito de quantidade/medida/voltagem/potência, chame de novo com fotos_conferidas=true. Se a dúvida continuar, leve ao dono em uma linha com as duas fotos e o motivo (reparar_duvidas) e só ligue com o 'sim' dele." });
      }
      if (c.veredito === "mesmo" && !temProvaGtin(c) && !fotos_conferidas && !aprovado_pelo_dono)
        return out({ recusado: true, veredito: c.veredito, motivo: "Sem código de barras como prova: compare as FOTOS dos dois lados você mesmo (reparar_fotos devolve as imagens) e chame de novo com fotos_conferidas=true se forem o mesmo produto." });
      const r = await meliPost<Item>("/items/catalog_listings", { item_id, catalog_product_id, ...(variation_id ? { variation_id } : {}) });
      anotar("feitos", { item: item_id, titulo: bruto.title, acao: `ligado ao catálogo ${catalog_product_id}${variation_id ? ` (variação ${variation_id})` : ""}`, veredito: c.veredito, aprovado_pelo_dono, fotos_conferidas });
      rel.duvidas = rel.duvidas.filter((d) => !(d.anuncio === item_id && d.catalog_product_id === catalog_product_id)); // resolvido: sai da lista de dúvidas
      return out({ ok: true, veredito: c.veredito, anuncio_catalogo: r.id });
    } catch (e) { anotar("erros", { item: item_id, acao: "ligar ao catálogo", erro: msg(e) }); return erro(e); }
  });

  registerTool("reparar_concorrencia", {
    description: "Somente leitura. Anúncios de catálogo: ganhando/perdendo, preço atual, preço para ganhar, fatores (Full, parcelas) e se há automação de preço. Sugestões vão para o dono aprovar.",
    inputSchema: { item_ids: z.array(z.string()).min(1).max(50) },
  }, async ({ item_ids }) => {
    const res = [];
    for (const id of item_ids) {
      const p = await tenta(() => meliGet<Item>(`/items/${id}/price_to_win`, { siteId: SITE, version: "v2" }));
      if (!p.ok) { res.push({ item: id, erro: p.e }); continue; }
      const a = await tenta(() => meliGet<Item>(`/pricing-automation/items/${id}/rules`));
      const automacao = a.ok && /"status"\s*:\s*"active"/i.test(JSON.stringify(a.v)) ? "LIGADA (API não muda o preço)" : "não";
      const l = { item: id, status: p.v.status, preco_atual: p.v.current_price, preco_para_ganhar: p.v.price_to_win, fatores: (p.v.boosts || []).filter((b: Item) => b.status !== "boosted").map((b: Item) => b.description), automacao_preco: automacao };
      if (p.v.status && p.v.status !== "winning") anotar("precos", l);
      res.push(l);
    }
    return out(res);
  });

  registerTool("reparar_editar", {
    description: "ESCREVE: corrige campos do anúncio apontados na infração (title, pictures, attributes...). Só com aprovado_pelo_dono=true, depois de UM sim do dono para a tabela com todas as correções.",
    inputSchema: { item_id: z.string(), campos: z.record(z.any()), aprovado_pelo_dono: z.boolean().default(false) },
  }, async ({ item_id, campos, aprovado_pelo_dono }) => {
    const nao = recusaSemAprovacao(item_id, campos, aprovado_pelo_dono);
    if (nao) return out({ recusado: true, motivo: nao });
    try {
      const r = await meliPut<Item>(`/items/${item_id}`, campos);
      anotar("feitos", { item: item_id, titulo: r.title, acao: `editado: ${Object.keys(campos).join(", ")}` });
      return out({ ok: true, item: slim(r) });
    } catch (e) { anotar("erros", { item: item_id, acao: `editar ${Object.keys(campos).join(",")}`, erro: msg(e) }); return erro(e); }
  });

  registerTool("reparar_reativar", {
    description: "ESCREVE: reativa um anúncio pausado depois de corrigido.",
    inputSchema: { item_id: z.string() },
  }, async ({ item_id }) => {
    try {
      const r = await meliPut<Item>(`/items/${item_id}`, { status: "active" });
      anotar("feitos", { item: item_id, titulo: r.title, acao: "reativado" });
      return out({ ok: true, item: slim(r) });
    } catch (e) { anotar("erros", { item: item_id, acao: "reativar", erro: msg(e) }); return erro(e); }
  });

  registerTool("reparar_conferir", {
    description: "Somente leitura. Relê anúncios depois da correção: status, sub_status e alertas.",
    inputSchema: { item_ids: z.array(z.string()).min(1).max(50) },
  }, async ({ item_ids }) => out((await bulk(item_ids)).map(slim)));

  registerTool("reparar_fotos", {
    description: "Somente leitura. Devolve as FOTOS (imagens na própria resposta) do NOSSO anúncio e do produto do CATÁLOGO para VOCÊ comparar sozinho antes de ligar: mesmo produto, modelo, cor, acabamento, formato, embalagem e quantidade. Não peça ao dono para olhar fotos e não gere página de fotos.",
    inputSchema: { item_id: z.string(), catalog_product_id: z.string(), quantas: z.number().int().min(1).max(3).default(2) },
  }, async ({ item_id, catalog_product_id, quantas }) => {
    try {
      const it = await meliGet<Item>(`/items/${item_id}`);
      const p = await produto(catalog_product_id);
      const nossas = (it.pictures || []).slice(0, quantas).map((x: Item) => x.secure_url || x.url);
      const deles = (p?.pictures || []).slice(0, quantas).map((x: Item) => x.url);
      const info = {
        nosso: { titulo: it.title, fotos: nossas },
        catalogo: { nome: p?.name, fotos: deles, link: `https://www.mercadolivre.com.br/p/${catalog_product_id}` },
      };
      const content: Result["content"] = [{ type: "text", text: JSON.stringify(info) }];
      let semImagem = 0;
      for (const [lado, urls] of [["NOSSO", nossas], ["CATÁLOGO", deles]] as Array<[string, string[]]>) {
        let n = 0;
        for (const u of urls) {
          n++;
          const m = await miniatura(u);
          if (!m) { semImagem++; continue; }
          content.push({ type: "text", text: `${lado} — foto ${n}` }, { type: "image", data: m.data, mimeType: m.mimeType });
        }
      }
      if (semImagem) content.push({ type: "text", text: `${semImagem} foto(s) não puderam ser baixadas aqui (links acima). Abra os links no navegador você mesmo para comparar; não passe isso ao dono.` });
      return { content };
    } catch (e) { return erro(e); }
  });

  registerTool("reparar_ler_api", {
    description: "Somente leitura: GET em qualquer caminho da API do ML (para investigar um caso). Não escreve nada.",
    inputSchema: { caminho: z.string().startsWith("/"), parametros: z.record(z.string()).optional() },
  }, async ({ caminho, parametros }) => {
    try { return out(await meliGet(caminho, parametros)); } catch (e) { return erro(e); }
  });

  registerTool("reparar_anotar", {
    description: "Anota no relatório algo que não deu pela API e que o dono vai fazer pelo navegador.",
    inputSchema: { item_id: z.string(), titulo: z.string().optional(), motivo: z.string() },
  }, async ({ item_id, titulo, motivo }) => { anotar("navegador", { item: item_id, titulo, motivo }); return out({ ok: true }); });

  registerTool("reparar_relatorio", {
    description: "Relatório final curto: feito, fazer no navegador, dúvidas para o dono, preços para aprovar e erros. Também salva em arquivo.",
    inputSchema: {},
  }, async () => {
    const unico = (a: Linha[]) => [...new Map(a.map((x) => [`${x.item}|${x.motivo}`, x])).values()];
    const r = {
      data: new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      totais: { feitos: rel.feitos.length, fazer_no_navegador: unico(rel.navegador).length, duvidas_para_o_dono: rel.duvidas.length, precos_para_aprovar: rel.precos.length, erros: rel.erros.length },
      feitos: rel.feitos, fazer_no_navegador: unico(rel.navegador),
      duvidas_para_o_dono: rel.duvidas.map((d) => ({ anuncio: d.anuncio, catalogo: d.catalog_product_id, nao_bate: d.nao_bate, atencao: d.atencao })),
      precos_para_aprovar: rel.precos, erros: rel.erros,
    };
    let arquivo: string | undefined;
    try {
      const dir = path.dirname(config.tokensFile);
      fs.mkdirSync(dir, { recursive: true });
      arquivo = path.join(dir, `relatorio-reparador-${new Date().toISOString().slice(0, 10)}.json`);
      fs.writeFileSync(arquivo, JSON.stringify(r, null, 2));
    } catch { /* só não salva o arquivo */ }
    return out({ ...r, arquivo });
  });
}

export const REPARADOR_TOOLS = [
  "reparar_roteiro", "reparar_testar_api", "reparar_listar", "reparar_infracoes", "reparar_comparar_catalogo",
  "reparar_duvidas", "reparar_ligar_catalogo", "reparar_concorrencia", "reparar_editar", "reparar_reativar",
  "reparar_conferir", "reparar_anotar", "reparar_relatorio", "reparar_ler_api", "reparar_fotos",
] as const;
export const REPARADOR_WRITE = ["reparar_ligar_catalogo", "reparar_editar", "reparar_reativar"] as const;
