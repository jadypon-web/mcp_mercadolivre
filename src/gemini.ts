// Gemini pela API, SÓ no plano GRÁTIS do Google AI Studio (projeto sem faturamento).
//
// Regras (Khalil, 30/12/2026): nada pode gerar cobrança.
// - A chave vem do campo "Chave GRÁTIS do Gemini" da extensão (nunca do chat,
//   nunca de arquivo). É um campo NOVO (gemini_chave_gratis): a chave antiga do
//   projeto com faturamento (campo gemini_api_key / GEMINI_API_KEY) é ignorada.
// - Só modelos que o Google dá de graça no plano grátis (lista fixa abaixo).
// - NUNCA manda a ferramenta google_search (a "pesquisa no Google" do Gemini só
//   funciona com faturamento e é cobrada por pesquisa: foi ela que gastou o
//   crédito em dez/2026). A pesquisa na internet é feita aqui no plugin, de
//   graça (DuckDuckGo/Bing + leitura das páginas), e o Gemini só LÊ o texto
//   dessas páginas e organiza os dados.
// - Sem insistência em loop: cada pedido tenta cada modelo no máximo 1 vez.
//   Cota grátis acabou (429) ou o Google recusou: o modelo fica parado até o
//   dia seguinte e o plugin manda usar o Gemini grátis no Chrome, sem parar o lote.
// - Teto local de chamadas por dia (GEMINI_LIMITE_DIA, padrão 300).

import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

// Modelos de graça no plano grátis (página de preços do Gemini API, dez/2026).
const MODELOS_GRATIS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite"];

function envValue(name: string): string {
  const v = (process.env[name] ?? "").trim();
  return v.startsWith("${") ? "" : v;
}

function apiKey(): string {
  return envValue("GEMINI_CHAVE_GRATIS");
}

function limiteDia(): number {
  const n = Number(envValue("GEMINI_LIMITE_DIA"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 300;
}

// GEMINI_MODELS só pode escolher entre os modelos grátis (nunca um modelo pago).
function models(): string[] {
  const env = envValue("GEMINI_MODELS");
  if (env) {
    const pedidos = env.split(",").map((m) => m.trim()).filter((m) => MODELOS_GRATIS.includes(m));
    if (pedidos.length) return pedidos;
  }
  return MODELOS_GRATIS;
}

// A cota grátis do Google volta à meia-noite do horário do Pacífico.
function diaGoogle(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

// Estado do dia (chamadas feitas e modelos sem cota), guardado ao lado do token do ML.
interface Estado {
  dia: string;
  chamadas: number;
  semCota: string[];
  recusada?: string;
  chave?: string;
  porProduto?: Record<string, number>;
}
function arquivoEstado(): string {
  return path.join(path.dirname(config.tokensFile), "gemini-gratis.json");
}
function lerEstado(): Estado {
  const hoje = diaGoogle();
  try {
    const e = JSON.parse(fs.readFileSync(arquivoEstado(), "utf8")) as Estado;
    // chave trocada: a recusa e a cota da chave antiga não valem para a nova
    if (e.dia === hoje && e.chave === marcaChave()) return { dia: hoje, chamadas: e.chamadas ?? 0, semCota: e.semCota ?? [], recusada: e.recusada, chave: e.chave, porProduto: e.porProduto ?? {} };
  } catch {
    // primeiro uso do dia
  }
  return { dia: hoje, chamadas: 0, semCota: [], chave: marcaChave(), porProduto: {} };
}

// Só os 4 últimos caracteres, para saber se a chave mudou (a chave não é gravada).
function marcaChave(): string {
  return apiKey().slice(-4);
}
function salvarEstado(e: Estado): void {
  try {
    fs.mkdirSync(path.dirname(arquivoEstado()), { recursive: true });
    fs.writeFileSync(arquivoEstado(), JSON.stringify(e), { mode: 0o600 });
  } catch {
    // sem disco: segue só na memória deste processo
  }
}

// Limite do Khalil (30/12/2026): no máximo 3 tentativas por produto, somando API e Chrome.
export const MAX_TENTATIVAS = 3;

export const PARAR_E_AVISAR =
  "PARE de pesquisar este produto (limite de 3 tentativas). Peso/medidas/NCM/CEST que faltam: use o de produto MUITO parecido, sem pesquisar de novo. EAN que falta: o produto fica PENDENTE. No resumo final, avise o Khalil: produto + dado que faltou.";

export const RESERVA_CHROME =
  "Gemini grátis no Chrome (aba nova em https://gemini.google.com/app): UMA mensagem com nome, marca, modelo, código do fabricante, medida e TODOS os dados que faltam (peça o site de cada dado); leia só a última resposta. No máximo mais 1 mensagem \"Faltou\", com outras palavras (código do modelo + EAN, ficha técnica). Sem Chrome: 1 rodada de WebSearch/WebFetch. Depois disso: " + PARAR_E_AVISAR + " NÃO chame a API do Gemini de novo hoje.";

export class GeminiIndisponivel extends Error {}

export function temChaveGemini(): boolean {
  return Boolean(apiKey());
}

// Diz se a API grátis ainda pode ser usada hoje (chave posta, cota, teto).
export function statusGemini(): { usar: boolean; motivo?: string; chamadas_hoje: number; limite_dia: number } {
  const e = lerEstado();
  const base = { chamadas_hoje: e.chamadas, limite_dia: limiteDia() };
  if (!apiKey()) return { usar: false, motivo: "Chave grátis do Gemini não configurada na extensão.", ...base };
  if (e.recusada) return { usar: false, motivo: e.recusada, ...base };
  if (e.chamadas >= limiteDia()) return { usar: false, motivo: `Teto de ${limiteDia()} chamadas grátis por dia atingido.`, ...base };
  if (models().every((m) => e.semCota.includes(m))) return { usar: false, motivo: "Cota grátis do Gemini de hoje acabou em todos os modelos.", ...base };
  return { usar: true, ...base };
}

export interface GeminiAnswer {
  modelo: string;
  resposta: string;
}

async function chamar(model: string, prompt: string): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 45000);
  try {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      // sem "tools": nunca usa a pesquisa no Google (paga)
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 4000 },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) {
      const msg = String(data?.error?.message ?? res.statusText);
      const err = new Error(`HTTP ${res.status}: ${msg.slice(0, 200)}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const cand = data.candidates?.[0] ?? {};
    return (cand.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? "")
      .join("")
      .trim();
  } finally {
    clearTimeout(t);
  }
}

// Uma pergunta ao Gemini grátis. Cada modelo no máximo 1 vez; sem esperar e tentar de novo.
export async function perguntarGeminiGratis(prompt: string): Promise<GeminiAnswer> {
  const st = statusGemini();
  if (!st.usar) throw new GeminiIndisponivel(`${st.motivo} ${RESERVA_CHROME}`);
  const erros: string[] = [];
  for (const m of models()) {
    const e = lerEstado();
    if (e.semCota.includes(m)) continue;
    if (e.chamadas >= limiteDia()) break;
    e.chamadas++;
    salvarEstado(e);
    try {
      const resposta = await chamar(m, prompt);
      if (!resposta) {
        erros.push(`${m}: resposta vazia`);
        continue;
      }
      return { modelo: m, resposta };
    } catch (err) {
      const x = err as Error & { status?: number };
      const msg = x.message;
      erros.push(`${m}: ${msg.slice(0, 90)}`);
      const s = lerEstado();
      if (x.status === 429) {
        // cota grátis do modelo acabou: parado até amanhã
        if (!s.semCota.includes(m)) s.semCota.push(m);
        salvarEstado(s);
        continue;
      }
      if (x.status === 404) {
        if (!s.semCota.includes(m)) s.semCota.push(m);
        salvarEstado(s);
        continue;
      }
      if ((x.status === 400 && /api key/i.test(msg)) || x.status === 401 || x.status === 402 || x.status === 403 || /billing|faturamento|FAILED_PRECONDITION|not available in your country|location/i.test(msg)) {
        s.recusada = `O Google recusou a chave grátis (${msg.slice(0, 120)}).`;
        salvarEstado(s);
        throw new GeminiIndisponivel(`${s.recusada} ${RESERVA_CHROME}`);
      }
      // erro do servidor/tempo esgotado: tenta o próximo modelo, sem repetir este
    }
  }
  throw new GeminiIndisponivel(`Gemini grátis não respondeu (${erros.join(" | ").slice(0, 240)}). ${RESERVA_CHROME}`);
}

// Nome do produto sem acento/maiúscula/pontuação, para contar as tentativas.
export function chaveProduto(produto: string): string {
  return produto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 80);
}

// Quantas tentativas este produto já teve hoje (API do Gemini + chamadas da pesquisa).
export function tentativasDoProduto(produto: string): number {
  return lerEstado().porProduto?.[chaveProduto(produto)] ?? 0;
}

// Soma 1 tentativa ao produto. Devolve false se já chegou no limite (não pode tentar).
export function usarTentativa(produto: string): boolean {
  const e = lerEstado();
  const k = chaveProduto(produto);
  const mapa = e.porProduto ?? {};
  if ((mapa[k] ?? 0) >= MAX_TENTATIVAS) return false;
  mapa[k] = (mapa[k] ?? 0) + 1;
  // guarda só os produtos de hoje (o arquivo zera todo dia)
  e.porProduto = mapa;
  salvarEstado(e);
  return true;
}
