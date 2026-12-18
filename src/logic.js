(function(root){
  'use strict';
  const E=root.CatEngine||(typeof require!=='undefined'?require('./engine.js'):null),letters='ABCDEFGHIJKL';
  const unique=a=>[...new Set(a)],row=(i,n)=>Math.floor(i/n),col=(i,n)=>i%n;
  function touches(a,b,n,regions){return row(a,n)===row(b,n)||col(a,n)===col(b,n)||regions[a]===regions[b]||(Math.abs(row(a,n)-row(b,n))<=1&&Math.abs(col(a,n)-col(b,n))<=1);}
  function board(p,cats,marks){
    const {n,regions}=p,banned=E.excluded(n,regions,cats),notes=new Set(marks),free=regions.flatMap((_,i)=>!cats.includes(i)&&!banned.has(i)&&!notes.has(i)?[i]:[]),groups=[];
    for(const type of ['row','column','region'])for(let k=0;k<n;k++){
      const matches=i=>type==='row'?row(i,n)===k:type==='column'?col(i,n)===k:regions[i]===k;
      if(cats.some(matches))continue;
      const all=regions.flatMap((_,i)=>matches(i)?[i]:[]),cells=free.filter(matches),name=type==='row'?'第 '+(k+1)+' 行':type==='column'?'第 '+(k+1)+' 列':'色塊 '+letters[k];groups.push({type,key:k,name,all,cells});
    }
    return {n,regions,banned,free,groups};
  }
  function deductions(p,cats=[],marks=[]){
    const b=board(p,cats,marks),{n,regions,free,groups}=b,moves=[];
    const add=(kind,rank,scope,intro,detail,targets=[],cat=null)=>{if(targets.length||cat!==null)moves.push({kind,rank,scope:unique(scope),intro,detail,targets:unique(targets),cat});};
    for(const g of groups)if(g.cells.length===1)add('single',1,g.all,'先看看'+g.name+'，依規則排除後還剩幾個候選格？',g.name+'排除已放松鼠造成的限制和你的叉號後，只剩 1 個候選格。因為這個範圍必須恰好有一隻松鼠，所以那個候選格不能再排除。',[],g.cells[0]);
    for(const g of groups){
      if(g.cells.length<2)continue;
      const dimensions=g.type==='region'?['row','column']:['region'];
      for(const dimension of dimensions){const keys=unique(g.cells.map(i=>dimension==='row'?row(i,n):dimension==='column'?col(i,n):regions[i]));if(keys.length!==1)continue;const other=groups.find(x=>x.type===dimension&&x.key===keys[0]);if(!other)continue;const targets=other.cells.filter(i=>!g.cells.includes(i));add('locked',2,[...g.all,...other.all],'觀察'+g.name+'的候選格：它們是否全落在同一個'+(dimension==='region'?'色塊':'行列')+'裡？',g.name+'還有 '+g.cells.length+' 個候選格，全部位於'+other.name+'。這個範圍必須保留給'+g.name+'的松鼠，因此'+other.name+'其餘 '+targets.length+' 個候選格可以排除。',targets);}
    }
    for(const dimension of ['row','column']){
      const regionsLeft=groups.filter(g=>g.type==='region');
      for(let a=0;a<regionsLeft.length;a++)for(let c=a+1;c<regionsLeft.length;c++){
        const x=regionsLeft[a],y=regionsLeft[c],keys=unique([...x.cells,...y.cells].map(i=>dimension==='row'?row(i,n):col(i,n)));if(keys.length!==2||!x.cells.length||!y.cells.length)continue;
        const targets=free.filter(i=>keys.includes(dimension==='row'?row(i,n):col(i,n))&&regions[i]!==x.key&&regions[i]!==y.key),axis=dimension==='row'?'行':'列';
        add('pair',3,[...x.all,...y.all],x.name+'與'+y.name+'各需要一隻松鼠，看看它們是否共同佔住兩個'+axis+'。',x.name+'與'+y.name+'的候選格都只在第 '+keys.map(k=>k+1).join('、')+' '+axis+'。兩隻松鼠必須分別使用這兩'+axis+'，所以這兩'+axis+'其他色塊的 '+targets.length+' 個候選格可以排除。',targets);
      }
    }
    for(const g of groups)if(g.cells.length>1){const targets=free.filter(i=>!g.cells.includes(i)&&g.cells.every(j=>touches(i,j,n,regions)));add('common-exclusion',3,g.all,'比較'+g.name+'每種放法會影響哪些格子，尋找共同被排除的位置。',g.name+'不論選哪一個候選格，都會因同行、同列、同色或相鄰規則，排除同一批 '+targets.length+' 個格子。這些格子不需要猜測就可以先打叉。',targets);}
    return {board:b,moves};
  }
  function analyze(p,state={},options={}){
    const cats=[...(state.cats||[])],marks=[...(state.marks||[])],base={n:p.n,regions:p.regions},d=deductions(base,cats,marks),{n,groups}=d.board;
    // Check notes before trusting deductions based on them. The saved answer is
    // never consulted: the solver verifies the visible cat constraints afresh.
    let baseline=null;
    if(marks.length){
      baseline=E.solve({...base,fixed:cats},{limit:2,maxNodes:100000,timeout:250});
      if(baseline.complete&&baseline.solutions.length===1){const answer=baseline.solutions[0],bad=marks.filter(i=>answer[row(i,n)]===col(i,n));if(bad.length){const recent=state.recent?.cells||[],chosen=bad.find(i=>recent.includes(i))??bad[0],r=row(chosen,n),targets=marks.filter(i=>row(i,n)===r),scope=Array.from({length:n},(_,c)=>r*n+c);return {moves:[{kind:'repair',rank:0,scope,targets,cat:null,intro:'先回頭檢查第 '+(r+1)+' 行的手動叉號，目前標記會排除必要的位置。',detail:'只保留已放松鼠時，題目仍有唯一解；但第 '+(r+1)+' 行的手動叉號包含必須保留的位置。請先撤回這一行的手動標記，再繼續推理。這不代表已放的松鼠有錯。'}],baseline};}}
    }
    const empty=groups.find(g=>!g.cells.length);
    if(empty){const targets=marks.filter(i=>empty.all.includes(i)&&!d.board.banned.has(i));return {moves:[{kind:'repair',rank:0,scope:empty.all,targets,cat:null,intro:'先檢查'+empty.name+'：目前已沒有可用格。',detail:empty.name+'必須有一隻松鼠，但目前所有位置都被規則或手動叉號排除。先撤回這個範圍的手動叉號，檢查是否劃過頭。'}],baseline};}
    if(state.auto===false){const targets=[...d.board.banned].filter(i=>!marks.includes(i));if(targets.length)d.moves.push({kind:'placed-exclusion',rank:2,scope:cats,targets,cat:null,intro:'檢查已放松鼠的行、列、色塊與斜角，還有哪些格子沒有排除？',detail:'已放松鼠已經確定排除 '+targets.length+' 個尚未標記的格子。這些位置與松鼠同行、同列、同色或相鄰，可以直接打叉。'});}
    const recent=state.recent?.cells||[];
    const score=m=>m.rank*100-(m.scope.some(i=>recent.includes(i))?15:0)+(m.targets.length?Math.min(m.targets.length,40)/10:0);
    d.moves.sort((a,b)=>score(a)-score(b));
    if(!d.moves.length&&options.allowSearch!==false){
      const smallest=groups.filter(g=>g.type==='row'&&g.cells.length>1).sort((a,b)=>a.cells.length-b.cells.length)[0];
      if(smallest)for(const i of smallest.cells){const trial=E.solve({...base,fixed:[...cats,i],blocked:marks},{limit:1,maxNodes:20000,timeout:80});if(trial.complete&&!trial.solutions.length){d.moves.push({kind:'trial',rank:4,scope:smallest.all,targets:[i],cat:null,intro:'直接規則暫時沒有新進展，可以從'+smallest.name+'的少數候選格做試探排除。',detail:'測試'+smallest.name+'的一個候選位置後，已完整檢查並確認無法完成盤面，因此這個位置可以排除。這一步使用搜尋驗證，並非單靠直接規則。'});break;}}
    }
    if(!d.moves.length)d.moves.push({kind:'strategy',rank:4,scope:[],targets:[],cat:null,intro:'目前沒有找到可靠的單步排除，可以提高提示等級，或回查最近的手動標記。',detail:'這個局面需要更深入的試探；在本次搜尋範圍內尚未找到能確定套用的一步。最高級提示可另外搜尋並揭示一隻尚未放置的松鼠。'});
    return {moves:d.moves,baseline};
  }
  function reveal(p,state,analysis){
    const cats=state.cats||[],cached=analysis?.baseline,answer=cached?.complete&&cached.solutions.length===1?cached:E.solve({n:p.n,regions:p.regions,fixed:cats},{limit:2,maxNodes:500000,timeout:700});
    if(!answer.complete||answer.solutions.length!==1)return null;
    const remaining=answer.solutions[0].flatMap((c,r)=>cats.includes(r*p.n+c)?[]:[r*p.n+c]),notes=new Set(state.marks||[]),deduced=analysis?.moves.find(m=>m.cat!==null)?.cat;
    const target=remaining.find(i=>notes.has(i))??(remaining.includes(deduced)?deduced:remaining.sort((a,b)=>{
      const free=board(p,cats,state.marks||[]).free;
      return free.filter(i=>row(i,p.n)===row(a,p.n)).length-free.filter(i=>row(i,p.n)===row(b,p.n)).length;
    })[0]);
    return target===undefined?null:{cat:target,text:'第 '+(row(target,p.n)+1)+' 行、第 '+(col(target,p.n)+1)+' 列（色塊 '+letters[p.regions[target]]+'）可以放一隻松鼠。'+(notes.has(target)?'這格目前有手動叉號，放松鼠時會一起移除。':'這個位置已用完整搜尋確認。')};
  }
  function explainPlacement(p,cats,i){
    const n=p.n,r=row(i,n),c=col(i,n),g=p.regions[i];
    if(cats.some(j=>row(j,n)===r))return '同一行已經有松鼠，每行只能一隻。';
    if(cats.some(j=>col(j,n)===c))return '同一列已經有松鼠，每列只能一隻。';
    if(cats.some(j=>p.regions[j]===g))return '這個色塊已經有松鼠，每個色塊只能一隻。';
    if(cats.some(j=>Math.abs(row(j,n)-r)<=1&&Math.abs(col(j,n)-c)<=1))return '這個位置與另一隻松鼠相鄰，斜角也不行。';
    return '這格暫時沒有直接衝突，但放在這裡會讓後續盤面無解。可以先打叉，再比較其他候選位置。';
  }
  function grade(p){
    const cats=[],marks=[];let rank=1,steps=0;
    while(cats.length<p.n&&steps++<p.n*p.n*2){const {moves}=deductions(p,cats,marks);moves.sort((a,b)=>a.rank-b.rank);const m=moves[0];if(!m)return {id:'advanced',label:'進階試探',rank:4,steps};rank=Math.max(rank,m.rank);if(m.cat!==null)cats.push(m.cat);else marks.push(...m.targets.filter(i=>!marks.includes(i)));}
    return cats.length!==p.n?{id:'advanced',label:'進階試探',rank:4,steps}:{id:rank===1?'basic':'cross',label:rank===1?'直接排除':'交叉推理',rank,steps};
  }
  const api={analyze,deductions,reveal,grade,explainPlacement};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CatLogic=api;
})(typeof globalThis!=='undefined'?globalThis:this);
