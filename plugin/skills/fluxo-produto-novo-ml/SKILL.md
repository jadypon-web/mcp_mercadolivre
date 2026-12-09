---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre. Use quando Khalil mandar um produto novo, um código da Eletroleste, ou pedir "fluxo completo", "faz tudo", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

# Produto novo: fotos → UpSeller → Mercado Livre

**Silêncio:** entre uma ferramenta e outra NÃO escreva nada, nem uma frase, nem ao terminar cada passo. Só a resposta final. Exceção: algo que impede continuar.

Khalil manda o produto (nome e, quase sempre, código da Eletroleste). Faça os 3 passos em sequência, sem perguntar e sem parar entre eles (nada de "quer que eu siga?"), respostas curtas em português. Cada passo também pode ser pedido sozinho; o que liga um ao outro é o **nome do produto** (fotos) e o **SKU** (ficha).

1. **Fotos (a única coisa que NUNCA pode ser aproximada):** `salvar_foto_produto` (Buscador de Fotos) com `produto` = tipo primeiro + medida + marca (ex.: "Soquete Vela 21mm Waft"), `marca`, `modelo` (código do fabricante, se souber), `codigo` = código Eletroleste, `pasta` (padrão Utilitários), `quantidade` 2.
   - Ele devolve a lista e UMA imagem com todas as fotos. **OLHE a imagem.** Qualquer foto que não seja EXATAMENTE o produto (pessoa, outro produto, outra marca, outra medida, desenho, logotipo, foto com texto/preço de loja) → `descartar_fotos` com esses arquivos.
   - Menos de 3 corretas: chame de novo com outro nome (nome do fabricante, código). Nunca complete com foto parecida, de outra marca ou da internet direto. Depois de 2 tentativas, siga com as corretas que tiver (mínimo 1) e diga numa linha na resposta final quantas fotos o anúncio ficou.
   - Guarde SÓ os arquivos conferidos: eles vão em `fotos` da ficha. Nenhuma outra imagem entra no anúncio.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`. No fim ela grava a ficha (`salvar_ficha_produto`) com `nome_produto` igual ao do passo 1 e `fotos` = arquivos do passo 1.
3. **Mercado Livre:** skill `anunciar-mercado-livre` com o SKU do passo 2.

Vários produtos: faça o passo 1 de todos, depois o 2 de todos, depois o 3 (uma conferência na tela só, com todos os IDs).

Resposta final: só a tabela da skill de anúncio (com SKU e pasta das fotos). Sem lista de pendências, sem "pontos para conferir", sem perguntas: o que daria pendência você resolve antes de responder.
