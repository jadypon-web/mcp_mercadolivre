---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

# Cadastrar produto no UpSeller (formulário no Chrome)

Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Sem planilha. Chrome do jadypon@gmail.com. Nenhum campo em branco. Vários produtos: use a skill fluxo-produto-novo-ml (`preparar_lote`).

## Limites (iguais nas 3 skills, valem acima de tudo)
- **Autorização:** produto novo já está autorizado do início ao fim. Não pergunte, não mande andamento. Responda só no final.
- **Pesquisa: só grátis e no máximo 3 tentativas por produto.** Casa Mimosa: `dados_fornecedor` primeiro. Depois `pesquisar_dados_produto` UMA vez (nome exato + marca + modelo + medida): ele troca as palavras sozinho e para. Voltou `parar_e_avisar` ou `PARAR`: não pesquise mais em lugar nenhum. Só se voltar `gemini_aviso` com `proximo_passo` (sem chave ou sem cota): Gemini do Chrome, no máximo 2 mensagens por produto.
- **O que faltou depois disso:** peso, medidas, NCM e CEST = valor de produto muito parecido, um pouco para cima (marque em `estimados`). EAN = nunca de parecido, nunca inventado: produto fica PENDENTE e vai para o resumo.
- **EAN:** o do fornecedor vale sem segunda fonte; se o catálogo do ML tem EXATAMENTE o mesmo produto, vale o do catálogo.
- **Fotos:** mínimo 3 diferentes do modelo exato, a do fornecedor primeiro. Faltou: IA de fotos do ML no editor (`script_fotos_ia`).
- **Anúncio já publicado:** preço, título, atacado, fotos e dados só com "sim" do Khalil. Junte tudo numa tabela e peça um "sim" só. Anúncio publicado nas últimas 24 h pelo plugin pode ser ajustado direto. Produto sem estoque no fornecedor: pause direto, sem perguntar.
- **Lote:** um produto travado não trava os outros. No final revise um por um e entregue UMA tabela.

## 1. Dados
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: pesquise o código e leia só o item: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Dois preços: SEMPRE o azul, o maior. Casa Mimosa com `retirada` diferente de imediata: pare, não se cadastra.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25: custo × 25, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Título** até 60 caracteres, Cada Palavra Com Inicial Maiúscula: [produto] + [medida/modelo] + [palavras que o cliente busca] + [material]; marca no fim se couber. Ex.: "Torques Armador 12 Corta Dobra Armação De Ferro Vergalhão". O ML puxa este título.
- **Descrição** até 1000 caracteres, texto puro: "[Produto] – [medida/modelo] – [marca]"; parágrafo de uso; parágrafo de características; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor". Sem prometer norma/certificação.
- **Peso e medidas:** do produto EMBALADO, gramas e cm, arredondados para cima. Acqualimp: planilha Acqualimp, aba "Tabela de Pesos e Medidas".
- **NCM/CEST:** ficha do fornecedor ("Class. Fiscal") ou pesquisa; sem pontos. EAN Fertak = 7908642 + código.
- **SKU:** só números, que não exista no UpSeller.

## 2. Ficha e formulário (nesta ordem)
1. `salvar_ficha_produto`: `sku`, `titulo`, `nome_produto` (nome das fotos), `descricao`, `marca`, `modelo`, `gtin`, `gtin_fonte`, `peso_g`, `comprimento_cm`, `largura_cm`, `altura_cm`, `custo` (do anúncio inteiro), `quantidade_kit`, `fornecedor`, `codigo_fornecedor`, `ncm`, `cest`, `fotos`, `caracteristicas`, `estimados`.
2. `script_upseller` com `skus` e `categoria` (Água Fria, Ferramentas, Utilidades, Prego…).
3. Aba em `https://app.upseller.com/pt/products/product-list?productType=single` e `javascript_tool` UMA vez com o script. Leia só o resultado: "SALVO" = pronto; "SKU duplicado" = SKU + 1, salve a ficha e rode de novo; "NÃO salvo" = corrija o dado e rode de novo (no máximo 2 vezes). Feche a aba.

## Resposta final (curta)
SKU, título, EAN com a fonte, custo, peso/medidas, NCM/CEST, fotos, o que foi estimado e o que ficou PENDENTE.
