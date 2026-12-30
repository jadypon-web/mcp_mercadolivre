// Completa a pesquisa grátis de dados de produto com o Gemini GRÁTIS (API, plano
// sem faturamento). O plugin já pesquisou na internet de graça e abriu as
// páginas; aqui o Gemini só LÊ trechos dessas páginas e devolve os dados que
// faltam, cada um com a página de onde veio. Uma chamada por produto.
// EAN só vale se os 13 dígitos aparecem de verdade na página citada.

import { GeminiIndisponivel, RESERVA_CHROME, perguntarGeminiGratis } from "./gemini.js";
import { medidasBatem, eanLimpo } from "./exato.js";
import { numero, type Achado, type PaginaLida, type Resultado } from "./pesquisa.js";

type Campo = "ean" | "peso_g" | "altura_cm" | "largura_cm" | "comprimento_cm" | "diametro_cm" | "ncm" | "cest" | "material" | "cor";

// Mesmos rótulos da pesquisa grátis (pesquisa.ts), para juntar os resultados.
const ROT: Record<Campo, string> = {
  ean: "EAN",
  peso_g: "peso (gramas)",
  altura_cm: "altura (cm)",
  largura_cm: "largura (cm)",
  comprimento_cm: "comprimento (cm)",
  diametro_cm: "diâmetro (cm)",
  ncm: "NCM",
  cest: "CEST",
  material: "material",
  cor: "cor",
};
const OBRIGATORIOS: Campo[] = ["ean", "peso_g", "altura_cm", "largura_cm", "comprimento_cm", "ncm", "cest"];

const CHAVES = /(ean|gtin|c[oó]digo de barras|peso|kg\b|gramas|dimens|medidas|altura|largura|comprimento|profundidade|di[aâ]metro|bitola|ncm|cest|material|cor\b|embalagem|ficha t[eé]cnica|especifica)/i;

// Trechos que interessam de cada página (em volta das palavras de ficha técnica).
function trechos(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const partes: Array<[number, number]> = [];
  const re = new RegExp(CHAVES.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) && partes.length < 60) {
    const i = Math.max(0, m.index - 180);
    const j = Math.min(texto.length, m.index + 320);
    const ult = partes[partes.length - 1];
    if (ult && i <= ult[1]) ult[1] = j;
    else partes.push([i, j]);
  }
  let out = texto.slice(0, 600);
  for (const [i, j] of partes) {
    if (out.length >= max) break;
    out += " … " + texto.slice(i, j);
  }
  return out.slice(0, max);
}

function lerJson(texto: string): Record<string, unknown> | null {
  const m = texto.match(/```(?:json)?\s*([\s\S]*?)```/) ?? texto.match(/(\{[\s\S]*\})/);
  const bruto = (m?.[1] ?? "").trim();
  if (!bruto) return null;
  try {
    return JSON.parse(bruto) as Record<string, unknown>;
  } catch {
    const i = bruto.indexOf("{");
    const j = bruto.lastIndexOf("}");
    if (i < 0 || j <= i) return null;
    try {
      return JSON.parse(bruto.slice(i, j + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

function soDigitos(t: string): string {
  return t.replace(/\D/g, "");
}

function lerDado(c: Campo, bruto: unknown, paginas: PaginaLida[], produto: string): Achado | null {
  if (!bruto || typeof bruto !== "object") return null;
  const o = bruto as { valor?: unknown; pagina?: unknown; exato?: unknown };
  if (o.valor === null || o.valor === undefined || o.valor === "") return null;
  const n = Number(o.pagina);
  const pag = Number.isInteger(n) && n >= 1 && n <= paginas.length ? paginas[n - 1] : undefined;
  const exato = o.exato !== false && Boolean(pag);
  const site = pag ? `${pag.site} (lido pelo Gemini grátis)` : "Gemini grátis, sem página (confira)";
  const texto = String(o.valor).trim();
  if (c === "ean") {
    const d = eanLimpo(texto) ?? "";
    // EAN só com página e só se os dígitos estão mesmo na página (Gemini não inventa)
    if (!pag || o.exato === false || d.length < 12) return null;
    // a página tem que ser da mesma medida (3/4, 25mm, 220V...)
    if (!medidasBatem(produto, pag.texto)) return null;
    const junto = pag.texto.replace(/(\d)[\s.\-](?=\d)/g, "$1");
    if (!new RegExp(`(^|\\D)${d}(\\D|$)`).test(junto)) return null;
    return { valor: d, site: `${pag.site} (lido pelo Gemini grátis)` };
  }
  if (c === "ncm" || c === "cest") {
    const d = soDigitos(texto);
    if (c === "ncm" ? d.length !== 8 : d.length !== 7) return null;
    return { valor: d, site, ...(exato ? {} : { parecido: true }) };
  }
  if (c === "material" || c === "cor") return { valor: texto.slice(0, 60), site, ...(exato ? {} : { parecido: true }) };
  let v = typeof o.valor === "number" ? o.valor : numero(texto);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (c === "peso_g" && /kg/i.test(texto) && v < 100) v = v * 1000;
  return { valor: Math.round(v * 100) / 100, site, ...(exato ? {} : { parecido: true }) };
}

export interface ResultadoGemini extends Resultado {
  gemini?: { modelo: string; achou_campos: string[] };
  gemini_aviso?: string;
  proximo_passo?: string;
}

// Completa `base` (resultado da pesquisa grátis) com o Gemini grátis lendo `paginas`.
export async function completarComGemini(produto: string, base: Resultado, paginas: PaginaLida[]): Promise<ResultadoGemini> {
  const achou: Record<string, Achado> = { ...base.achou };
  const faltam = (Object.keys(ROT) as Campo[]).filter((c) => !(ROT[c] in achou) && c !== "diametro_cm");
  const faltamObrig = OBRIGATORIOS.filter((c) => !(ROT[c] in achou));
  if (!faltamObrig.length) return { ...base, achou, nao_achei: [] };

  const usadas = paginas.slice(0, 6);
  const porPagina = Math.max(2500, Math.floor(28000 / Math.max(usadas.length, 1)));
  const textoPaginas = usadas.length
    ? usadas.map((p, i) => `[PÁGINA ${i + 1}] ${p.site}${p.pdf ? " (ficha técnica PDF)" : ""}\n${trechos(p.texto, porPagina)}`).join("\n\n")
    : "(nenhuma página foi lida)";
  const prompt =
    `Produto: ${produto}\n\n` +
    "Abaixo estão trechos de páginas da internet sobre este produto (lojas, fabricante, fichas técnicas). " +
    `Ache nestes trechos: ${faltam.map((c) => ROT[c]).join(", ")}.\n` +
    "Regras:\n" +
    "- Use o que está escrito nas páginas e diga o número da página (\"pagina\": 1, 2…). exato=true só se o dado é DESTE modelo exato.\n" +
    "- EAN/GTIN: só se o número aparece escrito numa página e é deste modelo exato (unidade, não caixa master). Nunca invente, nunca de produto parecido; se não tiver, null.\n" +
    "- Peso e medidas: da embalagem/produto embalado, em gramas e cm (converta kg para g, mm para cm).\n" +
    "- Se as páginas não trazem peso, medidas, NCM, CEST, material ou cor, você pode dar o valor de um produto MUITO parecido (mesma marca/linha/tamanho) ou o NCM/CEST mais usado para este tipo de produto: use \"pagina\": null e exato=false.\n" +
    'Responda SÓ com um bloco JSON, sem texto fora dele: {"ean":{"valor":"","pagina":1,"exato":true},"peso_g":{"valor":0,"pagina":1,"exato":true},"altura_cm":{...},"largura_cm":{...},"comprimento_cm":{...},"diametro_cm":{...},"ncm":{...},"cest":{...},"material":{...},"cor":{...}} (null no que não achar).\n\n' +
    textoPaginas;

  let modelo = "";
  let resposta = "";
  try {
    const r = await perguntarGeminiGratis(prompt);
    modelo = r.modelo;
    resposta = r.resposta;
  } catch (e) {
    const msg = e instanceof GeminiIndisponivel ? e.message : `${(e as Error).message} ${RESERVA_CHROME}`;
    return { ...base, achou, nao_achei: faltamObrig.map((c) => ROT[c]), gemini_aviso: msg.slice(0, 400), proximo_passo: `Para o que está em nao_achei: ${RESERVA_CHROME}` };
  }
  const j = lerJson(resposta);
  const novos: string[] = [];
  if (j) {
    for (const c of Object.keys(ROT) as Campo[]) {
      if (ROT[c] in achou) continue;
      const d = lerDado(c, j[c], usadas, produto);
      if (!d) continue;
      achou[ROT[c]] = d;
      novos.push(ROT[c]);
    }
  }
  const nao_achei = OBRIGATORIOS.filter((c) => !(ROT[c] in achou)).map((c) => ROT[c]);
  return {
    ...base,
    achou,
    nao_achei,
    gemini: { modelo, achou_campos: novos },
    ...(j ? {} : { gemini_aviso: "O Gemini grátis respondeu fora do formato." }),
    ...(nao_achei.length ? { proximo_passo: `Para o que está em nao_achei: ${RESERVA_CHROME}` } : {}),
  };
}

// Palavras de busca para a 2ª e 3ª tentativa: sempre DIFERENTES da anterior e
// focadas no que faltou (marca + modelo/código + o dado). Nunca repete a busca.
export function consultasExtras(produto: string, faltam: string[], rodada: number, marca = "", modelo = ""): string[] {
  // código do fornecedor (6+ dígitos) não existe na internet
  const limpo = produto.replace(/\b\d{6,}\b/g, " ").replace(/\s+/g, " ").trim();
  // marca + modelo/código do fabricante; sem modelo, as primeiras palavras do nome (que já trazem a marca)
  const curto = modelo
    ? [marca, modelo].filter(Boolean).join(" ").trim()
    : limpo.split(" ").slice(0, 6).join(" ").replace(/\s+(x|de|da|do|com|para|e|-)$/i, "");
  const falta = (r: RegExp) => faltam.some((f) => r.test(f));
  const q: string[] = [];
  if (rodada === 2) {
    if (falta(/EAN/)) q.push(`${curto} EAN código de barras`);
    if (falta(/peso|altura|largura|comprimento/)) q.push(`${limpo} peso dimensões embalagem especificações`);
    if (falta(/NCM|CEST/)) q.push(`${curto} NCM`);
  } else {
    if (falta(/EAN/)) q.push(`${curto} GTIN`);
    if (falta(/peso|altura|largura|comprimento/)) q.push(`${curto} ficha técnica`);
    if (falta(/NCM|CEST/)) q.push(`${limpo} NCM CEST classificação fiscal`);
  }
  return [...new Set(q)].slice(0, 3);
}
