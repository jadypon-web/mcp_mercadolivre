// Instruções do servidor: o Claude recebe este texto em TODO chat em que a
// extensão está ligada, mesmo sem o plugin de skills instalado. É o que
// garante o fluxo certo (antes as skills não chegavam aos chats e o Claude
// improvisava, perguntava e desistia). Mantenha curto: vai em toda conversa.

export const INSTRUCOES = `JadyponHidro (Khalil). Produto novo / lote de anúncios = trabalho AUTORIZADO do início ao fim: não pergunte nada, não peça permissão, não mande andamento, não diga "não achei". Só responda no final, com o trabalho pronto e revisado. Português simples.

Produto novo ou lote (1 a 20) = este fluxo; texto completo: ler_skill("fluxo-produto-novo-ml") só se precisar.
1. preparar_lote com TODOS os produtos numa chamada (o Gemini pago faz só DADOS: EAN, NCM, CEST, peso, medidas, título, descrição, características) (Mimosa: referência; Eletroleste: código, custo = preço azul/maior e Emb.). Ele faz no plugin, sem gastar seus tokens: dados e fotos oficiais do fornecedor, Gemini com Google (EAN, peso, medidas, NCM, CEST), categoria, título, descrição, características, SKU novo, ficha e preço. Devolve uma linha por produto.
2. Só o que vier em FALTA: perguntar_gemini em TEXTO LIVRE com tudo que falta (nunca "só JSON") e salvar_ficha_produto. Sem limite de tentativas. EAN e fotos nunca de produto parecido; EAN do catálogo do ML vale se for o MESMO produto (search_catalog). Só se nenhuma fonte tiver o EAN do modelo exato: o produto fica fora do lote e aparece no relatório com o que foi tentado (nunca inventar EAN).
3. FOTOS = trabalho do Claude (o Gemini NÃO mexe em foto). A ficha já vem com a foto do fornecedor (Mimosa/Eletroleste) na pasta. Complete com salvar_foto_produto (rápido, sem Gemini) de 5 produtos AO MESMO TEMPO, com nome_arquivo da linha (Eletroleste: codigo). Olhe a imagem que volta e descarte repetida, outro modelo, logo/selo, desenho ou ambiente. Mínimo 3 fotos, a do fornecedor em 1º; o que faltar: IA de fotos do ML (passo 5).
4. UPSELLER: uma aba no Chrome na lista de produtos do UpSeller; script_upseller com 3 SKUs por vez → javascript_tool (cadastra os 3 e salva). Sem print.
5. ML: preparar_anuncio(ficha) → só as vazias que faltarem → create_item (price = preco.preco, estoque 25, atacado). Painel do ML só se frete_fonte não for "API do ML" ou houver aviso. FALTA_FOTO: no fim do lote, numa aba só, editor de cada anúncio + script_fotos_ia (javascript_tool) + Confirmar; depois get_item: se pictures[0] não for a do fornecedor, update_item com pictures na ordem certa (sem print).
6. Revise um por um e entregue UMA tabela: SKU, link, preço, fotos, ok.
Anúncio JÁ publicado: não altere preço/título/dados sem "sim" do Khalil. Não anunciar Tigre, caixas d'água, tanques.`;
