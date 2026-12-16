const fs=require('fs');const S=require('./sim.js');
// Easy and Medium: snapshots of the 250-parameter run, widened to 500. Hard and Extreme Hard: the 500-parameter run.
const old=JSON.parse(fs.readFileSync('ckpts250.json')),ck=JSON.parse(fs.readFileSync('ckpts.json'));
const oldAt=g=>{const c=old.find(c=>c.gen===g);return {gen:c.gen,win:c.win,f:c.f,p:S.widen(c.p)};};
const sm=ck.map((c,i)=>{const a=ck.slice(Math.max(0,i-2),i+3);return a.reduce((s,x)=>s+x.f,0)/a.length;});
let best=0;sm.forEach((v,i)=>{if(i>20&&v>sm[best])best=i;});
let mid=ck.findIndex((c,i)=>i>5&&sm[i]>=sm[0]+(sm[best]-sm[0])*0.5);if(mid<0||mid>=best)mid=Math.floor(best/2);
const pick=i=>({gen:ck[i].gen,win:ck[i].win,f:ck[i].f,p:ck[i].p});
const levels=[oldAt(114),oldAt(498),pick(mid),pick(best)];
console.log(levels.map(l=>`gen ${l.gen} f=${l.f} win=${l.win} n=${l.p.length}`).join('\n'));
let html=fs.readFileSync('template.html','utf8');
const b64=f=>fs.readFileSync('fonts/'+f).toString('base64');
const face=(fam,w,f)=>`@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(f)}) format("woff2")}`;
html=html.replace('/*FONTS*/',()=>[face('Bowlby One',400,'bowlby-one-latin-400-normal.woff2'),face('IBM Plex Mono',400,'ibm-plex-mono-latin-400-normal.woff2'),face('IBM Plex Mono',600,'ibm-plex-mono-latin-600-normal.woff2')].join('\n'));
html=html.replace('/*SIM*/',()=>fs.readFileSync('sim.js','utf8')).replace('/*LEVELS*/[]',()=>JSON.stringify(levels));
fs.writeFileSync('index.html',html);console.log('index.html',html.length);
