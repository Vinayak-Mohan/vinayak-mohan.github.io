import {petal} from './ar-lotus.js?v=bloom3';
import * as T from 'three';

const {sin,cos,PI}=Math;
const point=(x,y,z)=>new T.Vector3(x,y,z);

const tiles=[
  [84,6,280,410,.49,.97],[515,7,228,408,.57,.98],[900,6,293,409,.39,.98],
  [17,421,397,390,.5,.5],[434,420,386,389,.5,.5],[904,417,299,394,.46,.98],
  [14,815,391,432,.5,.5],[487,838,282,388,.5,.5],[919,811,233,432,.5,.5]
];

// Curve each surface along its central vein. Instance transforms carry the
// depth and orientation of each stem, so the foliage stays fixed on tilt.
function foliage(parent,atlas,time){
  const items=[];
  function add(tile,center,size,when,pitch,yaw,roll){
    const [x,y,w,h,px,py]=tiles[tile];
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll));
    matrix.scale(point(size*w/h,size,size));
    matrix.setPosition(center);
    items.push({matrix,region:[x,y,w,h],shape:[px,1-py,when,tile]});
  }
  function build(){
    const geometry=new T.PlaneGeometry(1,1,6,6);
    for(const key of ['region','shape']){
      const values=items.flatMap(item=>item[key]);
      geometry.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),4));
    }
    const material=new T.ShaderMaterial({
      uniforms:{time,atlas:{value:atlas}},side:T.DoubleSide,
      vertexShader:`
        attribute vec4 shape,region;
        uniform float time;
        varying vec2 tex;
        varying float light;
        void main(){
          tex=(region.xy+vec2(uv.x,1.-uv.y)*region.zw)/1254.;
          tex.y=1.-tex.y;
          float open=smoothstep(shape.z,shape.z+.64,time);
          vec2 v=uv-shape.xy;
          float d=dot(v,v);
          float leaf=step(shape.w,2.5)+step(4.9,shape.w)*step(shape.w,5.1);
          float cup=mix(.14-.51*d,.16*sin(v.y*3.14)-.55*v.x*v.x+.09*v.y,leaf);
          vec3 local=vec3(v,cup*open+.56*(1.-open)*v.y)*open;
          vec4 p=instanceMatrix*vec4(local,1.);
          vec3 n=normalize(normalMatrix*mat3(instanceMatrix)*vec3(v.x,v.y-.16*leaf,1.));
          light=.97+.18*n.y+.21*pow(max(0.,dot(n,normalize(vec3(-.35,.22,.91)))),10.);
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader:`
        varying vec2 tex;
        varying float light;
        uniform sampler2D atlas;
        void main(){
          vec4 c=texture2D(atlas,tex);
          if(c.a<.34)discard;
          gl_FragColor=vec4(c.rgb*light,1.);
          #include <colorspace_fragment>
        }`
    });
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    items.forEach(({matrix},i)=>mesh.setMatrixAt(i,matrix));
    mesh.frustumCulled=false;
    parent.add(mesh);
  }
  return {add,build};
}

// Each lotus sits just inside the printed corner. The outer petals relax
// first, followed by the two shorter rings around the saffron centre.
function cornerLotuses(root,time){
  const petals=petal();
  const rings=[10,8,6];
  const count=4*rings.reduce((sum,n)=>sum+n,0);
  const details=[];
  const material=new T.ShaderMaterial({
    uniforms:{time},side:T.DoubleSide,
    vertexShader:`
      uniform float time;
      attribute vec3 detail;
      varying vec2 tex;
      varying float light,layer;
      void main(){
        tex=uv;
        layer=detail.x;
        float age=time-detail.y;
        float size=smoothstep(0.,.85,age);
        float open=smoothstep(.17,1.75,age);
        float pitch=mix(1.21,.06+.21*layer,open)+.023*sin(time*1.5+detail.z)*open;
        float c=cos(pitch),s=sin(pitch);
        mat2 fold=mat2(c,s,-s,c);
        vec3 p=position;
        p.yz=fold*p.yz;
        p.y+=.13;
        p.z+=layer*.095;
        vec3 n=normal;
        n.yz=fold*n.yz;
        n=normalize(normalMatrix*mat3(instanceMatrix)*n);
        light=.82+.19*dot(n,normalize(vec3(-.35,.6,.75)));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p*size,1.);
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float light,layer;
      void main(){
        float x=abs(tex.x*2.-1.);
        float edge=(1.-x)*sin(tex.y*3.14159);
        float vein=.02*sin(27.*x+4.*tex.y);
        vec3 cream=vec3(1.,.94,.78);
        vec3 blush=mix(vec3(.63,.19,.23),cream,smoothstep(.04,.78,tex.y));
        blush=mix(blush,vec3(.97,.49,.42),.42*pow(tex.y,4.));
        vec3 color=mix(blush,vec3(.93,.63,.21),1.-smoothstep(.0,.09,edge));
        gl_FragColor=vec4(color*(light+vein+.035*layer),1.);
      }`
  });
  const blooms=new T.InstancedMesh(petals,material,count);
  const pose=new T.Object3D();
  let index=0;
  for(const side of [-1,1])for(const end of [-1,1]){
    const start=end>0?1.74:3.6;
    pose.position.set(.42*side,.416*end,.006);
    rings.forEach((number,row)=>{
      for(let j=0;j<number;j++){
        const angle=2*PI*j/number+row*.39+.16*side;
        const radius=(end>0?.041:.057)*(1-.19*row)*(1+.045*sin(3*angle));
        pose.rotation.z=angle;
        pose.scale.set(radius*1.23,radius,radius);
        pose.updateMatrix();
        blooms.setMatrixAt(index++,pose.matrix);
        details.push(row,start+.19*row+.1*sin(angle+side),angle);
      }
    });
  }
  petals.setAttribute('detail',new T.InstancedBufferAttribute(new Float32Array(details),3));
  root.add(blooms);
}

// One indexed mesh for all the gold wires. The reveal follows each curve
// from its stem to its tip, including the small returning scrolls.
function filigree(root,time){
  const xyz=[],ns=[],clock=[],indices=[];
  function wire(path,n,r){
    const sides=6,first=clock.length;
    for(let i=0;i<=n;i++){
      const u=i/n,[p,t]=path(u);
      const axis=path(Math.min(1,u+.002))[0].sub(path(Math.max(0,u-.002))[0]).normalize();
      const a=point(-axis.y,axis.x,0).normalize(),b=axis.clone().cross(a);
      for(let j=0;j<sides;j++){
        const v=j*2*PI/sides;
        const normal=a.clone().multiplyScalar(cos(v)).addScaledVector(b,sin(v));
        ns.push(...normal.toArray());
        xyz.push(...p.clone().addScaledVector(normal,r*(1-.78*u**6)).toArray());
        clock.push(t);
        if(i){
          const k=first+i*sides+j,l=first+i*sides+(j+1)%sides;
          indices.push(k-sides,l-sides,k,k,l-sides,l);
        }
      }
    }
  }
  function finish(){
    const geo=new T.BufferGeometry();
    for(const [key,array,size] of [['position',xyz,3],['normal',ns,3],['arrival',clock,1]])
      geo.setAttribute(key,new T.Float32BufferAttribute(array,size));
    geo.setIndex(indices);
    const mat=new T.ShaderMaterial({
      uniforms:{time},
      vertexShader:`
        attribute float arrival;
        uniform float time;
        varying float age,light;
        void main(){
          age=time-arrival;
          vec3 n=normalize(normalMatrix*normal);
          light=.23+.43*n.z+.24*n.y+.16*n.x;
          vec3 p=position;
          p.z*=smoothstep(0.,.42,age);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform float time;
        varying float age,light;
        void main(){
          if(age<0.)discard;
          float glint=pow(max(0.,cos(age*2.1-time*1.03)),36.);
          vec3 gold=mix(vec3(.24,.056,.009),vec3(1.,.62,.15),smoothstep(.08,.84,light));
          gl_FragColor=vec4(mix(gold,vec3(1.,.94,.62),max(1.-smoothstep(0.,.24,age),max(glint,smoothstep(.81,.95,light)))),1.);
          #include <colorspace_fragment>
        }`
    });
    root.add(new T.Mesh(geo,mat));
    const shadow=new T.Mesh(geo,new T.ShaderMaterial({
      uniforms:{time},transparent:true,depthWrite:false,
      vertexShader:`
        uniform float time;
        attribute float arrival;
        varying float alpha;
        void main(){
          alpha=.31*smoothstep(0.,.38,time-arrival);
          vec2 xy=position.xy-vec2(.17,.32)*position.z;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(xy,.001,1.);
        }`,
      fragmentShader:`
        varying float alpha;
        void main(){gl_FragColor=vec4(.22,.045,.01,alpha);}
      `
    }));
    shadow.renderOrder=-3;
    root.add(shadow);
  }
  return {wire,finish};
}

// Each row is a separate branch. The spans overlap at their tapered ends.
// Coordinates run clockwise from the upper left, in units of card width.
function sprays(root,art,time,frame,wire,lightPath){
  art.colorSpace=T.SRGBColorSpace;
  art.anisotropy=4;
  const rows=[[3,303],[308,507],[529,769],[775,1010]];
  const sides=[
    [[1,-.019,.33],[3,.267,.352],[2,.574,.309]],
    [[2,-.016,.282],[0,.223,.369],[1,.541,.329]],
    [[1,-.024,.377],[2,.301,.292],[3,.517,.356]],
    [[3,-.02,.336],[1,.255,.358],[0,.553,.308]]
  ];
  const xyz=[],tex=[],clock=[],indices=[];
  sides.forEach((branches,edge)=>{
    const a=-edge*PI/2,dx=cos(a),dy=sin(a);
    const at=(u,v=0,z=0)=>{
      const wave=.011*sin(12*u+edge*2)+.007*sin(27*u+edge);
      return point(dx*(u-.426)-dy*(.426+wave+v),dy*(u-.426)+dx*(.426+wave+v),z);
    };
    const when=u=>1.12+1.17*Math.min(edge+u,4-edge-u);
    const stem=f=>at(f*.852,0,.009+.004*sin(17*f+edge));
    wire(f=>[stem(f),when(f)],78,.0021);
    if(edge<2)lightPath(stem,when);
    else lightPath(f=>stem(1-f),f=>when(1-f));
    branches.forEach(([row,start,length],j)=>{
      const [top,bottom]=rows[row],first=clock.length;
      const flip=(j+edge)%2;
      const height=length*(bottom-top)/1536*1.31;
      for(let i=0;i<=36;i++)for(let k=0;k<=6;k++){
        const u=i/36,v=k/6-.5;
        const along=start+length*u;
        const lift=.021+.018*sin(PI*u)**2+.004*sin(9*u+edge+j);
        const bank=.36*sin(7*u+edge*3+j);
        const p=at(along,v*height,lift+height*(bank*v-.31*v*v));
        xyz.push(...p.toArray());
        tex.push(flip?1-u:u,1-(top+(.5-v)*(bottom-top))/1024);
        clock.push(when(along/.852)+.07+.12*Math.abs(v));
        if(i&&k){
          const n=clock.length-1;
          indices.push(n-8,n-1,n,n-8,n,n-7);
        }
      }
    });
    // Freestanding flowers bridge the joints between painted sprays.
    const accents=[[.29,.607],[.248,.57],[.327,.55],[.289,.585]][edge];
    accents.forEach((u,i)=>{
      const t=when(u/.852)+.2,angle=a+(i?-.57:.67);
      frame.add(5,at(u,0,.02),.076,t,.36,-.2,angle);
      frame.add(4,at(u,.004,.043),.048+.009*sin(edge*5+i),t+.16,.24,.1,a);
      frame.add(3,at(u+.028,i?.014:-.014,.036),.028,t+.31,.1,.26,-a);
    });
    // Sweep larger leaves out of the gaps, keeping the centre free for type.
    const fans=[[.124,.46,.715],[.113,.386,.744],[.144,.413,.68],[.106,.349,.741]];
    fans[edge].forEach((u,i)=>{
      const side=(edge+i)%2?1:-1;
      const t=when(u/.852)+.09;
      const base=at(u,-side*.008,.021);
      const turn=a+(i===1?1:-1)*PI/2;
      frame.add(0,base,.086+.009*sin(edge+i),t,.45,-.25,turn+side*.41);
      frame.add(1,base,.06+.012*cos(2*edge+i),t+.12,.52,.24,turn-side*.45);
      if(i!==1 || edge===2)frame.add(3,at(u,side*.01,.037),.034,t+.24,.3,.12,a+.61*i);
    });
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  geo.setAttribute('arrival',new T.Float32BufferAttribute(clock,1));
  geo.setIndex(indices);
  for(const shadow of [true,false]){
    const mat=new T.ShaderMaterial({
      uniforms:{time,art:{value:art},shadow:{value:shadow}},
      side:T.DoubleSide,transparent:true,depthWrite:!shadow,
      vertexShader:`
        uniform float time;
        uniform bool shadow;
        attribute float arrival;
        varying vec2 tex;
        varying float reveal;
        void main(){
          tex=uv;
          reveal=smoothstep(0.,.43,time-arrival);
          vec3 p=position;
          p.z*=reveal;
          if(shadow)p=vec3(p.xy-p.z*vec2(.16,.28),.0015);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D art;
        uniform bool shadow;
        varying vec2 tex;
        varying float reveal;
        void main(){
          vec4 c=texture2D(art,tex);
          c.a*=reveal;
          if(c.a<.08)discard;
          gl_FragColor=shadow?vec4(.076,.016,.004,c.a*.32):vec4(c.rgb*(1.+.65*(1.-reveal)),c.a);
          #include <colorspace_fragment>
        }`
    });
    mat.forceSinglePass=true;
    const layer=new T.Mesh(geo,mat);
    layer.renderOrder=shadow?-3:1;
    root.add(layer);
  }
}

function border(root,atlas,time,art){
  const frame=foliage(root,atlas,time);
  const {wire,finish}=filigree(root,time);
  cornerLotuses(root,time);
  const glints=[];
  // Sample the stems once. A travelling glint and two small sparks
  // share the same path as the gold, including at the corner turns.
  function lightPath(at,when){
    for(let j=0;j<3;j++){
      const path=[];
      for(let i=0;i<=48;i++)path.push(at(i/48));
      glints.push({path,when,j});
    }
  }
  sprays(root,art,time,frame,wire,lightPath);
  finish();
  frame.build();
  const stars=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 q;
      void main(){
        q=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      void main(){
        vec2 p=abs(q);
        float light=exp(-5.*length(p))+.62*exp(-19.*min(p.x,p.y)-3.*max(p.x,p.y));
        gl_FragColor=vec4(1.,.81,.39,light*(1.-smoothstep(.65,1.,length(p))));
      }`
  }),glints.length);
  stars.frustumCulled=false;
  stars.material.forceSinglePass=true;
  stars.renderOrder=6;
  stars.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(stars);
  const pose=new T.Object3D();
  return t=>{

    glints.forEach(({path,when,j},i)=>{
      const u=((t-when(0)-j*.084)%8.4)/(when(1)-when(0));
      const f=T.MathUtils.clamp(u,0,1)*48,k=Math.min(47,Math.floor(f));
      pose.position.lerpVectors(path[k],path[k+1],f-k);
      pose.position.z+=.018+.007*j;
      pose.position.x+=.006*j*sin(25*u+i);
      pose.rotation.z=u*2+i;
      pose.scale.setScalar((j?.033:.099)*T.MathUtils.smoothstep(u,0,.1)*(1-T.MathUtils.smoothstep(u,.9,1)));
      pose.updateMatrix();
      stars.setMatrixAt(i,pose.matrix);
    });
    stars.instanceMatrix.needsUpdate=true;
  };
}
export function createBorder(root,atlas,art){
  atlas.colorSpace=T.SRGBColorSpace;
  atlas.anisotropy=4;
  const time={value:0};
  const shine=border(root,atlas,time,art);
  return seconds=>{time.value=seconds;shine(seconds)};
}
