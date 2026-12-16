const fs=require('fs');
// Easy: 100-parameter bot. Medium: 250. Hard and Extreme Hard: two snapshots of the 500-parameter run. You Cannot Beat This: 1000.
const rd=f=>JSON.parse(fs.readFileSync(f));
const smooth=ck=>ck.map((c,i)=>{const a=ck.slice(Math.max(0,i-2),i+3);return a.reduce((s,x)=>s+x.f,0)/a.length;});
const bestOf=ck=>{const sm=smooth(ck);let b=ck.length-1;sm.forEach((v,i)=>{if(i>ck.length*0.3&&v>sm[b])b=i;});return b;};
const pick=(ck,i)=>({gen:ck[i].gen,win:ck[i].win,f:ck[i].f,p:ck[i].p});
const c100=rd('ckpts100.json'),c250=rd('ckpts250b.json'),c500=rd('ckpts.json');
const sm=smooth(c500),best=bestOf(c500);
let mid=c500.findIndex((c,i)=>i>5&&sm[i]>=sm[0]+(sm[best]-sm[0])*0.5);if(mid<0||mid>=best)mid=Math.floor(best/2);
const c1000=rd('ckpts1000.json');
// Easy uses a mid-training snapshot of the 100-parameter bot: its final one fights as well as the 250.
const s100=smooth(c100);let easy=s100.findIndex(v=>v>=1.0);if(easy<0)easy=bestOf(c100);
const levels=[pick(c100,easy),pick(c250,bestOf(c250)),pick(c500,mid),pick(c500,best),pick(c1000,bestOf(c1000))];
console.log(levels.map(l=>`gen ${l.gen} f=${l.f} win=${l.win} params=${l.p.length}`).join('\n'));
let html=fs.readFileSync('template.html','utf8');
const b64=f=>fs.readFileSync('fonts/'+f).toString('base64');
const face=(fam,w,f)=>`@font-face{font-family:"${fam}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(f)}) format("woff2")}`;
html=html.replace('/*FONTS*/',()=>[face('Bowlby One',400,'bowlby-one-latin-400-normal.woff2'),face('IBM Plex Mono',400,'ibm-plex-mono-latin-400-normal.woff2'),face('IBM Plex Mono',600,'ibm-plex-mono-latin-600-normal.woff2')].join('\n'));
html=html.replace('/*SIM*/',()=>fs.readFileSync('sim.js','utf8')).replace('/*LEVELS*/[]',()=>JSON.stringify(levels));
fs.writeFileSync('index.html',html);console.log('index.html',html.length);
