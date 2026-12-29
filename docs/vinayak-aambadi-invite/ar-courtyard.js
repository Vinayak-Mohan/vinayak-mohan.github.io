import * as T from 'three';

const ease=(t,a,b)=>T.MathUtils.smootherstep(t,a,b);



// Snapshot only the visible page, once per opening. Keep it in memory on the
// device and release the backing texture when the paper has closed.
function paperDoors(parent,ink,room){
  let capturedPage=null;
  const coordinates=new T.Matrix4();
  const uniforms={
    original:{value:ink},print:{value:ink},room:{value:room},
    projectCard:{value:coordinates},opening:{value:0},rim:{value:0},
    live:{value:false},warmth:{value:0},signature:{value:0}
  };
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 paper;
      void main(){
        paper=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 paper;
      uniform mat4 projectCard;
      uniform sampler2D original,print,room;
      uniform float opening,rim,warmth,signature;
      uniform bool live;
      void main(){
        float side=paper.x<0. ? -1. : 1.;
        float dist=abs(paper.x);
        float seam=.38*opening;
        vec2 uv=paper/vec2(.76,.758)+.5;
        float vignette=smoothstep(.23,.54,length(uv-.5));
        vec3 hall=texture2D(room,uv).rgb*(1.-.31*vignette);
        float glow=exp(-abs(dist-seam)*34.);
        float dark=1.-smoothstep(.078,.33,length(paper));
        hall*=1.-.58*dark*warmth;
        hall+=vec3(.52,.28,.09)*glow*(1.-opening);
        float lettering=0.;
        if(dist>seam){
          float span=max(.0001,.38-seam);
          float fold=(dist-seam)/span;
          float curve=fold+.14*opening*sin(3.14159*fold);
          vec2 p=vec2(side*.38*curve,paper.y);
          vec4 q=projectCard*vec4(p,0.,1.);
          vec2 inkUV=p/vec2(1.,.986)+.5;
          vec3 page=live?texture2D(original,q.xy/q.w*.5+.5).rgb:
            mix(vec3(1.,.95,.83),vec3(.49,.02,.08),texture2D(print,inkUV).a);
          // Follow the actual red calligraphy as the letter becomes readable.
          float names=1.-smoothstep(.068,.087,abs(p.y-.066));
          float inkStrength=smoothstep(.055,.225,page.r-page.g);
          float glint=1.-smoothstep(.005,.072,abs(p.x+.39-signature*.78));
          lettering=names*inkStrength*glint*sin(signature*3.14159);
          page=mix(page,vec3(1.,.74,.25),lettering);
          float shade=sin(fold*3.14159);
          hall=page*(1.-.62*shade*opening)+vec3(1.,.78,.4)*.22*opening*pow(shade,7.);
        }
        vec3 gilding=vec3(1.,.77,.32);
        float edge=exp(-abs(dist-seam)*470.)+.38*exp(-abs(dist-seam)*85.);
        float beam=exp(-140.*dist)*rim*(1.-smoothstep(0.,.19,opening));
        hall+=gilding*(edge*rim*(1.-smoothstep(.88,1.,opening))+beam);
        gl_FragColor=vec4(hall,max(max(rim,opening),lettering));
      }`
  });
  const panel=new T.Mesh(new T.PlaneGeometry(.76,.758),material);
  panel.renderOrder=2;
  panel.position.z=.0004;
  parent.add(panel);

  function release(){
    if(!capturedPage)return;
    uniforms.original.value=ink;
    capturedPage.dispose();
    capturedPage=null;
  }
  return (t,frame,projection)=>{
    const reveal=ease(t,3.04,5.48),close=ease(t,14.48,16.82);
    panel.visible=t>2.72 && t<18.53;
    if(!panel.visible){
      release();
      return;
    }
    const open=reveal-close;
    uniforms.signature.value=ease(t,16.78,18.52);
    uniforms.opening.value=open;
    uniforms.rim.value=ease(t,2.72,3.14)*(1-ease(t,16.78,17.06));
    uniforms.warmth.value=ease(t,8.36,10.42)-ease(t,12.05,14.13);
    uniforms.live.value=Boolean(frame && open<1);
    if(open===1 || !frame){
      release();
    }else if(!capturedPage){
      const page=document.createElement("canvas");
      page.width=frame.width;
      page.height=frame.height;
      page.getContext("2d",{alpha:false}).drawImage(frame,0,0);
      capturedPage=new T.CanvasTexture(page);
      capturedPage.generateMipmaps=false;
      capturedPage.minFilter=T.LinearFilter;
      uniforms.original.value=capturedPage;
      coordinates.copy(projection);
    }
  };
}

function mount(parent,geometry,material,x,y,z,order=3){
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.renderOrder=order;
  parent.add(mesh);
  return mesh;
}
function turned(profile){
  return new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),24);
}

function glowMap(){
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const pen=c.getContext('2d');
  const g=pen.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#fffde0');
  g.addColorStop(.16,'#ffbf53cc');
  g.addColorStop(.47,'#ff801647');
  g.addColorStop(1,'#fa530000');
  pen.fillStyle=g;
  pen.fillRect(0,0,128,128);
  return new T.CanvasTexture(c);
}

// Architecture, light and flowers share the same plane as the tracked paper.
export function makeCourtyard(parent,ink,room){
  const paper=paperDoors(parent,ink,room);
  const stage=new T.Object3D();
  parent.add(stage);
  const brass=new T.ShaderMaterial({
    transparent:true,
    vertexShader:`varying vec3 reflection;
      void main(){
        vec4 local=vec4(position,1.);
        vec3 n=normal;
        #ifdef USE_INSTANCING
          local=instanceMatrix*local;
          n=mat3(instanceMatrix)*n;
        #endif
        vec4 p=modelViewMatrix*local;
        reflection=reflect(normalize(p.xyz),normalize(normalMatrix*n));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec3 reflection;
      void main(){
        vec3 r=normalize(reflection);
        float k=sin(4.6*r.x+2.2*r.y+1.5*r.z);
        vec3 c=mix(vec3(.32,.099,.024),vec3(.92,.59,.19),.5+.5*k);
        c+=vec3(.32,.39,.49)*pow(abs(k),10.)+.28*pow(max(0.,r.y),4.);
        gl_FragColor=vec4(c,1.);
      }`
  });
  const wood=new T.MeshPhongMaterial({color:0x250904,specular:0x83572b,shininess:16,transparent:true});
  const gold=new T.MeshBasicMaterial({color:0xe9b560,transparent:true});
  const pillar=turned([[0,0],[.032,0],[.032,.018],[.025,.024],[.025,.043],[.019,.054],
    [.021,.066],[.015,.082],[.012,.374],[.018,.387],[.019,.409],[.03,.426],[.033,.444],[0,.444]]);
  const lamp=turned([[0,0],[.037,0],[.04,.006],[.035,.013],[.012,.021],[.009,.03],[.015,.039],
    [.006,.05],[.005,.119],[.014,.126],[.014,.131],[.008,.135],[.043,.148],[.043,.153],
    [.01,.151],[.008,.17],[.012,.174],[0,.199]]);
  const lamps=[],posts=[],steps=[],fires=[],garlands=[];
  const glow=glowMap();
  const halo=new T.MeshBasicMaterial({map:glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const fire=new T.MeshBasicMaterial({color:0xfffbd8,transparent:true,depthWrite:false});
  const stepShape=new T.BoxGeometry(1,1,1);
  for(let i=0;i<3;i++){
    const step=mount(stage,stepShape,wood,0,-.357+.024*i,.009+i*.004);
    const trim=mount(stage,stepShape,brass,0,step.position.y+.008,step.position.z+.012);
    steps.push({step,trim});
  }
  for(const side of [-1,1]){
    const post=new T.Object3D();
    stage.add(post);
    post.position.set(.318*side,-.297,.023);
    mount(post,pillar,wood,0,0,0);
    for(const y of [.029,.069,.381,.417]){
      mount(post,new T.CylinderGeometry(.023,.023,.009,16),brass,0,y,0);
    }
    posts.push(post);
    const stand=new T.Object3D();
    stage.add(stand);
    stand.position.set(.295*side,-.297,.057);
    mount(stand,lamp,brass,0,0,0);
    lamps.push(stand);
    for(let j=-1;j<=1;j++){
      const flame=mount(stand,new T.SphereGeometry(1,8,8),fire,j*.026,.168,.018,5);
      const haze=mount(stand,new T.PlaneGeometry(.124,.15),halo,j*.026,.173,.02,5);
      fires.push({flame,haze,side,j});
    }
  }
  const eaves=mount(stage,stepShape,wood,0,.156,.044);
  const rail=mount(stage,stepShape,brass,0,.136,.054);
  const cornice=mount(stage,stepShape,brass,0,.169,.055);
  const seat=new T.Object3D();
  stage.add(seat);
  seat.position.set(0,.135,.016);
  for(const x of [-.083,.083])mount(seat,new T.CylinderGeometry(.0018,.0018,.232,6),gold,x,-.116,0);
  mount(seat,stepShape,brass,0,-.233,0).scale.set(.213,.012,.047);
  mount(seat,stepShape,wood,0,-.219,0).scale.set(.184,.019,.035);
  const cushion=new T.MeshPhongMaterial({color:0x700022,transparent:true});
  mount(seat,new T.SphereGeometry(1,20,8),cushion,0,-.203,.016).scale.set(.093,.016,.024);
  const bars=new T.InstancedMesh(new T.SphereGeometry(1,8,6),brass,28);
  bars.renderOrder=3;
  bars.frustumCulled=false;
  seat.add(bars);
  const pin=new T.Object3D();
  for(let i=0;i<28;i++){
    const a=i%14;
    const x=(i<14?-1:1)*.083;
    pin.position.set(x,-.016*(a+1),0);
    pin.scale.set(.004,.005,.004);
    pin.updateMatrix();
    bars.setMatrixAt(i,pin.matrix);
  }

  const flowers=new T.InstancedMesh(new T.SphereGeometry(1,7,5),
    new T.MeshPhongMaterial({transparent:true,shininess:12}),135);
  flowers.frustumCulled=false;
  flowers.renderOrder=4;
  stage.add(flowers);
  for(let i=0;i<135;i++){
    const u=i/134;
    flowers.setColorAt(i,new T.Color(i%22<3?0xa20823:0xfff0cc));
    garlands.push([.64*(u-.5),.142-.074*Math.abs(Math.sin(u*3*Math.PI)),.063]);
  }
  const bead=new T.Object3D();
  const bowl=mount(stage,turned([[0,0],[.089,0],[.089,.01],[.06,.017],[.142,.039],
    [.157,.052],[.15,.058],[.14,.047],[0,.044]]),brass,0,-.309,.045);
  bowl.rotation.x=.49;
  const jasmine=new T.InstancedMesh(new T.SphereGeometry(1,8,5),flowers.material,50);
  jasmine.frustumCulled=false;
  jasmine.renderOrder=4;
  stage.add(jasmine);
  for(let i=0;i<50;i++)jasmine.setColorAt(i,new T.Color(i%11?0xfff6d9:0x980c26));
  return (t,frame,projection)=>{
    paper(t,frame,projection);
    const fold=ease(t,13.11,14.47);
    stage.visible=t>4.65 && fold<1;
    if(!stage.visible)return;
    steps.forEach(({step,trim},i)=>{
      const growth=ease(t,4.65+i*.19,5.33+i*.19)*(1-fold);
      step.scale.set((.736-.038*i)*growth,.021*growth,.022);
      trim.scale.set(step.scale.x,.0025*growth,.002);
    });
    posts.forEach((post,i)=>post.scale.y=Math.max(.0001,ease(t,5.12+i*.11,6.52+i*.11)-fold));
    const roof=ease(t,6.16,7.15)-ease(t,12.95,13.83);
    eaves.scale.set(.718*roof,.029*roof,.044);
    rail.scale.set(.7*roof,.007*roof,.018);
    eaves.position.y=.156+.14*(1-roof);
    rail.position.y=eaves.position.y-.02;
    cornice.position.y=eaves.position.y+.017;
    cornice.scale.set(.724*roof,.005*roof,.009);
    // Raise the canopy to clear the opening lotus.
    const retreat=ease(t,8.22,9.96)-ease(t,12.25,13.56);

    eaves.position.y+=.116*retreat;
    rail.position.y+=.116*retreat;
    cornice.position.y+=.116*retreat;
    for(const post of posts)post.scale.y+=.26*retreat;
    seat.rotation.y=.045*Math.sin(t*1.42);
    seat.visible=roof>0 && retreat<1;
    seat.scale.y=Math.max(.0001,roof*(1-retreat));
    seat.rotation.x=.29*Math.sin(2.23*t);
    seat.rotation.z=.045*Math.sin(t*1.78);
    lamps.forEach((stand,i)=>stand.scale.setScalar(Math.max(.0001,ease(t,6+i*.25,7.23+i*.25)-fold)));
    for(const {flame,haze,side,j} of fires){
      const on=ease(t,7.13+side*.24+j*.053,7.56+side*.24+j*.053);
      const flicker=1+.11*Math.sin(t*12+side+j)+.08*Math.sin(18*t+j);
      flame.scale.set(.005*on,.015*on*flicker,.005*on);
      flame.rotation.z=.14*Math.sin(t*5+j);
      haze.scale.setScalar(on*flicker);
    }
    garlands.forEach(([x,y,z],i)=>{
      const u=ease(t,6.38+Math.abs(x)*2.1,7.59+Math.abs(x)*2.1)*(1-fold);
      bead.position.set(x,.14+(y-.14)*u+.116*retreat,z);
      bead.scale.setScalar(.0068*u);
      bead.updateMatrix();
      flowers.setMatrixAt(i,bead.matrix);
    });
    flowers.instanceMatrix.needsUpdate=true;
    const rise=ease(t,7.16,8.56)*(1-fold);
    bowl.scale.setScalar(rise);
    for(let i=0;i<50;i++){
      const a=i*2.4,r=.131*Math.sqrt(i/50);
      const part=ease(t,8.32,9.89)*(1-ease(t,12.65,13.82));
      bead.position.set(r*Math.cos(a),-.261+r*.27*Math.sin(a)-.025*part,.076);
      bead.scale.setScalar(.019*rise*(1-part*.94));
      bead.updateMatrix();
      jasmine.setMatrixAt(i,bead.matrix);
    }
    jasmine.instanceMatrix.needsUpdate=true;
  };
}
