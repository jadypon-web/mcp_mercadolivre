// Pergunta ao Gemini (Google) pela API, com pesquisa no Google ligada.
// Substitui abrir gemini.google.com no Chrome: volta só o texto da resposta e
// os sites usados, o que gasta muito menos tokens.
// A chave (grátis no Google AI Studio) é digitada nas configurações da
// extensão no Claude, nunca no chat.

const API = "https://generativelanguage.googleapis.com/v1beta/models";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// A mesma chave serve ao Buscador de Fotos: ela fica num arquivo só do
// usuário (como os tokens do ML), para o Buscador não ficar sem conferir as
// fotos quando a chave dele não foi preenchida (teste de 15/12).
const ARQ_CHAVE = path.join(os.homedir(), ".mcp-mercadolivre", "gemini.key");
function apiKey(): string {
  const v = (process.env.GEMINI_API_KEY ?? "").trim();
  if (v && !v.startsWith("${")) return v;
  try { return fs.readFileSync(ARQ_CHAVE, "utf8").trim(); } catch { return ""; }
}
(() => {
  const v = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!v || v.startsWith("${")) return;
  try {
    fs.mkdirSync(path.dirname(ARQ_CHAVE), { recursive: true });
    if (!fs.existsSync(ARQ_CHAVE) || fs.readFileSync(ARQ_CHAVE, "utf8").trim() !== v) fs.writeFileSync(ARQ_CHAVE, v, { mode: 0o600 });
  } catch { /* sem arquivo: o Buscador usa a chave dele */ }
})();

// Modelos tentados em ordem; o primeiro que aceitar a pesquisa no Google no
// plano da chave responde. GEMINI_MODELS troca a lista (separada por vírgula).
function models(): string[] {
  const env = (process.env.GEMINI_MODELS ?? "").trim();
  if (env && !env.startsWith("${")) return env.split(",").map((m) => m.trim()).filter(Boolean);
  return ["gemini-3.7-flash", "gemini-3.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest"];
}

// Mensagem padrão: o caminho grátis é o site do Gemini no Chrome (sem chave, sem custo).
const SEM_API =
  "O Gemini respondeu sem pesquisar no Google (ou a chave não está configurada). NÃO tente de novo: abra o Gemini no Chrome (aba nova em https://gemini.google.com/app), mande UMA mensagem com nome, marca, código e TODOS os dados que faltam (peça o site de cada dado), leia só a última resposta e feche a aba. Se este chat não tem Chrome: WebSearch/WebFetch; se não achar, use o dado de produto muito parecido (nunca para EAN nem foto).";

export interface GeminiAnswer {
  aviso?: string;
  modelo: string;
  resposta: string;
  fontes: Array<{ site: string; link?: string }>;
  pesquisou_no_google: boolean;
}

export type Turno = { role: "user" | "model"; parts: Array<{ text: string }> };

// modelos que recusaram o parâmetro de pensamento: chamados sem ele
const semPensar = new Set<string>();

async function call(model: string, prompt: string | Turno[], search: boolean): Promise<GeminiAnswer> {
  try {
    return await call1(model, prompt, search);
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 400 && /think/i.test(e.message) && !semPensar.has(model)) {
      semPensar.add(model);
      return call1(model, prompt, search);
    }
    throw err;
  }
}

async function call1(model: string, prompt: string | Turno[], search: boolean): Promise<GeminiAnswer> {
  const body: Record<string, unknown> = {
    contents: typeof prompt === "string" ? [{ role: "user", parts: [{ text: prompt }] }] : prompt,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 6000,
      // Economia: o Gemini 3 "pensa" no nível alto por padrão e o pensamento é
      // cobrado como texto de saída (no teste de 15/12, 451 mil tokens de saída
      // contra 280 mil de entrada). Pesquisa e conferência não precisam disso.
      ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 512 } } : semPensar.has(model) ? {} : { thinkingConfig: { thinkingLevel: search ? "low" : "minimal" } }),
    },
  };
  if (search) body.tools = [{ google_search: {} }];
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
    body: JSON.stringify(body),
    // sem isto uma chamada presa travava o lote inteiro (teste de 15/12)
    signal: AbortSignal.timeout(search ? 75000 : 45000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    const msg = data?.error?.message ?? res.statusText;
    const err = new Error(`HTTP ${res.status}: ${String(msg).slice(0, 200)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const cand = data.candidates?.[0] ?? {};
  const text = (cand.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? "")
    .join("")
    .trim();
  const chunks = (cand.groundingMetadata?.groundingChunks ?? []) as Array<{
    web?: { uri?: string; title?: string };
  }>;
  const seen = new Set<string>();
  const fontes = chunks
    .map((c) => ({ site: c.web?.title ?? "", link: c.web?.uri }))
    .filter((f) => f.site && !seen.has(f.site) && seen.add(f.site))
    .slice(0, 8);
  return { modelo: model, resposta: text, fontes, pesquisou_no_google: Boolean(cand.groundingMetadata) };
}

export async function perguntarGemini(pergunta: string): Promise<GeminiAnswer> {
  if (!apiKey()) {
    throw new Error(SEM_API);
  }
  const prompt =
    "Responda em português do Brasil, curto e direto, só com dados que você achou na pesquisa. " +
    "Para cada dado diga o site de onde veio. Peso, medidas, NCM e CEST: se o modelo exato não publicar, use o de produto MUITO parecido (mesma marca e linha) e diga qual. " +
    "EAN/GTIN: SÓ do modelo exato pedido (mesma marca, modelo, cor e medida); nunca de outro modelo, nunca inventado; se não achar, diga \"EAN: não achado\" e continue os outros dados.\n\n" +
    pergunta;
  const errors: string[] = [];
  const dead = new Set<string>(); // modelo que não existe para esta chave
  // Só com pesquisa no Google. Sem pesquisa o Gemini responde "não sei" (não
  // ajuda e confunde): no plano grátis o Google recusa a pesquisa (429/403) ou
  // o modelo responde sem pesquisar. Nesses casos manda usar o Gemini pelo Chrome.
  for (const search of [true]) {
    for (const m of models()) {
      if (dead.has(m)) continue;
      try {
        const r = await call(m, search ? prompt : prompt + "\n\n(Sem pesquisa na internet: responda só o que você sabe com segurança e diga 'não sei' no resto. Não dê EAN.)", search);
        if (!r.resposta) throw new Error("resposta vazia");
        if (!r.pesquisou_no_google) {
          errors.push(`${m}: respondeu sem pesquisar no Google`);
          continue;
        }
        return r;
      } catch (err) {
        const e = err as Error & { status?: number };
        errors.push(`${m}${search ? "+google" : ""}: ${e.message.slice(0, 90)}`);
        if (e.status === 404) dead.add(m);
        // chave errada: não adianta tentar outro modelo
        if (e.status === 400 && /api key/i.test(e.message)) throw new Error(`Chave do Gemini inválida. ${e.message}`);
        if (e.status === 401) throw new Error(`Chave do Gemini recusada. ${e.message}`);
      }
    }
  }
  throw new Error(`${SEM_API} (${errors.join(" | ").slice(0, 300)})`);
}

export function temChaveGemini(): boolean {
  return Boolean(apiKey());
}

// Converte um texto de pesquisa em JSON, SEM pesquisa no Google. Separado de
// propósito: quando a pergunta pede "responda só JSON", o Gemini deixa de
// pesquisar no Google (testado em 15/12/2026 nos 4 modelos), e a pesquisa
// voltava vazia. Agora: pesquisa em texto livre primeiro, formata depois.
// Economia: só organizar dados já achados (sem pesquisa) vai primeiro para o
// modelo mais barato ("lite"); se ele não existir ou falhar, cai no normal.
function modelosBaratos(): string[] {
  const env = (process.env.GEMINI_MODELS_BARATOS ?? "").trim();
  const baratos = env && !env.startsWith("${") ? env.split(",").map((m) => m.trim()).filter(Boolean) : ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
  return [...baratos, ...models().filter((m) => !baratos.includes(m))];
}

export async function formatarJson(texto: string, formato: string, _modeloPreferido?: string): Promise<string> {
  const lista = modelosBaratos();
  const prompt = "Converta os dados abaixo para JSON, sem inventar nada (o que não estiver no texto fica null).\n" + formato + "\n\nDADOS:\n" + texto;
  for (const m of lista) {
    try {
      const r = await call(m, prompt, false);
      if (r.resposta) return r.resposta;
    } catch (err) {
      if ((err as { status?: number }).status === 404) continue;
    }
  }
  return "";
}

// Texto gerado sem pesquisa (escrever título/descrição a partir de dados já achados).
export async function gerarSemPesquisa(prompt: string): Promise<string> {
  if (!apiKey()) throw new Error(SEM_API);
  for (const m of models()) {
    try {
      const r = await call(m, prompt, false);
      if (r.resposta) return r.resposta;
    } catch (err) {
      const st = (err as { status?: number }).status;
      if (st === 401 || st === 403) throw err;
    }
  }
  throw new Error("Gemini não respondeu");
}

// Conversa com histórico (para insistir: "faltou X, pesquise de novo"). Sempre com pesquisa no Google.
export async function conversarGemini(turnos: Turno[], modeloPreferido?: string): Promise<GeminiAnswer> {
  if (!apiKey()) throw new Error(SEM_API);
  const lista = modeloPreferido ? [modeloPreferido, ...models().filter((m) => m !== modeloPreferido)] : models();
  const erros: string[] = [];
  for (const m of lista) {
    for (let t = 0; t < 2; t++) {
      try {
        const r = await call(m, turnos, true);
        if (!r.resposta) throw new Error("resposta vazia");
        if (!r.pesquisou_no_google) {
          erros.push(`${m}: respondeu sem pesquisar`);
          break;
        }
        return r;
      } catch (err) {
        const e = err as Error & { status?: number };
        erros.push(`${m}: ${e.message.slice(0, 90)}`);
        if (e.status === 400 && /api key/i.test(e.message)) throw new Error(`Chave do Gemini inválida. ${e.message}`);
        if (e.status === 401 || e.status === 403) throw new Error(`Chave do Gemini recusada ou sem faturamento. ${e.message}`);
        if (e.status === 404) break; // modelo não existe: próximo
        if (e.status === 429 || (e.status ?? 0) >= 500) await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
      }
    }
  }
  throw new Error(`Gemini não respondeu (${erros.join(" | ").slice(0, 300)})`);
}
