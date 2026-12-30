---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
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
   - O resto: **Pesquisa de dados (tudo grátis, no máximo 3 tentativas por produto):** 1º `pesquisar_dados_produto`, UMA vez por produto, com nome + marca + modelo + código do fabricante + medida (e `marca`/`modelo`); ele pesquisa de graça, o Gemini grátis lê as páginas, troca as palavras a cada tentativa e para na 3ª. Não chame de novo para o mesmo produto. `perguntar_gemini` (grátis) só para uma dúvida que a pesquisa não cobre, também no máximo 3 por produto. 2º Só se voltar `gemini_aviso` (sem cota/sem chave): Gemini grátis no Chrome (aba nova em https://gemini.google.com/app), com a pergunta padrão abaixo, UMA por produto, com nome exato, marca, modelo, código e medida e TODOS os dados que faltam; leia só a última resposta e feche a aba no fim do lote. Veio incompleto: no máximo mais 1 mensagem "Faltou", com outras palavras (2 mensagens por produto, no total). 3º Voltou `parar_e_avisar` ou ainda falta: pare de pesquisar esse produto. Peso/medidas/NCM/CEST: valor de produto muito parecido (sem pesquisar de novo). EAN: produto pendente, avisado no resumo final com o dado que faltou.

**Pergunta padrão ao Gemini grátis no Chrome (use SEMPRE esta, preenchida; uma por produto):**

> Produto: [nome exato], marca [marca], modelo/código [código do fabricante], código do fornecedor [código Eletroleste/Mimosa]. Pesquise no Google (Brasil) e me dê TODOS estes dados, cada um com o site de onde veio: 1) EAN/GTIN de 13 dígitos da unidade (não da caixa master); 2) peso EMBALADO em gramas; 3) medidas da EMBALAGEM C x L x A em cm; 4) NCM de 8 dígitos; 5) CEST de 7 dígitos; 6) material; 7) cor; 8) diâmetro/bitola/voltagem/potência se houver. Procure primeiro no site do fabricante e na ficha técnica em PDF, depois Leroy Merlin, Telhanorte, Mercado Livre, Amazon e lojas de material. NÃO responda "não encontrado" antes de tentar pelo menos 4 sites diferentes e o código do modelo junto com "EAN". Se o modelo exato não publicar peso, medidas, NCM ou CEST, dê o de um produto MUITO parecido (mesma marca e linha, mesmo tamanho) e diga qual é. EAN nunca de produto parecido e nunca inventado: se não achar, diga "EAN não achado". Responda em lista, um item por linha.

**Se vier incompleto**, mande só isto (na mesma conversa, não repita tudo): "Faltou: [campos]. Pesquise de novo com outros termos: [código do modelo] + EAN, ficha técnica, site do fabricante, Leroy Merlin, Casas dos Construtores. Cite o site de cada dado." Só 1 vez por produto; se ainda faltar, pare e avise no resumo final (não pesquise mais). NCM/CEST que vieram só de site de tabela (Bluesoft, Gainholder) confira com a "Class. Fiscal" do fornecedor antes de cadastrar.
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
