// publicar_lote: publica no Mercado Livre os SKUs do lote por dentro do
// plugin, 3 ao mesmo tempo: confere a ficha → preparar_anuncio → o Gemini
// grátis preenche as características vazias → create_item com o preço e o
// atacado calculados. Nunca publica o mesmo SKU duas vezes.
import { chamarFerramenta } from "./handlers.js";
import { eanLimpo } from "./exato.js";
import { loadFicha, saveFicha } from "./ficha.js";
import { perguntarGeminiGratis } from "./gemini.js";
import { iniciarJob } from "./lote.js";
import { anunciosDoSku } from "./meli-client.js";
import { paginasDoProduto } from "./pesquisa-produto.js";

// EAN, SKU e marca nunca vêm da IA nesta etapa.
const NUNCA_DA_IA = new Set(["GTIN", "EMPTY_GTIN_REASON", "SELLER_SKU", "BRAND"]);

async function preencher(f: Record<string, any>, vazias: string[]) {
  const pedir = vazias.filter((v) => !NUNCA_DA_IA.has(v.split(" ")[0]));
  if (!pedir.length) return [];
  const dados = {
    titulo: f.titulo, marca: f.marca, modelo: f.modelo, descricao: String(f.descricao ?? "").slice(0, 900),
    caracteristicas: f.caracteristicas, peso_g: f.peso_g, embalagem_cm: [f.comprimento_cm, f.largura_cm, f.altura_cm], quantidade_kit: f.quantidade_kit,
  };
  const paginas = paginasDoProduto(String(f.nome_pesquisa ?? "")).slice(0, 4);
  const r = await perguntarGeminiGratis(
    "Preencha as características do anúncio do Mercado Livre deste produto, com os dados e as páginas abaixo.\n" +
      "Nas listas fechadas use exatamente um dos valores listados. Números com unidade (ex.: 25 cm). " +
      "O que não estiver escrito mas for óbvio do tipo de produto, responda. Medida que falta: a de produto muito parecido, um pouco para cima. " +
      'Use "-1" só quando a característica não se aplica a este produto. Se não souber, deixe de fora. Nunca invente norma, certificação ou código.\n' +
      'Responda SÓ JSON: {"ID":"valor"}\n\nDADOS: ' + JSON.stringify(dados) + "\n\nCARACTERÍSTICAS:\n" + pedir.join("\n") +
      paginas.map((p, i) => `\n\n[PÁGINA ${i + 1}] ${p.site}\n${p.texto.slice(0, 5000)}`).join("")
  );
  const m = r.resposta.match(/\{[\s\S]*\}/);
  const obj = m ? (JSON.parse(m[0]) as Record<string, unknown>) : {};
  const ids = new Set(pedir.map((v) => v.split(" ")[0]));
  return Object.entries(obj)
    .filter(([id, v]) => ids.has(id) && v !== null && String(v).trim() !== "")
    .map(([id, v]) => (String(v).trim() === "-1" ? { id, value_id: "-1" } : { id, value_name: String(v).trim() }));
}

const publicando = new Set<string>();

async function publicarUm(sku: string, estoque: number): Promise<Record<string, unknown>> {
  const f = loadFicha(sku) as Record<string, any> | null;
  if (!f) return { sku, erro: "sem ficha" };
  if (publicando.has(sku)) return { sku, erro: "este SKU já está sendo publicado em outro lote" };
  publicando.add(sku);
  try {
    const ja = await anunciosDoSku(sku).catch(() => (f.anuncio_id ? [String(f.anuncio_id)] : []));
    if (ja.length) {
      if (!ja.includes(f.anuncio_id)) saveFicha({ sku, anuncio_id: ja[0] });
      return { sku, id: ja[0], ok: "já estava publicado" };
    }
    // Confere antes de gastar chamada: o que falta sai numa linha só.
    const falta = [
      !eanLimpo(f.gtin) && "EAN real", !f.titulo && "titulo", !f.descricao && "descricao", !f.custo && "custo", !f.marca && "marca",
      !(f.peso_g && f.comprimento_cm && f.largura_cm && f.altura_cm) && "peso/medidas",
    ].filter(Boolean);
    if (falta.length) return { sku, PENDENTE: `não publicado, falta: ${falta.join(", ")}` };

    const prep = await chamarFerramenta("preparar_anuncio", { ficha: sku, ...(f.categoria_ml ? { category_id: f.categoria_ml } : {}) });
    const preco = prep.preco;
    if (typeof preco !== "object" || !preco?.preco) return { sku, erro: `preço não calculado: ${String(preco ?? "sem resposta").slice(0, 200)}` };
    if (preco.frete_desconhecido) return { sku, PENDENTE: "não publicado: o ML não informou o custo do envio, e o preço poderia dar prejuízo. Tente de novo em alguns minutos." };
    if (preco.lucro <= 0) return { sku, erro: `preço daria prejuízo (lucro R$ ${preco.lucro})` };

    const vazias: string[] = prep.vazias ?? [];
    let avisoIA: string | undefined;
    const attributes = vazias.length ? await preencher(f, vazias).catch((e) => { avisoIA = (e as Error).message.slice(0, 120); return []; }) : [];
    const wholesale = (preco.atacado ?? []).map((a: any) => ({ min_quantity: a.min_quantity, discount_percent: a.discount_percent }));
    let r: any;
    try {
      r = await chamarFerramenta("create_item", {
        ficha: sku, category_id: String(prep.categoria ?? "").split(" ")[0], price: preco.preco, available_quantity: estoque,
        ...(wholesale.length ? { wholesale } : {}), attributes,
      });
    } catch (e) {
      // devolve o que a IA já preencheu, para o create_item manual não refazer
      return { sku, erro: (e as Error).message.slice(0, 1800), categoria: prep.categoria, preco: preco.preco, wholesale, ja_preenchidas: attributes, ...(avisoIA ? { gemini: avisoIA } : {}) };
    }
    const falhas = ((r.done ?? []) as string[]).filter((x) => /failed|NOT linked/.test(x)).map((x) => x.slice(0, 200));
    return {
      sku, id: r.id, link: r.link, preco: preco.preco, voce_recebe: preco.voce_recebe, lucro: preco.lucro, fotos: r.fotos,
      atacado: wholesale.length ? (falhas.some((x) => x.startsWith("wholesale")) ? "FALHOU" : `${wholesale.length} faixas`) : `nenhum (${(preco.atacado_removido ?? []).join("; ") || "sem lucro para desconto"})`,
      ...(/CONFERIR/.test(preco.frete_fonte ?? "") ? { conferir_voce_recebe: true } : {}),
      ...(r.FALTA_FOTO ? { FALTA_FOTO: true } : {}),
      ...(r.fotos_pequenas_tiradas ? { fotos_tiradas: r.fotos_pequenas_tiradas } : {}),
      ...(falhas.length ? { avisos: falhas } : {}),
      ...(r.missing ? { incompleto: r.missing } : {}),
    };
  } finally {
    publicando.delete(sku);
  }
}

export function publicarLote(skus: string[], estoque: number) {
  return iniciarJob([...new Set(skus)], 3, (sku) => publicarUm(sku, estoque).catch((e) => ({ sku, erro: (e as Error).message.slice(0, 300) })),
    "Próximo: 1) erro de característica: complete as que o erro lista (ja_preenchidas + as suas) e create_item UMA vez para aquele SKU. 2) FALTA_FOTO: editor de cada anúncio (https://www.mercadolivre.com.br/anuncios/<ID>/modificar) + script_fotos_ia. 3) Confira o atacado no painel (exclamação vermelha). 4) PENDENTE e o que não resolver: vai para o resumo, sem insistir.");
}
