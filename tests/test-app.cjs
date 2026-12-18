const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../src'),engine=require(path.join(root,'engine.js')),recognizer=require(path.join(root,'image-import.js'));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),elements=new Map();let activeElement;
class Element{
  constructor(){this.children=[];this.dataset={};this.style={setProperty(){}};this.listeners={};this.attributes={};this.value='';this.checked=false;this.className='';this.hidden=false;this.textContent='';this.innerHTML='';this.rect={left:0,top:0,width:360,height:360};this.classList={toggle:(name,on)=>{const classes=new Set(this.className.split(' ').filter(Boolean));if(on)classes.add(name);else classes.delete(name);this.className=[...classes].join(' ');}};}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  emit(type,event={}){event={target:this,preventDefault(){this.prevented=true;},...event};for(const fn of this.listeners[type]||[])fn(event);return event;}
  append(...children){for(const child of children){child.parent=this;this.children.push(child);}}
  replaceChildren(...children){this.children.forEach(c=>c.parent=null);this.children=[];this.append(...children);}
  setAttribute(key,value){this.attributes[key]=value;}
  insertAdjacentHTML(_where,text){this.innerHTML=text+this.innerHTML;}
  querySelectorAll(selector){const list=[];for(const c of this.children){if(selector==='button'||selector==='[data-i]'&&c.dataset.i!==undefined)list.push(c);list.push(...c.querySelectorAll(selector));}return list;}
  querySelector(selector){const match=selector.match(/data-i="(\d+)"/);return match?this.children.find(c=>String(c.dataset.i)===match[1]):null;}
  contains(child){for(let p=child;p;p=p.parent)if(p===this)return true;return false;}
  closest(selector){const key={'[data-i]':'i','[data-tool]':'tool','[data-size]':'size'}[selector];if(key&&this.dataset[key]!==undefined)return this;return this.parent?.closest(selector)||null;}
  getBoundingClientRect(){return this.rect;}
  setPointerCapture(id){this.captured=id;}
  releasePointerCapture(id){if(this.captured===id){this.captured=null;this.emit('lostpointercapture',{pointerId:id});}}
  focus(){activeElement=this;}
  click(){if(this.onclick)this.onclick();}
  showModal(){this.open=true;}
  close(){this.open=false;this.emit('close');}
  getContext(){return {drawImage(){},clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){}};}
}
for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){assert.ok(!elements.has(id),'duplicate ID '+id);elements.set(id,new Element());}
const $=id=>{assert.ok(elements.has(id),'missing element '+id);return elements.get(id);};
for(const [id,key,values] of [['size-picker','size',['5','7','9']],['game-tools','tool',['cat','mark','erase']],['solver-tools','tool',['paint','cat','mark','blank']]])for(const value of values){const b=new Element();b.dataset[key]=value;$(id).append(b);}
let now=0,nextTimer=0;const timers=new Map(),storage=new Map(),windowEvents={};
const context={document:{body:new Element(),getElementById:$,createElement(){return new Element();},querySelectorAll(){return [];}},console,URL,URLSearchParams,Date,Set,Map,Uint32Array,Uint8Array,Uint8ClampedArray,
  location:new URL('file:///tmp/index.html'),history:{replaceState(_a,_b,url){context.location.href=String(url);}},navigator:{clipboard:{writeText:async()=>{}}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
  btoa:value=>Buffer.from(value).toString('base64'),atob:value=>Buffer.from(value,'base64').toString(),setInterval(){},setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,at:now+delay});return id;},clearTimeout(id){timers.delete(id);},addEventListener(type,fn){(windowEvents[type]??=[]).push(fn);}
};context.window=context;vm.createContext(context);
for(const name of ['icons.js','engine.js','logic.js','gestures.js','image-import.js','image-import-ui.js','levels.js','app.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),context,{filename:name});
const run=source=>vm.runInContext(source,context),json=source=>JSON.parse(run('JSON.stringify('+source+')'));
function tick(ms){now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn();}}
function point(i,n){return {clientX:(i%n+.5)*360/n,clientY:(Math.floor(i/n)+.5)*360/n};}
function event(board,type,i,n,overrides={}){return $(board).emit(type,{...point(i,n),pointerId:1,button:0,pointerType:'touch',isPrimary:true,shiftKey:false,...overrides});}
function stroke(board,n,indices,overrides={}){event(board,'pointerdown',indices[0],n,overrides);for(const i of indices.slice(1))event(board,'pointermove',i,n,overrides);event(board,'pointerup',indices.at(-1),n,overrides);}
function reset(){run("startGame(5,0);game.auto=false;gameTool='mark';renderGame()");}
reset();stroke('game-board',5,[0,4,0]);assert.deepEqual(json('game.marks'),[0,1,2,3,4]);assert.equal(run('gameHistory.past.length'),1);assert.equal(run('game.lives'),3);
run('undoGame()');assert.deepEqual(json('game.marks'),[]);run('redoGame()');assert.deepEqual(json('game.marks'),[0,1,2,3,4]);
stroke('game-board',5,[0,4]);assert.deepEqual(json('game.marks'),[],'marked-origin stroke only erases');run('undoGame()');
run("game.marks=[0,2,4,11];gameHistory.reset();renderGame()");stroke('game-board',5,[0,4]);assert.deepEqual(json('game.marks'),[11],'mixed row does not toggle blank cells on');
reset();event('game-board','pointerdown',0,5);event('game-board','pointermove',4,5);event('game-board','pointercancel',4,5);assert.deepEqual(json('game.marks'),[]);assert.equal(run('gameHistory.past.length'),0);assert.deepEqual(JSON.parse(storage.get('cat-district-game-v2')).marks,[]);
reset();event('game-board','pointerdown',0,5,{clientX:71});event('game-board','pointerup',1,5,{clientX:74});assert.deepEqual(json('game.marks'),[0],'tiny tap jitter does not mark a neighboring cell');
reset();event('game-board','pointerdown',0,5);event('game-board','pointermove',0,5,{clientX:500});event('game-board','pointerup',0,5,{clientX:500});assert.deepEqual(json('game.marks'),[0,1,2,3,4],'off-board release commits valid cells');assert.equal(run('gameGesture.active'),null);
reset();$('straight-mark').checked=true;stroke('game-board',5,[0,9]);assert.deepEqual(json('game.marks'),[0,1,2,3,4],'horizontal lock ignores finger drift');reset();stroke('game-board',5,[0,21]);assert.deepEqual(json('game.marks'),[0,5,10,15,20],'vertical lock');$('straight-mark').checked=false;
reset();event('game-board','pointerdown',0,5);event('game-board','pointerdown',12,5,{pointerId:2,isPrimary:false});event('game-board','pointermove',4,5,{pointerId:2,isPrimary:false});event('game-board','pointerup',4,5,{pointerId:2,isPrimary:false});event('game-board','pointerup',0,5);assert.deepEqual(json('game.marks'),[0],'secondary pointer ignored');
reset();run("gameTool='cat';renderGame()");stroke('game-board',5,[0,4]);assert.equal(run('game.cats.length'),0);assert.equal(run('game.lives'),3,'dragging cat mode does not place a wrong cat');
event('game-board','pointerdown',0,5);tick(400);event('game-board','pointermove',4,5);event('game-board','pointerup',4,5);assert.deepEqual(json('game.marks'),[0,1,2,3,4]);assert.equal(run('game.cats.length'),0,'long-press temporarily marks');
reset();run("gameTool='cat'");stroke('game-board',5,[0,4],{pointerType:'mouse',button:2});assert.deepEqual(json('game.marks'),[0,1,2,3,4],'right mouse drag');
reset();run('gameTap(puzzle().solution[0]);renderGame()');const cat=run('game.cats[0]');stroke('game-board',5,[0,4]);assert.deepEqual(json('game.cats'),[cat]);assert.ok(!json('game.marks').includes(cat));
reset();run('gameTap(puzzle().solution[0]);game.auto=true;renderGame()');const prior=run('gameHistory.past.length');stroke('game-board',5,[0,4]);assert.equal(run('game.marks.length'),0,'automatic exclusions are protected');assert.equal(run('gameHistory.past.length'),prior,'no-op creates no undo step');
reset();stroke('game-board',5,[0,4]);$('clear-game-marks').onclick();assert.equal(run('game.marks.length'),0);run('undoGame()');assert.equal(run('game.marks.length'),5,'clear marks is undoable');
reset();event('game-board','pointerdown',0,5);event('game-board','pointermove',2,5);for(const fn of windowEvents.blur)fn();assert.equal(run('game.marks.length'),0,'window blur cancels partial stroke');
reset();$('game-board').emit('keydown',{target:$('game-board').children[0],key:'x'});assert.deepEqual(json('game.marks'),[0]);$('game-board').emit('keydown',{target:$('game-board').children[0],key:'Delete'});assert.deepEqual(json('game.marks'),[]);$('game-board').emit('keydown',{target:$('game-board').children[0],key:'ArrowRight'});assert.equal(activeElement,$('game-board').children[1]);
run("replaceSolver({n:5,regions:pack(5)[0].regions,fixed:[pack(5)[0].solution[0]],blocked:[]});solver.tool='mark';renderEditor()");const beforeColors=json('solver.regions'),fixed=json('solver.fixed');stroke('solver-board',5,[0,4]);assert.deepEqual(json('solver.fixed'),fixed);assert.deepEqual(json('solver.regions'),beforeColors);assert.equal(run('solver.blocked.length'),4);run('undoSolver()');assert.equal(run('solver.blocked.length'),0);run('redoSolver()');assert.equal(run('solver.blocked.length'),4);$('clear-solver-marks').onclick();assert.equal(run('solver.blocked.length'),0);run('undoSolver()');assert.equal(run('solver.blocked.length'),4);
run('loadExample();runSolver()');tick(25);assert.equal(run('result.solutions.length'),1,'example still solvable');assert.deepEqual(json('result.solutions[0]'),[1,5,0,2,6,3,7,4,8]);
const old=json('solver');run("imageImporter.open();imageImporter.draft={n:4,regions:[0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,-1],colors:['#aa7755','#eec568','#55aaaa','#aa88cc'],uncertain:[15],detectedColors:4};imageImporter.selected=3;imageImporter.renderPalette();imageImporter.renderReview()");$('import-confirmed').checked=true;run('imageImporter.accept()');assert.deepEqual(json('solver'),old,'incomplete screenshot requires correction');$('import-preview').children[15].onclick();assert.equal($('import-confirmed').checked,false);$('import-confirmed').checked=true;run('imageImporter.accept()');assert.equal(run('solver.n'),4);assert.equal(run('result'),null,'import does not auto-solve');assert.equal(run('editorColors()[0]'),'#aa7755');run('undoSolver()');assert.deepEqual(json('solver'),old,'screenshot import undo');
run('startGame(9,0)');const p=run('puzzle()'),solution=p.solution;Object.defineProperty(p,'solution',{get(){throw Error('Hint reads answer');},configurable:true});const beforeHint=json('[game.cats,game.marks]');run('showGameHint()');assert.deepEqual(json('[game.cats,game.marks]'),beforeHint);Object.defineProperty(p,'solution',{value:solution,writable:true,configurable:true});
for(const level of run('levels')){const solved=engine.solve(level,{limit:2});assert.equal(solved.complete,true);assert.equal(solved.solutions.length,1);assert.deepEqual(solved.solutions[0],Array.from(level.solution));for(let g=0;g<level.n;g++){const cells=Array.from(level.regions).flatMap((v,i)=>v===g?[i]:[]),todo=[cells[0]],visited=new Set();while(todo.length){const i=todo.pop();if(visited.has(i))continue;visited.add(i);const r=Math.floor(i/level.n),c=i%level.n;for(const [rr,cc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]])if(rr>=0&&rr<level.n&&cc>=0&&cc<level.n&&level.regions[rr*level.n+cc]===g&&!visited.has(rr*level.n+cc))todo.push(rr*level.n+cc);}assert.equal(visited.size,cells.length);}}
for(let n=4;n<=12;n++){
  run(`replaceSolver({n:${n},regions:Array.from({length:${n*n}},(_,i)=>Math.floor(i/${n})),fixed:[],blocked:[]});solverHistory.reset();solver.tool='mark';renderEditor()`);
  stroke('solver-board',n,[0,n-1,0]);assert.deepEqual(json('solver.blocked'),Array.from({length:n},(_,i)=>i),'fast swipe size '+n);assert.equal(run('solverHistory.past.length'),1);run('undoSolver()');assert.equal(run('solver.blocked.length'),0);
  const width=n*40,height=width,data=new Uint8ClampedArray(width*height*4),colors=Array.from({length:n},(_,i)=>[0,1,2].map(k=>Math.round(140+95*Math.cos(i*2*Math.PI/n+k*2*Math.PI/3))));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4,inside=x%40>2&&x%40<38&&y%40>2&&y%40<38;data.set([...(inside?colors[(Math.floor(y/40)+Math.floor(x/40))%n]:[255,255,255]),255],i);if(x%40>15&&x%40<25&&y%40>14&&y%40<27)data.set([20,20,20,255],i);}
  const got=recognizer.recognize({width,height,data},{n,crop:{x:0,y:0,width,height},tolerance:8}),map=new Map(),reverse=new Map();got.regions.forEach((g,i)=>{const expected=(Math.floor(i/n)+i%n)%n;if(!map.has(g))map.set(g,expected);if(!reverse.has(expected))reverse.set(expected,g);assert.equal(map.get(g),expected);assert.equal(reverse.get(expected),g);});
  assert.equal(recognizer.guessSize({width,height,data},{crop:{x:0,y:0,width,height},tolerance:8}).n,n,'guess screenshot grid size '+n);
}
// Exercise the actual reset button, not only the level initializer.
const editorBeforeRestart=json('solver');
for(const n of [5,7,9]){
  run(`startGame(${n},2);gameTap(puzzle().solution[0]);gameTool='erase';game.auto=false;game.elapsed=45;game.hints=2;renderGame()`);
  const levelId=run('game.id');$('game-reset').onclick();
  assert.equal(run('gameTool'),'cat','restart must return to the playable cat tool');
  assert.equal(run('game.id'),levelId);assert.deepEqual(json('game.cats'),[]);assert.deepEqual(json('game.marks'),[]);
  assert.equal(run('game.lives'),3);assert.equal(run('game.elapsed'),0);assert.equal(run('game.hints'),0);assert.equal(run('game.won'),false);
  assert.equal(run('gameHistory.past.length+gameHistory.future.length'),0);
  assert.equal($('game-time').textContent,'00:00');assert.equal($('next-level').hidden,true);
  assert.equal(run('game.auto'),false,'restart preserves automatic marking preference');
  const saved=JSON.parse(storage.get('cat-district-game-v2'));assert.equal(saved.lives,3);assert.equal(saved.cats.length+saved.marks.length,0);
  const first=run('puzzle().solution[0]');stroke('game-board',n,[first]);assert.equal(run('game.cats.length'),1,'board accepts cat placement immediately after restarting');
}
run('startGame(5,0)');const wrong=run('(puzzle().solution[0]+1)%game.n');for(let i=0;i<3;i++)run('gameTap('+wrong+')');assert.equal(run('game.lives'),0);
$('game-reset').onclick();assert.equal(run('game.lives'),3);assert.equal(run('gameError'),-1);assert.equal($('game-reset').disabled,false);
for(const [r,c] of json('puzzle().solution').entries())run('gameTap('+(r*5+c)+')');assert.equal(run('game.won'),true);
$('game-reset').onclick();assert.equal(run('game.won'),false);assert.equal(run('game.cats.length'),0);assert.equal($('next-level').hidden,true);
run("gameTool='mark';renderGame()");event('game-board','pointerdown',0,5);event('game-board','pointermove',4,5);$('game-reset').onclick();event('game-board','pointerup',4,5);assert.equal(run('game.cats.length+game.marks.length'),0,'late pointer release cannot alter restarted board');
event('game-board','pointerdown',0,5);$('game-reset').onclick();tick(400);assert.equal(run('gameGesture.active'),null);assert.equal(run('gameGesture.timer'),null);assert.equal(run('game.cats.length+game.marks.length'),0,'pending long press is canceled by restart');
for(let i=0;i<10;i++)$('game-reset').onclick();assert.equal(run('game.lives'),3);assert.equal(run('game.cats.length+game.marks.length'),0);
assert.deepEqual(json('solver'),editorBeforeRestart,'restart does not clear custom puzzles');
for(const [,asset] of html.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css))"/g))assert.ok(fs.existsSync(path.join(root,asset)),asset);
// V5: hint levels are state-aware and only the explicit top level reveals cats.
run('startGame(9,0)');const hintBefore=json('[game.cats,game.marks]');run('showGameHint()');
assert.deepEqual(json('[game.cats,game.marks]'),hintBefore);assert.equal($('hint-card').hidden,false);assert.equal($('hint-apply').hidden,true);
assert.ok(!$('game-board').children.some(c=>c.className.includes('hint-reveal')));
run("hintLevel=2;showGameHint();hintStep=hintAnalysis.moves.findIndex(m=>m.cat===null&&m.targets.length&&m.kind!=='repair');showGameHint()");
assert.ok(run('activeHint.move.targets.length')>0);assert.equal($('hint-apply').hidden,false);const beforeApply=json('game.marks');run('applyGameHint()');assert.ok(run('game.marks.length')>beforeApply.length);assert.equal($('hint-card').hidden,true);run('undoGame()');assert.deepEqual(json('game.marks'),beforeApply);
run("game.marks=[3*game.n+puzzle().solution[3]];lastMove={cells:[game.marks[0]]};hintLevel=1;clearHint();showGameHint()");assert.equal(run('activeHint.move.kind'),'repair');assert.equal($('hint-apply').hidden,true);assert.equal(run('game.marks.length'),1);
run('hintLevel=2;showGameHint();applyGameHint()');assert.equal(run('game.marks.length'),0);run('undoGame()');assert.equal(run('game.marks.length'),1);
run('hintLevel=3;showGameHint()');const revealCell=run('activeHint.reveal.cat');assert.equal(run('game.cats.length'),0,'revealing does not automatically place');assert.ok($('game-board').children[revealCell].className.includes('hint-reveal'));run('applyGameHint()');assert.ok(json('game.cats').includes(revealCell));assert.ok(!json('game.marks').includes(revealCell));assert.equal(run('game.reveals'),1);run('undoGame()');assert.equal(run('game.cats.length'),0);
run('restartGame()');assert.equal(run('hintLevel'),1);assert.equal($('hint-card').hidden,true);
// Practice explains errors without consuming chances; challenge ends prominently.
$('play-mode').value='practice';$('play-mode').onchange();const wrongPractice=run('(puzzle().solution[0]+1)%game.n');for(let i=0;i<6;i++)run('gameTap('+wrongPractice+')');
assert.equal(run('game.practice'),true);assert.equal(run('game.lives'),3);assert.equal(run('game.errors'),6);assert.equal($('game-end-dialog').open,false);assert.match($('game-notice').textContent,/後續盤面無解/);
run('gameTap(puzzle().solution[0]);gameTap(game.n+puzzle().solution[0])');assert.match($('game-notice').textContent,/同一列/);assert.equal(run('game.lives'),3);
$('play-mode').value='challenge';$('play-mode').onchange();for(let i=0;i<3;i++)run('gameTap('+wrongPractice+')');assert.equal($('game-end-dialog').open,true);assert.equal($('end-next').hidden,true);$('end-restart').onclick();assert.equal($('game-end-dialog').open,false);assert.equal(run('game.lives'),3);
for(const [r,c] of json('puzzle().solution').entries())run('gameTap('+(r*run('game.n')+c)+')');assert.equal($('game-end-dialog').open,true);assert.equal($('end-next').hidden,false);$('end-next').onclick();assert.equal(run('game.won'),false);assert.equal($('game-end-dialog').open,false);
run('setFocus(true)');assert.match(context.document.body.className,/focus-mode/);run("setMode('solve',false)");assert.equal(run('focused'),false);run("setMode('play',false)");
run('startGame(5,0)');$('difficulty-filter').value='basic';$('difficulty-filter').onchange();assert.ok($('level-select').children.every(o=>o.textContent.includes('直接排除')));run('nextGame()');assert.equal(run('grade(puzzle()).id'),'basic');$('difficulty-filter').value='advanced';run('startGame(5,0)');$('difficulty-filter').onchange();assert.equal($('level-select').disabled,true,'5×5 has no advanced levels');$('difficulty-filter').value='all';$('difficulty-filter').onchange();
// Daily progress is deterministic, independent of normal progress, and shareable.
const normalId=run('game.id');run("startDaily('2026-10-25')");const regularBefore=storage.get('cat-district-game-v2'),dailyId=run('game.id');assert.equal(run('game.daily'),'2026-10-25');assert.equal(run('game.practice'),false);assert.equal($('play-mode').disabled,true);
run('gameTap(puzzle().solution[0])');assert.equal(storage.get('cat-district-game-v2'),regularBefore);assert.equal(JSON.parse(storage.get('cat-district-daily2-2026-10-25')).cats.length,1);
run("startDaily('2026-10-25')");assert.equal(run('game.id'),dailyId);assert.equal(run('game.cats.length'),1);run('restartGame()');assert.equal(run('game.daily'),'2026-10-25');assert.equal(run('game.cats.length'),0);$('daily-toggle').onclick();assert.equal(run('game.daily'),null);assert.equal(run('game.id'),normalId);assert.equal($('play-mode').disabled,false);
run("startDaily('2026-99-99')");assert.equal(run('game.daily'),run('today()'));$('daily-toggle').onclick();
assert.equal(run("today(new Date('2026-10-24T16:30:00Z'))"),'2026-10-25');assert.equal(run("today(new Date('2026-10-24T15:59:00Z'))"),'2026-10-24');
let copiedResult='';context.navigator.clipboard.writeText=async value=>{copiedResult=value;};run("startDaily('2026-10-25');shareDailyResult()");assert.match(copiedResult,/2026-10-25/);assert.match(copiedResult,/揭示/);assert.ok(!/第 \d+ 行/.test(copiedResult));$('daily-toggle').onclick();
// Uncertain screenshot cells must be individually reviewed before accepting.
run("imageImporter.open();imageImporter.draft={n:4,regions:[0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3],colors:['#aa7755','#eec568','#55aaaa','#aa88cc'],uncertain:[0,5],detectedColors:4};imageImporter.selected=0;imageImporter.renderReview()");
assert.equal($('import-review-queue').hidden,false);$('import-confirmed').checked=true;run('imageImporter.updateAccept()');assert.equal($('import-accept').disabled,true);$('import-review-next').onclick();assert.equal(run('imageImporter.reviewCell'),5);$('import-review-ack').onclick();assert.equal(run('imageImporter.reviewQueue().length'),1);$('import-review-ack').onclick();assert.equal(run('imageImporter.reviewQueue().length'),0);assert.equal($('import-review-queue').hidden,true);$('import-confirmed').checked=true;run('imageImporter.updateAccept()');assert.equal($('import-accept').disabled,false);run('imageImporter.dialog.close()');
console.log('PASS V5: three hint levels, note repair and undo, verified reveal with optional placement, practice, end dialogs, focus, grading filter, independent daily saves and screenshot review queue.');
console.log('PASS: restart after marking, loss, win, active/pending gestures and repeated retries; fresh tool/lives/time/history/storage and subsequent cat placement; touch/mouse swipes, undo/redo/clear, keyboard, solver marks, screenshot import, hints and 24 unique connected levels.');
