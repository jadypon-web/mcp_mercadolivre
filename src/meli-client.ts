import { getValidAccessToken, refreshTokens } from "./auth.js";

const BASE_URL = "https://api.mercadolibre.com";

export class MeliApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown
  ) {
    super(`Meli API error (HTTP ${status}): ${message}`);
    this.name = "MeliApiError";
  }
}

type QueryParams = Record<string, string | number | undefined>;

interface RequestOptions {
  params?: QueryParams;
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request<T>(
  method: string,
  path: string,
  opts: RequestOptions = {},
  retried = false
): Promise<T> {
  const token = await getValidAccessToken();

  const url = new URL(BASE_URL + path);
  for (const [key, value] of Object.entries(opts.params ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ...opts.headers,
  };
  let body: BodyInit | undefined;
  if (opts.formData) {
    // fetch sets the multipart boundary itself
    body = opts.formData;
  } else {
    headers["Content-Type"] = "application/json";
    body = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
  }

  // Mercado Livre às vezes responde 429 (muitas requisições) ou 5xx
  // (instabilidade). Espera um pouco e tenta de novo (até 3 vezes) em vez de
  // devolver erro e fazer o Claude refazer tudo. POST de criação só é
  // repetido em 429, que garante que nada foi criado.
  const safeToRepeat = method === "GET" || method === "PUT" || method === "DELETE";
  let res: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(url, { method, headers, body });
    } catch (err) {
      if (attempt < 3 && safeToRepeat) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw err;
    }
    const retryable = res.status === 429 || (res.status >= 500 && safeToRepeat);
    if (!retryable || attempt >= 3) break;
    const wait = Number(res.headers.get("retry-after")) * 1000 || 1000 * 2 ** attempt;
    await sleep(Math.min(wait, 10_000));
  }

  if (res.status === 401 && !retried) {
    await refreshTokens();
    return request<T>(method, path, opts, true);
  }

  if (!res.ok) {
    let message = res.statusText;
    let details: unknown;
    try {
      const data = (await res.json()) as { message?: string; error?: string };
      details = data;
      message = data.message ?? data.error ?? message;
    } catch {
      // keep statusText
    }
    throw new MeliApiError(res.status, message, details);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const meliGet = <T>(path: string, params?: QueryParams): Promise<T> =>
  request<T>("GET", path, { params });

export const meliGetWith = <T>(path: string, headers: Record<string, string>, params?: QueryParams): Promise<T> =>
  request<T>("GET", path, { params, headers });

export const meliPost = <T>(
  path: string,
  body?: unknown,
  params?: QueryParams
): Promise<T> => request<T>("POST", path, { body, params });

export const meliPut = <T>(
  path: string,
  body?: unknown,
  params?: QueryParams
): Promise<T> => request<T>("PUT", path, { body, params });

export const meliDelete = <T>(
  path: string,
  params?: QueryParams
): Promise<T> => request<T>("DELETE", path, { params });

export const meliPostForm = <T>(
  path: string,
  formData: FormData,
  params?: QueryParams
): Promise<T> => request<T>("POST", path, { formData, params });

// For endpoints that return binary content (e.g. shipping labels).
export async function meliGetRaw(
  path: string,
  params?: QueryParams,
  accept = "application/octet-stream",
  retried = false
): Promise<{ contentType: string; data: Buffer }> {
  const token = await getValidAccessToken();
  const url = new URL(BASE_URL + path);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: accept },
  });
  if (res.status === 401 && !retried) {
    await refreshTokens();
    return meliGetRaw(path, params, accept, true);
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || contentType.includes("application/json")) {
    // Meli reports label errors as a JSON body
    let message = res.statusText;
    let details: unknown;
    try {
      const data = (await res.json()) as { message?: string; error?: string };
      details = data;
      message = data.message ?? data.error ?? message;
    } catch {
      // keep statusText
    }
    throw new MeliApiError(res.status, message, details);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { contentType, data: buffer };
}
