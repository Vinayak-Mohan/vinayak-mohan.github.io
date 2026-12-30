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

function border(root,atlas,time){
  const frame=foliage(root,atlas,time);
  cornerLotuses(root,time);
  for(const side of [-1,1])for(const end of [-1,1]){
    const start=end>0?1.66:3.58;
    const x=.42*side,y=.416*end;
    // Long sprays follow the side margins. A shorter one turns the corner.
    for(const alongSide of [true,false]){
      const direction=alongSide?(end>0?PI:0):side*PI/2;
      const steps=alongSide?5:3;
      for(let i=0;i<steps;i++){
        const turn=(i%2?1:-1)*side*end;
        const d=.018+.032*i;
        const stem=point(x-(alongSide?0:d*side),y-(alongSide?d*end:0),.007);
        const when=start+.13*i;
        const roll=direction+.39*turn;
        frame.add(i===steps-1?5:i%2,stem,.085-.006*i,when,.36*cos(roll),.36*sin(roll),roll);
        if(i===1||i===3){
          const bud=stem.clone();
          bud.z=.026;
          frame.add(4,bud,.037,when+.45,.2,-.22*side,i);
        }
      }
    }
    frame.add(3,point(x,y,.028),end>0?.021:.03,start+.73,0,0,side);
  }
  frame.build();
}
export function createBorder(root,atlas){
  atlas.colorSpace=T.SRGBColorSpace;
  atlas.anisotropy=4;
  const time={value:0};
  border(root,atlas,time);
  return seconds=>{time.value=seconds};
}
