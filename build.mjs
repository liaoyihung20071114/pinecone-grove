// 把 src/ 打包成單一 HTML（dist/index.html）：所有 CSS／JS 內嵌，演算背景執行緒用 Blob 建立。
import fs from 'node:fs';
const src=new URL('./src/',import.meta.url),read=f=>fs.readFileSync(new URL(f,src),'utf8');
let html=read('index.html');
html=html.replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,f)=>'<style>\n'+read(f)+'\n</style>');
const scripts=[...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map(m=>m[1]);
html=html.replace(/<script src="[^"]+" defer><\/script>/g,'');
const engine=read('engine.js'),workerBody=read('solver-worker.js').replace("importScripts('engine.js');",'');
const boot='<script id="worker-src" type="text/plain">'+(engine+'\n'+workerBody).replace(/<\/script/gi,'<\\/script')+'</script>\n'+
 '<script>try{window.CAT_WORKER_URL=URL.createObjectURL(new Blob([document.getElementById("worker-src").textContent],{type:"text/javascript"}));}catch(e){}</script>\n';
const body=scripts.map(f=>'<script>\n'+read(f).replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n');
// 原本 defer 會等 DOM 完成；內嵌後放在 </body> 前即可達到相同效果。
html=html.replace('</body>',boot+body+'\n</body>');
fs.mkdirSync(new URL('./dist/',import.meta.url),{recursive:true});
fs.writeFileSync(new URL('./dist/index.html',import.meta.url),html);
fs.writeFileSync(new URL('./index.html',import.meta.url),html); // GitHub Pages 從根目錄提供網頁
console.log('dist/index.html',(html.length/1024).toFixed(1)+' KB, scripts:',scripts.join(', '));
