import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { eanLimpo } from "./exato.js";

// Ficha do produto: o que a skill do UpSeller pesquisou e cadastrou (SKU,
// título, EAN, peso, medidas, custo, descrição, fotos...). Fica guardada no
// computador do usuário, então o anúncio do Mercado Livre "puxa do UpSeller"
// sem abrir o navegador e sem o Claude repetir esses dados na conversa.

export const fichaInput = {
  sku: z.string().regex(/^\d+$/, "SKU só com números").describe("SKU do UpSeller (só números)"),
  titulo: z.string().max(120).optional().describe("Título de venda (o mesmo do UpSeller)"),
  nome_produto: z.string().optional().describe("Nome usado no Buscador de Fotos (acha as fotos pelo nome)"),
  descricao: z.string().optional().describe("Descrição em texto puro"),
  marca: z.string().optional(),
  modelo: z.string().optional(),
  gtin: z.string().regex(/^(\d{8}|\d{12}|\d{13}|\d{14})$/, "EAN com 8, 12, 13 ou 14 dígitos").optional(),
  gtin_fonte: z.string().optional().describe("Onde o EAN foi achado"),
  peso_g: z.number().positive().optional().describe("Peso embalado, gramas"),
  comprimento_cm: z.number().positive().optional(),
  largura_cm: z.number().positive().optional(),
  altura_cm: z.number().positive().optional(),
  custo: z.number().positive().optional().describe("Custo do anúncio inteiro (kit: unitário × quantidade)"),
  quantidade_kit: z.number().int().min(1).optional().describe("Unidades no kit/caixa (1 = avulso)"),
  fornecedor: z.string().optional(),
  codigo_fornecedor: z.string().optional(),
  link_fornecedor: z.string().optional(),
  categoria_ml: z.string().optional(),
  anuncio_id: z.string().optional(),
  nome_pesquisa: z.string().optional().describe("Uso interno do lote"),
  ncm: z.string().optional(),
  cest: z.string().optional(),
  fotos: z.array(z.string()).optional().describe("Arquivos salvos pelo Buscador de Fotos (nomes ou caminhos)"),
  pasta_fotos: z.string().optional().describe("Subpasta de Fotos d produtos"),
  caracteristicas: z
    .record(z.string())
    .optional()
    .describe("Outros dados confirmados, ex.: {Material:'Aço carbono', Cor:'Preto', Comprimento:'30 cm'}"),
  estimados: z.array(z.string()).optional().describe("Campos que vieram de estimativa ou produto parecido"),
};

const fichaSchema = z.object(fichaInput);
export type Ficha = z.infer<typeof fichaSchema> & { atualizado?: string };

function dir(): string {
  const d = path.join(os.homedir(), ".mcp-mercadolivre", "fichas");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function loadFicha(sku: string): Ficha | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir(), `${sku.trim()}.json`), "utf8"));
  } catch {
    return null;
  }
}

// Junta com a ficha que já existe: só os campos enviados mudam.
export function saveFicha(data: Partial<Ficha> & { sku: string }): Ficha {
  const current = loadFicha(data.sku) ?? { sku: data.sku };
  if (data.gtin !== undefined) {
    const e = eanLimpo(data.gtin);
    if (!e) throw new Error(`EAN ${data.gtin} é inválido (dígito verificador não bate). Confira o número; não invente.`);
    data = { ...data, gtin: e };
  }
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  const merged: Ficha = {
    ...current,
    ...clean,
    caracteristicas: { ...(current.caracteristicas ?? {}), ...(data.caracteristicas ?? {}) },
    atualizado: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(dir(), `${data.sku}.json`), JSON.stringify(merged, null, 1));
  return merged;
}

// Ficha já feita para o mesmo código do fornecedor e a mesma quantidade
// (rodar o lote de novo não cria outro SKU).
export function fichaDoFornecedor(fornecedor: string, codigo: string, kit: number): Ficha | null {
  for (const nome of fs.readdirSync(dir())) {
    if (!nome.endsWith(".json")) continue;
    const f = loadFicha(nome.slice(0, -5));
    if (f && f.codigo_fornecedor === codigo && f.fornecedor === fornecedor && (f.quantidade_kit ?? 1) === kit) return f;
  }
  return null;
}

export function listFichas(limit = 10): Array<{ sku: string; titulo?: string; atualizado?: string }> {
  return fs
    .readdirSync(dir())
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const full = path.join(dir(), f);
      try {
        const j = JSON.parse(fs.readFileSync(full, "utf8")) as Ficha;
        return { sku: j.sku, titulo: j.titulo, atualizado: j.atualizado };
      } catch {
        return { sku: f.replace(/\.json$/, "") };
      }
    })
    .sort((a, b) => String(b.atualizado ?? "").localeCompare(String(a.atualizado ?? "")))
    .slice(0, limit);
}

export function fichaPackage(f: Ficha) {
  if (!f.peso_g || !f.comprimento_cm || !f.largura_cm || !f.altura_cm) return undefined;
  return {
    height_cm: f.altura_cm,
    width_cm: f.largura_cm,
    length_cm: f.comprimento_cm,
    weight_g: f.peso_g,
  };
}

// Atributos que a ficha já responde (o resto vem da categoria).
export function fichaAttributes(f: Ficha): Array<{ id: string; value_name: string }> {
  const out: Array<{ id: string; value_name: string }> = [];
  if (f.marca) out.push({ id: "BRAND", value_name: f.marca });
  if (f.modelo) out.push({ id: "MODEL", value_name: f.modelo });
  if (f.gtin) out.push({ id: "GTIN", value_name: f.gtin });
  if (f.quantidade_kit && f.quantidade_kit > 1) {
    out.push({ id: "UNITS_PER_PACK", value_name: String(f.quantidade_kit) });
  }
  return out;
}
