(function(root){
  'use strict';
  function conflicts(n,regions,cats){const out=new Set();for(let a=0;a<cats.length;a++)for(let b=a+1;b<cats.length;b++){const i=cats[a],j=cats[b],r=Math.floor(i/n),s=Math.floor(j/n),c=i%n,d=j%n;if(r===s||c===d||regions[i]===regions[j]||(Math.abs(r-s)<=1&&Math.abs(c-d)<=1)){out.add(i);out.add(j);}}return [...out];}
  function validate({n,regions,fixed=[],blocked=[]}){
    if(!Number.isInteger(n)||n<4||n>12)throw Error('棋盤大小須為 4–12 格。');
    if(!Array.isArray(regions)||regions.length!==n*n||regions.some(x=>!Number.isInteger(x)||x<0||x>=n))throw Error('請先為每一格指定色塊。');
    if(new Set(regions).size!==n)throw Error('需要恰好 '+n+' 種色塊。');
    for(const list of [fixed,blocked])if(!Array.isArray(list)||new Set(list).size!==list.length||list.some(i=>!Number.isInteger(i)||i<0||i>=n*n))throw Error('已知位置資料不完整。');
    if(fixed.some(i=>blocked.includes(i)))throw Error('同一格不能同時有貓咪與排除標記。');
    if(conflicts(n,regions,fixed).length)throw Error('已知貓咪互相衝突，請檢查行列、色塊及相鄰格。');
  }
  function excluded(n,regions,cats){const out=new Set();for(const j of cats)for(let i=0;i<n*n;i++)if(i!==j&&(Math.floor(i/n)===Math.floor(j/n)||i%n===j%n||regions[i]===regions[j]||(Math.abs(Math.floor(i/n)-Math.floor(j/n))<=1&&Math.abs(i%n-j%n)<=1)))out.add(i);cats.forEach(i=>out.delete(i));return out;}
  function solve(p,options={}){
    validate(p);const {n,regions,fixed=[],blocked=[]}=p,start=Date.now(),limit=options.limit||50,maxNodes=options.maxNodes||2000000,timeout=options.timeout||5000;
    const banned=new Set(blocked),assigned=Array(n).fill(-1),solutions=[],trace=[];let columns=0,colors=0,nodes=0,stopReason=null,firstTrace=[];
    for(const i of fixed){assigned[Math.floor(i/n)]=i%n;columns|=1<<(i%n);colors|=1<<regions[i];}
    function search(depth,cols,gs){
      if(stopReason)return;if(++nodes>maxNodes){stopReason='nodes';return;}if((nodes&127)===0&&Date.now()-start>timeout){stopReason='timeout';return;}
      if(depth===n){solutions.push([...assigned]);if(solutions.length===1)firstTrace=trace.map(x=>({...x}));if(solutions.length>=limit)stopReason='limit';return;}
      let row=-1,available=null;
      for(let r=0;r<n;r++)if(assigned[r]<0){const list=[];for(let c=0;c<n;c++){const i=r*n+c;if(banned.has(i)||(cols&(1<<c))||(gs&(1<<regions[i])))continue;if(r>0&&assigned[r-1]>=0&&Math.abs(c-assigned[r-1])<=1)continue;if(r<n-1&&assigned[r+1]>=0&&Math.abs(c-assigned[r+1])<=1)continue;list.push(c);}if(!list.length)return;if(available===null||list.length<available.length){row=r;available=list;}}
      for(const col of available){assigned[row]=col;trace.push({row,col,candidates:available.length});search(depth+1,cols|(1<<col),gs|(1<<regions[row*n+col]));trace.pop();assigned[row]=-1;if(stopReason)break;}
    }
    search(fixed.length,columns,colors);return {solutions,complete:!stopReason,stopReason,nodes,elapsed:Date.now()-start,trace:firstTrace};
  }
  function reasoningHints({n,regions,cats=[]}){
    const banned=excluded(n,regions,cats),free=regions.flatMap((_,i)=>!cats.includes(i)&&!banned.has(i)?[i]:[]),hints=[],letters='ABCDEFGHIJKL';
    for(let g=0;g<n;g++){const cells=free.filter(i=>regions[i]===g);if(cells.length===1)hints.push('先觀察色塊 '+letters[g]+'：排除與已放貓咪同行、同列或相鄰的格子，再數一數還有幾格可放。');if(cells.length>1){const rows=new Set(cells.map(i=>Math.floor(i/n))),cols=new Set(cells.map(i=>i%n));if(rows.size===1)hints.push('色塊 '+letters[g]+' 的可用格都集中在同一行。這一行的其他顏色還能放貓嗎？');if(cols.size===1)hints.push('色塊 '+letters[g]+' 的可用格都集中在同一列。這一列的其他顏色還能放貓嗎？');}}
    for(let r=0;r<n;r++)if(free.filter(i=>Math.floor(i/n)===r).length===1)hints.push('先看第 '+(r+1)+' 行：依照同列、同色及相鄰規則排除位置，再數一數剩下的可能。');
    return hints.length?hints:['從可用格較少的色塊開始，比較每種放法是否讓其他行、列或色塊無處可放。手動叉號只是筆記，必要時可以擦除重新檢查。'];
  }
  const api={validate,conflicts,excluded,solve,reasoningHints};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CatEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
