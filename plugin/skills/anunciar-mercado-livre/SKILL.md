---
name: anunciar-mercado-livre
description: Criar e publicar anúncio da JadyponHidro no Mercado Livre pela API, puxando os dados do UpSeller (ficha do SKU) e as fotos já salvas. Use quando pedirem anunciar, publicar, "sobe no ML", "anuncia o SKU", criar anúncio, versão Premium, duplicar ou completar anúncio no Mercado Livre.
---

# Anunciar no Mercado Livre (JadyponHidro)

Publica pela API. Produto passado = publicar direto, sem prévia. Vários SKUs com ficha: `publicar_lote` + `status_lote` (skill fluxo-produto-novo-ml, passo 6). Abaixo, um anúncio só ou com variações.

## Limites (iguais nas 3 skills, valem acima de tudo)
- **Autorização:** produto novo já está autorizado do início ao fim. Não pergunte, não mande andamento. Responda só no final.
- **Pesquisa: só grátis e no máximo 3 tentativas por produto.** Casa Mimosa: `dados_fornecedor` primeiro. Depois `pesquisar_dados_produto` UMA vez (nome exato + marca + modelo + medida): ele troca as palavras sozinho e para. Voltou `parar_e_avisar` ou `PARAR`: não pesquise mais em lugar nenhum. Só se voltar `gemini_aviso` com `proximo_passo` (sem chave ou sem cota): Gemini do Chrome, no máximo 2 mensagens por produto.
- **O que faltou depois disso:** peso, medidas, NCM e CEST = valor de produto muito parecido, um pouco para cima (marque em `estimados`). EAN = nunca de parecido, nunca inventado: produto fica PENDENTE e vai para o resumo.
- **EAN:** o do fornecedor vale sem segunda fonte; se o catálogo do ML tem EXATAMENTE o mesmo produto, vale o do catálogo.
- **Fotos:** mínimo 3 diferentes do modelo exato, a do fornecedor primeiro. Faltou: IA de fotos do ML no editor (`script_fotos_ia`).
- **Anúncio já publicado:** preço, título, atacado, fotos e dados só com "sim" do Khalil. Junte tudo numa tabela e peça um "sim" só. Anúncio publicado nas últimas 24 h pelo plugin pode ser ajustado direto. Produto sem estoque no fornecedor: pause direto, sem perguntar.
- **Lote:** um produto travado não trava os outros. No final revise um por um e entregue UMA tabela.

## Passo a passo
0. Precisa da ficha do SKU. Só o nome? `salvar_ficha_produto` sem `sku` lista as recentes. Sem ficha: skill `cadastrar-produto-upseller-formulario`. Não anunciar Tigre, caixas d'água, tanques, cloro. Produto novo não se liga ao catálogo (ele mesmo liga depois).
1. `preparar_anuncio` com `ficha` = SKU (e o lucro, se ele disse: `lucro_reais`, `lucro_percent_custo` ou `lucro_percent_venda`; sem isso: R$ 5 abaixo de R$ 60, 10% do preço acima). Premium: `listing_type_id: gold_pro`. Categoria estranha: use uma de `outras_categorias` em `category_id`.
2. Preencha TODAS as `vazias`: primeiro o que a ficha diz e o óbvio do produto, depois `sugestoes_ml` certas, depois a pesquisa (limite acima). Lista fechada: mande o nome em `value_name`. Número com unidade ("30 cm"). `value_id: "-1"` só quando a característica não existe no produto.
3. `create_item` UMA vez: `ficha`, `category_id`, `price` (= `preco.preco`), `available_quantity` (produto novo da Eletroleste: 25), `wholesale` = faixas de `preco.atacado`, `attributes` = só as do passo 2. A ficha já põe título, descrição, EAN, marca, embalagem, SKU, fotos, garantia de fábrica 3 meses, Flex e retirada. Recusou: preencha o que ele lista e chame de novo.
   - `preco.frete_desconhecido`: não publique ainda; rode `preparar_anuncio` de novo.
   - Kit/caixa fechada: título começa pela quantidade total ("Kit 10 Joelhos…", "1500 Pregos…").
   - Galvanizados: "[Peça] [Ângulo/Tipo] Galvanizado [Medida] Rosca BSP [Fêmea/Macho] - Segurimax".
   - Várias medidas: um anúncio só, `variations` com estoque e EAN de cada uma.
   - Segundo anúncio do mesmo SKU (ex.: versão Premium) só se ele pediu: `outro_anuncio_mesmo_sku: true` e título refeito.
4. **Conferência:** uma aba em `https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, espere ~8 s, só `find`, sem print.
   - "Você recebe" diferente do calculado em mais de R$ 0,50: envio real = preço − `tarifa_total` − "Você recebe" da tela. `calcular_preco` com `frete_vendedor` = esse valor; se mudar, `update_item` com preço e `wholesale` novos.
   - Exclamação vermelha no atacado: `set_wholesale_prices` com o preço sugerido pelo ML, se ainda sobra lucro. Sem sugestão: tire a faixa.
   - `FALTA_FOTO`: `script_fotos_ia` no editor.

## Resposta final (curta)
Alerta vermelho primeiro (onde, motivo, o que fez). Depois link, preço, "Você recebe", lucro, atacado, fotos, o que foi estimado e o que ficou pendente.

Conta desconectada: `connect_account` (página local; nunca peça App ID ou senha no chat).
