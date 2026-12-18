'use strict';
const $=id=>document.getElementById(id),LETTERS='ABCDEFGHIJKLMNOP';
const PALETTE=['#c79675','#ecd178','#b8d59e','#86c9c2','#9ccfe1','#9daed5','#b6a1d5','#e7a8ca','#df9e9e','#d7c9a7','#b9c8bf','#e5b581','#6fa8dc','#e8875a','#8cc56a','#c98bc9'];
const levels=window.CAT_LEVELS,clone=x=>JSON.parse(JSON.stringify(x));
const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
let mode='play',game=null,gameTool='cat',gameStarted=Date.now(),gameAuto=new Set(),gameError=-1,hintKey='',hintStep=0;
let solver={n:9,k:9,regions:Array(81).fill(-1),fixed:[],blocked:[],color:0,tool:'paint'},result=null,answerIndex=0;
let gameGesture,solverGesture,imageImporter,worker=null,offlineTimer=null,toastTimer,task=0;
let hintLevel=1,activeHint=null,hintAnalysis=null,lastMove=null,strokeCells=[],focused=false;
const gradeCache=new Map(),grade=p=>{if(!gradeCache.has(p.id))gradeCache.set(p.id,CatLogic.grade(p));return gradeCache.get(p.id);};
const pack=n=>levels.filter(p=>p.n===n),puzzle=()=>levels.find(p=>p.id===game.id);
function notice(id,text,kind=''){$(id).textContent=text;$(id).className='notice '+kind;}
function updateAddress(url){try{history.replaceState(null,'',url);return true;}catch{return false;}}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400);}
function timeText(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');}
function elapsed(){return game.elapsed+(!game.won&&game.lives>0?Math.floor((Date.now()-gameStarted)/1000):0);}
function checkpoint(){if(game){game.elapsed=elapsed();gameStarted=Date.now();saveGame();}}
function saveGame(){write(game.daily?'cat-district-daily2-'+game.daily:'cat-district-game-v2',game);}
function saveSolver(){write('cat-district-editor-v1',solver);}
function savePreferences(){write('cat-district-input-v1',{straight:$('straight-mark').checked,solverStraight:$('solver-straight').checked});}
class StrokeHistory{
  constructor(get,set,changed){this.get=get;this.set=set;this.changed=changed;this.past=[];this.future=[];this.before=null;}
  reset(){this.past=[];this.future=[];this.before=null;}
  begin(){this.before=clone(this.get());}
  commit(){if(this.before&&JSON.stringify(this.before)!==JSON.stringify(this.get())){this.past.push(this.before);if(this.past.length>100)this.past.shift();this.future=[];}this.before=null;this.changed();}
  rollback(){if(this.before){const prior=this.before;this.before=null;this.set(prior);this.changed();}}
  undo(){if(!this.past.length)return;this.future.push(clone(this.get()));this.set(this.past.pop());this.changed();}
  redo(){if(!this.future.length)return;this.past.push(clone(this.get()));this.set(this.future.pop());this.changed();}
  change(fn){this.begin();fn();this.commit();}
}
const gameHistory=new StrokeHistory(()=>({cats:game.cats,marks:game.marks}),value=>Object.assign(game,value),()=>{clearHint();renderGame();saveGame();});
const solverHistory=new StrokeHistory(()=>solver,value=>{solver=value;},()=>{clearResult();renderEditor();syncText();saveSolver();});
function setMode(next,update=true){
  gameGesture?.cancel();solverGesture?.cancel();mode=next==='solve'?'solve':'play';
  if(mode==='solve')setFocus(false);
  $('play-view').hidden=mode!=='play';$('solver-view').hidden=mode!=='solve';
  for(const name of ['play','solve']){const button=$(name==='play'?'play-tab':'solver-tab');button.classList.toggle('active',mode===name);button.setAttribute('aria-pressed',String(mode===name));}
  if(update){const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('mode',mode);if(mode==='play'&&game){if(game.daily)url.searchParams.set('daily',game.daily);else{url.searchParams.set('size',game.n);url.searchParams.set('level',pack(game.n).findIndex(p=>p.id===game.id)+1);}}updateAddress(url);}
}
function startGame(n,index=0,restore=null,options={}){
  if($('game-end-dialog').open)$('game-end-dialog').close();
  gameGesture?.cancel();checkpoint();const list=pack(n),safe=Number.isFinite(index)?Math.trunc(index):0,p=list[((safe%list.length)+list.length)%list.length];
  const practice=(options.practice??restore?.practice??game?.practice??false)===true,daily=options.daily??null;
  game={id:p.id,n,cats:[],marks:[],lives:3,hints:0,reveals:0,errors:0,elapsed:0,won:false,auto:true,practice,daily};
  if(restore?.id===p.id&&Array.isArray(restore.cats)&&new Set(restore.cats).size===restore.cats.length&&restore.cats.every(i=>Number.isInteger(i)&&i>=0&&i<n*n&&p.solution[Math.floor(i/n)]===i%n)&&Array.isArray(restore.marks)&&restore.marks.every(i=>Number.isInteger(i)&&i>=0&&i<n*n)){
    Object.assign(game,{cats:[...restore.cats],marks:[...new Set(restore.marks)],lives:practice?3:Math.max(0,Math.min(3,Number(restore.lives)||0)),hints:Number(restore.hints)||0,reveals:Number(restore.reveals)||0,errors:Number(restore.errors)||0,elapsed:Math.max(0,Number(restore.elapsed)||0),auto:restore.auto!==false});game.won=game.cats.length===n;
  }
  gameHistory.reset();hintKey='';hintStep=0;gameError=-1;gameStarted=Date.now();gameTool='cat';
  hintLevel=1;$('hint-level').value=1;clearHint();lastMove=null;renderLevelChoices();
  $('size-picker').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',Number(b.dataset.size)===n));$('auto-mark').checked=game.auto;
  renderGame();saveGame();notice('game-notice',game.won?'這一關已完成，可以繼續下一關或重新開始。':game.lives===0?'機會已用完，按棋盤下方「重新開始」再試一次。':game.practice?'練習模式：放錯不扣機會，會說明原因。':'');
}
function restartGame(){
  if(!game)return;
  const {n,id,auto,practice,daily}=game,index=pack(n).findIndex(p=>p.id===id);
  // A retry is always a fresh game, never a restoration of the saved loss/win.
  // startGame also cancels captures/long presses and clears both undo stacks.
  startGame(n,index,null,{practice,daily});
  game.auto=auto;$('auto-mark').checked=auto;renderGame();saveGame();setMode('play');
  notice('game-notice',practice?'已重新開始練習，放錯不扣機會。':'已重新開始這一關：恢復三次機會，現在可以放松鼠。','success');
  $('game-board').children[0]?.focus({preventScroll:true});
}
function ensureBoard(id,n){const board=$(id);board.style.setProperty('--n',n);if(board.children.length===n*n)return;board.replaceChildren();for(let i=0;i<n*n;i++){const button=document.createElement('button');button.type='button';button.dataset.i=i;button.tabIndex=i===0?0:-1;board.append(button);}}
function renderGameCell(i){
  const cell=$('game-board').children[i],p=puzzle(),cat=game.cats.includes(i),manual=game.marks.includes(i),auto=gameAuto.has(i);
  const source=activeHint&&hintLevel===2&&activeHint.move.scope.includes(i),target=activeHint&&hintLevel===2&&activeHint.move.cat===null&&activeHint.move.targets.includes(i),reveal=activeHint&&hintLevel===3&&activeHint.reveal?.cat===i;
  cell.style.backgroundColor=PALETTE[p.regions[i]];cell.className='cell'+(auto&&!manual?' auto':'')+(i===gameError?' error':'')+(source?' hint-source':'')+(target?' hint-target':'')+(reveal?' hint-reveal':'');
  cell.innerHTML='<span class="letter">'+LETTERS[p.regions[i]]+'</span>'+(cat?Icon('cat','cat-glyph'):manual||auto?Icon('cross','cross-glyph'):'');
  cell.setAttribute('aria-label','第 '+(Math.floor(i/game.n)+1)+' 行、第 '+(i%game.n+1)+' 列，色塊 '+LETTERS[p.regions[i]]+'，'+(cat?'有松鼠':manual?'手動叉號':auto?'規則自動排除':'空格')+(reveal?'，最高級提示的松鼠位置':target?'，提示建議調整的叉號':source?'，提示相關範圍':''));
}
function renderGame(){
  if(!game)return;gameAuto=game.auto?CatEngine.excluded(game.n,puzzle().regions,game.cats):new Set();ensureBoard('game-board',game.n);for(let i=0;i<game.n*game.n;i++)renderGameCell(i);
  $('game-category').textContent=game.n+' × '+game.n+' · '+grade(puzzle()).label;$('game-title').textContent=game.daily?'每日挑戰 · '+game.daily:'關卡 '+String(pack(game.n).findIndex(p=>p.id===game.id)+1).padStart(2,'0');
  $('lives').innerHTML=game.practice?'練習 · 不扣機會':Array.from({length:3},(_,i)=>Icon('heart',i>=game.lives?'lost':'')).join('');$('lives').setAttribute('aria-label',game.practice?'練習模式，不扣機會':'剩餘 '+game.lives+' 次機會');$('game-time').textContent=timeText(elapsed());
  $('game-progress').textContent=game.cats.length+' / '+game.n+' 隻松鼠';$('mark-count').textContent=game.marks.length+' 個叉 · '+game.hints+' 次提示';$('next-level').hidden=!game.won||!!game.daily;
  $('play-mode').value=game.practice?'practice':'challenge';$('play-mode').disabled=!!game.daily;$('difficulty-filter').disabled=!!game.daily;
  $('daily-toggle').textContent=game.daily?'回一般關卡':'每日挑戰';$('daily-date').textContent=game.daily?'每日同題 · '+game.daily+'（題庫輪替）':'每日同題 · '+today()+' · 台北時間';
  $('game-reset').disabled=false;$('game-reset').classList.toggle('primary',!game.lives||game.won);
  $('game-reset').textContent=game.won?'再玩一次這一關':!game.lives?'重新開始（恢復三次機會）':'重新開始這一關';
  $('game-undo').disabled=!gameHistory.past.length||!game.lives||game.won;$('game-redo').disabled=!gameHistory.future.length||!game.lives||game.won;$('clear-game-marks').disabled=!game.marks.length||!game.lives||game.won;$('game-hint').disabled=!game.lives||game.won;
  $('game-tools').querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.tool===gameTool);b.setAttribute('aria-pressed',String(b.dataset.tool===gameTool));});
  $('game-board').classList.toggle('mark-mode',gameTool==='mark');$('game-board').classList.toggle('erase-mode',gameTool==='erase');
  $('tool-state').textContent=gameTool==='mark'?'打叉模式：從空格加叉、從叉號擦叉，一筆方向固定。':gameTool==='erase'?'擦叉模式：滑過只移除手動叉號，松鼠不受影響。':'放松鼠模式：輕點放松鼠；滑動不放松鼠，長按後可暫時打叉。';
  $('game-hint').textContent=hintLevel===3?'揭曉一隻':hintLevel===2?'說明推理':'給我方向';document.querySelectorAll('#hint-seg button').forEach(b=>{b.classList.toggle('selected',Number(b.dataset.level)===hintLevel);b.setAttribute('aria-pressed',String(Number(b.dataset.level)===hintLevel));});
}
function gameTap(i){
  if(!game.lives||game.won)return;gameError=-1;clearHint();lastMove={type:'cat',cells:[i]};
  if(game.cats.includes(i)){gameHistory.change(()=>game.cats=game.cats.filter(x=>x!==i));notice('game-notice','已收回松鼠。');return;}
  if(puzzle().solution[Math.floor(i/game.n)]!==i%game.n){checkpoint();if(!game.practice)game.lives--;game.errors++;gameError=i;renderGame();saveGame();notice('game-notice',CatLogic.explainPlacement(puzzle(),game.cats,i)+(game.practice?' 練習模式不扣機會。':game.lives?' 還有 '+game.lives+' 次機會。':' 三次機會已用完。'),'error');if(!game.lives)showEnd();return;}
  gameHistory.change(()=>{game.cats.push(i);game.marks=game.marks.filter(x=>x!==i);});
  finishPlacement();
}
function undoGame(){gameGesture.cancel();if(game.lives&&!game.won){gameHistory.undo();notice('game-notice','已復原整筆操作。');}}
function redoGame(){gameGesture.cancel();if(game.lives&&!game.won){gameHistory.redo();notice('game-notice','已重做整筆操作。');}}
function clearHint(){activeHint=null;hintAnalysis=null;$('hint-card').hidden=true;}
function showGameHint(alternative=false){
  if(!game.lives||game.won)return;gameGesture.cancel();
  const key=JSON.stringify([game.id,game.cats,game.marks,game.auto]);
  if(key!==hintKey||!hintAnalysis){hintKey=key;hintStep=0;hintAnalysis=CatLogic.analyze(puzzle(),{cats:game.cats,marks:game.marks,auto:game.auto,recent:lastMove});}
  else if(alternative===true)hintStep++;
  const move=hintAnalysis.moves[hintStep%hintAnalysis.moves.length],revealed=hintLevel===3?CatLogic.reveal(puzzle(),game,hintAnalysis):null;
  activeHint={move,reveal:revealed};game.hints++;if(hintLevel===3&&revealed)game.reveals++;
  $('hint-card').hidden=false;$('hint-badge').textContent=hintLevel===1?'方向提示':hintLevel===2?'推理提示':'揭曉答案';
  $('hint-title').textContent=hintLevel===3?(revealed?'這裡可以放一隻松鼠':'本次尚未確認位置'):move.kind==='repair'?'先檢查叉號，再繼續推理':move.cat!==null?'已找到可以確定的位置':'目前可以採取的下一步';
  $('hint-text').textContent=hintLevel===3?(revealed?.text||'本次搜尋未確認唯一位置，請先檢查盤面或改用「推理」提示。'):hintLevel===1?move.intro:move.detail;
  const apply=hintLevel===3?!!revealed:hintLevel===2&&move.cat===null&&move.targets.length>0;
  $('hint-apply').hidden=!apply;$('hint-apply').textContent=hintLevel===3?'放上這隻松鼠':move.kind==='repair'?'撤回這個範圍的叉號':'套用這步排除';
  $('hint-more').hidden=hintLevel===3;$('hint-alternative').hidden=hintLevel===3||hintAnalysis.moves.length<2;
  renderGame();saveGame();
}
function applyGameHint(){
  if(!activeHint||!game.lives||game.won)return;
  const current=activeHint,level=hintLevel;gameGesture.cancel();
  if(level===3&&current.reveal){const i=current.reveal.cat;lastMove={type:'cat',cells:[i]};gameHistory.change(()=>{if(!game.cats.includes(i))game.cats.push(i);game.marks=game.marks.filter(x=>x!==i);});finishPlacement();}
  else if(level===2&&current.move.cat===null){const m=current.move;lastMove={type:'mark',cells:m.targets};gameHistory.change(()=>{game.marks=m.kind==='repair'?game.marks.filter(i=>!m.targets.includes(i)):[...new Set([...game.marks,...m.targets])];});notice('game-notice',m.kind==='repair'?'已撤回這個範圍的叉號，可重新推理。':'已套用這一步排除，可按復原整筆還原。');}
}
function finishPlacement(){if(game.cats.length===game.n){checkpoint();game.won=true;renderGame();saveGame();notice('game-notice','完成了！用時 '+timeText(game.elapsed)+'。','success');showEnd();}else notice('game-notice','每隻松鼠都會排除同色、同行、同列及相鄰格。');}
function showEnd(){
  $('end-eyebrow').textContent=game.daily?'每日挑戰':game.practice?'練習模式':'挑戰模式';$('end-title').textContent=game.won?'每隻松鼠都找到自己的松林了！':'三次機會用完了';
  $('end-summary').textContent=(game.won?'本關完成。':'可以立即重來，或切換練習模式慢慢推理。')+' 用時 '+timeText(game.elapsed)+'，錯誤 '+game.errors+' 次，提示 '+game.hints+' 次（揭示 '+game.reveals+' 次）。';
  $('end-next').hidden=!game.won||!!game.daily;$('end-share').hidden=!game.daily||!game.won;
  if(!$('game-end-dialog').open)$('game-end-dialog').showModal();
}
function setFocus(value){focused=!!value;document.body.classList.toggle('focus-mode',focused);$('focus-toggle').textContent=focused?'離開專注':'專注棋盤';$('focus-toggle').setAttribute('aria-pressed',String(focused));}
function renderLevelChoices(){
  const filter=$('difficulty-filter').value||'all',list=pack(game.n),select=$('level-select');select.replaceChildren();
  let count=0;list.forEach((p,i)=>{const g=grade(p);if(filter!=='all'&&g.id!==filter)return;const o=document.createElement('option');o.value=i;o.textContent='第 '+String(i+1).padStart(2,'0')+' 關 · '+g.label;select.append(o);count++;});
  select.disabled=!!game.daily||!count;if(!count){const o=document.createElement('option');o.textContent='這個尺寸目前沒有此難度';select.append(o);}
  select.value=list.findIndex(p=>p.id===game.id);$('difficulty-note').textContent=count?'依直接排除、交叉推理與試探是否必要分級，棋盤大小不代表難度。':'可選其他尺寸或切回全部難度。';
}
function today(date=new Date()){const parts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date),get=type=>parts.find(p=>p.type===type).value;return get('year')+'-'+get('month')+'-'+get('day');}
function dailyPuzzle(date){let hash=2166136261;for(const c of date)hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;return levels[hash%levels.length];}
function startDaily(date=today()){
  const parsed=new Date(date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)date=today();
  const p=dailyPuzzle(date),saved=read('cat-district-daily2-'+date);$('difficulty-filter').value='all';setMode('play',false);startGame(p.n,pack(p.n).indexOf(p),saved,{daily:date,practice:false});
  const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('mode','play');url.searchParams.set('daily',date);updateAddress(url);
}
function leaveDaily(){const saved=read('cat-district-game-v2'),n=[5,7,9].includes(saved?.n)?saved.n:9,index=Math.max(0,pack(n).findIndex(p=>p.id===saved?.id));startGame(n,index,saved,{practice:saved?.practice===true});setMode('play');if(game.won||!game.lives)showEnd();}
function nextGame(){const all=pack(game.n),filter=$('difficulty-filter').value||'all',matching=all.filter(p=>filter==='all'||grade(p).id===filter),choices=matching.length?matching:all,current=choices.findIndex(p=>p.id===game.id),next=choices[(current+1)%choices.length];startGame(game.n,all.indexOf(next));setMode('play');}
async function shareDailyResult(){const text='松果森林每日挑戰 '+game.daily+'\n'+game.n+'×'+game.n+' · '+timeText(game.elapsed)+'\n提示 '+game.hints+' 次／揭示 '+game.reveals+' 次'+(location.protocol!=='file:'?'\n'+new URL('?mode=play&daily='+game.daily,location.href).href:'');try{await navigator.clipboard.writeText(text);toast('已複製成績，不包含松鼠位置。');}catch{toast('成績：'+timeText(game.elapsed)+'，提示 '+game.hints+' 次、揭示 '+game.reveals+' 次。');}}
function validEditor(p){return p&&Number.isInteger(p.n)&&p.n>=4&&p.n<=12&&Array.isArray(p.regions)&&p.regions.length===p.n*p.n&&p.regions.every(x=>Number.isInteger(x)&&x>=-1&&x<16)&&(p.k===undefined||Number.isInteger(p.k)&&p.k>=p.n&&p.k<=16&&p.regions.every(x=>x<p.k))&&[p.fixed,p.blocked].every(a=>Array.isArray(a)&&new Set(a).size===a.length&&a.every(i=>Number.isInteger(i)&&i>=0&&i<p.n*p.n));}
const colorCount=()=>Math.max(solver.n,Math.min(16,solver.k||Math.max(solver.n,...solver.regions.map(g=>g+1))));
function editorColors(){const own=Array.isArray(solver.colors)&&solver.colors.every(x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x))?solver.colors.slice(0,16):[];return own.concat(PALETTE.slice(own.length));}
function renderEditorCell(i){
  const cell=$('solver-board').children[i],g=solver.regions[i],fixed=solver.fixed.includes(i),mark=solver.blocked.includes(i),answer=result?.solutions[answerIndex],solved=answer&&answer[Math.floor(i/solver.n)]===i%solver.n;
  cell.className='cell'+(g<0?' unpainted':'')+(fixed?' fixed':'')+(solved?' solution':'');cell.style.backgroundColor=g<0?'':editorColors()[g];cell.innerHTML=(g>=0?'<span class="letter">'+LETTERS[g]+'</span>':'')+(fixed||solved?Icon('cat','cat-glyph'):mark?Icon('cross','cross-glyph'):'');
  cell.setAttribute('aria-label','第 '+(Math.floor(i/solver.n)+1)+' 行、第 '+(i%solver.n+1)+' 列，'+(g<0?'未塗色':'色塊 '+LETTERS[g])+(fixed?'，已知松鼠':mark?'，排除格':''));
}
function renderEditor(){
  solver.k=colorCount();solver.color=Math.max(0,Math.min(solver.k-1,solver.color||0));$('solver-colors').replaceChildren(...Array.from({length:17-solver.n},(_,j)=>{const o=document.createElement('option');o.value=o.textContent=String(solver.n+j);return o;}));$('solver-colors').value=String(solver.k);$('solver-size').value=solver.n;$('editor-title').textContent='自訂 '+solver.n+' × '+solver.n;ensureBoard('solver-board',solver.n);for(let i=0;i<solver.n*solver.n;i++)renderEditorCell(i);
  $('selected-color').textContent=LETTERS[solver.color];$('palette').replaceChildren();for(let i=0;i<solver.k;i++){const b=document.createElement('button');b.type='button';b.textContent=LETTERS[i];b.style.backgroundColor=editorColors()[i];b.className=i===solver.color?'selected':'';b.setAttribute('aria-pressed',String(i===solver.color));b.onclick=()=>{solverGesture.cancel();solver.color=i;solver.tool='paint';renderEditor();saveSolver();};$('palette').append(b);}
  $('solver-tools').querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.tool===solver.tool);b.setAttribute('aria-pressed',String(b.dataset.tool===solver.tool));});
  $('solver-board').classList.toggle('mark-mode',solver.tool==='mark');$('painted-count').textContent=solver.regions.filter(x=>x>=0).length+' / '+solver.n*solver.n+' 格';$('region-count').textContent='使用 '+new Set(solver.regions.filter(x=>x>=0)).size+' / '+solver.k+' 色';$('condition-count').textContent=solver.fixed.length+' 隻松鼠 · '+solver.blocked.length+' 個叉';
  $('solver-undo').disabled=!solverHistory.past.length;$('solver-redo').disabled=!solverHistory.future.length;$('clear-solver-marks').disabled=!solver.blocked.length;
}
function syncText(){$('grid-text').value=Array.from({length:solver.n},(_,r)=>solver.regions.slice(r*solver.n,(r+1)*solver.n).map(g=>g<0?'.':LETTERS[g]).join('')).join('\n');}
function replaceSolver(p){solverGesture.cancel();solverHistory.change(()=>{solver={...p,k:Math.max(p.n,Math.min(16,p.k||Math.max(p.n,...p.regions.map(g=>g+1)))),color:0,tool:'paint'};});}
function importImageBoard(p){if(!validEditor({...p,fixed:[],blocked:[]})||p.regions.some(g=>g<0)||new Set(p.regions).size!==p.n||!Array.isArray(p.colors)||p.colors.length!==p.n||p.colors.some(c=>!/^#[0-9a-f]{6}$/i.test(c)))throw Error('請先核對色塊。');replaceSolver({n:p.n,k:p.n,regions:[...p.regions],colors:[...p.colors],fixed:[],blocked:[]});notice('solver-notice','截圖色塊已匯入，可補上松鼠與叉號，確認後按「開始演算」。','success');}
const EXAMPLE_9=[3,7,7,7,5,5,5,5,5,3,3,7,7,5,5,5,5,5,3,0,0,0,5,8,8,8,1,3,0,4,0,5,8,6,8,1,2,0,0,0,5,8,6,8,1,2,2,2,0,5,8,6,8,1,2,0,0,0,2,8,8,8,1,2,2,2,2,2,1,1,1,1,2,2,2,2,1,1,1,1,1];// 你最早提供的 9×9 範例題，與關卡無關
function loadExample(){replaceSolver({n:9,regions:[...EXAMPLE_9],fixed:[],blocked:[]});notice('solver-notice','已載入你提供的 9×9 範例。');}
function undoSolver(){solverGesture.cancel();solverHistory.undo();notice('solver-notice','已復原整筆操作。');}
function redoSolver(){solverGesture.cancel();solverHistory.redo();notice('solver-notice','已重做整筆操作。');}
function cancelSolver(){task++;if(worker){worker.terminate();worker=null;}if(offlineTimer!==null){clearTimeout(offlineTimer);offlineTimer=null;}$('solve-button').hidden=false;$('cancel-solve').hidden=true;}
function clearResult(){cancelSolver();result=null;answerIndex=0;$('solver-result').hidden=true;}
function runSolver(){
  solverGesture.cancel();clearResult();renderEditor();try{CatEngine.validate(solver);}catch(error){notice('solver-notice',error.message,'error');return;}
  const input={n:solver.n,regions:[...solver.regions],fixed:[...solver.fixed],blocked:[...solver.blocked]},job=task;
  $('solve-button').hidden=true;$('cancel-solve').hidden=false;notice('solver-notice','正在搜尋符合全部條件的答案…');
  const receive=data=>{if(job!==task)return;cancelSolver();if(!data.ok){notice('solver-notice',data.error,'error');return;}result=data.result;answerIndex=0;renderResult();renderEditor();};
  const workerUrl=window.CAT_WORKER_URL||(location.protocol==='file:'?null:'solver-worker.js');
  // 背景執行緒無法使用時（例如瀏覽器限制），改在主執行緒計算，不再直接報錯。
  const runHere=()=>{offlineTimer=setTimeout(()=>{offlineTimer=null;try{receive({ok:true,result:CatEngine.solve(input,{limit:50,maxNodes:2000000,timeout:5000})});}catch(error){receive({ok:false,error:error.message});}},20);};
  if(!workerUrl||typeof Worker==='undefined'){runHere();return;}
  try{worker=new Worker(workerUrl);worker.onmessage=e=>receive(e.data);worker.onerror=e=>{e.preventDefault?.();if(job!==task)return;worker.terminate();worker=null;runHere();};worker.postMessage(input);}catch{worker=null;runHere();}
}
function renderResult(){
  const count=result.solutions.length;$('solver-result').hidden=false;
  const title=!count?(result.complete?'這組條件無解':'搜尋尚未完成'):count===1&&result.complete?'找到唯一解':result.complete?'找到 '+count+' 組解':'找到至少 '+count+' 組解';
  $('result-title').textContent=title;$('result-summary').textContent=!count?'請檢查色塊、已知松鼠與排除標記。':(count===1&&result.complete?'已完成搜尋，只有這一組符合規則。':'可切換不同答案，或增加已知條件。')+(!result.complete?' 搜尋達到上限，尚未確認全部解。':'');notice('solver-notice',title,count?'success':'error');
  $('solution-nav').hidden=count<2;$('solution-number').textContent=(answerIndex+1)+' / '+count;$('prev-solution').disabled=!answerIndex;$('next-solution').disabled=answerIndex>=count-1;
  $('answer-coordinates').replaceChildren();$('logic-trace').replaceChildren();if(count){result.solutions[answerIndex].forEach((c,r)=>{const span=document.createElement('span');span.textContent='第 '+(r+1)+' 行 · 第 '+(c+1)+' 列';$('answer-coordinates').append(span);});if(answerIndex){const li=document.createElement('li');li.textContent='下列搜尋紀錄對應第一組答案。';$('logic-trace').append(li);}result.trace.forEach(s=>{const li=document.createElement('li');li.textContent='第 '+(s.row+1)+' 行有 '+s.candidates+' 個候選格；'+(s.candidates===1?'排除後採用':'搜尋與回溯後，此組採用')+'第 '+(s.col+1)+' 列。';$('logic-trace').append(li);});}
  $('search-stats').textContent='檢查 '+result.nodes.toLocaleString()+' 個節點，用時 '+result.elapsed+' 毫秒。'+(result.complete?'已完成搜尋。':'已達搜尋限制。');
}
function encodeBoard(){return btoa(JSON.stringify({n:solver.n,k:solver.k,r:solver.regions,f:solver.fixed,b:solver.blocked,c:editorColors().slice(0,solver.k)}));}
async function share(){if(location.protocol==='file:'){toast('目前是本機檔案，公開部署後才有其他人能開啟的連結。');return;}const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('mode',mode);if(mode==='play'){if(game.daily)url.searchParams.set('daily',game.daily);else{url.searchParams.set('size',game.n);url.searchParams.set('level',pack(game.n).findIndex(p=>p.id===game.id)+1);}}else url.hash='b='+encodeBoard();updateAddress(url);try{await navigator.clipboard.writeText(url.href);toast('已複製題目連結。');}catch{toast('已更新網址，請複製網址列分享。');}}
function bindGestures(){
  gameGesture=new BoardGesture($('game-board'),{
    size:()=>game.n,enabled:()=>game&&game.lives>0&&!game.won,tool:()=>gameTool,straight:()=>$('straight-mark').checked,
    eligible:(i,op)=>!game.cats.includes(i)&&(op==='erase'?game.marks.includes(i):op==='mark'&&(!gameAuto.has(i)||game.marks.includes(i))),
    marked:i=>game.marks.includes(i),wouldChange:(i,op,paint)=>op==='erase'?game.marks.includes(i):game.marks.includes(i)!==paint,
    begin:()=>{gameHistory.begin();strokeCells=[];clearHint();renderGame();},apply:(i,op,paint)=>{game.marks=game.marks.filter(x=>x!==i);if(op==='mark'&&paint)game.marks.push(i);strokeCells.push(i);renderGameCell(i);},
    commit:()=>{lastMove={type:'mark',cells:[...strokeCells]};gameHistory.commit();notice('game-notice','已完成這一筆標記；按「復原」可整筆還原。');},rollback:()=>{lastMove=null;gameHistory.rollback();notice('game-notice','操作已取消，這一筆尚未保留。');},tap:gameTap,undo:undoGame,redo:redoGame
  });
  solverGesture=new BoardGesture($('solver-board'),{
    size:()=>solver.n,enabled:()=>true,tool:()=>solver.tool,straight:()=>$('solver-straight').checked,
    eligible:(i,op)=>op==='mark'||op==='erase'?!solver.fixed.includes(i):op==='paint'||op==='blank',marked:i=>solver.blocked.includes(i),
    wouldChange:(i,op,paint)=>op==='mark'?solver.blocked.includes(i)!==paint:op==='erase'?solver.blocked.includes(i):op==='paint'?solver.regions[i]!==solver.color:solver.regions[i]>=0||solver.fixed.includes(i)||solver.blocked.includes(i),
    begin:()=>{solverHistory.begin();clearResult();renderEditor();},
    apply:(i,op,paint)=>{if(op==='mark'||op==='erase'){solver.blocked=solver.blocked.filter(x=>x!==i);if(op==='mark'&&paint)solver.blocked.push(i);}else if(op==='paint')solver.regions[i]=solver.color;else{solver.regions[i]=-1;solver.fixed=solver.fixed.filter(x=>x!==i);solver.blocked=solver.blocked.filter(x=>x!==i);}renderEditorCell(i);},
    commit:()=>{solverHistory.commit();notice('solver-notice','已完成這一筆編輯；可整筆復原。');},rollback:()=>{solverHistory.rollback();notice('solver-notice','操作已取消，這一筆尚未保留。');},
    tap:i=>{solverHistory.change(()=>{const has=solver.fixed.includes(i);solver.fixed=solver.fixed.filter(x=>x!==i);solver.blocked=solver.blocked.filter(x=>x!==i);if(!has)solver.fixed.push(i);});},undo:undoSolver,redo:redoSolver
  });
  for(const id of ['game-board','solver-board'])$(id).addEventListener('focusin',e=>{const cell=e.target.closest('[data-i]');if(cell)for(const b of $(id).children)b.tabIndex=b===cell?0:-1;});
}
function bind(){
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=Icon(el.dataset.icon));document.querySelectorAll('[data-icon-before]').forEach(el=>el.insertAdjacentHTML('afterbegin',Icon(el.dataset.iconBefore)));
  bindGestures();imageImporter=new ImageImporter({onImport:importImageBoard,getSize:()=>solver.n,palette:PALETTE});
  $('play-tab').onclick=()=>setMode('play');$('solver-tab').onclick=()=>setMode('solve');$('share').onclick=share;
  $('size-picker').onclick=e=>{const b=e.target.closest('[data-size]');if(b){$('difficulty-filter').value='all';startGame(Number(b.dataset.size),0);setMode('play');}};$('level-select').onchange=()=>{startGame(game.n,Number($('level-select').value));setMode('play');};
  $('game-tools').onclick=e=>{const b=e.target.closest('[data-tool]');if(b){gameGesture.cancel();gameTool=b.dataset.tool;renderGame();}};
  $('game-undo').onclick=undoGame;$('game-redo').onclick=redoGame;$('game-hint').onclick=showGameHint;
  $('hint-level').onchange=()=>{hintLevel=Math.max(1,Math.min(3,Number($('hint-level').value)||1));clearHint();renderGame();};
  $('hint-more').onclick=()=>{hintLevel=Math.min(3,hintLevel+1);$('hint-level').value=hintLevel;showGameHint();};$('hint-alternative').onclick=()=>showGameHint(true);$('hint-close').onclick=()=>{clearHint();renderGame();};$('hint-apply').onclick=applyGameHint;
  $('focus-toggle').onclick=()=>setFocus(!focused);
  $('play-mode').onchange=()=>{if(game.daily)return;const practice=$('play-mode').value==='practice';startGame(game.n,pack(game.n).findIndex(p=>p.id===game.id),null,{practice});setMode('play');};
  $('difficulty-filter').onchange=()=>{if(game.daily){renderLevelChoices();return;}const filter=$('difficulty-filter').value,choices=pack(game.n).filter(p=>filter==='all'||grade(p).id===filter);if(choices.length&&!choices.some(p=>p.id===game.id)){startGame(game.n,pack(game.n).indexOf(choices[0]));setMode('play');}else renderLevelChoices();};
  $('daily-toggle').onclick=()=>{if(game.daily)leaveDaily();else startDaily();};
  $('end-restart').onclick=restartGame;$('end-next').onclick=nextGame;$('end-review').onclick=()=>$('game-end-dialog').close();$('end-share').onclick=shareDailyResult;
  $('clear-game-marks').onclick=()=>{gameGesture.cancel();if(game.lives&&!game.won&&game.marks.length){gameHistory.change(()=>game.marks=[]);notice('game-notice','已清除手動叉號；規則自動排除仍保留，可按復原還原。');}};
  $('auto-mark').onchange=()=>{gameGesture.cancel();clearHint();game.auto=$('auto-mark').checked;renderGame();saveGame();};
  $('straight-mark').onchange=()=>{gameGesture.cancel();savePreferences();};$('solver-straight').onchange=()=>{solverGesture.cancel();savePreferences();};
  $('game-reset').onclick=restartGame;$('next-level').onclick=nextGame;
  $('solver-size').onchange=()=>{const n=Number($('solver-size').value);replaceSolver({n,k:Math.max(n,solver.k||n),regions:Array(n*n).fill(-1),fixed:[],blocked:[]});};
  $('solver-colors').onchange=()=>{const k=Number($('solver-colors').value);solverGesture.cancel();solverHistory.change(()=>{solver.k=k;solver.regions=solver.regions.map(g=>g>=k?-1:g);solver.color=Math.min(solver.color,k-1);});};
  // 輸入方式：一次只顯示一種
  const setMethod=m=>{document.querySelectorAll('#solver-method button').forEach(b=>{b.classList.toggle('selected',b.dataset.method===m);b.setAttribute('aria-pressed',String(b.dataset.method===m));});document.querySelectorAll('.method').forEach(el=>el.hidden=el.dataset.method!==m);if(m==='text')syncText();write('cat-district-method-v1',m);};
  document.querySelectorAll('#solver-method button').forEach(b=>b.onclick=()=>setMethod(b.dataset.method));setMethod(['paint','image','text'].includes(read('cat-district-method-v1'))?read('cat-district-method-v1'):'paint');
  document.querySelectorAll('#hint-seg button').forEach(b=>b.onclick=()=>{$('hint-level').value=b.dataset.level;$('hint-level').onchange();});
  $('solver-tools').onclick=e=>{const b=e.target.closest('[data-tool]');if(b){solverGesture.cancel();solver.tool=b.dataset.tool;renderEditor();saveSolver();}};
  $('solver-undo').onclick=undoSolver;$('solver-redo').onclick=redoSolver;
  $('clear-solver-marks').onclick=()=>{solverGesture.cancel();if(solver.blocked.length)solverHistory.change(()=>solver.blocked=[]);notice('solver-notice','已清除排除格，色塊與已知松鼠保留。');};
  $('solver-clear').onclick=()=>replaceSolver({n:solver.n,regions:Array(solver.n*solver.n).fill(-1),fixed:[],blocked:[]});
  $('apply-text').onclick=()=>{const rows=$('grid-text').value.trim().toUpperCase().split(/\r?\n/).map(r=>r.replace(/\s/g,'')).filter(Boolean),n=rows.length;if(n<4||n>12||rows.some(r=>r.length!==n||[...r].some(c=>!LETTERS.includes(c)))){notice('solver-notice','請輸入 4–12 行方形棋盤，色塊使用 A–P。','error');return;}replaceSolver({n,regions:rows.join('').split('').map(c=>LETTERS.indexOf(c)),fixed:[],blocked:[]});};
  $('solve-button').onclick=runSolver;$('cancel-solve').onclick=()=>{cancelSolver();notice('solver-notice','已停止演算。');};
  $('prev-solution').onclick=()=>{if(answerIndex>0){answerIndex--;renderResult();renderEditor();}};$('next-solution').onclick=()=>{if(answerIndex+1<result.solutions.length){answerIndex++;renderResult();renderEditor();}};
  window.addEventListener('pagehide',()=>{gameGesture.cancel();solverGesture.cancel();checkpoint();});setInterval(()=>{if(game)$('game-time').textContent=timeText(elapsed());},1000);
}
function init(){
  bind();const pref=read('cat-district-input-v1');$('straight-mark').checked=pref?.straight===true;$('solver-straight').checked=pref?.solverStraight===true;
  const params=new URLSearchParams(location.search),saved=read('cat-district-game-v2'),requested=Number(params.get('size')),n=[5,7,9].includes(requested)?requested:[5,7,9].includes(saved?.n)?saved.n:9,index=params.has('level')?Math.max(0,(Number(params.get('level'))||1)-1):Math.max(0,pack(n).findIndex(p=>p.id===saved?.id));
  startGame(n,index,saved);if(params.has('daily'))startDaily(params.get('daily'));const editor=read('cat-district-editor-v1');if(validEditor(editor))solver={...editor,color:Math.max(0,editor.color||0),tool:['paint','cat','mark','blank'].includes(editor.tool)?editor.tool:editor.tool==='block'?'mark':'paint'};
  try{const hash=new URLSearchParams(location.hash.slice(1));if(hash.has('b')){const p=JSON.parse(atob(hash.get('b'))),shared={n:p.n,k:p.k,regions:p.r,fixed:p.f||[],blocked:p.b||[],colors:p.c,color:0,tool:'paint'};if(validEditor(shared)){solver=shared;saveSolver();}else toast('分享題目格式不完整。');}}catch{toast('無法讀取分享題目。');}
  renderEditor();syncText();setMode(params.get('mode'),false);if(mode==='play'&&(game.won||!game.lives))showEnd();
}
init();
