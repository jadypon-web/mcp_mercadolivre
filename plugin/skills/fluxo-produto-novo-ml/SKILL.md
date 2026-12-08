---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre. Use quando Khalil mandar um produto novo, um código da Eletroleste, ou pedir "fluxo completo", "faz tudo", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

# Produto novo: fotos → UpSeller → Mercado Livre

**Silêncio:** entre uma ferramenta e outra NÃO escreva nada, nem uma frase, nem ao terminar cada passo. Só a resposta final. Exceção: algo que impede continuar.

Khalil manda o produto (nome e, quase sempre, código da Eletroleste). Faça os 3 passos em sequência, sem perguntar e sem parar entre eles (nada de "quer que eu siga?"), respostas curtas em português. Cada passo também pode ser pedido sozinho; o que liga um ao outro é o **nome do produto** (fotos) e o **SKU** (ficha).

1. **Fotos:** `salvar_foto_produto` (Buscador de Fotos) com `produto` = nome mandado, `codigo` = código Eletroleste (salva a foto de lá também), `pasta` = subpasta de "Fotos d produtos" (padrão Utilitários), `quantidade` 2. Mínimo 3 fotos diferentes entre si; se vier repetida ou menos de 3, chame de novo pedindo mais. Guarde os nomes dos arquivos que ele devolver.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`. No fim ela grava a ficha (`salvar_ficha_produto`) com `nome_produto` igual ao do passo 1 e `fotos` = arquivos do passo 1.
3. **Mercado Livre:** skill `anunciar-mercado-livre` com o SKU do passo 2.

Vários produtos: faça o passo 1 de todos, depois o 2 de todos, depois o 3 (uma conferência na tela só, com todos os IDs).

Resposta final: só a tabela da skill de anúncio (com SKU e pasta das fotos). Sem lista de pendências, sem "pontos para conferir", sem perguntas: o que daria pendência você resolve antes de responder.
