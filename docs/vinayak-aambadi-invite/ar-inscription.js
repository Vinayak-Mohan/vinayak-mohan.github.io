import {traceSurface} from './ar-trace.js?v=relief5';
import * as T from 'three';

const ease=(t,start,duration)=>T.MathUtils.smootherstep(t,start,start+duration);


// Centre on the actual glyph bounds, including flourishes and descenders.
function label(text,font,weight=0){
  const canvas=document.createElement('canvas');
  canvas.width=1024;
  canvas.height=512;
  const ctx=canvas.getContext('2d');
  ctx.font=font;
  const m=ctx.measureText(text);
  const w=m.actualBoundingBoxRight+m.actualBoundingBoxLeft;
  const h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
  const scale=Math.min(956/w,470/h);
  ctx.translate(512,256);
  ctx.scale(scale,scale);
  const x=m.actualBoundingBoxLeft-w/2;
  const y=m.actualBoundingBoxAscent-h/2;
  ctx.fillStyle=ctx.strokeStyle='white';
  ctx.lineWidth=weight;
  ctx.lineJoin='round';
  if(weight)ctx.strokeText(text,x,y);
  ctx.fillText(text,x,y);
  return canvas;
}

// The three hinges follow the baselines of the actual invitation artwork.
function blessing(root,foil){
  // Carry the reflected light from the lower tip to the ripple on the paper.
  const reflection=new T.Mesh(new T.PlaneGeometry(.105,.21),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{intensity:{value:0}},
    vertexShader:`
      varying vec2 p;
      void main(){
        p=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float intensity;
      void main(){
        float glow=exp(-19.*length(p*vec2(1.,1.8)));
        float tail=exp(-abs(p.x)*94.-abs(p.y)*8.);
        gl_FragColor=vec4(1.,.73,.28,intensity*(glow+tail));
      }`
  }));
  reflection.rotation.x=1.3;
  reflection.renderOrder=8;
  root.add(reflection);
  const gilded=new T.ShaderMaterial({
    uniforms:{time:foil.time,trace:foil.trace},
    vertexShader:`
      uniform float time;
      varying vec2 at;
      varying vec3 n,eye;
      varying float thickness;
      void main(){
        at=uv;
        vec3 p=position;
        thickness=abs(p.z)/.0023;
        float wave=smoothstep(8.8,10.67,time)-smoothstep(10.67,12.32,time);
        float curl=clamp((at.x-.5)*2.+10.3-time,-.5,.5);
        p.z+=wave*.012*(.5+.5*cos(curl*6.283));
        p.z*=mix(.05,1.,smoothstep(8.05,10.75,time));
        vec4 view=modelViewMatrix*vec4(p,1.);
        n=normalMatrix*normal;
        eye=-view.xyz;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform float time;
      uniform sampler2D trace;
      varying vec2 at;
      varying vec3 n,eye;
      varying float thickness;
      void main(){
        vec2 pixel=vec2(at.x,1.-at.y)*vec2(1280.,1262.);
        float path=texture2D(trace,(pixel-vec2(320.,170.))/vec2(640.,480.)).r;
        float start=pixel.y<535.?8.16+path*.94:pixel.y<570.?9.03+path*.32:9.28+path*1.43;
        float age=time-start;
        vec3 normalDir=normalize(n);
        vec3 reflected=reflect(-normalize(eye),normalDir);
        float rim=1.-smoothstep(.16,.87,thickness);
        float light=clamp(.44+.22*reflected.y+.31*sin(92.*at.y+reflected.x*3.)+.18*rim,0.,1.);
        float glint=pow(max(0.,cos(at.x*16.+reflected.x*.24-time*1.55)),22.);
        vec3 gold=mix(vec3(.48,.183,.016),vec3(1.,.81,.295),light);
        vec3 enamel=vec3(.43,.015,.057);
        vec3 metal=mix(gold,enamel,.73*smoothstep(.57,.98,thickness));
        metal=mix(metal,vec3(1.,.945,.65),.69*glint+.25*rim);
        float hot=1.-smoothstep(.0,.19,abs(age-.08));
        vec3 c=mix(enamel,metal,smoothstep(-.08,.22,age));
        gl_FragColor=vec4(mix(c,vec3(1.,.9,.51),hot),1.);
      }`
  });
  const lines=[
    [539,450,201,84,9.15],
    [608,538,64,34,9.88],
    [333,570,616,70,10.61]
  ].map(([x,y,w,h,start])=>{
    const geometry=traceSurface(foil.ink.value.image,[x,y,w,h],w,h,(u,v,d)=>[
      (x+w*u-640)/1280,(1-v)*h/1280,0,.0023*(1-Math.exp(-d*.58))
    ]);
    const mesh=new T.Mesh(geometry,gilded);
    root.add(mesh);
    return {mesh,start,baseline:(631-y-h)/1280};
  });
  return t=>{
    const travel=ease(t,7.46,.64);
    reflection.visible=t>7.46&&t<8.12;
    reflection.position.set(0,.33-.044*travel,.289-.284*travel);
    reflection.material.uniforms.intensity.value=Math.sin(Math.PI*travel);
    for(const {mesh,start,baseline} of lines){
      const rise=ease(t,start,1.62);
      const pitch=55*Math.PI/180*rise;
      mesh.rotation.x=pitch;
      const height=baseline+.007;
      mesh.position.set(0,baseline+rise*(height*.574-.084-baseline),.0006+rise*(.032+height*.819));
    }
  };
}


function line(root,clock,canvas,width,y,z,start){
  const group=new T.Group();
  root.add(group);
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=4;
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{opacity:{value:1},ink:{value:map},clock,start:{value:start}},
    vertexShader:`
      varying vec2 tex;
      void main(){
        tex=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 tex;
      uniform float clock,start,opacity;
      
      uniform sampler2D ink;
      void main(){
        float x=abs(tex.x-.5);
        float age=clock-start-x*.76;
        float show=smoothstep(-.12,.24,age);
        vec2 d=vec2(.003,.006);
        float core=texture2D(ink,tex).a;
        float edge=texture2D(ink,tex+vec2(0.,d.y)).a;
        float shade=texture2D(ink,tex+vec2(-d.x,d.y*2.)).a;
        float shine=1.-smoothstep(.01,.36,abs(age-.06));
        float pass=1.-smoothstep(0.,.09,abs(tex.x-(clock-14.3)*.56+tex.y*.15));
        vec3 burgundy=mix(vec3(.31,.018,.085),vec3(.62,.055,.14),tex.y);
        vec3 gold=vec3(.96,.64,.19);
        vec3 color=mix(gold,burgundy,core);
        color=mix(color,vec3(1.,.85,.42),shine+.46*pass);
        float alpha=max(core,edge*.26);
        gl_FragColor=vec4(mix(vec3(.35,.13,.02),color,alpha),opacity*show*max(alpha,shade*.23));
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(width,width*.5),material);
  mesh.renderOrder=7;
  group.add(mesh);

  group.position.set(0,y,z);
  return t=>{
    group.visible=t>start;
    group.rotation.x=.25+.28*ease(t,start,1.1);
  };
}

export function inscription(root,foil){
  const clock={value:0};
  const write=blessing(root,foil);
  const date=line(root,clock,label('11 February 2027','600 132px "Bodoni Moda",serif',1),.28,-.127,.029,11.94);
  const time=line(root,clock,label('MUHURTHAM   ·   9:50 – 10:20 AM','600 94px "DM Sans",sans-serif'),.36,-.176,.022,12.73);
  return t=>{
    clock.value=t;
    write(t);
    date(t);
    time(t);
  };
}
