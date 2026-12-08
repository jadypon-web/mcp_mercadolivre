// Confere o título de venda antes de ele ir para a ficha, o UpSeller ou o
// Mercado Livre. Pega os erros que já aconteceram: palavra repetida
// ("Cinta Para Carga ... Carga"), número técnico que parece peso ("51kg" vindo
// de torque 51 kgf.m), medida colada que o cliente não busca ("2x6m"),
// título comprido demais e tudo em maiúsculas.

const CONECTIVOS = new Set(["de", "da", "do", "das", "dos", "para", "com", "e", "em", "a", "o", "p", "c", "x"]);

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Peso no título só vale se for capacidade de carga confirmada (característica
// ou atributo de carga/capacidade com o mesmo número).
function cargaConfirmada(num: string, dados: Array<[string, string]>): boolean {
  return dados.some(
    ([k, v]) =>
      /carga|capacidade|peso max|suporta|max_weight|load|capacity|ruptura/.test(norm(k)) &&
      new RegExp(`(^|\\D)${num}\\s*(kg|quilo)`).test(norm(v).replace(/\./g, ""))
  );
}

export function problemasTitulo(
  titulo: string,
  opts: { max?: number; dados?: Array<[string, string]> } = {}
): string[] {
  const out: string[] = [];
  const t = titulo.trim();
  const max = opts.max ?? 60;
  if (t.length > max) out.push(`tem ${t.length} caracteres, máximo ${max}: encurte mantendo as palavras de busca`);
  const palavras = t.split(/\s+/).map((w) => norm(w).replace(/[^a-z0-9/]/g, "")).filter(Boolean);
  const vistas = new Set<string>();
  const repetidas = new Set<string>();
  for (const w of palavras) {
    if (CONECTIVOS.has(w) || /^\d/.test(w)) continue;
    if (vistas.has(w)) repetidas.add(w);
    vistas.add(w);
  }
  if (repetidas.size) out.push(`palavra repetida: ${[...repetidas].join(", ")} (tire a repetição)`);
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)?)\s*(kgf?|quilos?)\b/gi)) {
    const num = m[1].replace(/[.,]\d+$/, "");
    if (/kgf/i.test(m[2]) || !cargaConfirmada(num, opts.dados ?? [])) {
      out.push(
        `"${m[0]}" parece peso; só fica se for capacidade de carga confirmada (característica "Peso máximo suportado: ${num} kg"); torque e outras medidas técnicas não entram no título`
      );
    }
  }
  for (const m of t.matchAll(/\b\d+(?:[.,]\d+)?\s*x\s*\d+(?:[.,]\d+)?\s*m\b/gi)) {
    out.push(`"${m[0]}" é ambíguo: escreva como o cliente busca (ex.: "2 Pol 6m")`);
  }
  const letras = t.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letras.length > 10 && letras === letras.toUpperCase()) out.push("tudo em maiúsculas: use Inicial Maiúscula");
  return out;
}

// Pares [nome, valor] da ficha e dos atributos, para confirmar carga.
export function dadosParaTitulo(
  caracteristicas?: Record<string, string>,
  attributes?: Array<{ id: string; value_name?: string }>
): Array<[string, string]> {
  return [
    ...Object.entries(caracteristicas ?? {}),
    ...(attributes ?? []).filter((a) => a.value_name).map((a) => [a.id, String(a.value_name)] as [string, string]),
  ];
}
