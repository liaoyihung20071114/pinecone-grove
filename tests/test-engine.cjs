// 比對優化後的求解器與原版：解答、順序、軌跡完全一致，並比較速度。
const assert=require('node:assert/strict'),path=require('node:path');
const E=require('../src/engine.js'),O=require(process.env.ORIG||path.join(__dirname,'engine.orig.js')),levels=require('../src/levels.json');
function rnd(seed){return()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;};}
function board(n,R){const reg=Array(n*n).fill(-1),q=[];const cells=[...Array(n*n).keys()].sort(()=>R()-.5).slice(0,n);cells.forEach((c,g)=>{reg[c]=g;q.push(c);});
 while(q.length){const k=Math.floor(R()*q.length),c=q[k],r=Math.floor(c/n),col=c%n,nb=[];if(r>0)nb.push(c-n);if(r<n-1)nb.push(c+n);if(col>0)nb.push(c-1);if(col<n-1)nb.push(c+1);const f=nb.filter(x=>reg[x]<0);if(!f.length){q.splice(k,1);continue;}const x=f[Math.floor(R()*f.length)];reg[x]=reg[c];q.push(x);}return reg;}
const R=rnd(7),cases=levels.map(p=>({n:p.n,regions:p.regions}));
for(let t=0;t<120;t++){const n=4+t%9;const regions=board(n,R);const fixed=[],blocked=[];if(t%3===1)blocked.push(...[...Array(n*n).keys()].filter(()=>R()<.15));cases.push({n,regions,fixed,blocked});}
let better=0,tn=0,to=0,nn=0,no=0;
for(const p of cases){const opt={limit:50,maxNodes:2000000,timeout:60000};
 let t=process.hrtime.bigint();const a=E.solve(p,opt);tn+=Number(process.hrtime.bigint()-t);t=process.hrtime.bigint();const b=O.solve(p,opt);to+=Number(process.hrtime.bigint()-t);
 if(b.complete||b.stopReason==='limit'){assert.deepEqual(a.solutions,b.solutions);assert.equal(a.complete,b.complete);}else{assert.deepEqual(a.solutions.slice(0,b.solutions.length),b.solutions);better++;}if(b.solutions.length)assert.deepEqual(a.trace,b.trace);nn+=a.nodes;no+=b.nodes;}
console.log('PASS engine: '+cases.length+' boards same solutions/order/trace as original ('+better+' where original gave up but optimized finished). time '+(to/1e6).toFixed(0)+'ms -> '+(tn/1e6).toFixed(0)+'ms, nodes '+no+' -> '+nn);
