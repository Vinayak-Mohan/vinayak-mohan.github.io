import * as T from 'three';


const tiles=[
  [19,33,593,575,.5,.5], [633,42,590,562,.5,.5],
  [14,654,591,557,.5,.5], [635,634,585,580,.5,.8]
];

// Curve each surface along its central vein. Instance transforms carry the
// depth and orientation of each stem, so the foliage stays fixed on tilt.
export function foliage(parent,atlas,time,cut){
  const items=[];
  function add(tile,center,size,when,pitch,yaw,roll,front=0){
    const [x,y,w,h,px,py]=tiles[tile];
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll));
    matrix.scale(new T.Vector3(size*w/h,size,size));
    matrix.setPosition(center);
    items.push({matrix,region:[x,y,w,h],shape:[px,1-py,when,tile+front*20]});
  }
  function build(){
    const geometry=new T.PlaneGeometry(1,1,8,8);
    for(const key of ['region','shape']){
      const values=items.flatMap(item=>item[key]);
      geometry.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),4));
    }
    const material=new T.ShaderMaterial({
      uniforms:{time,cut,atlas:{value:atlas}},side:T.DoubleSide,
      vertexShader:`
        attribute vec4 shape,region;
        uniform float time,cut;
        varying vec2 tex;
        varying float light;
        void main(){
          tex=(region.xy+vec2(uv.x,1.-uv.y)*region.zw)/1254.;
          tex.y=1.-tex.y;
          float tile=mod(shape.w,20.);
          float open=smoothstep(shape.z,shape.z+.64,time)*(1.-cut*step(20.,shape.w));
          vec2 v=uv-shape.xy;
          float d=dot(v,v);
          float leaf=step(2.5,tile);
          float cup=mix(.29-.99*d,.16*sin(v.y*3.14)-.47*v.x*v.x,leaf);
          vec3 local=vec3(v,cup*open+.56*(1.-open)*v.y)*open;
          vec4 p=instanceMatrix*vec4(local,1.);
          if(shape.w>=20.){
            p.x=mix(sign(instanceMatrix[3].x)*.406,p.x,1.-cut);
            if(instanceMatrix[3].z<.81)p.x+=.03*(.844-instanceMatrix[3].z)*sin(1.8*time+3.*instanceMatrix[3].x);
          }
          vec3 n=normalize(normalMatrix*mat3(instanceMatrix)*vec3(v.x,v.y-.16*leaf,1.));
          light=1.04+.22*n.y+.14*pow(max(0.,dot(n,normalize(vec3(-.35,.22,.91)))),10.);
          p.z*=1.21;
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



