---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre, um produto ou lote de 20. Use quando Khalil mandar produto novo, código da Eletroleste ou da Casa Mimosa, ou pedir "fluxo completo", "faz tudo", "lote", "20 produtos", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

# Produto novo: fornecedor → dados → fotos → UpSeller → Mercado Livre

## Regras que valem acima de tudo (sem exceção)

1. **O pedido já é a autorização.** Não pergunte nada, não peça permissão, não mande andamento. Buscar foto fora, pesquisar de novo, refazer, corrigir, usar a IA de fotos do ML: tudo já está liberado.
2. **Nunca desista e nunca escreva "não achei".** Faltou dado: pesquise de novo com outro termo, outra fonte, outro nome do modelo. Não existe limite de tentativas: o Gemini é pago e ilimitado.
3. **Ordem fixa de fontes** (passe para a próxima só quando a anterior não trouxer, e volte a girar a roda se preciso): fornecedor (`dados_fornecedor` / site Eletroleste) → `pesquisar_dados_produto` → `pesquisar_dados_produto` de novo com o código do fabricante → WebSearch → `perguntar_gemini` só com o que falta → catálogo do ML (`search_catalog`).
4. **Produto parecido** vale só para peso, medidas, NCM e CEST (marque em `estimados`). **EAN e fotos: sempre do modelo exato.**
5. **EAN em conflito:** catálogo do ML com o MESMO produto (marca, modelo, cor, medida) vence. EAN que veio do fornecedor vale sem segunda fonte.
6. **Lote:** 4 rodadas de 5 produtos, sem parar entre elas. Um produto travado não trava o lote: siga e volte nele no fim com outras fontes.
7. **Economia de token:** nada de print ou página inteira quando um `find`/`javascript_tool` curto resolve; chamadas independentes em paralelo.
8. **Entrega:** só no final, depois de revisar um por um. Uma tabela: SKU | título | link | preço | Você recebe | fotos | ok.

## Passo a passo por produto

### 1. Fornecedor
- **Casa Mimosa:** `dados_fornecedor` com o nome ou a referência. Traz EAN, custo (já o maior preço), fotos oficiais, especificações e link. Guarde as fotos: são a referência.
- **Eletroleste:** custo no site (logado no Chrome) lendo só o item com `javascript_tool`; dois preços = o azul, o maior. "Emb." PC0025 = kit de 25 (custo × 25, título "Kit 25 …").

### 2. Dados
- `pesquisar_dados_produto` com nome exato + marca + código do modelo (todas as do lote em paralelo). Ele insiste sozinho até 6 rodadas e devolve `achou`, `nao_achei` e `fotos_paginas`.
- O que sobrar em `nao_achei`: siga a ordem de fontes da regra 3 até completar. Pergunta ao Gemini: UMA por produto, com todos os campos que faltam e o site de cada dado.
- Título de venda até 60 caracteres no padrão ML com as palavras que o cliente busca (kit: começa pela quantidade total). Descrição em texto puro, sem promessas de norma.

### 3. Fotos (mínimo 3 diferentes; 1ª = foto principal, produto de pé)
- `salvar_foto_produto` com `produto`, `marca`, `modelo`, `pasta`, `urls_imagem` = fotos do fornecedor (Mimosa) PRIMEIRO, `codigo` = código Eletroleste (se for de lá) e `paginas_fotos` = `fotos_paginas` da pesquisa.
- Olhe a imagem que ele devolve e descarte (`descartar_fotos`) foto repetida (mesmo ângulo conta como repetida), desenho técnico, foto de ambiente, pessoa ou outro modelo.
- Menos de 3: chame de novo com outro termo, página do fabricante, Leroy Merlin, Telhanorte, Amazon, Magalu. Ainda menos de 3: siga, e depois de publicar use "Gerar fotos com IA" no editor do anúncio (passo 5).

### 4. UpSeller (Chrome, jadypon@gmail.com)
- Formulário `https://app.upseller.com/pt/products/product-add?productType=single`, preenchido por `javascript_tool` numa chamada só (skill `cadastrar-produto-upseller-formulario`, peça o texto com `ler_skill` se precisar). Código de barras e categoria: `find` + `form_input`.
- SKU só números e inédito: comece no maior SKU das fichas (`salvar_ficha_produto` sem sku) + 1; UpSeller acusou duplicado: +1 e salve de novo.
- Nenhum campo vazio (custo, CEST incluídos). Depois `salvar_ficha_produto` com todos os dados, `fotos` e `estimados`.

### 5. Mercado Livre
- `preparar_anuncio` (ficha = SKU) → preencha TODAS as `vazias` (ficha, `sugestoes_ml`, pesquisa) → `create_item` uma vez (ficha, preço, estoque 25 para produto novo, atacado).
- Conferência no painel `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`: "Você recebe" bate com o cálculo; exclamação vermelha no atacado = coloque o preço sugerido pelo ML.
- Anúncio com menos de 3 fotos: editor `.../anuncios/<ID>/modificar` → "Gerar fotos com IA" → aceite as que mostram o produto certo até chegar a 3. Característica vazia: "Sugerir características".

### 6. Revisão final (obrigatória)
Para cada anúncio: título, EAN, todas as características, descrição, 3+ fotos sem repetição e principal primeiro, preço e atacado sem alerta. Corrija o que achar e só então entregue a tabela.

## Escolher o lote (quando Khalil pede "20 produtos")
- Você escolhe. Linhas/marcas que ele ainda não anuncia (já tem Eda, Fertak, Waft, Lorenzetti). Nada de Tigre, caixas d'água, tanques ou itens grandes.
- Casa Mimosa: `dados_fornecedor` por categoria/termo. Eletroleste: lista curta via `javascript_tool` (nome, código, preço).
- `calcular_preco` para o preço de venda e `avaliar_produtos_candidatos` UMA vez para tirar os que ele já anuncia.

Anúncio JÁ publicado: não mude preço, título ou dados sem "sim" do Khalil (completar campo vazio pode).
