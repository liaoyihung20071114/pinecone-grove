// 顏色數多於棋盤大小（每種顏色最多一隻）：求解結果與暴力法完全一致。
const E=require('../src/engine.js'),assert=require('node:assert/strict');
let seed=3,checked=0;const R=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const key=a=>a.map(s=>s.join(',')).sort().join('|');
for(let t=0;t<400;t++){const n=4+t%3,k=n+1+t%5,reg=Array.from({length:n*n},()=>Math.floor(R()*k));if(new Set(reg).size<n)continue;
 const r=E.solve({n,regions:reg},{limit:5000});const brute=[];
 const rec=(row,a)=>{if(row===n){brute.push([...a]);return;}for(let c=0;c<n;c++){if(a.includes(c))continue;if(row&&Math.abs(a[row-1]-c)<=1)continue;if(a.some((cc,rr)=>reg[rr*n+cc]===reg[row*n+c]))continue;a.push(c);rec(row+1,a);a.pop();}};rec(0,[]);
 assert.equal(r.complete,true);assert.equal(key(r.solutions),key(brute),'board '+t);checked++;}
assert.throws(()=>E.solve({n:5,regions:Array(25).fill(0).map((_,i)=>i%4)}),/至少需要 5 種色塊/);
console.log('PASS colors: '+checked+' boards with more colors than rows match brute force; fewer colors rejected');
