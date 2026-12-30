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

// As versões até a 2.8.1 guardavam a chave PAGA em gemini.key. Se alguém colar
// essa mesma chave no campo da chave grátis, o plugin recusa (nada pode cobrar).
function ehChavePaga(): boolean {
  const antigas = [envValue("GEMINI_API_KEY")];
  try { antigas.push(fs.readFileSync(path.join(path.dirname(config.tokensFile), "gemini.key"), "utf8").trim()); } catch { /* não existe */ }
  return antigas.some((k) => k && k === apiKey());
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
  if (naMemoria?.dia === hoje && naMemoria.chave === marcaChave()) return naMemoria;
  return { dia: hoje, chamadas: 0, semCota: [], chave: marcaChave(), porProduto: {} };
}

// Só os 4 últimos caracteres, para saber se a chave mudou (a chave não é gravada).
function marcaChave(): string {
  return apiKey().slice(-4);
}
let naMemoria: Estado | undefined;
function salvarEstado(e: Estado): void {
  naMemoria = e;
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
  if (ehChavePaga()) return { usar: false, motivo: "Esta chave é a do projeto que teve faturamento (pode cobrar): não vou usar. Crie outra em um projeto SEM faturamento.", ...base };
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
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(45_000),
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
    const err = new Error(`HTTP ${res.status}: ${msg.slice(0, 200)}`) as ErroApi;
    err.status = res.status;
    err.espera = esperaDoMinuto(res.status, data);
    throw err;
  }
  return ((data.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>).map((p) => p.text ?? "").join("").trim();
}

type ErroApi = Error & { status?: number; espera?: number };

// 429 tem dois sentidos: limite POR MINUTO (passa em segundos) e cota DO DIA
// (só volta amanhã). Antes os dois paravam o modelo até o dia seguinte, e um
// lote em paralelo "acabava a cota" logo no começo. Devolve a espera em ms
// quando é só o limite do minuto.
export function esperaDoMinuto(status: number, data: Record<string, any>): number | undefined {
  if (status !== 429) return undefined;
  const texto = JSON.stringify(data ?? {});
  if (/PerDay|per day|daily/i.test(texto)) return undefined;
  const m = texto.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/);
  if (!m && !/PerMinute|per minute/i.test(texto)) return undefined;
  return Math.min(65_000, Math.ceil(Number(m?.[1] ?? 30) * 1000) + 500);
}

// Fila: as chamadas do lote saem espaçadas, para caber no limite por minuto do plano grátis.
const INTERVALO_MS = Number(process.env.GEMINI_INTERVALO_MS ?? 2000);
let proximaVaga = 0;
async function vaga(): Promise<void> {
  const agora = Date.now();
  const quando = Math.max(agora, proximaVaga);
  proximaVaga = quando + INTERVALO_MS;
  if (quando > agora) await new Promise((r) => setTimeout(r, quando - agora));
}
const descanso = new Map<string, number>(); // modelo -> até quando esperar (limite do minuto)

export async function perguntarGeminiGratis(prompt: string): Promise<GeminiAnswer> {
  const st = statusGemini();
  if (!st.usar) throw new GeminiIndisponivel(`${st.motivo} ${RESERVA_CHROME}`);
  const erros: string[] = [];
  // Cada modelo no máximo 1 vez por volta; a 2ª volta só existe se todos
  // estavam no limite do minuto. Nunca passa disso (sem loop).
  for (let volta = 0; volta < 2; volta++) {
    let soMinuto = true;
    for (const m of models()) {
      const e = lerEstado();
      if (e.semCota.includes(m)) continue;
      if ((descanso.get(m) ?? 0) > Date.now()) continue;
      if (e.chamadas >= limiteDia()) { soMinuto = false; break; }
      e.chamadas++;
      salvarEstado(e);
      await vaga();
      try {
        const resposta = await chamar(m, prompt);
        if (resposta) return { modelo: m, resposta };
        soMinuto = false;
        erros.push(`${m}: resposta vazia`);
      } catch (err) {
        const x = err as ErroApi;
        const msg = x.message;
        erros.push(`${m}: ${msg.slice(0, 90)}`);
        if (x.espera) { descanso.set(m, Date.now() + x.espera); continue; }
        soMinuto = false;
        const s = lerEstado();
        if (x.status === 429 || x.status === 404) {
          // cota do dia acabou ou modelo não existe: fora até amanhã
          if (!s.semCota.includes(m)) s.semCota.push(m);
          salvarEstado(s);
        } else if ((x.status === 400 && /api key/i.test(msg)) || [401, 402, 403].includes(x.status ?? 0) || /billing|FAILED_PRECONDITION|not available in your country/i.test(msg)) {
          s.recusada = `O Google recusou a chave grátis (${msg.slice(0, 120)}).`;
          salvarEstado(s);
          throw new GeminiIndisponivel(`${s.recusada} ${RESERVA_CHROME}`);
        }
      }
    }
    if (!soMinuto || volta === 1) break;
    const livres = models().map((m) => descanso.get(m) ?? 0).filter((t) => t > Date.now());
    if (!livres.length) break;
    await new Promise((r) => setTimeout(r, Math.min(...livres) - Date.now() + 200));
  }
  throw new GeminiIndisponivel(`Gemini grátis não respondeu (${erros.join(" | ").slice(0, 240)}). ${RESERVA_CHROME}`);
}

// ---------- limite de tentativas por produto ----------
// O nome pode vir escrito de outro jeito ("... EAN", outra ordem, com o código
// do fornecedor). Antes isso zerava a contagem; agora nomes do mesmo produto
// caem na mesma conta.
const RUIDO = new Set("ean gtin ncm cest codigo barras peso medidas medida dimensoes embalagem ficha tecnica pdf especificacoes comprar preco altura largura comprimento material cor qual quais produto fabricante de da do das dos com para em e a o x un und unidade marca modelo ref".split(" "));
function partes(nome: string): { palavras: Set<string>; numeros: Set<string> } {
  const t = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/(\d)\s+(mm|cm|kg|ml|v|w|g|l|m)\b/g, "$1$2");
  const palavras = new Set<string>();
  const numeros = new Set<string>();
  for (const w of t.split(/[^a-z0-9/.,]+/).map((x) => x.replace(/^[/.,]+|[/.,]+$/g, "")).filter(Boolean)) {
    if (/^\d{6,}$/.test(w)) continue; // código do fornecedor/EAN
    if (/\d/.test(w)) numeros.add(w.replace(",", "."));
    else if (w.length > 1 && !RUIDO.has(w)) palavras.add(w);
  }
  return { palavras, numeros };
}
export function mesmoNome(a: string, b: string): boolean {
  const x = partes(a), y = partes(b);
  const [np, ng] = x.numeros.size <= y.numeros.size ? [x.numeros, y.numeros] : [y.numeros, x.numeros];
  if (!np.size !== !ng.size || [...np].some((n) => !ng.has(n))) return false;
  const [pp, pg] = x.palavras.size <= y.palavras.size ? [x.palavras, y.palavras] : [y.palavras, x.palavras];
  if (!pp.size) return !pg.size;
  return [...pp].filter((w) => pg.has(w)).length / pp.size >= 0.75;
}
function chaveExistente(mapa: Record<string, number>, produto: string): string {
  return Object.keys(mapa).find((k) => mesmoNome(k, produto)) ?? produto.trim().slice(0, 140);
}

// Quantas tentativas este produto já teve hoje.
export function tentativasDoProduto(produto: string): number {
  const m = lerEstado().porProduto ?? {};
  return m[chaveExistente(m, produto)] ?? 0;
}

// Soma 1 tentativa. Devolve false se já chegou no limite (não pode tentar).
export function usarTentativa(produto: string): boolean {
  const e = lerEstado();
  const mapa = e.porProduto ?? {};
  const k = chaveExistente(mapa, produto);
  if ((mapa[k] ?? 0) >= MAX_TENTATIVAS) return false;
  mapa[k] = (mapa[k] ?? 0) + 1;
  e.porProduto = mapa;
  salvarEstado(e);
  return true;
}
