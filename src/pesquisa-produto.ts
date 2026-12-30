// Pesquisa de dados de UM produto, igual para a ferramenta
// pesquisar_dados_produto e para o preparar_lote:
// catálogo do ML + páginas da internet (grátis) → Gemini grátis lê as páginas
// → se faltar, troca as palavras da busca. No máximo 3 tentativas por produto
// no dia (contando todas as ferramentas); depois para e avisa.

import { config } from "./config.js";
import { meliGet } from "./meli-client.js";
import { MAX_TENTATIVAS, PARAR_E_AVISAR, RESERVA_CHROME, statusGemini, tentativasDoProduto, usarTentativa } from "./gemini.js";
import { completarComGemini, consultasExtras, type ResultadoGemini } from "./pesquisa-gemini.js";
import { lerPaginasDaBusca, pesquisarDadosProduto, type Achado, type ItemCatalogo, type PaginaLida, type Resultado } from "./pesquisa.js";

const OBRIGATORIOS = ["EAN", "peso (gramas)", "altura (cm)", "largura (cm)", "comprimento (cm)", "NCM", "CEST"];

export async function buscarCatalogo(q: string, limit = 5): Promise<ItemCatalogo[]> {
  const data = await meliGet<{ results?: Array<Record<string, any>> }>("/products/search", { site_id: config.siteId, q: q.replace(/\b\d{6,}\b/g, " ").trim(), limit });
  return (data.results ?? []).map((p) => ({
    name: String(p.name ?? ""),
    attributes: (Array.isArray(p.attributes) ? p.attributes : []).map((a: any) => ({ id: a.id, name: a.name, value: a.value_name })),
  }));
}

export interface PedidoPesquisa {
  produto: string;
  marca?: string;
  modelo?: string;
  // o que já se sabe (fornecedor, catálogo) não é pesquisado de novo
  conhecidos?: Record<string, Achado>;
  max?: number;
}
export type RespostaPesquisa = ResultadoGemini & { tentativas: number; parar_e_avisar?: string };

// Páginas já lidas, para o publicar_lote completar as características sem pesquisar de novo.
const paginasLidas = new Map<string, PaginaLida[]>();
export const paginasDoProduto = (chave: string) => paginasLidas.get(chave) ?? [];

export async function pesquisarProduto(p: PedidoPesquisa): Promise<RespostaPesquisa> {
  const max = Math.min(p.max ?? MAX_TENTATIVAS, MAX_TENTATIVAS);
  const extra = [p.marca, p.modelo].filter((x) => x && !p.produto.toLowerCase().includes(x.toLowerCase())).join(" ");
  const nome = extra ? `${p.produto} ${extra}` : p.produto;
  if (tentativasDoProduto(nome) >= MAX_TENTATIVAS || !usarTentativa(nome)) {
    return { achou: p.conhecidos ?? {}, nao_achei: OBRIGATORIOS.filter((c) => !(p.conhecidos ?? {})[c]), paginas_lidas: 0, tentativas: MAX_TENTATIVAS, parar_e_avisar: PARAR_E_AVISAR };
  }
  let tentativa = 1;
  const inicio = tentativasDoProduto(nome); // já usadas hoje, contando esta

  let base: Resultado;
  let paginas: PaginaLida[] = [];
  try {
    const { _paginas, ...r } = await pesquisarDadosProduto(nome, buscarCatalogo, { textos: true });
    base = r;
    paginas = _paginas ?? [];
  } catch (e) {
    base = { achou: {}, nao_achei: OBRIGATORIOS, paginas_lidas: 0, aviso: (e as Error).message.slice(0, 160) };
  }
  base.achou = { ...base.achou, ...(p.conhecidos ?? {}) };
  if (base.achou["EAN"] && base.ean_catalogo_nao_confirmado) { delete base.ean_catalogo_nao_confirmado; delete base.aviso; }

  const lidas = new Set(paginas.map((x) => x.url));
  const todas = [...paginas];
  let r: ResultadoGemini = base;
  for (;;) {
    r = await completarComGemini(nome, r, paginas);
    if (!r.nao_achei.length || r.gemini_aviso) break;
    if (tentativa >= max || !usarTentativa(nome)) break;
    tentativa++;
    const novas: PaginaLida[] = [];
    for (const q of consultasExtras(nome, r.nao_achei, tentativa, p.marca, p.modelo)) {
      const { paginas: pg } = await lerPaginasDaBusca(q, 4).catch(() => ({ paginas: [] as PaginaLida[], notas: [] }));
      for (const x of pg) if (!lidas.has(x.url)) { lidas.add(x.url); novas.push(x); }
    }
    if (!novas.length) break; // nada novo para ler: insistir só gastaria cota
    todas.push(...novas);
    paginas = novas.slice(0, 6);
  }
  if (paginasLidas.size > 60) paginasLidas.delete(paginasLidas.keys().next().value!);
  paginasLidas.set(p.produto, todas.slice(0, 6));

  const { proximo_passo: _p, ...limpo } = r;
  const usadas = Math.min(MAX_TENTATIVAS, inicio + tentativa - 1);
  if (!r.nao_achei.length) return { ...limpo, tentativas: usadas };
  // sem cota/sem chave: só aí vale o Gemini do Chrome (reserva)
  if (r.gemini_aviso && !statusGemini().usar) return { ...limpo, tentativas: usadas, proximo_passo: RESERVA_CHROME };
  return { ...limpo, tentativas: usadas, parar_e_avisar: PARAR_E_AVISAR };
}
