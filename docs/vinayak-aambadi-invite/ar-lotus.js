import * as T from 'three';
const tau=2*Math.PI;
const smooth=(t,a,b)=>T.MathUtils.smootherstep(t,a,b);

// A petal cups along its spine, then curls back at the lip. Each ring
// hinges at its base, independently of the two neighbouring rings.
function petal(){
  const g=new T.PlaneGeometry(1,1,14,20);
  const {position:p,uv}=g.attributes;
  for(let i=0;i<p.count;i++){
    const s=uv.getX(i)*2-1,v=uv.getY(i);
    const w=Math.pow(Math.max(0,Math.sin(Math.PI*v)),.78);
    const rim=.145*w*s*s;
    const curl=.52*v*v-.38*v**4;
    p.setXYZ(i,s*w*(.245+.104*v),v,curl+rim+.017*w*Math.cos(s*7));
  }
  g.computeVertexNormals();
  return g;
}

const vertexShader=`
  varying vec3 N,E;
  varying vec2 st;
  varying float ring;
  void main(){
    st=uv;
    ring=instanceColor.r;
    vec4 eye=modelViewMatrix*instanceMatrix*vec4(position,1.);
    E=-eye.xyz;
    N=normalMatrix*mat3(instanceMatrix)*normal;
    gl_Position=projectionMatrix*eye;
  }`;
const fragmentShader=`
  varying vec3 N,E;
  varying vec2 st;
  varying float ring;
  uniform float t;
  void main(){
    vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
    vec3 eye=normalize(E);
    vec3 r=reflect(-eye,n);
    float x=abs(st.x*2.-1.);
    float y=st.y;
    float rim=(1.-x)*pow(max(0.,sin(y*3.14159)),.74);
    float aa=max(.008,.6*fwidth(rim));
    float wire=1.-smoothstep(.058-aa,.058+aa,rim);
    float strip=sin(r.x*4.+r.z*1.8+.32*sin(t*1.15));
    float key=pow(max(0.,dot(r,normalize(vec3(-.5,.7,.7)))),12.);
    float facet=pow(abs(strip),14.);
    float vein=pow(.5+.5*cos(40.*x+7.*y),2.)*sin(3.14159*y);
    float glaze=.5+.5*dot(n,normalize(vec3(-.43,.8,.54)));
    vec3 base=mix(vec3(.21,.002,.043),vec3(.83,.038,.17),y*.73+ring*.1);
    vec3 ruby=base*(.34+.79*glaze+.12*vein);
    ruby+=vec3(.48,.22,.21)*key+vec3(.25,.11,.14)*facet*glaze;
    ruby+=vec3(.36,.07,.03)*exp(-100.*(rim-.085)*(rim-.085));
    vec3 metal=mix(vec3(.61,.255,.042),vec3(1.,.81,.35),glaze)+vec3(.42,.47,.58)*facet;
    float occlusion=mix(.35,1.,smoothstep(.19,.84,y));
    gl_FragColor=vec4(mix(ruby*occlusion,metal,wire),1.);
  }`;

export function makeLotuses(parent){
  const time={value:0};
  const material=new T.ShaderMaterial({transparent:true,depthWrite:true,side:T.DoubleSide,
    uniforms:{t:time},vertexShader,fragmentShader});
  material.forceSinglePass=true;
  const geo=petal();
  const obj=new T.Object3D();
  const pearlMaterial=new T.MeshPhongMaterial({color:0xffebd3,specular:0xffffff,shininess:60,transparent:true});
  const pearls=new T.InstancedMesh(new T.SphereGeometry(1,12,9),pearlMaterial,4*13);
  pearls.renderOrder=5;
  pearls.frustumCulled=false;
  parent.add(pearls);
  const corners=[[-.43,.426],[.426,.426],[-.43,-.426],[.43,-.427]];
  const center=[[0,0]];
  const flower=(roots,large)=>{
    const rings=large?[16,13,10]:[10,8,6];
    const count=rings.reduce((a,b)=>a+b)*roots.length;
    const petals=new T.InstancedMesh(geo,material,count);
    petals.frustumCulled=false;
    petals.renderOrder=4;
    petals.instanceMatrix.setUsage(T.DynamicDrawUsage);
    parent.add(petals);
    let index=0;
    for(const _ of roots)rings.forEach((n,r)=>{
      for(let i=0;i<n;i++)petals.setColorAt(index++,new T.Color(r,0,0));
    });
    return (t,view)=>{
      const close=large?smooth(t,16.15,17.65):0;
      petals.visible=large?t>11.92&&close<1:t>4.25;
      if(!petals.visible)return;
      let k=0;
      roots.forEach(([x,y],id)=>{
        const start=large?11.92:(y>0?4.25:6.14)+.13*(id%2);
        const radius=(large?.265:.062)*smooth(t,start,start+.96)*(1-close);
        const height=large?.033:.009;
        const drift=large?height*.76:0;
        const ox=x+drift*T.MathUtils.clamp(view.x/view.z,-1,1);
        const oy=y+drift*T.MathUtils.clamp(view.y/view.z,-1,1);
        rings.forEach((n,r)=>{
          for(let i=0;i<n;i++){
            const a=tau*i/n+.29*r+id*.46;
            const delay=r*.22+.09*(1+Math.sin(a*2.));
            const bloom=smooth(t,start+delay,start+delay+1.63);
            const angle=a+(large?.11:.03)*Math.sin(t*.74+r*.75)+.24*(1-bloom);
            const pitch=1.14*(1-bloom)+bloom*(.018+.145*r)+.015*Math.sin(a+t*1.2)+close*.65;
            const seat=radius*(large?.115:.065);
            obj.position.set(ox-Math.sin(angle)*seat,oy+Math.cos(angle)*seat,height+radius*r*.049);
            obj.rotation.set(pitch,0,angle,'ZXY');
            const length=radius*(1-r*.207);
            obj.scale.set(length*(large?.78:1.15),length,length*(large?.72:1));
            obj.updateMatrix();
            petals.setMatrixAt(k++,obj.matrix);
          }
        });
        if(!large){
          const opening=smooth(t,start+.73,start+1.84);
          for(let i=0;i<13;i++){
            const a=i*tau/12;
            const d=i===12?0:radius*.23;
            obj.position.set(x+d*Math.cos(a),y+d*Math.sin(a),height+radius*(i===12?.36:.29));
            obj.scale.setScalar(radius*opening*(i===12?.182:.052));
            obj.updateMatrix();
            pearls.setMatrixAt(id*13+i,obj.matrix);
          }
        }
      });
      petals.instanceMatrix.needsUpdate=true;
    };
  };
  // Alternating seed pearls and polished gold beads sit above the outer petals.
  const gems=new T.InstancedMesh(new T.SphereGeometry(1,10,8),pearlMaterial,48);
  gems.frustumCulled=false;
  gems.renderOrder=5;
  parent.add(gems);
  for(let i=0;i<48;i++)gems.setColorAt(i,new T.Color(i%3===0?0xfff4de:0xe79b26));
  const small=flower(corners,false),main=flower(center,true);
  return (t,view)=>{
    time.value=t;
    small(t,view);
    main(t,view);
    const spread=smooth(t,13.12,14.52)*(1-smooth(t,16.03,16.98));
    gems.visible=spread>0;
    if(gems.visible){
      for(let i=0;i<48;i++){
        const a=tau*i/48+.11*Math.sin(t*.74)+Math.PI/16;
        const major=i%3===0;
        const d=(major?.268:.253)*spread;
        const s=(major?.007:.0036)*spread;
        obj.position.set(d*Math.cos(a),d*Math.sin(a),.074+.01*Math.sin(a*3+t));
        obj.scale.setScalar(s);
        obj.updateMatrix();
        gems.setMatrixAt(i,obj.matrix);
      }
      gems.instanceMatrix.needsUpdate=true;
    }
    pearls.visible=t>4.98;
    pearls.instanceMatrix.needsUpdate=true;
  };
}

