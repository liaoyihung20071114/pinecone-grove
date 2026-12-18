(function(root){
  'use strict';
  function conflicts(n,regions,cats){const out=new Set();for(let a=0;a<cats.length;a++)for(let b=a+1;b<cats.length;b++){const i=cats[a],j=cats[b],r=Math.floor(i/n),s=Math.floor(j/n),c=i%n,d=j%n;if(r===s||c===d||regions[i]===regions[j]||(Math.abs(r-s)<=1&&Math.abs(c-d)<=1)){out.add(i);out.add(j);}}return [...out];}
  function validate({n,regions,fixed=[],blocked=[]}){
    if(!Number.isInteger(n)||n<4||n>12)throw Error('棋盤大小須為 4–12 格。');
    if(!Array.isArray(regions)||regions.length!==n*n||regions.some(x=>!Number.isInteger(x)||x<0||x>=16))throw Error('請先為每一格指定色塊。');
    if(new Set(regions).size<n)throw Error('至少需要 '+n+' 種色塊（每行一隻松鼠，每種顏色最多一隻）。');
    for(const list of [fixed,blocked])if(!Array.isArray(list)||new Set(list).size!==list.length||list.some(i=>!Number.isInteger(i)||i<0||i>=n*n))throw Error('已知位置資料不完整。');
    if(fixed.some(i=>blocked.includes(i)))throw Error('同一格不能同時有松鼠與排除標記。');
    if(conflicts(n,regions,fixed).length)throw Error('已知松鼠互相衝突，請檢查行列、色塊及相鄰格。');
  }
  function excluded(n,regions,cats){const out=new Set();for(const j of cats)for(let i=0;i<n*n;i++)if(i!==j&&(Math.floor(i/n)===Math.floor(j/n)||i%n===j%n||regions[i]===regions[j]||(Math.abs(Math.floor(i/n)-Math.floor(j/n))<=1&&Math.abs(i%n-j%n)<=1)))out.add(i);cats.forEach(i=>out.delete(i));return out;}
  function solve(p,options={}){
    validate(p);const {n,regions,fixed=[],blocked=[]}=p,start=Date.now(),limit=options.limit||50,maxNodes=options.maxNodes||2000000,timeout=options.timeout||5000;
    // 優化：用型別陣列取代 Set；每一層除了「挑候選最少的行」之外，
    // 也檢查是否有尚未使用的列已經沒有候選格；顏色數等於棋盤大小時（每色恰好一隻），也檢查尚未使用的顏色。
    // 顏色數多於棋盤大小時，規則是「每種顏色最多一隻」。
    // 這只剪掉不可能有解的分支，因此解答、順序與第一組解的推理軌跡都與原版相同。
    let used=0;for(const g of regions)used|=1<<g;const all=(1<<n)-1,mustUseAll=new Set(regions).size===n,banned=new Uint8Array(n*n),region=Int32Array.from(regions),assigned=new Int32Array(n).fill(-1),solutions=[],trace=[],buf=new Int32Array(n*n);
    let columns=0,colors=0,nodes=0,stopReason=null,firstTrace=[];
    for(const i of blocked)banned[i]=1;
    for(const i of fixed){assigned[Math.floor(i/n)]=i%n;columns|=1<<(i%n);colors|=1<<region[i];}
    function search(depth,cols,gs){
      if(stopReason)return;if(++nodes>maxNodes){stopReason='nodes';return;}if((nodes&127)===0&&Date.now()-start>timeout){stopReason='timeout';return;}
      if(depth===n){solutions.push(Array.from(assigned));if(solutions.length===1)firstTrace=trace.map(x=>({...x}));if(solutions.length>=limit)stopReason='limit';return;}
      let row=-1,best=n+1,colSeen=0,colorSeen=0;
      for(let r=0;r<n;r++){
        if(assigned[r]>=0)continue;
        const up=r>0?assigned[r-1]:-1,down=r<n-1?assigned[r+1]:-1;let count=0;
        for(let c=0,i=r*n;c<n;c++,i++){
          if(banned[i]||(cols>>c)&1||(gs>>region[i])&1)continue;
          if(up>=0&&c-up<=1&&up-c<=1)continue;if(down>=0&&c-down<=1&&down-c<=1)continue;
          count++;colSeen|=1<<c;colorSeen|=1<<region[i];
        }
        if(!count)return;
        if(count<best){best=count;row=r;}
      }
      if(((cols|colSeen)&all)!==all||(mustUseAll&&((gs|colorSeen)&used)!==used))return;
      const up=row>0?assigned[row-1]:-1,down=row<n-1?assigned[row+1]:-1,base=depth*n;let k=0;
      for(let c=0,i=row*n;c<n;c++,i++){
        if(banned[i]||(cols>>c)&1||(gs>>region[i])&1)continue;
        if(up>=0&&c-up<=1&&up-c<=1)continue;if(down>=0&&c-down<=1&&down-c<=1)continue;
        buf[base+k++]=c;
      }
      for(let j=0;j<k;j++){const col=buf[base+j];assigned[row]=col;trace.push({row,col,candidates:k});search(depth+1,cols|(1<<col),gs|(1<<region[row*n+col]));trace.pop();assigned[row]=-1;if(stopReason)break;}
    }
    search(fixed.length,columns,colors);return {solutions,complete:!stopReason,stopReason,nodes,elapsed:Date.now()-start,trace:firstTrace};
  }
  function reasoningHints({n,regions,cats=[]}){
    const banned=excluded(n,regions,cats),free=regions.flatMap((_,i)=>!cats.includes(i)&&!banned.has(i)?[i]:[]),hints=[],letters='ABCDEFGHIJKL';
    for(let g=0;g<n;g++){const cells=free.filter(i=>regions[i]===g);if(cells.length===1)hints.push('先觀察色塊 '+letters[g]+'：排除與已放松鼠同行、同列或相鄰的格子，再數一數還有幾格可放。');if(cells.length>1){const rows=new Set(cells.map(i=>Math.floor(i/n))),cols=new Set(cells.map(i=>i%n));if(rows.size===1)hints.push('色塊 '+letters[g]+' 的可用格都集中在同一行。這一行的其他顏色還能放松鼠嗎？');if(cols.size===1)hints.push('色塊 '+letters[g]+' 的可用格都集中在同一列。這一列的其他顏色還能放松鼠嗎？');}}
    for(let r=0;r<n;r++)if(free.filter(i=>Math.floor(i/n)===r).length===1)hints.push('先看第 '+(r+1)+' 行：依照同列、同色及相鄰規則排除位置，再數一數剩下的可能。');
    return hints.length?hints:['從可用格較少的色塊開始，比較每種放法是否讓其他行、列或色塊無處可放。手動叉號只是筆記，必要時可以擦除重新檢查。'];
  }
  const api={validate,conflicts,excluded,solve,reasoningHints};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CatEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
