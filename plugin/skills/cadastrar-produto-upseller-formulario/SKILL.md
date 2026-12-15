---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

## Regras de execução (valem sempre)

1. **Trabalhe em silêncio.** Sem atualização de passo e sem pedir confirmação no meio. Só escreva no final.
2. **Vá até o final.** Complete TODAS as características, descrição, EAN, NCM, CEST, peso, medidas, fotos e preço de TODOS os anúncios. Se faltar dado, insista até achar; só marque "pendente" quando todas as fontes falharem.
3. **Revise um por um no fim** (título, EAN, características, descrição, 3 fotos ou mais com a principal primeiro, preço, atacado sem exclamação vermelha) e corrija antes de entregar.
4. **Um resumo único**, uma linha por anúncio: SKU, link, preço, ok/pendente e o motivo.
5. **Lote de 20:** execute em 4 rodadas de 5 sem parar: pesquisa, fotos, UpSeller, anúncio e revisão dos 5; corrija; só então a rodada seguinte. Produto sem EAN fica pendente e não trava o lote.
6. **EAN em conflito:** se o catálogo do Mercado Livre sugere um produto EXATAMENTE igual (marca, modelo, cor, medida), use o EAN do catálogo dele, mesmo que outra fonte diga outro. Se for outro modelo/cor/medida, não use.

# Cadastrar produto no UpSeller (formulário no Chrome)

Sem planilha, sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Chrome do jadypon@gmail.com (Claude in Chrome). Vários produtos: um por vez, na mesma aba. Nenhum campo em branco.

## 1. Dados (pesquise o MODELO EXATO; uma boa fonte basta)
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: nunca `get_page_text` nem print; pesquise o código e leia só o item com `javascript_tool`: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Se Khalil já mandou nome, custo e Emb., nem abra. Dois preços (vermelho = promoção, azul = normal): SEMPRE o azul, o maior.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25. Só vende fechado: custo = unitário × quantidade, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Pesquisa (um turno só):** WebSearch/WebFetch todas em paralelo (EAN, peso embalado em g, embalagem C x L x A em cm, NCM, CEST, material, cor, medidas) e, junto, UMA `search_products` para as palavras que os anúncios repetem no título.
- **Pesquisa de dados: `perguntar_gemini` primeiro (API paga, com Google, faturamento já ligado).** UMA pergunta por produto com nome exato, marca, código e TODOS os dados que faltam (EAN, peso embalado em g, medidas C x L x A em cm, NCM, CEST, material, cor, e o site de cada dado). Se a resposta vier incompleta, INSISTA: pergunte de novo só o que faltou, até 4 vezes. Só se ainda faltar: WebSearch pelo modelo exato e, por último, Gemini no Chrome. Por fim, valor de produto muito parecido (só peso/medidas/NCM/CEST, nunca EAN nem foto).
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
