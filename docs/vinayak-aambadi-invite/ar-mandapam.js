import * as T from 'three';
import {foliage} from './ar-flora.js?v=temple3';
import {traceSurface} from './ar-trace.js?v=relief5';
const {sin,cos,PI}=Math;
const V=(...v)=>new T.Vector3(...v),tau=2*PI;
const X=.406,Y=.396,H=.535;
const hearthScale=.78;
const hearthY=-.374;
const smooth=(t,a,b)=>T.MathUtils.smootherstep(t,a,b);

// Pixel coordinates refer to the two full-resolution artwork sheets.
// Wrap the turned parts all the way around their axes, keeping the
// photographed vertical highlight on the front and a moving rim on tilt.
function turned(map,centre,top,bottom,height,radius,profile,sides=40){
  const pos=[],tex=[],index=[];
  profile.forEach(([y,r],i)=>{
    for(let j=0;j<=sides;j++){
      const a=tau*j/sides, x=sin(a),z=(bottom-y)/(bottom-top);
      const R=radius*r;
      pos.push(R*x,-R*cos(a),z*height);
      tex.push((centre+x*r*.88)/map.image.width,1-y/map.image.height);
      const k=i*(sides+1)+j;
      if(i*j)index.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  g.setIndex(index);g.computeVertexNormals();return g;
}

// Map the carved fronts and the top rim separately, avoiding stretched
// metal on the corners of the altar when seen from above.
function casket(map,w,d,h,face,cap=face){
  const g=new T.BoxGeometry(w,d,h),{uv}=g.attributes;
  for(let i=0;i<uv.count;i++){
    const [x,y,width,height]=(i>=16?cap:face);
    const u=i>=16?uv.getX(i):uv.getY(i),v=i>=16?uv.getY(i):1-uv.getX(i);
    const side=i>>2;
    const a=side>=4?u:side===0?1-u:side===1?u:uv.getX(i);
    const b=side>=4?v:side===0?v:side===1?1-v:side===2?1-uv.getY(i):uv.getY(i);
    uv.setXY(i,(x+a*width)/map.image.width,1-(y+(1-b)*height)/map.image.height);
  }
  return g;
}

function finish(map,time,cut,front=false,firelit=false){
  return new T.ShaderMaterial({
    uniforms:{map:{value:map},time,cut,firelit:{value:firelit?1:0},front:{value:front?1:0}},side:T.DoubleSide,
    vertexShader:`
      varying vec2 st;
      varying vec3 norm,eye;
      void main(){
        st=uv;
        norm=normalMatrix*normal;
        vec4 p=modelViewMatrix*vec4(position,1.);

        eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 norm,eye;
      uniform float time,cut,front,firelit;
      uniform sampler2D map;
      void main(){
        vec4 paint=texture2D(map,st);
        if(paint.a<.29)discard;
        vec3 n=normalize(norm),v=normalize(eye);
        float dotLight=dot(n,normalize(vec3(-.38,.54,.76)));
        float sheen=pow(max(0.,dot(reflect(-v,n),normalize(vec3(.32,.6,.72)))),22.);
        float gold=smoothstep(.08,.31,paint.r-paint.b)*smoothstep(.26,.7,paint.g);
        float glint=pow(max(0.,cos(st.x*11.+st.y*3.-time*1.26)),40.);
        vec3 c=paint.rgb*(.945+.14*dotLight)+gold*(sheen*.41+glint*.145)*vec3(1.,.79,.41);
        float flicker=.8+.13*sin(time*9.)+.07*sin(time*17.3);
        c+=firelit*vec3(.32,.105,.015)*flicker*smoothstep(6.,6.7,time);
        gl_FragColor=vec4(c,1.-front*cut);
      }`,
    transparent:front,depthWrite:!front
  });
}
function structure(root,metal,flowers,time,cut){
  const gold=finish(metal,time,cut),flora=finish(flowers,time,cut);
  const near=finish(flowers,time,cut,true);
  near.forceSinglePass=true;
  const updates=[];
  function mesh(parent,geo,material,x=0,y=0,z=0){
    const m=new T.Mesh(geo,material);
    m.position.set(x,y,z);parent.add(m);return m;
  }
  function group(x,y,z,start,end,hang=false){
    const g=new T.Group();g.position.set(x,y,z);root.add(g);
    updates.push(t=>{
      const k=smooth(t,start,end);
      g.visible=k>0;
      g.scale.set(hang?1:.56+.44*k,hang?1:.56+.44*k,k);
    });
    return g;
  }
  const shaft=turned(metal,185,171,873,H-.048,.000856,[
    [872,0],[870,68],[858,76],[848,74],[841,70],[819,64],[804,53],[795,43],[790,49],[778,42],[761,37],[746,34],[730,33],[724,39],[706,40],[690,34],[679,37],[663,39],[645,32],[632,29],[590,24],[579,28],[568,27],[559,34],[550,32],[539,30],[526,34],[513,35],[501,31],[487,25],[479,31],[459,30],[443,25],[398,22],[390,29],[381,31],[370,26],[361,33],[348,38],[335,36],[325,27],[310,34],[297,30],[284,23],[269,22],[255,28],[246,34],[230,38],[217,35],[209,33],[198,41],[182,35],[172,39],[171,0]
  ]);
  const finial=turned(metal,185,6,97,.108,.00091,[[96,0],[95,43],[84,39],[79,32],[70,17],[64,24],[56,28],[49,26],[41,15],[36,9],[31,13],[23,12],[16,7],[7,0]]);
  const head=casket(metal,.088,.086,.085,[142,97,86,71],[155,73,60,18]);
  const curtain=traceSurface(metal.image,[363,5,181,875],22,112,(u,v,d)=>[
    .096*(u-.5)+.012*sin(v*6),-.737*H*v,.01*sin(v*7),.024*(1-Math.exp(-d*.4))]);
  for(const s of [-1,1])for(const e of [-1,1]){
    const x=X*s,y=Y*e,start=1+.16*s-.31*e;
    const pillar=group(x,y,0,start,start+1.94);
    mesh(pillar,shaft,gold);
    mesh(pillar,head,gold,0,0,H-.007);
    mesh(pillar,finial,gold,0,0,H+.035);
    const cascade=group(x-.062*s,y-.003,H-.024,3.69-.14*e,5.72-.13*e,true);
    const spray=mesh(cascade,curtain,gold);
    spray.rotation.x=PI/2;spray.scale.x=-s;
    const back=mesh(cascade,curtain,gold,-s*.024,.029,-.004);
    back.rotation.set(PI/2-.04,.33*s,.047*s);back.scale.set(.56,.72,.72);
    updates.push(t=>cascade.rotation.y=.014*sin(1.62*t+s+.62*e));
  }

  // A solid rail with sculpted botanical relief rolling over its top edge.
  const rail=casket(flowers,.803,.055,.036,[72,207,2029,74],[86,215,2002,55]);
  const bed=traceSurface(flowers.image,[7,0,2157,298],178,28,(u,v,d)=>{
    const blossom=Math.max(0,.68-v);
    return [.81*(u-.5),.129*(.817-v),.028-.087*blossom*blossom,
      (.004+.032*blossom)*(1-Math.exp(-d*.61))];
  });
  // Roll a separate layer of buds over the top to close the shoulder
  // of the relief without repeating the carved face above the flowers.
  const buds=traceSurface(flowers.image,[16,5,2136,185],148,18,(u,v,d)=>[
    .802*(u-.5),.074*(.5-v),0,.021*(1-Math.exp(-d*.51))]);
  for(let j=0;j<4;j++){
    const a=j*PI/2;
    const beam=new T.Group();
    beam.position.set(X*sin(a),-Y*cos(a),H);beam.rotation.z=j===2?0:a;
    root.add(beam);
    const mat=j===0?near:flora;
    // The rails extend inward from their capitals without floating in space.
    const halves=[-1,1].map(sign=>{
      const bar=mesh(beam,rail,mat);
      bar.scale.x=.5;
      return {bar,sign};
    });
    const petals=mesh(beam,bed,mat);
    petals.rotation.x=PI/2;
    const top=mesh(beam,buds,mat,0,.006,.043);
    top.rotation.x=-.16;top.scale.set(.985,.94,.82);
    updates.push(t=>{
      const start=j===2?2.81:3.41;
      const k=smooth(t,start,start+.87);
      beam.visible=k>0 && (j!==0||cut.value<.999);
      beam.scale.x=j%2?Y/X:1;
      const f=smooth(t,start+.84,start+1.64);
      for(const {bar,sign} of halves){
        bar.scale.set(.5*k,1,.45+.55*k);
        bar.position.x=sign*.4015*(1-.5*k);
      }
      petals.scale.y=f;petals.visible=top.visible=f>0;top.scale.z=.8*f;
      top.position.z=(j%2?.063:.046)*f;top.scale.y=(j%2?1.14:.72)*f;
    });
  }
  const swags=traceSurface(flowers.image,[190,301,1791,399],185,48,(u,v,d)=>{
    const hang=.174*H*(v-.125);
    return [.703*(u-.5),-hang,.008*sin(u*4*PI)+.06*hang,.016*(1-Math.exp(-d*.51))];
  });
  const festoon=mesh(root,swags,near,0,-Y-.027,H-.029);festoon.rotation.x=PI/2;
  festoon.renderOrder=4;
  updates.push(t=>{
    const k=smooth(t,4.54,5.97);
    festoon.visible=k>0&&cut.value<.999;
    festoon.scale.y=k;festoon.rotation.x=PI/2+.045*sin(2.12*t);
  });
  const lamp=turned(metal,739,273,859,.198,.000344,[
    [857,0],[852,94],[842,109],[824,113],[806,117],[793,111],[783,92],[766,78],[749,57],[731,46],[706,32],[698,40],[684,32],[663,40],[634,36],[586,24],[573,32],[558,31],[544,25],[525,21],[515,26],[503,60],[484,86],[458,99],[449,104],[442,98],[447,85],[462,61],[463,28],[443,17],[418,24],[408,20],[394,28],[378,26],[358,17],[325,11],[309,16],[296,9],[274,0]
  ]);
  for(const s of [-1,1]){
    const stand=group(s*.292,-.318,0,4.61+s*.13,5.54+s*.13);
    mesh(stand,lamp,gold);
  }
  const altar=group(0,hearthY,0,4.67,5.96);
  updates.push(()=>altar.scale.multiplyScalar(hearthScale));
  const litMetal=finish(metal,time,cut,false,true);
  const tier=(w,d,h,z,rect,top)=>mesh(altar,casket(metal,w,d,h,rect,top),gold,0,0,z);
  tier(.312,.205,.033,.019,[942,743,751,86],[1040,720,516,23]);
  tier(.284,.187,.039,.054,[989,635,652,84],[1036,611,555,12]);
  tier(.252,.164,.009,.074,[1049,602,526,24],[1138,425,356,128]);
  const lip=casket(metal,.255,.022,.032,[1092,581,461,18],[1123,561,387,17]);
  const sideRail=casket(metal,.023,.145,.032,[1092,581,461,18],[1084,441,24,40]);
  for(const s of [-1,1]){
    mesh(altar,lip,litMetal,0,.075*s,.092);
    mesh(altar,sideRail,litMetal,s*.116,0,.092);
    for(const d of [-1,1]){
      const rosette=casket(metal,.038,.034,.018,[1049,580,55,18],[1027,547,75,35]);
      mesh(altar,rosette,gold,s*.115,d*.075,.105);
    }
  }
  return t=>{for(const step of updates)step(t)};
}

function fire(root,time){
  // Camera-facing tongues share a base with the logs or wick. Shape and
  // luminance evolve continuously at separate frequencies for each flame.
  const rows=[
    [-.034,-.333,.070,.092,.083,6.12],
    [ .035,-.345,.071,.087,.082,6.21],
    [ .002,-.358,.070,.108,.108,6.04]
  ];
  for(const row of rows){
    row[1]=hearthY+(row[1]+.333)*hearthScale;
    for(const i of [0,2,3,4])row[i]*=hearthScale;
  }
  for(const x of [-.292,.292])for(const s of [-1,1])rows.push([x+s*.034,-.328,.14,.023,.059,5.51+x*.59+s*.05]);
  const g=new T.PlaneGeometry(1,1);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{time},
    vertexShader:`
      uniform float time;
      attribute vec3 flame;
      varying vec2 tex;
      varying float seed;
      void main(){
        seed=flame.z; tex=uv;
        float f=smoothstep(seed,seed+.67,time);
        vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float scale=length(modelViewMatrix[0].xyz);
        vec3 up=normalize(modelViewMatrix[2].xyz);
        vec3 vertical=normalize(up+vec3(0.,.42,0.));
        // Keep the lower edge in the hearth plane even at grazing angles.
        vec3 right=normalize(cross(up,vec3(0.,0.,1.))+vec3(.00001,0.,0.));
        p.xyz+=scale*f*(right*position.x*flame.x*1.65+vertical*uv.y*flame.y*1.27);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float seed;
      uniform float time;

      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec2 p=vec2((tex.x-.5)*1.65,tex.y*1.27);
        float t=time+seed*79.;
        float y=p.y;
        float heat;
        float halo;
        if(seed>6.){
          // Advect fuel upwards. Smaller eddies break away at the tips.
          float gust=noise(vec2(t*1.7,seed*13.))-.5;
          float bend=noise(vec2(y*3.-t*3.,t*.8))-.5;
          p.x-=y*(.25*bend+.28*gust);
          vec2 flow=vec2(5.*p.x+seed*31.,y*3.-t*4.6);
          float curl=noise(flow*.73)-.5;
          flow.x+=curl*(1.+2.*y);
          float fuel=.58*noise(flow)+.29*noise(flow*2.14)+.13*noise(flow*4.3);
          float distanceToCore=abs(p.x+.11*curl);
          heat=1.-y*.97-distanceToCore*1.88+(fuel-.51)*(.72+.76*y)+.10*gust;
          heat-=smoothstep(.92,1.26,y);
          halo=.38*exp(-7.*p.x*p.x-3.8*y)*(1.+gust*.36);
        }else{
          // A wick sustains a narrow flame with a nearly still base.
          y/=1.+.05*sin(6.*t)+.035*sin(11.3*t);
          p.x+=y*y*(.11*sin(3.7*t)+.062*sin(7.3*t));
          float radius=.29*sqrt(max(0.,1.-y))*(.58+.42*smoothstep(0.,.26,y));
          heat=1.-abs(p.x)/(radius+.01)-.83*y;
          halo=.29*exp(-8.*p.x*p.x-3.2*y);
        }
        vec3 color=mix(vec3(1.,.27,.018),vec3(1.,.68,.065),smoothstep(.02,.34,heat));
        color=mix(color,vec3(1.,.99,.83),smoothstep(.29,.74,heat));
        float opacity=smoothstep(-.055,.33,heat);
        // Fade into the logs at uneven heights instead of a horizontal seam.
        float root=seed>6.?smoothstep(.13,.38,y+.12*noise(vec2(p.x*12.,seed*21.))):smoothstep(0.,.045,y);
        float edge=(1.-smoothstep(.65,.82,abs(p.x)))*(1.-smoothstep(1.,1.24,y));
        gl_FragColor=vec4(color,min(1.,opacity+halo)*edge*root);
      }`});
  m.forceSinglePass=true;
  const mesh=new T.InstancedMesh(g,m,rows.length);
  g.setAttribute('flame',new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(a=>a.slice(3))),3));
  rows.forEach(([x,y,z],i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z)));
  mesh.frustumCulled=false;mesh.renderOrder=10;root.add(mesh);
  const sparks=new T.BufferGeometry();
  sparks.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:59},(_,i)=>[sin(i*31),cos(i*17),i]).flat(),3));
  const drift=new T.Points(sparks,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{time},
    vertexShader:`
      uniform float time;
      varying float a;
      void main(){
        float i=position.z;
        float u=fract(time*(.62+.25*abs(position.x))+i*.618);
        a=smoothstep(6.2,6.8,time)*sin(u*3.14159)*smoothstep(.12,.8,sin(i*51.+floor(time*(.62+.25*abs(position.x))+i*.618)*43.));
        vec3 p=vec3(position.x*(.033+.045*u)+.009*sin(i+u*10.),${hearthY}-.007+.029*position.y,.092+.103*u);
        if(i>=26.){
          float q=fract(time*.115+i*.637);
          p=vec3(.46*position.x+.032*sin(time+i),.29*position.y,.19+.8*q);
          a=smoothstep(.4,2.7,time)*sin(q*3.14159)*(.43+.3*sin(time*2.5+i));
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=1.+(i<26.?2.8:6.)*a;
      }`,
    fragmentShader:`
      varying float a;
      void main(){gl_FragColor=vec4(1.,.52,.06,a*(1.-smoothstep(.08,.5,length(gl_PointCoord-.5))));}`
  }));
  drift.frustumCulled=false;drift.renderOrder=11;root.add(drift);
}
function pendant(root,map){
  const pivot=new T.Group();root.add(pivot);
  pivot.position.set(0,Y-.018,H-.019);
  const region=[780,79,320,488].map(x=>x*map.image.width/1280);
  const g=traceSurface(map.image,region,48,60,(u,v,d)=>[.085*(u-.5),.139*(.08-v),0,.016*(1-Math.exp(-d*.19))]);
  const charm=new T.Mesh(g,new T.MeshBasicMaterial({map,alphaTest:.37}));
  charm.rotation.x=PI/2-.42;
  // Both strands meet the pendant's eyelet. Keep the two upper ends
  // fixed in the rear beam as the necklace unfolds.
  const drop=.109;
  const gold=new T.MeshBasicMaterial({color:0xf4b647});
  const ring=new T.Mesh(new T.TorusGeometry(.011,.003,8,24),gold);
  ring.rotation.x=PI/2;
  const jewel=new T.Group();
  jewel.add(ring,charm);
  const reflection=new T.Mesh(new T.PlaneGeometry(.23,.23),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{pulse:{value:0}},
    vertexShader:`
      varying vec2 p;
      void main(){
        p=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float pulse;
      varying vec2 p;
      void main(){
        float r=length(p);
        float streak=exp(-abs(p.y)*125.-abs(p.x)*8.)+exp(-abs(p.x)*155.-abs(p.y)*12.);
        gl_FragColor=vec4(1.,.78,.33,pulse*(streak+.64*exp(-r*9.)));
      }`
  }));
  reflection.rotation.x=charm.rotation.x;
  reflection.position.set(0,-.053,-.055);
  reflection.renderOrder=8;
  jewel.add(reflection);
  charm.position.z=-.011;
  const links=23;
  const chain=new T.InstancedMesh(new T.TorusGeometry(.0048,.00165,6,12),gold,links*2);
  const pose=new T.Object3D();
  const strand=new T.Group();
  strand.add(chain);
  pivot.add(strand,jewel);
  for(const side of [-1,1]){
    const curve=new T.QuadraticBezierCurve3(
      V(side*.179,.012,.016),V(side*.130,-.017,-drop*.87),V(side*.008,0,-drop+.007)
    );
    for(let i=0;i<links;i++){
      const u=i/(links-1);
      curve.getPointAt(u,pose.position);
      pose.quaternion.setFromUnitVectors(V(0,-1,0),curve.getTangentAt(u));
      pose.rotateY(i%2?1.06:.12);
      pose.scale.y=1.33;
      pose.updateMatrix();
      chain.setMatrixAt((side>0?links:0)+i,pose.matrix);
    }
  }
  chain.frustumCulled=false;
  return t=>{
    const k=smooth(t,5.41,7.24);
    pivot.visible=k>0;
    strand.scale.z=k;
    jewel.position.z=-drop*k;
    const pulse=smooth(t,7.04,7.52)*(1-smooth(t,7.54,8.13));
    reflection.material.uniforms.pulse.value=pulse;
    reflection.visible=pulse>0;
    charm.material.color.setScalar(1+.75*pulse);
    jewel.scale.setScalar(k);
    jewel.rotation.y=.07*sin((t-5.4)*3.4)*Math.exp(-Math.max(0,t-6)*.51)+.013*sin(t*1.59);
  };
}
function pools(root,time){
  const g=new T.PlaneGeometry(1,1);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{time},
    vertexShader:`
      varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 p;
      uniform float time;
      void main(){
        vec2 d=abs(p)-vec2(.406,.396);
        float shade=.66*exp(-210.*dot(d,d))*smoothstep(1.,2.,time);
        vec2 a=vec2(abs(p.x)-.292,p.y+.318);
        vec2 sh=vec2(abs(p.x)-.406+.66*(.396-p.y),p.y-.396);
        shade+=smoothstep(1.,3.,time)*.34*exp(-dot(sh*vec2(23.,5.6),sh*vec2(23.,5.6)));
        shade+=.17*exp(-520.*pow(abs(abs(p.x)-.41),2.))*smoothstep(2.,4.,time);
        vec2 b=max(abs(p-vec2(0.,${hearthY}))-vec2(.119,.078),0.);
        shade+=smoothstep(5.,5.9,time)*(.6*exp(-550.*dot(a,a))+.64*exp(-1400.*dot(b,b)));
        float glow=.34*exp(-47.*dot(b,b))*smoothstep(6.,6.8,time)*(.91+.09*sin(time*10.))+.23*exp(-82.*dot(a,a))*smoothstep(5.42,6.,time);
        gl_FragColor=vec4(mix(vec3(.21,.062,.005),vec3(1.,.58,.08),glow/(glow+shade+.0001)),min(.86,shade+glow));
      }`
  });
  const floor=new T.Mesh(g,m);floor.renderOrder=-3;floor.position.z=.001;root.add(floor);
}

// The original garden birds share one relief, hinged at their feet.
function songbirds(root,atlas){
  const region=[147,134,402,417].map(n=>n*atlas.image.width/1280);
  const shape=traceSurface(atlas.image,region,64,66,(u,v,d)=>[
    .129*(u-.59),.134*(.71-v),0,.016*(1-Math.exp(-d*.21))
  ]);
  const enamel=new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide,alphaTest:.34});
  const pair=[-1,1].map(s=>{
    const perch=new T.Group(),bird=new T.Mesh(shape,enamel);
    perch.rotation.x=1.15;
    perch.add(bird);root.add(perch);
    return {s,perch,bird};
  });
  return t=>{
    for(const {s,perch,bird} of pair){
      const age=t-4.87-s*.29;
      perch.visible=age>0;
      if(age<=0)continue;
      const land=smooth(age,0,1.04),hop=1-land;
      const settle=Math.max(0,age-1.04);
      const nod=Math.max(0,sin(t*1.54+s*1.71))**14;
      perch.position.set(s*(.223+.104*hop),Y-.025+.04*hop,H+.066+.036*hop+.039*sin(PI*land));
      const k=smooth(age,0,.63);
      bird.scale.set(-s*k,k*(1-.034*nod),k);
      bird.rotation.z=s*(.19*hop+.038*sin(t*2.15+s)+.125*nod+.1*sin(13*settle)*Math.exp(-5*settle));
    }
  };
}

export function mandapam(root,atlas,metal,festoon,flowers){
  for(const map of [atlas,metal,festoon,flowers]){map.colorSpace=map===metal||map===festoon?T.NoColorSpace:T.SRGBColorSpace;map.anisotropy=4}
  const time={value:0},cut={value:0};
  const assemble=structure(root,metal,festoon,time,cut);
  const rose=foliage(root,flowers,time,cut);
  // Individual buds break the silhouette along the two receding rails.
  for(const s of [-1,1])for(let i=-5;i<=5;i++){
    const side=s*(.383+.006*cos(2*i));
    const at=V(side,.062*i,(H+.057+.008*sin(i*2.1))/1.21);
    const kind=i%4===0?0:1;
    rose.add(kind,at,.057,4.32+.047*(5-i),.62,-s*.71,i);
  }

  // Small presses of roses and buds sit within the printed perimeter.
  for(const s of [-1,1])for(const across of [true,false]){
    for(let i=-8;i<=8;i++){
      const along=i*.042;
      if(across && s<0 && Math.abs(i)<4)continue;
      const edge=s*(.432+.009*sin(i*1.65));
      const p=across?V(along,edge,.006):V(edge,along,.006);
      const t=1.62+(across?(s>0?0:2.35):1.1-along*2.85)+.068*Math.abs(i);
      const bloom=i%4===0;
      rose.add(bloom?0:1,p,bloom?.056:.039,t,.14,.1,i*2.37);
      if(i%2)rose.add(3,p.clone().add(V(.014,.002,0)),.036,t-.2,.12,0,Math.sin(i)*2.8);
    }
  }


  rose.build();
  const reveal=pendant(root,atlas),perch=songbirds(root,atlas);
  pools(root,time);fire(root,time);shower(root,time);
  return t=>{
    time.value=t;
    cut.value=0;
    assemble(t);reveal(t);perch(t);
  };
}



// Petals drift out of the side swags and settle clear of the inscription.
function shower(root,time){
  const g=new T.PlaneGeometry(1,1,6,5);
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time},
    vertexShader:`
      uniform float time;
      varying vec2 st;
      varying float shade;
      void main(){
        float i=float(gl_InstanceID);
        float a=fract(i*.61803);
        float b=fract(i*.37461);
        float age=max(0.,time-6.3-i*.36);
        float u=fract(age/13.);
        float f=smoothstep(0.,.43,u);
        float side=mod(i,2.)*2.-1.;
        float drift=sin(f*3.14159);
        vec3 base=vec3(side*mix(.36,.224+b*.103,f)+drift*.06*sin(i+7.*f),
          mix(.33-a*.54,.34-a*.7,f)+drift*.064*cos(5.*f+i),
          .009+(${H}-.09*b)*(1.-f));
        vec3 p=vec3(position.xy,.49*position.x*position.x+.25*position.y);
        float theta=drift*(i+f*4.);
        p.yz=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*p.yz;
        float r=i+f*(3.+b);
        p.xy=mat2(cos(r),sin(r),-sin(r),cos(r))*p.xy;
        float size=(.019+.013*a)*smoothstep(0.,.042,u)*(1.-smoothstep(.8,1.,u));
        st=position.xy;
        shade=.78+.22*cos(theta);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(base+p*size,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float shade;
      void main(){
        if(length(vec2(st.x*(1.25-.76*st.y),st.y))>.49)discard;
        gl_FragColor=vec4(mix(vec3(.39,.01,.045),vec3(.98,.18,.21),st.y+.5)*shade,1.);
      }`
  });
  const petals=new T.InstancedMesh(g,material,22);
  petals.frustumCulled=false;root.add(petals);
}






