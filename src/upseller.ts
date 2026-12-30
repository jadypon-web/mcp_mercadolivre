// Gera UM JavaScript que cadastra até 3 produtos no UpSeller de uma vez
// (testado em 15/12/2026 com 4 produtos reais): abre o formulário dentro de um
// iframe da própria página do UpSeller, preenche tudo (texto, código de
// barras, categoria, NCM, CEST), salva e passa para o próximo. O Claude só
// roda o script numa aba do UpSeller: sem print, sem ler a página.
// Limite: o Chrome corta um JavaScript que passa de ~45 s, por isso 3 por vez.

import type { Ficha } from "./ficha.js";

export const POR_SCRIPT = 3;
const fmt = (n: number) => String(Math.ceil(n));

function dados(f: Ficha, categoria: string, link?: string) {
  return {
    texto: {
      SKU: [f.sku],
      "Nome do Produto": [f.titulo ?? ""],
      "Custo de Compra": [String(f.custo).replace(".", ",")],
      "Descrição": [f.descricao ?? ""],
      "Link do Fornecedor": [link ?? ""],
      Marca: [f.marca ?? ""],
      "Peso do Pacote": [fmt(f.peso_g ?? 0)],
      "Tamanho da Embalagem": [fmt(f.comprimento_cm ?? 0), fmt(f.largura_cm ?? 0), fmt(f.altura_cm ?? 0)],
    },
    gtin: f.gtin ?? "",
    categoria,
    ncm: f.ncm ?? "",
    cest: f.cest ?? "",
  };
}

export function scriptUpseller(itens: Array<{ f: Ficha; categoria: string; link?: string }>): string {
  const lista = itens.map((i) => dados(i.f, i.categoria, i.link));
  return `const LISTA=${JSON.stringify(lista)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
document.querySelectorAll('iframe.jh-up').forEach(x=>x.remove());
const ifr=document.createElement('iframe');ifr.className='jh-up';ifr.style.cssText='position:fixed;left:0;top:0;width:1400px;height:900px;z-index:99999;background:#fff';document.body.appendChild(ifr);
async function um(D){
 ifr.src='/pt/products/product-add?productType=single&t='+Date.now();
 let doc=null;for(let t=0;t<30;t++){await sleep(400);try{doc=ifr.contentDocument;if(doc&&doc.querySelectorAll('.ant-form-item').length>10&&/product-add/.test(ifr.contentWindow.location.href))break;}catch(e){}doc=null;}
 if(!doc)return D.texto.SKU[0]+': formulário não abriu';
 const W=ifr.contentWindow;await sleep(600);
 const fi=l=>[...doc.querySelectorAll('.ant-form-item')].find(f=>(f.querySelector('label')?.innerText||'').trim().startsWith(l));
 const setv=(el,v)=>{const p=el.tagName==='TEXTAREA'?W.HTMLTextAreaElement.prototype:W.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);['input','change'].forEach(k=>el.dispatchEvent(new W.Event(k,{bubbles:true})));};
 const enter=el=>['keydown','keypress','keyup'].forEach(t=>el.dispatchEvent(new W.KeyboardEvent(t,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true})));
 const R=[],AV=[];
 for(const [l,vs] of Object.entries(D.texto)){const f=fi(l);if(!f){R.push('sem '+l);continue;}[...f.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea')].forEach((e,i)=>{if(vs[i])setv(e,vs[i]);});}
 {const b=fi('Código de Barras')?.querySelector('input');if(b){b.focus();setv(b,D.gtin);await sleep(300);enter(b);await sleep(300);}if(!(fi('Código de Barras')?.innerText||'').includes(D.gtin))R.push('código de barras não entrou');}
 {const box=fi('Categorias')?.querySelector('.inp_box');if(box){box.click();await sleep(700);const si=[...doc.querySelectorAll('input')].find(i=>i.offsetParent&&/Procurar/i.test(i.placeholder||''));if(si){setv(si,D.categoria);await sleep(800);const pop=si.closest('[class*=pop],[class*=dropdown]')||doc.body;const o=[...pop.querySelectorAll('*')].filter(e=>e.offsetParent&&(e.innerText||'').trim()===D.categoria).pop();if(o){o.click();await sleep(500);}}doc.body.click();}if(!(fi('Categorias')?.innerText||'').includes(D.categoria))R.push('categoria '+D.categoria+' não existe no UpSeller (use Água Fria, Ferramentas, Utilidades...)');}
 for(const [l,v] of [['NCM',D.ncm],['CEST',D.cest]]){const i=fi(l)?.querySelector('input');if(!i){R.push('sem '+l);continue;}i.focus();setv(i,v);await sleep(1000);const o=[...doc.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(x=>x.innerText.replace(/\\D/g,'').startsWith(v));if(o)o.click();await sleep(200);i.blur();if(!o)AV.push(l+' '+v+' não apareceu na lista');}
 if(R.length)return D.texto.SKU[0]+': NÃO salvo: '+R.join('; ');
 [...doc.querySelectorAll('button')].find(b=>b.innerText.trim()==='Salvar').click();
 for(let t=0;t<16;t++){await sleep(500);let href='';try{href=ifr.contentWindow.location.href}catch(e){}const m=[...ifr.contentDocument.querySelectorAll('.ant-message-notice,.ant-notification-notice,.ant-form-item-explain-error')].map(x=>x.innerText.trim()).filter(Boolean).join(' / ');if(/sucesso/i.test(m)||/product-list/.test(href))return D.texto.SKU[0]+': SALVO'+(AV.length?' (confira: '+AV.join('; ')+')':'');if(m)return D.texto.SKU[0]+': ERRO '+m.slice(0,140)+(/sku/i.test(m)?' (SKU duplicado: salve a ficha com SKU+1 e rode de novo)':'');}
 return D.texto.SKU[0]+': sem resposta (confira na lista)';
}
const out=[];for(const D of LISTA)out.push(await um(D));ifr.remove();out.join(' | ')`;
}

// Fotos de IA do ML para os anúncios com menos de 3 fotos: um script por
// anúncio, rodado na página do editor (abre a seção Fotos, "Gerar fotos",
// adiciona até chegar a 3, fecha e confirma). Fica abaixo de ~40 s.
export function scriptFotosIA(quero = 3): string {
  return `const sleep=ms=>new Promise(r=>setTimeout(r,ms));const QUERO=${quero};
for(let t=0;t<30&&!/fotos? para este anúncio/.test(document.body.innerText);t++)await sleep(500);
const n=()=>Number((document.body.innerText.match(/Você tem (\\d+) fotos? para este anúncio/)||[0,0])[1]);const antes=n();
let g=[...document.querySelectorAll('button')].find(b=>/Gerar fotos/.test(b.innerText)&&b.offsetParent);
if(!g){const sub=[...document.querySelectorAll('*')].filter(e=>e.childElementCount===0&&/fotos? para este anúncio/.test(e.textContent||'')).pop();const head=sub&&(sub.closest('[class*=accordion-container__header]')||sub.closest('[class*=header-content]'));if(head){head.scrollIntoView({block:'center'});await sleep(300);const rc=head.getBoundingClientRect();const o={bubbles:true,cancelable:true,view:window,clientX:rc.left+20,clientY:rc.top+10,pointerId:1,isPrimary:true};head.dispatchEvent(new PointerEvent('pointerdown',o));head.dispatchEvent(new MouseEvent('mousedown',o));head.dispatchEvent(new PointerEvent('pointerup',o));head.dispatchEvent(new MouseEvent('mouseup',o));head.dispatchEvent(new MouseEvent('click',o));for(let t=0;t<6&&!g;t++){await sleep(500);g=[...document.querySelectorAll('button')].find(b=>/Gerar fotos/.test(b.innerText)&&b.offsetParent);}}}
let add=0;
if(antes<QUERO&&g){g.click();for(let k=0;k<QUERO-antes;k++){let b=null;for(let t=0;t<16;t++){const err=[...document.querySelectorAll('[role=dialog] button')].find(x=>/Tentar novamente|Gerar novamente/i.test(x.innerText));if(err){err.click();await sleep(1500);}b=[...document.querySelectorAll('[role=dialog] button')].find(x=>x.innerText.trim()==='Adicionar'&&!x.disabled);if(b)break;await sleep(1000);}if(!b)break;b.click();add++;await sleep(2000);}
const d=document.querySelector('[role=dialog]');const c=d&&[...d.querySelectorAll('button')].find(b=>!b.innerText.trim());c&&c.click();await sleep(800);}
let salvo='';if(add){const cf=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='Confirmar'&&x.offsetParent&&!x.disabled);if(cf){cf.click();await sleep(3000);salvo=' | confirmado: '+((document.body.innerText.match(/Você tem \\d+ fotos? para este anúncio/)||['?'])[0]);}}
'antes '+antes+' | IA adicionadas '+add+salvo+(antes+add<QUERO?' | FALTA: rode de novo este script (a IA ainda estava gerando)':' | confira a capa com get_item (pictures[0] = foto do fornecedor)')`;
}
