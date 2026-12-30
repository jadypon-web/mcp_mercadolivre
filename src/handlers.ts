// Registro dos handlers das ferramentas, para o publicar_lote chamar
// preparar_anuncio e create_item por dentro (sem gastar token do Claude).
import type { ZodTypeAny } from "zod";
import { auditLog, isWriteTool } from "./safety.js";

type Resultado = { content?: Array<{ type: string; text?: string }>; isError?: boolean };
export const HANDLERS = new Map<string, { schema: ZodTypeAny; handler: (args: any) => Promise<Resultado> | Resultado }>();

export async function chamarFerramenta(nome: string, args: Record<string, unknown>): Promise<any> {
  const h = HANDLERS.get(nome);
  if (!h) throw new Error(`ferramenta ${nome} indisponível`);
  const r = await h.handler(h.schema.parse(args));
  // o que o plugin escreve por dentro também fica no registro
  if (isWriteTool(nome)) auditLog({ ts: new Date().toISOString(), tool: nome, interno: true, params: JSON.stringify(args).slice(0, 500), result: r?.isError ? "error" : "ok" });
  const txt = r?.content?.find((c) => c.type === "text")?.text ?? "";
  if (r?.isError) throw new Error(txt.replace(/^Error: /, "").slice(0, 2500));
  try { return JSON.parse(txt); } catch { return txt; }
}
