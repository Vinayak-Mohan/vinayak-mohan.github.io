import {growCanopy} from './ar-botany.js?v=pearls1';
import * as T from 'three';

const ease=(t,a,d)=>T.MathUtils.smoothstep(t,a,a+d);
const {sin,cos,PI}=Math;
const base=.247, lean=.96;
// A soft footprint under the raised stems, confined to the paper.
function shade(root,atlas){
  const group=new T.Group();
  root.add(group);
  for(const side of [-1,1]){
    const shadow=cutout(group,atlas,[143,665,355,534],.105,.43,.97,-4);
    shadow.material.color.set(0x542109);
    shadow.material.depthWrite=false;
    shadow.position.set(side*.423,base,.001);
    shadow.rotation.z=side>0?2.65:-2.65;
  }
  return t=>{
    for(const mesh of group.children)mesh.material.opacity=.25*ease(t,1.5,1.6);
  };
}
// Atlas regions share a single GPU texture. Pivots are the feet, bail or stem.
function cutout(parent,atlas,[x,y,w,h],width,px=.5,py=.5,order=4){
  const segments=width>.08 && width<.12 ? 8 : 1;
  const geo=new T.PlaneGeometry(width,width*h/w,segments,segments);
  // Give the enamel a convex face and retain the original attachment point.
  const vertices=geo.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const u=geo.attributes.uv.getX(i),v=1-geo.attributes.uv.getY(i);
    const lift=sin(PI*u)*sin(PI*v)-sin(PI*px)*sin(PI*py);
    if(segments>1)vertices.setZ(i,width*.13*lift);
  }
  geo.translate(width*(.5-px),width*h/w*(py-.5),0);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,(x+w*uv.getX(i))/1280,1-(y+h*(1-uv.getY(i)))/1280);
  const m=new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide,transparent:true,alphaTest:.024});
  m.forceSinglePass=true;
  const obj=new T.Mesh(geo,m);
  obj.renderOrder=order;
  parent.add(obj);
  return obj;
}

function jewels(stage,atlas){
  const pivot=new T.Group();
  stage.add(pivot);
  pivot.position.set(0,.53,.019);
  const charm=cutout(pivot,atlas,[780,79,320,488],.091,.5,.083);
  const chain=new T.InstancedMesh(new T.TorusGeometry(.005,.0018,5,12),new T.MeshBasicMaterial({color:0xe8ab43}),20);
  const pose=new T.Object3D();
  for(let i=0;i<20;i++){
    pose.position.set(0,-i*.008,0);
    pose.scale.set(i%2?.45:1,1.37,1);
    pose.updateMatrix();chain.setMatrixAt(i,pose.matrix);
  }
  chain.frustumCulled=false;
  pivot.add(chain);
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
    const bird=cutout(stage,atlas,[147,134,402,417],.108,.59,.71);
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
    pivot.rotation.z=.117*sin(age*4.4)*Math.exp(-age*.83)+.014*sin(age*1.63);
    const drop=ease(t,5.6,1.65);
    pivot.visible=drop>0;
    chain.count=Math.ceil(20*drop);
    charm.position.y=-.157*drop;
    charm.scale.setScalar(ease(t,5.6,.76));
    charm.rotation.y=.22*sin(age*2.7)*Math.exp(-age*.3)+.07*sin(t);
    charm.material.color.setScalar(1+.28*Math.pow(Math.max(0,cos(t*2.1)),12));
    garland.instanceMatrix.needsUpdate=true;
    for(const {s,bird,buds} of side){
      const k=ease(t,3.58+s*.17,1.14), hop=1-k;
      bird.position.set(s*(.253+.097*hop),.386+.084*hop+.035*sin(PI*k),.022+.047*hop);
      bird.scale.set(-s*k,k,k);
      bird.rotation.z=s*(.19*hop+.042*sin(t*2.15+s)+.112*Math.pow(Math.max(0,sin(t*1.5+s)),14));
      for(const {slot,f,i,red} of buds){
        const g=ease(t,4.5+f*.98+s*.09,.45);
        const bend=4*f*(1-f);
        pose.position.set(s*.212*(1-f),.413+.123*f-bend*(.114+.006*sin(t*2+s)*Math.exp(-age*.5)),.036+bend*(.036+.008*sin(t*1.65+s))+(red?.009:.002*sin(i*5)));
        pose.rotation.z=i*2.4+.08*sin(t*2+i);
        pose.scale.setScalar(g*(red?.046:.035+.004*sin(i*7)));
        pose.updateMatrix();
        garland.setMatrixAt(slot,pose.matrix);
      }
    }
  };
}

export function makeGarden(root,botany,atlas){
  botany.colorSpace=atlas.colorSpace=T.SRGBColorSpace;
  botany.anisotropy=atlas.anisotropy=4;
  const shadows=shade(root,atlas);
  const stage=new T.Group();
  stage.position.y=base;stage.rotation.x=lean;
  root.add(stage);
  const grow=growCanopy(root,stage,botany);
  const necklace=jewels(stage,atlas);
  const updates=[];
  for(const s of [-1,1]){
    for(let i=0;i<6;i++){
      const bloom=cutout(root,atlas,[746,740,379,366],.019+.012*(.5+.5*sin(i*2+s)));
      const shade=new T.Mesh(bloom.geometry,new T.MeshBasicMaterial({map:atlas,color:0x502600,transparent:true,depthWrite:false}));
      root.add(shade);shade.renderOrder=-2;
      updates.push(t=>{
        const dt=t-5.4-i*1.21-s*.37;
        const a=(Math.max(0,dt)%9)/9;
        const f=Math.min(1,a*2.05),u=1-f;
        const z=.004+.41*u;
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
  return time=>{
    grow(time);
    shadows(time);
    necklace(time);
    for(const update of updates)update(time);
  };
}






