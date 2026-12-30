// "É exatamente o mesmo produto?" para a pesquisa de dados (EAN).
// Antes bastava 75-85% das palavras baterem e números de 1 dígito eram
// jogados fora: "Joelho 1/2" casava com "Joelho 3/4", "25mm" com "250mm" e
// unidade com kit, e o EAN vinha do produto errado. Medida, voltagem e
// quantidade agora têm que bater.

import { comparar, medidasTexto, norm, quantidade } from "./reparador-comparar.js";
import { eanValido } from "./pesquisa.js";

const limpar = (t: unknown) =>
  String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/.,]+/g, " ").trim();

const VAZIAS = new Set("de da do das dos com para em e a o x un und pc kit cx caixa pvc".split(" "));

export interface ProdutoCatalogo {
  id?: string;
  name?: string;
  attributes?: Array<{ id?: string; name?: string; value_name?: string | null; value?: string | null }>;
}

// Palavra/número inteiro dentro do texto ("25" não está em "250").
export function temInteiro(texto: string, t: string): boolean {
  const e = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${e}([^a-z0-9]|$)`).test(texto);
}

// As medidas do produto (3/4, 25mm, 90°, 18x27, 220V) aparecem no texto da página?
export function medidasBatem(produto: string, texto: string): boolean {
  const A = medidasTexto(produto), B = medidasTexto(texto);
  for (const k of Object.keys(A)) for (const v of A[k]) if (!B[k].has(v)) return false;
  const volts = (t: string) => new Set([...limpar(t).matchAll(/\b(110|127|220|380)\s*v\b/g)].map((m) => m[1]));
  const va = volts(produto), vb = volts(texto);
  return ![...va].some((v) => vb.size && !vb.has(v));
}

export function mesmoProdutoExato(
  nosso: { nome: string; marca?: string; modelo?: string; kit?: number },
  p: ProdutoCatalogo
): boolean {
  const attrs = (p.attributes ?? []).map((a) => ({ id: a.id, value_name: a.value_name ?? a.value }));
  const at = (id: string) => attrs.find((a) => a.id === id)?.value_name;
  const nomeCat = String(p.name ?? "");
  if (nosso.marca && !norm(`${at("BRAND") ?? ""} ${nomeCat}`).includes(norm(nosso.marca))) return false;

  // unidade x kit: o código de barras é o da unidade
  const q = (texto: string, a?: unknown) => Math.max(quantidade(texto) ?? 1, Number(a) || 1);
  if (q(nomeCat, at("UNITS_PER_PACK")) !== q(nosso.nome)) return false;

  const c = comparar(
    { title: nosso.nome, attributes: [{ id: "BRAND", value_name: nosso.marca }, { id: "MODEL", value_name: nosso.modelo }] },
    { name: nomeCat, attributes: attrs.filter((a) => a.id !== "GTIN") }
  );
  if (c.veredito === "diferente") return false;

  const texto = limpar([nomeCat, at("MODEL"), at("LINE"), at("COLOR"), at("ALPHANUMERIC_MODEL"), at("DIAMETER"), at("SIZE"), at("VOLTAGE"), at("CAPACITY")].filter(Boolean).join(" "));
  if (!medidasBatem(nosso.nome, texto)) return false;

  // código do modelo (com número, 3+ caracteres) igual é prova
  const cod = norm(nosso.modelo);
  if (cod.length >= 3 && /\d/.test(cod) && texto.split(/[\s/]+/).some((w) => norm(w) === cod)) return true;
  // sem código: quase todas as palavras do nome têm que estar lá
  const palavras = [...new Set(limpar(nosso.nome).split(/\s+/))].filter((w) => w.length > 2 && !VAZIAS.has(w) && !/^\d{6,}$/.test(w));
  if (palavras.length < 2) return false;
  return palavras.filter((w) => temInteiro(texto, w)).length / palavras.length >= 0.85;
}

// EAN limpo e conferido (dígito verificador). GTIN-14 com zero na frente vira o EAN-13 de verdade.
export function eanLimpo(v: unknown): string | undefined {
  let d = String(v ?? "").split(",")[0].replace(/\D/g, "");
  if (d.length === 14 && d.startsWith("0")) d = d.slice(1);
  return eanValido(d) ? d : undefined;
}
