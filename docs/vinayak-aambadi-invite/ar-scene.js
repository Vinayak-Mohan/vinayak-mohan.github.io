import {makeCourtyard} from './ar-courtyard.js?v=hall10';
import * as THREE from 'three';
import {makeThali} from './ar-thali.js?v=hall10';

const tau = 2 * Math.PI;
const rise = (t,start,duration) => THREE.MathUtils.smoothstep(t,start,start+duration);
const paperHeight = 1262/1280;

// Measure distance along connected ink once. This makes the highlight follow
// curls and letter strokes even when they double back on themselves.
function traceMap(image) {
  const w=640,h=480;
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,320,170,w,h,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data;
  const distance=new Uint16Array(w*h), queue=new Int32Array(w*h);
  const timing=new Uint8Array(w*h);
  const neighbours=[1,-1,w,-w,w+1,w-1,-w+1,-w-1];
  // Visit the emblem from the crown down and the calligraphy from left to right.
  for(const [left,top,width,height,vertical] of [
    [250,4,137,123,true],[207,283,230,81,false],[285,370,67,30,false],[10,400,620,74,false]
  ]){
    for(let i=0;i<width*height;i++){
      const x=vertical?i%width:Math.floor(i/height);
      const y=vertical?Math.floor(i/width):i%height;
      const seed=(y+top)*w+left+x;
      if(distance[seed]||rgba[seed*4+3]<35)continue;
      let head=0,tail=1;
      queue[0]=seed;
      distance[seed]=1;
      let extent=0;
      while(head<tail){
        const k=queue[head++];
        extent=Math.max(extent,vertical?Math.floor(k/w)-top:k%w-left);
        for(const delta of neighbours){
          const q=k+delta;
          if(!distance[q]&&rgba[q*4+3]>=35){
            queue[tail++]=q;
            distance[q]=distance[k]+1;
          }
        }
      }
      const origin=vertical?y:x;
      for(let j=0;j<tail;j++){
        const k=queue[j];
        const along=origin+(extent-origin)*distance[k]/distance[queue[tail-1]];
        const axis=vertical?Math.floor(k/w)-top:k%w-left;
        timing[k]=Math.max(1,Math.min(255,255*(.8*along+.2*axis)/(vertical?height:width)));
      }
    }
  }
  // Give antialiased stroke edges the time of their nearest ink.
  for(let k=0;k<timing.length;k++){
    if(!distance[k])continue;
    for(const delta of neighbours)if(!distance[k+delta])timing[k+delta]=timing[k];
  }
  const tex=new THREE.DataTexture(timing,w,h,THREE.RedFormat);
  tex.needsUpdate=true;
  return tex;
}

// The mask contains only the printed vines, the emblem and the original script.
// Offset the relief in real depth, leaving the ink underneath on the paper.
function gilding(parent,ink) {
  const uniforms={trace:{value:traceMap(ink.image)},ink:{value:ink},time:{value:0},preview:{value:false},angle:{value:0}};
  const foil=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      uniform float time;
      varying vec2 vUv;
      void main(){
        vUv=uv;
        vec2 p=uv-.5;
        vec3 q=position;
        float lift=smoothstep(2.6,4.2,time)*(1.-smoothstep(5.,7.,time)*.72);
        float deity=1.-smoothstep(.045,.059,length(p-vec2(0.,.312)));
        q.z+=deity*.024*lift;
        q.xy+=deity*(p-vec2(0.,.312))*.18*lift;
        // The foil follows the ink plane. Raised objects have separate geometry.
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
      }`,
    fragmentShader:`
      uniform sampler2D ink,trace;
      uniform float time,angle;
      uniform bool preview;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv-.5;
        float edge=max(abs(p.x),abs(p.y));
        float a=texture2D(ink,vUv).a;
        bool frame=edge>.368;
        bool emblem=!frame && p.y>.223;
        vec2 d=p-vec2(-.002,.312);
        float radial=length(d);
        float phase=atan(d.y,d.x+.000001);
        float halo=(1.-smoothstep(.008,.063,radial))*smoothstep(.6,1.6,time);
        float rays=pow(.5+.5*cos(24.*phase-time*.5),4.);
        halo*=.25+.34*rays+.36*(1.-smoothstep(3.5,6.,time));
        float around=abs(atan(p.x+.000001,p.y))/3.141593;
        float line=1.-smoothstep(.004,.009,min(abs(edge-.382),abs(edge-.474)));
        float start=0.;
        vec2 lookup=(vec2(vUv.x,1.-vUv.y)*vec2(1280.,1262.)-vec2(320.,170.))/vec2(640.,480.);
        float path=texture2D(trace,lookup).r;
        if(frame){
          start=1.35+around*3.12+(1.-line)*(1.25+.38*sin(edge*32.+around*12.));
        }else if(emblem){
          start=.14+1.58*path;
        }else{
          start=p.y>.079?1.68+path*.79:(p.y>.049?2.34+path*.18:2.4+path*.75);
        }
        float age=time-start;
        float reveal=smoothstep(0.,.19,age);
        float hot=1.-smoothstep(0.,.27,abs(age-.17));
        float sweep=pow(max(0.,cos(15.*p.x+6.*p.y-time*1.57+angle*5.)),12.);
        vec2 px=vec2(.0012,-.0012);
        float bevel=texture2D(ink,vUv+px).a-texture2D(ink,vUv-px).a;
        float grain=.5+.5*sin(67.*p.x+123.*p.y+sin(33.*p.y+time*.52)+angle*4.);
        float light=clamp(.17+.5*grain+.42*bevel+.74*sweep,0.,1.);
        vec3 gold=mix(vec3(.46,.18,.034),vec3(1.,.737,.24),light);
        gold=mix(gold,vec3(1.,.975,.764),max(hot,smoothstep(.81,1.,light)));
        float fill=frame?mix(.68,1.,line):.98;
        if(!frame&&!emblem) fill=.67+.33*max(sweep,hot);

        float finish=1.-smoothstep(.0,.066,abs(p.x+.39-(time-16.35)*.47));
        if(!frame&&!emblem){
          gold=mix(gold,vec3(1.,.92,.62),finish*.84);
          fill=mix(fill,.4+.6*finish,smoothstep(17.95,19.75,time));
        }
        float amount=reveal*fill;
        vec3 wine=vec3(.48,.023,.106);
        float shadow=texture2D(ink,vUv+vec2(-.001,.002)).a*.42*amount;
        float alpha=max(shadow,halo);
        vec3 color=mix(vec3(.26,.075,.012),vec3(1.,.79,.33),step(shadow,halo));
        if(preview){
          vec3 paper=vec3(1.,.95,.83)-.10*dot(p,p);
          color=mix(paper,color,alpha);
          color=mix(color,mix(wine,gold,amount),a);
          alpha=1.;
        }else{
          float coverage=a*amount;
          alpha=coverage+alpha*(1.-coverage);
          color=mix(color,gold,coverage/max(alpha,.00001));
        }
        gl_FragColor=vec4(color,alpha);
      }`
  });
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(1,paperHeight,108,108),foil);
  sheet.renderOrder=-5;
  parent.add(sheet);
  return uniforms;
}

// Curved petals share one geometry and one draw call for all four rosettes.
function garden(parent) {
  const geometry = new THREE.PlaneGeometry(1,1,8,12);
  const vertices = geometry.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const u=vertices.getX(i), v=vertices.getY(i)+.5;
    const width=Math.pow(Math.max(0,Math.sin(Math.PI*v)),.7);
    vertices.setXYZ(i,u*width*.64,v,.3*v*v+.38*u*u*width);
  }
  geometry.computeVertexNormals();
  const blooms = new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({
    side:THREE.DoubleSide,roughness:.58
  }),42);
  blooms.frustumCulled=false;
  parent.add(blooms);
  const pose = new THREE.Object3D();
  const colours = [0xa8123d,0xe54662,0xffdfae,0xffb849];
  for(let i=0;i<42;i++)blooms.setColorAt(i,new THREE.Color(colours[i%4===0?1:2]));
  return t=>{
    let index=0;
    for(let j=0;j<42;j++){
      const phase=j*2.39996;
      const elapsed=t-14.54-j*.062;
      const age=Math.min(1,Math.max(0,elapsed)/(3.2+.65*Math.sin(phase)));
      const breeze=Math.max(0,elapsed-5)%8/8;
      const falling=j<10 && elapsed>5;
      const f=falling?breeze:age;
      const drift=.376*Math.cos(phase)+.043*Math.sin(f*6+phase);
      pose.position.set(drift,.42-f*(.817+.052*Math.cos(phase)),.012+(.31+.08*Math.sin(phase))*(1-f));
      pose.rotation.set((1-f)*Math.sin(phase+f*7),(1-f)*Math.cos(phase+f*9),f*4+phase);
      pose.scale.setScalar((.012+j%4*.003)*rise(f,0,.12)*(j<10?1-rise(f,.86,.14):1));
      pose.updateMatrix();
      blooms.setMatrixAt(index++,pose.matrix);
    }
    blooms.instanceMatrix.needsUpdate=true;
  };
}

// Each pair grows out of a corner bloom. The raised tips cast a silhouette
// outside the paper as the phone tilts, leaving the central type clear.
function tendrils(parent) {
  const ink=document.createElement('canvas');
  ink.width=1024;
  ink.height=256;
  const pen=ink.getContext('2d');
  const gold=pen.createLinearGradient(0,10,0,240);
  gold.addColorStop(0,'#b56825');
  gold.addColorStop(.38,'#fff3aa');
  gold.addColorStop(.7,'#cf7925');
  gold.addColorStop(1,'#ffdd87');
  pen.fillStyle=pen.strokeStyle=gold;
  pen.lineWidth=6;
  pen.lineCap='round';
  pen.stroke(new Path2D('M4 182 C215 -80 299 310 541 134 S913 27 959 99 C1020 195 885 233 875 150 C872 115 911 99 921 133'));
  for(const [x,y,angle] of [[121,103,-.72],[178,104,.97],[262,134,-.18],[365,174,1.03],[458,172,-1.35],[540,136,.2],[636,77,-.75],[690,55,.32],[805,42,.82]]){
    pen.save();
    pen.translate(x,y);
    pen.rotate(angle);
    pen.fill(new Path2D('M0 0 Q34 -45 92 -16 Q52 17 0 0'));
    pen.restore();
  }
  const texture=new THREE.CanvasTexture(ink);
  texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,depthWrite:false,
    uniforms:{art:{value:texture},growth:{value:0},time:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      uniform float time;
      void main(){
        vUv=uv;
        vec3 p=position;
        p.z+=uv.x*(.03+.015*sin(uv.x*7.-time*1.4));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      uniform float growth;
      varying vec2 vUv;
      void main(){
        vec4 c=texture2D(art,vUv);
        gl_FragColor=vec4(c.rgb,c.a*smoothstep(0.,.08,growth-vUv.x));
        #include <colorspace_fragment>
      }`
  });
  const ribbon=new THREE.PlaneGeometry(.41,.1025,32,1);
  ribbon.translate(.205,.022,0);
  for(const x of [-1,1]) for(const y of [-1,1]){
    for(const vertical of [false,true]){
      const scroll=new THREE.Mesh(ribbon,material);
      scroll.position.set(x*.43,y*.429,.009);
      scroll.rotation.z=vertical ? Math.PI/2 : 0;
      scroll.scale.set(vertical ? -y : -x,vertical ? -x : y,1);
      scroll.renderOrder=1;
      parent.add(scroll);
    }
  }
  return t=>{
    material.uniforms.time.value=t;
    material.uniforms.growth.value=1.1*rise(t,2.15,3.6);
  };
}

function glints(parent) {
  const positions=new THREE.BufferAttribute(new Float32Array(96*3),3);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',positions);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{intensity:{value:0}},
    vertexShader:`
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=2.+5.*abs(sin(position.x*61.+position.y*40.));
      }`,
    fragmentShader:`
      uniform float intensity;
      void main(){
        vec2 d=abs(gl_PointCoord-.5);
        float star=max(0.,1.-2.*length(d)-36.*d.x*d.y);
        gl_FragColor=vec4(1.,.87,.48,star*intensity);
      }`
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=9;
  parent.add(points);
  return t=>{
    material.uniforms.intensity.value=.59*rise(t,4,2);
    for(let i=0;i<positions.count;i++){
      const a=i*2.39996+t*.019;
      const r=.44/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
      const h=(i*.41421356+t*.09)%1;
      positions.setXYZ(i,r*Math.cos(a)*(1-h*.21),r*Math.sin(a)*(1-h*.21),.006+h*.19);
    }
    positions.needsUpdate=true;
  };
}

export async function createLetter(parent) {
  const loader=new THREE.TextureLoader();
  const [ink,art,room]=await Promise.all(['letter-ink.png','ela-thali.webp','nalukettu-dusk.webp'].map(name=>loader.loadAsync('assets/'+name)));
  const foil=gilding(parent,ink);
  const courtyard=makeCourtyard(parent,ink,room);
  const flowers=garden(parent),scrolls=tendrils(parent),stars=glints(parent);
  // Keep the centre jewellery and bloom at the same shallow relief in AR.
  // Scale depth only so the artwork retains its printed footprint.
  const relief=new THREE.Object3D();
  parent.add(relief);
  const pendant=makeThali(parent,art,relief);
  const key=new THREE.DirectionalLight(0xfff3db,2.6);
  key.position.set(-1,2,3);
  const rim=new THREE.DirectionalLight(0xffe1b9,1.8);
  rim.position.set(2,-1,1);
  parent.add(new THREE.AmbientLight(0xfff4e7,1.25),key,rim,key.target,rim.target);
  return {inkImage:ink.image,update(t,angle,preview,view,frame,projection){
    relief.scale.z=preview ? 1 : .085;
    courtyard(t,frame,projection);
    foil.time.value=t;
    foil.preview.value=preview;
    foil.angle.value=angle;
    flowers(t);
    scrolls(t);
    stars(t);
    pendant(t+3.55,view);
  }};
}
