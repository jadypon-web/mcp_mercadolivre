---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome. Use quando pedirem: cadastrar produto, cadastro no UpSeller, criar produto no armazém, registrar produto, cadastrar com o nome do produto.
---

# Cadastrar produto no UpSeller (formulário no Chrome)

Sem planilha. Sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO e salva. Chrome do usuário (Claude in Chrome, jadypon@gmail.com). Vários produtos: um por vez, na mesma aba.

## Velocidade (regra principal)
- Pesquisas TODAS ao mesmo tempo, num único turno (várias WebSearch/WebFetch juntas): EAN, peso/medidas, NCM/CEST, título. Nunca uma pesquisa por vez.
- Fornecedor Eletroleste: nunca `get_page_text` nem screenshot (menu gigante). Pesquise o código na caixa "pesquisar" e leia só o item: `javascript_tool` com `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)` (traz nome, código, Emb. e preço).
- O formulário abre DIRETO em `https://app.upseller.com/pt/products/product-add?productType=single` (já logado). Não navegue pelos menus.
- Preencha quase tudo numa ÚNICA chamada de `javascript_tool` (testado: SKU, Nome do Produto, Custo de Compra, Descrição, Marca, Peso do Pacote, Tamanho da Embalagem (3 campos: comprimento, largura, altura), NCM e CEST aceitam e guardam o valor):
```
const setv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);['input','change','blur'].forEach(k=>el.dispatchEvent(new Event(k,{bubbles:true})));};
const fi=l=>[...document.querySelectorAll('.ant-form-item')].find(f=>(f.querySelector('label')?.innerText||'').trim().startsWith(l));
const campos={'SKU':['...'],'Nome do Produto':['...'],'Custo de Compra':['12,34'],'Descrição':['...'],'Marca':['...'],'Peso do Pacote':['350'],'Tamanho da Embalagem':['22','12','5'],'NCM':['82055900'],'CEST':['0801000']};
const falta=[];for(const [l,vs] of Object.entries(campos)){const f=fi(l);if(!f){falta.push(l);continue;}[...f.querySelectorAll('input:not([type=checkbox]),textarea')].forEach((e,i)=>{if(vs[i]!=null)setv(e,vs[i]);});}
return 'sem campo: '+(falta.join(', ')||'nenhum');
```
- NÃO funciona por JavaScript: **Código de Barras** (recusa o valor) e **Categoria** (lista suspensa). Esses dois: `read_page` (interactive) e `form_input`/clique por referência. Confira o NCM/CEST na tela (sugestão abaixo do campo) e o código de barras antes de salvar.
- Screenshot só no fim, para conferir. Não leia a lista inteira de produtos.

## Dados (pesquisar o MODELO EXATO; uma boa fonte basta, sem segunda confirmação)
- **Título de venda** até 60 caracteres, Cada Palavra Com Inicial Maiúscula, sem emoji: [produto] + [medida/modelo] + [palavras que o cliente busca: nome popular, sinônimos, uso] + [material]. Marca só no fim, se couber. UMA busca (`search_products`) para pegar as palavras que se repetem. Bom: "Torques Armador 12 Corta Dobra Armação De Ferro Vergalhão". Ruim: "Torquês Fertak 12". Kit/caixa fechada/pacote mínimo: começa pela quantidade total ("Kit 25 Buchas de Redução…"). O plugin do ML puxa este título. Nunca prometer o que o produto não tem.
- **Código de barras (GTIN/EAN): OBRIGATÓRIO, nunca vazio** (sem GTIN o ML recusa o anúncio). Ordem: ficha/embalagem do fornecedor; anúncios do MESMO modelo/marca (Magalu Empresas, distribuidoras, Google); sites de EAN. Só EAN real da mesma marca, nunca invente nem use outra marca. Se não achar em nenhuma fonte, NÃO salve e avise o que tentou.
- **Custo:** da fonte indicada (NOVA ERA, Eletroleste, Mimosa). Dois preços (VERMELHO = promoção, AZUL = normal): use SEMPRE o AZUL, o maior, porque a promoção pode acabar antes de vender. Em print do fornecedor, o preço mostrado (o azul, se houver dois) é o custo UNITÁRIO; anote o código do fornecedor.
- **EMBALAGEM MÍNIMA:** olhe o campo "Emb." (PC0025 = pacote com 25 un.). Se só vende fechado: custo = unitário × quantidade (R$ 3,43 × 25 = R$ 85,75); cadastrar como kit, título começa por "Kit N"; peso e medidas do kit inteiro; descrição cita "Conteúdo da embalagem: 25 unidades". Sem "Emb." ou 1 unidade: cadastro normal. Informe no resumo a quantidade e o custo unitário usado.
- **Descrição** até 1000 caracteres, texto puro, sem emoji: abertura "[Produto] – [medida/modelo] – [marca]"; parágrafo de uso; parágrafo de características confirmadas; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor" (Produto, Marca, Modelo, Material, Cor, medidas, itens inclusos, garantia, conteúdo da embalagem). Só dados confirmados; sem prometer norma/certificação.
- **Marca:** a real. **Categoria:** a mais próxima das existentes (Ferramentas, Utilidades, Água Fria, Prego…).
- **Peso (g) e embalagem (C x L x A cm):** do produto EMBALADO, em gramas, arredondado para cima (erro já ocorrido: refil de 200 g cadastrado com 60 g). Caixas d'água, tanques e filtros/refis Acqualimp: planilha Acqualimp, aba "Tabela de Pesos e Medidas"; demais: ficha do fabricante ou anúncio do mesmo modelo. Se não achar o exato, use o estimado (ou de produto parecido da mesma linha), arredondado para cima, e preencha sem pedir confirmação. Confira a unidade do campo (g, cm).
- **NCM e CEST:** NCM na ficha do fornecedor ("Class. Fiscal"); CEST pesquisando pelo NCM (ex.: NCM 82055900 → CEST 08.010.00). CEST sem pontos. Nenhum campo em branco.
- **SKU:** SOMENTE NÚMEROS (sem letras) e que NÃO exista no UpSeller; essa é a única regra. Pode usar o código da Eletroleste se for numérico e ainda não estiver no sistema; senão, qualquer número livre. O UpSeller avisa se for duplicado: então some 1 e tente de novo. Não precisa ler a lista.

## Nunca desistir de um dado (peso, medidas, NCM, CEST, material, características)
Não pare na primeira busca que falhar. Escada, nesta ordem, sem perguntar ao Khalil:
1. Pesquisas em paralelo (já descritas acima).
2. **Pergunte ao Gemini (Google)**: nova aba em `https://gemini.google.com/app` (Chrome do jadypon@gmail.com). Mande UMA mensagem só, com o nome exato do produto, marca, código e TODOS os dados que faltam de uma vez (EAN, peso embalado em g, medidas da embalagem C x L x A, NCM, CEST, material, cor, demais características). Peça: "se não achar o exato, diga o produto mais parecido da mesma marca/linha e o que muda". Leia só a última resposta, nunca a página inteira. Feche a aba.
3. Faltou algo? Segunda mensagem ao Gemini, outro ângulo (nome popular, código do fabricante, loja que vende).
4. Ainda faltou: use o de **produto muito semelhante** (mesma marca e linha, tamanho vizinho; peso e medidas arredondados para cima) e preencha.
Exceção: o **EAN** nunca vem de produto parecido. EAN do Gemini só vale se ele citar a loja/fonte ou se uma busca pelo número achar o MESMO produto; senão, não salve e avise. Na resposta final, diga o que veio do Gemini e o que veio de produto semelhante.

## Salvar
Não preencher: fotos, preço de varejo, estoque inicial, fornecedores. Antes de salvar: Código de Barras com 8, 12, 13 ou 14 dígitos. Salvar (canto superior direito); sucesso = aviso verde "Com sucesso". Feche a aba.

## Resposta final (curta)
SKU, título, EAN com a fonte, custo, peso/medidas com a fonte, NCM/CEST e o que veio de estimativa ou produto parecido.
