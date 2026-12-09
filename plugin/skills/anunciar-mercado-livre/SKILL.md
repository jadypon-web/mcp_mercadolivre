---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
---

# Anunciar no Mercado Livre (JadyponHidro)

**Silêncio:** entre uma ferramenta e outra NÃO escreva nada, nem uma frase ("agora vou…", "achei…", "conferindo…"). Só a resposta final. Exceção: algo que impede continuar.

Pelas ferramentas do servidor Mercado Livre (API). Chrome só na conferência do passo 4. Produto passado = publicar direto, sem prévia e sem "posso publicar?". Português simples.

## Antes
- Precisa do SKU do UpSeller. Khalil mandou só o nome? `salvar_ficha_produto` sem `sku` lista as fichas recentes; pegue a certa. Sem ficha: rode antes a skill `cadastrar-produto-upseller-formulario`.
- Não anunciar: marca Tigre, caixas d'água, tanques, itens muito grandes. Nunca ligar ao catálogo.
- **Anúncio que JÁ ESTÁ NO AR: não mude nada (preço, título, atacado, características) sem o Khalil dizer "sim" com todas as letras.** Resposta dele ambígua, negativa ou irritada = NÃO mexa. Só pode direto: preencher característica vazia.

## Passo a passo (poucas chamadas)
1. `preparar_anuncio` com `ficha` = SKU. Lucro: **porcentagem que o Khalil fala ("20%") vai em `lucro_percent` e é SEMPRE sobre o CUSTO**; valor em reais em `lucro_reais`; sem lucro vale a regra padrão (R$ 5 abaixo de R$ 60, 10% do preço acima; produto barato com lucro pequeno demais: pode subir sozinho). Caixa d'água/Premium: `listing_type_id: gold_pro`. Volta: categoria, `vazias`, `sugestoes_ml`, fotos, `preco` (com atacado), `concorrentes` e `titulo_problemas`.
   - Categoria estranha? Use uma de `outras_categorias` e chame de novo com `category_id`.
   - **`titulo_problemas`: corrija AGORA**, sem perguntar: título novo no `create_item` (`title`), na ficha (`salvar_ficha_produto` com `sku` e `titulo`) e no UpSeller (campo "Nome do Produto", uma `javascript_tool`). Até 60 caracteres, só palavras de busca, sem repetir, sem número técnico (torque, kgf, código interno). Peso no título só se for capacidade de carga confirmada (aí ponha "Peso máximo suportado" nas `caracteristicas` da ficha).
   - `concorrentes.aviso`: guarde para UMA linha na resposta final. Não mude o lucro pedido.
   - `fotos` "NENHUMA": rode o Buscador de Fotos como no passo 1 do `fluxo-produto-novo-ml` (olhe a imagem, descarte as erradas) e salve na ficha (`salvar_ficha_produto` com `fotos`) só as conferidas. **Foto nunca é aproximada:** nada de link de imagem da internet direto no `pictures`, nada de foto de produto parecido.
2. Preencha TODAS as `vazias`, nenhuma em branco:
   - O que a ficha/descrição já diz e o que é óbvio do produto: direto.
   - `sugestoes_ml` que estiverem certas: use.
   - O resto: WebSearch pelo modelo exato (todas as buscas em paralelo; nunca google.com no Chrome). Ainda faltou: Gemini no Chrome, aba nova em `https://gemini.google.com/app`, UMA mensagem com nome, marca, modelo e TODAS as que faltam (vários anúncios: uma mensagem com todos); leia só a última resposta, sem print, e feche a aba. Ainda faltou: valor de produto muito parecido (mesma marca/linha, medidas arredondadas para cima). `perguntar_gemini` (API) só se Khalil disser que ativou o faturamento.
   - **Nunca invente** e nunca pegue de produto parecido: número INMETRO, capacidade de carga, voltagem, potência, pressão, certificação. Sem fonte: `value_id "-1"` (não se aplica) só se o produto realmente não tem; senão pesquise mais. Produto parecido vale só para peso, medidas e aparência.
   - Lista fechada: mande o nome do valor (`value_name`), o servidor acha o id. Número com unidade ("30 cm"). `value_id: "-1"` só quando a característica não existe no produto.
3. `create_item` UMA vez: `ficha`, `category_id`, `price` (= `preco.preco`), `available_quantity` (estoque da fonte; produto novo da Eletroleste: 25), `wholesale` = faixas de `preco.atacado` (`min_quantity` + `discount_percent`), `attributes` = só as do passo 2 (e `title` se corrigiu). A ficha já põe título, descrição, EAN, marca, modelo, embalagem, SKU, fotos, garantia de fábrica 3 meses, Flex e retirada. Recusou? Leia o motivo: vazias/título/contato no texto → corrija e chame de novo; **prejuízo** → use o preço do `preparar_anuncio`; **SKU já anunciado** → NÃO publique de novo (a tentativa anterior publicou), use o anúncio que já existe. `liberado_pelo_khalil` só se ele pediu com todas as letras.
   - Kit/caixa fechada: título começa pela quantidade total ("Kit 10 Joelhos…", "1500 Pregos…"); custo da ficha já é do kit.
   - Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax", marca Segurimax.
   - Variações (várias medidas): um anúncio só, `variations` com estoque de cada uma.
4. **Conferência na tela (obrigatória, NUNCA pule; sem ela a tarefa não terminou).** Faça UMA vez para TODOS os anúncios publicados agora, no Chrome do jadypon@gmail.com: aba nova, `navigate` para `https://vendedores.mercadolivre.com.br/anuncios?search=MLB111,MLB222` (todos os IDs separados por vírgula) e UMA `javascript_tool` (troque a lista `ids`, só números):
```
await new Promise(r=>setTimeout(r,6000));
const ids=['111','222'];
const bad=x=>{const s=getComputedStyle(x);return /error|negative|warning|alert|danger|--red/i.test(String(x.className.baseVal??x.className))||/rgb\((2\d\d|1[5-9]\d), ?\d{1,2}, ?\d{1,2}\)/.test(s.color+' '+s.fill)};
JSON.stringify(ids.map(id=>{const r=document.querySelector('.sll-list-grid-row--'+id);if(!r)return id+' NAO ACHEI';const p=r.querySelector('.sll-list-cell-price'),e=r.querySelector('.sll-list-cell-earnings');const t=p.innerText.replace(/\n/g,' ').trim();const al=[p,e].some(c=>[...c.querySelectorAll('*')].some(bad))||!/^R\$\s?[\d.,]+(\s+Com \d+ preços? de atacado)?$/.test(t);return id+' | '+t+' | recebe '+e.innerText.trim()+' | alerta '+(al?'SIM':'nao')}))
```
   - "NAO ACHEI": espere mais e rode de novo a mesma `javascript_tool`.
   - "recebe" diferente do `preco.voce_recebe` em mais de R$ 0,50: frete real = preço − `tarifa_total` − "recebe" da tela. `calcular_preco` com `ficha`, `category_id`, o mesmo lucro e `frete_vendedor` = esse valor; preço mudou → `update_item` com novo `price` e `wholesale` (anúncio criado agora nesta tarefa, pode) e rode a conferência de novo.
   - "alerta SIM": abra o tooltip do atacado (`find` "preços de atacado" do anúncio, clique) e leia o preço sugerido. Com sugestão: `set_wholesale_prices` com `price` sugerido naquela faixa, `calcular_preco` com `preco` para ver que sobra lucro, confira de novo. Sem sugestão: tire a faixa.
   - Característica ficou vazia (`allow_empty_optional`): editor `https://vendedores.mercadolivre.com.br/anuncios/<ID>/modificar`, "Sugerir características" e "Confirmar".
   - Feche a aba (`tabs_close`).

## Resposta final (curta, sem perguntas)
Alerta vermelho primeiro (onde, o que fez). Depois UMA tabela: anúncio (link) | preço | lucro | atacado | recebe (da tela) | alerta (da tela). Se `concorrentes.aviso` veio: uma linha. Mais nada: sem "pontos para conferir", sem "quer que eu…?", sem tarefa para o Khalil (título, UpSeller, regra: você resolve antes de responder).

Conta desconectada: `connect_account` (página local; nunca peça App ID ou senha no chat).
