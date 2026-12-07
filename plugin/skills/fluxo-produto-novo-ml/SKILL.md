---
name: fluxo-produto-novo-ml
description: Fluxo completo de produto novo: achar fotos, cadastrar no UpSeller e anunciar no Mercado Livre. Use quando pedirem: produto novo, fluxo completo, fotos e cadastro e anúncio, código da Eletroleste.
---

# Produto novo: fotos → UpSeller → Mercado Livre

Use quando Khalil mandar um produto (nome e, de preferência, código da Eletroleste). Sem perguntar, sem abrir navegador à toa, respostas curtas em português. Os passos 1 e 2 são independentes: faça as pesquisas e o salvamento de fotos no mesmo turno.

1. **Fotos:** chame `salvar_foto_produto` (plugin Buscador de Fotos) com `produto` (nome mandado), `codigo` (Eletroleste, salva a foto de lá também), `pasta` (só a subpasta; padrão Utilitários) e `quantidade` 2. O plugin pula fotos repetidas. Só salva fotos, nada além.
2. **UpSeller:** skill `cadastrar-produto-upseller-formulario`.
3. **Anúncio:** skill `anunciar-mercado-livre`, usando as fotos salvas (`pictures` com os nomes dos arquivos) e o SKU do UpSeller.
4. **Finalização:** skill `completar-caracteristicas-atacado-ml`.

Eletroleste: só leia o item como a skill do UpSeller manda (`javascript_tool`), nunca `get_page_text` nem screenshot; se Khalil já mandou nome, custo e Emb., nem abra a página. Resposta final: pasta das fotos, SKU, link do anúncio, preço e pendências.
