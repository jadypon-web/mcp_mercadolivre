// Reparador de anúncios: comparação entre o anúncio do vendedor e um produto
// do catálogo. Regra do dono: só liga quando é EXATAMENTE o mesmo produto.
// Texto diferente do ML não quer dizer produto diferente, mas quantidade
// (unidade x kit), voltagem, potência, medida, cor, marca ou modelo sim.
// REGRA DO DONO (2026-12-16): se o nosso anúncio e o catálogo discordam em QUALQUER dado que dá para
// medir/comparar (mm, cm, litros, voltagem, potência, quantidade unidade x kit, código de modelo, linha/série
// como Master x Basic) o veredito é "diferente" NA HORA e não vira dúvida. Só é "incerto" quando nada
// mensurável discorda; aí quem decide é o Claude olhando as fotos, e só o que continuar em dúvida vai ao dono.

type Attr = { id?: string; value_name?: string | null; value?: string | null };
export type Veredito = "mesmo" | "incerto" | "diferente";

export const norm = (s: unknown): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const gtinNorm = (s: unknown) => String(s ?? "").replace(/\D/g, "").replace(/^0+/, "");
const nums = (s: unknown) =>
  (String(s ?? "").replace(/,/g, ".").match(/\d+(\.\d+)?/g) || []).map(Number);

function medida(v: unknown): { n: number; t: string } | null {
  const s = String(v ?? "").toLowerCase().replace(/,/g, ".");
  const m = s.match(/(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*(mm|cm|m\b|"|''|pol|in|w|kw|v|kg|g\b|l\b|ml)?/);
  if (!m) return null;
  let n = Number(m[1]);
  if (m[2]) n = n / Number(m[2]);
  const u = m[3] || "";
  const conv: Record<string, [number, string]> = {
    cm: [10, "len"], m: [1000, "len"], mm: [1, "len"], '"': [25.4, "len"], "''": [25.4, "len"],
    pol: [25.4, "len"], in: [25.4, "len"], kw: [1000, "w"], w: [1, "w"], kg: [1000, "g"], g: [1, "g"],
    l: [1000, "ml"], ml: [1, "ml"], v: [1, "v"],
  };
  const c = conv[u];
  return c ? { n: n * c[0], t: c[1] } : { n, t: "" };
}

// Quantidade de peças vendidas, tirada do título/nome (kit 10, 100 unidades, cento, caixa com 50...).
export function quantidade(texto: unknown): number | null {
  const s = String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const pads = [
    /\bkit\s*(?:com|c\/)?\s*(\d+)/,
    /\b(\d+)\s*(?:unidades|unidade|unids?|uni|und|un|pecas|peca|pcs|pc)\b/,
    /\b(?:caixa|cx|pacote|pct|embalagem)\s*(?:com|c\/)?\s*(\d+)/,
    /\b(?:com|c\/)\s*(\d+)\s*(?:unidades|unid|und|un|pecas|pcs)\b/,
  ];
  for (const p of pads) {
    const m = s.match(p);
    if (m) return Number(m[1]);
  }
  if (/\bcento\b/.test(s)) return 100;
  if (/\bmilheiro\b/.test(s)) return 1000;
  if (/\bpar\b/.test(s)) return 2;
  return null;
}


// Medidas tiradas do texto (título/nome + atributos): bitola em polegadas, mm, graus e NxM.
// Ex.: "3/4", "1.1/2", "1 1/4", "1''", "2 pol", "3  Bsp", "100mm", "90°", "18x27".
export function medidasTexto(texto: unknown): Record<string, Set<string>> {
  const s = " " + String(texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[“”″]/g, '"').replace(/[’′]/g, "'") + " ";
  const r: Record<string, Set<string>> = { pol: new Set(), mm: new Set(), graus: new Set(), nxm: new Set() };
  const frac = (a: string, b?: string, c?: string) => {
    // a b/c  |  a.b/c (1.1/2)  |  b/c
    let v = 0;
    if (b && c) v = Number(a || 0) + Number(b) / Number(c);
    else v = Number(a);
    return String(Math.round(v * 1000) / 1000);
  };
  let m: RegExpExecArray | null;
  const reFrac = /(?:(?<!\d)(\d{1,2})[\s.\-]+)?(\d+)\/(\d+)/g;
  while ((m = reFrac.exec(s))) r.pol.add(frac(m[1] || "0", m[2], m[3]));
  const sSemFrac = s.replace(reFrac, " ");
  const reInt = /(\d+(?:[.,]\d+)?)\s*(?:''|"|pol\b|polegadas?\b|bsp\b|npt\b)/g;
  while ((m = reInt.exec(sSemFrac))) r.pol.add(frac(m[1].replace(",", ".")));
  const sSemNxM = s.replace(/\b\d+\s*x\s*\d+\s*(cm|mm)?\b/g, " ");
  const reMm = /(\d+(?:[.,]\d+)?)\s*(mm|cm)\b/g;
  while ((m = reMm.exec(sSemNxM))) { const n = Number(m[1].replace(",", ".")) * (m[2] === "cm" ? 10 : 1); r.mm.add(String(Math.round(n * 10) / 10)); }
  const reM = /(\d+(?:[.,]\d+)?)\s*(?:m|metros?|mts?)\b/g;
  while ((m = reM.exec(sSemNxM))) r.mm.add(String(Math.round(Number(m[1].replace(",", ".")) * 1000 * 10) / 10));
  const reG = /(\d{2,3})\s*(?:°|º|graus?\b)/g;
  while ((m = reG.exec(s))) r.graus.add(m[1]);
  const reX = /\b(\d+)\s*x\s*(\d+)(?=\b|cm|mm)/g;
  while ((m = reX.exec(s))) r.nxm.add(`${m[1]}x${m[2]}`);
  return r;
}


// ---------- famílias por palavra-chave (tipo de peça, material, ligação, linha) ----------
const semAcento = (t: unknown) => " " + String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  // nomes do catálogo começam com o nome genérico da categoria do ML
  .replace(/luvas? de conexao hidraulica/g, " ").replace(/conexao hidraulica/g, " ") + " ";

const TIPOS: Array<[string, RegExp]> = [
  ["cotovelo/joelho", /\b(cotovelos?|joelhos?)\b/], ["te", /\b(te|tes|tee|tees)\b/], ["curva", /\bcurvas?\b/],
  ["luva", /\bluvas?\b/], ["niple", /\bniples?\b/], ["uniao", /\buni(ao|oes)\b/], ["bucha", /\bbuchas?\b/],
  ["reducao", /\bredu(cao|coes)\b/], ["registro", /\bregistros?\b/], ["valvula", /\bvalvulas?\b/],
  ["tubo/cano", /\b(tubos?|canos?)\b/], ["tampao/plug/cap", /\b(tampao|tampoes|plugs?|caps?)\b/], ["tampa", /\btampas?\b/],
  ["adaptador", /\badaptador(es)?\b/], ["flange", /\bflanges?\b/], ["juncao", /\bjun(cao|coes)\b/], ["sifao", /\bsifo?(ao|oes)\b/],
  ["ralo", /\bralos?\b/], ["caixa", /\bcaixas? (sifonada|d.agua|de gordura|de inspecao)\b/], ["boia", /\bboias?\b/],
  ["torneira", /\btorneiras?\b/], ["misturador", /\bmisturador(es)?\b/], ["reparo", /\breparos?\b/], ["engate", /\bengates?\b/],
  ["abracadeira", /\babracadeiras?\b/], ["prego", /\bpregos?\b/], ["parafuso", /\bparafusos?\b/], ["alicate", /\balicates?\b/],
  ["chave", /\bchaves?\b/], ["resistencia", /\bresistencias?\b/], ["disjuntor", /\bdisjuntor(es)?\b/],
  ["filtro/refil", /\b(filtros?|refil|refis)\b/], ["sifonagem/grelha", /\b(sifonagem|grelhas?|porta.grelha)\b/],
  ["mangueira", /\bmangueiras?\b/], ["corda", /\bcordas?\b/], ["fita", /\bfitas?\b/], ["cola/adesivo", /\b(cola|adesivo)\b/],
];
const MATERIAIS: Array<[string, RegExp]> = [
  ["pvc", /\bpvc\b/], ["ppr", /\bppr\b/], ["cpvc", /\bcpvc\b/], ["pead/polietileno", /\b(pead|polietileno)\b/],
  ["ferro/galvanizado", /\b(galvanizad[oa]s?|ferro maleavel|ferro fundido)\b/], ["latao/bronze", /\b(latao|bronze)\b/],
  ["inox", /\binox(idavel)?\b/], ["cobre", /\bcobre\b/], ["nylon", /\bn[yi]lon\b/], ["sisal", /\bsisal\b/],
];
const LIGACAO: Array<[string, RegExp]> = [
  ["rosca", /\b(rosca|roscavel|roscado|bsp|npt)\b/], ["soldavel", /\b(soldavel|solda|soldar)\b/],
];
const TIERS: Array<[string, RegExp]> = [
  ["master", /\bmaster\b/], ["basic", /\b(basic|basico)\b/], ["standard", /\b(standard|padrao)\b/],
  ["premium", /\bpremium\b/], ["profissional", /\b(profissional|pro)\b/], ["plus", /\bplus\b/], ["luxo", /\bluxo\b/],
];
const ROSCA: Array<[string, RegExp]> = [["bsp", /\bbsp\b/], ["npt", /\bnpt\b/]];
const LINHA: Array<[string, RegExp]> = [["esgoto", /\besgoto\b/], ["agua fria", /\bagua fria\b/], ["agua quente", /\bagua quente\b/]];

function achar(t: string, lista: Array<[string, RegExp]>): Set<string> {
  const r = new Set<string>();
  for (const [nome, re] of lista) if (re.test(t)) r.add(nome);
  return r;
}
function macho(t: string): Set<string> {
  const r = new Set<string>();
  if (/\bm\s*\/\s*f\b|\bmacho\s*(e|x|\/)\s*femea\b/.test(t)) { r.add("macho"); r.add("femea"); return r; }
  if (/\bmacho\b/.test(t)) r.add("macho");
  if (/\bfemea\b/.test(t)) r.add("femea");
  return r;
}
function voltsWatts(t: string): { v: Set<string>; w: Set<string> } {
  const v = new Set<string>(), w = new Set<string>();
  let m: RegExpExecArray | null;
  const rv = /\b(110|115|120|127|220|230|240|380)\s*v\b/g;
  while ((m = rv.exec(t))) v.add(m[1] === "115" || m[1] === "120" ? "127" : m[1] === "230" || m[1] === "240" ? "220" : m[1]);
  if (/\bbivolt\b/.test(t)) v.add("bivolt");
  const rw = /\b(\d+(?:[.,]\d+)?)\s*(kw|w)\b/g;
  while ((m = rw.exec(t))) w.add(String(Math.round(Number(m[1].replace(",", ".")) * (m[2] === "kw" ? 1000 : 1))));
  return { v, w };
}

const CRITICOS = [
  "UNITS_PER_PACK", "SALE_FORMAT", "PACKAGE_QUANTITY", "VOLTAGE", "MAX_SUPPORTED_VOLTAGE", "POWER",
  "DIAMETER", "NOMINAL_DIAMETER", "LENGTH", "WIDTH", "HEIGHT", "CAPACITY", "SIZE", "THREAD_SIZE",
  "GAUGE", "COLOR", "MAIN_COLOR", "PRESSURE", "FLOW_RATE",
];
const FRACOS = ["MATERIAL", "HEAD_MATERIAL", "HANDLE_MATERIALS", "LINE", "FINISH", "SHAPE"];

export function attrMap(list: Attr[] | undefined): Record<string, string> {
  const m: Record<string, string> = {};
  for (const a of list || []) {
    const v = a?.value_name ?? a?.value;
    if (a?.id && v != null && v !== "") m[a.id] = String(v);
  }
  return m;
}

function iguaisValor(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true;
  const ma = medida(a), mb = medida(b);
  if (ma && mb && ma.t && ma.t === mb.t) return Math.abs(ma.n - mb.n) <= Math.max(1, 0.03 * Math.max(ma.n, mb.n));
  const na = nums(a), nb = nums(b);
  if (na.length && nb.length) return na.length === nb.length && na.every((x, i) => Math.abs(x - nb[i]) < 1e-9);
  return false;
}

export interface Comparacao {
  veredito: Veredito;
  motivos: string[];
  conflitos: string[];
  avisos: string[];
}

export function comparar(
  item: { title?: string; attributes?: Attr[] },
  produto: { name?: string; attributes?: Attr[] },
  opts: { achadoPeloGtin?: boolean; precoNosso?: number; precoCatalogo?: number } = {}
): Comparacao {
  const A = attrMap(item.attributes), B = attrMap(produto.attributes);
  const motivos: string[] = [], conflitos: string[] = [], avisos: string[] = [];

  const gA = gtinNorm(A.GTIN), gB = gtinNorm(B.GTIN);
  const gtinIgual = (!!gA && !!gB && gA === gB) || (!!gA && !gB && !!opts.achadoPeloGtin);
  if (gtinIgual && !gB) motivos.push(`o ML achou este produto pelo nosso código de barras (${A.GTIN})`);
  else if (gA && gB) {
    if (gtinIgual) motivos.push(`código de barras igual (${A.GTIN})`);
    else conflitos.push(`GTIN: ${A.GTIN} x ${B.GTIN}`);
  } else avisos.push("código de barras ausente em um dos lados");

  let marcaOk: boolean | null = null;
  const bA = norm(A.BRAND), bB = norm(B.BRAND);
  if (bA && bB) {
    marcaOk = bA === bB || bA.includes(bB) || bB.includes(bA) || norm(produto.name).includes(bA) || norm(item.title).includes(bB);
    if (marcaOk) motivos.push(`marca igual (${A.BRAND})`);
    else conflitos.push(`MARCA: ${A.BRAND} x ${B.BRAND}`);
  }

  const cods = (t: unknown) => new Set(String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[\s,;()/]+/)
    .map((w) => w.replace(/[^a-z0-9]/g, "")).filter((w) => w.length >= 4 && /\d/.test(w) && !/^\d+(mm|cm|kg|ml|w|kw|v|l|m)$/.test(w) && !/^\d{1,3}(x\d+)+$/.test(w))
    .map((w) => (/^\d+$/.test(w) ? w.replace(/^0+/, "") : w)).filter((w) => w.length >= 4));
  const cA = cods(`${item.title} ${A.MODEL ?? ""}`), cB = cods(`${produto.name} ${B.MODEL ?? ""}`);
  const codigoIgual = [...cA].find((x) => cB.has(x));
  // Medidas só dos atributos (largura/altura/comprimento do produto x da embalagem) não valem quando o código do modelo é o mesmo.
  const DIMS = ["WIDTH", "HEIGHT", "LENGTH", "DIAMETER", "NOMINAL_DIAMETER", "SIZE"];

  let modeloOk: boolean | null = null;
  const pareceMedida = (x: unknown) => /\d\s*(mm|cm|m|w|kw|v|l|kg|g|pol)\b/i.test(String(x ?? ""));
  const mA = pareceMedida(A.MODEL) ? "" : norm(A.MODEL), mB = pareceMedida(B.MODEL) ? "" : norm(B.MODEL);
  if (codigoIgual) { modeloOk = true; motivos.push(`código do modelo igual (${codigoIgual})`); }
  else if (mA && mB) {
    // Modelo só conta como prova se for um código (tem número). "Niple Duplo Galvanizado" não prova nada.
    if (mA === mB && /\d/.test(mA)) { modeloOk = true; motivos.push(`modelo igual (${A.MODEL})`); }
    else if (mA === mB) avisos.push(`modelo é só o nome genérico (${A.MODEL}) — não prova que é o mesmo`);
    else if (mA.includes(mB) || mB.includes(mA)) avisos.push(`modelo parecido, não idêntico (${A.MODEL} x ${B.MODEL})`);
    else if (/\d/.test(mA) && /\d/.test(mB)) { modeloOk = false; conflitos.push(`MODELO: ${A.MODEL} x ${B.MODEL}`); }
    else avisos.push(`modelo escrito diferente (${A.MODEL} x ${B.MODEL})`);
  }

  // Quantidade: o mesmo código de base pode ser unidade num lado e kit no outro.
  // O título manda: "Kit 10" no título vale mais que o atributo.
  const qtd = (titulo: unknown, a: Record<string, string>) => {
    const t = quantidade(titulo), at = Number(a.UNITS_PER_PACK) || null;
    return t && t > 1 ? t : at || t;
  };
  const qA = qtd(item.title, A);
  const qB = qtd(produto.name, B);
  if (qA && qB && qA !== qB) conflitos.push(`QUANTIDADE: ${qA} x ${qB}`);
  else if ((qA && qA > 1 && !qB) || (qB && qB > 1 && !qA))
    avisos.push(`quantidade só aparece de um lado (${qA ?? "?"} x ${qB ?? "?"}) — pode ser unidade x kit`);
  else if (qA && qB) motivos.push(`mesma quantidade (${qA})`);

  for (const id of CRITICOS) {
    if (id === "UNITS_PER_PACK") continue;
    if (A[id] && B[id] && !iguaisValor(A[id], B[id])) {
      if (codigoIgual && DIMS.includes(id)) avisos.push(`${id} diferente nos dados (${A[id]} x ${B[id]}), mas o código do modelo é o mesmo`);
      else conflitos.push(`${id}: ${A[id]} x ${B[id]}`);
    }
  }
  // Medidas do texto: bitola, mm, graus, NxM (ex.: 3/4 x 1 polegada; 90° x 45°).
  const txt = (t: unknown, a: Record<string, string>) => [t, ...["DIAMETER", "NOMINAL_DIAMETER", "THREAD_SIZE", "SIZE", "ANGLE", "MODEL", "TAPE_LENGTH", "TAPE_WIDTH"].filter((k) => !(codigoIgual && DIMS.includes(k))).map((k) => a[k])].join(" ");
  const MA = medidasTexto(txt(item.title, A)), MB = medidasTexto(txt(produto.name, B));
  const nomes: Record<string, string> = { pol: "BITOLA (pol)", mm: "MEDIDA (mm)", graus: "ÂNGULO", nxm: "MEDIDA NxM" };
  for (const k of Object.keys(MA)) {
    const a = [...MA[k]].sort(), b = [...MB[k]].sort();
    if (a.length && b.length) {
      const contido = a.every((x) => b.includes(x)) || b.every((x) => a.includes(x));
      if (a.join() === b.join()) motivos.push(`${nomes[k]} igual (${a.join(", ")})`);
      else if (contido) avisos.push(`${nomes[k]}: um lado tem mais valores (${a.join(", ")} x ${b.join(", ")})`);
      else conflitos.push(`${nomes[k]}: ${a.join(", ")} x ${b.join(", ")}`);
    } else if (a.length || b.length) avisos.push(`${nomes[k]} só aparece de um lado (${a.join(", ") || "?"} x ${b.join(", ") || "?"})`);
  }

  // Medida sem unidade no outro lado ("... Profissional 27 Fertak" x "29mm"): se um lado tem mm e o outro só um número
  // solto de 2 dígitos diferente, é medida diferente.
  const solto = (t: unknown) => [...semAcento(t).replace(/\b\d+\s*x\s*\d+(\s*x\s*\d+)?\b/g, " ").matchAll(/(?<![\w.,/])(\d{2})(?![\w.,/])/g)].map((m) => m[1]);
  for (const [lado, M, outroTxt] of [["nosso", MA, produto.name], ["catálogo", MB, item.title]] as Array<[string, Record<string, Set<string>>, unknown]>) {
    const outroM = lado === "nosso" ? MB : MA;
    if (M.mm.size && !outroM.mm.size) {
      const soltos = solto(outroTxt);
      if (soltos.length === 1 && ![...M.mm].some((x) => Number(x) === Number(soltos[0]))) conflitos.push(`MEDIDA (mm): ${[...M.mm].join(", ")} x ${soltos[0]} (sem unidade)`);
    }
  }

  // Tipo de peça, material, ligação, rosca, macho/fêmea, linha, voltagem e potência (título + dados).
  const texto = (t: unknown, a: Record<string, string>) =>
    semAcento([t, a.MATERIAL, a.CONNECTION_TYPE, a.THREAD_TYPE, a.CONNECTOR_TYPE, a.VOLTAGE, a.POWER, a.LINE].filter(Boolean).join(" "));
  const tA = texto(item.title, A), tB = texto(produto.name, B);
  const grupo = (rotulo: string, a: Set<string>, b: Set<string>, sozinhoEhDuvida = false) => {
    if (a.size && b.size) {
      if ([...a].some((x) => b.has(x))) motivos.push(`${rotulo} igual (${[...a].join("/")})`);
      else conflitos.push(`${rotulo}: ${[...a].join("/")} x ${[...b].join("/")}`);
    } else if (sozinhoEhDuvida && (a.size || b.size)) avisos.push(`${rotulo} só aparece de um lado (${[...a].join("/") || "?"} x ${[...b].join("/") || "?"})`);
  };
  grupo("TIPO DE PEÇA", achar(tA, TIPOS), achar(tB, TIPOS));
  grupo("MATERIAL (família)", achar(tA, MATERIAIS), achar(tB, MATERIAIS));
  grupo("LIGAÇÃO", achar(tA, LIGACAO), achar(tB, LIGACAO));
  grupo("ROSCA", achar(tA, ROSCA), achar(tB, ROSCA));
  grupo("LINHA", achar(tA, LINHA), achar(tB, LINHA));
  const mfA = macho(tA), mfB = macho(tB);
  if (mfA.size && mfB.size && [...mfA].sort().join() !== [...mfB].sort().join()) conflitos.push(`MACHO/FÊMEA: ${[...mfA].join("/")} x ${[...mfB].join("/")}`);
  const vwA = voltsWatts(tA), vwB = voltsWatts(tB);
  if (vwA.v.size && vwB.v.size && ![...vwA.v].some((x) => vwB.v.has(x))) conflitos.push(`VOLTAGEM: ${[...vwA.v].join("/")} x ${[...vwB.v].join("/")}`);
  else if ((vwA.v.size && !vwB.v.size) || (vwB.v.size && !vwA.v.size)) avisos.push(`VOLTAGEM só aparece de um lado (${[...vwA.v].join("/") || "?"} x ${[...vwB.v].join("/") || "?"})`);
  if (vwA.w.size && vwB.w.size && ![...vwA.w].some((x) => vwB.w.has(x))) conflitos.push(`POTÊNCIA: ${[...vwA.w].join("/")}W x ${[...vwB.w].join("/")}W`);

  // Preço muito diferente do catálogo quase sempre é kit x unidade.
  if (opts.precoNosso && opts.precoCatalogo) {
    const r = opts.precoNosso / opts.precoCatalogo;
    if (r > 2.5 || r < 0.4) avisos.push(`PREÇO muito diferente: nosso R$ ${opts.precoNosso} x catálogo R$ ${opts.precoCatalogo} — pode ser kit x unidade`);
  }

  // Linha/série diferente (Master x Basic, Standard x Premium...) = produto diferente.
  const nl = (x: string) => norm(x);
  if (A.LINE && B.LINE && nl(A.LINE) !== nl(B.LINE) && !nl(A.LINE).includes(nl(B.LINE)) && !nl(B.LINE).includes(nl(A.LINE)))
    avisos.push(`LINE escrito diferente: ${A.LINE} x ${B.LINE}`);
  const tierA = achar(semAcento(item.title), TIERS), tierB = achar(semAcento(produto.name), TIERS);
  if (tierA.size && tierB.size && ![...tierA].some((x) => tierB.has(x)))
    conflitos.push(`LINHA/SÉRIE: ${[...tierA].join("/")} x ${[...tierB].join("/")}`);

  for (const id of FRACOS) {
    if (id === "LINE") continue;
    if (A[id] && B[id] && !iguaisValor(A[id], B[id])) avisos.push(`${id} escrito diferente: ${A[id]} x ${B[id]}`);
  }

  const qtdDuvida = avisos.some((a) => a.startsWith("quantidade só aparece") || a.includes("só aparece de um lado (") || a.startsWith("PREÇO muito diferente"));
  // Qualquer conflito mensurável = "diferente" na hora. Exceções (texto, não medida): só cor, ou, com o MESMO
  // código de barras nos dois lados, só cor e/ou código de modelo escrito diferente (o código de barras prova).
  const soTexto = conflitos.every((c) => /^(COLOR|MAIN_COLOR):/.test(c) || (gtinIgual && !!gB && /^MODELO:/.test(c)));
  let veredito: Veredito;
  if (conflitos.length) {
    veredito = soTexto && gtinIgual && marcaOk !== false ? "incerto" : "diferente";
  } else if (qtdDuvida) {
    veredito = "incerto";
  } else if (gtinIgual && marcaOk !== false) {
    veredito = "mesmo";
  } else if (marcaOk === true && modeloOk === true) {
    veredito = "mesmo";
  } else {
    veredito = "incerto";
  }
  return { veredito, motivos, conflitos, avisos };
}
