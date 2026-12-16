const fs=require('fs');const ck=JSON.parse(fs.readFileSync('ckpts.json'));
// smooth fitness, then pick 4 snapshots (Easy, Medium, Hard, Extreme Hard), the first as strong as the old level 6 at evenly spaced skill levels
const sm=ck.map((c,i)=>{const a=ck.slice(Math.max(0,i-2),i+3);return a.reduce((s,x)=>s+x.f,0)/a.length;});
let best=0;sm.forEach((v,i)=>{if(i>20&&v>sm[best])best=i;});
const lo=0.70,hi=sm[best],picks=[];const NL=4;
for(let k=0;k<NL-1;k++){const tgt=lo+(hi-lo)*k/(NL-1);let i=ck.findIndex((c,j)=>j>=2&&sm[j]>=tgt&&c.f>=tgt-0.1&&(!picks.length||j>picks[picks.length-1]));if(i<0)i=best-1;picks.push(i);}
picks.push(best);
const levels=picks.map((i,k)=>({gen:ck[i].gen,win:ck[i].win,f:ck[i].f,p:ck[i].p}));
console.log(levels.map(l=>`gen ${l.gen} f=${l.f} win=${l.win}`).join('\n'));
let html=fs.readFileSync('template.html','utf8');
const b64=f=>fs.readFileSync('fonts/'+f).toString('base64');
const face=(fam,w,f)=>`@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(f)}) format("woff2")}`;
html=html.replace('/*FONTS*/',()=>[face('Bowlby One',400,'bowlby-one-latin-400-normal.woff2'),face('IBM Plex Mono',400,'ibm-plex-mono-latin-400-normal.woff2'),face('IBM Plex Mono',600,'ibm-plex-mono-latin-600-normal.woff2')].join('\n'));
html=html.replace('/*SIM*/',()=>fs.readFileSync('sim.js','utf8')).replace('/*LEVELS*/[]',()=>JSON.stringify(levels));
fs.writeFileSync('index.html',html);console.log('index.html',html.length);
