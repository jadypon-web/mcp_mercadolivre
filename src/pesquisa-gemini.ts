// Pesquisa de dados de produto pelo Gemini (API paga, com pesquisa no Google).
// Pergunta, confere o que veio e INSISTE (até 6 rodadas, com histórico da
// conversa) só no que faltou, até trazer tudo. Devolve o mesmo formato da
// pesquisa antiga, mais as páginas com fotos do produto exato.

import { conversarGemini, formatarJson, type Turno } from "./gemini.js";
import { dadosDoCatalogo, eanValido, numero, type Achado, type ItemCatalogo, type Resultado } from "./pesquisa.js";

export type Campo = "ean" | "peso_g" | "altura_cm" | "largura_cm" | "comprimento_cm" | "diametro_cm" | "ncm" | "cest" | "material" | "cor";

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
const MAX_RODADAS = 6;

const FORMATO =
  'Responda SÓ com um bloco JSON, sem texto fora dele, neste formato (use null no que não achar; "exato" = true só se o dado é DESTE produto/modelo, false se é de produto parecido da mesma marca/linha):\n' +
  '{"ean":{"valor":"13 dígitos","fonte":"site","exato":true},"peso_g":{"valor":0,"fonte":"","exato":true},"altura_cm":{...},"largura_cm":{...},"comprimento_cm":{...},"diametro_cm":{...},"ncm":{"valor":"8 dígitos","fonte":"","exato":true},"cest":{"valor":"7 dígitos","fonte":"","exato":true},"material":{...},"cor":{...},' +
  '"fotos":[{"pagina":"endereço de página com foto profissional DESTE modelo exato","obs":"o que mostra"}]}\n' +
  "Medidas e peso são da EMBALAGEM/produto embalado, em cm e gramas (converta kg para g). EAN é o código de barras da unidade (não da caixa master).";

function primeiraPergunta(produto: string, dicas: string, comFotos = true, pedir = "EAN/GTIN, peso, altura, largura, comprimento (e diâmetro/bitola se houver), NCM, CEST, material, cor"): string {
  return (
    `Pesquise na internet (Brasil) os dados do produto: ${produto}.\n` +
    (dicas ? dicas + "\n" : "") +
    `Preciso de: ${pedir}${comFotos ? " e páginas com fotos profissionais do modelo exato" : ""}. ` +
    "Procure no site do fabricante, fichas técnicas em PDF e lojas grandes (Leroy Merlin, Telhanorte, Magalu, Amazon, Mercado Livre). " +
    (comFotos ? "Responda em lista, um dado por linha, com o site de cada um e os links completos das páginas de fotos. " : "Responda em lista curta, um dado por linha, com o site de cada um. ") +
    "EAN só do modelo exato (nunca de produto parecido, nunca inventado). Peso e medidas são da embalagem; se o modelo exato não publicar, diga o de um produto muito parecido da mesma marca/linha e avise que é parecido."
  );
}

function perguntaDeInsistencia(faltam: Campo[], rodada: number, invalidos: string[]): string {
  const nomes = faltam.map((c) => ROT[c]).join(", ");
  let t = `Faltou: ${nomes}. `;
  if (invalidos.length) t += invalidos.join(" ") + " ";
  t +=
    "Pesquise DE NOVO só isso, com outros termos (nome do fabricante + código do modelo, site oficial, ficha técnica em PDF, Mercado Livre, Leroy Merlin, Amazon, lojas de material). ";
  if (rodada >= 3) {
    t +=
      "Se o modelo exato realmente não tem esse dado publicado, use o de um produto MUITO parecido (mesma marca e linha, mesmo tamanho) e marque exato=false; para EAN NUNCA use produto parecido. ";
  }
  t += "Responda em lista, um dado por linha, com o site de cada um.";
  return t;
}

export interface Dado {
  valor: string | number;
  fonte: string;
  exato: boolean;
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
    if (i >= 0 && j > i) {
      try {
        return JSON.parse(bruto.slice(i, j + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function lerDado(c: Campo, bruto: unknown, invalidos: string[]): Dado | null {
  if (!bruto || typeof bruto !== "object") return null;
  const o = bruto as { valor?: unknown; fonte?: unknown; exato?: unknown };
  if (o.valor === null || o.valor === undefined || o.valor === "") return null;
  const fonte = String(o.fonte ?? "Gemini").slice(0, 80) || "Gemini";
  const exato = o.exato !== false;
  const texto = String(o.valor).trim();
  if (c === "ean") {
    const d = texto.replace(/\D/g, "");
    if (!eanValido(d) || ((d.length === 12) && /^(789|790)/.test(d))) {
      invalidos.push(`O EAN ${texto} é inválido (dígito verificador não bate): ache o EAN correto.`);
      return null;
    }
    if (!exato) {
      invalidos.push("O EAN que você deu é de produto parecido: ache o EAN do modelo exato.");
      return null;
    }
    return { valor: d, fonte, exato: true };
  }
  if (c === "ncm" || c === "cest") {
    const d = texto.replace(/\D/g, "");
    if (c === "ncm" ? d.length !== 8 : d.length !== 7) return null;
    return { valor: d, fonte, exato };
  }
  if (c === "material" || c === "cor") return { valor: texto, fonte, exato };
  let n = typeof o.valor === "number" ? o.valor : numero(texto);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (c === "peso_g" && /kg/i.test(texto) && n < 100) n = n * 1000;
  return { valor: Math.round(n * 100) / 100, fonte, exato };
}

export async function pesquisarComGemini(produto: string, dicas = "", catalogo: ItemCatalogo[] = [], maxRodadas = MAX_RODADAS, prazoMs = 0, conhecidos: Partial<Record<Campo, Dado>> = {}, comFotos = true): Promise<Resultado & { ean_gemini_divergente?: string; rodadas: number; fotos_paginas: Array<{ pagina: string; obs?: string }>; fontes: string[] }> {
  // Economia: o que já se sabe (fornecedor, catálogo do ML) não se pergunta de novo ao Gemini.
  const achados = new Map<Campo, Dado>(Object.entries(conhecidos).filter(([, v]) => v) as Array<[Campo, Dado]>);
  const pedir = (Object.keys(ROT) as Campo[]).filter((c) => !achados.has(c)).map((c) => ROT[c]).join(", ");
  const turnos: Turno[] = [{ role: "user", parts: [{ text: primeiraPergunta(produto, dicas, comFotos, pedir) }] }];
  const fotos = new Map<string, string>();
  const fontes = new Set<string>();
  let modelo: string | undefined;
  let rodada = 0;
  let falhas = 0;
  let ultimoErro = "";

  const fimPrazo = prazoMs ? Date.now() + prazoMs : Infinity;
  while (rodada < maxRodadas && Date.now() < fimPrazo) {
    rodada++;
    let resp;
    try {
      resp = await conversarGemini(turnos, modelo);
    } catch (e) {
      ultimoErro = (e as Error).message;
      if (++falhas >= 2 || achados.size === 0) {
        if (achados.size === 0) throw e;
        break;
      }
      rodada--;
      continue;
    }
    modelo = resp.modelo;
    resp.fontes.forEach((f) => f.site && fontes.add(f.site));
    turnos.push({ role: "model", parts: [{ text: resp.resposta }] });
    // pesquisa em texto livre; o JSON é feito numa chamada separada sem Google
    const j = lerJson(resp.resposta) ?? lerJson(await formatarJson(resp.resposta, FORMATO, modelo));
    const invalidos: string[] = [];
    if (j) {
      for (const c of Object.keys(ROT) as Campo[]) {
        const d = lerDado(c, j[c], invalidos);
        if (!d) continue;
        const atual = achados.get(c);
        // dado exato vale mais que parecido; senão mantém o primeiro
        if (!atual || (!atual.exato && d.exato)) achados.set(c, d);
      }
      const fl = j.fotos;
      if (Array.isArray(fl)) {
        for (const f of fl as Array<{ pagina?: string; obs?: string }>) {
          if (f?.pagina && /^https?:\/\//.test(f.pagina) && fotos.size < 8) fotos.set(f.pagina, String(f.obs ?? ""));
        }
      }
    } else {
      invalidos.push("Não consegui ler os dados da sua resposta: responda em lista, um dado por linha (EAN, peso, altura, largura, comprimento, NCM, CEST, material, cor), com o site de cada um.");
    }
    const faltam = OBRIGATORIOS.filter((c) => !achados.has(c));
    if (!faltam.length && (!invalidos.length || j)) break;
    if (!faltam.length) break;
    turnos.push({ role: "user", parts: [{ text: perguntaDeInsistencia(faltam, rodada + 1, invalidos) }] });
  }

  // Regra do Khalil: se o catálogo do Mercado Livre é do MESMO produto, o EAN dele vale
  // (mesmo que o Gemini tenha achado outro) para não dar conflito com o ML. O resto do
  // catálogo só preenche o que o Gemini não achou.
  let eanDivergente: string | undefined;
  const cat = catalogo.length ? dadosDoCatalogo(produto, catalogo) : null;
  if (cat?.exato) {
    const eanCat = cat.campos.ean;
    if (eanCat) {
      const g = achados.get("ean");
      if (g && String(g.valor) !== eanCat) eanDivergente = String(g.valor);
      achados.set("ean", { valor: eanCat, fonte: "catálogo Mercado Livre (mesmo produto)", exato: true });
    }
    const mapa: Array<[Campo, number | string | undefined]> = [
      ["peso_g", cat.campos.peso_g], ["altura_cm", cat.campos.altura_cm], ["largura_cm", cat.campos.largura_cm],
      ["comprimento_cm", cat.campos.comprimento_cm], ["diametro_cm", cat.campos.diametro_cm], ["ncm", cat.campos.ncm],
    ];
    for (const [c, v] of mapa) if (v !== undefined && !achados.has(c)) achados.set(c, { valor: typeof v === "number" ? Math.round(v * 100) / 100 : v, fonte: "catálogo Mercado Livre", exato: true });
  }
  const achou: Record<string, Achado> = {};
  for (const [c, d] of achados) achou[ROT[c]] = { valor: d.valor, site: d.fonte, ...(d.exato ? {} : { parecido: true }) };
  const nao_achei = OBRIGATORIOS.filter((c) => !achados.has(c)).map((c) => ROT[c]);
  return {
    achou,
    nao_achei,
    paginas_lidas: 0,
    rodadas: rodada,
    fotos_paginas: [...fotos].map(([pagina, obs]) => ({ pagina, ...(obs ? { obs } : {}) })),
    fontes: [...fontes].slice(0, 8),
    ...(eanDivergente ? { ean_gemini_divergente: eanDivergente } : {}),
    ...(nao_achei.length ? { aviso: `Depois de ${rodada} rodadas o Gemini não achou: ${nao_achei.join(", ")}.${ultimoErro ? " Último erro: " + ultimoErro.slice(0, 120) : ""}` } : {}),
  };
}
