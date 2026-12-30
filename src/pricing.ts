import { config } from "./config.js";
import { meliGet, itensEmLote, meuUsuario } from "./meli-client.js";

// Cálculo do preço de venda pela API, sem abrir o site:
//   Você recebe = preço − tarifa do ML (porcentagem + taxa fixa, que depende
//                 do tipo de logística) − frete pago pelo vendedor
//   Lucro       = Você recebe − custo − 6% de nota − R$ 3 do Flex
// O preço é achado por aproximação (a tarifa e o frete mudam com o preço).

const NF = Number(process.env.ML_NF_PERCENT ?? 6) / 100;
const FLEX_COST = Number(process.env.ML_FLEX_COST ?? 3);
const FREE_SHIPPING_MIN = Number(process.env.ML_FREE_SHIPPING_MIN ?? 79);

export interface Embalagem {
  height_cm: number;
  width_cm: number;
  length_cm: number;
  weight_g: number;
}

export interface Lucro {
  reais?: number;
  percent_custo?: number;
  percent_venda?: number;
}

interface FeeInfo {
  total: number;
  percent: number;
  fixed: number;
}

const userId = meuUsuario;

// Tipo de logística mais usado nos anúncios do vendedor (fora o Full), para a
// taxa fixa sair igual à da tela. ML_LOGISTIC_TYPE força um valor.
let logisticCache: string | undefined;
export async function sellerLogisticType(): Promise<string> {
  if (process.env.ML_LOGISTIC_TYPE) return process.env.ML_LOGISTIC_TYPE;
  if (logisticCache) return logisticCache;
  try {
    const uid = await userId();
    const s = await meliGet<{ results?: string[] }>(`/users/${uid}/items/search`, {
      status: "active",
      limit: 20,
    });
    const ids = (s.results ?? []).slice(0, 20);
    if (ids.length) {
      const items = await itensEmLote(ids);
      const count = new Map<string, number>();
      for (const it of items) {
        const t = it.shipping?.logistic_type as string | undefined;
        if (t && t !== "fulfillment") count.set(t, (count.get(t) ?? 0) + 1);
      }
      logisticCache = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    }
  } catch {
    // fica no padrão
  }
  logisticCache ??= "drop_off";
  return logisticCache;
}

const feeCache = new Map<string, FeeInfo>();
async function fee(
  price: number,
  categoryId: string,
  listingType: string,
  logistic: string,
  weightG?: number
): Promise<FeeInfo> {
  const key = [price, categoryId, listingType, logistic, weightG].join("|");
  const hit = feeCache.get(key);
  if (hit) return hit;
  const data = await meliGet<unknown>(`/sites/${config.siteId}/listing_prices`, {
    price,
    category_id: categoryId,
    listing_type_id: listingType,
    currency_id: "BRL",
    logistic_type: logistic,
    shipping_modes: "me2",
    billable_weight: weightG ? Math.ceil(weightG) : undefined,
  });
  const list = (Array.isArray(data) ? data : [data]) as Array<Record<string, unknown>>;
  const o = list.find((x) => x?.listing_type_id === listingType) ?? list[0] ?? {};
  const d = (o.sale_fee_details ?? {}) as Record<string, number>;
  const total = Number(o.sale_fee_amount ?? d.gross_amount ?? 0);
  const percent = Number(d.percentage_fee ?? d.meli_percentage_fee ?? 0);
  const fixed = Number(d.fixed_fee ?? Math.max(0, total - (percent / 100) * price));
  const info = { total, percent, fixed };
  feeCache.set(key, info);
  return info;
}

// Custo de envio que o ML desconta do vendedor. Desde março/2026 ele é
// cobrado em TODA venda por Coleta/Agência/Full (por peso e faixa de preço),
// não só acima de R$ 79. Devolve null se a API não informar.
const shipCache = new Map<string, number | null>();
async function sellerShipping(
  price: number,
  pkg: Embalagem,
  listingType: string,
  logistic: string,
  categoryId: string
): Promise<number | null> {
  const key = [price, pkg.height_cm, pkg.width_cm, pkg.length_cm, pkg.weight_g, listingType, logistic].join("|");
  if (shipCache.has(key)) return shipCache.get(key)!;
  const uid = await userId();
  const dims = `${Math.ceil(pkg.height_cm)}x${Math.ceil(pkg.width_cm)}x${Math.ceil(pkg.length_cm)},${Math.ceil(pkg.weight_g)}`;
  const data = await meliGet<Record<string, unknown>>(`/users/${uid}/shipping_options/free`, {
    dimensions: dims,
    verbose: "true",
    item_price: price,
    listing_type_id: listingType,
    mode: "me2",
    condition: "new",
    logistic_type: logistic,
    free_shipping: price >= FREE_SHIPPING_MIN ? "true" : "false",
    category_id: categoryId,
  }).catch(() => ({}) as Record<string, unknown>);
  const cov = ((data.coverage as Record<string, Record<string, unknown>>)?.all_country ?? {}) as Record<
    string,
    unknown
  >;
  const raw = cov.list_cost ?? cov.cost ?? (data as Record<string, unknown>).cost;
  const value = raw === undefined || raw === null || Number.isNaN(Number(raw)) ? null : Number(raw);
  if (value !== null) shipCache.set(key, value); // falha passageira não fica guardada
  return value;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface Breakdown {
  preco: number;
  tarifa_percent: number;
  tarifa_total: number;
  taxa_fixa: number;
  frete_vendedor: number;
  frete_fonte: string;
  voce_recebe: number;
  nf: number;
  flex: number;
  custo: number;
  lucro: number;
}

async function breakdown(
  price: number,
  custo: number,
  categoryId: string,
  listingType: string,
  logistic: string,
  pkg: Embalagem | undefined,
  flex: boolean,
  freteManual?: number
): Promise<Breakdown> {
  const [f, api] = await Promise.all([
    fee(price, categoryId, listingType, logistic, pkg?.weight_g),
    freteManual === undefined && pkg ? sellerShipping(price, pkg, listingType, logistic, categoryId) : null,
  ]);
  let frete = 0;
  let fonte = "sem embalagem: não calculado";
  if (freteManual !== undefined) {
    frete = freteManual;
    fonte = "informado (tela do ML)";
  } else if (pkg) {
    if (api !== null && (api > 0 || price >= FREE_SHIPPING_MIN)) {
      frete = api;
      fonte = "API do ML";
    } else if (price < FREE_SHIPPING_MIN) {
      // A API não informou: usa a menor faixa oficial de 2026 (até 0,3 kg)
      // como piso e avisa para conferir na tela.
      frete = price < 19 ? 5.65 : price < 49 ? 6.55 : 7.75;
      fonte = "API não informou: piso da tabela de 2026, CONFERIR na tela";
    } else {
      fonte = "API não informou: CONFERIR na tela";
    }
  }
  const recebe = price - f.total - frete;
  const nf = price * NF;
  const flexCost = flex ? FLEX_COST : 0;
  return {
    preco: round2(price),
    tarifa_percent: f.percent,
    tarifa_total: round2(f.total),
    taxa_fixa: round2(f.fixed),
    frete_vendedor: round2(frete),
    frete_fonte: fonte,
    voce_recebe: round2(recebe),
    nf: round2(nf),
    flex: flexCost,
    custo: round2(custo),
    lucro: round2(recebe - custo - nf - flexCost),
  };
}

// Regra padrão (produtos novos da Eletroleste): R$ 5 abaixo de R$ 60;
// 10% do preço de venda acima disso.
function targetProfit(price: number, custo: number, l: Lucro): number {
  if (l.reais !== undefined) return l.reais;
  if (l.percent_custo !== undefined) return (custo * l.percent_custo) / 100;
  if (l.percent_venda !== undefined) return (price * l.percent_venda) / 100;
  return price >= 60 ? price * 0.1 : 5;
}

export interface PriceInput {
  custo: number;
  category_id: string;
  listing_type_id?: string;
  lucro?: Lucro;
  embalagem?: Embalagem;
  flex?: boolean;
  atacado?: Array<{ min_quantity: number; discount_percent: number }>;
  preco?: number; // só conferir um preço já decidido
  frete_vendedor?: number; // valor lido na tela do ML (corrige a API)
}

export async function calcularPreco(input: PriceInput) {
  const listingType = input.listing_type_id ?? "gold_special";
  const flex = input.flex ?? true;
  const lucro = input.lucro ?? {};
  const logistic = await sellerLogisticType();
  const calc = (p: number) =>
    breakdown(p, input.custo, input.category_id, listingType, logistic, input.embalagem, flex, input.frete_vendedor);

  let price: number;
  if (input.preco !== undefined) {
    price = input.preco;
  } else {
    // Ponto de partida: só NF, Flex e uma tarifa típica.
    price = (input.custo + 5 + (flex ? FLEX_COST : 0)) / (1 - 0.14 - NF);
    for (let i = 0; i < 8; i++) {
      const b = await calc(price);
      const want = targetProfit(price, input.custo, lucro);
      const diff = want - b.lucro;
      if (Math.abs(diff) < 0.01) break;
      // cada R$ 1 a mais no preço vira (1 − tarifa% − NF) de lucro
      const step = diff / Math.max(0.5, 1 - b.tarifa_percent / 100 - NF);
      let next = price + step;
      // Na virada do frete grátis o lucro dá um salto: se o preço sem frete
      // ficaria logo acima de R$ 79, compara com o preço que já paga frete.
      if (price < FREE_SHIPPING_MIN && next >= FREE_SHIPPING_MIN && input.embalagem) {
        next = Math.max(next, FREE_SHIPPING_MIN);
      }
      price = next;
    }
    price = Math.ceil(price * 100) / 100;
    // As viradas (R$ 60 muda o lucro pedido, R$ 79 muda o frete) podiam deixar
    // o preço parado antes da hora, com lucro menor que o pedido. Confere e sobe.
    for (let i = 0; i < 12; i++) {
      const b = await calc(price);
      const falta = targetProfit(price, input.custo, lucro) - b.lucro;
      if (falta <= 0.02) break;
      price = Math.ceil((price + Math.max(0.01, falta / Math.max(0.5, 1 - b.tarifa_percent / 100 - NF - 0.1))) * 100) / 100;
    }
    // Logo acima de R$ 79 o frete é bem mais caro: se R$ 78,99 já dá o lucro, vende melhor.
    if (price >= FREE_SHIPPING_MIN) {
      const p = Math.round((FREE_SHIPPING_MIN - 0.01) * 100) / 100;
      const b = await calc(p);
      if (b.lucro + 0.02 >= targetProfit(p, input.custo, lucro)) price = p;
    }
  }
  const final = await calc(price);

  // Atacado: desconto por faixa, sem deixar o lucro da unidade cair abaixo
  // da metade do lucro normal (mínimo R$ 1). Reduz o desconto se precisar.
  const tiers = input.atacado ?? [
    { min_quantity: 3, discount_percent: 5 },
    { min_quantity: 6, discount_percent: 8 },
  ];
  const floor = Math.max(1, final.lucro / 2);
  const atacado: Array<{ min_quantity: number; discount_percent: number; preco: number; lucro_unidade: number }> = [];
  const removidas: string[] = [];
  let lastDiscount = 0;
  for (const t of [...tiers].sort((a, b) => a.min_quantity - b.min_quantity)) {
    let d = t.discount_percent;
    let b = await calc(Math.floor(price * (1 - d / 100) * 100) / 100);
    while (b.lucro < floor && d - 1 > lastDiscount) {
      d -= 1;
      b = await calc(Math.floor(price * (1 - d / 100) * 100) / 100);
    }
    if (b.lucro < floor || d <= lastDiscount) {
      removidas.push(`${t.min_quantity}+ (lucro ficaria R$ ${b.lucro.toFixed(2)})`);
      continue;
    }
    lastDiscount = d;
    atacado.push({ min_quantity: t.min_quantity, discount_percent: d, preco: b.preco, lucro_unidade: b.lucro });
  }

  return {
    ...final,
    tipo: listingType === "gold_pro" ? "Premium" : "Clássico",
    logistica: logistic,
    atacado,
    atacado_removido: removidas.length ? removidas : undefined,
    // sem o frete de verdade o lucro mostrado é falso: o publicar_lote não publica assim
    frete_desconhecido: final.frete_fonte.startsWith("sem embalagem") || (final.preco >= FREE_SHIPPING_MIN && final.frete_fonte.startsWith("API não informou")) || undefined,
    obs: input.embalagem || input.frete_vendedor !== undefined ? undefined : "Sem embalagem: custo de envio não calculado",
  };
}
