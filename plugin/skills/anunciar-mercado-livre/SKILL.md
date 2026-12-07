---
name: anunciar-mercado-livre
description: Criar, publicar, duplicar, corrigir ou completar anúncio da JadyponHidro no Mercado Livre pela API. Use quando pedirem: anunciar, publicar anúncio, criar anúncio, anunciar produto no ML, duplicar ou editar anúncio.
---

# Anunciar no Mercado Livre (JadyponHidro)

Sempre pelas ferramentas do servidor Mercado Livre (API), nunca pelo navegador, exceto a skill `completar-caracteristicas-atacado-ml` no fim. Anúncio completo de primeira, sem nada em branco. Respostas em português simples.

## Regras
- Produto passado = ordem de publicar o anúncio completo direto, sem prévia e sem perguntar "posso publicar". Dado faltando: pesquise (UpSeller, planilha NOVA ERA, fornecedor, ficha do modelo exato); só pare e liste tudo de uma vez se não achar em nenhuma fonte. Nunca invente custo, estoque, medida, marca, norma ou pressão.
- Anúncio JÁ EXISTENTE: peça autorização antes de mudar preço, título ou dados; completar o que está vazio pode fazer direto. Conte o que mudou em uma linha.
- Não anunciar: marca Tigre, caixas d'água, tanques e itens muito grandes (ME1). Nunca ligar ao catálogo (só com pedido).

## Padrões
- Tipo Clássico (`gold_special`); caixa d'água em Premium (`gold_pro`).
- Garantia: `warranty_type: "Garantia de fábrica"`, `warranty_time: "3 meses"`. Retirada: `local_pick_up: true`. Flex ligado (`flex: true`): some R$ 3 por venda no preço.
- Atacado sempre (`wholesale` ou `set_wholesale_prices`). Faixas conforme o lucro (já usou 3+ = 5% e 6+ = 8%); em todas sobra lucro. Se o ML avisar numa faixa, tire a faixa.
- Título: kit/caixa fechada começa pela quantidade total ("1500 Pregos 18x30 Caixa Fechada…", "Kit 10 Joelhos…"). Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax" (marca Segurimax, nunca "Sem marca"). Respeite `max_title_length`.
- Variações: um anúncio só, variação por medida; estoque exato da fonte; estoque 0 permanece.
- Descrição em texto puro: abertura "[Produto] – [medida] – [marca]"; parágrafo de uso; parágrafo de material/acabamento; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor". Sem emoji, sem promessa de norma/certificação.
- `seller_sku` = SKU do UpSeller. `package` sempre (altura, largura, comprimento em cm; peso em g do UpSeller; no ML os pesos vão em kg). Arredonde para cima e confira cm/m e kg/g.
- Fotos: pasta "Fotos d produtos" na Área de Trabalho do OneDrive. Use `photos_folder` com o SKU, ou `pictures` com os nomes dos arquivos se o usuário citar. Nunca baixe nem mande foto pelo chat. Primeira foto com o produto de pé.

## Preço
preço = (custo + lucro + custo fixo ML + envio) / (1 − tarifa% − 0,06). Tarifa de `get_listing_prices` (nunca de memória). Kit/caixa: custo unitário × quantidade. O envio que o ML desconta (hoje ~R$ 6,85 a 6,95 em produto leve abaixo de R$ 79) não vem de `get_listing_prices`: use o valor de um anúncio parecido de hoje como ponto de partida. Mostre tabela por variação: custo | lucro | tarifa | custo fixo | envio | NF 6% | preço.

**Conferir depois de publicar (obrigatório):** abra `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, leia "Você recebe". lucro = Você recebe − custo − 6% do preço − R$ 3 (Flex). Se não bater: refaça com o envio real, `update_item` (passando o atacado de novo) e confira de novo. Só diga que está certo depois disso e informe o "Você recebe".

## Passo a passo
0. O produto precisa estar no UpSeller ANTES (o `seller_sku` vem de lá). Se ainda não estiver, rode a skill `cadastrar-produto-upseller-formulario` primeiro e siga com o SKU dela.
1. `predict_category` + `get_category`. Categoria já usada: `preset` no `create_item` e nada de `get_category_attributes`; nova: leia uma vez (`value_filter`) e grave com `save_category_preset`.
2. Preencha TODAS as características `fillable: true`. Listas fechadas por `value_id`.
3. `create_item` uma vez, com tudo. A ferramenta recusa se faltar obrigatória e lista o que falta.
4. Olhe `quality` no retorno do `create_item`: se `complete` for falso, corrija `missing_required_attributes` e `empty_optional_attributes` com `update_item` (um só). Depois rode a skill `completar-caracteristicas-atacado-ml` (sem o usuário pedir).
5. Resposta final: link, preço, "Você recebe", atacado e pendências. Não repita o anúncio no chat. Não rode `check_listing_quality` depois de criar.

Conta desconectada: `connect_account` (página local pede App ID e Client Secret; nunca peça no chat).
