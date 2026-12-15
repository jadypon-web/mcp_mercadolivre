// Gera UM JavaScript que preenche o formulário inteiro de produto do UpSeller
// (testado em 15/12/2026): campos de texto, código de barras (campo de tags),
// categoria (seletor próprio do UpSeller), NCM e CEST (autocompletar) e, no
// fim, clica em Salvar. O Claude só abre a página e roda o script: sem print,
// sem ler a página, sem clicar campo por campo.

import type { Ficha } from "./ficha.js";

const fmt = (n: number) => String(Math.ceil(n));

export function scriptUpseller(f: Ficha, categoria: string, link: string | undefined, salvar: boolean): string {
  const dados = {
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
    salvar,
  };
  return `Rode isto UMA vez com javascript_tool na aba do formulário do UpSeller (product-add) e leia só a linha de resultado:

const D=${JSON.stringify(dados)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(let t=0;t<20&&!document.querySelector('.ant-form-item');t++)await sleep(500);
const fi=l=>[...document.querySelectorAll('.ant-form-item')].find(f=>(f.querySelector('label')?.innerText||'').trim().startsWith(l));
const setv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);['input','change'].forEach(k=>el.dispatchEvent(new Event(k,{bubbles:true})));};
const enter=el=>['keydown','keypress','keyup'].forEach(t=>el.dispatchEvent(new KeyboardEvent(t,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true})));
const R=[],AV=[];
for(const [l,vs] of Object.entries(D.texto)){const f=fi(l);if(!f){R.push('sem campo '+l);continue;}[...f.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea')].forEach((e,i)=>{if(vs[i])setv(e,vs[i]);});}
{const b=fi('Código de Barras')?.querySelector('input');if(b){b.focus();setv(b,D.gtin);await sleep(300);enter(b);await sleep(400);}if(!(fi('Código de Barras')?.innerText||'').includes(D.gtin))R.push('código de barras NÃO entrou');}
{const box=fi('Categorias')?.querySelector('.inp_box');if(box){box.click();await sleep(800);const si=[...document.querySelectorAll('input')].find(i=>i.offsetParent&&/Procurar/i.test(i.placeholder||''));if(si){setv(si,D.categoria);await sleep(1000);const pop=si.closest('[class*=pop],[class*=dropdown]')||document.body;const o=[...pop.querySelectorAll('*')].filter(e=>e.offsetParent&&(e.innerText||'').trim()===D.categoria).pop();if(o){o.click();await sleep(600);}}document.body.click();}if(!(fi('Categorias')?.innerText||'').includes(D.categoria))R.push('categoria '+D.categoria+' NÃO existe no UpSeller: escolha outra (Água Fria, Ferramentas, Utilidades...)');}
for(const [l,v] of [['NCM',D.ncm],['CEST',D.cest]]){const i=fi(l)?.querySelector('input');if(!i){R.push('sem campo '+l);continue;}i.focus();setv(i,v);await sleep(1200);const o=[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(x=>x.innerText.replace(/\\D/g,'').startsWith(v));if(o)o.click();else AV.push(l+' digitado sem escolher da lista');await sleep(300);i.blur();}
let fim='preenchido (não salvo)';
if(D.salvar&&!R.length){const btn=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Salvar');btn.click();fim='sem resposta do UpSeller';for(let t=0;t<16;t++){await sleep(500);const m=[...document.querySelectorAll('.ant-message-notice,.ant-message,.ant-notification-notice,.ant-form-item-explain-error')].map(x=>x.innerText.trim()).filter(Boolean).join(' / ');if(/sucesso/i.test(m)||/product-list/.test(location.href)){fim='SALVO com sucesso';break;}if(m){fim='ERRO: '+m.slice(0,160)+(/sku/i.test(m)?' (SKU duplicado: some 1 e rode de novo)':'');break;}}}
(R.length?'PROBLEMAS: '+R.join('; ')+' | ':'')+(AV.length?'aviso: '+AV.join('; ')+' | ':'')+fim`;
}
