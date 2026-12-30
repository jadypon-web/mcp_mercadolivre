import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import jpeg from "jpeg-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const casa = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ml-"));
  fs.mkdirSync(path.join(d, ".mcp-mercadolivre"));
  fs.mkdirSync(path.join(d, "Fotos d produtos"));
  fs.writeFileSync(path.join(d, ".mcp-mercadolivre", "tokens.json"), JSON.stringify({ access_token: "a", refresh_token: "b", expires_at: Date.now() + 9e8 }));
  fs.writeFileSync(path.join(d, "f.jpg"), jpeg.encode({ width: 600, height: 600, data: Buffer.alloc(600 * 600 * 4, 90) }, 80).data);
  return d;
};
async function abrir(env = {}, d = casa()) {
  const log = path.join(d, "log"); fs.writeFileSync(log, "");
  const c = new Client({ name: "t", version: "1" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: ["--import", pathToFileURL(path.join(raiz, "test/mock.mjs")).href, path.join(raiz, "extension/server/index.mjs")], stderr: "ignore",
    env: { PATH: process.env.PATH, HOME: d, USERPROFILE: d, ML_HOME_STORAGE: "1", GEMINI_CHAVE_GRATIS: "gratis1234", GEMINI_INTERVALO_MS: "0", MOCK_LOG: log, MOCK_JPG: path.join(d, "f.jpg"), ...env } }));
  const usar = async (name, args = {}) => {
    const r = await c.callTool({ name, arguments: args }, undefined, { timeout: 110000 });
    const t = r.content[0].text; let v; try { v = JSON.parse(t); } catch { v = t; }
    return r.isError ? { ERRO: t } : v;
  };
  return { c, d, usar, log: () => fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((x) => JSON.parse(x)) };
}
const PROD = { nome: "Registro Esfera Soldável 25mm Krona", marca: "Krona", fornecedor: "eletroleste", referencia: "450890", custo: 20 };
const completa = { ncm: "84818095", cest: "1007900" };

process.env.HOME = casa(); process.env.ML_HOME_STORAGE = "1"; process.env.GEMINI_CHAVE_GRATIS = "k";
const { mesmoProdutoExato, eanLimpo } = await import("../dist/exato.js");
const G = await import("../dist/gemini.js");
const { tituloAte60 } = await import("../dist/lote.js");

test("produto exato: medida, voltagem, kit e código", () => {
  const nos = { nome: "Joelho 90 Soldavel 1/2 Krona", marca: "Krona" };
  const cat = (name, extra = []) => ({ name, attributes: [{ id: "BRAND", value_name: "Krona" }, ...extra] });
  assert.equal(mesmoProdutoExato(nos, cat("Joelho 90 Soldavel 1/2 Krona")), true);
  assert.equal(mesmoProdutoExato(nos, cat("Joelho 90 Soldavel 3/4 Krona")), false);
  assert.equal(mesmoProdutoExato(nos, cat("Kit 10 Joelho 90 Soldavel 1/2 Krona")), false);
  assert.equal(mesmoProdutoExato({ nome: "Tubo Soldavel 25mm Krona", marca: "Krona" }, cat("Tubo Soldavel 250mm Krona")), false);
  assert.equal(mesmoProdutoExato({ nome: "Ducha Eletronica Top 220V Lorenzetti", marca: "Lorenzetti" }, { name: "Ducha Eletronica Top 127V Lorenzetti", attributes: [] }), false);
  assert.equal(mesmoProdutoExato({ nome: "Guarda Sol 1,80m Fashion Mor 3545", marca: "Mor", modelo: "3545" }, { name: "Guarda Sol Nylon 1,80m Fashion Mor 3545", attributes: [] }), true);
  assert.equal(eanLimpo("07891000315507"), "7891000315507");
  assert.equal(eanLimpo("7891000315508"), undefined);
});

test("limite de 3 não zera quando o nome muda", () => {
  assert.equal(G.mesmoNome("Registro Esfera 3/4 Docol", "docol registro esfera 3/4 EAN codigo de barras 450890"), true);
  assert.equal(G.mesmoNome("Registro Esfera 3/4 Docol", "Registro Esfera 1/2 Docol"), false);
  assert.deepEqual(["Chave Fenda 5mm Fertak", "chave de fenda fertak 5 mm ean", "Fertak Chave Fenda 5mm ficha tecnica", "Chave Fenda 5mm Fertak NCM"].map(G.usarTentativa), [true, true, true, false]);
  assert.equal(G.usarTentativa("Chave Fenda 6mm Fertak"), true);
});

test("429 do minuto x do dia; título", () => {
  assert.equal(G.esperaDoMinuto(429, { details: [{ quotaId: "X-PerDay" }, { retryDelay: "30s" }] }), undefined);
  assert.equal(G.esperaDoMinuto(429, { details: [{ quotaId: "X-PerMinute" }, { retryDelay: "7s" }] }), 7500);
  const t = tituloAte60("Joelho Noventa Graus Galvanizado Rosca Bsp Femea Segurimax Hidraulica", 10);
  assert.ok(t.startsWith("Kit 10 ") && t.length <= 60 && !t.endsWith("Hidrau"), t);
});

test("lote do início ao fim, sem repetir SKU nem anúncio", async () => {
  const s = await abrir();
  const l = await s.usar("preparar_lote", { produtos: [PROD, PROD] });
  assert.equal(l.total, 1);
  const x = l.novos[0];
  assert.match(x.ean, /^7891000315507/); // o do catálogo certo, não o do 250mm nem o do kit
  assert.ok(x.titulo.length <= 60);
  const l2 = await s.usar("preparar_lote", { produtos: [PROD] });
  assert.equal(l2.novos[0].sku, x.sku);
  await s.usar("salvar_ficha_produto", { sku: x.sku, modelo: "ESF25", ...completa });
  const p = await s.usar("publicar_lote", { skus: [x.sku] });
  assert.ok(p.novos[0].id, JSON.stringify(p));
  assert.equal(p.novos[0].atacado, "2 faixas");
  const id = p.novos[0].id;
  assert.equal((await s.usar("publicar_lote", { skus: [x.sku] })).novos[0].ok, "já estava publicado");
  assert.match((await s.usar("create_item", { ficha: x.sku, category_id: "MLB99", price: 50, available_quantity: 1 })).ERRO, /já tem anúncio/);
  assert.equal((await s.usar("preparar_lote", { produtos: [PROD] })).novos[0].JA_ANUNCIADO, id);
  assert.equal(s.log().filter((r) => r.m === "POST" && r.p === "/items").length, 1);
  // recém-publicado pode ser ajustado; antigo não
  assert.ok((await s.usar("update_item", { item_id: id, price: 60 })).applied);
  assert.match((await s.usar("update_item", { item_id: "MLB1", price: 60 })).ERRO, /sim/);
  assert.match((await s.usar("set_wholesale_prices", { item_id: "MLB1", tiers: [] })).ERRO, /sim/);
  assert.ok((await s.usar("reparar_editar", { item_id: "MLB1", campos: { title: "x" } })).recusado);
  assert.ok((await s.usar("update_item", { item_id: "MLB1", available_quantity: 3 })).applied);
  assert.ok((await s.usar("update_item", { item_id: "MLB1", price: 60, aprovado_pelo_dono: true })).applied);
  assert.equal((await s.usar("update_item_status", { item_id: "MLB1", action: "pause" })).status, "paused");
  assert.equal((await s.usar("get_my_items", {})).items.length, 5);
  // sem tempo máximo = pode travar para sempre
  assert.deepEqual(s.log().filter((r) => r.SEM_TIMEOUT), []);
  // nunca a pesquisa paga do Google
  assert.ok(s.log().filter((r) => r.h?.startsWith("generative")).every((r) => !r.body.tools));
  const id2 = l.lote; await s.c.close();
  const s2 = await abrir({}, s.d); // Claude reiniciado: o lote continua lá
  assert.equal((await s2.usar("status_lote", { lote: id2 })).novos.length, 1);
  await s2.c.close();
});

test("sem EAN real não publica; pesquisa para no limite", async () => {
  const s = await abrir({ SEM_EXATO: "1" });
  const x = (await s.usar("preparar_lote", { produtos: [PROD] })).novos[0];
  assert.equal(x.ean, undefined);
  await s.usar("salvar_ficha_produto", { sku: x.sku, modelo: "E", peso_g: 90, altura_cm: 5, largura_cm: 6, comprimento_cm: 9, ...completa });
  assert.match((await s.usar("publicar_lote", { skus: [x.sku] })).novos[0].PENDENTE, /EAN/);
  assert.match((await s.usar("create_item", { ficha: x.sku, category_id: "MLB99", price: 50, available_quantity: 1 })).ERRO, /EAN/);
  assert.match((await s.usar("salvar_ficha_produto", { sku: x.sku, gtin: "7891000315508" })).ERRO, /inválido/);
  let r; for (let i = 0; i < 6; i++) r = await s.usar("pesquisar_dados_produto", { produto: `Registro Esfera Soldável 25mm Krona ${["ean", "ncm", "peso", "ficha técnica", "medidas", "gtin"][i]}` });
  assert.ok(r.parar_e_avisar);
  assert.ok(s.log().filter((q) => q.h?.startsWith("generative")).length <= 6);
  assert.equal(s.log().filter((q) => q.m === "POST" && q.p === "/items").length, 0);
  await s.c.close();
});

test("sem frete conhecido acima de R$ 79 não publica; atacado que some é avisado", async () => {
  const s = await abrir({ SEM_FRETE: "1" });
  const x = (await s.usar("preparar_lote", { produtos: [{ ...PROD, custo: 100 }] })).novos[0];
  await s.usar("salvar_ficha_produto", { sku: x.sku, modelo: "E", ...completa });
  assert.match((await s.usar("publicar_lote", { skus: [x.sku] })).novos[0].PENDENTE, /envio/);
  await s.c.close();
  const t = await abrir({ ATACADO_SOME: "1" });
  const y = (await t.usar("preparar_lote", { produtos: [PROD] })).novos[0];
  await t.usar("salvar_ficha_produto", { sku: y.sku, modelo: "E", ...completa });
  assert.equal((await t.usar("publicar_lote", { skus: [y.sku] })).novos[0].atacado, "FALHOU");
  await t.c.close();
});

test("cota do dia, limite do minuto e chave paga", async () => {
  const a = await abrir({ GEM: "dia", SEM_EXATO: "1" });
  const r = await a.usar("pesquisar_dados_produto", { produto: "Registro Esfera Soldável 25mm Krona" });
  assert.match(r.proximo_passo, /gemini.google.com/);
  const n = a.log().filter((q) => q.h?.startsWith("generative")).length;
  await a.usar("pesquisar_dados_produto", { produto: "Torneira Jardim Docol" });
  assert.equal(a.log().filter((q) => q.h?.startsWith("generative")).length, n);
  await a.c.close();
  const b = await abrir({ GEM: "minuto", SEM_EXATO: "1" });
  assert.ok(!(await b.usar("pesquisar_dados_produto", { produto: "Registro Esfera Soldável 25mm Krona" })).gemini_aviso);
  await b.c.close();
  const d = casa(); fs.writeFileSync(path.join(d, ".mcp-mercadolivre", "gemini.key"), "gratis1234");
  const c = await abrir({ SEM_EXATO: "1" }, d);
  assert.match((await c.usar("perguntar_gemini", { produto: "Torneira Docol", pergunta: "qual o material dela?" })).gemini_aviso, /faturamento/);
  assert.equal(c.log().filter((q) => q.h?.startsWith("generative")).length, 0);
  await c.c.close();
});

test("preço: o lucro pedido sempre sobra", async () => {
  const s = await abrir();
  const embalagem = { height_cm: 20, width_cm: 20, length_cm: 30, weight_g: 2000 };
  for (let custo = 2; custo <= 90; custo += 1.7) {
    const r = await s.usar("calcular_preco", { custo, category_id: "MLB99", embalagem });
    const quer = r.preco >= 60 ? r.preco * 0.1 : 5;
    assert.ok(r.lucro >= quer - 0.03 && r.lucro < quer + 9, `custo ${custo}: preço ${r.preco} lucro ${r.lucro} queria ${quer}`);
  }
  await s.c.close();
});

test("estoque no fornecedor: pausa só o que virou encomenda, na referência certa", async () => {
  const s = await abrir();
  for (const r of ["100", "200", "300"]) await s.usar("salvar_ficha_produto", { sku: r + "00", titulo: "P" + r, fornecedor: "Casa Mimosa", codigo_fornecedor: r, anuncio_id: "MLB7" + r });
  assert.deepEqual((await s.usar("conferir_estoque_fornecedor", {})).novos.find((x) => x.sku === "20000").SEM_ESTOQUE, ["MLB7200"]);
  assert.equal(s.log().filter((q) => q.m === "PUT").length, 0);
  const r = await s.usar("conferir_estoque_fornecedor", { pausar: true });
  assert.equal(r.ok_sem_mostrar, 1);
  assert.deepEqual(r.novos.find((x) => x.sku === "20000").pausados, ["MLB7200"]);
  assert.ok(r.novos.find((x) => x.sku === "30000").NAO_CONFIRMADO);
  assert.deepEqual(s.log().filter((q) => q.m === "PUT").map((q) => q.p), ["/items/MLB7200"]);
  await s.c.close();
});
