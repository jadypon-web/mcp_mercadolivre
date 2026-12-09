---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

# Cadastrar produto no UpSeller (formulário no Chrome)

**Silêncio:** entre uma ferramenta e outra NÃO escreva nada, nem uma frase ("agora vou…", "achei…", "preenchendo…"). Só a resposta final. Exceção: algo que impede continuar.

Sem planilha, sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Chrome do jadypon@gmail.com (Claude in Chrome). Vários produtos: um por vez, na mesma aba. Nenhum campo em branco.

## 1. Dados (pesquise o MODELO EXATO; uma boa fonte basta)
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: nunca `get_page_text` nem print; pesquise o código e leia só o item com `javascript_tool`: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Se Khalil já mandou nome, custo e Emb., nem abra. Dois preços (vermelho = promoção, azul = normal): SEMPRE o azul, o maior.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25. Só vende fechado: custo = unitário × quantidade, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Pesquisa (um turno só):** WebSearch/WebFetch (NUNCA google.com no Chrome para pesquisar: custa muito mais) todas em paralelo (EAN, peso embalado em g, embalagem C x L x A em cm, NCM, CEST, material, cor, medidas) e, junto, UMA `search_products` para as palavras que os anúncios repetem no título.
- **Faltou algo: Gemini no Chrome** (nunca desista na primeira busca). Aba nova em `https://gemini.google.com/app`, UMA mensagem com nome exato, marca, código e TODOS os dados que faltam (pedindo o site de cada dado e, se não achar o exato, o produto mais parecido da mesma marca/linha). Vários produtos no mesmo pedido: UMA mensagem com todos. Leia só a última resposta (`find`/`javascript_tool`, sem print, sem ler a página toda) e feche a aba. Ainda faltou: segunda mensagem por outro ângulo (nome popular, código do fabricante). Ainda faltou: valor de produto muito semelhante (mesma marca e linha), arredondado para cima.
- `perguntar_gemini` (API) está DESLIGADO por escolha do Khalil: só use se ele disser que ativou o faturamento do Gemini.
- **EAN: OBRIGATÓRIO** e real, da mesma marca e modelo (sem ele o ML recusa). Confira que o EAN é da MESMA marca do produto (anúncio de outra marca não vale). Vale se veio com site de fonte (Gemini com fonte, Magalu Empresas, distribuidora, ficha do fabricante); EAN Fertak = 7908642 + código. Nunca de produto parecido, nunca inventado. Não achou em lugar nenhum: NÃO salve e avise o que tentou. A ficha recusa EAN com dígito verificador errado: é número copiado errado ou de outro produto, pesquise de novo (nunca "ajuste" um dígito).
- **Título de venda** até 60 caracteres (a ficha confere: repetição, número técnico, peso sem carga confirmada), Cada Palavra Com Inicial Maiúscula, sem emoji: [produto] + [medida/modelo] + [palavras que o cliente busca] + [material]; marca no fim se couber. Só palavras que aparecem nos títulos de `search_products`; nada de número técnico solto que o cliente não busca (ex.: "51kg" de torque) e sem repetir palavra. Ex.: "Torques Armador 12 Corta Dobra Armação De Ferro Vergalhão". O ML puxa este título.
- **Descrição** até 1000 caracteres, texto puro: "[Produto] – [medida/modelo] – [marca]"; parágrafo de uso; parágrafo de características; ESPECIFICAÇÕES TÉCNICAS em "Campo: valor". Só dados confirmados, sem prometer norma/certificação. Nunca telefone, site, e-mail, WhatsApp ou nome de outra loja (o ML pausa; a ficha avisa).
- **Peso e medidas:** do produto EMBALADO, gramas e cm, sempre arredondados para cima. Antes de estimar, passe pela escada inteira (pesquisa → Gemini no Chrome → produto parecido COM dado real, da mesma marca/linha); nunca chute do zero. Acqualimp: planilha Acqualimp, aba "Tabela de Pesos e Medidas".
- **NCM/CEST:** NCM na ficha do fornecedor ("Class. Fiscal") ou pesquisa; CEST pelo NCM, sem pontos. Os dois NUNCA em branco. Decida sozinho, não mande para o Khalil nem para contador e não comente isso na resposta.
- **SKU:** só números e que não exista no UpSeller (pode ser o código Eletroleste se numérico). UpSeller acusou duplicado: some 1, salve a ficha com o SKU novo e tente de novo.

## 2. Ficha ANTES do formulário (confere o título)
`salvar_ficha_produto` com: `sku`, `titulo`, `nome_produto` (o nome usado no Buscador de Fotos, ou o nome que Khalil mandou), `descricao`, `marca`, `modelo`, `gtin`, `gtin_fonte`, `peso_g`, `comprimento_cm`, `largura_cm`, `altura_cm`, `custo` (do anúncio inteiro), `quantidade_kit`, `fornecedor`, `codigo_fornecedor`, `ncm`, `cest`, `fotos` (SÓ os arquivos do Buscador que você OLHOU e confirmou ser exatamente o produto), `caracteristicas` (tudo o mais que a pesquisa confirmou: Material, Cor, Comprimento, Diâmetro, Voltagem, Peso máximo suportado…) e `estimados` (campos que vieram de estimativa ou produto parecido).
Voltou `titulo_problemas`? Corrija o título e salve de novo (só `sku` + `titulo`) até não voltar nada. Só então digite no UpSeller: o formulário recebe EXATAMENTE os dados da ficha.

## 3. Formulário
Abra direto `https://app.upseller.com/pt/products/product-add?productType=single`. Preencha quase tudo numa ÚNICA chamada `javascript_tool`:
```
const setv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);['input','change','blur'].forEach(k=>el.dispatchEvent(new Event(k,{bubbles:true})));};
const fi=l=>[...document.querySelectorAll('.ant-form-item')].find(f=>(f.querySelector('label')?.innerText||'').trim().startsWith(l));
const campos={'SKU':['...'],'Nome do Produto':['...'],'Custo de Compra':['12,34'],'Descrição':['...'],'Marca':['...'],'Peso do Pacote':['350'],'Tamanho da Embalagem':['22','12','5'],'NCM':['82055900'],'CEST':['0801000']};
const falta=[];for(const [l,vs] of Object.entries(campos)){const f=fi(l);if(!f){falta.push(l);continue;}[...f.querySelectorAll('input:not([type=checkbox]),textarea')].forEach((e,i)=>{if(vs[i]!=null)setv(e,vs[i]);});}
'sem campo: '+(falta.join(', ')||'nenhum')
```
**Código de Barras** e **Categoria** não aceitam JavaScript: `find` + `form_input`/clique por referência. Categoria: a mais próxima das existentes (Ferramentas, Utilidades, Água Fria, Prego…). Não preencher: fotos, preço de varejo, estoque, fornecedores. Print só se algo falhar. Salvar (canto superior direito); sucesso = aviso verde "Com sucesso". FECHE a aba (`tabs_close`) e confira que fechou.

## Resposta final (curta, sem perguntas)
Uma tabela: SKU | título | EAN | custo | peso/medidas (marque * o que veio de produto parecido). Nada de "pontos para conferir", "confirme com o contador" ou "quer que eu siga?": dúvida você resolve pesquisando antes de responder. Se foi chamada pelo fluxo completo, siga direto para o anúncio. Só pare e fale se algo impediu o cadastro (ex.: EAN não existe em lugar nenhum).
