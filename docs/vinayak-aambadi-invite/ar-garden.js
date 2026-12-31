import {traceArch,traceSurface} from './ar-trace.js?v=relief5';
import * as T from 'three';

const ease=(t,a,d)=>T.MathUtils.smoothstep(t,a,a+d);
const {sin,cos,PI}=Math;
const H=.64, base=.247, lean=.96;
// Coordinates in the canopy's own plane. Both tips meet the side borders.
const span=y=>1.10-.14*y;
function canopy(root,art) {
  const relief=traceArch(art.image);
  const geometry=new T.PlaneGeometry(1,1,50,42);
  const pos=geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i)+.5,x=pos.getX(i)*span(y);
    pos.setXYZ(i,x,(y-.01)*H,y*.022*sin(15*x));
  }
  const time={value:0},angle={value:0};
  for(const shadow of [true,false]){
    const mat=new T.ShaderMaterial({
      uniforms:{time,angle,art:{value:art},shadow:{value:shadow}},
      transparent:true,side:shadow?T.DoubleSide:T.FrontSide,depthWrite:!shadow,
      vertexShader:`
        varying vec2 tex;
        varying vec3 surfaceNormal;
        uniform bool shadow;
        void main(){
          tex=uv;
          surfaceNormal=normalMatrix*normal;
          vec3 p=position;
          if(shadow)p=vec3(p.x-.22*p.y,-.38*p.y,.002);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 tex;
        varying vec3 surfaceNormal;
        uniform sampler2D art;
        uniform float time,angle;
        uniform bool shadow;
        void main(){
          float h=tex.y;
          float inner=1.-abs(tex.x*2.-1.);
          float clock=.61*h+.39*inner+.023*sin(tex.x*29.+h*18.)+.019*cos(53.*tex.x-h*11.);
          float front=smoothstep(1.15,5.65,time)*1.25-.07-clock;
          float coverage=smoothstep(0.,.105,front);
          vec4 col=shadow?texture2D(art,tex,3.6):texture2D(art,tex);
          if(shadow){
            gl_FragColor=vec4(.19,.065,.015,col.a*coverage*(.25-.21*h));
          }else{
            if(coverage<.015)discard;
            vec3 n=normalize(surfaceNormal);
            float shine=pow(max(0.,dot(n,normalize(vec3(-.35,.45,.85)))),19.);
            col.rgb*=.82+.23*n.z+.14*n.y;
            col.rgb+=vec3(.34,.19,.06)*shine;
            col.a=smoothstep(.05,.34,col.a);
            float glint=pow(max(0.,cos(tex.x*10.+tex.y*3.-time*1.55+angle*3.)),32.);
            col.rgb+=vec3(1.,.65,.23)*(.45*glint*smoothstep(.12,.55,col.g)+.54*(1.-smoothstep(.08,.18,front)));
            gl_FragColor=vec4(col.rgb,col.a*coverage);
            #include <colorspace_fragment>
          }
        }`
    });
    mat.forceSinglePass=true;
    const mesh=new T.Mesh(shadow?geometry:relief,mat);
    mesh.position.y=base;
    mesh.rotation.x=shadow?0:lean;
    mesh.renderOrder=shadow?-4:1;
    root.add(mesh);
  }
  return (t,a)=>{time.value=t;angle.value=a};
}

// Atlas regions share a single GPU texture. Pivots are the feet, bail or stem.
function cutout(parent,atlas,[x,y,w,h],width,px=.5,py=.5,order=4){
  const flower=width===1;
  const sculpt=flower || x===147 || x===780;
  let geo;
  if(sculpt){
    const region=[x,y,w,h].map(value=>value*atlas.image.width/1280);
    const cols=flower?12:56;
    const rows=flower?12:64;
    geo=traceSurface(atlas.image,region,cols,rows,(u,v,d)=>[
      width*(u-px),width*h/w*(py-v),0,width*.14*(1-Math.exp(-d*(flower ? .48 : .19)))
    ]);
  }else{
    geo=new T.PlaneGeometry(width,width*h/w);
    geo.translate(width*(.5-px),width*h/w*(py-.5),0);
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(x+w*uv.getX(i))/1280,1-(y+h*(1-uv.getY(i)))/1280);
  }
  const m=new T.MeshBasicMaterial({
    map:atlas,side:sculpt?T.FrontSide:T.DoubleSide,transparent:true,alphaTest:flower ? .5 : .024
  });
  m.forceSinglePass=true;
  const obj=new T.Mesh(geo,m);
  obj.renderOrder=order;
  parent.add(obj);
  return obj;
}

function jewels(stage,atlas){
  const pivot=new T.Group();
  stage.add(pivot);
  // The eyelet is at (961,123) in the original jewellery atlas.
  const charm=cutout(pivot,atlas,[780,79,320,488],.091,181/320,44/488);
  const gold=new T.MeshBasicMaterial({color:0xefb34b});
  const bail=new T.Mesh(new T.TorusGeometry(.008,.0022,8,24),gold);
  bail.position.set(0,.006,.003);
  bail.rotation.y=.48;
  pivot.add(bail);
  const links=14;
  const chain=new T.InstancedMesh(new T.TorusGeometry(.0046,.00165,6,12),gold,links*2);
  chain.instanceMatrix.setUsage(T.DynamicDrawUsage);
  chain.frustumCulled=false;
  stage.add(chain);
  const pose=new T.Object3D(),up=new T.Vector3(0,1,0);
  const left=new T.Vector3(),right=new T.Vector3(),end=new T.Vector3(),dir=new T.Vector3();
  function strand(top,s,k){
    end.set(.004*s,.011,.003).applyMatrix4(pivot.matrix);
    dir.subVectors(end,top);
    const step=dir.length()/(links-1);
    pose.quaternion.setFromUnitVectors(up,dir.normalize());
    pose.scale.set(k,step/.0067,k);
    for(let j=0;j<links;j++){
      pose.position.lerpVectors(top,end,j/(links-1));
      pose.rotateY(j%2?1.15:-1.15);
      pose.updateMatrix();
      chain.setMatrixAt((s<0?0:links)+j,pose.matrix);
    }
  }
  const side=[];
  // Share the jasmine mesh across both swags.
  const bud=cutout(stage,atlas,[746,740,379,366],1);
  stage.remove(bud);
  const garland=new T.InstancedMesh(bud.geometry,bud.material,50);
  garland.renderOrder=3;
  garland.frustumCulled=false;
  garland.instanceMatrix.setUsage(T.DynamicDrawUsage);
  stage.add(garland);
  let slot=0;
  for(const s of [-1,1]){
    // Anchor the feet to the branch in the arch's local plane.
    const bird=cutout(stage,atlas,[147,134,402,417],.108,.59,.71);
    bird.visible=false;
    const buds=[];
    for(let i=0;i<=24;i++){
      const f=i/24;
      const red=i===5||i===19;
      garland.setColorAt(slot,new T.Color(red?0xb10b2c:0xffffff));
      buds.push({slot:slot++,f,i,red});
    }
    side.push({s,bird,buds});
  }
  return t=>{
    const age=Math.max(0,t-5.6);
    charm.material.color.setScalar(1+.28*Math.pow(Math.max(0,cos(t*2.1)),12));
    garland.instanceMatrix.needsUpdate=true;
    for(const {s,bird,buds} of side){
      // Wait for the canopy reveal to finish before settling on the branch.
      const arrival=5.85+(s>0?.32:0);
      const settle=ease(t,arrival,.82);
      bird.visible=t>arrival;
      bird.material.opacity=ease(t,arrival,.52);
      bird.position.set(s*.253,.383+.048*(1-settle),.03);
      bird.rotation.z=s*.13*(1-settle);
      bird.scale.setScalar(.86+.14*settle);
      bird.scale.x*=-s;
      for(const {slot,f,i,red} of buds){
        const g=ease(t,4.5+f*.98+s*.09,.45);
        const bend=4*f*(1-f);
        pose.position.set(s*.212*(1-f),.413+.123*f-bend*(.114+.006*sin(t*2+s)*Math.exp(-age*.5)),.03-.044*f+bend*(.062+.008*sin(t*1.65+s))+(red?.009:.002*sin(i*5)));
        if(i===19)(s<0?left:right).copy(pose.position);
        pose.rotation.z=i*2.4+.08*sin(t*2+i);
        pose.scale.setScalar(g*(red?.046:.035+.004*sin(i*7)));
        pose.updateMatrix();
        garland.setMatrixAt(slot,pose.matrix);
      }
    }
    // Pin both ends to the animated blossoms, even during the reveal.
    const drop=ease(t,5.6,1.28);
    chain.visible=pivot.visible=drop>0;
    if(drop>0){
      const k=ease(t,5.6,.52);
      pivot.position.set(.008*sin(age*4.2)*Math.exp(-age*1.22),.437-.094*drop,.047+.012*drop);
      pivot.rotation.set(0,.095*sin(age*2.4)*Math.exp(-age*.68),-.05*sin(age*4.2)*Math.exp(-age*1.22));
      pivot.scale.setScalar(k);
      pivot.updateMatrix();
      strand(left,-1,k);
      strand(right,1,k);
      chain.instanceMatrix.needsUpdate=true;
    }
  };
}

export function makeGarden(root,arch,atlas){
  arch.colorSpace=atlas.colorSpace=T.SRGBColorSpace;
  arch.anisotropy=atlas.anisotropy=4;
  const grow=canopy(root,arch);
  const stage=new T.Group();
  stage.position.y=base;stage.rotation.x=lean;
  root.add(stage);
  const necklace=jewels(stage,atlas);
  const updates=[];
  for(const s of [-1,1]){
    {
      const sprig=cutout(root,atlas,[143,665,355,534],.112,.43,.97);
      sprig.position.set(.421*s,base,.004);
      updates.push(t=>{
        const f=ease(t,1.9,1.45);
        sprig.scale.set(-s*f,f,f);
        sprig.rotation.set(1.58*f+.035*sin(t+s),0,s*(.24+.032*cos(t*1.4+s)));
      });
    }
    for(let i=0;i<6;i++){
      const bloom=cutout(root,atlas,[746,740,379,366],.019+.012*(.5+.5*sin(i*2+s)));
      const shade=new T.Mesh(bloom.geometry,new T.MeshBasicMaterial({map:atlas,color:0x502600,transparent:true,depthWrite:false}));
      root.add(shade);shade.renderOrder=-2;
      updates.push(t=>{
        const dt=t-5.4-i*1.21-s*.37;
        const a=(Math.max(0,dt)%9)/9;
        const f=Math.min(1,a*2.05),u=1-f;
        const z=.004+.46*u;
        const x=s*(.304+.068*sin(i*7+s)+.052*u*sin(f*8+i));
        const y=.36-f*(.39+.28*cos(i*2.4))+.03*u*sin(f*11);
        const k=ease(a,0,.072)*(1-ease(a,.85,.15));
        bloom.position.set(x,y,z);bloom.scale.setScalar(k);
        bloom.rotation.set(u*(1+sin(f*10+i)),u*cos(f*9+s),f*4+i);
        shade.position.set(x-.25*z,y-.42*z,.001);
        shade.rotation.z=bloom.rotation.z;shade.scale.setScalar(k);
        shade.material.opacity=.31*ease(f,.8,.2);
      });
    }
  }
  return (time,angle)=>{
    grow(time,angle);
    necklace(time);
    for(const update of updates)update(time);
  };
}


