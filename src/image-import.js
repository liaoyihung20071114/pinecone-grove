(function(root){
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
  function check(p){if(!p||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||!p.data||p.data.length!==p.width*p.height*4)throw Error('圖片資料不完整。');}
  function lab(rgb){const [r,g,b]=rgb.map(x=>{x/=255;return x>.04045?((x+.055)/1.055)**2.4:x/12.92;}),f=x=>x>.008856?Math.cbrt(x):7.787*x+16/116,x=f((r*.4124564+g*.3575761+b*.1804375)/.95047),y=f(r*.2126729+g*.7151522+b*.072175),z=f((r*.0193339+g*.119192+b*.9503041)/1.08883);return [116*y-16,500*(x-y),200*(y-z)];}
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  function bands(counts,threshold,gap){const out=[];let start=-1,last=-1;for(let i=0;i<counts.length;i++)if(counts[i]>=threshold){if(start<0)start=i;else if(i-last>gap){out.push([start,last+1]);start=i;}last=i;}if(start>=0)out.push([start,last+1]);return out;}
  function detectBounds(p){
    check(p);const {width:w,height:h,data}=p,rows=new Uint32Array(h),mask=new Uint8Array(w*h);let best=null;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,max=Math.max(data[i],data[i+1],data[i+2]),min=Math.min(data[i],data[i+1],data[i+2]);if(data[i+3]>128&&max-min>=16&&max>=45&&(max-min)/max>=.085){mask[y*w+x]=1;rows[y]++;}}
    for(const [top,bottom] of bands(rows,w*.26,Math.max(3,Math.round(w*.025)))){if(bottom-top<w*.22)continue;const columns=new Uint32Array(w);for(let y=top;y<bottom;y++)for(let x=0;x<w;x++)columns[x]+=mask[y*w+x];for(const [left,right] of bands(columns,(bottom-top)*.28,Math.max(3,Math.round(w*.025)))){const width=right-left,height=bottom-top,ratio=width/height;if(width<w*.4||ratio<.65||ratio>1.45)continue;const score=width*height*(1-Math.abs(1-ratio)*.4);if(!best||score>best.score)best={x:left,y:top,width,height,score};}}
    if(best){delete best.score;return {...best,detected:true};}const side=Math.min(w,h)*.9;return {x:(w-side)/2,y:(h-side)/2,width:side,height:side,detected:false};
  }
  function sample(p,x,y,w,h){const samples=[],buckets=new Map();for(let sy=0;sy<7;sy++)for(let sx=0;sx<7;sx++){if(sx>=2&&sx<=4&&sy>=2&&sy<=4)continue;const px=clamp(Math.floor(x+w*(.19+sx*.62/6)),0,p.width-1),py=clamp(Math.floor(y+h*(.19+sy*.62/6)),0,p.height-1),i=(py*p.width+px)*4;if(p.data[i+3]<128)continue;const rgb=[p.data[i],p.data[i+1],p.data[i+2]],key=rgb.map(v=>v>>4).join(',');samples.push(rgb);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(rgb);}if(!samples.length)return {rgb:[255,255,255],purity:0};const dominant=[...buckets.values()].sort((a,b)=>b.length-a.length)[0],center=lab([0,1,2].map(k=>median(dominant.map(v=>v[k])))),close=samples.filter(v=>distance(lab(v),center)<8),bg=close.length?close:dominant;return {rgb:[0,1,2].map(k=>median(bg.map(v=>v[k]))),purity:close.length/samples.length};}
  function recognize(p,{n,crop,tolerance=12}={}){
    check(p);if(!Number.isInteger(n)||n<4||n>12)throw Error('請選擇 4–12 格的棋盤。');if(!crop||![crop.x,crop.y,crop.width,crop.height].every(Number.isFinite)||crop.x<0||crop.y<0||crop.width<n*6||crop.height<n*6||crop.x+crop.width>p.width+.01||crop.y+crop.height>p.height+.01)throw Error('請調整框選範圍；每格至少需要 6 個像素。');
    tolerance=clamp(Number(tolerance)||12,4,30);const groups=[],regions=[],uncertain=[];
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){const s=sample(p,crop.x+c*crop.width/n,crop.y+r*crop.height/n,crop.width/n,crop.height/n),value=lab(s.rgb);let g=-1,best=Infinity;groups.forEach((v,i)=>{const d=distance(value,v.lab);if(d<best){best=d;g=i;}});if(best>tolerance){g=groups.length;groups.push({rgb:s.rgb,lab:value,count:0});}const group=groups[g];group.rgb=group.rgb.map((v,k)=>(v*group.count+s.rgb[k])/(group.count+1));group.lab=lab(group.rgb);group.count++;regions.push(g);if(s.purity<.55||(Math.max(...s.rgb)-Math.min(...s.rgb)<12&&Math.max(...s.rgb)>238))uncertain.push(r*n+c);}
    return {n,regions,colors:groups.map(g=>'#'+g.rgb.map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,'0')).join('')),colorCount:groups.length,uncertain};
  }
  function guessSize(p,{crop=detectBounds(p),tolerance=12}={}){
    check(p);const candidates=[];
    const white=(x,y)=>{x=clamp(Math.floor(x),0,p.width-1);y=clamp(Math.floor(y),0,p.height-1);const i=(y*p.width+x)*4,r=p.data[i],g=p.data[i+1],b=p.data[i+2];return Math.min(r,g,b)>234&&Math.max(r,g,b)-Math.min(r,g,b)<25?1:0;};
    for(let n=4;n<=12;n++){
      if(crop.width/n<6||crop.height/n<6)continue;
      const result=recognize(p,{n,crop,tolerance});let seam=0,total=0;
      for(let line=1;line<n;line++)for(let k=0;k<n;k++){
        const x=crop.x+crop.width*line/n,y=crop.y+crop.height*(k+.5)/n;
        seam+=Math.max(white(x-1,y),white(x,y),white(x+1,y));total++;
        const xx=crop.x+crop.width*(k+.5)/n,yy=crop.y+crop.height*line/n;
        seam+=Math.max(white(xx,yy-1),white(xx,yy),white(xx,yy+1));total++;
      }
      seam/=Math.max(1,total);
      const colorFit=1-Math.min(1,Math.abs(result.colorCount-n)/n),purity=1-result.uncertain.length/(n*n),score=seam*4+colorFit*3+purity*.4;
      candidates.push({n,score,colorCount:result.colorCount,seam});
    }
    candidates.sort((a,b)=>b.score-a.score);
    if(!candidates.length)return null;
    const best=candidates[0],gap=best.score-(candidates[1]?.score||0);
    return {n:best.n,confidence:gap>.45&&best.colorCount===best.n?'high':'low',candidates};
  }
  const api={detectBounds,recognize,guessSize};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.BoardImage=api;
})(typeof globalThis!=='undefined'?globalThis:this);
