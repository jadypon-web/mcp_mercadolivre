// Produto publicado que ficou sem estoque / virou encomenda no fornecedor:
// pausa direto, sem perguntar (regra do Khalil, 30/12/2026).
// Só pausa quando o site da Casa Mimosa confirma, para a MESMA referência,
// que é encomenda. Site fora do ar ou produto não achado: só avisa.

import { dadosMimosa } from "./fornecedor.js";
import { listFichas, loadFicha } from "./ficha.js";
import { auditLog } from "./safety.js";
import { iniciarJob } from "./lote.js";
import { anunciosDoSku, itensEmLote, meliPut } from "./meli-client.js";

const soCodigo = (v: unknown) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");

export async function conferirEstoqueFornecedor(skus: string[] | undefined, pausar: boolean) {
  const alvo = (skus ?? listFichas(100000).map((f) => f.sku))
    .map((s) => loadFicha(s))
    .filter((f) => f && f.codigo_fornecedor && f.fornecedor === "Casa Mimosa" && f.anuncio_id);
  if (!alvo.length) return { aviso: "Nenhum anúncio publicado com ficha da Casa Mimosa." };
  return iniciarJob(
    alvo,
    3,
    async (f) => {
      const linha = { sku: f!.sku, titulo: f!.titulo?.slice(0, 50) };
      try {
        const cod = soCodigo(f!.codigo_fornecedor);
        const p = (await dadosMimosa(f!.codigo_fornecedor!, 3)).produtos.find((x) => soCodigo(x.referencia) === cod);
        if (!p) return { ...linha, NAO_CONFIRMADO: "não achei esta referência no site; nada foi mexido" };
        if (p.retirada.startsWith("imediata")) return { ...linha, ok: true };
        if (!p.retirada.startsWith("ENCOMENDA")) return { ...linha, NAO_CONFIRMADO: p.retirada.slice(0, 60) };
        const ids = [...new Set([f!.anuncio_id!, ...(await anunciosDoSku(f!.sku))])];
        const ativos = (await itensEmLote(ids)).filter((i) => i.status === "active");
        // Full: o estoque é o do armazém do ML, não o do fornecedor
        const mexer = ativos.filter((i) => i.shipping?.logistic_type !== "fulfillment").map((i) => String(i.id));
        if (!pausar) return { ...linha, SEM_ESTOQUE: mexer };
        for (const id of mexer) {
          await meliPut(`/items/${id}`, { status: "paused" });
          auditLog({ ts: new Date().toISOString(), tool: "conferir_estoque_fornecedor", params: id, result: "pausado" });
        }
        return { ...linha, SEM_ESTOQUE: true, pausados: mexer };
      } catch (e) {
        return { ...linha, NAO_CONFIRMADO: (e as Error).message.slice(0, 100) };
      }
    },
    "Resumo: quantos ok, quais foram pausados (sem estoque no fornecedor) e quais não deu para confirmar.",
    // milhares de linhas "ok" só gastariam token
    (l) => (l.ok ? null : l)
  );
}
