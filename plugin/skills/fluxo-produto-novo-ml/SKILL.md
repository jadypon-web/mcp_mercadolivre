---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre, um produto ou lote de 20. Use quando Khalil mandar produto novo, código da Eletroleste ou da Casa Mimosa, ou pedir "fluxo completo", "faz tudo", "lote", "20 produtos", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

# Produto novo: fornecedor → dados → fotos → UpSeller → Mercado Livre

## Limites (iguais nas 3 skills, valem acima de tudo)
- **Autorização:** produto novo já está autorizado do início ao fim. Não pergunte, não mande andamento. Responda só no final.
- **Pesquisa: só grátis e no máximo 3 tentativas por produto.** Casa Mimosa: `dados_fornecedor` primeiro. Depois `pesquisar_dados_produto` UMA vez (nome exato + marca + modelo + medida): ele troca as palavras sozinho e para. Voltou `parar_e_avisar` ou `PARAR`: não pesquise mais em lugar nenhum. Só se voltar `gemini_aviso` com `proximo_passo` (sem chave ou sem cota): Gemini do Chrome, no máximo 2 mensagens por produto.
- **O que faltou depois disso:** peso, medidas, NCM e CEST = valor de produto muito parecido, um pouco para cima (marque em `estimados`). EAN = nunca de parecido, nunca inventado: produto fica PENDENTE e vai para o resumo.
- **EAN:** o do fornecedor vale sem segunda fonte; se o catálogo do ML tem EXATAMENTE o mesmo produto, vale o do catálogo.
- **Fotos:** mínimo 3 diferentes do modelo exato, a do fornecedor primeiro. Faltou: IA de fotos do ML no editor (`script_fotos_ia`).
- **Anúncio já publicado:** preço, título, atacado, fotos e dados só com "sim" do Khalil. Junte tudo numa tabela e peça um "sim" só. Anúncio publicado nas últimas 24 h pelo plugin pode ser ajustado direto. Produto sem estoque no fornecedor: pause direto, sem perguntar.
- **Lote:** um produto travado não trava os outros. No final revise um por um e entregue UMA tabela.

## Passo a passo (1 a 20 produtos numa vez só)
1. **Escolha** (quando ele pede "20 produtos", quem escolhe é você; prefira linha/marca que ele ainda não anuncia).
   - Casa Mimosa: `dados_fornecedor` por termo. Só entra `retirada` = imediata. ENCOMENDA ou não confirmado: descarte.
   - Eletroleste: UM `javascript_tool` na busca do site logado lê código, preço azul (o maior) e Emb. de vários itens. Emb. PC0025 = kit de 25.
   - `avaliar_produtos_candidatos` UMA vez para tirar o que ele já anuncia. Concorrente mais barato não é motivo para descartar.
   - Fora: Tigre, caixas d'água, tanques, cloro, itens muito grandes (piscina pode).
2. **`preparar_lote`** com todos numa chamada (nome, marca, modelo, referencia; Eletroleste também `custo` da unidade e `quantidade_kit`) → `status_lote` até pronto. Baixa as fotos do fornecedor, pesquisa os dados, escreve título e descrição, cria o SKU e calcula o preço. Rodar de novo reaproveita a ficha, não cria outro SKU.
3. **FALTA:** título/descrição você escreve com os dados da linha; medida/NCM/CEST de produto parecido; grave com `salvar_ficha_produto`. Sem EAN: PENDENTE.
4. **Fotos:** as do fornecedor já estão na ficha. Só com `fotos_fornecedor` = 0 use o Buscador (`salvar_foto_produto`, no máximo 2 chamadas) e olhe a imagem: descarte repetida, logo, desenho técnico, ambiente e outro modelo.
5. **UpSeller:** `script_upseller` de 3 em 3 (categoria: Água Fria, Ferramentas, Utilidades…) → `javascript_tool` numa aba de `https://app.upseller.com/pt/products/product-list?productType=single`. Leia só a linha de resultado. "SKU duplicado": SKU + 1, salve a ficha e rode de novo.
6. **Mercado Livre:** `publicar_lote` com os SKUs → `status_lote` até pronto. Ele confere se o SKU já tem anúncio, preenche as características e põe preço, atacado e Flex. Erro de característica: complete só o que o erro lista e `create_item` UMA vez.
7. **FALTA_FOTO:** `https://www.mercadolivre.com.br/anuncios/<ID>/modificar` + `script_fotos_ia` até 3 fotos; `get_item` e, se a 1ª não for a do fornecedor, `update_item` com a ordem certa.
8. **Conferência no painel** (`https://vendedores.mercadolivre.com.br/anuncios?search=<ID>`, com `find`, sem print): exclamação vermelha no atacado = `set_wholesale_prices` com o preço sugerido pelo ML, se ainda sobra lucro (sem sugestão: tire a faixa). Linha com `conferir_voce_recebe`: compare o "Você recebe" da tela.
9. **Tabela final:** SKU | título | link | preço | Você recebe | fotos | atacado | ok ou PENDENTE (o que faltou). Alerta vermelho primeiro.

## Outras tarefas
- "Confere o estoque": `conferir_estoque_fornecedor` com `pausar=true` (Casa Mimosa) → resumo do que pausou. Eletroleste: confira pelo site logado e `update_item_status` pause.
- Resposta do lote se perdeu: `status_lote` com `tudo=true`.
