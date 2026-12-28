import * as THREE from 'three';

const tau = 2 * Math.PI;
const rise = (t,start,duration) => THREE.MathUtils.smoothstep(t,start,start+duration);
const paperHeight = 1262/1280;

function layer(parent, map, width, height, order) {
  const material = new THREE.MeshBasicMaterial({map, transparent:true, depthWrite:false, side:THREE.DoubleSide});
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);
  mesh.renderOrder = order;
  parent.add(mesh);
  return mesh;
}

// A travelling foil reflection follows the red ink, including the fine stems.
function gilding(parent, ink) {
  const foil = new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{ink:{value:ink}, time:{value:0}, preview:{value:false}},
    vertexShader:`
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D ink;
      uniform float time;
      uniform bool preview;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv-.5;
        float a=texture2D(ink,vUv).a;
        float edge=max(abs(p.x),abs(p.y));
        float around=abs(atan(p.x,p.y))/3.141593;
        float delay=edge>.37 ? .35+around*2.2 : (p.y>.23 ? .05 : 2.5+vUv.x*1.1-p.y*3.);
        float wave=time-delay;
        float reveal=smoothstep(0.,.38,wave);
        float flash=exp(-pow(abs(wave-.38)*4.,2.));
        float shine=pow(max(0.,cos(13.*p.x+7.*p.y-time*2.3)),8.);
        vec3 gold=mix(vec3(.74,.34,.046),vec3(1.,.83,.39),.5+.5*sin(p.x*21.+p.y*31.-time));
        gold+=vec3(.3,.35,.52)*(flash+shine);
        float opacity=reveal*(.84+.16*shine)*(1.-smoothstep(13.,15.,time));
        if(preview){
          vec3 paper=vec3(1.,.937,.813)-.12*dot(p,p);
          gl_FragColor=vec4(mix(paper,mix(vec3(.5,.022,.092),gold,opacity),a),1.);
        } else gl_FragColor=vec4(gold,a*opacity);
      }`
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1,paperHeight),foil);
  sheet.renderOrder = -5;
  parent.add(sheet);
  return foil.uniforms;
}

// Curved petals share one geometry and one draw call for all four rosettes.
function garden(parent) {
  const geometry = new THREE.PlaneGeometry(1,1,8,12);
  const vertices = geometry.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const u=vertices.getX(i), v=vertices.getY(i)+.5;
    const width=Math.pow(Math.max(0,Math.sin(Math.PI*v)),.7);
    vertices.setXYZ(i,u*width*.64,v,.3*v*v+.38*u*u*width);
  }
  geometry.computeVertexNormals();
  const blooms = new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({
    side:THREE.DoubleSide,roughness:.58
  }),4*24+42);
  blooms.frustumCulled=false;
  parent.add(blooms);
  const pose = new THREE.Object3D();
  const colours = [0xa8123d,0xe54662,0xffdfae,0xffb849];
  const corners = [[-.433,.429],[.43,.43],[-.43,-.427],[.43,-.426]];
  for(let i=0;i< blooms.count;i++){
    const ring = i<96 ? Math.floor((i%24)/8) : i%3;
    blooms.setColorAt(i,new THREE.Color(colours[ring]));
  }
  return t=>{
    let index=0;
    for(const [x,y] of corners){
      const opening=rise(t,y>0?.7:2.1,1.65)*(1-rise(t,13,1.8));
      for(let j=0;j<24;j++){
        const ring=Math.floor(j/8);
        const angle=j*tau/8+ring*.39;
        pose.position.set(x,y,.005+ring*.006);
        pose.rotation.set(1.32-opening*(1.29-ring*.29)+.055*Math.sin(t*1.7+j),0,angle,'ZXY');
        pose.scale.setScalar(.067*opening*(1-ring*.23));
        pose.updateMatrix();
        blooms.setMatrixAt(index++,pose.matrix);
      }
    }
    for(let j=0;j<42;j++){
      const phase=j*2.39996;
      const age=((t*.145+j*.618)%1);
      const drift=.36*Math.cos(phase)+.056*Math.sin(age*6+phase);
      pose.position.set(drift,.42-age*.87,.018+.22*Math.sin(age*Math.PI)*(.55+.4*Math.sin(phase)));
      pose.rotation.set(phase+age*7,age*9,age*4+phase);
      pose.scale.setScalar((.012+j%4*.003)*Math.sin(age*Math.PI)*rise(t,2,2)*(1-rise(t,12,2)));
      pose.updateMatrix();
      blooms.setMatrixAt(index++,pose.matrix);
    }
    blooms.instanceMatrix.needsUpdate=true;
  };
}

// Each pair grows out of a corner bloom. The raised tips cast a silhouette
// outside the paper as the phone tilts, leaving the central type clear.
function tendrils(parent) {
  const ink=document.createElement('canvas');
  ink.width=1024;
  ink.height=256;
  const pen=ink.getContext('2d');
  const gold=pen.createLinearGradient(0,10,0,240);
  gold.addColorStop(0,'#b56825');
  gold.addColorStop(.38,'#fff3aa');
  gold.addColorStop(.7,'#cf7925');
  gold.addColorStop(1,'#ffdd87');
  pen.fillStyle=pen.strokeStyle=gold;
  pen.lineWidth=6;
  pen.lineCap='round';
  pen.stroke(new Path2D('M4 182 C215 -80 299 310 541 134 S913 27 959 99 C1020 195 885 233 875 150 C872 115 911 99 921 133'));
  for(const [x,y,angle] of [[121,103,-.72],[178,104,.97],[262,134,-.18],[365,174,1.03],[458,172,-1.35],[540,136,.2],[636,77,-.75],[690,55,.32],[805,42,.82]]){
    pen.save();
    pen.translate(x,y);
    pen.rotate(angle);
    pen.fill(new Path2D('M0 0 Q34 -45 92 -16 Q52 17 0 0'));
    pen.restore();
  }
  const texture=new THREE.CanvasTexture(ink);
  texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.ShaderMaterial({
    transparent:true,side:THREE.DoubleSide,depthWrite:false,
    uniforms:{art:{value:texture},growth:{value:0},time:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      uniform float time;
      void main(){
        vUv=uv;
        vec3 p=position;
        p.z+=uv.x*(.03+.015*sin(uv.x*7.-time*1.4));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      uniform float growth;
      varying vec2 vUv;
      void main(){
        vec4 c=texture2D(art,vUv);
        gl_FragColor=vec4(c.rgb,c.a*smoothstep(0.,.08,growth-vUv.x));
        #include <colorspace_fragment>
      }`
  });
  const ribbon=new THREE.PlaneGeometry(.41,.1025,32,1);
  ribbon.translate(.205,.022,0);
  for(const x of [-1,1]) for(const y of [-1,1]){
    for(const vertical of [false,true]){
      const scroll=new THREE.Mesh(ribbon,material);
      scroll.position.set(x*.43,y*.429,.009);
      scroll.rotation.z=vertical ? Math.PI/2 : 0;
      scroll.scale.set(vertical ? -y : -x,vertical ? -x : y,1);
      scroll.renderOrder=1;
      parent.add(scroll);
    }
  }
  return t=>{
    material.uniforms.time.value=t;
    material.uniforms.growth.value=1.1*rise(t,2.5,2.25)*(1-rise(t,12.4,2));
  };
}

function glints(parent) {
  const positions=new THREE.BufferAttribute(new Float32Array(96*3),3);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',positions);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{intensity:{value:0}},
    vertexShader:`
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=3.+7.*abs(sin(position.x*61.+position.y*40.));
      }`,
    fragmentShader:`
      uniform float intensity;
      void main(){
        vec2 d=abs(gl_PointCoord-.5);
        float star=max(0.,1.-2.*length(d)-36.*d.x*d.y);
        gl_FragColor=vec4(1.,.87,.48,star*intensity);
      }`
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=9;
  parent.add(points);
  return t=>{
    material.uniforms.intensity.value=rise(t,.15,.5)*(1-rise(t,13,1.6));
    for(let i=0;i<positions.count;i++){
      const a=i*2.39996+t*.21;
      const r=.44/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
      const h=(i*.618+t*.17)%1;
      positions.setXYZ(i,r*Math.cos(a)*(1-h*.21),r*Math.sin(a)*(1-h*.21),.006+h*.19);
    }
    positions.needsUpdate=true;
  };
}

export async function createLetter(parent) {
  const loader=new THREE.TextureLoader();
  const [ink,arch,...people]=await Promise.all([
    'letter-ink.png','ceremonial-arch.webp','couple-walking-rear-v2.webp',
    'couple-embrace-rear-v2.webp','couple-swing-rear-v2.webp'
  ].map(file=>loader.loadAsync('assets/'+file)));
  for(const map of [arch,...people]) map.colorSpace=THREE.SRGBColorSpace;
  const foil=gilding(parent,ink);
  const flowers=garden(parent);
  const scrolls=tendrils(parent);
  const light=new THREE.DirectionalLight(0xffefdc,2);
  light.position.set(-1,2,4);
  parent.add(new THREE.AmbientLight(0xffeddc,1.4),light);
  const stars=glints(parent);
  const theatre=new THREE.Group();
  parent.add(theatre);
  theatre.position.set(0,-.19,.015);
  const canopy=layer(theatre,arch,.66,.66*arch.image.height/arch.image.width,2);
  canopy.position.y=canopy.geometry.parameters.height/2;
  const figures=people.map(map=>{
    const figure=layer(theatre,map,.246,.246*map.image.height/map.image.width,4);
    figure.position.set(0,figure.geometry.parameters.height/2,.045);
    return figure;
  });
  const glow=document.createElement('canvas');
  glow.width=glow.height=256;
  const ctx=glow.getContext('2d');
  const fade=ctx.createRadialGradient(128,128,10,128,128,128);
  fade.addColorStop(0,'#fff2c6');fade.addColorStop(.61,'#ffe4b0ff');fade.addColorStop(1,'#ffcf7600');
  ctx.fillStyle=fade;ctx.fillRect(0,0,256,256);
  const haze=new THREE.CanvasTexture(glow);
  haze.colorSpace=THREE.SRGBColorSpace;
  const halo=layer(theatre,haze,.84,.7,1);
  halo.position.set(0,.22,-.008);
  const blessing=layer(parent,halo.material.map,.25,.25,-6);
  blessing.position.set(0,.307,.001);
  return {update(seconds,viewAngle,preview){
    const t=seconds%15;
    foil.time.value=t;
    foil.preview.value=preview;
    flowers(t);
    scrolls(t);
    stars(t);
    blessing.material.opacity=.7*rise(t,0,.4)*(1-rise(t,2,1.6));
    const open=rise(t,4.1,1.55)*(1-rise(t,12.95,1.65));
    theatre.visible=open>0;
    // Keep the pop-up legible when the phone looks straight down at the paper.
    theatre.rotation.x=Math.min(Math.PI/2,viewAngle+.41)*open;
    theatre.scale.setScalar(.75+.25*open);
    canopy.material.opacity=open;
    halo.material.opacity=open;
    figures.forEach((figure,i)=>{
      const entrance=rise(t,4.95+i*2.65,.65);
      figure.material.opacity=entrance*(1-rise(t,7.53+i*2.65,.5));
      figure.visible=figure.material.opacity>.001;
      figure.position.y=figure.geometry.parameters.height/2-.055*(1-entrance);
      figure.rotation.z=i===2?.035*Math.sin(2.4*t):0;
    });
  }};
}
