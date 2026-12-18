(function(root){
  'use strict';
  // One pointer owns a stroke. All changes are a single undo transaction.
  class BoardGesture{
    constructor(board,options){
      this.board=board;this.o=options;this.active=null;this.timer=null;
      board.addEventListener('pointerdown',e=>this.down(e));
      board.addEventListener('pointermove',e=>this.move(e));
      board.addEventListener('pointerup',e=>this.up(e));
      board.addEventListener('pointercancel',e=>{if(this.active?.id===e.pointerId)this.cancel();});
      board.addEventListener('lostpointercapture',e=>{if(this.active?.id===e.pointerId)this.cancel();});
      board.addEventListener('contextmenu',e=>e.preventDefault());
      // Pointer actions are handled above. Native keyboard clicks still work.
      board.addEventListener('click',e=>{if(e.detail!==0){e.preventDefault();return;}const cell=e.target.closest('[data-i]');if(cell&&board.contains(cell))this.keyboard(Number(cell.dataset.i));});
      board.addEventListener('keydown',e=>this.key(e));
      this.blur=()=>this.cancel();if(typeof window!=='undefined')window.addEventListener('blur',this.blur);
    }
    point(e){const r=this.board.getBoundingClientRect(),n=this.o.size();return {x:(e.clientX-r.left)/r.width*n,y:(e.clientY-r.top)/r.height*n};}
    index(p){const n=this.o.size();return p.x>=0&&p.y>=0&&p.x<n&&p.y<n?Math.floor(p.y)*n+Math.floor(p.x):-1;}
    down(e){
      if(this.active||e.isPrimary===false||(e.button!==0&&e.button!==2)||!this.o.enabled())return;
      const start=this.point(e),i=this.index(start);if(i<0)return;
      e.preventDefault();
      const tool=this.o.tool(),operation=e.button===2||e.shiftKey?'mark':tool;
      this.active={id:e.pointerId,start,last:start,origin:i,operation,paint:null,visited:new Set(),begun:false,moved:false,axis:null,straight:this.o.straight?.()===true};
      this.board.setPointerCapture(e.pointerId);
      if(operation==='cat'){
        if(e.pointerType==='touch'||e.pointerType==='pen')this.timer=setTimeout(()=>{this.timer=null;if(this.active?.id===e.pointerId&&!this.active.moved){this.active.operation='mark';this.visit(i);}},380);
      }else this.visit(i);
    }
    visit(i){
      const a=this.active;if(!a||i<0||a.visited.has(i))return;
      // Cats and rule-derived marks are protected by the model's eligibility.
      const eligible=this.o.eligible(i,a.operation);if(!eligible)return;
      if(a.paint===null)a.paint=a.operation==='mark'?!this.o.marked(i):true;
      a.visited.add(i);
      if(!this.o.wouldChange(i,a.operation,a.paint))return;
      if(!a.begun){this.o.begin();a.begun=true;}
      this.o.apply(i,a.operation,a.paint);
    }
    segment(from,to){
      const n=this.o.size(),a=this.active;
      if(a.straight&&(a.operation==='mark'||a.operation==='erase')){
        if(!a.axis&&Math.max(Math.abs(to.x-a.start.x),Math.abs(to.y-a.start.y))>.4)a.axis=Math.abs(to.x-a.start.x)>=Math.abs(to.y-a.start.y)?'row':'column';
        if(!a.axis)return;
        if(a.axis==='row'){from={x:from.x,y:Math.floor(a.start.y)+.5};to={x:to.x,y:Math.floor(a.start.y)+.5};}
        if(a.axis==='column'){from={x:Math.floor(a.start.x)+.5,y:from.y};to={x:Math.floor(a.start.x)+.5,y:to.y};}
      }
      const count=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)*5));
      // A very long off-board move is clipped before sampling, keeping work
      // bounded and avoiding holes when events jump across multiple cells.
      let low=0,high=1;const dx=to.x-from.x,dy=to.y-from.y;
      for(const [p,q] of [[-dx,from.x],[dx,n-from.x],[-dy,from.y],[dy,n-from.y]]){if(p===0){if(q<0)return;}else{const t=q/p;if(p<0)low=Math.max(low,t);else high=Math.min(high,t);}}
      if(low>high)return;
      const steps=Math.min(n*12,Math.max(1,Math.ceil(count*(high-low))));
      for(let k=0;k<=steps;k++){const t=low+(high-low)*k/steps;this.visit(this.index({x:from.x+dx*t,y:from.y+dy*t}));}
    }
    move(e){
      const a=this.active;if(!a||a.id!==e.pointerId)return;e.preventDefault();
      const point=this.point(e),r=this.board.getBoundingClientRect(),n=this.o.size();
      const wasMoved=a.moved;
      if(Math.hypot((point.x-a.start.x)*r.width/n,(point.y-a.start.y)*r.height/n)>8){a.moved=true;this.clearTimer();}
      if(a.operation!=='cat'&&a.moved)this.segment(wasMoved?a.last:a.start,point);
      a.last=point;
    }
    up(e){
      const a=this.active;if(!a||a.id!==e.pointerId)return;
      this.move(e);this.clearTimer();
      if(a.operation==='cat'&&!a.moved&&this.index(this.point(e))===a.origin)this.o.tap(a.origin);
      const begun=a.begun;this.active=null;
      try{this.board.releasePointerCapture(e.pointerId);}catch{}
      if(begun)this.o.commit();
    }
    clearTimer(){if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}}
    cancel(){
      const a=this.active;this.clearTimer();this.active=null;
      if(a){try{this.board.releasePointerCapture(a.id);}catch{}if(a.begun)this.o.rollback();}
    }
    keyboard(i,operation=this.o.tool()){
      if(!this.o.enabled())return;
      if(operation==='cat'){this.o.tap(i);return;}
      if(!this.o.eligible(i,operation))return;
      const paint=operation==='mark'?!this.o.marked(i):true;
      if(!this.o.wouldChange(i,operation,paint))return;
      this.o.begin();this.o.apply(i,operation,paint);this.o.commit();
    }
    key(e){
      const cell=e.target.closest('[data-i]');if(!cell||!this.board.contains(cell)||e.altKey)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();this.cancel();if(e.shiftKey)this.o.redo?.();else this.o.undo?.();return;}
      const i=Number(cell.dataset.i),n=this.o.size(),delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-n,ArrowDown:n}[e.key];
      if(delta!==undefined){e.preventDefault();const next=i+delta;if(next>=0&&next<n*n&&(Math.abs(delta)!==1||Math.floor(next/n)===Math.floor(i/n)))this.board.querySelector('[data-i="'+next+'"]').focus();return;}
      if(e.key.toLowerCase()==='x'||e.key==='Delete'||e.key==='Backspace'){e.preventDefault();this.keyboard(i,e.key.toLowerCase()==='x'?'mark':'erase');}
      if(e.key==='Escape'){e.preventDefault();this.cancel();}
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=BoardGesture;root.BoardGesture=BoardGesture;
})(typeof globalThis!=='undefined'?globalThis:this);
