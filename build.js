const fs=require('fs');const ck=JSON.parse(fs.readFileSync('ckpts.json'));
// smooth fitness, then pick 8 snapshots at evenly spaced skill levels
const sm=ck.map((c,i)=>{const a=ck.slice(Math.max(0,i-2),i+3);return a.reduce((s,x)=>s+x.f,0)/a.length;});
let best=0;sm.forEach((v,i)=>{if(i>20&&v>sm[best])best=i;});
const lo=sm[2],hi=sm[best],picks=[];
for(let k=0;k<7;k++){const tgt=lo+(hi-lo)*Math.pow(k/7,0.9);let i=ck.findIndex((c,j)=>j>=2&&sm[j]>=tgt&&c.f>=tgt-0.1&&(!picks.length||j>picks[picks.length-1]));if(i<0)i=best-1;picks.push(i);}
picks.push(best);
const maps=[0,1,2,3,4,1,3,4];
const levels=picks.map((i,k)=>({gen:ck[i].gen,win:ck[i].win,f:ck[i].f,map:maps[k],p:ck[i].p}));
console.log(levels.map(l=>`gen ${l.gen} f=${l.f} win=${l.win}`).join('\n'));
let html=fs.readFileSync('template.html','utf8');
html=html.replace('/*SIM*/',()=>fs.readFileSync('sim.js','utf8')).replace('/*LEVELS*/[]',()=>JSON.stringify(levels));
fs.writeFileSync('index.html',html);console.log('index.html',html.length);
