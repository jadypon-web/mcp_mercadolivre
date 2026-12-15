---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
---

## Regras de execução (valem sempre, em todo anúncio e todo lote)

1. **Trabalhe em silêncio.** Não dê atualização de passo, não narre o que está fazendo, não peça confirmação no meio. Khalil está em outra tarefa e isso gasta token. Só escreva no final.
2. **Vá até o final.** Complete TODAS as características, a descrição, o EAN, o NCM, o CEST, o peso, as medidas, as fotos e o preço de TODOS os anúncios do pedido. Nenhum campo em branco, nenhum anúncio largado pela metade. Se faltar dado, insista (pesquisa, depois outras fontes) até achar; só marque "pendente" quando todas as fontes falharem.
3. **Revise um por um no fim.** Depois de terminar todos, passe por cada anúncio na ordem e confira: título, EAN, características e descrição preenchidas, 3 fotos ou mais (primeira = foto principal, modelo exato), preço e atacado (sem exclamação vermelha). Corrija o que achar errado antes de entregar.
4. **Entregue um resumo único**: por anúncio, uma linha (SKU, link, preço, ok/pendente e o motivo). Nada além disso.

# Anunciar no Mercado Livre (JadyponHidro)

Pelas ferramentas do servidor Mercado Livre (API). Chrome só na conferência final. Produto passado = publicar direto, sem prévia e sem "posso publicar?". Português simples.

## Antes
- Precisa do SKU do UpSeller. Khalil mandou só o nome? `salvar_ficha_produto` sem `sku` lista as fichas recentes; pegue a certa. Sem ficha: rode antes a skill `cadastrar-produto-upseller-formulario`.
- Não anunciar: marca Tigre, caixas d'água, tanques, itens muito grandes. Nunca ligar ao catálogo.
- Anúncio JÁ EXISTENTE: autorização antes de mudar preço, título ou dados (completar o vazio pode direto).

## Passo a passo (poucas chamadas)
1. `preparar_anuncio` com `ficha` = SKU (e o lucro, se Khalil disse: `lucro_reais`, `lucro_percent_custo` ou `lucro_percent_venda`; sem lucro vale a regra padrão: R$ 5 abaixo de R$ 60, 10% do preço acima. Produto barato com lucro pequeno demais: pode subir o lucro sozinho). Caixa d'água/Premium: `listing_type_id: gold_pro`. Ele devolve categoria, `vazias`, `sugestoes_ml`, fotos e `preco` (com atacado).
   - Categoria estranha? Use uma de `outras_categorias` e chame de novo com `category_id`.
   - Título com aviso de tamanho: encurte mantendo as palavras de busca e mande `title`.
   - `fotos` "NENHUMA": rode o Buscador de Fotos (`salvar_foto_produto`, mínimo 3) e siga.
2. Preencha TODAS as `vazias`, nenhuma em branco:
   - O que a ficha/descrição já diz e o que é óbvio do produto: direto.
   - `sugestoes_ml` que estiverem certas: use.
   - O resto: PRIMEIRO `pesquisar_dados_produto` (feita pelo plugin com o Gemini pago + Google: ele mesmo insiste até 6 rodadas só no que faltou; devolve poucas linhas e `fotos_paginas` com páginas de fotos do modelo exato; uma chamada por produto, todas em paralelo; campo `parecido:true` serve para peso/medidas, nunca para EAN). Ainda faltou: WebSearch pelo modelo exato (todas as buscas em paralelo). Ainda faltou: Gemini no Chrome (última opção), aba nova em `https://gemini.google.com/app`, UMA mensagem com nome, marca, modelo e TODAS as que faltam (vários anúncios: uma mensagem com todos); leia só a última resposta, sem print, e feche a aba. Ainda faltou: valor de produto muito parecido (mesma marca/linha, arredonde medidas para cima).

   **Regra do EAN em conflito (Khalil):** se o catálogo do Mercado Livre sugere um produto que é EXATAMENTE o mesmo (mesma marca, modelo, cor e medida), use o EAN do catálogo dele, mesmo que o Gemini ou outra fonte diga outro. Assim não dá conflito com o ML. `pesquisar_dados_produto` já faz isso sozinho (fonte "catálogo Mercado Livre (mesmo produto)"; o EAN descartado vem em `ean_gemini_divergente`). Só não use o EAN do catálogo se o produto for outro modelo, cor ou medida.

**Regra de insistência (vale para toda pesquisa de dados):** nenhuma fonte desiste na primeira. Se `pesquisar_dados_produto`, o WebSearch ou o Gemini não responderem ou responderem incompleto/"não sei", INSISTA: repita a pergunta (até 3 vezes por fonte), reenviando só o que faltou, e só então passe para a próxima fonte. Ordem: `pesquisar_dados_produto` (que já insiste sozinho com o Gemini, até 6 rodadas) → WebSearch → Gemini no Chrome → produto muito parecido (só peso/medidas). Não termine com campo vazio.
   
   **Mensagem padrão para o Gemini (cole inteira, preenchendo os colchetes; vários produtos: uma lista numerada na mesma mensagem):**
   "Produto: [nome exato], marca [marca], código/modelo [código]. Pesquise na internet e responda, em lista, TODOS estes dados do produto EXATO: 1) EAN/código de barras (GTIN) e o site onde achou; 2) peso da embalagem em gramas; 3) comprimento x largura x altura da embalagem em cm; 4) NCM; 5) CEST; 6) material; 7) cor; 8) diâmetro/bitola. Para cada dado diga o site de onde veio. Se não achar o exato, diga qual produto mais parecido da mesma marca/linha usou e o que muda. Nunca invente EAN. Se algum dado faltar, pesquise de novo até achar e só então responda."
   Se a resposta vier incompleta: mande "Faltou: [campos]. Pesquise de novo e responda só esses, com o site de cada um." (até 3 vezes).
   - Lista fechada: mande o nome do valor (`value_name`), o servidor acha o id. Número com unidade ("30 cm"). `value_id: "-1"` só quando a característica não existe no produto.
3. `create_item` UMA vez: `ficha`, `category_id`, `price` (= `preco.preco`), `available_quantity` (estoque da fonte; produto novo da Eletroleste: 25), `wholesale` = faixas de `preco.atacado` (`min_quantity` + `discount_percent`), `attributes` = só as que você preencheu no passo 2. A ficha já põe título, descrição, EAN, marca, modelo, embalagem, SKU, fotos, garantia de fábrica 3 meses, Flex e retirada. Se ele recusar listando vazias, preencha essas e chame de novo.
   - Kit/caixa fechada: título começa pela quantidade total ("Kit 10 Joelhos…", "1500 Pregos…"); custo da ficha já é do kit.
   - Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax", marca Segurimax.
   - Variações (várias medidas): um anúncio só, `variations` com estoque de cada uma.
4. **Conferência (obrigatória, barata):** uma aba no Chrome (jadypon@gmail.com) em `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, espere ~8 s. Sem print: use `find` para "Você recebe" do anúncio e `find` para "exclamação/alerta vermelho no preço de atacado ou no anúncio".
   - "Você recebe" diferente do `preco.voce_recebe` em mais de R$ 0,50 (ou `frete_fonte` pedindo para conferir): custo de envio real = preço − `tarifa_total` − "Você recebe" da tela. Chame `calcular_preco` com `ficha`, `category_id`, o lucro pedido e `frete_vendedor` = esse valor; se o preço mudar, `update_item` com o novo preço e o `wholesale` novo, e confira a tela de novo.
   - Exclamação vermelha no atacado com preço sugerido pelo ML: coloque o preço sugerido (`set_wholesale_prices` com `price` naquela faixa), confira que ainda sobra lucro (`calcular_preco` com `preco`) e que o alerta sumiu. Alerta sem sugestão: tire a faixa.
   - Só se alguma característica ficou vazia (publicada com `allow_empty_optional`): no editor `https://vendedores.mercadolivre.com.br/anuncios/<ID>/modificar`, botão "Sugerir características" da seção vazia e "Confirmar".
   - Feche a aba.

## Resposta final (curta)
Alerta vermelho primeiro (onde, motivo, o que fez). Depois: link, preço, "Você recebe", lucro, atacado, o que veio de estimativa/produto parecido. Não repita o anúncio no chat.

Conta desconectada: `connect_account` (página local; nunca peça App ID ou senha no chat).
