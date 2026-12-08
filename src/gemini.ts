// Pergunta ao Gemini (Google) pela API, com pesquisa no Google ligada.
// Substitui abrir gemini.google.com no Chrome: volta só o texto da resposta e
// os sites usados, o que gasta muito menos tokens.
// A chave (grátis no Google AI Studio) é digitada nas configurações da
// extensão no Claude, nunca no chat.

const API = "https://generativelanguage.googleapis.com/v1beta/models";

function apiKey(): string {
  const v = (process.env.GEMINI_API_KEY ?? "").trim();
  return v.startsWith("${") ? "" : v;
}

// Modelos tentados em ordem; o primeiro que aceitar a pesquisa no Google no
// plano da chave responde. GEMINI_MODELS troca a lista (separada por vírgula).
function models(): string[] {
  const env = (process.env.GEMINI_MODELS ?? "").trim();
  if (env && !env.startsWith("${")) return env.split(",").map((m) => m.trim()).filter(Boolean);
  return ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-lite-latest", "gemini-flash-latest"];
}

export interface GeminiAnswer {
  aviso?: string;
  modelo: string;
  resposta: string;
  fontes: Array<{ site: string; link?: string }>;
  pesquisou_no_google: boolean;
}

async function call(model: string, prompt: string, search: boolean): Promise<GeminiAnswer> {
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 4000,
      // 2.5: pensamento curto, senão ele gasta a resposta pensando
      ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
    },
  };
  if (search) body.tools = [{ google_search: {} }];
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
    body: JSON.stringify(body),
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
    throw new Error(
      "Chave do Gemini não configurada. No Claude: Configurações → Extensões → Mercado Livre (JadyponHidro) → Configurar → 'Chave da API do Gemini' (grátis em aistudio.google.com/apikey). Até lá, pesquise de outro jeito."
    );
  }
  const prompt =
    "Responda em português do Brasil, curto e direto, só com dados que você achou na pesquisa. " +
    "Para cada dado diga o site de onde veio. Se não achar o exato, diga qual produto parecido (mesma marca/linha) usou e o que muda. " +
    "Nunca invente código de barras (EAN/GTIN).\n\n" +
    pergunta;
  const errors: string[] = [];
  const dead = new Set<string>(); // modelo que não existe para esta chave
  // 1º com pesquisa no Google; no plano grátis o Google pode recusar a
  // pesquisa (429/403), então 2º sem pesquisa (só o que o Gemini já sabe).
  for (const search of [true, false]) {
    for (const m of models()) {
      if (dead.has(m)) continue;
      try {
        const r = await call(m, search ? prompt : prompt + "\n\n(Sem pesquisa na internet: responda só o que você sabe com segurança e diga 'não sei' no resto. Não dê EAN.)", search);
        if (!r.resposta) throw new Error("resposta vazia");
        return search
          ? r
          : { ...r, aviso: "Sem pesquisa no Google (plano grátis): use como estimativa; EAN daqui NÃO vale." };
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
  throw new Error(`Gemini não respondeu. ${errors.join(" | ")}`);
}
