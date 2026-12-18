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

## Caminho rápido (lote de 1 a 20, meta 15-20 min): use sempre
1. Escolha você os produtos. Casa Mimosa: `dados_fornecedor` por termo (grátis). Eletroleste: UM `javascript_tool` na busca do site logado lê código, preço azul (o maior) e Emb. de vários itens.
2. `preparar_lote` com todos numa chamada → `status_lote` até pronto. Ele baixa TODAS as fotos do fornecedor (recorta a margem e amplia), e o Gemini pesquisa só dados (EAN, NCM, CEST, peso, medidas, título, descrição, características).
3. `FALTA` de dado: `perguntar_gemini` em texto livre + `salvar_ficha_produto`. Medida estimada: produto parecido, um pouco para cima.
4. Fotos: já estão na ficha. Não busque na internet; só se `fotos_fornecedor` = 0, `salvar_foto_produto`.
5. UpSeller: `script_upseller` de 3 em 3 numa aba da lista de produtos do UpSeller.
6. ML: `publicar_lote` com todos os SKUs → `status_lote` até pronto.
7. `FALTA_FOTO`: no fim, editor de cada anúncio + `script_fotos_ia`.
8. Tabela final.

## Passo a passo por produto

### 1. Fornecedor (dá a FOTO BASE: a 1ª foto do anúncio vem de onde o produto foi achado)
- **Casa Mimosa:** `dados_fornecedor` com a referência exata + `pasta` (+ `nome_arquivo`). Traz `retirada` (só "imediata" pode ser anunciado; ENCOMENDA = descarte), EAN, custo (já o maior preço), especificações e link, e já salva as fotos oficiais na pasta. Elas são a base.
- **Eletroleste:** custo no site (logado no Chrome) lendo só o item com `javascript_tool`; dois preços = o azul, o maior. "Emb." PC0025 = kit de 25 (custo × 25, título "Kit 25 …"). A foto base vem pelo Buscador com `codigo` = código Eletroleste.

### 2. Dados
- `pesquisar_dados_produto` com nome exato + marca + código do modelo (todas as do lote em paralelo). Ele pesquisa no Google pelo Gemini, insiste sozinho e devolve `achou`, `nao_achei` e `fotos_paginas`.
- Veio `nao_achei` ou `erro_gemini`: `perguntar_gemini` em TEXTO LIVRE (nunca peça "só JSON": aí o Gemini não pesquisa) com tudo que falta e o site de cada dado; depois WebSearch; repita até completar.
- Título de venda até 60 caracteres no padrão ML com as palavras que o cliente busca (kit: começa pela quantidade total). Descrição em texto puro, sem promessas de norma.

### 3. Fotos (mínimo 3 diferentes; 1ª = foto base do fornecedor)
- Complete com `salvar_foto_produto`: `produto`, `marca`, `modelo`, `pasta`, `paginas_fotos` = `fotos_paginas` da pesquisa (Eletroleste: `codigo`).
- Olhe a imagem que ele devolve e descarte (`descartar_fotos`): repetida ou quase igual (mesma foto de outra loja), logo/selo (ex.: "Disponível no Google Play"), desenho técnico, ambiente, pessoa, outro modelo.
- Foto pequena (menos de 500 px) o `create_item` tira sozinho e avisa.
- Menos de 3: chame de novo com outro termo/página. Ainda menos de 3: siga; depois de publicar, IA de fotos do ML (passo 5).

### 4. UpSeller (uma chamada de JavaScript)
- `salvar_ficha_produto` PRIMEIRO com todos os dados e `fotos` (a base primeiro). SKU só números e inédito: maior SKU das fichas (`salvar_ficha_produto` sem sku) + 1.
- `script_upseller` (sku, categoria do UpSeller: Água Fria, Ferramentas, Utilidades…) → aba no Chrome em `https://app.upseller.com/pt/products/product-add?productType=single` → `javascript_tool` UMA vez com o script → leia só a linha de resultado. "SKU duplicado": SKU + 1, salve a ficha com o novo SKU e rode de novo. Sem print, sem ler a página, sem clicar campo por campo.

### 5. Mercado Livre
- `preparar_anuncio` (ficha = SKU) → preencha TODAS as `vazias` (ficha, `sugestoes_ml`, pesquisa) → `create_item` uma vez (ficha, preço, estoque 25 para produto novo, atacado).
- Conferência no painel `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`: "Você recebe" bate com o cálculo; exclamação vermelha no atacado = coloque o preço sugerido pelo ML.
- `create_item` devolveu `FALTA_FOTO`: editor `https://www.mercadolivre.com.br/anuncios/<ID>/modificar` → seção Fotos → "Gerar fotos" → "Adicionar" nas que mostram o produto certo até ter 3 ou mais → a IA põe a foto dela como capa: arraste a foto base (fundo branco) para a 1ª posição → "Confirmar". Característica vazia: "Sugerir características".

### 6. Revisão final (obrigatória)
Para cada anúncio: título, EAN, todas as características, descrição, 3+ fotos sem repetição e principal primeiro, preço e atacado sem alerta. Corrija o que achar e só então entregue a tabela.

## Escolher o lote (quando Khalil pede "20 produtos")
- **Só pronta entrega (regra do Khalil):** ele busca o produto na hora na Casa Mimosa. Escolha SOMENTE produto com `retirada` = "imediata" no `dados_fornecedor`. Produto em ENCOMENDA (o site mostra "Disponibilidade: encomenda, disponível em 90 dias") NUNCA entra: descarte e escolha outro. "Não confirmado": confira a página (Disponibilidade imediata) ou descarte. Anunciar produto de encomenda gera cancelamento e prejuízo.
- Você escolhe. Linhas/marcas que ele ainda não anuncia (já tem Eda, Fertak, Waft, Lorenzetti). Nada de Tigre, caixas d'água, tanques ou itens grandes.
- Casa Mimosa: `dados_fornecedor` por categoria/termo. Eletroleste: lista curta via `javascript_tool` (nome, código, preço).
- `calcular_preco` para o preço de venda e `avaliar_produtos_candidatos` UMA vez para tirar os que ele já anuncia.

Anúncio JÁ publicado: não mude preço, título ou dados sem "sim" do Khalil (completar campo vazio pode).
