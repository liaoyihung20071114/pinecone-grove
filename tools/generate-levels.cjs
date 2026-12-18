// 全新關卡產生器：隨機擺好答案 → 從答案格長出相連色塊 → 檢查唯一解 → 依推理技巧分級 → 每種尺寸排出由易到難的 8 關。
// 用法：node tools/generate-levels.cjs [種子]
const fs=require('node:fs'),path=require('node:path'),E=require('../src/engine.js'),L=require('../src/logic.js');
const old=new Set(require(process.env.OLD||'../src/levels.json').map(p=>p.regions.join(',')));
let seed=Number(process.argv[2]||20261218);const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const plan={5:['basic','basic','basic','cross','cross','cross','cross','cross'],7:['basic','basic','cross','cross','cross','cross','advanced','advanced'],9:['basic','cross','cross','cross','cross','advanced','advanced','advanced']};
function connected(regions,n,g){const cells=regions.flatMap((x,i)=>x===g?[i]:[]);if(!cells.length)return false;const seen=new Set([cells[0]]),q=[cells[0]];while(q.length){const i=q.pop(),r=Math.floor(i/n),c=i%n;for(const [rr,cc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]){const j=rr*n+cc;if(rr>=0&&rr<n&&cc>=0&&cc<n&&regions[j]===g&&!seen.has(j)){seen.add(j);q.push(j);}}}return seen.size===cells.length;}
function board(n){
  const cols=shuffle([...Array(n).keys()]);if(cols.some((c,r)=>r&&Math.abs(c-cols[r-1])<=1))return null;
  const regions=Array(n*n).fill(-1),seeds=new Set(cols.map((c,r)=>r*n+c));cols.forEach((c,r)=>regions[r*n+c]=r);
  const weight=Array.from({length:n},()=>.3+random()*1.4);
  while(regions.includes(-1)){
    const edges=[];regions.forEach((g,i)=>{if(g<0)return;const r=Math.floor(i/n),c=i%n;for(const [rr,cc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]])if(rr>=0&&rr<n&&cc>=0&&cc<n&&regions[rr*n+cc]<0)edges.push([rr*n+cc,g]);});
    let t=random()*edges.reduce((s,[,g])=>s+weight[g],0),k=0;while((t-=weight[edges[k][1]])>0)k++;regions[edges[k][0]]=edges[k][1];
  }
  // 修補：還有第二組解時，把那組解的一隻松鼠所在格子改劃給相鄰色塊，讓那組解失效；保持每個色塊相連、答案格不動。
  for(let step=0;step<300;step++){
    const r=E.solve({n,regions},{limit:2,maxNodes:200000});if(!r.complete&&r.stopReason!=='limit')return null;if(r.solutions.length===1)break;
    const other=r.solutions.find(s=>s.some((c,row)=>!seeds.has(row*n+c)));const cand=shuffle(other.map((c,row)=>row*n+c).filter(i=>!seeds.has(i)));let moved=false;
    for(const i of cand){const g=regions[i],row=Math.floor(i/n),c=i%n,nb=shuffle([[row-1,c],[row+1,c],[row,c-1],[row,c+1]].filter(([a,b])=>a>=0&&a<n&&b>=0&&b<n).map(([a,b])=>regions[a*n+b]).filter(h=>h!==g));
      for(const h of nb){regions[i]=h;if(connected(regions,n,g)){moved=true;break;}regions[i]=g;}if(moved)break;}
    if(!moved)return null;
  }
  const sizes=Array(n).fill(0);regions.forEach(g=>sizes[g]++);if(sizes.filter(s=>s===1).length>2||Math.max(...sizes)>Math.round(n*2.2))return null; // 色塊大小要平均一點，避免一塊佔掉半個棋盤
  const map=new Map();return regions.map(g=>{if(!map.has(g))map.set(g,map.size);return map.get(g);});
}
const levels=[];
for(const n of [5,7,9]){
  const want=plan[n],pool={basic:[],cross:[],advanced:[]},need=g=>want.filter(x=>x===g).length;let tries=0;
  while(Object.keys(pool).some(g=>pool[g].length<need(g))){
    if(++tries>(n===9?40000:40000))throw Error('generation limit '+n+' '+JSON.stringify(Object.fromEntries(Object.entries(pool).map(([k,v])=>[k,v.length]))));
    const regions=board(n);if(!regions||old.has(regions.join(',')))continue;
    const r=E.solve({n,regions},{limit:2});if(!r.complete||r.solutions.length!==1)continue;
    const g=L.grade({n,regions}).id;if(pool[g].length>=need(g)||pool[g].some(p=>p.regions.join(',')===regions.join(',')))continue;
    const full=E.solve({n,regions},{limit:2});pool[g].push({n,regions,solution:full.solutions[0],nodes:full.nodes});
  }
  for(const g of Object.keys(pool))pool[g].sort((a,b)=>a.nodes-b.nodes);
  const used={basic:0,cross:0,advanced:0};
  want.forEach((g,i)=>{const p=pool[g][used[g]++];levels.push({n,id:n+'-'+(i+1),regions:p.regions,solution:p.solution});});
  console.log(n+'×'+n+': '+want.join(' ')+' ('+tries+' boards tried)');
}
const dir=path.resolve(__dirname,'../src');
fs.writeFileSync(path.join(dir,'levels.js'),'window.CAT_LEVELS='+JSON.stringify(levels)+';\n');fs.writeFileSync(path.join(dir,'levels.json'),JSON.stringify(levels));
console.log('Generated '+levels.length+' new unique connected levels');
