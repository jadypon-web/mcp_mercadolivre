// publicar_lote: publica no Mercado Livre os SKUs do lote por dentro do
// plugin, 3 ao mesmo tempo: preparar_anuncio → Gemini (com Google, pensamento
// baixo) preenche as características que faltam → create_item com o preço e o
// atacado calculados → anota o número do anúncio na ficha (nunca publica 2x).
import { chamarFerramenta } from "./handlers.js";
import { loadFicha, saveFicha } from "./ficha.js";
import { perguntarGemini, formatarJson } from "./gemini.js";
import { iniciarJob } from "./lote.js";

async function preencher(sku: string, f: Record<string, unknown>, vazias: string[]) {
  const dados = {
    titulo: f.titulo, marca: f.marca, modelo: f.modelo, gtin: f.gtin, descricao: String(f.descricao ?? "").slice(0, 900),
    caracteristicas: f.caracteristicas, peso_g: f.peso_g, embalagem_cm: [f.comprimento_cm, f.largura_cm, f.altura_cm],
  };
  const pergunta =
    `Produto (Brasil): ${f.titulo} — marca ${f.marca ?? "?"}${f.modelo ? `, modelo ${f.modelo}` : ""}${f.gtin ? `, EAN ${f.gtin}` : ""}.\n` +
    `Dados que já tenho: ${JSON.stringify(dados)}\n` +
    "Pesquise o modelo exato e dê o valor de CADA característica abaixo para o anúncio do Mercado Livre. " +
    "Nas listas fechadas use exatamente um dos valores listados. Números com unidade (ex.: 25 cm). " +
    "Se o modelo exato não publicar uma medida, use a de produto muito parecido e arredonde um pouco para cima. " +
    "Só responda -1 quando a característica realmente não se aplica a este produto.\n" +
    vazias.join("\n") +
    "\nResponda em lista: ID: valor.";
  const r = await perguntarGemini(pergunta);
  const j = await formatarJson(r.resposta, 'Responda SÓ JSON: {"ID":"valor"} usando os IDs (em maiúsculas) e os valores da lista.');
  const m = j.match(/\{[\s\S]*\}/);
  const obj = m ? (JSON.parse(m[0]) as Record<string, string>) : {};
  const ids = new Set(vazias.map((v) => v.split(" ")[0]));
  return Object.entries(obj)
    .filter(([id, v]) => ids.has(id) && v !== null && String(v).trim() !== "")
    .map(([id, v]) => (String(v).trim() === "-1" ? { id, value_id: "-1" } : { id, value_name: String(v).trim() }));
}

async function publicarUm(sku: string, estoque: number) {
  const f = loadFicha(sku) as Record<string, any> | null;
  if (!f) return { sku, erro: "sem ficha" };
  if (f.anuncio_id) return { sku, id: f.anuncio_id, ok: "já estava publicado" };
  const prep = await chamarFerramenta("preparar_anuncio", { ficha: sku, ...(f.categoria_ml ? { category_id: f.categoria_ml } : {}) });
  const category_id = String(prep.categoria ?? "").split(" ")[0];
  const vazias: string[] = prep.vazias ?? [];
  const attributes = vazias.length ? await preencher(sku, f, vazias).catch(() => []) : [];
  const preco = prep.preco ?? {};
  const wholesale = (preco.atacado ?? []).map((a: any) => ({ min_quantity: a.min_quantity, discount_percent: a.discount_percent }));
  const args = { ficha: sku, category_id, price: preco.preco, available_quantity: estoque, ...(wholesale.length ? { wholesale } : {}), attributes };
  let r: any;
  try {
    r = await chamarFerramenta("create_item", args);
  } catch (e) {
    return { sku, erro: (e as Error).message.slice(0, 300), categoria: prep.categoria };
  }
  saveFicha({ sku, anuncio_id: r.id });
  return {
    sku, id: r.id, link: r.link, preco: preco.preco, voce_recebe: preco.voce_recebe, lucro: preco.lucro, fotos: r.fotos,
    ...(r.FALTA_FOTO ? { FALTA_FOTO: true } : {}),
    ...(r.fotos_pequenas_tiradas ? { fotos_tiradas: r.fotos_pequenas_tiradas } : {}),
  };
}

export function publicarLote(skus: string[], estoque: number) {
  return iniciarJob([...new Set(skus)], 3, (sku) => publicarUm(sku, estoque).catch((e) => ({ sku, erro: (e as Error).message.slice(0, 300) })),
    "Anúncios com erro: corrija (características pedidas no erro) e chame create_item só para eles. FALTA_FOTO: no fim, numa aba, editor de cada anúncio (https://www.mercadolivre.com.br/anuncios/<ID>/modificar) + script_fotos_ia; depois revisão.");
}
