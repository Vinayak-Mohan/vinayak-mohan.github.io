import {makeLotuses} from './ar-lotus.js?v=petal2';
import * as T from 'three';
const clamp=T.MathUtils.clamp;
function fade(t,a,b){
  const u=clamp((t-a)/(b-a),0,1);
  return u*u*u*(10+u*(6*u-15));
}
const vertex=`varying vec2 v;
void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
function surface(parent,geometry,uniforms,shader,order){
  const m=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,vertexShader:vertex,fragmentShader:shader
  }));
  m.renderOrder=order;
  parent.add(m);
  return m;
}

// Real relief at the lotus and barrel, with the suspension axis at local y=0.
function setting(){
  const g=new T.PlaneGeometry(.8,1,56,68);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)-.445;
    const boss=Math.exp(-42*(x*x+(y+.31)**2));
    const barrel=Math.exp(-850*y*y);
    p.setXYZ(i,x,y,.048*boss+.026*barrel+.014*(1-6*x*x));
  }
  g.computeVertexNormals();
  return g;
}

const jewellery=`
  varying vec2 v;
  uniform sampler2D art;
  uniform float t,turn,show;
  void main(){
    vec4 tex=texture2D(art,v);
    if(tex.a<.012)discard;
    float metal=smoothstep(.12,.55,tex.g);
    float light=v.x+.33*v.y+.18*turn;
    float pass=light+ .46-(t-12.94)*.7;
    float flash=exp(-76.*pass*pass)+.6*exp(-160.*pow(abs(pass+1.24),2.));
    float glint=pow(max(0.,cos(9.*light+1.3*t)),16.);
    vec3 rgb=tex.rgb*(.96+.06*cos(6.*light-t));
    rgb+=vec3(.45,.47,.54)*metal*(.25*glint+flash)*(.5+tex.r*.5);
    vec2 d=v-vec2(.49+.019*turn,.645);
    rgb+=vec3(.72,.40,.30)*exp(-1300.*dot(d,d))*(.5+.5*sin(t*3.));
    gl_FragColor=vec4(rgb,tex.a*show);
  }`;

export function makeThali(parent,art){
  const uniforms={art:{value:art},t:{value:0},turn:{value:0},show:{value:1}};
  const pendant=surface(parent,setting(),uniforms,jewellery,7);
  pendant.material.depthTest=false;
  const focus=surface(parent,new T.PlaneGeometry(1,.986),{
    t:uniforms.t,weight:{value:0},centre:{value:new T.Vector2()}
  },`
    varying vec2 v;
    uniform float t,weight;
    uniform vec2 centre;
    void main(){
      vec2 p=v-.5;
      float r=length(p);
      float a=atan(p.y,p.x+.00001);
      vec2 q=abs(p)-vec2(.363,.362);
      float distanceToFrame=length(max(q,0.))+min(max(q.x,q.y),0.)-.019;
      float edge=1.-smoothstep(-.003,.003,distanceToFrame);
      float rays=pow(.5+.5*cos(a*48.+.44*sin(12.*a+t*.42)),6.);
      float scallop=.293+.016*cos(16.*a+t*.13);
      float lace=exp(-520.*abs(r-scallop))+.52*exp(-530.*abs(r-scallop-.01));
      float aureole=exp(-18.*r*r);
      vec3 wine=mix(vec3(.145,.019,.055),vec3(.47,.105,.094),aureole);
      vec3 gold=vec3(1.,.68,.27);
      wine+=gold*(.28*lace+.105*rays*aureole+.22*exp(-32.*r*r));
      float trim=exp(-640.*abs(distanceToFrame+.013))+.5*exp(-720.*abs(distanceToFrame+.021));
      wine+=gold*(.72*trim+.10*pow(.5+.5*cos(32.*a-t*.24),10.)*exp(-145.*abs(r-.298)));
      vec2 d=p-centre;
      float shade=.39*exp(-dot(d,d)*430.);
      float occlusion=1.-smoothstep(.16,.305,length(p+vec2(.014,.028)));
      wine*=1.-.62*occlusion*weight;
      gl_FragColor=vec4(mix(vec3(.2,.06,.012),wine,weight),max(shade,weight*edge));
    }`,2);
  focus.position.z=.001;
  const lotus=makeLotuses(parent);
  // The chain follows the two moving ends of the barrel. Orient each oval link
  // along its own tangent and alternate its roll as in a cable chain.
  const n=76;
  const chain=new T.InstancedMesh(new T.TorusGeometry(1,.35,5,12),
    new T.ShaderMaterial({transparent:true,vertexShader:`
      varying vec3 N;
      varying float seed;
      void main(){
        mat3 m=mat3(instanceMatrix);
        N=normalize(normalMatrix*m*normal);
        seed=float(gl_InstanceID);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,fragmentShader:`
      varying vec3 N;
      varying float seed;
      uniform float t;
      void main(){
        float k=dot(normalize(N),normalize(vec3(sin(t),.75,.63)));
        vec3 c=mix(vec3(.45,.16,.008),vec3(1.,.75,.25),.5+.5*k);
        c+=vec3(.31,.44,.75)*pow(abs(k),7.);
        c+=.3*pow(max(0.,cos(seed*.13-t*2.)),14.);
        gl_FragColor=vec4(c,1.);
      }`,uniforms:{t:uniforms.t}}),2*n);
  chain.frustumCulled=false;
  chain.renderOrder=6;
  // Chain and pendant form the front jewellery layer throughout the bloom.
  chain.material.depthTest=false;
  chain.material.depthWrite=false;
  parent.add(chain);
  const link=new T.Object3D(),delta=new T.Vector3(),end=new T.Vector3();
  const points=Array.from({length:n+1},()=>new T.Vector3());
  const resting=new T.CatmullRomCurve3([[0,749],[43,710],[158,701],[327,699],[415,677],[458,560],[464,154]]
    .map(([x,y])=>new T.Vector3(x/1280,(631-y)/1280,.012))).getSpacedPoints(n);

  return (t,tilt,view)=>{
    uniforms.t.value=t;
    lotus(t,view);
    const open=fade(t,10.95,12.25);
    pendant.visible=focus.visible=chain.visible=open>0;
    if(!open)return;
    const lift=fade(t,11.92,14.24),rest=fade(t,16.04,17.62);
    const up=lift-rest,age=Math.max(0,t-12);
    const size=open*(.041+.189*up+.004*rest);
    const z=.006+.19*up+.01*rest;
    const swing=Math.sin(age*3.4)*Math.exp(-.38*age);
    const roll=.26*swing+.026*Math.sin(2*t);
    const turn=up*(.31*Math.sin(age*1.79)+.25*swing);
    const x=up*(.033*swing+.006*Math.sin(age*1.78));
    const y=-.092+.184*up;
    const dx=clamp(view.x/view.z,-.9,.9),dy=clamp(view.y/view.z,-.9,.9);
    pendant.position.set(x+dx*z,y+dy*z,z);
    pendant.scale.setScalar(size);
    pendant.rotation.set(-Math.atan(dy)*(.36+.62*up),Math.atan(dx)*up+turn,roll-.32*(1-lift),'YXZ');
    pendant.updateMatrix();
    uniforms.turn.value=turn+dx;
    uniforms.show.value=open;
    focus.material.uniforms.weight.value=fade(t,11.84,13.18)-fade(t,16.35,17.54);
    focus.material.uniforms.centre.value.set(x+.008,y-size*.49-.008);
    const reveal=fade(t,11.15,13.89)*(1-fade(t,16.06,17.53));
    chain.visible=reveal>0;
    if(!chain.visible)return;
    for(const side of [-1,1]){
      end.set(.129*side,0,.026).applyMatrix4(pendant.matrix);
      for(let i=0;i<=n;i++){
        const u=i/n,b=1-u;
        const loop=Math.sin(u*Math.PI);
        const v=resting[i],depth=b*end.z+.012*u+.087*loop*up;
        const cx=.344*(u+.082*loop),cy=.354*u*u;
        points[i].set(end.x*b+side*T.MathUtils.lerp(v.x,cx,up)+dx*(depth-b*end.z),
          end.y*b+T.MathUtils.lerp(v.y+.092*b,cy+.125*loop*.23,up)+dy*(depth-b*end.z),
          depth);
      }
      for(let i=0;i<n;i++){
        const u=i/n;
        delta.subVectors(points[i+1],points[i]);
        const width=(.002+.0035*up)*Math.max(.0001,fade(reveal,u-.035,u+.009));
        link.position.lerpVectors(points[i],points[i+1],.5);
        link.rotation.set(i%2?.97:.14,-Math.atan2(delta.z,Math.hypot(delta.x,delta.y)),Math.atan2(delta.y,delta.x),'ZYX');
        link.scale.set(Math.max(.00001,delta.length()*.59*width/(.002+.0035*up)),width,width);
        link.updateMatrix();
        chain.setMatrixAt(i+(side>0?n:0),link.matrix);
      }
    }
    chain.instanceMatrix.needsUpdate=true;
  };
}




