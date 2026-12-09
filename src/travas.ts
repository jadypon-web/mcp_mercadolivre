// Travas que impedem os erros que pausam anúncio ou dão prejuízo, ANTES de
// publicar ou alterar: preço/atacado abaixo do custo, anúncio duplicado do
// mesmo SKU, contato/link no texto (o ML pausa), marca ou produto que a
// JadyponHidro não anuncia.

import { calcularPreco, type Embalagem } from "./pricing.js";

export interface Faixa {
  min_quantity: number;
  discount_percent?: number;
  price?: number;
}

export async function conferePrejuizo(o: {
  custo: number;
  category_id: string;
  listing_type_id?: string;
  embalagem?: Embalagem;
  preco: number;
  atacado?: Faixa[];
}): Promise<string[]> {
  const problemas: string[] = [];
  const precos: Array<[string, number]> = [["preço", o.preco]];
  for (const t of o.atacado ?? []) {
    const p = t.price ?? (t.discount_percent !== undefined ? Math.floor(o.preco * (1 - t.discount_percent / 100) * 100) / 100 : o.preco);
    precos.push([`atacado ${t.min_quantity}+`, p]);
  }
  for (const [nome, p] of precos) {
    const r = await calcularPreco({
      custo: o.custo,
      category_id: o.category_id,
      listing_type_id: o.listing_type_id,
      embalagem: o.embalagem,
      preco: p,
      atacado: [],
    });
    if (r.lucro < 0) problemas.push(`${nome} R$ ${p.toFixed(2)} dá PREJUÍZO de R$ ${(-r.lucro).toFixed(2)} (custo R$ ${o.custo.toFixed(2)})`);
  }
  return problemas;
}

const CONTATO: Array<[RegExp, string]> = [
  [/https?:\/\/|www\.|\b[\w-]+\.(com|net|org)(\.br)?\b/i, "link/site"],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, "e-mail"],
  [/\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/, "telefone"],
  [/whats\s?app|\bzap\b|telegram|instagram|me liga|ligue/i, "contato fora do ML"],
];

export function contatoNoTexto(texto: string): string[] {
  return CONTATO.filter(([re]) => re.test(texto)).map(([, nome]) => nome);
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function produtoProibido(titulo: string, marca?: string): string | null {
  const t = norm(`${titulo} ${marca ?? ""}`);
  if (/\btigre\b/.test(t)) return "marca Tigre";
  if (/caixa d.?agua|\btanque\b|\bcisterna\b/.test(t)) return "caixa d'água/tanque";
  return null;
}

// Dígito verificador do EAN/GTIN (8, 12, 13 ou 14 dígitos).
export function eanValido(g: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(g)) return false;
  const d = g.split("").map(Number);
  const check = d.pop()!;
  const soma = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === check;
}
