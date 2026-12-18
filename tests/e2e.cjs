// 瀏覽器端到端測試：開 dist/index.html（file:// 與 http），玩一關、跑破解模式、截圖淺色／深色／手機。
const {chromium}=require('playwright'),path=require('node:path'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
const dist=path.join(__dirname,'../dist/index.html'),shots=process.env.SHOTS||path.join(__dirname,'../shots');fs.mkdirSync(shots,{recursive:true});
const server=http.createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end(fs.readFileSync(dist));}).listen(0);
(async()=>{const b=await chromium.launch();
 for(const url of ['file://'+dist,'http://localhost:'+server.address().port+'/']){
  const ctx=await b.newContext({viewport:{width:1280,height:900}}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto(url);await p.waitForSelector('#game-board .cell');
  // 玩 5×5 第一關：依答案點貓
  await p.click('#size-picker [data-size="5"]');const sol=await p.evaluate(()=>CAT_LEVELS.find(l=>l.n===5).solution);
  for(let r=0;r<5;r++)await p.locator('#game-board .cell').nth(r*5+sol[r]).click();
  await p.waitForSelector('#game-end-dialog[open]');const title=await p.textContent('#end-title');assert.match(title,/找到自己的松林/,title);
  await p.click('#end-review');
  // 破解模式：載入範例並演算，確認走背景執行緒
  await p.click('#solver-tab');await p.evaluate(()=>loadExample());
  const usedWorker=await p.evaluate(()=>{let used=false;const W=window.Worker;window.Worker=function(u){used=true;return new W(u);};document.getElementById('solve-button').click();return new Promise(res=>{const t=setInterval(()=>{if(!document.getElementById('solver-result').hidden){clearInterval(t);window.Worker=W;res(used);}},20);});});
  const res=await p.textContent('#result-title');assert.ok(res.length>0);
  console.log(url.slice(0,7),'win:',title.trim(),'| solver:',res.trim(),'| worker:',usedWorker,'| errors:',errs.length);assert.deepEqual(errs,[]);
  if(url.startsWith('http')){await p.screenshot({path:shots+'/solver-light.png'});
   await p.click('#play-tab');await p.click('#size-picker [data-size="9"]');await p.evaluate(()=>document.querySelector('.board-card').scrollIntoView());await p.screenshot({path:shots+'/play-light.png'});
   await p.emulateMedia({colorScheme:'dark'});await p.screenshot({path:shots+'/play-dark.png'});await p.click('#solver-tab');await p.screenshot({path:shots+'/solver-dark.png'});
   const m=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,colorScheme:'dark'});await m.goto(url);await m.waitForSelector('#game-board .cell');await m.screenshot({path:shots+'/mobile-dark.png'});await m.close();}
  await ctx.close();}
 await b.close();server.close();console.log('PASS e2e');})().catch(e=>{console.error(e);process.exit(1);});
