// The hit area follows the photographed latch through the same object-fit crop.
(() => {
  window.bindInvitationHandle=({gate,button})=>{
    const cinema=gate.querySelector('.gate-cinema');
    const hint=gate.querySelector('.gate-hint');
    let gesture=null,suppressClick=false,suppressTimer;
    const reset=()=>{
      gesture=null;
      button.classList.remove('is-held');
      button.style.setProperty('--grip',0);
      if(!button.disabled && !gate.classList.contains('opening'))hint.textContent='Tap the handle, or slide right';
    };
    const position=()=>{
      const phone=matchMedia('(max-width:700px)').matches;
      const r=cinema.getBoundingClientRect();
      const iw=phone?720:1280,ih=phone?1280:720;
      const scale=Math.max(r.width/iw,r.height/ih);
      const x=r.width/2;
      const y=(r.height-ih*scale)*(phone?1:.8)+(phone?686:386)*scale;
      const width=(phone?270:176)*scale;
      const height=Math.max(48,(phone?104:60)*scale);
      gate.style.setProperty('--handle-x',x+'px');
      gate.style.setProperty('--handle-y',y+'px');
      gate.style.setProperty('--handle-width',width+'px');
      gate.style.setProperty('--handle-height',height+'px');
      reset();
    };
    new ResizeObserver(position).observe(cinema);
    position();
    button.addEventListener('click',event=>{
      if(suppressClick && event.detail>0){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    button.addEventListener('pointerdown',event=>{
      if(button.disabled || event.button!==0 || !event.isPrimary)return;
      suppressClick=false;
      clearTimeout(suppressTimer);
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY,progress:0,moved:false};
      button.setPointerCapture(event.pointerId);
      button.classList.add('is-held');
    });
    button.addEventListener('pointermove',event=>{
      if(!gesture || event.pointerId!==gesture.id)return;
      const dx=event.clientX-gesture.x;
      gesture.moved ||= Math.hypot(dx,event.clientY-gesture.y)>7;
      gesture.progress=Math.max(0,Math.min(1,dx/Math.min(64,button.clientWidth*.35)));
      button.style.setProperty('--grip',gesture.progress);
      hint.textContent=gesture.progress>=.75?'Release to open':'Slide right to unlock';
    });
    const release=(event,cancelled)=>{
      if(!gesture || event.pointerId!==gesture.id)return;
      const commit=!cancelled && gesture.moved && gesture.progress>=.75;
      const moved=gesture.moved;
      reset();
      if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);
      if(moved || cancelled){
        suppressClick=true;
        clearTimeout(suppressTimer);
        suppressTimer=setTimeout(()=>suppressClick=false,500);
      }
      if(commit)button.click();
    };
    button.addEventListener('pointerup',event=>release(event,false));
    button.addEventListener('pointercancel',event=>release(event,true));
    button.addEventListener('lostpointercapture',reset);
  };
})();
