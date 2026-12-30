import * as T from 'three';

const point=(x,y,z)=>new T.Vector3(x,y,z);
const gold=0xe69b36, ivory=0xffefd0, ruby=0x9c1036;

// Batch the metalwork and stones into one draw. Each pendant shares a pivot
// with its chain, finials and pearls, in coordinates relative to the paper.
export function jewellery(root,frame,time){
  const highlights=[];
  const vertices=[],normals=[],colors=[],hinges=[],motion=[],indices=[];
  const pearl=new T.SphereGeometry(1,9,6);
  const bell=new T.LatheGeometry([
    [0,.028],[.006,.027],[.012,.024],[.018,.018],[.021,.009],
    [.023,.004],[.027,.002],[.027,0],[.024,-.002],[.02,.002],
    [.016,.013],[0,.018]
  ].map(([r,h])=>new T.Vector2(r,h)),24).rotateX(Math.PI/2);
  const rim=new T.TorusGeometry(.025,.0024,5,24);
  const bead=new T.Vector3(),normal=new T.Vector3();
  function append(mesh,center,scale,tint,hinge,start,swing=0){
    const offset=vertices.length/3;
    const color=new T.Color(tint);
    const {position,normal:source}=mesh.attributes;
    for(let i=0;i<position.count;i++){
      bead.fromBufferAttribute(position,i).multiply(scale).add(center);
      normal.fromBufferAttribute(source,i).divide(scale).normalize();
      vertices.push(bead.x,bead.y,bead.z);
      normals.push(normal.x,normal.y,normal.z);
      colors.push(color.r,color.g,color.b);
      hinges.push(hinge.x,hinge.y,hinge.z);
      motion.push(start,swing);
    }
    for(const k of mesh.index.array)indices.push(k+offset);
  }
  const unit=point(1,1,1),origin=point(0,0,0);
  function drop(anchor,length,start,phase,large){
    const at=depth=>point(anchor.x,anchor.y,anchor.z-depth);
    const add=(mesh,p,scale,tint)=>append(mesh,p,scale,tint,anchor,start,phase);
    const count=Math.ceil(length/.008);
    for(let i=0;i<count;i++){
      const r=i%3===1?.0052:.0036;
      add(pearl,at(i*length/count),point(r,r,.0049),i%3===1?ivory:gold);
    }
    if(!large){
      add(pearl,at(length),point(.008,.008,.007),gold);
      add(pearl,at(length+.012),point(.009,.009,.014),ivory);
      return;
    }
    add(pearl,at(length),point(.011,.011,.012),ruby);
    const lip=length+.035;
    highlights.push([anchor.x,anchor.y,anchor.z-lip,start+.62]);
    add(bell,at(lip),unit,gold);
    add(rim,at(lip),unit,gold);
    add(rim,at(lip-.017),point(.73,.73,.72),gold);
    for(let j=0;j<12;j++){
      const angle=j*Math.PI/6;
      const x=.023*Math.cos(angle),y=.023*Math.sin(angle);
      add(pearl,at(lip+.006).add(point(x,y,0)),point(.0046,.0046,.006),ivory);
      add(pearl,at(lip-.011).add(point(.86*x,.86*y,0)),point(.0038,.0038,.0048),ruby);
    }
    add(pearl,at(lip+.014),point(.008,.008,.012),ruby);
    add(pearl,at(lip+.026),point(.004,.004,.005),gold);
  }

  function wire(curve,radius,start){
    const tube=new T.TubeGeometry(curve,40,radius,7,false);
    append(tube,origin,unit,gold,curve.getPoint(0),start);
    tube.dispose();
  }
  for(const side of [-1,1]){
    // The two arches spring from the outer margin. Their bells hang clear
    // of the writing even when looking almost straight down at the card.
    for(let i=0;i<2;i++){
      const y=.235-i*.319;
      const start=2.05+i*.89;
      const arch=new T.CatmullRomCurve3([
        point(.422*side,y,.009),point(.439*side,y-.072,.087),
        point(.505*side,y-.157,.146),point(.432*side,y-.244,.095),
        point(.425*side,y-.319,.012)
      ]);
      wire(arch,.0036,start);
      for(const f of [.22,.78]){
        const p=arch.getPointAt(f);
        frame.add(5,p,.051,start+.38,.69,-.32*side,side*.66);
        frame.add(0,p,.061,start+.28,.84,.2*side,-side*.92);
        frame.add(4,p,.038,start+.5,.62,.38*side,0);
      }
      for(const j of [-1,0,1]){
        const p=arch.getPointAt(.5+j*.135);
        drop(p,j===0?.042:.031,start+.58+.11*Math.abs(j),4+i*2+side+j*.53,j===0);
      }
    }
    // Two pearl swags curve beyond the near edge, suspended from lotus clasps.
    const strand=new T.CatmullRomCurve3([
      point(.422*side,-.423,.021),point(.345*side,-.475,.04),
      point(.22*side,-.509,.029),point(.093*side,-.481,.039),point(0,-.424,.023)
    ]);
    wire(strand,.0021,4.33);
    for(let i=0;i<=30;i++){
      const p=strand.getPointAt(i/30);
      const r=i%5===0?.009:.0067;
      append(pearl,p,point(r,r,r),i%5===0?gold:ivory,p,4.58+i*.021);
      if(i%5===0 && i>0 && i<30){
        const size=i===15 ? .041 : .026;
        const gem=p.clone().add(point(0,-size*.5,.002));
        append(pearl,gem,point(size*.31,size*.51,size*.27),gold,p,5+i*.021);
        gem.z+=.004;
        highlights.push([gem.x,gem.y,gem.z+.012,5.38+(side>0?30-i:i)*.047+(side>0?1.41:0)]);
        append(pearl,gem,point(size*.24,size*.43,size*.26),ruby,p,5+i*.021);
      }
    }
  }
  pearl.dispose();
  bell.dispose();
  rim.dispose();
  const geometry=new T.BufferGeometry();
  for(const [name,data] of Object.entries({position:vertices,normal:normals,tint:colors,hinge:hinges,motion})){
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,name==='motion'?2:3));
  }
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    uniforms:{time},side:T.DoubleSide,
    vertexShader:`
      attribute vec3 tint,hinge;
      attribute vec2 motion;
      uniform float time;
      varying vec3 shade;
      void main(){
        float age=max(0.,time-motion.x);
        float phase=motion.y;
        float opening=smoothstep(0.,.58,age);
        float angle=step(.1,phase)*(.34*sin(age*8.)*exp(-1.75*age)+.066*sin(age*2.1+phase));
        float c=cos(angle),s=sin(angle);
        mat2 turn=mat2(c,s,-s,c);
        vec3 delta=position-hinge;
        vec3 norm=normal;
        delta.yz=turn*delta.yz;
        norm.yz=turn*norm.yz;
        vec3 p=hinge+opening*delta;
        vec3 n=normalize(normalMatrix*norm);
        float spec=pow(max(0.,dot(n,normalize(vec3(-.33,.53,.80)))),12.);
        float glint=pow(max(0.,cos(16.*p.x+7.*p.y-1.9*time)),32.);
        shade=tint*(.65+.36*n.y+.28*n.z)+vec3(1.,.85,.54)*spec*(.72+glint);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 shade;
      void main(){
        gl_FragColor=vec4(shade,1.);
        #include <colorspace_fragment>
      }`
  });
  root.add(new T.Mesh(geometry,material));
  sparkle(root,time,highlights);
}



// A narrow reflection travels from one clasp to the other.
function sparkle(root,time,highlights){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(highlights.flatMap(p=>p.slice(0,3)),3));
  geometry.setAttribute('start',new T.Float32BufferAttribute(highlights.map(p=>p[3]),1));
  const material=new T.ShaderMaterial({
    uniforms:{time},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float time;
      attribute float start;
      varying float power;
      void main(){
        float age=time-start;
        float flash=mod(max(0.,age),8.);
        power=smoothstep(0.,.16,flash)*(1.-smoothstep(.16,.61,flash));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=1.+power*33.;
      }`,
    fragmentShader:`
      varying float power;
      void main(){
        vec2 q=abs(gl_PointCoord-.5)*2.;
        float star=max(0.,1.-length(q)-30.*q.x*q.y);
        float halo=.36*exp(-6.*dot(q,q));
        gl_FragColor=vec4(1.,.83,.52,(star+halo)*power);
      }`
  });
  const glints=new T.Points(geometry,material);
  glints.renderOrder=8;
  root.add(glints);
}
