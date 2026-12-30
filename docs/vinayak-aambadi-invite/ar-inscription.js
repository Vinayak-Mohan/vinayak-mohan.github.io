import * as T from 'three';
import {traceSurface} from './ar-trace.js?v=relief5';

const ease=(time,start,duration)=>T.MathUtils.smootherstep(time,start,start+duration);
const mix=T.MathUtils.lerp;

// Trace the actual calligraphy. Stagger the lift across the strokes, keeping
// the first and last positions in the same coordinates as the printed ink.
function script(parent,image,box,start,finish,width){
  const [left,top,w,h]=box;
  const geometry=traceSurface(image,box,w,h,(u,v,d)=>[
    (u-.5)*w/1280,(.5-v)*h/1280,0,.003*(1-Math.exp(-d*.65))
  ]);
  const origin=new T.Vector3((left+w/2-640)/1280,(631-top-h/2)/1280,.003);
  const target=new T.Vector3(0,...finish);
  const material=new T.ShaderMaterial({
    transparent:true,
    uniforms:{age:{value:0},exit:{value:0},origin:{value:origin},target:{value:target},
      zoom:{value:width*1280/w},span:{value:w/1280}},
    vertexShader:`
      uniform float age,exit,zoom,span;
      uniform vec3 origin,target;
      varying float foil,progress,alpha;
      void main(){
        float u=position.x/span+.5;
        float elapsed=age-.30*u;
        float f=smoothstep(0.,1.54,elapsed)*(1.-exit);
        float pitch=.77*f;
        mat2 turn=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
        vec3 p=position*mix(1.,zoom,f);
        p.yz=turn*p.yz;
        p+=mix(origin,target,f);
        p.z+=.022*sin(3.14159*f);
        vec3 n=normal;
        n.yz=turn*n.yz;
        float reflection=dot(normalize(normalMatrix*n),normalize(vec3(-.4,.6,.8)));
        foil=1.-smoothstep(.0006,.0025,position.z);
        progress=pow(max(0.,cos(5.*u-age*2.6)),18.)*.42+max(0.,reflection)*.13;
        alpha=smoothstep(-.15,.15,elapsed)*(1.-smoothstep(.74,1.,exit));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying float foil,progress,alpha;
      void main(){
        if(alpha<.01)discard;
        vec3 enamel=vec3(.44,.012,.079)+vec3(.46,.18,.08)*progress;
        gl_FragColor=vec4(mix(enamel,vec3(.96,.66,.22)+progress,foil),alpha);
      }`
  });
  const letters=new T.Mesh(geometry,material);
  letters.frustumCulled=false;
  letters.renderOrder=6;
  parent.add(letters);
  // A few highlights peel away along the stroke as the name lifts.
  const dust=new T.BufferGeometry();
  const positions=geometry.getAttribute('position');
  const seeds=[];
  for(let i=0;i<32;i++){
    const k=Math.floor((i+.5)*positions.count/32);
    seeds.push(positions.getX(k),positions.getY(k),i);
  }
  dust.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  const glints=new T.Points(dust,new T.ShaderMaterial({
    uniforms:material.uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float age,span,zoom;
      uniform vec3 origin,target;
      varying float light;
      void main(){
        float id=position.z;
        float f=clamp((age-.3*(position.x/span+.5)-.21*sin(id*3.7))/1.9,0.,1.);
        float lift=smoothstep(0.,1.,f);
        vec3 p=mix(origin,target,lift);
        p.xy+=position.xy*mix(1.,zoom,lift);
        light=sin(f*3.14159);
        p+=light*vec3(.037*cos(id),.028*sin(id*2.),.03+.055*fract(id*.618));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=light*(4.+5.*fract(id*.38));
      }`,
    fragmentShader:`
      varying float light;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        float star=max(0.,1.-2.*length(p)-28.*p.x*p.y);
        gl_FragColor=vec4(1.,.76,.23,star*light);
      }`
  }));
  glints.frustumCulled=false;
  glints.renderOrder=8;
  parent.add(glints);
  return time=>{
    glints.visible=time>start && time<start+2.45;
    letters.visible=time>start-.15 && time<21.7;
    material.uniforms.age.value=time-start;
    material.uniforms.exit.value=ease(time,19.9,1.8);
  };
}

function plaque(parent,width,height,paint){
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=Math.round(1024*height/width);
  const ctx=canvas.getContext('2d');
  ctx.translate(512,canvas.height/2);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  paint(ctx);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide});
  const mesh=new T.Mesh(new T.PlaneGeometry(width,height),material);
  mesh.renderOrder=7;
  parent.add(mesh);
  return mesh;
}

function lettering(ctx,text,font){
  ctx.font=font;
  ctx.lineJoin='round';
  ctx.lineWidth=10;
  ctx.strokeStyle='#fff0d4';
  ctx.strokeText(text,0,0,975);
  ctx.fillStyle='#660d23';
  ctx.strokeStyle=ctx.fillStyle;
  ctx.lineWidth=1.6;
  ctx.strokeText(text,0,0,975);
  ctx.fillText(text,0,0,975);
}

export function inscription(parent,image){
  const groom=script(parent,image,[540,455,198,82],7.03,[.145,.175],.268);
  const bride=script(parent,image,[450,570,235,69],7.85,[.052,.086],.33);
  const amp=plaque(parent,.19,.056,ctx=>{
    ctx.fillStyle='#b87b26';
    for(const x of [-462,143])ctx.fillRect(x,-3,319,6);
    lettering(ctx,'&','italic 600 250px "Cormorant Garamond",serif');
  });
  const date=plaque(parent,.45,.073,ctx=>lettering(ctx,'11 FEBRUARY 2027','bold 100px Georgia,serif'));
  const timing=plaque(parent,.51,.058,ctx=>lettering(ctx,'MUHURTHAM  ·  9:50 – 10:20 AM','600 64px "DM Sans",sans-serif'));
  const calendar=plaque(parent,.086,.09,ctx=>{
    ctx.fillStyle='#80142d';
    ctx.beginPath();
    ctx.roundRect(-380,-384,760,780,60);
    ctx.fill();
    ctx.fillStyle='#ffdf94';
    ctx.fillRect(-380,-204,760,16);
    ctx.font='bold 176px serif';
    ctx.fillText('FEB',0,-280);
    ctx.fillStyle='#fff6df';
    ctx.font='bold 592px serif';
    ctx.fillText('11',0,138);
  });
  amp.position.set(0,.102,.13);
  date.position.set(0,-.019,.035);
  timing.position.set(0,-.076,.021);
  function reveal(mesh,t,start,duration){
    const f=ease(t,start,duration);
    mesh.visible=f>0 && t<20.7;
    mesh.material.opacity=f*(1-ease(t,19.7,1));
    mesh.rotation.x=.72*f;
    mesh.scale.setScalar(.78+.22*f);
  }
  return t=>{
    groom(t);
    bride(t);
    reveal(amp,t,9.26,.84);
    amp.scale.x*=ease(t,9.26,.84);
    const travel=ease(t,10.1,1.52);
    calendar.visible=t>10 && t<12.14;
    calendar.material.opacity=ease(t,10,.24)*(1-ease(t,11.55,.58));
    calendar.position.set(mix(-.215,0,travel),mix(-.123,-.019,travel),.004+.03*travel+.076*Math.sin(Math.PI*travel));
    const flip=Math.PI*ease(t,10.47,1.04);
    calendar.rotation.x=.72*travel+flip;

    calendar.scale.setScalar(1+.44*Math.sin(Math.PI*travel));
    if(flip>Math.PI/2)calendar.scale.y*=-1;
    reveal(date,t,11.68,.88);
    reveal(timing,t,12.53,.96);
  };
}





