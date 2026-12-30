import {jewellery} from './ar-jewellery.js?v=pearls1';
import * as T from 'three';

const {sin,cos,PI}=Math;
const point=(x,y,z)=>new T.Vector3(x,y,z);

// Build the stems once in card units. A ring's start time controls when
// its radius opens, including where the smaller branches join the trunk.
function branches(stage,time,ornaments){
  const positions=[],normals=[],birth=[],indices=[];
  function twig(points,start,duration,radius){
    const curve=new T.CatmullRomCurve3(points);
    const segments=points.length*5;
    const frames=curve.computeFrenetFrames(segments,false);
    const sides=8;
    for(let i=0;i<=segments;i++){
      const f=i/segments;
      const center=curve.getPointAt(f);
      const width=radius*(1-.69*f);
      const offset=positions.length/3;
      for(let j=0;j<sides;j++){
        const theta=2*PI*j/sides;
        const normal=frames.normals[i].clone().multiplyScalar(cos(theta))
          .addScaledVector(frames.binormals[i],sin(theta));
        positions.push(...center.toArray());
        normals.push(...normal.toArray());
        birth.push(start+duration*f,width);
        if(i){
          const a=offset+j,b=offset+(j+1)%sides;
          indices.push(a-sides,b-sides,a,b-sides,b,a);
        }
      }
    }
    return curve;
  }
  for(const sign of [-1,1]){
    const start=1.32+.09*sign;
    const trunk=twig([
      [.423,0,0],[.422,.084,.038],[.38,.16,.065],[.403,.28,.014],
      [.365,.405,-.052],[.342,.49,-.045],[.256,.533,.026],
      [.171,.557,.076],[.091,.611,.015],[0,.59,0]
    ].map(([x,y,z])=>point(x*sign,y,z)),start,3.22,.0105);
    // Position the bird's perch and the garland suspension on the same branch.
    const forks=[
      [.09, [.46,.152,.091],[.505,.178,.115]],
      [.17, [.328,.156,.104],[.298,.21,.125]],
      [.25, [.49,.231,-.025],[.503,.296,-.068]],
      [.32, [.325,.335,.024],[.253,.383,.022],[.212,.413,.036],[.145,.426,.009]],
      [.40, [.443,.385,.028],[.484,.411,.072]],
      [.49, [.423,.515,-.103],[.444,.545,-.124]],
      [.59, [.248,.487,.100],[.192,.48,.129]],
      [.68, [.226,.617,-.052],[.184,.649,-.079]],
      [.78, [.076,.567,.051],[.048,.542,.033],[.022,.542,.026],[0,.53,.019]],
      [.87, [.061,.641,.058],[.028,.642,.084]]
    ];
    for(let i=0;i<forks.length;i++){
      const [at,...points]=forks[i];
      const when=start+at*3.22;

      const stem=twig([trunk.getPointAt(at),...points.map(([x,y,z])=>point(sign*x,y,z))],when,i===3 ? .49 : .87,i===3 || i===8 ? .005 : .0037);
      if(i===8)continue;
      for(let j=0;j<3;j++){
        const f=.22+j*.35;
        const turn=(j%2?1:-1)*sign;
        const size=.069+.018*cos(i*9+j);
        ornaments.add((i+j)%7===0?2:(i+j)%2,stem.getPointAt(f),size,when+f*.88,
          .66*sin(i*4+j),.83*cos(i+j*3),turn*(.65+.61*sin(i*3+j))-.43*sign);
      }
      if(i!==3 && i!==7 && i!==8){
        ornaments.add(i%3===0?3:4,stem.getPointAt(.79),i%3===0?.061:.048,when+.87,.42*sin(i),sign*.44,.8*i);
        ornaments.add(5,stem.getPointAt(.56),.055,when+.57,-.45,sign*.43,sign*.82);
      }
    }
    for(let i=0;i<22;i++){
      const f=.043+i*.041;
      const turn=i%2?1:-1;
      ornaments.add(i%9===1?2:i%2,trunk.getPointAt(f),.097+.018*sin(i*5),start+f*3.22,
        .77*sin(i*8),.53*cos(i*3),sign*(f*1.27+turn*1.02));
    }
    for(const f of [.16,.38,.59,.78,.93]){
      const center=trunk.getPointAt(f);
      center.z+=.024;
      ornaments.add(f===.38||f===.78?3:4,center,.067,start+f*3.22+.4,-.29,sign*.21,f*9);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('growth',new T.Float32BufferAttribute(birth,2));
  geometry.setIndex(indices);
  const metal=new T.ShaderMaterial({
    uniforms:{time},side:T.DoubleSide,
    vertexShader:`
      uniform float time;
      attribute vec2 growth;
      varying vec3 n;
      void main(){
        vec3 p=position+normal*growth.y*smoothstep(growth.x,growth.x+.3,time);
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 n;
      void main(){
        vec3 N=normalize(n);
        float diffuse=.5+.5*dot(N,normalize(vec3(-.5,.8,.3)));
        float shine=pow(abs(dot(N,normalize(vec3(-.32,.53,.79)))),14.);
        vec3 gold=mix(vec3(.17,.037,.006),vec3(.97,.49,.085),diffuse);
        gl_FragColor=vec4(gold+vec3(1.,.86,.53)*shine,1.);
        #include <colorspace_fragment>
      }`
  });
  stage.add(new T.Mesh(geometry,metal));
}

// Isolated regions of garden-botany, with the anchor at the actual stem.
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

function border(root,atlas,time){
  const frame=foliage(root,atlas,time);
  for(const s of [-1,1]){
    for(const end of [-1,1]){
      const x=.426*s,y=.422*end;
      const at=end>0?1.6:3.94;
      frame.add(6,point(x,y,.019),.086,at,-.18*end,0,end>0?PI:0);
      for(const axis of [0,1]){
        const turn=axis?s*PI/2:end>0?PI:0;
        for(let i=0;i<3;i++){
          const distance=.039+.033*i;
          frame.add(i===1?0:2,point(x-s*axis*distance,y-end*(1-axis)*distance,.012),
            .063,at+.08*i,.19*s,.21*end,turn+(i%2?-.48:.48)*s*end);
        }
        frame.add(4,point(x-s*axis*.111,y-end*(1-axis)*.111,.021),.037,at+.33,.12,.24,s);
      }
    }
    for(let i=0;i<5;i++){
      const y=.154-i*.098;
      const start=2.3+i*.34;
      frame.add(i===2?6:7,point(.43*s,y,.009),i===2?.059:.032,start,0,0,s*PI/2);
      for(const direction of [-1,1]){
        frame.add(i%2?2:0,point(.43*s,y+.012*direction,.006),.042,start+.11,
          .34*direction,.18*s,(direction===1?0:PI)+.44*s);
      }
    }
    for(let i=1;i<=4;i++){
      const top=.07*i*s;
      frame.add(7,point(top,.424,.009),.024,1.35+.11*i,0,0,0);
      frame.add(2,point(top,.422,.005),.055,1.42+.11*i,.15,0,-s*1.5);
      const x=i*.071*s;
      frame.add(i===2?4:7,point(x,-.424,.012),i===2?.041:.029,4.35-.13*i,0,0,.4*i);
      frame.add(2,point(x,-.429,.007),.051,4.24-.13*i,.12,0,s*1.45);
    }
  }
  frame.add(6,point(0,.424,.015),.066,1.22,.06,0,PI);
  frame.add(6,point(0,-.424,.019),.079,4.41,-.18,0,0);
  jewellery(root,frame,time);
  frame.build();
}

export function growCanopy(root,stage,atlas){
  const time={value:0};
  const canopy=foliage(stage,atlas,time);
  branches(stage,time,canopy);
  canopy.build();
  border(root,atlas,time);
  return seconds=>{time.value=seconds};
}




