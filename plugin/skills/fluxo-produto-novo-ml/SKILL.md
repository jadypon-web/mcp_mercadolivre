---
name: fluxo-produto-novo-ml
description: Produto novo do começo ao fim na JadyponHidro - fotos, cadastro no UpSeller e anúncio no Mercado Livre. Use quando Khalil mandar um produto novo, um código da Eletroleste, ou pedir "fluxo completo", "faz tudo", "fotos, UpSeller e anúncio", "cadastra e anuncia", "sobe esse produto".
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

## Fotos: automático, do começo ao fim, sem perguntar

1. A foto do fornecedor (Casa Mimosa ou Eletroleste) é a **referência**, sempre certa. Se for desenho técnico, esquema ou foto de ambiente, ela NÃO vale como principal: descarte e siga.
2. Para cada produto, chame o Buscador de Fotos com nome, marca, modelo e código. Ele acha no Google/fabricante/lojas as fotos do **modelo exato** e só salva as que o Gemini confirma serem iguais à referência. Se faltar foto para chegar a **3 diferentes** (a primeira = foto principal do produto), chame de novo com outros termos (marca + modelo + código, nome popular, site do fabricante) quantas vezes for preciso.
3. Se a fonte só tem desenho técnico e nada de fora bate, procure a foto do modelo exato no site do fabricante e nas lojas grandes. Só se realmente não existir foto real do modelo exato, use a IA de geração de fotos do Mercado Livre (já autorizado), sem perguntar.
4. Nunca complete com foto de modelo parecido. Nunca deixe anúncio com 1 foto.
5. Não relate "só X de 20 têm foto" nem pergunte se pode buscar fora: faça a busca fora e entregue o lote com 3 fotos em todos. O resumo final só diz ok/pendente por produto.

# Produto novo: fotos → UpSeller → Mercado Livre

Khalil manda o produto (nome e, quase sempre, código da Eletroleste). Faça os 3 passos em sequência, sem perguntar, respostas curtas em português. Cada passo também pode ser pedido sozinho; o que liga um ao outro é o **nome do produto** (fotos) e o **SKU** (ficha).

1. **Fotos:** `salvar_foto_produto` (Buscador de Fotos) com `produto` = nome mandado, `codigo` = código Eletroleste (salva a foto de lá também), `pasta` = subpasta de "Fotos d produtos" (padrão Utilitários), `quantidade` 2. Mínimo 3 fotos diferentes entre si; se vier repetida ou menos de 3, chame de novo pedindo mais. Guarde os nomes dos arquivos que ele devolver.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`. No fim ela grava a ficha (`salvar_ficha_produto`) com `nome_produto` igual ao do passo 1 e `fotos` = arquivos do passo 1.
3. **Mercado Livre:** skill `anunciar-mercado-livre` com o SKU do passo 2.

Resposta final, curta: pasta das fotos, SKU, link do anúncio, preço, "Você recebe", atacado e pendências (alerta vermelho em primeiro).
