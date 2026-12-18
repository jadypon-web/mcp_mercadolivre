---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

## Regras (as mesmas do fluxo-produto-novo-ml, valem acima de tudo)
- O pedido já é a autorização: não pergunte, não peça permissão, não mande andamento.
- Nunca desista e nunca escreva "não achei": sem limite de tentativas; troque o termo, a fonte, o nome do modelo e pesquise de novo.
- Ordem de fontes: fornecedor (`dados_fornecedor` para Casa Mimosa / site Eletroleste) → `pesquisar_dados_produto` → de novo com o código do fabricante → WebSearch → `perguntar_gemini` só com o que falta → catálogo do ML.
- Produto parecido só para peso, medidas, NCM e CEST. EAN e fotos sempre do modelo exato. EAN do fornecedor vale sem segunda fonte; catálogo do ML com o MESMO produto vence em conflito.
- Mínimo 3 fotos diferentes por produto, a 1ª a foto principal; se faltar depois de todas as buscas, "Gerar fotos com IA" no editor do anúncio do ML.
- Lote: um produto travado não trava o lote; siga e volte nele no fim. Revise um por um e entregue UMA tabela no final.

# Cadastrar produto no UpSeller (formulário no Chrome)

Sem planilha, sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Chrome do jadypon@gmail.com (Claude in Chrome). Vários produtos: um por vez, na mesma aba. Nenhum campo em branco.

## 1. Dados (pesquise o MODELO EXATO)
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: nunca `get_page_text` nem print; pesquise o código e leia só o item com `javascript_tool`: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Se Khalil já mandou nome, custo e Emb., nem abra. Dois preços (vermelho = promoção, azul = normal): SEMPRE o azul, o maior.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25. Só vende fechado: custo = unitário × quantidade, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Palavras do título:** UMA `search_products` para ver as palavras que os anúncios repetem no título.
- **Pesquisa:** Casa Mimosa: `dados_fornecedor` primeiro (EAN, custo, fotos, especificações, grátis). Se `retirada` não for "imediata" (ENCOMENDA), pare: esse produto não se cadastra nem se anuncia. Depois `pesquisar_dados_produto` (nome exato + marca + código do modelo; insiste sozinho até 6 rodadas e devolve `fotos_paginas`). O que ficar em `nao_achei`: chame de novo com o código do fabricante, depois WebSearch, depois `perguntar_gemini` com UMA pergunta só do que falta (nome exato, marca, código e o site de cada dado). Resposta incompleta: pergunte de novo com outros termos, sem limite, até completar. NCM/CEST só de site de tabela: confira com a "Class. Fiscal" do fornecedor.
- **EAN: OBRIGATÓRIO** e real, da mesma marca e modelo (sem ele o ML recusa). Vale se veio com site de fonte (Gemini com fonte, Magalu Empresas, distribuidora, ficha do fabricante); EAN Fertak = 7908642 + código. Nunca de produto parecido, nunca inventado. Não achou: rode de novo a ordem de fontes com outros termos e o catálogo do ML (`search_catalog`) até achar; nunca salve sem EAN e nunca entregue com EAN faltando.
- **Título de venda** até 60 caracteres, Cada Palavra Com Inicial Maiúscula, sem emoji: [produto] + [medida/modelo] + [palavras que o cliente busca] + [material]; marca no fim se couber. Ex.: "Torques Armador 12 Corta Dobra Armação De Ferro Vergalhão". O ML puxa este título.
- **Descrição** até 1000 caracteres, texto puro: "[Produto] – [medida/modelo] – [marca]"; parágrafo de uso; parágrafo de características; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor". Só dados confirmados, sem prometer norma/certificação.
- **Peso e medidas:** do produto EMBALADO, gramas e cm, sempre arredondados para cima. Acqualimp: planilha Acqualimp, aba "Tabela de Pesos e Medidas".
- **NCM/CEST:** NCM na ficha do fornecedor ("Class. Fiscal") ou pesquisa; CEST pelo NCM, sem pontos.
- **SKU:** só números e que não exista no UpSeller (pode ser o código Eletroleste se numérico). UpSeller acusou duplicado: some 1 e tente de novo.

## 2. Ficha e formulário (nesta ordem)
1. `salvar_ficha_produto` com todos os dados (lista na seção 3) ANTES do formulário.
2. `script_upseller` com `sku` e `categoria` (a mais próxima das existentes: Água Fria, Ferramentas, Utilidades, Prego…) e `link_fornecedor`.
3. Aba no Chrome em `https://app.upseller.com/pt/products/product-add?productType=single` e `javascript_tool` UMA vez com o script devolvido. Ele preenche tudo (inclusive código de barras, categoria, NCM e CEST) e clica em Salvar. Leia só a linha de resultado: "SALVO com sucesso" = pronto; "SKU duplicado" = SKU + 1, salve a ficha de novo e rode outra vez; "PROBLEMAS" = corrija o dado e rode de novo. Sem print, sem ler a página. Feche a aba.

## 3. Dados da ficha (obrigatório, é o que o UpSeller e o anúncio do ML puxam)
`salvar_ficha_produto` com: `sku`, `titulo`, `nome_produto` (o nome usado no Buscador de Fotos, ou o nome que Khalil mandou), `descricao`, `marca`, `modelo`, `gtin`, `gtin_fonte`, `peso_g`, `comprimento_cm`, `largura_cm`, `altura_cm`, `custo` (do anúncio inteiro), `quantidade_kit`, `fornecedor`, `codigo_fornecedor`, `ncm`, `cest`, `fotos` (arquivos do Buscador, se houver nesta conversa), `caracteristicas` (tudo o mais que a pesquisa confirmou: Material, Cor, Comprimento, Diâmetro, Voltagem…) e `estimados` (campos que vieram de estimativa ou produto parecido).

## Resposta final (curta)
SKU, título, EAN com a fonte, custo, peso/medidas, NCM/CEST, fotos achadas e o que veio de estimativa ou produto parecido.
