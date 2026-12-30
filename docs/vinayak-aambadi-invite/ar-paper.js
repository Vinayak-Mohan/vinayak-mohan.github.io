import {Matrix4, Vector3} from 'three';

// Match small, distinctive sections of the printed vine in the current camera
// frame. A plane-to-image transform can fit all four sides even when the
// assumed camera field of view differs from the phone's actual lens.
function templates(image) {
  const c=document.createElement('canvas');
  c.width=1280;
  c.height=1262;
  const ctx=c.getContext('2d');
  ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,c.width,c.height).data;
  const patches=[];
  for(const sign of [-1,1]){
    for(const along of [-550,-474,-385,-295,-202,-102,0,102,202,295,385,474,550]){
      for(const vertical of [false,true]){
        if(vertical && Math.abs(along)>500)continue;
        const x=vertical?sign*546:along;
        const y=vertical?along:sign*553;
        const values=[];
        let total=0;
        for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
          const value=data[((631-y-5*j)*1280+640+x+5*i)*4+3];
          total+=value;
          values.push(value);
        }
        const mean=total/values.length;
        const norm=Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0));
        if(norm>0)patches.push({primary:[0,202,385,550].includes(Math.abs(along)),x:x/1280,y:y/1280,ink:values.map(v=>(v-mean)/norm)});
      }
    }
  }
  return patches;
}

function match(patch,h,gray,w,height,radius){
  const {x,y,ink}=patch;
  patch.bias??=ink.reduce((sum,v,i)=>i%5===0?sum+v:sum,0);
  const z=h[6]*x+h[7]*y+1;
  const cx=(h[0]*x+h[1]*y+h[2])/z,cy=(h[3]*x+h[4]*y+h[5])/z;
  const k=5/(1280*z);
  const ax=(h[0]-h[6]*cx)*k,ay=(h[3]-h[6]*cy)*k;
  const bx=(h[1]-h[7]*cx)*k,by=(h[4]-h[7]*cy)*k;
  // Clip the search window, retaining inward candidates near a screen edge.
  // Reserve four pixels for peak refinement and one for rounding.
  const mx=6*(Math.abs(ax)+Math.abs(bx))+5,my=6*(Math.abs(ay)+Math.abs(by))+5;
  const step=radius>40?3:2;
  const left=Math.max(-radius,step*Math.ceil((mx-cx)/step));
  const top=Math.max(-radius,step*Math.ceil((my-cy)/step));
  const right=Math.min(radius,w-mx-cx),bottom=Math.min(radius,height-my-cy);
  if(left>right||top>bottom)return null;
  const offsets=patch.offsets??=new Int32Array(169);
  let n=0;
  for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
    offsets[n++]=Math.round(cx+i*ax+j*bx)+w*Math.round(cy+i*ay+j*by);
  }
  function score(dx,dy){
    const base=dx+dy*w;
    let sum=0,power=0,cross=0;
    for(let i=0;i<169;i++){
      const g=gray[offsets[i]+base];
      sum+=g;
      power+=g*g;
      cross+=g*ink[i];
    }
    return cross/Math.sqrt(Math.max(1000,power-sum*sum/169));
  }
  let best=-1,u=0,v=0;
  function search(a,b,span,stride){
    for(let j=b-span;j<=b+span;j+=stride)for(let i=a-span;i<=a+span;i+=stride){
      const corr=score(i,j);
      if(corr>best){best=corr;u=i;v=j}
    }
  }
  if(radius>40){
    // For abrupt rotation, search a wider area with a sparse subset of
    // samples. Recheck the strongest candidates at full resolution.
    const peaks=[];
    for(let j=top;j<=bottom;j+=3)for(let i=left;i<=right;i+=3){
      const base=i+j*w;
      let sum=0,energy=0,dot=0;
      for(let k=0;k<169;k+=5){
        const g=gray[offsets[k]+base];
        sum+=g;
        energy+=g*g;
        dot+=g*ink[k];
      }
      const value=(dot-sum*patch.bias/34)/Math.sqrt(Math.max(1000,energy-sum*sum/34));
      if(peaks.length===6 && value<=peaks[5].value)continue;
      peaks.push({i,j,value});
      peaks.sort((a,b)=>b.value-a.value);
      if(peaks.length>6)peaks.pop();
    }
    for(const peak of peaks)search(peak.i,peak.j,2,1);
  }else {
    for(let j=top;j<=bottom;j+=2)for(let i=left;i<=right;i+=2){
      const corr=score(i,j);
      if(corr>best){best=corr;u=i;v=j}
    }
  }
  search(u,v,1,1);
  if(best<.47)return null;
  const refine=(a,b)=>Math.max(-.5,Math.min(.5,.5*(a-b)/Math.min(-.0001,a+b-2*best)));
  return {x,y,u:cx+u+refine(score(u-1,v),score(u+1,v)),
    v:cy+v+refine(score(u,v-1),score(u,v+1)),weight:best**4};
}

// Weighted least squares with repeated rejection of inconsistent matches.
function fit(matches,h,limit=3){
  const rows=Array.from({length:8},()=>new Float64Array(9));
  for(const {x,y,u,v,weight} of matches){
    const z=h[6]*x+h[7]*y+1;
    const error=Math.hypot((h[0]*x+h[1]*y+h[2])/z-u,(h[3]*x+h[4]*y+h[5])/z-v);
    const gain=weight/(1+(error/limit)**2);
    for(const row of [[x,y,1,0,0,0,-x*u,-y*u,u],[0,0,0,x,y,1,-x*v,-y*v,v]]){
      for(let i=0;i<8;i++)for(let j=0;j<9;j++)rows[i][j]+=row[i]*row[j]*gain;
    }
  }
  for(let i=0;i<8;i++){
    const pivot=rows[i][i];
    if(Math.abs(pivot)<1e-9)return null;
    for(let j=i;j<9;j++)rows[i][j]/=pivot;
    for(let k=0;k<8;k++){
      if(i===k)continue;
      const factor=rows[k][i];
      for(let j=i;j<9;j++)rows[k][j]-=rows[i][j]*factor;
    }
  }
  return rows.map(row=>row[8]);
}

export function createPaperLock(tracker,image){
  const dense=templates(image);
  // Wide searches use the original 24 patches. The final local fit adds
  // 24 interleaved samples without doubling the cost of a wide search.
  const patches=dense.filter(p=>p.primary);
  const w=tracker.inputWidth,height=tracker.inputHeight;
  const focal=tracker.getProjectionMatrix()[5]*height/2;
  const gray=new Uint8Array(w*height);
  const matrix=new Matrix4();
  const horizontal=new Vector3(),vertical=new Vector3(),normal=new Vector3();
  let previous=null,older=null,lastTime=0,interval=0,steady=null;
  const tiltVelocity=new Vector3(), residual=new Vector3();
  let lastMeasurement=null;
  let steadyScale=0;
  let attempt=0;
  return (world,centre,reset,frame,now=performance.now())=>{
    if(reset)previous=older=steady=null;
    const dt=now-lastTime;
    if(!world && !previous)return null;
    if(world)matrix.fromArray(world).multiply(centre);
    const e=matrix.elements;
    const range=-e[14];
    const h=[];
    for(const i of [0,4,12]) {
      h.push((focal*e[i]-w*.5*e[i+2])/range);
    }
    for(const i of [0,4,12])h.push((-focal*e[i+1]-height*.5*e[i+2])/range);
    h.push(-e[2]/range,-e[6]/range);
    const ctx=frame.getContext("2d");
    const data=ctx.getImageData(0,0,w,height).data;
    for(let i=0;i<gray.length;i++)gray[i]=255-data[4*i+1];
    const base=previous||h;
    const width=Math.hypot(base[0]-base[2]*base[6],base[3]-base[5]*base[6]);
    function locate(seed,radius,points=patches){
      const matches=points.map(p=>match(p,seed,gray,w,height,radius)).filter(Boolean);
      if(matches.length<9)return null;
      let estimate=seed;
      if(!previous || radius>8){
        const groups=[];
        for(const sx of [-1,1])for(const sy of [-1,1]){
          const group=matches.filter(p=>sx*p.x>.1 && sy*p.y>.1).sort((a,b)=>b.weight-a.weight);
          if(!group.length)return null;
          groups.push(group);
        }
        let bestScore=0;
        for(let trial=0;trial<48;trial++){
          const sample=groups.map((group,i)=>group[Math.floor(trial/(3**i))%Math.min(group.length,3)]);
          const candidate=fit(sample,seed,50);
          if(!candidate)continue;
          let score=0;
          for(const {x,y,u,v,weight} of matches){
            const z=candidate[6]*x+candidate[7]*y+1;
            const dx=(candidate[0]*x+candidate[1]*y+candidate[2])/z-u;
            const dy=(candidate[3]*x+candidate[4]*y+candidate[5])/z-v;
            score+=weight/(1+(dx*dx+dy*dy)/9);
          }
          if(score>bestScore){estimate=candidate;bestScore=score}
        }
      }
      for(const limit of [4,2,1]){
        estimate=fit(matches,estimate,limit);
        if(!estimate)return null;
      }
      if(!estimate.every(Number.isFinite))return null;
      const inliers=matches.filter(({x,y,u,v})=>{
        const d=estimate[6]*x+estimate[7]*y+1;
        return Math.hypot((estimate[0]*x+estimate[1]*y+estimate[2])/d-u,
          (estimate[3]*x+estimate[4]*y+estimate[5])/d-v)<3;
      });
      for(const sx of [-1,1])for(const sy of [-1,1]){
        if(!inliers.some(p=>sx*p.x>.12 && sy*p.y>.12))return null;
      }
      if(inliers.length<9)return null;
      // Compare to the current search seed. The detector may be several
      // frames behind while the print itself is still clearly visible.
      const reference=seed;
      for(const x of [-.5,.5])for(const y of [-.493,.493]){
        const z=estimate[6]*x+estimate[7]*y+1;
        const d=reference[6]*x+reference[7]*y+1;
        if(z<.36 || Math.hypot((estimate[0]*x+estimate[1]*y+estimate[2])/z-(reference[0]*x+reference[1]*y+reference[2])/d,
          (estimate[3]*x+estimate[4]*y+estimate[5])/z-(reference[3]*x+reference[4]*y+reference[5])/d)>width*.17)return null;
      }
      return estimate;
    }
    // Predict only where to search. Never display an unverified pose.
    let locked=null;
    if(previous && older && interval>5 && interval<110 && dt>0 && dt<110){
      const ratio=Math.min(1.5,dt/interval);
      const seed=previous.map((x,i)=>x+ratio*(x-older[i]));
      const motion=Math.hypot(...seed.slice(0,6).map((x,i)=>x-previous[i]));
      if(motion>4 && motion<width*.45)locked=locate(seed,10);
    }
    if(!locked && previous)locked=locate(previous,8);
    if(!locked && previous)locked=locate(previous,8,dense);
    if(!locked && previous)locked=locate(previous,Math.min(32,2*Math.ceil(width*.022)),dense);
    if(!locked && previous)locked=locate(previous,Math.min(81,3*Math.ceil(width*.044)));
    if(!locked && world){
      const span=Math.min(40,2*Math.ceil(width*.032));
      locked=locate(h,span)||locate(h,span,dense);
      if(!locked){
        // A lens with a wider field of view can bias the initial depth.
        // Start again from the projected centre with less foreshortening.
        const seed=h.slice();
        for(let i=0;i<2;i++){
          seed[i]-=.48*h[2]*h[6+i];
          seed[3+i]-=.48*h[5]*h[6+i];
          seed[6+i]*=.52;
        }
        // Revisit a near-square initial footprint if the first estimate
        // compresses the card vertically. The four-side check still applies.
        const attemptIndex=attempt++%4;
        if(attemptIndex!==3){
          const xx=h[0]-h[2]*h[6],xy=h[3]-h[5]*h[6];
          const ratio=attemptIndex===0 ? .91 : .98;
          seed[6]=h[6];
          seed[7]=h[7];
          seed[0]=xx+h[2]*seed[6];
          seed[3]=xy+h[5]*seed[6];
          seed[1]=xy*ratio+h[2]*seed[7];
          seed[4]=-xx*ratio+h[5]*seed[7];
        }
        const offset=[0,.025,-.025,0][attemptIndex]*width;
        seed[3]+=offset*seed[6];
        seed[4]+=offset*seed[7];
        seed[5]+=offset;
        locked=locate(seed,span);
      }
    }
    if(!locked){
      return null;
    }

    // Resample in the new perspective. Near and far borders change scale
    // at different rates when only one side is lifted.
    if(previous && Math.hypot(locked[6]-previous[6],locked[7]-previous[7])>.003){
      locked=locate(locked,2)||locked;
    }
    // Keep the search history independent of the display refinement.
    const measured=previous ? locate(locked,2,dense)||locked : locked;
    const [a,b,c,d,f,g,m,n]=measured;
    // Reconstruct the depth axis from the same print fit as the two paper axes.
    // The recognition matrix may be stale or entirely absent during a tilt.
    for(const [i,x,y,z] of [[0,a,d,m],[4,b,f,n],[12,c,g,1]]){
      e[i]=(x-w*.5*z)*range/focal;
      e[i+1]=(height*.5*z-y)*range/focal;
      e[i+2]=-z*range;
    }
    horizontal.setFromMatrixColumn(matrix,0);
    vertical.setFromMatrixColumn(matrix,1);
    normal.crossVectors(horizontal,vertical);
    const area=normal.length();
    if(!Number.isFinite(area) || area<1e-8 || normal.z<=0){
      previous=null;
      return null;
    }
    normal.normalize();
    const scale=Math.sqrt(area)/range;
    if(previous && steady && dt>0 && dt<160){
      // Estimate real changes in foreshortening from opposite edges.
      // Translation cancels, so a moving phone can still have steady tilt.
      const elapsed=Math.max(8,dt);
      const bend=Math.hypot(m-lastMeasurement[6],n-lastMeasurement[7])*focal/width;
      const moving=Math.min(1,bend/.005);
      const response=moving*moving*(3-2*moving);
      const tau=190-151*response;
      const gain=1-Math.exp(-Math.min(60,elapsed)/tau);
      tiltVelocity.multiplyScalar(.77+.23*response);
      steady.addScaledVector(tiltVelocity,Math.min(60,elapsed)).normalize();
      residual.subVectors(normal,steady);
      steady.addScaledVector(residual,gain).normalize();
      tiltVelocity.addScaledVector(residual,gain*gain/elapsed);
      tiltVelocity.addScaledVector(steady,-steady.dot(tiltVelocity));
      const change=Math.abs(scale-steadyScale)/scale;
      steadyScale+=(scale-steadyScale)*(1-Math.exp(-elapsed/(2+88/(1+(change/.0018)**4))));
    }else{
      steady=normal.clone();
      steadyScale=scale;

      tiltVelocity.set(0,0,0);
    }
    lastMeasurement=measured;
    normal.copy(steady).multiplyScalar(steadyScale*range);
    older=previous;
    previous=locked;
    interval=dt;
    lastTime=now;
    normal.toArray(e,8);
    return matrix;
  };
}

