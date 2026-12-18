---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
---

## Regras (as mesmas do fluxo-produto-novo-ml, valem acima de tudo)
- O pedido já é a autorização: não pergunte, não peça permissão, não mande andamento.
- Nunca desista e nunca escreva "não achei": sem limite de tentativas; troque o termo, a fonte, o nome do modelo e pesquise de novo.
- Ordem de fontes: fornecedor (`dados_fornecedor` para Casa Mimosa / site Eletroleste) → `pesquisar_dados_produto` → de novo com o código do fabricante → WebSearch → `perguntar_gemini` só com o que falta → catálogo do ML.
- Produto parecido só para peso, medidas, NCM e CEST. EAN e fotos sempre do modelo exato. EAN do fornecedor vale sem segunda fonte; catálogo do ML com o MESMO produto vence em conflito.
- Mínimo 3 fotos diferentes por produto, a 1ª a foto principal; se faltar depois de todas as buscas, "Gerar fotos com IA" no editor do anúncio do ML.
- Lote: um produto travado não trava o lote; siga e volte nele no fim. Revise um por um e entregue UMA tabela no final.

# Anunciar no Mercado Livre (JadyponHidro)

Pelas ferramentas do servidor Mercado Livre (API). Chrome só na conferência final. Produto passado = publicar direto, sem prévia e sem "posso publicar?". Português simples.

## Antes
- Precisa do SKU do UpSeller. Khalil mandou só o nome? `salvar_ficha_produto` sem `sku` lista as fichas recentes; pegue a certa. Sem ficha: rode antes a skill `cadastrar-produto-upseller-formulario`.
- Casa Mimosa: só produto pronto para retirar (`dados_fornecedor` com `retirada` = imediata). ENCOMENDA (ex.: 90 dias) nunca se anuncia.
- Não anunciar: marca Tigre, caixas d'água, tanques, itens muito grandes. Nunca ligar ao catálogo.
- Anúncio JÁ EXISTENTE: autorização antes de mudar preço, título ou dados (completar o vazio pode direto).

## Passo a passo (poucas chamadas)
1. `preparar_anuncio` com `ficha` = SKU (e o lucro, se Khalil disse: `lucro_reais`, `lucro_percent_custo` ou `lucro_percent_venda`; sem lucro vale a regra padrão: R$ 5 abaixo de R$ 60, 10% do preço acima. Produto barato com lucro pequeno demais: pode subir o lucro sozinho). Caixa d'água/Premium: `listing_type_id: gold_pro`. Ele devolve categoria, `vazias`, `sugestoes_ml`, fotos e `preco` (com atacado).
   - Categoria estranha? Use uma de `outras_categorias` e chame de novo com `category_id`.
   - Título com aviso de tamanho: encurte mantendo as palavras de busca e mande `title`.
   - `fotos` "NENHUMA" ou menos de 3: rode o Buscador de Fotos (`salvar_foto_produto` com `urls_imagem` = fotos do fornecedor e `paginas_fotos` = `fotos_paginas` da pesquisa), descarte repetidas e siga; ainda menos de 3 depois de publicar: "Gerar fotos com IA" no editor do anúncio.
2. Preencha TODAS as `vazias`, nenhuma em branco:
   - O que a ficha/descrição já diz e o que é óbvio do produto: direto.
   - `sugestoes_ml` que estiverem certas: use.
   - O resto: **Pesquisa:** Casa Mimosa: `dados_fornecedor` primeiro (EAN, custo, fotos, especificações, grátis). Depois `pesquisar_dados_produto` (nome exato + marca + código do modelo; insiste sozinho até 6 rodadas e devolve `fotos_paginas`). O que ficar em `nao_achei`: chame de novo com o código do fabricante, depois WebSearch, depois `perguntar_gemini` com UMA pergunta só do que falta (nome exato, marca, código e o site de cada dado). Resposta incompleta: pergunte de novo com outros termos, sem limite, até completar. NCM/CEST só de site de tabela: confira com a "Class. Fiscal" do fornecedor.
   - Lista fechada: mande o nome do valor (`value_name`), o servidor acha o id. Número com unidade ("30 cm"). `value_id: "-1"` só quando a característica não existe no produto.
3. `create_item` UMA vez: `ficha`, `category_id`, `price` (= `preco.preco`), `available_quantity` (estoque da fonte; produto novo da Eletroleste: 25), `wholesale` = faixas de `preco.atacado` (`min_quantity` + `discount_percent`), `attributes` = só as que você preencheu no passo 2. A ficha já põe título, descrição, EAN, marca, modelo, embalagem, SKU, fotos, garantia de fábrica 3 meses, Flex e retirada. Se ele recusar listando vazias, preencha essas e chame de novo.
   - Kit/caixa fechada: título começa pela quantidade total ("Kit 10 Joelhos…", "1500 Pregos…"); custo da ficha já é do kit.
   - Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax", marca Segurimax.
   - Variações (várias medidas): um anúncio só, `variations` com estoque de cada uma.
4. **Conferência (obrigatória, barata):** uma aba no Chrome (jadypon@gmail.com) em `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, espere ~8 s. Sem print: use `find` para "Você recebe" do anúncio e `find` para "exclamação/alerta vermelho no preço de atacado ou no anúncio".
   - "Você recebe" diferente do `preco.voce_recebe` em mais de R$ 0,50 (ou `frete_fonte` pedindo para conferir): custo de envio real = preço − `tarifa_total` − "Você recebe" da tela. Chame `calcular_preco` com `ficha`, `category_id`, o lucro pedido e `frete_vendedor` = esse valor; se o preço mudar, `update_item` com o novo preço e o `wholesale` novo, e confira a tela de novo.
   - Exclamação vermelha no atacado com preço sugerido pelo ML: coloque o preço sugerido (`set_wholesale_prices` com `price` naquela faixa), confira que ainda sobra lucro (`calcular_preco` com `preco`) e que o alerta sumiu. Alerta sem sugestão: tire a faixa.
   - Só se alguma característica ficou vazia (publicada com `allow_empty_optional`): no editor `https://vendedores.mercadolivre.com.br/anuncios/<ID>/modificar`, botão "Sugerir características" da seção vazia e "Confirmar".
   - Feche a aba.

## Resposta final (curta)
Alerta vermelho primeiro (onde, motivo, o que fez). Depois: link, preço, "Você recebe", lucro, atacado, o que veio de estimativa/produto parecido. Não repita o anúncio no chat.

Conta desconectada: `connect_account` (página local; nunca peça App ID ou senha no chat).
