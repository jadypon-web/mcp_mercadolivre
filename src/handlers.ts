// Registro dos handlers das ferramentas, para o publicar_lote chamar
// preparar_anuncio e create_item por dentro (sem gastar token do Claude).
import type { ZodTypeAny } from "zod";

type Resultado = { content?: Array<{ type: string; text?: string }>; isError?: boolean };
export const HANDLERS = new Map<string, { schema: ZodTypeAny; handler: (args: any) => Promise<Resultado> | Resultado }>();

export async function chamarFerramenta(nome: string, args: Record<string, unknown>): Promise<any> {
  const h = HANDLERS.get(nome);
  if (!h) throw new Error(`ferramenta ${nome} indisponível`);
  const r = await h.handler(h.schema.parse(args));
  const txt = r?.content?.find((c) => c.type === "text")?.text ?? "";
  if (r?.isError) throw new Error(txt.slice(0, 600));
  try { return JSON.parse(txt); } catch { return txt; }
}
