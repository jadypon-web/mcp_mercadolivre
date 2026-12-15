---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

## Regras de execução (valem sempre, em todo anúncio e todo lote)

1. **Trabalhe em silêncio.** Não dê atualização de passo, não narre o que está fazendo, não peça confirmação no meio. Khalil está em outra tarefa e isso gasta token. Só escreva no final.
2. **Vá até o final.** Complete TODAS as características, a descrição, o EAN, o NCM, o CEST, o peso, as medidas, as fotos e o preço de TODOS os anúncios do pedido. Nenhum campo em branco, nenhum anúncio largado pela metade. Se faltar dado, insista (pesquisa, depois outras fontes) até achar; só marque "pendente" quando todas as fontes falharem.
3. **Revise um por um no fim.** Depois de terminar todos, passe por cada anúncio na ordem e confira: título, EAN, características e descrição preenchidas, 3 fotos ou mais (primeira = foto principal, modelo exato), preço e atacado (sem exclamação vermelha). Corrija o que achar errado antes de entregar.
4. **Entregue um resumo único**: por anúncio, uma linha (SKU, link, preço, ok/pendente e o motivo). Nada além disso.

# Cadastrar produto no UpSeller (formulário no Chrome)

Sem planilha, sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Chrome do jadypon@gmail.com (Claude in Chrome). Vários produtos: um por vez, na mesma aba. Nenhum campo em branco.

## 1. Dados (pesquise o MODELO EXATO; uma boa fonte basta)
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: nunca `get_page_text` nem print; pesquise o código e leia só o item com `javascript_tool`: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Se Khalil já mandou nome, custo e Emb., nem abra. Dois preços (vermelho = promoção, azul = normal): SEMPRE o azul, o maior.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25. Só vende fechado: custo = unitário × quantidade, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Pesquisa primeiro (Gemini pago, insiste sozinho):** `pesquisar_dados_produto` (nome exato + marca + código; uma chamada por produto, em paralelo; devolve peso, medidas, NCM, CEST e EAN com o site de cada um, `parecido:true` = de produto parecido, vale para peso/medidas e nunca para EAN). Só o que vier em `nao_achei` segue para a pesquisa abaixo.
- **Pesquisa (um turno só):** WebSearch/WebFetch todas em paralelo (EAN, peso embalado em g, embalagem C x L x A em cm, NCM, CEST, material, cor, medidas) e, junto, UMA `search_products` para as palavras que os anúncios repetem no título.
- **Ainda faltou algo: Gemini no Chrome (última opção)** (nunca desista na primeira busca). Aba nova em `https://gemini.google.com/app`, UMA mensagem com nome exato, marca, código e TODOS os dados que faltam (pedindo o site de cada dado e, se não achar o exato, o produto mais parecido da mesma marca/linha). Vários produtos no mesmo pedido: UMA mensagem com todos. Leia só a última resposta (`find`/`javascript_tool`, sem print, sem ler a página toda) e feche a aba. Ainda faltou: segunda mensagem por outro ângulo (nome popular, código do fabricante). Ainda faltou: valor de produto muito semelhante (mesma marca e linha), arredondado para cima.
- `perguntar_gemini` (API) só para pergunta solta; para dados de produto use sempre `pesquisar_dados_produto`. As páginas de `fotos_paginas` servem para o Buscador de Fotos achar as fotos do modelo exato (nunca foto de modelo parecido).
**Regra do EAN em conflito (Khalil):** se o catálogo do Mercado Livre sugere um produto que é EXATAMENTE o mesmo (mesma marca, modelo, cor e medida), use o EAN do catálogo dele, mesmo que o Gemini ou outra fonte diga outro. Assim não dá conflito com o ML. `pesquisar_dados_produto` já faz isso sozinho (fonte "catálogo Mercado Livre (mesmo produto)"; o EAN descartado vem em `ean_gemini_divergente`). Só não use o EAN do catálogo se o produto for outro modelo, cor ou medida.

**Regra de insistência (vale para toda pesquisa de dados):** nenhuma fonte desiste na primeira. Se `pesquisar_dados_produto`, o WebSearch ou o Gemini não responderem ou responderem incompleto/"não sei", INSISTA: repita a pergunta (até 3 vezes por fonte), reenviando só o que faltou, e só então passe para a próxima fonte. Ordem: `pesquisar_dados_produto` (que já insiste sozinho com o Gemini, até 6 rodadas) → WebSearch → Gemini no Chrome → produto muito parecido (só peso/medidas). Não termine com campo vazio.

**Mensagem padrão para o Gemini (cole inteira, preenchendo os colchetes; vários produtos: uma lista numerada na mesma mensagem):**
"Produto: [nome exato], marca [marca], código/modelo [código]. Pesquise na internet e responda, em lista, TODOS estes dados do produto EXATO: 1) EAN/código de barras (GTIN) e o site onde achou; 2) peso da embalagem em gramas; 3) comprimento x largura x altura da embalagem em cm; 4) NCM; 5) CEST; 6) material; 7) cor; 8) diâmetro/bitola. Para cada dado diga o site de onde veio. Se não achar o exato, diga qual produto mais parecido da mesma marca/linha usou e o que muda. Nunca invente EAN. Se algum dado faltar, pesquise de novo até achar e só então responda."
Se a resposta vier incompleta: mande "Faltou: [campos]. Pesquise de novo e responda só esses, com o site de cada um." (até 3 vezes).
- **EAN: OBRIGATÓRIO** e real, da mesma marca e modelo (sem ele o ML recusa). Vale se veio com site de fonte (Gemini com fonte, Magalu Empresas, distribuidora, ficha do fabricante); EAN Fertak = 7908642 + código. Nunca de produto parecido, nunca inventado. Não achou em lugar nenhum: NÃO salve e avise o que tentou.
- **Título de venda** até 60 caracteres, Cada Palavra Com Inicial Maiúscula, sem emoji: [produto] + [medida/modelo] + [palavras que o cliente busca] + [material]; marca no fim se couber. Ex.: "Torques Armador 12 Corta Dobra Armação De Ferro Vergalhão". O ML puxa este título.
- **Descrição** até 1000 caracteres, texto puro: "[Produto] – [medida/modelo] – [marca]"; parágrafo de uso; parágrafo de características; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor". Só dados confirmados, sem prometer norma/certificação.
- **Peso e medidas:** do produto EMBALADO, gramas e cm, sempre arredondados para cima. Acqualimp: planilha Acqualimp, aba "Tabela de Pesos e Medidas".
- **NCM/CEST:** NCM na ficha do fornecedor ("Class. Fiscal") ou pesquisa; CEST pelo NCM, sem pontos.
- **SKU:** só números e que não exista no UpSeller (pode ser o código Eletroleste se numérico). UpSeller acusou duplicado: some 1 e tente de novo.

## 2. Formulário
Abra direto `https://app.upseller.com/pt/products/product-add?productType=single`. Preencha quase tudo numa ÚNICA chamada `javascript_tool`:
```
const setv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);['input','change','blur'].forEach(k=>el.dispatchEvent(new Event(k,{bubbles:true})));};
const fi=l=>[...document.querySelectorAll('.ant-form-item')].find(f=>(f.querySelector('label')?.innerText||'').trim().startsWith(l));
const campos={'SKU':['...'],'Nome do Produto':['...'],'Custo de Compra':['12,34'],'Descrição':['...'],'Marca':['...'],'Peso do Pacote':['350'],'Tamanho da Embalagem':['22','12','5'],'NCM':['82055900'],'CEST':['0801000']};
const falta=[];for(const [l,vs] of Object.entries(campos)){const f=fi(l);if(!f){falta.push(l);continue;}[...f.querySelectorAll('input:not([type=checkbox]),textarea')].forEach((e,i)=>{if(vs[i]!=null)setv(e,vs[i]);});}
return 'sem campo: '+(falta.join(', ')||'nenhum');
```
**Código de Barras** e **Categoria** não aceitam JavaScript: `find` + `form_input`/clique por referência. Categoria: a mais próxima das existentes (Ferramentas, Utilidades, Água Fria, Prego…). Não preencher: fotos, preço de varejo, estoque, fornecedores. Print só se algo falhar. Salvar (canto superior direito); sucesso = aviso verde "Com sucesso". Feche a aba.

## 3. Ficha (obrigatório, é o que o anúncio do ML puxa)
`salvar_ficha_produto` com: `sku`, `titulo`, `nome_produto` (o nome usado no Buscador de Fotos, ou o nome que Khalil mandou), `descricao`, `marca`, `modelo`, `gtin`, `gtin_fonte`, `peso_g`, `comprimento_cm`, `largura_cm`, `altura_cm`, `custo` (do anúncio inteiro), `quantidade_kit`, `fornecedor`, `codigo_fornecedor`, `ncm`, `cest`, `fotos` (arquivos do Buscador, se houver nesta conversa), `caracteristicas` (tudo o mais que a pesquisa confirmou: Material, Cor, Comprimento, Diâmetro, Voltagem…) e `estimados` (campos que vieram de estimativa ou produto parecido).

## Resposta final (curta)
SKU, título, EAN com a fonte, custo, peso/medidas, NCM/CEST, fotos achadas e o que veio de estimativa ou produto parecido.
