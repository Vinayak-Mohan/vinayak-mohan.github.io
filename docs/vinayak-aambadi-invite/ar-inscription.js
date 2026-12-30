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

// Use the same ink mask for the gold trail's destinations and the final
// calligraphy. Each mote lands on a stroke just ahead of the enamel reveal.
function stardust(group,canvas,width,start,side,clock){
  const pixels=canvas.getContext('2d').getImageData(0,0,1024,512).data;
  const points=[];
  for(let x=20;x<1004;x+=1){
    const rows=[];
    for(let y=0;y<512;y+=3)if(pixels[(y*1024+x)*4+3]>100)rows.push(y);
    if(!rows.length)continue;
    const y=rows[(x*137)%rows.length];
    points.push((x/1024-.5)*width,(.5-y/512)*width*.5,x/1024);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{clock,start:{value:start},side:{value:side},source:{value:new T.Vector3()}},
    vertexShader:`
      uniform float clock,start,side;
      uniform vec3 source;
      varying float light;
      varying float seed;
      void main(){
        seed=fract(position.z*197.43);
        float u=position.z;
        float age=clock-start-u*1.36;
        float f=smoothstep(-1.16,0.,age+.065*seed);
        vec3 end=vec3(position.x,position.y*smoothstep(.75,1.,f),.003);
        vec3 a=source+vec3(side*.31,-.05,.09);
        vec3 b=side>0.?vec3(.36,-.055,.12):end+vec3(-.21,-.105,.12);
        float g=1.-f;
        vec3 p=g*g*g*source+3.*g*g*f*a+3.*g*f*f*b+f*f*f*end;
        float spread=sin(3.14159*f)*(.001+.015*pow(seed,4.));
        float spin=12.*f+seed*31.;
        p+=spread*vec3(cos(spin),sin(spin),cos(spin*.67));
        light=smoothstep(-1.17,-.95,age)*(1.-smoothstep(-.07,.38,age));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=light*(3.+seed*5.+step(.987,seed)*16.);
      }`,
    fragmentShader:`
      varying float light;
      varying float seed;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        float halo=exp(-10.*dot(p,p));
        float star=max(0.,1.-2.*length(p)-28.*p.x*p.y);
        gl_FragColor=vec4(mix(vec3(.9,.51,.08),vec3(1.,.99,.8),star),
          light*(.38*halo+.84*star)*(.48+.52*seed));
      }`
  });
  const trail=new T.Points(geo,material);
  trail.renderOrder=10;
  trail.frustumCulled=false;
  group.add(trail);
  return t=>{
    trail.visible=t>start-1.2 && t<start+1.8;
    if(trail.visible){
      material.uniforms.source.value.set(0,.399,.193)
        .sub(group.position).applyAxisAngle(axis,-group.rotation.x);
    }
  };
}
const axis=new T.Vector3(1,0,0);

function line(root,clock,canvas,width,y,z,start,side=0){
  const group=new T.Group();
  root.add(group);
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=4;
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{ink:{value:map},clock,start:{value:start},script:{value:side!==0}},
    vertexShader:`
      varying vec2 tex;
      void main(){
        tex=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 tex;
      uniform float clock,start;
      uniform bool script;
      uniform sampler2D ink;
      void main(){
        float x=script?tex.x:abs(tex.x-.5);
        float age=clock-start-x*(script?1.36:.76);
        float show=smoothstep(-.12,.24,age)*(1.-smoothstep(19.6,20.85,clock+x*.48));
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
        float alpha=max(core,edge*(script ? .85 : .26));
        gl_FragColor=vec4(mix(vec3(.35,.13,.02),color,alpha),show*max(alpha,shade*.23));
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(width,width*.5),material);
  mesh.renderOrder=7;
  group.add(mesh);
  const trail=side?stardust(group,canvas,width,start,side,clock):null;
  return t=>{
    group.visible=t>start-1.2 && t<20.9;
    const raised=ease(t,start-.24,1.57)*(1-ease(t,19.65,1.41));
    group.position.set(0,y-.026*(1-raised),z-.024*(1-raised));
    group.rotation.x=.46+.26*raised;
    if(trail)trail(t);
  };
}

export function inscription(root){
  const clock={value:0};
  const script='200px "Great Vibes", "Cormorant Garamond", serif';
  const amp=label('&','italic 600 200px "Cormorant Garamond",serif',2);
  const ctx=amp.getContext('2d');
  ctx.resetTransform();
  ctx.fillStyle='#fff';
  ctx.fillRect(15,253,270,6);
  ctx.fillRect(739,253,270,6);
  const updates=[
    line(root,clock,label('Vinayak',script,3),.286,.151,.15,8.03,-1),
    line(root,clock,label('Aambadi',script,3),.342,.052,.077,9.29,1),
    line(root,clock,amp,.08,.091,.111,9.51),
    line(root,clock,label('11 February 2027','600 132px "Bodoni Moda",serif',1),.366,-.036,.034,11.27),
    line(root,clock,label('MUHURTHAM   ·   9:50 – 10:20 AM','600 94px "DM Sans",sans-serif'),.48,-.085,.024,12.02)
  ];
  return t=>{
    clock.value=t;
    for(const update of updates)update(t);
  };
}




