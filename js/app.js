// Funções compartilhadas do site público
// Sem bibliotecas externas: o acesso ao banco é feito por js/db.js (antes a página ficava em branco se o CDN falhasse).
import {createLite} from './db.js';
import {SUPABASE_URL as U, SUPABASE_KEY as K} from '../config.js';
import {MARCA} from './marca.js';
import {cleanTitle} from './titulo.js';
export {MARCA,cleanTitle};
window.__crOk=1; // avisa o "vigia" do HTML que os scripts carregaram (se não carregarem, ele mostra uma mensagem em vez de tela vazia)
export const CONFIGURED=/^https?:\/\//.test(U)&&K&&!K.includes('COLE_AQUI');
export const sb=createLite(CONFIGURED?U:'https://sem-config.supabase.co',CONFIGURED?K:'sem-config');
export const SITE='https://comprasrapidasandrade.com.br/';
export const $=(s,r=document)=>r.querySelector(s);
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money=v=>v==null?'':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const qs=k=>new URLSearchParams(location.search).get(k);
export const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'#';
const PH='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#e8f1ff"/><text x="200" y="210" font-size="22" text-anchor="middle" fill="#1e6bff">Sem foto</text></svg>');
export const DISCLAIMER='A Compras Rápidas Andrade é uma vitrine de ofertas: reunimos produtos de lojas parceiras, como Shopee e Mercado Livre. Os links são links de afiliado e podem gerar uma comissão para nós, sem custo adicional para você. A compra, o pagamento, a entrega, as trocas e as devoluções são realizados diretamente pela loja parceira.';
export const INTRO='Encontramos ofertas e produtos interessantes em lojas parceiras para ajudar você a comprar melhor. A compra, o pagamento, a entrega, as trocas e as devoluções são realizados diretamente pela loja parceira.';
const DEF={name:'Compras Rápidas Andrade',slogan:'Praticidade para comprar, economia para aproveitar.',c1:'#0b1b33',c2:'#1d4ed8',btn:'#1d4ed8',accent:'#f5b301',per_page:12,
 about:'A Compras Rápidas reúne produtos selecionados de lojas parceiras para você encontrar boas escolhas com facilidade.',
 privacy:'Edite este texto no painel (Aparência da loja). Explique quais dados coleta (ex.: cliques anônimos em links de compra), como usa e como o visitante pode falar com você.',contact_text:'Fale com a gente pelos canais abaixo.'};
export let S=DEF;
// utilidades de cor para transformar a paleta do painel em variações harmoniosas
const _hex=h=>[0,2,4].map(i=>parseInt(String(h).replace('#','').slice(i,i+2),16));
const _lum=h=>{const c=_hex(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const _mix=(a,b,t)=>'#'+_hex(a).map((v,i)=>Math.round(v*(1-t)+_hex(b)[i]*t).toString(16).padStart(2,'0')).join('');
const _dark=(h,t)=>_mix(h,'#000000',t);
// ---- GUIA (mascote, js/tour/). Aqui só ficam: a captura do "Instalar app" do Chrome e os botões do rodapé.
// O guia em si só é carregado no Início, depois que a página termina de carregar.
const GUIA_OFF='cr_guia_off',GUIA_VISTO='cr_guia_visto';
const GUIA_NOME='Karol',GUIA_ROSTO=new URL('../img/guia/rosto.png',import.meta.url).href; // mesmo nome de js/tour/personagem.js
const guiaLs=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const guiaNoSite=()=>S?.tour?.on!==false,guiaOff=()=>guiaLs(GUIA_OFF)==='1';
const noInicio=()=>/(^|\/)(index\.html)?$/.test(location.pathname)&&!/\/[pc]\/[\w-]+\/?$/.test(location.pathname); // /p/<slug>/ e /c/<slug>/ também terminam em "/", mas não são o Início
const guiaVaiAbrir=()=>guiaNoSite()&&!guiaOff()&&guiaLs(GUIA_VISTO)!=='1'&&noInicio();
try{if(!guiaOff()){addEventListener('beforeinstallprompt',e=>{if(!guiaNoSite()||guiaOff())return;e.preventDefault();window.__crInstall=e});addEventListener('appinstalled',()=>{window.__crInstall=null})}}catch(_){}
function guiaBtns(){try{const c=$('#guiac'),t=$('#guiat');if(!c||!t)return;
 if(!guiaNoSite()){c.hidden=t.hidden=true;return}
 const pinta=()=>{const off=guiaOff();t.textContent=off?'🧭 Ativar guia':'🧭 Desativar guia';c.hidden=off;t.hidden=false};pinta();
 c.onclick=()=>{if(noInicio()&&document.querySelector('.car,#ofertas'))import('./tour/tour.js').then(m=>m.ajudar()).catch(e=>console.warn('guia',e));else location.href=new URL('../?guia=ajuda',import.meta.url).href};
 t.onclick=()=>{const off=!guiaOff();try{off?localStorage.setItem(GUIA_OFF,'1'):localStorage.removeItem(GUIA_OFF)}catch(_){}
  if(off)dispatchEvent(new CustomEvent('cr-guia-off'));import('./tour/tour.js').then(m=>{try{m.salvarPerfil?.()}catch(_){}}).catch(()=>{});pinta();
  alert(off?'Guia desativado. Para chamar de volta, toque em “Ativar guia” aqui no rodapé.':'Guia ativado! Toque em “Chamar o guia” quando quiser.')};
 if(!guiaBtns.ouvindo){guiaBtns.ouvindo=1;addEventListener('cr-guia-estado',()=>guiaBtns())}}catch(e){console.warn('guia',e)}}
export const THEMES={
 aulas:{n:'Volta às Aulas',e:'✏️',c1:'#1e3a8a',c2:'#b45309',btn:'#15803d',accent:'#f5b301',t:'Volta às aulas: tudo o que você precisa.',fx:[],deco:'pencils'},
 carnaval:{n:'Carnaval',e:'🎭',c1:'#4c1d95',c2:'#b45309',btn:'#be123c',accent:'#facc15',t:'Folia de ofertas: cor, brilho e preço bom.',fx:['🎊','✨','🎉'],deco:'confetti'},
 pascoa:{n:'Páscoa',e:'🐰',c1:'#5c3a21',c2:'#7e22ce',btn:'#be123c',accent:'#facc15',t:'Ofertas de Páscoa para adoçar o seu dia.',fx:['🐰','🌸','✨'],deco:'eggs'},
 maes:{n:'Dia das Mães',e:'💐',c1:'#831843',c2:'#be123c',btn:'#9d174d',accent:'#f5b301',t:'Dia das Mães: presentes que emocionam.',fx:['💗','🌸'],deco:'hearts'},
 namorados:{n:'Dia dos Namorados',e:'❤️',c1:'#7f1d1d',c2:'#be123c',btn:'#9d174d',accent:'#f5b301',t:'Dia dos Namorados: ofertas para quem você ama.',fx:['❤️','💕'],deco:'hearts'},
 junina:{n:'Festa Junina',e:'🌽',c1:'#7c2d12',c2:'#a64b0a',btn:'#166534',accent:'#facc15',t:'Arraiá de ofertas: preço bom no clima junino.',fx:['🌽','🎈','✨'],deco:'bunting'},
 pais:{n:'Dia dos Pais',e:'👔',c1:'#0f3d63',c2:'#1e6fb8',btn:'#0f766e',accent:'#f5b301',t:'Dia dos Pais: escolhas que ele vai gostar.',fx:[],deco:'ties'},
 criancas:{n:'Dia das Crianças',e:'🧸',c1:'#5b21b6',c2:'#b45309',btn:'#be123c',accent:'#facc15',t:'Dia das Crianças: ofertas que fazem a alegria.',fx:['🎈','⭐','✨'],deco:'balloons'},
 black:{n:'Black Friday',e:'⚡',c1:'#111111',c2:'#8a6d00',btn:'#b91c1c',accent:'#f5b301',t:'Black Friday: as melhores ofertas do ano.',fx:[],deco:'stars'},
 natal:{n:'Natal',e:'🎄',c1:'#0b3b2e',c2:'#b91c1c',btn:'#b91c1c',accent:'#f5b301',t:'Feliz Natal! Achados para presentear com economia.',fx:['❄️','❄️','✨'],deco:'hats'}};
export function themeOn(s){const c=s?.theme_cfg;if(!c||!c.on)return null;const d=new Date(),td=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 if(c.start&&td<c.start)return null;if(c.end&&td>c.end)return null;
 const b=c.key==='custom'?{n:'Personalizado',e:c.custom?.emoji||'✨',c1:c.custom?.c1||'#0b2a5b',c2:c.custom?.c2||'#1e6bff',btn:c.custom?.btn||'#1e6bff',t:'',fx:c.custom?.emoji?[c.custom.emoji]:[]}:THEMES[c.key];
 return b?{...b,cfg:c}:null}
// ---- enfeites dos temas (gorros, bandeirinhas, ovos, gravatas)
const _u=s=>'data:image/svg+xml,'+encodeURIComponent(s),_c=s=>_u(s).replace(/\(/g,'%28').replace(/\)/g,'%29');
const PAL=[['#ffd6e7','#8e5bd1','#2e9e4f','#f4b400'],['#cdeeff','#ff7a00','#d62828','#ffffff'],['#fff3b0','#1e6bff','#d6336c','#2e9e4f'],['#d9f5d0','#f4b400','#8e5bd1','#d62828'],['#e5d4ff','#d6336c','#00a8a8','#ffd23f'],['#ffe0cc','#2e9e4f','#1e6bff','#8e5bd1']];
const TC=[['#1e3a8a','#93b4ff'],['#b91c1c','#ffb3b3'],['#166534','#a7e3b8'],['#6b21a8','#d9b3ff'],['#0f766e','#99ebe0']];
const EP='M20 2C30 2 38 22 38 34C38 45 30 50 20 50C10 50 2 45 2 34C2 22 10 2 20 2Z',SV='<svg xmlns="http://www.w3.org/2000/svg" ';
const eggIn=(p,id)=>`<defs><clipPath id="${id}"><path d="${EP}"/></clipPath></defs><path d="${EP}" fill="${p[0]}"/><g clip-path="url(#${id})"><rect x="0" y="17" width="40" height="7" fill="${p[1]}"/><polyline points="0,35 5,30 10,35 15,30 20,35 25,30 30,35 35,30 40,35" fill="none" stroke="${p[2]}" stroke-width="4"/>${[10,20,30].map(x=>`<circle cx="${x}" cy="44" r="3" fill="${p[3]}"/>`).join('')}<circle cx="14" cy="9" r="2.5" fill="${p[3]}"/><circle cx="26" cy="9" r="2.5" fill="${p[3]}"/></g><path d="${EP}" fill="none" stroke="#0003" stroke-width="1"/>`;
const tieIn=(c,id)=>`<defs><clipPath id="${id}"><polygon points="9,12 21,12 25,52 15,60 5,52"/></clipPath></defs><polygon points="9,12 21,12 25,52 15,60 5,52" fill="${c[0]}"/><g clip-path="url(#${id})" stroke="${c[1]}" stroke-width="3">${[20,32,44,56,68].map(y=>`<line x1="0" y1="${y}" x2="30" y2="${y-18}"/>`).join('')}</g><polygon points="11,1 19,1 21,12 9,12" fill="${c[0]}"/><polygon points="11,1 19,1 21,12 9,12" fill="#0003"/>`;
const HATSVG=SV+'viewBox="0 0 64 48"><path d="M10 36 L34 6 L54 36 Z" fill="#d62828"/><path d="M34 6 L54 36 L44 36 Z" fill="#b71c1c"/><rect x="6" y="31" width="52" height="13" rx="6.5" fill="#fff"/><circle cx="34" cy="6" r="6" fill="#fff"/></svg>';
const HEART_PATH='M20 35C8 26 3 20 3 13.5 3 7.5 8 3 13.5 3c3 0 5.4 1.4 6.5 3.8C21.1 4.4 23.5 3 26.5 3 32 3 37 7.5 37 13.5 37 20 32 26 20 35Z';
const STAR_PATH='M20 2l5.2 11.4L38 15l-9 8.7 2.3 12.3L20 30.2 8.7 36l2.3-12.3L2 15l12.8-1.6z';
const heartIn=c=>`<path d="${HEART_PATH}" fill="${c}" stroke="#00000018"/>`;
const starIn=c=>`<path d="${STAR_PATH}" fill="${c}" stroke="#00000018"/>`;
const balloonIn=(a,b)=>`<ellipse cx="16" cy="16" rx="12" ry="15" fill="${a}"/><path d="M16 31l-3 4h6z" fill="${a}"/><path d="M16 35c-3 7 4 9 0 17" fill="none" stroke="${b}" stroke-width="1.5"/><ellipse cx="12" cy="11" rx="3" ry="5" fill="#ffffff55"/>`;
const pencilIn=(a,b)=>`<polygon points="10,1 14,10 6,10" fill="#f8d7a0"/><rect x="6" y="10" width="8" height="33" fill="${a}"/><rect x="6" y="43" width="8" height="6" fill="${b}"/><path d="M10 1l2 9h-4z" fill="#334155"/><line x1="6" y1="16" x2="14" y2="16" stroke="#00000022"/>`;
const confettiIn=(a,b,c)=>`<rect x="4" y="6" width="7" height="3" rx="1" fill="${a}" transform="rotate(24 7 7)"/><rect x="24" y="4" width="8" height="3" rx="1" fill="${b}" transform="rotate(-18 28 5)"/><circle cx="18" cy="12" r="2.5" fill="${c}"/><rect x="28" y="22" width="6" height="3" rx="1" fill="${a}" transform="rotate(38 31 23)"/><circle cx="8" cy="26" r="2" fill="${b}"/><path d="M16 28l4 8" stroke="${c}" stroke-width="2"/>`;
const art=(vb,inner)=>_u(SV+`viewBox="${vb}">${inner}</svg>`);
const xmasStrip=_c(SV+'width="240" height="30" viewBox="0 0 240 30"><path d="M0 5 Q20 14 40 5 T80 5 T120 5 T160 5 T200 5 T240 5" fill="none" stroke="#14532d" stroke-width="3"/>'+[20,60,100,140,180,220].map((x,i)=>`<circle cx="${x}" cy="${8+(i%2?6:2)}" r="4" fill="${['#f5b301','#ef4444','#fff7ed','#22c55e'][i%4]}" stroke="#00000022"/>`).join('')+'<path d="M0 24 Q20 18 40 24 T80 24 T120 24 T160 24 T200 24 T240 24" fill="none" stroke="#166534" stroke-width="2" opacity=".7"/></svg>');
const heartStrip=_c(SV+'width="240" height="30">'+[0,40,80,120,160,200].map((x,i)=>`<g transform="translate(${x+4},1) scale(.55)">${heartIn(i%2?'#be123c':'#f472b6')}</g>`).join('')+'</svg>');
const balloonStrip=_c(SV+'width="240" height="34">'+[0,48,96,144,192].map((x,i)=>`<g transform="translate(${x+8},1) scale(.55)">${balloonIn(['#be123c','#f59e0b','#7e22ce','#0f766e','#1d4ed8'][i],'#64748b')}</g>`).join('')+'</svg>');
const pencilStrip=_c(SV+'width="240" height="34">'+[0,40,80,120,160,200].map((x,i)=>`<g transform="translate(${x+10},0) rotate(${i%2?12:-10} 10 27) scale(.55)">${pencilIn(['#f5b301','#1d4ed8','#15803d','#be123c'][i%4],'#be123c')}</g>`).join('')+'</svg>');
const starStrip=_c(SV+'width="240" height="30">'+[0,40,80,120,160,200].map((x,i)=>`<g transform="translate(${x+4},1) scale(.55)">${starIn(['#f5b301','#facc15','#d4af37'][i%3])}</g>`).join('')+'</svg>');
const confettiStrip=_c(SV+'width="240" height="30">'+[0,30,60,90,120,150,180,210].map((x,i)=>`<g transform="translate(${x+2},0)">${confettiIn(['#be123c','#facc15','#4c1d95','#0f766e'][i%4],['#f59e0b','#ec4899','#22c55e'][i%3],'#1d4ed8')}</g>`).join('')+'</svg>');
let TH=null,DK={},cc=0,AREA='all';
export function makeDeco(d){
 if(d==='hats'){const h=_u(HATSVG);return{corner:[h],fxi:[h],strip:xmasStrip}}
 if(d==='confetti'){const C=[art('0 0 40 40',confettiIn('#be123c','#facc15','#4c1d95')),art('0 0 40 40',confettiIn('#0f766e','#f59e0b','#be123c'))];return{corner:C,fxi:C,strip:confettiStrip}}
 if(d==='hearts'){const C=[art('0 0 40 40',heartIn('#be123c')),art('0 0 40 40',heartIn('#f472b6'))];return{corner:C,fxi:C,strip:heartStrip}}
 if(d==='balloons'){const C=[art('0 0 32 54',balloonIn('#be123c','#64748b')),art('0 0 32 54',balloonIn('#f59e0b','#64748b')),art('0 0 32 54',balloonIn('#7e22ce','#64748b'))];return{corner:C,strip:balloonStrip}}
 if(d==='pencils'){const C=[art('0 0 20 54',pencilIn('#f5b301','#be123c')),art('0 0 20 54',pencilIn('#1d4ed8','#be123c')),art('0 0 20 54',pencilIn('#15803d','#be123c'))];return{corner:C,strip:pencilStrip}}
 if(d==='stars'){const C=[art('0 0 40 40',starIn('#f5b301')),art('0 0 40 40',starIn('#d4af37'))];return{corner:C,fxi:C,strip:starStrip}}
 if(d==='bunting')return{strip:_c(SV+'width="200" height="34"><line x1="0" y1="3" x2="200" y2="3" stroke="#5c3a21" stroke-width="2"/>'+['#d62828','#f4b400','#2e9e4f','#1e6bff','#ff7a00'].map((c,i)=>`<polygon points="${i*40+5},3 ${i*40+35},3 ${i*40+20},31" fill="${c}"/>`).join('')+'</svg>')};
 if(d==='eggs'){const E=PAL.map(p=>_u(SV+'viewBox="0 0 40 52">'+eggIn(p,'c')+'</svg>'));return{corner:E,fxi:E,strip:_c(SV+'width="200" height="34">'+PAL.slice(0,5).map((p,i)=>`<g transform="translate(${i*40+8},2) scale(.6)">${eggIn(p,'c'+i)}</g>`).join('')+'</svg>')}}
 if(d==='ties'){const V=SV+'viewBox="0 0 30 60">';return{corner:TC.map(c=>_u(V+tieIn(c,'t')+'</svg>')),ties:TC.map(c=>_u(V+tieIn(c,'t')+'</svg>')),tc:TC.map(c=>_c(V+tieIn(c,'t')+'</svg>')),
  pat:_c(SV+'width="260" height="220"><g opacity=".14">'+[[20,10,-18,.9,0],[140,40,22,.8,1],[70,120,10,1,2],[190,130,-25,.85,3]].map((a,i)=>`<g transform="translate(${a[0]},${a[1]}) rotate(${a[2]}) scale(${a[3]})">${tieIn(TC[a[4]],'p'+i)}</g>`).join('')+'</g></svg>')}}
 return{}}
export function cornerDeco(){if(!TH||!DK.corner||AREA==='top')return '';const k=cc++,d=TH.deco;
 if(d==='ties'?k%2===0:k%2===1)return '';
 const sz={hats:34,eggs:28,hearts:24,balloons:26,pencils:22,stars:22,confetti:22}[d]||22,rt={hats:14,eggs:12,hearts:-10,balloons:8,pencils:-18,stars:12,confetti:0,ties:16}[d]??14;
 return `<img class=tdc style="width:${sz}px;transform:rotate(${rt}deg)" src="${DK.corner[k%DK.corner.length]}" alt="">`}
export function fitFx(){const f=document.getElementById('fx');if(!f||AREA!=='top')return;const b=document.querySelector('.car')||document.querySelector('.tbd')||document.querySelector('header');if(!b)return;const h=Math.round(b.getBoundingClientRect().bottom+window.scrollY);f.style.height=h+'px';f.style.setProperty('--fh',(h+40)+'px')}
export function decorHero(){fitFx();const el=document.querySelector('.car');if(!el||!DK.ties)return;
 el.insertAdjacentHTML('beforeend',[['right:3%;top:-10px;width:30px;transform:rotate(14deg)',0],['right:12%;bottom:-16px;width:26px;transform:rotate(-20deg)',1],['right:21%;top:-14px;width:22px;transform:rotate(24deg)',2]].map(([s,i])=>`<img class=tie style="${s}" src="${DK.ties[i]}" alt="">`).join(''))}
const stripHtml=()=>DK.strip?`<div class=tbd style="background-image:url(${DK.strip})"></div>`:'';
function logoDeco(){if(!TH)return '';
 if(['hats','hearts','balloons','pencils','stars','confetti'].includes(TH.deco)){const sz={hats:30,hearts:24,balloons:26,pencils:22,stars:22,confetti:22}[TH.deco]||24,rt={hats:-14,hearts:-12,balloons:10,pencils:-18,stars:12,confetti:0}[TH.deco]??-12;return `<img class=tdl src="${DK.corner[0]}" style="width:${sz}px;top:-12px;left:-8px;transform:rotate(${rt}deg)" alt="">`}
 if(TH.deco==='eggs')return '<span class=tdl style="font-size:20px;top:-12px;left:-6px;transform:rotate(-12deg)">🐰</span>';
 if(TH.deco==='ties')return `<img src="${DK.ties[1]}" style="width:16px;transform:rotate(-10deg)" alt="">`;return ''}
// ---- som de Natal (sintetizado no navegador: sem arquivo de áudio e sem direitos de terceiros; melodia de domínio público)
const XM=[['E5',1],['E5',1],['E5',2],['E5',1],['E5',1],['E5',2],['E5',1],['G5',1],['C5',1.5],['D5',.5],['E5',4],['F5',1],['F5',1],['F5',1.5],['F5',.5],['F5',1],['E5',1],['E5',1],['E5',.5],['E5',.5],['E5',1],['D5',1],['D5',1],['E5',1],['D5',2],['G5',2]];
const FQ={C5:523.25,D5:587.33,E5:659.25,F5:698.46,G5:783.99};
export function scheduleXmas(ac,t0,out){const q=.4;let t=t0;
 const bell=(f,t,d)=>{[[1,1],[2.76,.45],[5.4,.2],[8.93,.1]].forEach(([r,a])=>{const o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.value=f*r;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.16*a,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+Math.min(1.6,d*q+.9));o.connect(g);g.connect(out);o.start(t);o.stop(t+2)})};
 const shake=t=>{const n=Math.floor(ac.sampleRate*.08),buf=ac.createBuffer(1,n,ac.sampleRate),d=buf.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n);const s=ac.createBufferSource();s.buffer=buf;const f=ac.createBiquadFilter();f.type='bandpass';f.frequency.value=6500;f.Q.value=2;const g=ac.createGain();g.gain.value=.12;s.connect(f);f.connect(g);g.connect(out);s.start(t)};
 for(const [n,d] of XM){bell(FQ[n],t,d);shake(t);t+=d*q}
 return t-t0}
function initSound(){const b=document.createElement('button');b.id='snd';b.type='button';b.textContent='🔔 Som de Natal';b.setAttribute('aria-pressed','false');
 document.head.insertAdjacentHTML('beforeend','<style>#snd{position:fixed;left:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:30;background:#0b2a5b;color:#fff;border:2px solid #fff;border-radius:99px;padding:10px 16px;font:600 .9rem system-ui,sans-serif;box-shadow:0 3px 12px #0006;cursor:pointer;min-height:44px}@media(max-width:799px){body:has(#bb) #snd{bottom:92px}}</style>');
 let ac=null,tm=null;
 const stop=()=>{clearTimeout(tm);tm=null;if(ac){ac.close().catch(()=>{});ac=null}b.textContent='🔔 Som de Natal';b.setAttribute('aria-pressed','false')};
 const loop=()=>{const cp=ac.createDynamicsCompressor(),g=ac.createGain();g.gain.value=.8;g.connect(cp);cp.connect(ac.destination);const dur=scheduleXmas(ac,ac.currentTime+.1,g);tm=setTimeout(()=>{if(ac)loop()},(dur+1.8)*1000)};
 b.onclick=()=>{if(ac)return stop();try{const C=window.AudioContext||window.webkitAudioContext;ac=new C();if(ac.resume)ac.resume();b.textContent='🔕 Desligar som';b.setAttribute('aria-pressed','true');loop()}catch(e){stop()}};
 document.body.appendChild(b)}
const TLINK=/^(https?:\/\/|[\w.\/?=&%-]+$)/i;
function themeUi(th){if(!th)return '';const x=th.cfg,txt=x.text||(th.e+' '+th.t);
 document.documentElement.dataset.temaSazonal=th.cfg.key||'custom';
 let css='.tbar{background:linear-gradient(100deg,var(--tb1,#0b1b33),var(--tb2,#1d4ed8) 55%,var(--tb3,#0b1b33));color:#fff;text-align:center;font-size:.9rem;padding:10px 14px;font-weight:700;letter-spacing:.01em;position:relative;z-index:26;box-shadow:0 3px 14px #0b1b3322}.tbar a{text-decoration:underline;text-underline-offset:2px}#fx{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4}#fx i{position:absolute;top:-8vh;font-style:normal;animation:fx linear infinite;opacity:.65;will-change:transform}@keyframes fx{to{transform:translateY(var(--fh,112vh)) rotate(360deg)}}#fx.top{position:absolute;inset:0 0 auto 0;height:170px;z-index:5}#fx.top i{top:-30px}.logo{position:relative}.tdl{position:absolute;z-index:3;filter:drop-shadow(0 2px 2px #0004)}.tdc{position:absolute;top:-2px;right:4px;z-index:2;pointer-events:none;filter:drop-shadow(0 1px 2px #0003)}.tbd{height:30px;background-repeat:repeat-x;background-size:auto 30px;background-position:center top;position:relative;z-index:2}.car>.tie{position:absolute;z-index:2;pointer-events:none;filter:drop-shadow(0 2px 2px #0004)}';
 if(DK.pat&&AREA!=='top')css+=`body{background-image:url(${DK.pat});background-size:260px 220px}.sh h2::after{content:"";display:inline-block;width:12px;height:24px;margin-left:6px;vertical-align:-4px;transform:rotate(12deg);background:url(${DK.tc[0]}) center/contain no-repeat}footer{position:relative}footer::before{content:"";position:absolute;right:16px;top:-14px;width:26px;height:52px;transform:rotate(-16deg);background:url(${DK.tc[3]}) center/contain no-repeat}`;
 const old=document.getElementById('theme-css');if(old)old.remove();document.head.insertAdjacentHTML('beforeend','<style id=theme-css>'+css+'</style>');
 if(x.fx!==false&&th.fx?.length&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const f=document.createElement('div');f.id='fx';if(AREA==='top')f.className='top';f.setAttribute('aria-hidden','true');
  for(let k=0;k<(AREA==='top'?12:16);k++){const i=document.createElement('i');
   if(th.deco==='hats'&&k%5===2)i.innerHTML=`<img src="${DK.fxi[0]}" width="26" alt="">`;
   else if(th.deco==='eggs')i.innerHTML=k%4===3?'🐰':`<img src="${DK.fxi[k%6]}" width="24" alt="">`;
   else if(['hearts','stars','confetti'].includes(th.deco)&&k%4===1)i.innerHTML=`<img src="${DK.fxi[k%DK.fxi.length]}" width="22" alt="">`;
   else i.textContent=th.fx[k%th.fx.length];
   i.style.cssText='left:'+Math.random()*100+'%;font-size:'+(14+Math.random()*14)+'px;animation-duration:'+(AREA==='top'?5+Math.random()*5:9+Math.random()*9)+'s;animation-delay:-'+Math.random()*14+'s';f.appendChild(i)}document.body.appendChild(f)}
 return '<div class=tbar>'+(x.link&&TLINK.test(x.link)?'<a href="'+esc(x.link)+'">'+esc(txt)+'</a>':esc(txt))+'</div>'}
// ---- loja parceira: nome, destino e botão transparente ("Ver oferta na Shopee")
export const storeName=p=>String(p?.merchants?.name||'').trim().replace(/^mercado livre$/i,'Mercado Livre').replace(/^shopee$/i,'Shopee');
export const storeCls=n=>/mercado/i.test(n)?'ml':'';
export const affUrl=p=>/^https:\/\//i.test(p?.affiliate_url||'')?p.affiliate_url:'';
export const outLabel=p=>{const n=storeName(p);return n?'Ver oferta na '+n:'Ver produto na loja parceira'};
export const EXT='<svg class=ext aria-hidden=true width=16 height=16 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=2.2 stroke-linecap=round stroke-linejoin=round><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
// conta o clique (keepalive termina de gravar mesmo depois que a página troca para a loja)
export function trackClick(p){try{fetch(U+'/rest/v1/cr_click_events',{method:'POST',keepalive:true,headers:{apikey:K,Authorization:'Bearer '+K,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({product_id:p.id})}).catch(()=>{})}catch(e){}}
// ---- SEO: título, descrição, canônica e Open Graph da página atual
export function setMeta({title,desc,canonical,image,type}={}){const H=document.head,m=(sel,make)=>H.querySelector(sel)||H.appendChild(make());
 const meta=(attr,k,v)=>{if(v==null)return;const e=m(`meta[${attr}="${k}"]`,()=>{const x=document.createElement('meta');x.setAttribute(attr,k);return x});e.setAttribute('content',v)};
 if(title){document.title=title;meta('property','og:title',title)}
 if(desc){desc=String(desc).replace(/\s+/g,' ').trim().slice(0,200);meta('name','description',desc);meta('property','og:description',desc)}
 if(canonical){const l=m('link[rel=canonical]',()=>Object.assign(document.createElement('link'),{rel:'canonical'}));l.href=canonical;meta('property','og:url',canonical)}
 if(image)meta('property','og:image',image);if(type)meta('property','og:type',type)}
export function jsonLd(obj){const e=document.createElement('script');e.type='application/ld+json';e.textContent=JSON.stringify(obj).replace(/</g,'\\u003c');document.head.appendChild(e)}
// ---- carregamento e erro: o visitante nunca fica olhando para uma tela vazia
export const loading=(txt='Carregando ofertas…',n=4)=>`<div class=ld role=status aria-live=polite><p class=ldm>${esc(txt)}</p><div class=grid aria-hidden=true>${'<div class=sk style="aspect-ratio:3/4"></div>'.repeat(n)}</div></div>`;
export function fail(where,err){if(err)console.error(err);const m=document.getElementById('m');if(!m)return;
 const net=!navigator.onLine||err?.network||/conex|Failed to fetch|NetworkError|Load failed|esgotado/i.test(err?.message||'');
 m.innerHTML=`<div class="box oops" role=alert><h2>${net?'Sem conexão no momento':'Não foi possível carregar '+esc(where||'esta página')}</h2><p class=note>${net?'Parece que a internet está lenta ou instável. Confira a conexão e tente de novo.':'Tivemos um problema temporário. Tente novamente em instantes.'}</p><button class=btn type=button onclick="location.reload()">Tentar de novo</button><a class="btn alt" href="./">Ir para o início</a></div>`}
// ---- categorias estratégicas do Início (agrupam as categorias do painel pelo nome; as demais ficam em "Todas as categorias")
export const GROUPS=[
 {k:'ofertas',n:'Ofertas do dia',d:'Produtos com preço promocional',href:'lista.html?tipo=ofertas',ic:'%'},
 {k:'tecnologia',n:'Tecnologia',d:'Celulares, fones, eletrônicos',kw:['tecnolog','eletronic','informatic','celular','game','audio','fone']},
 {k:'casa',n:'Casa e decoração',d:'Cozinha, organização, móveis',kw:['casa','decora','cozinha','move','utilidade','organiza','eletrodomest']},
 {k:'moda',n:'Moda',d:'Feminina, masculina, acessórios',kw:['moda','acessorios de moda','calcad','roupa']},
 {k:'beleza',n:'Beleza',d:'Maquiagem e cuidados pessoais',kw:['beleza','maquiag','cuidados pessoais','perfum','saude']},
 {k:'destaques',n:'Destaques',d:'Uma seleção diferente da loja a cada visita',href:'lista.html?tipo=destaques',ic:'★'}];
export const groupCats=(g,cats)=>g.kw?(cats||[]).filter(c=>g.kw.some(k=>norm(c.name).includes(k))):[];
export const groupHref=g=>g.href||'lista.html?tipo=grupo&g='+g.k;

const ICO={check:'<svg width=22 height=22 viewBox="0 0 24 24" aria-hidden=true><circle cx=12 cy=12 r=11 fill="#e3f1ea"/><path d="m7 12.5 3.2 3.2L17.5 8.5" fill=none stroke="#0f7a4a" stroke-width=2.4 stroke-linecap=round stroke-linejoin=round/></svg>',
 search:'<svg width=20 height=20 viewBox="0 0 24 24" aria-hidden=true fill=none stroke=currentColor stroke-width=2.4 stroke-linecap=round><circle cx=11 cy=11 r=7 /><path d="m20 20-4-4"/></svg>'};
export {ICO};
const NAV=[['./','Início'],['lista.html?tipo=ofertas','Ofertas'],['lista.html?tipo=categorias','Categorias'],['lista.html?tipo=destaques','Destaques'],['sobre.html','Sobre'],['contato.html','Contato']];
// jogos (raspadinha/roleta/cobrinha): o botão do menu só aparece com pelo menos um jogo ligado em painel › Jogos
export const jogosOn=()=>{const j=S.jogos||{},velhos=j.raspadinha===true||j.roleta===true||j.cobrinha===true;return velhos||j.brickgame===true}; // brickgame sem escolha salva acompanha os outros
function header(){const logo=S.logo&&/^https:\/\//.test(S.logo)?`<img src="${esc(S.logo)}" alt="" width=40 height=40>`:'';
 return `<a class=skip href="${esc(location.pathname+location.search)}#m">Pular para o conteúdo</a>${themeUi(TH)}<header><div class=w><div class=top><a class=logo href="./" aria-label="${esc(S.name)} — página inicial">${logoDeco()}${logo}<span>${esc(S.name)}<small>Vitrine de ofertas de lojas parceiras</small></span></a>
 <form action=lista.html role=search><input type=hidden name=tipo value=busca><label class=sr for=q>Pesquisar produtos</label><input id=q name=q type=search enterkeyhint=search placeholder="O que você está procurando?" value="${esc(qs('tipo')==='busca'?qs('q')||'':'')}"><button type=submit aria-label="Buscar">${ICO.search}</button></form></div>
 <nav class=mn aria-label="Menu principal">${[...NAV,...(jogosOn()?[['jogos.html','Jogos 🎮']]:[])].map(([h,t])=>`<a href="${h}">${t}</a>`).join('')}</nav></div></header>
 <div class=aff><div class=w><span>Vitrine com links de afiliado: a compra é finalizada na loja parceira.</span> <a href="sobre.html#como-funciona">Saiba mais</a></div></div>${stripHtml()}`}
// Assinatura de autoria (dados em js/marca.js); o mesmo texto está fixo no rodapé de cada página .html.
export const assinatura=()=>`<div class=cpy><p class=cpn>${esc(MARCA.plataforma)}</p><p>Plataforma desenvolvida por ${esc(MARCA.criador)}.<br>${esc(MARCA.criadorFuncao)}.</p><p>© ${MARCA.anoCriacao} – ${esc(MARCA.criador)}. Todos os direitos reservados.</p></div>`;
function footer(){const C=contactCfg(S),it=(C.items||[]).filter(x=>x.on!==false&&cHref(x));const wa=it.find(x=>x.type==='whatsapp'),soc=it.filter(x=>CTYPES[x.type]?.g==='rs');
 const info=[MARCA.responsavel&&'Responsável: '+esc(MARCA.responsavel),MARCA.cnpj&&'CNPJ: '+esc(MARCA.cnpj),MARCA.cidade&&esc(MARCA.cidade)].filter(Boolean);
 return `${AREA==='top'?'':stripHtml()}<footer><div class=w><div class=fg>
 <div><h2>${esc(S.name)}</h2><p>${esc(S.slogan)}</p><p>Vitrine de ofertas e links de afiliado de lojas parceiras.</p>${info.length?`<p>${info.join('<br>')}</p>`:''}</div>
 <div><h2>Navegação</h2><ul><li><a href="./">Início</a></li><li><a href="lista.html?tipo=ofertas">Ofertas</a></li><li><a href="lista.html?tipo=categorias">Todas as categorias</a></li><li><a href="lista.html?tipo=destaques">Destaques</a></li>${jogosOn()?'<li><a href="jogos.html">Jogos</a></li>':''}</ul></div>
 <div><h2>Institucional</h2><ul><li><a href="sobre.html">Sobre nós</a></li><li><a href="sobre.html#como-funciona">Como funciona</a></li><li><a href="contato.html">Contato</a></li><li><a href="privacidade.html">Política de privacidade</a></li>
 ${wa?`<li><a href="${esc(cHref(wa))}" target=_blank rel=noopener>WhatsApp</a></li>`:''}${MARCA.emailAtivo&&MARCA.email?`<li><a href="mailto:${esc(MARCA.email)}">${esc(MARCA.email)}</a></li>`:''}${soc.map(x=>`<li><a href="${esc(cHref(x))}" target=_blank rel=noopener>${esc(CTYPES[x.type].n)}</a></li>`).join('')}</ul></div></div>
 <p class=fdis>${DISCLAIMER} Preços, estoques, fretes e condições podem mudar a qualquer momento na loja de destino.${S.footer_text?'':''}</p>
 ${assinatura()}<button type=button id=tema class=temabtn></button> <button type=button id=notifp class=temabtn hidden>🔔 Notificações</button> <button type=button id=guiac class=temabtn hidden><img src="${GUIA_ROSTO}" alt="" width=22 height=22 style="width:22px;height:22px;border-radius:50%;vertical-align:middle;margin:-3px 4px 0 0;object-fit:cover">Chamar a ${GUIA_NOME}</button> <button type=button id=guiat class=temabtn hidden></button></div></footer><div id=lb></div>`}
function shell(){$('#hdr').innerHTML=header();$('#ftr').innerHTML=footer();temaBtn();notifBtn();guiaBtns();
 const pc=location.pathname.match(/\/([pc])\/[\w-]+\/?$/),here=pc?(pc[1]==='c'?'lista.html?tipo=categorias':'produto.html'):(location.pathname.split('/').pop()||'./')+location.search,hn=here==='index.html'?'./':here; // em /c/<slug>/ marca "Categorias"; em /p/<slug>/ nenhum item
 document.querySelectorAll('header nav a').forEach(a=>{const h=a.getAttribute('href');if(h===hn||(h.includes('?')&&hn.startsWith(h))){a.setAttribute('aria-current','page');const n=a.parentNode;if(a.offsetLeft+a.offsetWidth>n.clientWidth)n.scrollLeft=a.offsetLeft-12}})}
export async function boot(){
 if(!CONFIGURED){document.body.insertAdjacentHTML('afterbegin','<p style="background:#fde2e2;color:#7a1010;padding:12px;margin:0;text-align:center">Site ainda não configurado: preencha o arquivo config.js.</p>')}
 shell(); // topo e rodapé aparecem na hora, antes de qualquer consulta
 const {data,error}=await sb.from('cr_site_settings').select('data').eq('id',1).maybeSingle();
 if(error)console.warn('configurações: usando o padrão',error.message);
 S={...DEF,...(data?.data||{})};S.name=String(S.name||DEF.name).replace(/\s+/g,' ').trim();
 const th=themeOn(S);TH=th;DK=th?makeDeco(th.deco):{};AREA=th&&th.cfg.area==='top'?'top':'all';
 if(th)document.documentElement.dataset.temaSazonal=th.cfg.key||'custom';else delete document.documentElement.dataset.temaSazonal;
 // cores: painel › Aparência › "Usar minhas cores personalizadas". Desligado (padrão) = cores nativas da marca (azul-marinho
 // #0b2a5b + azul #1a5fd6, definidas no css/style.css); ligado = as cores escolhidas no painel. Temas sazonais trocam as cores no período do tema.
 {const ok=c=>/^#[0-9a-f]{6}$/i.test(String(c||'').trim()),use=th&&th.cfg.colors!==false?th:S.cores_proprias===true?S:{},r=document.documentElement.style;
  if(ok(use.c1)){r.setProperty('--c1',use.c1);r.setProperty('--ink',use.c1)}
  if(ok(use.c2)){r.setProperty('--c2',use.c2);r.setProperty('--primary',use.c2);r.setProperty('--primary-h',_dark(use.c2,.14));r.setProperty('--soft-blue',_mix(use.c2,'#ffffff',.92))}
  if(ok(use.btn)){r.setProperty('--btn',use.btn);r.setProperty('--btn-h',_dark(use.btn,.14))}
  if(ok(use.accent)){r.setProperty('--accent',use.accent);r.setProperty('--accent-h',_dark(use.accent,.12))}
  if(ok(use.c1)&&ok(use.c2))r.setProperty('--ink-2',_mix(use.c1,use.c2,.28))}
 const t=document.querySelector('title[data-auto]');if(t&&S.seo_title)document.title=String(S.seo_title).replace(/\s+/g,' ').trim(); // só o Início usa o título do painel
 // O favicon oficial fica em /favicon.ico. O painel só define um ícone alternativo
 // quando a página não trouxe o ícone estático (ex.: páginas antigas ou externas).
 if(S.favicon&&/^https:\/\//.test(S.favicon)&&!document.querySelector('link[rel="icon"][href="/favicon.ico"]')){let l=document.querySelector('link[rel=icon]');if(l)l.href=S.favicon}
 shell();
 if(th&&th.cfg.key==='natal'&&th.cfg.snd)initSound();
 fitFx();addEventListener('load',fitFx);addEventListener('resize',fitFx);
 if(CONFIGURED){swReg();pushBar().catch(e=>console.warn(e)).finally(()=>setTimeout(()=>pushSyncProfile(),3000));visitTrack();socialTrack()}
 return S}
// ---- cliques nas redes sociais (Instagram e Facebook) do rodapé e da seção "Acompanhe nas redes sociais" do Início.
// Estatísticas do painel; dados em cr_social_clicks via supabase/10-redes-sociais.sql. Não muda nada no visual nem nos links:
// o registro sai no momento do toque (antes de o navegador abrir a rede social) com keepalive, que termina de enviar mesmo
// se a página for trocada. Duplicados: toques repetidos em 1,5 s são ignorados aqui e o servidor confere de novo (mesmo código/3 s).
const SNET=h=>/(^|\.)(instagram\.com|instagr\.am)$/i.test(h)?'instagram':/(^|\.)(facebook\.com|fb\.com|fb\.me)$/i.test(h)?'facebook':'';
let sOn=false;const sLast={};
function socialTrack(){if(sOn)return;sOn=true;
 const hit=e=>{try{if(e.type==='auxclick'&&e.button!==1)return;const a=e.target.closest?.('a[href]');if(!a)return;const box=a.closest('footer,#redes');if(!box)return;
  let net='';try{net=SNET(new URL(a.href,location.href).hostname)}catch(x){}if(!net)return;
  const now=Date.now();if(now-(sLast[net]||0)<1500)return;sLast[net]=now;
  let sid=null;try{sid=JSON.parse(localStorage.getItem(VK))?.id||null}catch(x){}
  const id=crypto.randomUUID?.();if(!id)return;
  fetch(U+'/rest/v1/rpc/cr_social_track',{method:'POST',keepalive:true,headers:{apikey:K,'Content-Type':'application/json'},
   body:JSON.stringify({p_id:id,p_network:net,p_origin:box.id==='redes'?'redes':'rodape',p_sid:sid,p_page:(location.pathname.split('/').pop()||'index.html')})}).catch(()=>{})}catch(x){}};
 document.addEventListener('click',hit,{capture:true,passive:true});document.addEventListener('auxclick',hit,{capture:true,passive:true})}
// ---- monitoramento de visitantes (Estatísticas do painel): só um código anônimo de sessão, sem dados pessoais.
// Entrada ao abrir o site; sinal de atividade a cada 30 s com a aba visível; saída ao fechar/sair.
// A mesma sessão é reaproveitada por 30 min (recarregar ou trocar de página não conta nova entrada).
// Se o navegador fechar sem aviso, o servidor encerra a sessão após 3 min sem sinal.
const VK='cr_visit',VIDLE=30*60e3,VBEAT=30e3;let vOn=false;
// ---- de onde veio a visita (painel › Estatísticas › "De onde vêm as visitas"). Só a origem e, de outros sites, só o domínio.
// Prioridade: parâmetro no link (?origem=) › código de clique dos anúncios › navegador interno do app › página anterior › direto.
const SRC_PAR={yt:'youtube',youtube:'youtube',ig:'instagram',instagram:'instagram',insta:'instagram',tt:'tiktok',tiktok:'tiktok',
 fb:'facebook',facebook:'facebook',meta:'facebook',wa:'whatsapp',whatsapp:'whatsapp',zap:'whatsapp',google:'internet',bing:'internet',internet:'internet',direto:'direto'};
const hostOf=u=>{try{return new URL(u).hostname.toLowerCase().replace(/^www\.|^m\./,'')}catch(e){return ''}};
export function detectSource(o={}){const href=o.href??location.href,ua=o.ua??navigator.userAgent??'',ref=o.ref??document.referrer??'',own=(o.host??location.hostname).toLowerCase().replace(/^www\./,'');
 let q;try{q=new URL(href).searchParams}catch(e){q=new URLSearchParams()}
 const igApp=/Instagram/i.test(ua),fbApp=/FBAN|FBAV|FB_IAB|FBIOS/.test(ua),ttApp=/musical_ly|BytedanceWebview|TikTok/i.test(ua);
 const p=(q.get('origem')||q.get('utm_source')||q.get('ref')||'').trim().toLowerCase();
 if(p){const k=p.replace(/[^a-z0-9.-]/g,'');if(SRC_PAR[k])return {source:SRC_PAR[k],ref:''};
  if(/(^|\.)(google|bing|yahoo|duckduckgo|ecosia|yandex|brave)(\.|$)/.test(k))return {source:'internet',ref:k};return {source:'outros',ref:k.slice(0,100)}}
 if(q.has('fbclid'))return {source:igApp?'instagram':'facebook',ref:''};
 if(q.has('ttclid'))return {source:'tiktok',ref:''};
 if(q.has('gclid'))return {source:'internet',ref:''};
 if(igApp)return {source:'instagram',ref:''};if(fbApp)return {source:'facebook',ref:''};if(ttApp)return {source:'tiktok',ref:''};
 if(ref){if(/^android-app:\/\//i.test(ref)){const a=ref.slice(14).split(/[/?#]/)[0].toLowerCase();
   return /whatsapp/.test(a)?{source:'whatsapp',ref:''}:/instagram/.test(a)?{source:'instagram',ref:''}:/facebook|katana|orca/.test(a)?{source:'facebook',ref:''}:/zhiliaoapp|musically|tiktok/.test(a)?{source:'tiktok',ref:''}:/youtube/.test(a)?{source:'youtube',ref:''}:/googlequicksearchbox|google/.test(a)?{source:'internet',ref:'google.com'}:{source:'outros',ref:a.slice(0,100)}}
  const h=hostOf(ref);if(!h)return {source:'direto',ref:''};
  if(h===own||h.endsWith('.'+own))return {source:'direto',ref:''};
  if(/(^|\.)(youtube\.com|youtu\.be)$/.test(h))return {source:'youtube',ref:''};
  if(/(^|\.)instagram\.com$/.test(h))return {source:'instagram',ref:''};
  if(/(^|\.)tiktok\.com$/.test(h))return {source:'tiktok',ref:''};
  if(/(^|\.)(facebook\.com|fb\.me|fb\.com)$/.test(h))return {source:'facebook',ref:''};
  if(/(^|\.)(whatsapp\.com|wa\.me)$/.test(h))return {source:'whatsapp',ref:''};
  if(/(^|\.)(google|bing|yahoo|duckduckgo|ecosia|yandex|brave)\./.test(h)||/(^|\.)(search\.brave\.com|duckduckgo\.com)$/.test(h))return {source:'internet',ref:h.slice(0,100)};
  return {source:'outros',ref:h.slice(0,100)}}
 return {source:'direto',ref:''}}
// tira da barra de endereço os parâmetros de origem (quem compartilhar o link não leva a origem de outra pessoa)
function cleanSourceParams(){try{const u=new URL(location.href);let mud=false;
 for(const k of [...u.searchParams.keys()])if(k==='origem'||/^utm_/i.test(k)||k==='fbclid'||k==='ttclid'||k==='gclid'){u.searchParams.delete(k);mud=true}
 if(mud)history.replaceState(history.state,'',u.pathname+(u.search?u.search:'')+u.hash)}catch(e){}}
function visitTrack(){if(vOn||navigator.webdriver||!crypto.randomUUID){cleanSourceParams();return}vOn=true;
 let SRC={source:'direto',ref:''};try{SRC=detectSource()}catch(e){}cleanSourceParams();
 // origem da visita: só quando uma sessão NOVA é criada; se o SQL 13 ainda não foi rodado, o erro é ignorado
 const sendSource=id=>{try{fetch(U+'/rest/v1/rpc/cr_visit_source',{method:'POST',keepalive:true,headers:{apikey:K,'Content-Type':'application/json'},body:JSON.stringify({p_sid:id,p_source:SRC.source,p_ref:SRC.ref||null})}).catch(()=>{})}catch(e){}};
 let mem=null;const rd=()=>{try{return JSON.parse(localStorage.getItem(VK))||mem}catch(e){return mem}},wr=o=>{mem=o;try{localStorage.setItem(VK,JSON.stringify(o))}catch(e){}};
 const sid=(fresh)=>{let o=rd(),nova=false;if(fresh||!o||!o.id||Date.now()-(o.t||0)>VIDLE){o={id:crypto.randomUUID(),t:Date.now()};nova=true}wr(o);if(nova)sendSource(o.id);return o.id};
 let act=Date.now(),timer=null,ended=false,inNav=0;
 const send=async(ev,keep)=>{const o=rd()||{};if(ev!=='end'&&o.id)wr({...o,t:Date.now()});
  try{const r=await fetch(U+'/rest/v1/rpc/cr_visit_track',{method:'POST',keepalive:!!keep,headers:{apikey:K,'Content-Type':'application/json'},body:JSON.stringify({p_sid:o.id,p_event:ev})});
   if(ev!=='end'&&r.ok&&(await r.json())==='expired'){sid(true);await send('start')}}catch(e){}};
 const stop=()=>{clearInterval(timer);timer=null};
 const beat=()=>{if(document.visibilityState!=='visible'){stop();return}
  if(Date.now()-act>VIDLE){stop();if(!ended){ended=true;send('end')}return}send('ping')};
 const wake=()=>{act=Date.now();if(document.visibilityState!=='visible')return;
  if(ended){ended=false;sid(true);send('start')}else if(!timer)send('ping');if(!timer)timer=setInterval(beat,VBEAT)};
 ['pointerdown','keydown','scroll','touchstart'].forEach(e=>addEventListener(e,()=>{const was=Date.now()-act>VIDLE;act=Date.now();if(was||ended)wake()},{passive:true,capture:true}));
 document.addEventListener('visibilitychange',()=>document.visibilityState==='visible'?wake():stop());
 // navegação interna (links do próprio site / busca): não é saída, a próxima página continua a sessão
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&!e.defaultPrevented&&a.origin===location.origin&&a.target!=='_blank'&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey)inNav=Date.now()},true);
 document.addEventListener('submit',()=>{inNav=Date.now()},true);
 addEventListener('pagehide',()=>{stop();if(ended||Date.now()-inNav<5e3)return;send('end',true)});
 addEventListener('pageshow',e=>{if(e.persisted){ended=false;wake()}});
 sid();send('start');timer=setInterval(beat,VBEAT)}
const SEL='id,slug,name,price,price_max,old_price,offer,offer_start,offer_end,featured,category_id,created_at,merchants:cr_merchants(name),product_images:cr_product_images(url,sort)';
export const isOffer=p=>p.offer&&(!p.offer_end||new Date(p.offer_end)>new Date())&&(!p.offer_start||new Date(p.offer_start)<=new Date());
// preço em faixa (ex.: Shopee): "R$ 14,50 – R$ 25,90" quando price_max for maior que o preço
export const isRange=p=>p.price!=null&&p.price_max!=null&&+p.price_max>+p.price;
export const priceTxt=p=>p.price==null?'':money(p.price)+(isRange(p)?' – '+money(p.price_max):'');
// se a coluna price_max ainda não existir no banco (SQL 02 não executado), busca sem ela para o site não parar
let NOMAX=false;const sel=()=>NOMAX?SEL.replace('price_max,',''):SEL,miss=e=>!!e&&/price_max/.test(e.message||'');
export const showOld=p=>p.old_price>p.price&&(!p.offer||isOffer(p));
export const cover=p=>[...(p.product_images||[])].sort((a,b)=>a.sort-b.sort)[0]?.url||PH;
// miniatura (320px) para os cards: fotos da Shopee aceitam o sufixo _tn e ficam ~10x mais leves; as demais ficam como estão
// (sem "lookbehind" na expressão: iPhones com iOS anterior ao 16.4 não entendem e o site inteiro parava de funcionar)
export const thumb=p=>{const u=cover(p);return /^https:\/\/cf\.shopee\.com\.br\/file\/[\w-]+$/.test(u)&&!/_tn$/.test(u)?u+'_tn':u};
// ---- busca: ignora acentos, maiúsculas e espaços extras; exige TODAS as palavras (em qualquer ordem) e ordena por relevância
export const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const STOP=new Set('a o e de da do das dos com sem para pra por em no na nos nas um uma ou'.split(' '));
// palavras da busca já normalizadas; "calças" vira "calca" para achar singular e plural
export const sTokens=q=>{const w=norm(q).split(' ').filter(Boolean),t=w.filter(x=>!STOP.has(x)&&(x.length>1||/\d/.test(x)));
 return [...new Set((t.length?t:w).map(x=>x.length>3&&/[^s]s$/.test(x)?x.slice(0,-1):x))]};
// padrão ilike que aceita a letra com ou sem acento (o servidor traz candidatos; a conferência exata é feita em sMatch)
export const sPat=t=>'%'+t.replace(/[aeiouc]/g,'_')+'%';
const sWords=s=>norm(s).split(' ');
// pontuação de relevância (0 = não atende); name e desc são o texto original
export function sMatch(toks,name,desc=''){if(!toks.length)return 1;const n=norm(name),d=norm(desc),nw=sWords(name);let sc=0;
 for(const t of toks){const inN=n.includes(t);if(!inN&&!d.includes(t))return 0;
  if(inN){sc+=10;if(nw.some(w=>w===t||w===t+'s'||w===t+'es'))sc+=6;else if(nw.some(w=>w.startsWith(t)))sc+=3;if(nw[0]?.startsWith(t))sc+=2}else sc+=1}
 const ph=toks.join(' ');if(toks.length>1&&n.includes(ph))sc+=15;if(n.startsWith(ph))sc+=5;return sc}
export const sFilter=(toks,arr,get=x=>x.name)=>!toks.length?arr:arr.map(x=>[x,sMatch(toks,get(x))]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
// candidatos no banco: cada palavra tem que aparecer no nome OU na descrição
function sQuery(r,toks,desc=true){for(const t of toks)r=desc?r.or(`name.ilike.${sPat(t)},description.ilike.${sPat(t)}`):r.ilike('name',sPat(t));return r}
export async function list(o={}){if(o.q&&sTokens(o.q).length)return search(o);let res=await list1(o);if(miss(res.error)){NOMAX=true;res=await list1(o)}return res}
async function search({q,offer,featured,cat,cats,page=1,per=12}){const toks=sTokens(q),now=new Date().toISOString();
 const cand=async tk=>{let r=sb.from('cr_products').select('id,name,description,created_at').eq('status','active');
  if(offer)r=r.eq('offer',true).or('offer_end.is.null,offer_end.gt.'+now).or('offer_start.is.null,offer_start.lte.'+now);
  if(featured)r=r.eq('featured',true);if(cat)r=r.eq('category_id',cat);if(cats?.length)r=r.in('category_id',cats);
  const {data,error}=await sQuery(r,tk).limit(2000);if(error)return {error,rows:[]};
  return {rows:(data||[]).map(p=>({id:p.id,c:p.created_at,s:sMatch(tk,p.name,p.description)})).filter(x=>x.s)}};
 let {rows,error}=await cand(toks),similar=false;
 // nada com todas as palavras: mostra os que têm pelo menos uma no nome (avisando que são parecidos)
 if(!rows.length&&!error&&toks.length>1){const m=new Map();for(const t of toks)for(const x of (await cand([t])).rows)if(x.s>=10){const o=m.get(x.id);if(o)o.s+=x.s;else m.set(x.id,x)}rows=[...m.values()];similar=rows.length>0}
 rows.sort((a,b)=>b.s-a.s||(a.c<b.c?1:-1));const ids=rows.slice((page-1)*per,page*per).map(x=>x.id);
 return {data:await byIds(ids),count:rows.length,error,similar}}
// maxPrice: só produtos com preço até esse valor, do mais barato para o mais caro (página dos achadinhos)
async function list1({offer,featured,destaques,q,cat,cats,maxPrice,page=1,per=12}={}){
 let r=sb.from('cr_products').select(sel(),{count:'exact'}).eq('status','active');const now=new Date().toISOString();
 if(offer)r=r.eq('offer',true).or('offer_end.is.null,offer_end.gt.'+now).or('offer_start.is.null,offer_start.lte.'+now);
 if(featured)r=r.eq('featured',true);if(destaques)r=r.order('featured',{ascending:false});/* destaques automáticos: os marcados no painel vêm primeiro, depois os mais recentes */if(cat)r=r.eq('category_id',cat);if(cats?.length)r=r.in('category_id',cats);
 if(maxPrice!=null)r=r.lte('price',maxPrice).order('price',{ascending:true});
 const {data,count,error}=await r.order('created_at',{ascending:false}).range((page-1)*per,page*per-1);
 return {data:data||[],count:count||0,error}}
// página "Ver todos" dos Destaques: TODOS os produtos ativos (os novos entram sozinhos), numa ordem sorteada a cada visita.
// A semente (seed) é um código aleatório que fica só no endereço da página, para a paginação seguir a mesma ordem; nada é guardado no aparelho.
// Começa no ponto sorteado e dá a volta pela lista inteira: nenhum produto se repete entre as páginas.
export async function sortidosPag(seed,page=1,per=24){const o=(page-1)*per;
 const seg=gt=>sb.from('cr_products').select(sel(),{count:'exact'}).eq('status','active').or((gt?'id.gt.':'id.lte.')+seed).order('id',{ascending:true});
 const conta=gt=>sb.from('cr_products').select('id',{count:'exact'}).eq('status','active').or((gt?'id.gt.':'id.lte.')+seed).limit(1);
 const [ca,cb]=await Promise.all([conta(1),conta(0)]);if(ca.error||cb.error)return {data:[],count:0,error:ca.error||cb.error};
 const A=ca.count||0,B=cb.count||0,tot=A+B,fim=Math.min(o+per,tot),pd=[];
 if(o<A)pd.push(seg(1).range(o,Math.min(fim,A)-1));if(fim>A)pd.push(seg(0).range(Math.max(0,o-A),fim-A-1));
 let rs=await Promise.all(pd);if(rs.some(r=>miss(r.error))){NOMAX=true;return sortidosPag(seed,page,per)}
 const err=rs.find(r=>r.error)?.error,data=rs.flatMap(r=>r.data||[]);return {data,count:tot,error:data.length?null:err||null}}
// produtos sorteados de toda a loja numa única consulta: começa num ponto aleatório (os códigos dos produtos são aleatórios)
// e pega os próximos ativos; se chegar ao fim da lista, completa pelo começo. Nada é guardado no aparelho.
export async function sortidos(per=24){const go=(r0,n)=>{let q=sb.from('cr_products').select(sel()).eq('status','active');if(r0)q=q.or('id.gt.'+r0);return q.order('id',{ascending:true}).limit(n)};
 let {data,error}=await go(crypto.randomUUID(),per);if(miss(error)){NOMAX=true;({data,error}=await go(crypto.randomUUID(),per))}
 data=data||[];if(!error&&data.length<per){const r=await go(null,per-data.length);const tem=new Set(data.map(p=>p.id));data=[...data,...(r.data||[]).filter(p=>!tem.has(p.id))]}
 return {data,error}}
export async function byIds(ids){if(!ids?.length)return [];const go=()=>sb.from('cr_products').select(sel()).eq('status','active').in('id',ids);let {data,error}=await go();if(miss(error)){NOMAX=true;({data}=await go())}const m=Object.fromEntries((data||[]).map(p=>[p.id,p]));return ids.map(i=>m[i]).filter(Boolean)}
export function card(p){const o=isOffer(p),n=storeName(p),t=cleanTitle(p.name);
 return `<article class=card><div class=im>${o?'<span class=tag>Oferta</span>':''}<img loading=lazy decoding=async width=320 height=320 src="${esc(thumb(p))}" data-full="${esc(cover(p))}" onerror="this.onerror=null;this.src=this.dataset.full" alt="${esc(t)}">${cornerDeco()}</div>
 <div class=cb><h3><a class=lk data-pid="${esc(p.id)}" href="${/^[\w-]+$/.test(p.slug||'')?'p/'+p.slug+'/':'produto.html?id='+esc(p.id)}">${esc(t)}</a></h3><div class=pr>${p.price!=null?`<b${isRange(p)?' class=rg':''}>${priceTxt(p)}</b>`:''}${showOld(p)?`<s><span class=sr>Preço anterior: </span>${money(p.old_price)}</s>`:''}</div>${n?`<span class=st><i class="${storeCls(n)}" aria-hidden=true></i>Vendido na ${esc(n)}</span>`:''}<span class="btn alt" aria-hidden=true>Ver detalhes</span></div></article>`}

// ---- página de contato: ícones, links e configuração (guardada em cr_site_settings.data.contact)
const _sk=(d,w=2)=>`<g fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
const _PH='M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z';
export const CTYPES={
 whatsapp:{n:'WhatsApp',g:'at',c:'#25D366',ph:'(11) 91234-5678',s:_sk('<path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1 0 12 2.5z"/>')+`<path fill="#fff" transform="translate(6.6 6.6) scale(.45)" d="${_PH}"/>`},
 phone:{n:'Telefone',g:'at',c:'#1e6bff',ph:'(11) 3333-4444',s:`<path fill="#fff" d="${_PH}"/>`},
 email:{n:'E-mail',g:'at',c:'#e5384f',ph:'contato@sualoja.com',s:_sk('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5 12 13l8.5-6.5"/>')},
 instagram:{n:'Instagram',g:'rs',c:'#d6246e',ph:'@sualoja ou link',s:_sk('<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/>')+'<circle cx="17.2" cy="6.8" r="1.2" fill="#fff"/>'},
 facebook:{n:'Facebook',g:'rs',c:'#1877f2',ph:'link da página',s:'<path fill="#fff" d="M14 8.5V7c0-.8.3-1.2 1.3-1.2H17V2.2h-2.6C11.5 2.2 10.4 4 10.4 6.7v1.8H8v3.6h2.4V22H14v-9.9h2.7l.4-3.6z"/>'},
 youtube:{n:'YouTube',g:'rs',c:'#ff0000',ph:'link do canal ou @canal',s:'<rect x="2" y="5" width="20" height="14" rx="4.5" fill="#fff"/><path d="M10 8.8v6.4l5.6-3.2z" fill="#ff0000"/>'},
 site:{n:'Outro site',g:'lk',c:'#0f766e',ph:'www.seusite.com.br',s:_sk('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="3.8" ry="9"/><path d="M3 12h18"/>',1.8)}};
export const CGROUPS={at:'Atendimento',rs:'Redes sociais',lk:'Outro site'};
export const cIcon=(it,sz=44)=>{const t=CTYPES[it.type]||CTYPES.site;
 if(it.icon&&/^https?:\/\//i.test(it.icon))return `<img class=cic src="${esc(it.icon)}" alt="" width=${sz} height=${sz}>`;
 return `<svg class=cic viewBox="-4 -4 32 32" width=${sz} height=${sz} aria-hidden=true><rect x="-4" y="-4" width="32" height="32" rx="9" fill="${it.color||t.c}"/>${t.s}</svg>`};
export function cHref(it){const v=String(it.value||'').trim();if(!v)return '';const t=it.type,d=v.replace(/\D/g,'');
 if(/^(https?:\/\/|mailto:|tel:)/i.test(v))return v.replace(/\s/g,'');
 if(t==='whatsapp')return d.length>=10?'https://wa.me/'+(d.length<=11?'55'+d:d)+(it.msg?'?text='+encodeURIComponent(it.msg):''):'';
 if(t==='phone')return d.length>=8?'tel:+'+(d.length<=11?'55'+d:d):'';
 if(t==='email')return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?'mailto:'+v:'';
 const B={instagram:'https://instagram.com/',facebook:'https://facebook.com/',youtube:'https://youtube.com/@'},h=v.replace(/^@/,'');
 if(B[t]&&/^[\w.-]+$/.test(h))return B[t]+h;
 if(/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v))return 'https://'+v;
 return ''}
export const CBLOCKS={sobre:'Sobre a loja',at:'Atendimento',rs:'Redes sociais',lk:'Outro site',horario:'Horário de atendimento'};
// configuração da página; se ainda não foi salva no painel, monta a partir dos dados que já existem (telefone, e-mail, Instagram, Facebook)
export function contactCfg(s){const c=s?.contact;if(c&&Array.isArray(c.items))return {...c,blocks:c.blocks?.length?c.blocks:Object.keys(CBLOCKS).map(k=>({k,on:true}))};
 const items=[];if(s?.phone)items.push({type:'whatsapp',label:'WhatsApp',value:s.phone,on:true});if(s?.email)items.push({type:'email',label:'E-mail',value:s.email,on:true});
 if(s?.instagram)items.push({type:'instagram',label:'Instagram',value:s.instagram,on:true});if(s?.facebook)items.push({type:'facebook',label:'Facebook',value:s.facebook,on:true});
 return {title:'Fale com a gente',subtitle:s?.contact_text||'Estamos aqui para ajudar. Escolha o canal que preferir.',store_name:'',intro:'',about:s?.about||'',hours:'',logo:'',show_logo:true,cover:'',
  blocks:Object.keys(CBLOCKS).map(k=>({k,on:true})),items}}

// ---- notificações push (receber ofertas no celular)
export const SW_URL=new URL('../sw.js?u='+encodeURIComponent(U)+'&k='+encodeURIComponent(K),import.meta.url).href;
export const pushOk=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
export const isIOS=()=>/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
export const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let _reg=null;
export function swReg(){if(!('serviceWorker' in navigator))return Promise.resolve(null);
 return _reg||(_reg=navigator.serviceWorker.register(SW_URL,{scope:new URL('../',import.meta.url).pathname}).then(()=>navigator.serviceWorker.ready).catch(e=>{console.warn('SW',e);_reg=null;return null}))}
// chave VAPID em base64url -> Uint8Array (formato exigido pelo pushManager.subscribe)
export function b64uToBytes(s){s=String(s).trim();const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))}
async function saveSub(sub){const j=sub.toJSON();const {error}=await sb.rpc('cr_push_subscribe',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_user_agent:navigator.userAgent.slice(0,300),p_origin:location.origin});if(error)throw error;return sub}
export async function currentSub(){if(!pushOk())return null;const r=await swReg();return r?r.pushManager.getSubscription():null}
// só chame depois de um toque do visitante (o navegador exige)
export async function pushSubscribe(){
 if(!pushOk())throw new Error(isIOS()&&!isStandalone()?'No iPhone, adicione o site à Tela de Início e abra pelo ícone para ativar.':'Este navegador não aceita notificações.');
 // no app (APK) a resposta da janela do Android às vezes nunca chega à página: também confere a permissão de tempos em tempos
 const perm=await new Promise(res=>{let done=false;const end=v=>{if(!done){done=true;clearInterval(t);res(v)}};
  const t=setInterval(()=>{if(Notification.permission!=='default')end(Notification.permission)},500);
  try{const p=Notification.requestPermission(end);if(p&&p.then)p.then(end,()=>end(Notification.permission))}catch(_){end(Notification.permission)}});
 if(perm!=='granted')throw new Error(perm==='denied'?'As notificações estão bloqueadas. Libere nas configurações do navegador para este site.':'Permissão não concedida.');
 const r=await swReg();if(!r)throw new Error('Não foi possível preparar as notificações neste aparelho.');
 let sub=await r.pushManager.getSubscription();
 if(!sub){let key=S.vapid_public_key;if(!key){const {data}=await sb.from('cr_site_settings').select('data').eq('id',1).maybeSingle();key=data?.data?.vapid_public_key}
  if(!key)throw new Error('Notificações ainda não configuradas na loja.');
  sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64uToBytes(key)})}
 return saveSub(sub)}
export async function pushUnsubscribe(){const sub=await currentSub();if(!sub)return;await sb.rpc('cr_push_unsubscribe',{p_endpoint:sub.endpoint});await sub.unsubscribe()}
function iosHelp(){const d=document.createElement('div');d.id='pnh';
 d.innerHTML=`<div role=dialog aria-modal=true aria-labelledby=pnht><h3 id=pnht>📲 Ativar ofertas no iPhone</h3><p>No iPhone, as notificações só funcionam com o site instalado na Tela de Início:</p>
 <ol><li>Toque em <b>Compartilhar</b> <span aria-hidden=true>⬆️</span> (na barra do Safari).</li><li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li><li>Abra o <b>Compras Rápidas</b> pelo novo ícone e toque de novo em <b>Receber ofertas no celular</b>.</li></ol>
 <p class=note>Precisa do iOS 16.4 ou mais novo.</p><button class="btn big" type=button>Entendi</button></div>`;
 d.onclick=e=>{if(e.target===d||e.target.tagName==='BUTTON')d.remove()};document.body.appendChild(d);d.querySelector('button').focus()}
const PN_KEY='cr_push_dismiss',PN_OK='cr_push_ok',PN_OFF='cr_push_off',PN_PERS='cr_push_pers',PN_SYNC='cr_push_sync',PN_SIG='cr_push_sig';
async function pushBar(){
 if(guiaVaiAbrir())return;                     // primeira visita: o guia (mascote) oferece as notificações no tour
 const ios=isIOS(),inst=isStandalone();
 if(!pushOk()&&!(ios&&!inst))return;          // navegador sem suporte: não mostra nada
 if(pushOk()&&Notification.permission==='denied')return;
 try{if(+localStorage.getItem(PN_KEY)>Date.now()||localStorage.getItem(PN_OFF)==='1')return}catch(_){}
 let ok=false;try{ok=localStorage.getItem(PN_OK)==='1'}catch(_){}
 if(pushOk()){const sub=await currentSub().catch(()=>null);
  if(sub){if(Notification.permission==='granted')saveSub(sub).catch(()=>{});try{localStorage.setItem(PN_OK,'1')}catch(_){}return} // já inscrito: esconde (e confirma no banco)
  // permissão já dada (ex.: app instalado/APK, que às vezes perde a inscrição ao fechar): reinscreve em silêncio, sem perguntar de novo
  if(Notification.permission==='granted'){try{await pushSubscribe();try{localStorage.setItem(PN_OK,'1')}catch(_){}return}catch(e){console.warn('push',e);if(ok)return}}
 }
 if(ok)return; // já aceitou antes neste aparelho: não pergunta de novo
 document.head.insertAdjacentHTML('beforeend',`<style>#pnb{background:#fff;border-bottom:1px solid #cdd8e8;color:#12213a}#pnb .w{display:flex;align-items:center;gap:10px;padding:8px 12px;flex-wrap:wrap}#pnb p{margin:0;flex:1 1 180px;font-size:.92rem}#pnb .btn{padding:8px 14px;font-weight:700;font-size:.92rem}#pnb .x{background:none;border:0;font-size:1.4rem;line-height:1;color:#556;cursor:pointer;min-width:44px;min-height:44px}
#pnh{position:fixed;inset:0;background:#000a;z-index:60;display:grid;place-items:center;padding:16px}#pnh>div{background:#fff;border-radius:14px;padding:18px;max-width:420px;width:100%}#pnh h3{margin:0 0 8px;color:var(--c1)}#pnh ol{padding-left:20px}#pnh li{margin:6px 0}</style>`);
 const bar=document.createElement('div');bar.id='pnb';
 bar.innerHTML=`<div class=w><p>🔔 <b>Receba novas ofertas no celular.</b> Avisamos quando entrar novidade na vitrine.</p><button class=btn type=button id=pnok>Receber ofertas no celular</button><button class=x type=button id=pnx aria-label="Agora não">×</button></div>`;
 const h=$('#hdr');(h?h:document.body).insertAdjacentElement(h?'afterend':'afterbegin',bar);
 $('#pnx').onclick=()=>{try{localStorage.setItem(PN_KEY,Date.now()+7*864e5)}catch(_){}bar.remove();fitFx()};
 $('#pnok').onclick=async()=>{if(ios&&!inst)return iosHelp();const b=$('#pnok');b.disabled=true;b.textContent='Ativando…';
  try{await pushSubscribe();try{localStorage.setItem(PN_OK,'1')}catch(_){}pushSyncProfile(true);bar.querySelector('.w').innerHTML='<p>✅ Pronto! Você vai receber nossas ofertas neste aparelho.</p>';setTimeout(()=>{bar.remove();fitFx()},4000)}
  catch(e){b.disabled=false;b.textContent='Receber ofertas no celular';alert(e.message||e);if(Notification.permission==='denied'){bar.remove();fitFx()}}};
 // ao voltar para o app (depois da janela de permissão do Android), fecha a faixa se já estiver tudo certo
 const chk=async()=>{if(document.hidden||!bar.isConnected||!pushOk())return;
  if(Notification.permission==='denied'){bar.remove();fitFx();return}
  if(Notification.permission!=='granted')return;
  try{if(!await currentSub())await pushSubscribe();try{localStorage.setItem(PN_OK,'1')}catch(_){}bar.remove();fitFx()}catch(e){console.warn('push',e)}};
 document.addEventListener('visibilitychange',chk);addEventListener('focus',chk);addEventListener('pageshow',chk);
 fitFx()}
// ---- ofertas personalizadas por notificação: o aparelho envia só um resumo dos interesses (categorias, segmentos e faixa de preço),
// e só se o visitante aceitou notificações e não desligou "ofertas personalizadas". Buscas digitadas e produtos vistos nunca saem do aparelho.
export const persOn=()=>{try{return localStorage.getItem(PN_PERS)!=='0'}catch(_){return true}};
export async function pushSyncProfile(force){try{
 if(!CONFIGURED||!pushOk()||Notification.permission!=='granted')return;const sub=await currentSub();if(!sub)return;
 let pers=persOn(),sum=null;if(pers){const V=await import('./vitrine.js');if(V.optedOut())pers=false;else sum=V.interestSummary(S)}
 // envia de novo quando os interesses principais (ou a hora preferida) mudaram (ex.: acabou de se inscrever e depois navegou), sem esperar 6 h;
 // fora isso, no máximo a cada 6 h. Antes, quem se inscrevia e navegava em seguida ficava horas sem perfil no servidor.
 const sig=!pers?'off':sum?Object.keys(sum.cat).slice(0,3).join(',')+'|'+(sum.h??'')+'|'+Math.min(sum.hn||0,3):'-';let last='';try{last=localStorage.getItem(PN_SIG)||''}catch(_){}
 if(!force&&sig===last&&Date.now()-(+localStorage.getItem(PN_SYNC)||0)<6*36e5)return;
 const {error}=await sb.rpc('cr_push_perfil',{p_endpoint:sub.endpoint,p_interesses:sum,p_personalizar:pers});
 if(!error)try{localStorage.setItem(PN_SYNC,String(Date.now()));localStorage.setItem(PN_SIG,sig)}catch(_){} }catch(e){console.warn('perfil de notificações',e)}}
// botão "🔔 Notificações" no rodapé: o visitante vê se estão ligadas, desliga a personalização ou desativa os avisos
function notifBtn(){const b=$('#notifp');if(!b||!CONFIGURED||!(pushOk()||isIOS()))return;b.hidden=false;b.onclick=()=>notifPanel().catch(e=>alert(e.message||e))}
async function notifPanel(){document.getElementById('npf')?.remove();
 const sub=pushOk()?await currentSub().catch(()=>null):null,on=!!sub&&Notification.permission==='granted',d=document.createElement('div');d.id='npf';
 if(!document.getElementById('npst'))document.head.insertAdjacentHTML('beforeend','<style id=npst>#pnh{position:fixed;inset:0;background:#000a;z-index:60;display:grid;place-items:center;padding:16px}#pnh>div{background:#fff;border-radius:14px;padding:18px;max-width:420px;width:100%}#pnh h3{margin:0 0 8px;color:var(--c1)}#pnh ol{padding-left:20px}#pnh li{margin:6px 0}</style>');
 d.innerHTML=`<style>#npf{position:fixed;inset:0;background:#000a;z-index:60;display:grid;place-items:center;padding:16px}#npf>div{background:#fff;color:#12213a;border-radius:14px;padding:18px;max-width:420px;width:100%}#npf h3{margin:0 0 8px;color:var(--c1)}#npf label{display:flex;gap:10px;align-items:flex-start;margin:12px 0;font-size:.95rem}#npf input{width:22px;height:22px;flex:0 0 auto;margin-top:1px}#npf .row2{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}</style>
 <div role=dialog aria-modal=true aria-labelledby=npft><h3 id=npft>🔔 Notificações</h3>
 ${on?`<p>Ativas neste aparelho.</p><label><input type=checkbox id=npp ${persOn()?'checked':''}><span>Ofertas do meu interesse</span></label>
  <div class=row2><button class="btn alt" type=button id=npx>Desativar notificações</button><button class=btn type=button id=npc>Fechar</button></div>`
 :`<p>${pushOk()||isIOS()?'Receber ofertas no celular?':'Este navegador não recebe notificações.'}</p><div class=row2>${pushOk()||isIOS()?'<button class=btn type=button id=npa>Permitir</button>':''}<button class="btn alt" type=button id=npc>Fechar</button></div>`}
 <p class=note style="margin:12px 0 0;font-size:.8rem"><a href="privacidade.html" style="text-decoration:underline">Privacidade</a></p></div>`;
 document.body.appendChild(d);const close=()=>d.remove();d.onclick=e=>{if(e.target===d)close()};d.querySelector('#npc').onclick=close;d.querySelector('button').focus();
 d.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 const pp=d.querySelector('#npp');if(pp)pp.onchange=()=>{try{localStorage.setItem(PN_PERS,pp.checked?'1':'0')}catch(_){}pushSyncProfile(true)};
 const x=d.querySelector('#npx');if(x)x.onclick=async()=>{if(!confirm('Desativar as notificações neste aparelho? Você pode ativar de novo aqui mesmo.'))return;
  x.disabled=true;try{await pushUnsubscribe();try{localStorage.setItem(PN_OFF,'1');localStorage.removeItem(PN_OK)}catch(_){}close();alert('Notificações desativadas neste aparelho.')}catch(e){x.disabled=false;alert(e.message||e)}};
 const a=d.querySelector('#npa');if(a)a.onclick=async()=>{if(isIOS()&&!isStandalone()){close();return iosHelp()}a.disabled=true;
  try{await pushSubscribe();try{localStorage.removeItem(PN_OFF);localStorage.setItem(PN_OK,'1')}catch(_){}await pushSyncProfile(true);close();alert('Pronto! Notificações ativadas neste aparelho.')}catch(e){a.disabled=false;alert(e.message||e)}}}
// Chave do tema (no rodapé): "claro" (padrão) mantém a página clara mesmo com o celular no modo escuro; "auto" deixa o navegador seguir o tema do celular.
function temaBtn(){const b=$('#tema');if(!b)return;const R=document.documentElement;let auto=R.dataset.tema==='auto';
 const draw=()=>{b.textContent=auto?'Tema: igual ao do celular (tocar para deixar claro)':'Tema: sempre claro (tocar para seguir o celular)';b.setAttribute('aria-pressed',String(!auto))};
 b.onclick=()=>{auto=!auto;if(auto)R.dataset.tema='auto';else delete R.dataset.tema;try{auto?localStorage.setItem('cr_tema','auto'):localStorage.removeItem('cr_tema')}catch(e){}draw()};draw()}
// ---- rede de segurança: qualquer erro inesperado troca o "Carregando…" por uma mensagem amigável com "Tentar de novo"
function rescue(e){setTimeout(()=>{const l=[...document.querySelectorAll('#m [data-ld]')];if(!l.length)return;console.error('falha ao carregar',e?.reason||e?.error||e);
 const err=e?.reason||e?.error,net=!navigator.onLine||err?.network||/fetch|network|load failed|conex/i.test(err?.message||'');
 l.forEach((x,i)=>{x.removeAttribute('data-ld');x.innerHTML=i?'':`<div class="box oops" role=alert><h2>${net?'Sem conexão no momento':'Não foi possível carregar o conteúdo'}</h2><p class=note>${net?'Confira a internet e tente de novo.':'Tivemos um problema temporário. Tente novamente em instantes.'}</p><button class=btn type=button onclick="location.reload()">Tentar de novo</button></div>`})},0)}
addEventListener('unhandledrejection',rescue);addEventListener('error',e=>{if(e.error)rescue(e)});
