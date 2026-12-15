---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre. Use quando Khalil mandar um produto novo, um código da Eletroleste, ou pedir "fluxo completo", "faz tudo", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

# Produto novo: fotos → UpSeller → Mercado Livre

Khalil manda o produto (nome e, quase sempre, código da Eletroleste). Faça os 3 passos em sequência, sem perguntar, respostas curtas em português. Cada passo também pode ser pedido sozinho; o que liga um ao outro é o **nome do produto** (fotos) e o **SKU** (ficha).

1. **Fotos:** `salvar_foto_produto` (Buscador de Fotos) com `produto` = nome mandado, `codigo` = código Eletroleste (salva a foto de lá também), `pasta` = subpasta de "Fotos d produtos" (padrão Utilitários), `quantidade` 2. Mínimo 3 fotos diferentes entre si; se vier repetida ou menos de 3, chame de novo pedindo mais. Guarde os nomes dos arquivos que ele devolver.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`. No fim ela grava a ficha (`salvar_ficha_produto`) com `nome_produto` igual ao do passo 1 e `fotos` = arquivos do passo 1.
3. **Mercado Livre:** skill `anunciar-mercado-livre` com o SKU do passo 2.

Resposta final, curta: pasta das fotos, SKU, link do anúncio, preço, "Você recebe", atacado e pendências (alerta vermelho em primeiro).

## Lote de produtos novos (quando Khalil pede "20 produtos" e você escolhe)

Se este chat disser "Unknown skill", chame `ler_skill` (nome da skill) e siga o texto: ela funciona em qualquer chat com o plugin.

1. Levante candidatos na Eletroleste lendo SÓ nome, código e preço (use `javascript_tool` devolvendo uma lista curta em JSON; nunca leia a página inteira, gasta token). Use o preço AZUL (maior) como custo. Varra várias categorias (bombas, torneiras, válvulas de descarga, filtros, louças, caixas d'água, chuveiros, conexões grandes, ferramentas).
2. Preço de venda: calcule com `calcular_preco` (custo → preço). Fique com os de preço de venda no patamar pedido (ex.: acima de R$200).
3. Duplicados: chame UMA vez `avaliar_produtos_candidatos` com os nomes. Se ela disser que a API do Mercado Livre bloqueou a lista (fonte "fichas locais" ou "nenhuma"), confira UMA vez no painel do Mercado Livre pelo Chrome (busca por título/SKU) só os candidatos finais. `search_products` e `get_my_items` sem filtro estão bloqueados pelo Mercado Livre: não use. Demanda/vendidos: a API quase nunca devolve; NÃO exija isso. Prefira produtos que existem no catálogo (`catalogo` preenchido).
4. Faça o fluxo de cada um. Se faltar EAN depois de `pesquisar_dados_produto`, WebSearch (3x) e Gemini no Chrome (3x), marque o produto como pendente e SIGA para o próximo. Não pare o lote nem espere resposta minha.
