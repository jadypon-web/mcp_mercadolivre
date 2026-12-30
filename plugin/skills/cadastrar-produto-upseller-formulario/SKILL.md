---
name: cadastrar-produto-upseller-formulario
description: Cadastrar produto no UpSeller pelo formulário no Chrome, pesquisando todos os dados, criando o SKU e guardando a ficha que o anúncio do Mercado Livre usa. Use quando pedirem cadastrar produto, cadastro no UpSeller, criar SKU, registrar produto, "coloca no UpSeller", ou mandarem nome/código da Eletroleste para cadastrar.
---

# REGRA Nº 1 (obrigatória, sem exceção): 3 FOTOS POR PRODUTO

**Todo produto precisa ter no mínimo 3 fotos diferentes, a primeira sendo a foto principal do produto. NÃO IMPORTA COMO você consiga.** Google, site do fabricante, lojas grandes, outro nome do produto, outro termo, de novo e de novo, a IA de fotos do Mercado Livre se não existir foto real. Foto de modelo parecido nunca. Nunca publique com menos de 3, nunca deixe um produto com 1 foto, nunca me peça foto, nunca pergunte se pode buscar fora. Só entregue o lote quando TODOS tiverem 3 fotos. Faça só o que foi pedido.

## Regras de execução (valem sempre)

1. **Trabalhe em silêncio.** Sem atualização de passo e sem pedir confirmação no meio. Só escreva no final.
2. **Vá até o final.** Complete TODAS as características, descrição, EAN, NCM, CEST, peso, medidas, fotos e preço de TODOS os anúncios. Se faltar dado, insista até achar; só marque "pendente" quando todas as fontes falharem.
3. **Revise um por um no fim** (título, EAN, características, descrição, 3 fotos ou mais com a principal primeiro, preço, atacado sem exclamação vermelha) e corrija antes de entregar.
4. **Um resumo único**, uma linha por anúncio: SKU, link, preço, ok/pendente e o motivo.
5. **Lote de 20:** execute em 4 rodadas de 5 sem parar: pesquisa, fotos, UpSeller, anúncio e revisão dos 5; corrija; só então a rodada seguinte. Produto sem EAN fica pendente e não trava o lote.
6. **EAN em conflito:** se o catálogo do Mercado Livre sugere um produto EXATAMENTE igual (marca, modelo, cor, medida), use o EAN do catálogo dele, mesmo que outra fonte diga outro. Se for outro modelo/cor/medida, não use.
7. **Pesquisa com limite: no máximo 3 tentativas por produto, depois pare e avise.** (Khalil, 30/12/2026: perguntar centenas de vezes gastou todos os tokens; isto substitui o antigo "pesquise até achar".) Nada é cobrado: o Gemini usa a **chave GRÁTIS** (projeto sem faturamento). Como fazer: chame `pesquisar_dados_produto` **UMA vez por produto**, com `produto` = nome + marca + modelo + código do fabricante + medida, e `marca`/`modelo` quando souber; ele mesmo faz até 3 tentativas, cada uma com palavras de busca diferentes, e para. Só se ele devolver `gemini_aviso` (cota grátis do dia acabou ou chave faltando), siga o `proximo_passo`: Gemini grátis no Chrome, no máximo 2 mensagens, a 2ª com outras palavras (código do modelo + EAN, ficha técnica), nunca a mesma pergunta repetida. Se vier `parar_e_avisar` ou ainda faltar dado depois disso: **não pesquise mais esse produto**. Peso/medidas/NCM/CEST que faltam: use o de produto muito parecido (sem nova pesquisa). EAN que falta: o produto fica pendente e não trava o lote. No resumo final, uma linha por produto com o dado que faltou. Não mande atualizações de andamento: responda UMA vez, quando tudo estiver pronto e revisado.
8. **Nunca pergunte "posso seguir?" nem peça permissão para o que é óbvio.** Dentro de um pedido, tudo que for passo normal do trabalho (buscar foto fora da fonte, pesquisar de novo, refazer, corrigir, procurar em outro site) você faz direto, sem perguntar. Só pare para perguntar se for algo que o Khalil nunca autorizou e que muda dinheiro ou apaga anúncio existente.

## Fotos: automático, do começo ao fim, sem perguntar

1. A foto do fornecedor (Casa Mimosa ou Eletroleste) é a **referência**, sempre certa. Se for desenho técnico, esquema ou foto de ambiente, ela NÃO vale como principal: descarte e siga.
2. Para cada produto, chame o Buscador de Fotos com nome, marca, modelo e código. Ele acha no Google/fabricante/lojas as fotos do **modelo exato** e só salva as que o Gemini confirma serem iguais à referência. Se faltar foto para chegar a **3 diferentes** (a primeira = foto principal do produto), chame de novo com outros termos (marca + modelo + código, nome popular, site do fabricante) quantas vezes for preciso.
3. Se a fonte só tem desenho técnico e nada de fora bate, procure a foto do modelo exato no site do fabricante e nas lojas grandes. Só se realmente não existir foto real do modelo exato, use a IA de geração de fotos do Mercado Livre (já autorizado), sem perguntar.
4. Nunca complete com foto de modelo parecido. Nunca deixe anúncio com 1 foto.
5. Não relate "só X de 20 têm foto" nem pergunte se pode buscar fora: faça a busca fora e entregue o lote com 3 fotos em todos. O resumo final só diz ok/pendente por produto.

# Cadastrar produto no UpSeller (formulário no Chrome)

Sem planilha, sem perguntar. Recebe nome do produto (e código ou print do fornecedor), pesquisa, preenche TUDO, salva e grava a ficha. Chrome do jadypon@gmail.com (Claude in Chrome). Vários produtos: um por vez, na mesma aba. Nenhum campo em branco.

## 1. Dados (pesquise o MODELO EXATO; uma boa fonte basta)
- **Custo:** da fonte que Khalil indicar (NOVA ERA, Eletroleste, Mimosa). Eletroleste: nunca `get_page_text` nem print; pesquise o código e leia só o item com `javascript_tool`: `const t=document.body.innerText;const i=t.indexOf('Cód.: '+CODIGO);t.slice(Math.max(0,i-90),i+130)`. Se Khalil já mandou nome, custo e Emb., nem abra. Dois preços (vermelho = promoção, azul = normal): SEMPRE o azul, o maior.
- **Embalagem mínima:** "Emb." PC0025 = pacote com 25. Só vende fechado: custo = unitário × quantidade, título "Kit 25 …", peso e medidas do kit, descrição com "Conteúdo da embalagem: 25 unidades".
- **Pesquisa (um turno só):** WebSearch/WebFetch todas em paralelo (EAN, peso embalado em g, embalagem C x L x A em cm, NCM, CEST, material, cor, medidas) e, junto, UMA `search_products` para as palavras que os anúncios repetem no título.
- **Pesquisa de dados (tudo grátis, no máximo 3 tentativas por produto):** 1º `pesquisar_dados_produto`, UMA vez por produto, com nome + marca + modelo + código do fabricante + medida (e `marca`/`modelo`); ele pesquisa de graça, o Gemini grátis lê as páginas, troca as palavras a cada tentativa e para na 3ª. Não chame de novo para o mesmo produto. `perguntar_gemini` (grátis) só para uma dúvida que a pesquisa não cobre, também no máximo 3 por produto. 2º Só se voltar `gemini_aviso` (sem cota/sem chave): Gemini grátis no Chrome (aba nova em https://gemini.google.com/app), com a pergunta padrão abaixo, UMA por produto, com nome exato, marca, modelo, código e medida e TODOS os dados que faltam; leia só a última resposta e feche a aba no fim do lote. Veio incompleto: no máximo mais 1 mensagem "Faltou", com outras palavras (2 mensagens por produto, no total). 3º Voltou `parar_e_avisar` ou ainda falta: pare de pesquisar esse produto. Peso/medidas/NCM/CEST: valor de produto muito parecido (sem pesquisar de novo). EAN: produto pendente, avisado no resumo final com o dado que faltou.

**Pergunta padrão ao Gemini grátis no Chrome (use SEMPRE esta, preenchida; uma por produto):**

> Produto: [nome exato], marca [marca], modelo/código [código do fabricante], código do fornecedor [código Eletroleste/Mimosa]. Pesquise no Google (Brasil) e me dê TODOS estes dados, cada um com o site de onde veio: 1) EAN/GTIN de 13 dígitos da unidade (não da caixa master); 2) peso EMBALADO em gramas; 3) medidas da EMBALAGEM C x L x A em cm; 4) NCM de 8 dígitos; 5) CEST de 7 dígitos; 6) material; 7) cor; 8) diâmetro/bitola/voltagem/potência se houver. Procure primeiro no site do fabricante e na ficha técnica em PDF, depois Leroy Merlin, Telhanorte, Mercado Livre, Amazon e lojas de material. NÃO responda "não encontrado" antes de tentar pelo menos 4 sites diferentes e o código do modelo junto com "EAN". Se o modelo exato não publicar peso, medidas, NCM ou CEST, dê o de um produto MUITO parecido (mesma marca e linha, mesmo tamanho) e diga qual é. EAN nunca de produto parecido e nunca inventado: se não achar, diga "EAN não achado". Responda em lista, um item por linha.

**Se vier incompleto**, mande só isto (na mesma conversa, não repita tudo): "Faltou: [campos]. Pesquise de novo com outros termos: [código do modelo] + EAN, ficha técnica, site do fabricante, Leroy Merlin, Casas dos Construtores. Cite o site de cada dado." Só 1 vez por produto; se ainda faltar, pare e avise no resumo final (não pesquise mais). NCM/CEST que vieram só de site de tabela (Bluesoft, Gainholder) confira com a "Class. Fiscal" do fornecedor antes de cadastrar.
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
