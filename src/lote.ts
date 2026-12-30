// preparar_lote: faz DENTRO do plugin (sem gastar token do Claude) todo o
// trabalho de pesquisa de até 20 produtos, sem nenhum custo:
// fornecedor (Casa Mimosa: dados + fotos oficiais) → páginas da internet lidas
// pela chave grátis do Gemini, no máximo 2 tentativas por produto (EAN,
// peso, medidas, NCM, CEST) → categoria do ML → Gemini escreve título, descrição e características da categoria → SKU novo
// → ficha salva → preço calculado. Devolve UMA tabela curta.

import { meliGet } from "./meli-client.js";
import { config } from "./config.js";
import { dadosMimosa, salvarFotosFornecedor } from "./fornecedor.js";
import { pesquisarProduto } from "./pesquisa-produto.js";
import { perguntarGeminiGratis } from "./gemini.js";
import { eanLimpo, mesmoProdutoExato } from "./exato.js";
import fs from "node:fs";
import path from "node:path";
import { saveFicha, fichaDoFornecedor, loadFicha, listFichas, fichaPackage, type Ficha } from "./ficha.js";
import type { Achado } from "./pesquisa.js";
import { getCategoryAttributes, isFillable, isRequired } from "./listing.js";
import { calcularPreco } from "./pricing.js";

export interface ItemLote {
  nome: string;
  fornecedor?: "mimosa" | "eletroleste" | "outro";
  referencia?: string;
  custo?: number;
  quantidade_kit?: number;
  marca?: string;
  modelo?: string;
  fotos_url?: string[];
}

let ultimoSku = 0;
function proximoSku(): string {
  if (!ultimoSku) {
    // SKUs curtos (5 dígitos) como os que ele já usa; nunca repete ficha existente
    const nums = listFichas(100000)
      .map((f) => Number(f.sku))
      .filter((n) => Number.isFinite(n) && n >= 10000 && n < 100000);
    ultimoSku = nums.length ? Math.max(...nums) : 10000;
  }
  while (loadFicha(String(++ultimoSku)));
  return String(ultimoSku);
}

async function emParalelo<T, R>(itens: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(itens.length);
  let k = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, itens.length) }, async () => {
      while (k < itens.length) {
        const i = k++;
        out[i] = await fn(itens[i], i);
      }
    })
  );
  return out;
}

// mesmo nome que o Buscador de Fotos usa (nomeSeguro), para ele achar as fotos do fornecedor como referência
export const nomeArquivo = (s: string) => s.normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "foto";

// Regra do Khalil: produto IGUAL no catálogo do ML → vale o EAN do catálogo.
// Igual = mesma marca, medida, voltagem, quantidade e código (ver exato.ts).
async function eanDoCatalogo(nome: string, marca?: string, modelo?: string) {
  const q = [marca, modelo, nome].filter(Boolean).join(" ").replace(/\b\d{6,}\b/g, " ");
  const r = await meliGet<{ results?: Array<Record<string, any>> }>("/products/search", { site_id: config.siteId, q, limit: 10 });
  for (const x of r.results ?? []) {
    const gtin = eanLimpo((x.attributes ?? []).find((a: any) => a.id === "GTIN")?.value_name);
    if (gtin && mesmoProdutoExato({ nome, marca, modelo }, x))
      return { ean: gtin, fonte: `catálogo Mercado Livre ${x.id} (mesmo produto: ${String(x.name).slice(0, 50)})` };
  }
  return null;
}

// Corta no fim de uma palavra (o corte seco em 60 deixava "Galvaniz").
export function tituloAte60(t: string | undefined, kit = 1): string | undefined {
  let x = t?.replace(/\s+/g, " ").trim();
  if (!x) return undefined;
  // kit: a quantidade vem primeiro
  if (kit > 1 && !new RegExp(`^(kit\\s+)?${kit}\\b`, "i").test(x)) x = `Kit ${kit} ${x.replace(/^kit\s+/i, "")}`;
  if (x.length <= 60) return x;
  const c = x.slice(0, 61);
  return c.slice(0, Math.max(c.lastIndexOf(" "), 1)).replace(/\s+(de|da|do|para|com|e|em|-)$/i, "").slice(0, 60);
}

async function escrever(dados: Record<string, unknown>, attrs: Array<Record<string, unknown>>) {
  const lista = attrs
    .filter((a) => isFillable(a) && !["BRAND", "MODEL", "GTIN", "SELLER_SKU", "EMPTY_GTIN_REASON"].includes(String(a.id)))
    .slice(0, 40)
    .map((a) => {
      const vals = Array.isArray(a.values) ? (a.values as Array<{ name?: string }>).slice(0, 12).map((v) => v.name) : [];
      return `${a.id} (${a.name})${isRequired(a) ? " *" : ""}${vals.length ? ": " + vals.join(" | ") : ""}`;
    })
    .join("\n");
  const prompt =
    "Você escreve anúncios do Mercado Livre da loja JadyponHidro (material hidráulico/construção). Use SÓ os dados abaixo; não invente norma, certificação, garantia nem medida.\n" +
    "1) titulo: até 60 caracteres, Cada Palavra Com Inicial Maiúscula, sem emoji, com as palavras que o cliente busca: [produto] + [medida/modelo] + [uso] + [marca se couber]. Kit: começa pela quantidade total (\"Kit 10 ...\").\n" +
    "2) descricao: texto puro, até 1000 caracteres: linha \"[Produto] – [medida/modelo] – [marca]\"; parágrafo de uso; parágrafo de características; depois \"ESPECIFICAÇÕES TÉCNICAS\" com linhas \"Campo: valor\". Sem emoji, sem CAIXA ALTA fora desse título.\n" +
    "3) atributos: para cada característica da lista que os dados permitem responder, o valor (nas listas fechadas, use exatamente um dos valores; números com unidade, ex.: \"25 mm\"). Não responda o que não souber.\n" +
    'Responda SÓ JSON: {"titulo":"","descricao":"","atributos":{"ID":"valor"}}\n\n' +
    "DADOS:\n" + JSON.stringify(dados) + "\n\nCARACTERÍSTICAS DA CATEGORIA:\n" + lista;
  const txt = (await perguntarGeminiGratis(prompt)).resposta;
  const m = txt.match(/\{[\s\S]*\}/);
  return m ? (JSON.parse(m[0]) as { titulo?: string; descricao?: string; atributos?: Record<string, string> }) : {};
}

async function umProduto(p: ItemLote, pasta: string) {
  const faltas: string[] = [];
  const forn = p.fornecedor ?? (p.referencia && /^\d{4,7}$/.test(p.referencia) ? "mimosa" : "outro");
  let nome = p.nome;
  let marca = p.marca;
  let custo = p.custo;
  let ean: string | undefined;
  let eanFonte: string | undefined;
  let especificacoes: Record<string, string> | undefined;
  let descFornecedor: string | undefined;
  let link: string | undefined;
  let avisoGemini: string | undefined;
  const fotos: string[] = [];
  const base = nomeArquivo(p.nome);
  // Lote repetido: usa a ficha que já existe em vez de criar outro SKU
  const nomeForn = forn === "mimosa" ? "Casa Mimosa" : forn === "eletroleste" ? "Eletroleste" : undefined;
  const existente = nomeForn && p.referencia ? fichaDoFornecedor(nomeForn, p.referencia, p.quantidade_kit ?? 1) : null;
  if (existente?.anuncio_id) return { nome: p.nome, sku: existente.sku, JA_ANUNCIADO: existente.anuncio_id };

  if (forn === "mimosa") {
    const r = await dadosMimosa(p.referencia ?? p.nome, 1).catch(() => null);
    const m = r?.produtos[0];
    if (m && !String(m.retirada ?? "").startsWith("imediata")) {
      // Khalil só anuncia o que está pronto para retirar na Casa Mimosa (nada de encomenda)
      return { nome: p.nome, FORA_DO_LOTE: `${m.retirada}. Escolha outro produto.` };
    }
    if (m) {
      nome = String(m.nome ?? nome);
      marca ??= m.marca;
      custo ??= m.custo_site;
      if (eanLimpo(m.ean)) { ean = eanLimpo(m.ean); eanFonte = "Casa Mimosa (fornecedor)"; }
      especificacoes = m.especificacoes;
      descFornecedor = m.descricao;
      link = m.link;
      if (m.fotos.length) {
        const s = await salvarFotosFornecedor(m.fotos, pasta, base).catch(() => null);
        if (s?.salvas.length) fotos.push(...s.salvas);
        else faltas.push("foto do fornecedor: " + (s?.problemas?.join("; ") ?? "não baixou"));
      }
    } else faltas.push("não achei na Casa Mimosa");
  }
  if (forn === "eletroleste" && p.referencia) {
    // foto base da Eletroleste: o código é o nome da foto (_3 = 500 px); a margem é cortada e a foto ampliada
    const url = `https://www.eletroleste.com.br/images/produtos/${encodeURIComponent(p.referencia.trim())}_3.jpg`;
    const s = await salvarFotosFornecedor([url, ...(p.fotos_url ?? [])], pasta, base).catch(() => null);
    if (s?.salvas.length) fotos.push(...s.salvas);
    else faltas.push("foto da Eletroleste: " + (s?.problemas?.join("; ") ?? "não baixou") + " (use o Buscador com codigo)");
  }
  // custo informado/do site é da unidade: o anúncio do kit custa unidade × quantidade
  if (custo && p.quantidade_kit && p.quantidade_kit > 1) custo = custo * p.quantidade_kit;

  // EAN de graça primeiro (fornecedor, catálogo do ML); a pesquisa só procura o que falta
  const buscaNome = [nome, marca, p.modelo].filter(Boolean).join(" ");
  if (!ean) {
    const c = await eanDoCatalogo(nome, marca, p.modelo).catch(() => null);
    if (c) { ean = c.ean; eanFonte = c.fonte; }
  }
  const conhecidos: Record<string, Achado> = {};
  if (ean) conhecidos["EAN"] = { valor: ean, site: eanFonte ?? "fornecedor" };
  if (especificacoes?.["Cor"]) conhecidos["cor"] = { valor: especificacoes["Cor"], site: "fornecedor" };
  // ficha de um lote anterior: o que já está lá não se pesquisa de novo
  if (existente) {
    const da = { "EAN": existente.gtin, "peso (gramas)": existente.peso_g, "altura (cm)": existente.altura_cm, "largura (cm)": existente.largura_cm, "comprimento (cm)": existente.comprimento_cm, "NCM": existente.ncm, "CEST": existente.cest };
    for (const [k, v] of Object.entries(da)) if (v !== undefined && !conhecidos[k]) conhecidos[k] = { valor: v, site: "ficha salva" };
    if (existente.gtin && !ean) { ean = existente.gtin; eanFonte = existente.gtin_fonte; }
  }
  let ach: Record<string, Achado> = conhecidos;
  let parar = false;
  try {
    const r = await pesquisarProduto({ produto: buscaNome, marca, modelo: p.modelo, conhecidos, max: 2 });
    ach = r.achou;
    parar = Boolean(r.parar_e_avisar);
    if (r.gemini_aviso) avisoGemini = r.gemini_aviso.split(". ")[0].slice(0, 120);
  } catch (e) {
    faltas.push("pesquisa: " + (e as Error).message.slice(0, 80));
  }
  // valor de produto parecido: um pouco para cima (+10%), como o Khalil pede
  const num = (k: string) => (ach[k] ? Math.ceil(Number(ach[k].valor) * (ach[k].parecido ? 1.1 : 1)) : undefined);
  if (!ean && ach["EAN"]) { ean = String(ach["EAN"].valor); eanFonte = ach["EAN"].site; }
  const estimados = Object.entries(ach).filter(([, v]) => v.parecido).map(([k]) => k);

  // categoria e texto do anúncio
  const disc = await meliGet<Array<{ category_id?: string; category_name?: string }>>(`/sites/${config.siteId}/domain_discovery/search`, { q: nome, limit: 1 }).catch(() => []);
  const categoria = Array.isArray(disc) ? disc[0] : undefined;
  const attrs = categoria?.category_id ? await getCategoryAttributes(categoria.category_id).catch(() => []) : [];
  const dados = {
    nome, marca, modelo: p.modelo, quantidade_kit: p.quantidade_kit ?? 1, ean,
    material: ach["material"]?.valor, cor: ach["cor"]?.valor, diametro_cm: ach["diâmetro (cm)"]?.valor,
    especificacoes, descricao_fornecedor: descFornecedor,
  };
  let texto: Awaited<ReturnType<typeof escrever>> = {};
  if (existente?.titulo && existente.descricao) texto = {};
  else try { texto = await escrever(dados, attrs); } catch (e) { faltas.push("texto: " + (e as Error).message.slice(0, 60)); }

  const sku = existente?.sku ?? proximoSku();
  const ficha: Partial<Ficha> & { sku: string } = {
    sku,
    titulo: tituloAte60(texto.titulo, p.quantidade_kit),
    nome_pesquisa: buscaNome,
    nome_produto: base,
    descricao: texto.descricao,
    marca,
    modelo: p.modelo,
    gtin: eanLimpo(ean),
    gtin_fonte: eanFonte,
    peso_g: num("peso (gramas)"),
    comprimento_cm: num("comprimento (cm)"),
    largura_cm: num("largura (cm)"),
    altura_cm: num("altura (cm)"),
    custo,
    quantidade_kit: p.quantidade_kit ?? 1,
    fornecedor: nomeForn,
    codigo_fornecedor: p.referencia,
    link_fornecedor: link,
    categoria_ml: categoria?.category_id,
    ncm: ach["NCM"] ? String(ach["NCM"].valor) : undefined,
    cest: ach["CEST"] ? String(ach["CEST"].valor) : undefined,
    fotos: fotos.length ? fotos : undefined,
    pasta_fotos: pasta,
    caracteristicas: texto.atributos,
    estimados: estimados.length ? estimados : undefined,
  };
  const f = saveFicha(ficha);
  for (const [k, v] of Object.entries({ titulo: f.titulo, descricao: f.descricao, gtin: f.gtin, custo: f.custo, peso: f.peso_g, medidas: f.altura_cm && f.largura_cm && f.comprimento_cm, ncm: f.ncm, cest: f.cest }))
    if (!v) faltas.push(k);

  let preco: { preco?: number; voce_recebe?: number; lucro?: number } | string | undefined;
  const pkg = fichaPackage(f);
  if (f.custo && categoria?.category_id) {
    preco = await calcularPreco({ custo: f.custo, category_id: categoria.category_id, embalagem: pkg, lucro: {} })
      .then((r) => ({ preco: (r as any).preco, voce_recebe: (r as any).voce_recebe, lucro: (r as any).lucro }))
      .catch((e) => "erro: " + (e as Error).message.slice(0, 60));
  }
  return {
    sku,
    titulo: f.titulo,
    ean: f.gtin ? `${f.gtin} (${String(f.gtin_fonte ?? "").slice(0, 30)})` : undefined,
    custo: f.custo,
    preco,
    categoria: categoria ? `${categoria.category_id} ${categoria.category_name}` : undefined,
    peso_medidas: pkg ? `${f.peso_g} g ${f.comprimento_cm}x${f.largura_cm}x${f.altura_cm}` : undefined,
    ncm_cest: `${f.ncm ?? "?"}/${f.cest ?? "?"}`,
    fotos_fornecedor: fotos.length,
    nome_arquivo: base,
    codigo_eletroleste: forn === "eletroleste" ? p.referencia : undefined,
    link_fornecedor: link,
    categoria_ml: categoria?.category_id,
    estimados: f.estimados,
    FALTA: faltas.length ? faltas : undefined,
    PARAR: faltas.length && parar ? "limite de tentativas: não pesquise mais este produto" : undefined,
    gemini: avisoGemini,
  };
}

// O lote roda em segundo plano: a chamada do Claude tem limite de tempo (no
// teste, 5 produtos passaram de 3 min e a chamada caiu). preparar_lote espera
// até ~100 s; o que não ficou pronto se busca com status_lote.
type Linha = Record<string, unknown>;
interface Lote { total: number; linhas: Linha[]; pronto: boolean; inicio: number; proximo?: string; omitidas?: number }
const lotes = new Map<string, Lote>();
const entregues = new Map<string, Set<number>>();

const PROXIMO =
  "Próximo: 1) FALTA titulo/descricao: escreva você com os dados da linha e salvar_ficha_produto. FALTA peso/medidas/ncm/cest: valor de produto MUITO parecido, um pouco para cima (sem pesquisar de novo se a linha diz PARAR). FALTA gtin: não invente; produto PENDENTE no resumo. 2) Fotos: as do fornecedor já estão na ficha; só com fotos_fornecedor = 0 use salvar_foto_produto. 3) script_upseller de 3 em 3. 4) publicar_lote com os SKUs. 5) FALTA_FOTO: script_fotos_ia no editor de cada um, no fim.";

// O lote também fica no disco: se o Claude fechar no meio, o resultado não se perde.
const pastaLotes = () => path.join(path.dirname(config.tokensFile), "lotes");
function guardar(id: string) {
  try {
    fs.mkdirSync(pastaLotes(), { recursive: true });
    fs.writeFileSync(path.join(pastaLotes(), `${id}.json`), JSON.stringify(lotes.get(id)));
  } catch { /* segue só na memória */ }
}
function limparAntigos() {
  try {
    for (const f of fs.readdirSync(pastaLotes())) {
      const c = path.join(pastaLotes(), f);
      if (f.endsWith(".json") && Date.now() - fs.statSync(c).mtimeMs > 7 * 864e5) fs.unlinkSync(c);
    }
  } catch { /* ainda não existe */ }
}
function doDisco(id: string): Lote | undefined {
  if (!/^L[a-z0-9]+$/.test(id)) return undefined;
  try {
    const l = JSON.parse(fs.readFileSync(path.join(pastaLotes(), `${id}.json`), "utf8")) as Lote;
    if (!l.pronto) {
      l.pronto = true;
      l.proximo = `O Claude foi fechado no meio deste lote: ${l.linhas.filter(Boolean).length} de ${l.total} ficaram prontos. Rode de novo com os mesmos produtos (o que já foi feito não se repete).`;
    }
    lotes.set(id, l);
    return l;
  } catch { return undefined; }
}

async function esperar(id: string, ms: number, tudo = false) {
  const l = lotes.get(id) ?? doDisco(id);
  if (!l) throw new Error("Lote não encontrado. As fichas prontas estão em salvar_ficha_produto.");
  const fim = Date.now() + ms;
  while (Date.now() < fim && !l.pronto) await new Promise((r) => setTimeout(r, 500));
  // só o que ficou pronto desde a última chamada (economia de token); tudo=true repete
  const ja = tudo ? new Set<number>() : entregues.get(id) ?? new Set<number>();
  entregues.set(id, ja);
  const novos = l.linhas.map((x, i) => [x, i] as const).filter(([x, i]) => x && !ja.has(i));
  novos.forEach(([, i]) => ja.add(i));
  const linhas = novos.map(([x]) => x).filter((x) => !x._omitir);
  const omitidas = l.linhas.filter((x) => x?._omitir).length;
  const prontos = l.linhas.filter(Boolean).length;
  return l.pronto
    ? { lote: id, pronto: true, minutos: Math.round((Date.now() - l.inicio) / 6000) / 10, total: l.total, ...(omitidas ? { ok_sem_mostrar: omitidas } : {}), novos: linhas, proximo: l.proximo ?? PROXIMO }
    : { lote: id, pronto: false, prontos: `${prontos}/${l.total}`, faca: `chame status_lote("${id}") de novo`, novos: linhas };
}

// Trabalho em segundo plano genérico (lote de pesquisa, publicação, estoque).
// mostrar: devolve null para a linha que não precisa aparecer (só é contada).
let serie = 0;
export function iniciarJob<T>(itens: T[], n: number, fn: (x: T) => Promise<Linha>, proximo?: string, mostrar?: (l: Linha) => Linha | null) {
  limparAntigos();
  const id = "L" + Date.now().toString(36) + (serie++).toString(36);
  const estado: Lote = { total: itens.length, linhas: new Array<Linha>(itens.length), pronto: false, inicio: Date.now(), proximo };
  lotes.set(id, estado);
  guardar(id);
  void emParalelo(itens, n, async (x, i) => {
    const l = await fn(x).catch((e) => ({ erro: (e as Error).message.slice(0, 300) }) as Linha);
    estado.linhas[i] = mostrar && !mostrar(l) ? { _omitir: true } : l;
    guardar(id);
  })
    .catch((e) => console.error("lote:", e))
    .finally(() => { estado.pronto = true; guardar(id); });
  return esperar(id, 100000);
}

export async function prepararLote(itens: ItemLote[], pasta: string) {
  ultimoSku = 0;
  // o mesmo produto duas vezes na lista viraria dois SKUs
  const vistos = new Set<string>();
  const unicos = itens.filter((p) => {
    const k = p.referencia ? `${p.fornecedor ?? ""}|${p.referencia}|${p.quantidade_kit ?? 1}` : `${p.nome}|${p.quantidade_kit ?? 1}`.toLowerCase();
    return vistos.has(k) ? false : Boolean(vistos.add(k));
  });
  return iniciarJob(unicos, 6, (p) => umProduto(p, pasta).catch((e) => ({ nome: p.nome, FALTA: ["erro: " + (e as Error).message.slice(0, 120)] })), PROXIMO);
}

export function statusLote(id: string, tudo?: boolean) {
  return esperar(id, 100000, tudo);
}
