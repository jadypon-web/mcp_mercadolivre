// preparar_lote: faz DENTRO do plugin (sem gastar token do Claude) todo o
// trabalho de pesquisa de até 20 produtos, 4 ao mesmo tempo:
// fornecedor (Casa Mimosa: dados + fotos oficiais) → Gemini com Google (EAN,
// peso, medidas, NCM, CEST, páginas de fotos) → categoria do ML → Gemini sem
// Google escreve título, descrição e características da categoria → SKU novo
// → ficha salva → preço calculado. Devolve UMA tabela curta.

import { meliGet } from "./meli-client.js";
import { config } from "./config.js";
import { dadosMimosa, salvarFotosFornecedor } from "./fornecedor.js";
import { pesquisarComGemini } from "./pesquisa-gemini.js";
import { gerarSemPesquisa } from "./gemini.js";
import { saveFicha, loadFicha, listFichas, fichaPackage, type Ficha } from "./ficha.js";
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
// Igual = mesma marca e o modelo/código (ou quase todas as palavras do nome) no catálogo.
const nrmz = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
async function eanDoCatalogo(nome: string, marca?: string, modelo?: string) {
  const q = [marca, modelo, nome].filter(Boolean).join(" ").replace(/\b\d{6,}\b/g, " ");
  const r = await meliGet<{ results?: Array<Record<string, any>> }>("/products/search", { site_id: config.siteId, q, limit: 10 });
  const palavras = nrmz(nome).split(" ").filter((w) => w.length > 2);
  const modeloN = nrmz(modelo).replace(/ /g, "");
  for (const x of r.results ?? []) {
    const at = (id: string) => (x.attributes ?? []).find((a: any) => a.id === id)?.value_name;
    const gtin = String(at("GTIN") ?? "").split(",")[0].trim();
    if (!/^\d{8,14}$/.test(gtin)) continue;
    if (marca && !nrmz(at("BRAND")).includes(nrmz(marca))) continue;
    const texto = nrmz(`${x.name} ${at("MODEL") ?? ""} ${at("LINE") ?? ""} ${at("COLOR") ?? ""}`);
    const okModelo = modeloN && texto.replace(/ /g, "").includes(modeloN);
    const iguais = palavras.filter((w) => texto.includes(w)).length;
    if (okModelo || iguais >= Math.ceil(palavras.length * 0.75))
      return { ean: gtin, fonte: `catálogo Mercado Livre ${x.id} (mesmo produto: ${String(x.name).slice(0, 50)})` };
  }
  return null;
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
  const txt = await gerarSemPesquisa(prompt);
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
  const fotos: string[] = [];
  const base = nomeArquivo(p.nome);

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
      if (m.ean && /^\d{8,14}$/.test(m.ean)) { ean = m.ean; eanFonte = "Casa Mimosa (fornecedor)"; }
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
  if (custo && p.quantidade_kit && p.quantidade_kit > 1 && forn !== "mimosa") custo = custo * p.quantidade_kit;

  // Gemini com Google: dados que faltam + páginas de fotos
  const buscaNome = [nome, marca, p.modelo].filter(Boolean).join(" ");
  let pesq: Awaited<ReturnType<typeof pesquisarComGemini>> | null = null;
  try {
    const cat = await meliGet<{ results?: Array<Record<string, unknown>> }>("/products/search", { site_id: config.siteId, q: buscaNome.replace(/\b\d{6,}\b/g, " "), limit: 5 }).catch(() => ({ results: [] as Array<Record<string, unknown>> }));
    const itens = (cat.results ?? []).map((x) => ({
      name: String(x.name ?? ""),
      attributes: Array.isArray(x.attributes) ? (x.attributes as Array<Record<string, unknown>>).map((a) => ({ id: a.id as string | undefined, name: a.name as string | undefined, value: a.value_name as string | undefined })) : [],
    }));
    // EAN de graça primeiro (fornecedor, catálogo do ML); o Gemini só procura o que falta
    if (!ean) {
      const c = await eanDoCatalogo(nome, marca, p.modelo).catch(() => null);
      if (c) { ean = c.ean; eanFonte = c.fonte; }
    }
    const conhecidos: Record<string, { valor: string | number; fonte: string; exato: boolean }> = {};
    if (ean) conhecidos.ean = { valor: ean, fonte: eanFonte ?? "fornecedor", exato: true };
    if (especificacoes?.["Cor"]) conhecidos.cor = { valor: especificacoes["Cor"], fonte: "fornecedor", exato: true };
    pesq = await pesquisarComGemini(buscaNome + (ean ? ` (EAN ${ean})` : ""), "", itens, 2, 120000, conhecidos as never, false);
  } catch (e) {
    faltas.push("Gemini: " + (e as Error).message.slice(0, 80));
  }
  const ach = (pesq?.achou ?? {}) as Record<string, { valor: string | number; site: string; parecido?: boolean }>;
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
  try { texto = await escrever(dados, attrs); } catch (e) { faltas.push("texto: " + (e as Error).message.slice(0, 60)); }

  const sku = proximoSku();
  const ficha: Partial<Ficha> & { sku: string } = {
    sku,
    titulo: texto.titulo?.slice(0, 60),
    nome_produto: base,
    descricao: texto.descricao,
    marca,
    modelo: p.modelo,
    gtin: ean && /^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(ean) ? ean : undefined,
    gtin_fonte: eanFonte,
    peso_g: num("peso (gramas)"),
    comprimento_cm: num("comprimento (cm)"),
    largura_cm: num("largura (cm)"),
    altura_cm: num("altura (cm)"),
    custo,
    quantidade_kit: p.quantidade_kit ?? 1,
    fornecedor: forn === "mimosa" ? "Casa Mimosa" : forn === "eletroleste" ? "Eletroleste" : undefined,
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
  };
}

// O lote roda em segundo plano: a chamada do Claude tem limite de tempo (no
// teste, 5 produtos passaram de 3 min e a chamada caiu). preparar_lote espera
// até ~100 s; o que não ficou pronto se busca com status_lote.
type Linha = Record<string, unknown>;
const lotes = new Map<string, { total: number; linhas: Linha[]; pronto: boolean; inicio: number; proximo?: string }>();

const PROXIMO =
  "Próximo: 1) FALTA de dado: perguntar_gemini (texto livre, só o que falta) + salvar_ficha_produto. 2) Fotos: todas as do fornecedor já estão na ficha; NÃO busque na internet (só se fotos_fornecedor = 0: salvar_foto_produto). 3) UpSeller: script_upseller de 3 em 3. 4) publicar_lote com os SKUs (preenche características e publica). 5) FALTA_FOTO: script_fotos_ia no editor de cada um, no fim.";

const entregues = new Map<string, Set<number>>();
async function esperar(id: string, ms: number) {
  const fim = Date.now() + ms;
  while (Date.now() < fim && !lotes.get(id)?.pronto) await new Promise((r) => setTimeout(r, 1000));
  const l = lotes.get(id);
  if (!l) throw new Error("Lote não encontrado (o Claude foi reiniciado?). As fichas prontas estão em salvar_ficha_produto.");
  // só o que ficou pronto desde a última chamada (economia de token)
  const ja = entregues.get(id) ?? new Set<number>();
  entregues.set(id, ja);
  const novos = l.linhas.map((x, i) => [x, i] as const).filter(([x, i]) => x && !ja.has(i));
  novos.forEach(([, i]) => ja.add(i));
  const prontos = l.linhas.filter(Boolean).length;
  return l.pronto
    ? { lote: id, pronto: true, minutos: Math.round((Date.now() - l.inicio) / 6000) / 10, novos: novos.map(([x]) => x), proximo: l.proximo ?? PROXIMO }
    : { lote: id, pronto: false, prontos: `${prontos}/${l.total}`, faca: `chame status_lote("${id}") de novo; já pode cuidar dos prontos`, novos: novos.map(([x]) => x) };
}

// Trabalho em segundo plano genérico (lote de pesquisa e publicação)
export function iniciarJob<T>(itens: T[], n: number, fn: (x: T) => Promise<Linha>, proximo?: string) {
  const id = "L" + Date.now().toString(36);
  const estado = { total: itens.length, linhas: new Array<Linha>(itens.length), pronto: false, inicio: Date.now(), proximo };
  lotes.set(id, estado);
  void emParalelo(itens, n, async (x, i) => {
    estado.linhas[i] = await fn(x);
  }).finally(() => { estado.pronto = true; });
  return esperar(id, 100000);
}

export async function prepararLote(itens: ItemLote[], pasta: string) {
  ultimoSku = 0;
  return iniciarJob(itens, 8, (p) => umProduto(p, pasta).catch((e) => ({ nome: p.nome, FALTA: ["erro: " + (e as Error).message.slice(0, 120)] })), PROXIMO);
}

export function statusLote(id: string) {
  return esperar(id, 100000);
}
