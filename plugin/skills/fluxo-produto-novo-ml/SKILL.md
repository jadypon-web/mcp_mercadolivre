---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre. Use quando Khalil mandar um produto novo, um código da Eletroleste, ou pedir "fluxo completo", "faz tudo", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
---

## Regras de execução (valem sempre)

1. **Trabalhe em silêncio.** Sem atualização de passo e sem pedir confirmação no meio. Só escreva no final.
2. **Vá até o final.** Complete TODAS as características, descrição, EAN, NCM, CEST, peso, medidas, fotos e preço de TODOS os anúncios. Se faltar dado, insista até achar; só marque "pendente" quando todas as fontes falharem.
3. **Revise um por um no fim** (título, EAN, características, descrição, 3 fotos ou mais com a principal primeiro, preço, atacado sem exclamação vermelha) e corrija antes de entregar.
4. **Um resumo único**, uma linha por anúncio: SKU, link, preço, ok/pendente e o motivo.
5. **Lote de 20:** execute em 4 rodadas de 5 sem parar: pesquisa, fotos, UpSeller, anúncio e revisão dos 5; corrija; só então a rodada seguinte. Produto sem EAN fica pendente e não trava o lote.
6. **EAN em conflito:** se o catálogo do Mercado Livre sugere um produto EXATAMENTE igual (marca, modelo, cor, medida), use o EAN do catálogo dele, mesmo que outra fonte diga outro. Se for outro modelo/cor/medida, não use.
7. **Nunca desista e nunca diga "não consegui achar".** O Gemini pago é ilimitado (Khalil comprou crédito justamente para isso). Faltou dado: pergunte de novo, só o que faltou, com outros termos e outros sites, quantas vezes for preciso, até achar. Não devolva campo vazio nem resposta "não achei". Não mande atualizações de andamento: responda UMA vez, quando tudo estiver pronto e revisado.

# Produto novo: fotos → UpSeller → Mercado Livre

Khalil manda o produto (nome e, quase sempre, código da Eletroleste). Faça os 3 passos em sequência, sem perguntar, respostas curtas em português. Cada passo também pode ser pedido sozinho; o que liga um ao outro é o **nome do produto** (fotos) e o **SKU** (ficha).

1. **Fotos:** `salvar_foto_produto` (Buscador de Fotos) com `produto` = nome mandado, `codigo` = código Eletroleste (salva a foto de lá também), `pasta` = subpasta de "Fotos d produtos" (padrão Utilitários), `quantidade` 2. Mínimo 3 fotos diferentes entre si; se vier repetida ou menos de 3, chame de novo pedindo mais. Guarde os nomes dos arquivos que ele devolver.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`. No fim ela grava a ficha (`salvar_ficha_produto`) com `nome_produto` igual ao do passo 1 e `fotos` = arquivos do passo 1.
3. **Mercado Livre:** skill `anunciar-mercado-livre` com o SKU do passo 2.

Resposta final, curta: pasta das fotos, SKU, link do anúncio, preço, "Você recebe", atacado e pendências (alerta vermelho em primeiro).
