// 確認網頁實際使用的是 C（WebAssembly）求解器，且結果、節點數、推理軌跡與 JavaScript 備用版完全相同。
const assert=require('node:assert/strict'),E=require('../src/engine.js'),levels=require('../src/levels.json');
assert.equal(E.usingWasm(),true);
let seed=7;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const cases=levels.map(l=>({n:l.n,regions:l.regions}));
for(let k=0;k<300;k++){const n=5+Math.floor(rnd()*6),colors=n+Math.floor(rnd()*4),regions=Array.from({length:n*n},()=>Math.floor(rnd()*colors));if(new Set(regions).size>=n)cases.push({n,regions});}
for(const p of cases)for(const opt of [{limit:2},{limit:50},{limit:1,maxNodes:300}]){
  const a=E.solve(p,opt),b=E.solveJS(p,opt);
  assert.deepEqual(a.solutions,b.solutions);assert.equal(a.nodes,b.nodes);assert.equal(a.stopReason,b.stopReason);assert.deepEqual(a.trace,b.trace);
}
console.log('PASS wasm: '+cases.length+' boards — C/WebAssembly solver identical to JS (solutions, nodes, stop reason, trace)');
