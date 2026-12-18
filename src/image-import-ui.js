(function(root){
  'use strict';const $=id=>document.getElementById(id),letters='ABCDEFGHIJKL',clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  class ImageImporter{
    constructor({onImport,getSize,palette}){
      Object.assign(this,{onImport,getSize,palette,revision:0});this.dialog=$('image-import-dialog');this.canvas=$('import-canvas');
      $('image-import').onclick=()=>this.open();$('import-choose').onclick=()=>$('import-file').click();$('import-file').onchange=()=>{const file=$('import-file').files[0];if(file)this.loadFile(file);};$('import-close').onclick=()=>this.dialog.close();this.dialog.addEventListener('close',()=>this.dispose());
      $('import-size').onchange=()=>{this.invalidate();this.draw();};$('import-tolerance').oninput=()=>{$('import-tolerance-value').textContent=$('import-tolerance').value;this.invalidate();};$('import-auto-crop').onclick=()=>{if(this.pixels){this.crop=BoardImage.detectBounds(this.pixels);this.invalidate();this.fields();this.draw();}};
      $('import-guess-size').onclick=()=>this.guessSize();
      $('import-review-next').onclick=()=>{const queue=this.reviewQueue();if(!queue.length)return;this.reviewCell=queue[(queue.indexOf(this.reviewCell)+1)%queue.length];this.renderQueue(true);};
      $('import-review-ack').onclick=()=>{if(!this.draft||this.draft.regions[this.reviewCell]<0)return;this.draft.uncertain=this.draft.uncertain.filter(i=>i!==this.reviewCell);$('import-confirmed').checked=false;this.renderReview();};
      for(const key of ['x','y','width','height'])$('import-crop-'+key).onchange=()=>this.changeCrop();
      this.canvas.onpointerdown=e=>{if(!this.pixels||e.button!==0)return;e.preventDefault();this.drag={...this.point(e),id:e.pointerId};this.canvas.setPointerCapture(e.pointerId);this.invalidate();};
      this.canvas.onpointermove=e=>this.move(e);this.canvas.onpointerup=e=>this.end(e);this.canvas.onpointercancel=e=>this.end(e);
      $('import-recognize').onclick=()=>this.recognize();$('import-confirmed').onchange=()=>this.updateAccept();$('import-accept').onclick=()=>this.accept();
    }
    status(text,kind=''){$('import-status').textContent=text;$('import-status').className='notice '+kind;}
    open(){$('import-size').value=this.getSize();$('import-file').value='';$('import-tolerance').value=12;$('import-tolerance-value').textContent='12';this.status('選擇 PNG、JPG 或 WebP 截圖。圖片只在你的裝置處理。');this.dialog.showModal();$('import-file').click();}
    dispose(){this.revision++;this.pixels=null;this.source=null;this.crop=null;this.draft=null;this.drag=null;this.canvas.width=1;this.canvas.height=1;$('import-reference').width=1;$('import-reference').height=1;$('import-cell-source').width=1;$('import-cell-source').height=1;$('import-review-queue').hidden=true;$('import-size-guess').textContent='';$('import-file').value='';$('import-filename').textContent='';$('import-workspace').hidden=true;$('import-review').hidden=true;$('import-confirmed').checked=false;$('import-accept').disabled=true;}
    async loadFile(file){
      const revision=++this.revision;this.pixels=null;this.draft=null;$('import-workspace').hidden=true;$('import-review').hidden=true;$('import-confirmed').checked=false;this.updateAccept();
      if(!/\.(png|jpe?g|webp)$/i.test(file.name)||file.type&&!['image/png','image/jpeg','image/webp'].includes(file.type)){this.status('請選擇 PNG、JPG 或 WebP 圖片；HEIC 請先轉檔。','error');return;}if(file.size>20*1024*1024){this.status('圖片超過 20 MB，請先縮小或裁切。','error');return;}
      this.status('正在讀取圖片…');const url=URL.createObjectURL(file);
      try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('圖片讀取失敗，請換一張 PNG 截圖。'));image.src=url;});if(revision!==this.revision)return;if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>40000000)throw Error('圖片尺寸過大，請先裁切或縮小。');const scale=Math.min(1,1400/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);this.source=canvas;this.pixels=ctx.getImageData(0,0,canvas.width,canvas.height);this.crop=BoardImage.detectBounds(this.pixels);this.canvas.width=canvas.width;this.canvas.height=canvas.height;$('import-filename').textContent=file.name;$('import-workspace').hidden=false;$('import-recognize').disabled=false;this.fields();this.guessSize();this.draw();this.status(this.crop.detected?'已自動框選。請核對範圍與格數，再按「辨識色塊」。':'請拖曳綠框選出棋盤，或調整百分比，再核對格數。');}catch(error){if(revision===this.revision)this.status(error.message,'error');}finally{URL.revokeObjectURL(url);}
    }
    invalidate(){this.draft=null;$('import-review').hidden=true;$('import-confirmed').checked=false;this.updateAccept();this.status('設定已變更，請按「辨識色塊」更新預覽。');}
    guessSize(){
      if(!this.pixels||!this.crop)return;
      const guess=BoardImage.guessSize(this.pixels,{crop:this.crop,tolerance:Number($('import-tolerance').value)||12});
      if(!guess){$('import-size-guess').textContent='圖片太小，請手動核對格數。';return;}
      this.invalidate();$('import-size').value=guess.n;$('import-size-guess').textContent=(guess.confidence==='high'?'建議 ':'可能是 ')+guess.n+' × '+guess.n+'。這是自動猜測，仍請對照原圖確認。';this.draw();
    }
    reviewQueue(){return this.draft?[...new Set([...this.draft.uncertain,...this.draft.regions.flatMap((g,i)=>g<0?[i]:[])])].sort((a,b)=>a-b):[];}
    renderQueue(focus=false){
      const queue=this.reviewQueue();$('import-review-queue').hidden=!queue.length;
      if(!queue.length)return;
      if(!queue.includes(this.reviewCell))this.reviewCell=queue[0];
      const i=this.reviewCell,n=this.draft.n,r=Math.floor(i/n),c=i%n,g=this.draft.regions[i];
      $('import-review-cell').textContent='第 '+(r+1)+' 行、第 '+(c+1)+' 列 · 原圖放大';$('import-review-progress').textContent='還有 '+queue.length+' 格待核對。目前辨識為 '+(g<0?'未指定':letters[g])+'。';$('import-review-ack').disabled=g<0;
      const canvas=$('import-cell-source');canvas.width=140;canvas.height=140;
      if(this.source&&this.crop)canvas.getContext('2d').drawImage(this.source,this.crop.x+c*this.crop.width/n,this.crop.y+r*this.crop.height/n,this.crop.width/n,this.crop.height/n,0,0,140,140);
      const board=$('import-preview');for(let k=0;k<board.children.length;k++)board.children[k].classList.toggle('reviewing',k===i);
      if(focus)board.children[i]?.focus({preventScroll:true});
    }
    fields(){if(this.crop)for(const key of ['x','y','width','height'])$('import-crop-'+key).value=(this.crop[key]/(key==='x'||key==='width'?this.pixels.width:this.pixels.height)*100).toFixed(2);}
    changeCrop(){if(!this.pixels)return;const {width:w,height:h}=this.pixels,num=key=>Number($('import-crop-'+key).value)||0,x=clamp(num('x')/100*w,0,w-1),y=clamp(num('y')/100*h,0,h-1);this.crop={x,y,width:clamp(num('width')/100*w,1,w-x),height:clamp(num('height')/100*h,1,h-y)};this.invalidate();this.fields();this.draw();}
    point(e){const r=this.canvas.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width*this.pixels.width,0,this.pixels.width),y:clamp((e.clientY-r.top)/r.height*this.pixels.height,0,this.pixels.height)};}
    move(e){if(!this.drag||e.pointerId!==this.drag.id)return;const p=this.point(e),s=this.drag;this.crop={x:Math.min(s.x,p.x),y:Math.min(s.y,p.y),width:Math.abs(s.x-p.x),height:Math.abs(s.y-p.y)};this.fields();this.draw();}
    end(e){if(!this.drag||e.pointerId!==this.drag.id)return;this.move(e);this.drag=null;try{this.canvas.releasePointerCapture(e.pointerId);}catch{}}
    draw(){if(!this.source||!this.crop)return;const ctx=this.canvas.getContext('2d'),{width:w,height:h}=this.pixels,{x,y,width,height}=this.crop,n=Number($('import-size').value);ctx.clearRect(0,0,w,h);ctx.drawImage(this.source,0,0);ctx.fillStyle='rgba(19,39,33,.5)';ctx.fillRect(0,0,w,y);ctx.fillRect(0,y+height,w,h-y-height);ctx.fillRect(0,y,x,height);ctx.fillRect(x+width,y,w-x-width,height);ctx.lineWidth=Math.max(1,w/1000);ctx.strokeStyle='#fff';ctx.beginPath();for(let i=1;i<n;i++){ctx.moveTo(x+width*i/n,y);ctx.lineTo(x+width*i/n,y+height);ctx.moveTo(x,y+height*i/n);ctx.lineTo(x+width,y+height*i/n);}ctx.stroke();ctx.strokeStyle='#38dfac';ctx.lineWidth=Math.max(2,w/300);ctx.strokeRect(x,y,width,height);}
    recognize(){if(!this.pixels||!this.crop)return;try{const p=BoardImage.recognize(this.pixels,{n:Number($('import-size').value),crop:this.crop,tolerance:Number($('import-tolerance').value)});this.draft={n:p.n,regions:p.regions.map(g=>g<p.n?g:-1),colors:Array.from({length:p.n},(_,i)=>p.colors[i]||this.palette[i]),uncertain:[...p.uncertain],detectedColors:p.colorCount};this.selected=0;$('import-confirmed').checked=false;const canvas=$('import-reference'),scale=Math.min(600/this.crop.width,600/this.crop.height);canvas.width=Math.max(1,Math.round(this.crop.width*scale));canvas.height=Math.max(1,Math.round(this.crop.height*scale));canvas.getContext('2d').drawImage(this.source,this.crop.x,this.crop.y,this.crop.width,this.crop.height,0,0,canvas.width,canvas.height);$('import-review').hidden=false;this.renderPalette();this.renderReview();this.status(p.colorCount===p.n?'辨識完成。選字母再點預覽格子可以修正；請對照原圖確認。':'辨識顏色數與格數不同，請調整範圍或合併程度重新辨識，也可以手動修正。');}catch(error){this.status(error.message,'error');}}
    renderPalette(){$('import-palette').replaceChildren();this.draft.colors.forEach((color,i)=>{const b=document.createElement('button');b.type='button';b.style.backgroundColor=color;b.textContent=letters[i];b.className=i===this.selected?'selected':'';b.setAttribute('aria-pressed',String(i===this.selected));b.onclick=()=>{this.selected=i;this.renderPalette();};$('import-palette').append(b);});}
    renderReview(){const {n,regions,colors,uncertain}=this.draft,board=$('import-preview');board.replaceChildren();board.style.setProperty('--n',n);regions.forEach((g,i)=>{const b=document.createElement('button');b.type='button';b.className='cell'+(g<0||uncertain.includes(i)?' import-uncertain':'');b.style.backgroundColor=g<0?'#eef0e9':colors[g];b.textContent=g<0?'?':letters[g];b.setAttribute('aria-label','第 '+(Math.floor(i/n)+1)+' 行、第 '+(i%n+1)+' 列，'+(g<0?'待修正':'色塊 '+letters[g]));b.onclick=()=>{regions[i]=this.selected;this.draft.uncertain=this.draft.uncertain.filter(x=>x!==i);$('import-confirmed').checked=false;this.renderReview();};board.append(b);});$('import-review-summary').textContent='辨識到 '+this.draft.detectedColors+' 色；目前使用 '+new Set(regions.filter(x=>x>=0)).size+' / '+n+' 種色塊。虛線格請特別核對，問號格須指定顏色。';this.updateAccept();}
    updateAccept(){const p=this.draft;this.renderQueue();$('import-accept').disabled=!(p&&p.regions.length===p.n*p.n&&p.regions.every(g=>Number.isInteger(g)&&g>=0&&g<p.n)&&new Set(p.regions).size===p.n&&this.reviewQueue().length===0&&$('import-confirmed').checked);}
    accept(){this.updateAccept();if($('import-accept').disabled)return;this.onImport({n:this.draft.n,regions:[...this.draft.regions],colors:[...this.draft.colors]});this.dialog.close();}
  }
  root.ImageImporter=ImageImporter;
})(typeof globalThis!=='undefined'?globalThis:this);
