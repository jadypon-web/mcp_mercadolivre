# 2.9.0 (30/12/2026)

Junta a linha instalada (2.8.1: lote, reparador, reajuste) com a da main (2.3.0: chave grátis do Gemini), que tinha saído de uma base antiga e perdido 24 funções.

- Pesquisa só com a chave grátis; recusa a chave do projeto pago. Limite de 3 tentativas por produto que não zera quando o nome muda. Limite por minuto do Google não é mais tratado como cota do dia.
- `get_my_items`, `avaliar_produtos_candidatos` e o tipo de envio do cálculo voltam a ler os anúncios (`/items?ids=` responde 410; agora `/items/bulk`).
- EAN só do produto exato (medida, voltagem, unidade x kit) e com dígito verificador; sem EAN não publica.
- Trava no código: preço, título, atacado, fotos e dados de anúncio publicado só com `aprovado_pelo_dono`.
- Nunca publica o mesmo SKU duas vezes; repetir o lote reaproveita a ficha.
- Não publica com custo de envio desconhecido; atacado é lido de volta e a falha aparece.
- `create_catalog_listing` passa pela mesma comparação do reparador.
- Reparador lê todas as infrações (parava em 200).
- Tempo máximo em todas as chamadas; lote guardado no disco; aviso de foto pequena não troca de anúncio.
- Novo: `conferir_estoque_fornecedor` pausa anúncio de produto que virou encomenda na Casa Mimosa.
- Skills reescritas sem regras contraditórias.
- Testes: `npm test`.
