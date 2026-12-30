import * as T from 'three';

// Coordinates are in the original 1536 × 1024 painting. Each control
// describes the depth of one spray, with the two roots fixed to the ink.
const sprays = [
  [90, 550, 135, -.055], [282, 616, 105, .069], [322, 838, 135, .061],
  [87, 814, 103, -.042], [192, 364, 113, .055], [132, 207, 102, -.041],
  [397, 177, 114, .076], [570, 71, 106, -.054], [555, 220, 92, .043],
  [679, 221, 84, -.036], [875, 259, 104, .059], [1036, 140, 119, .066],
  [1198, 156, 101, -.048], [1326, 250, 115, .053], [1444, 359, 120, -.048],
  [1374, 459, 110, .063], [1169, 603, 117, .068], [1431, 601, 100, -.062],
  [1211, 808, 125, -.063], [1434, 849, 107, .062]
];

function archDepth(x,y){
  const h=1-y/1024;
  const lateral=Math.abs(x-768);
  let z=.088*Math.sin(Math.PI*h)*T.MathUtils.smoothstep(lateral,350,600);
  for(const [cx,cy,radius,lift] of sprays){
    const d=((x-cx)**2+(y-cy)**2)/(radius*radius);
    if(d<4) z+=lift*Math.exp(-d);
  }
  // Curve the canopy behind the chain and gently bring the perches forward.
  z-=.059*T.MathUtils.smoothstep(h,.76,.99)*Math.exp(-((x-768)**2)/48000);
  z+=.019*Math.exp(-((y-402)**2)/17000);
  return z*T.MathUtils.smoothstep(h,.012,.19);
}

// Sample coverage once on load. The original full-resolution texture still
// supplies all the fine veins and engraving. Empty cells produce no faces.
function sampleSilhouette(image,region,cols,rows){
  const canvas=document.createElement('canvas');
  canvas.width=cols+1;
  canvas.height=rows+1;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,...region,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const stride=canvas.width;
  const alpha=new Float32Array(stride*canvas.height);
  const distance=new Float32Array(alpha.length);
  for(let y=1;y<rows;y++)for(let x=1;x<cols;x++){
    const k=y*stride+x;
    alpha[k]=pixels[4*k+3]/255;
    if(alpha[k]>.23) distance[k]=1+Math.min(distance[k-1],distance[k-stride]);
  }
  for(let k=distance.length-stride-2;k>stride;k--){
    distance[k]=Math.min(distance[k],1+distance[k+1],1+distance[k+stride]);
  }
  return {alpha,distance,stride};
}

// Clip triangles at the alpha contour. Neighbours share intersection
// vertices, and the convex front and back meet along that same contour.
export function traceSurface(image,region,cols,rows,profile){
  const {alpha,distance,stride}=sampleSilhouette(image,region,cols,rows);
  const [left,top,width,height]=region;
  const positions=[],uv=[],indices=[];
  const ids=new Int32Array(alpha.length).fill(-1);
  const seams=new Map();
  function vertex(x,y,d){
    const u=x/cols,v=y/rows;
    const [px,py,z,thickness]=profile(u,v,d);
    const id=positions.length/3;
    positions.push(px,py,z+thickness);
    uv.push((left+u*width)/image.width,1-(top+v*height)/image.height);
    if(d>0){
      positions.push(px,py,z-thickness);
      uv.push(uv[uv.length-2],uv[uv.length-1]);
    }
    return id;
  }
  function inside(k){
    if(ids[k]<0)ids[k]=vertex(k%stride,Math.floor(k/stride),distance[k]);
    return ids[k];
  }
  function edge(a,b){
    const key=Math.min(a,b)*alpha.length+Math.max(a,b);
    if(seams.has(key))return seams.get(key);
    const f=(.23-alpha[a])/(alpha[b]-alpha[a]);
    const x=T.MathUtils.lerp(a%stride,b%stride,f);
    const y=T.MathUtils.lerp(Math.floor(a/stride),Math.floor(b/stride),f);
    const id=vertex(x,y,0);
    seams.set(key,id);
    return id;
  }
  function triangle(a,b,c){
    const mask=(alpha[a]>.23?1:0)+(alpha[b]>.23?2:0)+(alpha[c]>.23?4:0);
    if(!mask)return;
    if(mask===7){
      const i=inside(a),j=inside(b),k=inside(c);
      indices.push(i,j,k,k+1,j+1,i+1);
      return;
    }
    // Rotate the odd vertex to the start without changing winding.
    if(mask===2||mask===5)[a,b,c]=[b,c,a];
    else if(mask===4||mask===3)[a,b,c]=[c,a,b];
    const p=edge(a,b),q=edge(a,c);
    if(alpha[a]>.23){
      const i=inside(a);
      indices.push(i,p,q,q,p,i+1);
    }else{
      const j=inside(b),k=inside(c);
      indices.push(p,j,k,k,q,p,k+1,j+1,p,p,q,k+1);
    }
  }
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const a=x+y*stride;
    triangle(a,a+stride,a+1);
    triangle(a+1,a+stride,a+stride+1);
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

export function traceArch(image){
  return traceSurface(image,[0,0,image.width,image.height],312,208,(u,v,d)=>{
    const h=1-v;
    const thickness=.017*(1-Math.exp(-d*.38));
    return [(u-.5)*(1.10-.14*h),(h-.01)*.64,archDepth(u*1536,v*1024),thickness];
  });
}

