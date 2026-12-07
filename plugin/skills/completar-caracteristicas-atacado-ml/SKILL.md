---
name: "completar-caracteristicas-atacado-ml"
description: "Depois de criar ou publicar anúncio no Mercado Livre: completar e sugerir características, conferir preço de atacado e avisar se houver exclamação vermelha."
---

# Completar características + conferir atacado e exclamação vermelha

Rode **automaticamente, logo depois de cada `create_item`**, sem o usuário pedir. Objetivo: nenhuma característica (nem opcional) em branco, atacado correto e nenhum alerta vermelho sem o usuário saber.

## Regras

- Use o Chrome logado em jadypon@gmail.com (Claude in Chrome). Carregue as ferramentas do Chrome numa única busca (ToolSearch). Abra uma aba nova e feche ao terminar. A Parte 2 sempre precisa do Chrome (a exclamação vermelha só aparece na tela).
- Economize tokens: use `find` e cliques por referência (`ref`); print só quando precisar (escala 0.6). Várias ações seguidas no mesmo `browser_batch`.
- Vários anúncios no mesmo pedido: faça um depois do outro na mesma aba.
- Nunca invente valor. O que a IA do ML não preencher, pesquise (ficha do UpSeller, descrição do anúncio, pesquisa pelo modelo exato). Não desista na primeira busca: pergunte ao Gemini (escada da skill `cadastrar-produto-upseller-formulario`, seção "Nunca desistir") e, se ainda faltar, use o de produto muito semelhante antes de deixar vazio. Só deixe em branco o que realmente não existe, e avise.

## Parte 1: características

0. Pule o editor se der: `quality.complete = true` no retorno do `create_item`/`update_item` (ou `check_listing_quality`), sem característica vazia, nem obrigatória nem opcional. Então vá direto à Parte 2 e não carregue o Chrome para isto. Se houver vazias, preencha o que der por pesquisa com `update_item` (passo 5) e só abra o editor para o que sobrar.

1. Abra `https://vendedores.mercadolivre.com.br/anuncios/<ID, ex. MLB123>/modificar`. O ML redireciona para o editor (`...user_product_item_detail_form?item_id=<ID>`). Espere 3 s.
2. As seções ficam recolhidas. Há dois botões "Sugerir características": **Características principais** (costuma já vir completo) e **Características secundárias** (opcionais, geralmente vazio). Use `find` com "Sugerir características".
3. Em cada seção com "Você tem 0 características completas" ou campos vazios: role até ela, abra se estiver recolhida, clique em **Sugerir características**, espere ~5 s (campos da IA ganham o selo "Gerado por inteligência artificial") e clique em **Confirmar** da mesma seção (botão azul no fim da seção; use `find` e escolha o que estiver habilitado). O Confirmar já salva: aparece o aviso "Atualizando a variação do seu anúncio" no canto da tela. Não há botão de salvar geral.
4. Confira o que ficou vazio (textos sem valor, Sim/Não sem seleção) e **o que ficou errado** (valor que não bate com o produto, a descrição ou a ficha do UpSeller). Corrija. A IA do ML costuma deixar de fora materiais e algumas opções Sim/Não.
5. Complete e corrija pesquisando, usando `get_item` e `update_item` com `attributes` (por API). Lista fechada: use `value_id` (`get_category_attributes` com `value_filter`). Exemplos: material da cabeça/cabo, cor, voltagem, comprimento.
6. Marque "Não se aplica" só quando a característica realmente não existe. Na dúvida, deixe e avise.

## Parte 2: conferir atacado e exclamação vermelha (obrigatório)

1. Abra a Gestão de anúncios: `https://vendedores.mercadolivre.com.br/anuncios?search=<ID ou SKU>` (espere ~10 s; a tela pode demorar a atualizar).
2. Confira o **preço de atacado**: as faixas existem e batem com o que foi configurado (ex.: 3+ = 5%), com os valores certos. Também confira com `get_item` se `wholesale`/preços por quantidade estão ativos. Se faltar ou estiver errado, corrija com `set_wholesale_prices` ou `update_item` e confira de novo. Se alguma faixa der aviso, tire a faixa (não force) e avise.
3. Procure **exclamação vermelha** (ícone de alerta vermelho) no anúncio, no preço de atacado, na qualidade ou em qualquer campo do editor. Se houver, abra o aviso (passe o mouse ou clique no ícone) e leia o motivo.
4. **Se a exclamação vermelha estiver no preço de atacado e o Mercado Livre sugerir um preço, COLOQUE o preço sugerido pelo ML** (na faixa que mostra o alerta), sem perguntar ao usuário. Aplique pelo editor/Gestão ou com `set_wholesale_prices`/`update_item` (passando o preço sugerido), e confira de novo até o alerta sumir. Depois confira se ainda sobra lucro em todas as faixas; se a faixa ficar sem lucro, avise.
5. **Se houver exclamação vermelha, AVISE o usuário no relatório final**, em destaque no começo: ID do anúncio, onde aparece, o texto do motivo, o preço que o ML sugeriu e o que você já aplicou ou tentou corrigir. Nunca deixe passar em silêncio.
6. Se não houver nenhuma, diga em uma linha: "Atacado conferido, sem exclamação vermelha".

## Fechamento

Feche a aba. Relatório curto em português simples: (1) alerta vermelho, se houver, em primeiro lugar; (2) características que a IA do ML preencheu; (3) o que você completou ou corrigiu por pesquisa (com a fonte); (4) atacado conferido; (5) o que ficou sem dado.