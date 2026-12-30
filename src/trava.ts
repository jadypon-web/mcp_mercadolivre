// Trava dos anúncios já publicados: preço, título, atacado, fotos e dados só
// mudam com o "sim" do Khalil. Antes isso era só um pedido no texto das
// skills; agora o próprio plugin recusa.
// Exceção: anúncio que o plugin acabou de publicar (24 h), para dar para
// ajustar preço, atacado e fotos na conferência sem parar para perguntar.

import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const DIA = 24 * 3600_000;
const arquivo = () => path.join(path.dirname(config.tokensFile), "anuncios-novos.json");
let mem: Record<string, number> | undefined;

function ler(): Record<string, number> {
  if (!mem) {
    try { mem = JSON.parse(fs.readFileSync(arquivo(), "utf8")); } catch { mem = {}; }
  }
  return mem!;
}

export function marcarNovo(id: string): void {
  const m = ler();
  for (const [k, t] of Object.entries(m)) if (Date.now() - t > DIA) delete m[k];
  m[id] = Date.now();
  try {
    fs.mkdirSync(path.dirname(arquivo()), { recursive: true });
    fs.writeFileSync(arquivo(), JSON.stringify(m));
  } catch { /* vale só enquanto o Claude estiver aberto */ }
}

export const ehNovo = (id: string) => Date.now() - (ler()[id] ?? 0) < DIA;

// Só estoque muda sem perguntar (pausar por falta de estoque também é livre, em update_item_status).
const LIVRES = new Set(["item_id", "available_quantity", "check_quality", "append_pictures", "aprovado_pelo_dono"]);

export function recusaSemAprovacao(id: string, campos: Record<string, unknown>, aprovado?: boolean): string | null {
  if (aprovado || ehNovo(id)) return null;
  const mexe = Object.keys(campos).filter((k) => campos[k] !== undefined && !LIVRES.has(k));
  if (!mexe.length) return null;
  return `Nada foi alterado. ${id} já estava publicado: mudar ${mexe.join(", ")} precisa do "sim" do Khalil. Junte todas as mudanças numa tabela só (anúncio | como está | como fica), peça UM "sim" e chame de novo com aprovado_pelo_dono=true.`;
}
