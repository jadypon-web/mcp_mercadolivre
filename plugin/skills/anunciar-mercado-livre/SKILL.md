---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
---

# Anunciar no Mercado Livre (JadyponHidro)

**Comunicação:** trabalhe em silêncio. Nada de avisos entre os passos ("agora vou…", "achei X…"); só a resposta final. Exceção: algo que impede continuar.

Pelas ferramentas do servidor Mercado Livre (API). Chrome só na conferência final. Produto passado = publicar direto, sem prévia e sem "posso publicar?". Português simples.

## Antes
- Precisa do SKU do UpSeller. Khalil mandou só o nome? `salvar_ficha_produto` sem `sku` lista as fichas recentes; pegue a certa. Sem ficha: rode antes a skill `cadastrar-produto-upseller-formulario`.
- Não anunciar: marca Tigre, caixas d'água, tanques, itens muito grandes. Nunca ligar ao catálogo.
- Anúncio JÁ EXISTENTE: autorização antes de mudar preço, título ou dados (completar o vazio pode direto).

## Passo a passo (poucas chamadas)
1. `preparar_anuncio` com `ficha` = SKU (e o lucro, se Khalil disse. **Porcentagem que o Khalil fala ("20%") é SEMPRE sobre o CUSTO: `lucro_percent_custo`**; valor em reais: `lucro_reais`; sem lucro vale a regra padrão: R$ 5 abaixo de R$ 60, 10% do preço acima. Produto barato com lucro pequeno demais: pode subir o lucro sozinho). Caixa d'água/Premium: `listing_type_id: gold_pro`. Ele devolve categoria, `vazias`, `sugestoes_ml`, fotos e `preco` (com atacado).
   - Categoria estranha? Use uma de `outras_categorias` e chame de novo com `category_id`.
   - Título com aviso de tamanho: encurte mantendo as palavras de busca e mande `title`.
   - `fotos` "NENHUMA": rode o Buscador de Fotos (`salvar_foto_produto`, mínimo 3) e siga.
2. Preencha TODAS as `vazias`, nenhuma em branco:
   - O que a ficha/descrição já diz e o que é óbvio do produto: direto.
   - `sugestoes_ml` que estiverem certas: use.
   - O resto: WebSearch pelo modelo exato (todas as buscas em paralelo). Ainda faltou: Gemini no Chrome, aba nova em `https://gemini.google.com/app`, UMA mensagem com nome, marca, modelo e TODAS as que faltam (vários anúncios: uma mensagem com todos); leia só a última resposta, sem print, e feche a aba. Ainda faltou: valor de produto muito parecido (mesma marca/linha, arredonde medidas para cima). `perguntar_gemini` (API) só se Khalil disser que ativou o faturamento.
   - Lista fechada: mande o nome do valor (`value_name`), o servidor acha o id. Número com unidade ("30 cm"). `value_id: "-1"` só quando a característica não existe no produto.
3. `create_item` UMA vez: `ficha`, `category_id`, `price` (= `preco.preco`), `available_quantity` (estoque da fonte; produto novo da Eletroleste: 25), `wholesale` = faixas de `preco.atacado` (`min_quantity` + `discount_percent`), `attributes` = só as que você preencheu no passo 2. A ficha já põe título, descrição, EAN, marca, modelo, embalagem, SKU, fotos, garantia de fábrica 3 meses, Flex e retirada. Se ele recusar listando vazias, preencha essas e chame de novo.
   - Kit/caixa fechada: título começa pela quantidade total ("Kit 10 Joelhos…", "1500 Pregos…"); custo da ficha já é do kit.
   - Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax", marca Segurimax.
   - Variações (várias medidas): um anúncio só, `variations` com estoque de cada uma.
3b. **Concorrência:** UMA `search_products` com o título; se o seu preço ficar acima do mais caro dos concorrentes do mesmo produto, diga numa linha na resposta final (sem pergunta, sem mudar o lucro pedido).
3c. Título da ficha ruim (número solto, palavra repetida, sentido errado)? Corrija no anúncio E na ficha (`salvar_ficha_produto` com `titulo`) E no UpSeller (campo "Nome do Produto", uma chamada `javascript_tool`). Nunca deixe isso como tarefa para o Khalil.
4. **Conferência (obrigatória, NUNCA pule, faz parte da resposta):** uma aba no Chrome (jadypon@gmail.com) em `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, espere ~8 s. Sem print: use `find` para "Você recebe" do anúncio e `find` para "exclamação/alerta vermelho no preço de atacado ou no anúncio".
   - "Você recebe" diferente do `preco.voce_recebe` em mais de R$ 0,50 (ou `frete_fonte` pedindo para conferir): custo de envio real = preço − `tarifa_total` − "Você recebe" da tela. Chame `calcular_preco` com `ficha`, `category_id`, o lucro pedido e `frete_vendedor` = esse valor; se o preço mudar, `update_item` com o novo preço e o `wholesale` novo, e confira a tela de novo.
   - Exclamação vermelha no atacado com preço sugerido pelo ML: coloque o preço sugerido (`set_wholesale_prices` com `price` naquela faixa), confira que ainda sobra lucro (`calcular_preco` com `preco`) e que o alerta sumiu. Alerta sem sugestão: tire a faixa.
   - Só se alguma característica ficou vazia (publicada com `allow_empty_optional`): no editor `https://vendedores.mercadolivre.com.br/anuncios/<ID>/modificar`, botão "Sugerir características" da seção vazia e "Confirmar".
   - Feche a aba.

## Resposta final (curta, sem perguntas)
Alerta vermelho primeiro (onde, motivo, o que fez). Depois uma tabela: anúncio | preço | lucro | atacado | "Você recebe" LIDO NA TELA | alerta (sim/não, lido na tela). As duas últimas colunas só existem se a conferência do passo 4 foi feita: sem elas a tarefa não terminou. Nada de listas de "confira isso"; dúvida se resolve pesquisando antes. Não repita o anúncio no chat. Feche as abas que abriu.

Conta desconectada: `connect_account` (página local; nunca peça App ID ou senha no chat).
