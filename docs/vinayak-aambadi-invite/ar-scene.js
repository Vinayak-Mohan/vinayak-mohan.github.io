import {inscription} from './ar-inscription.js?v=arch15';
import {createBorder} from './ar-botany.js?v=arch20';
import {makeGarden} from './ar-garden.js?v=arch20';
import * as THREE from 'three';

const paperHeight = 1262/1280;

// Measure distance along connected ink once. This makes the highlight follow
// curls and letter strokes even when they double back on themselves.
function traceMap(image) {
  const w=640,h=480;
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,320,170,w,h,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data;
  const distance=new Uint16Array(w*h), queue=new Int32Array(w*h);
  const timing=new Uint8Array(w*h);
  const neighbours=[1,-1,w,-w,w+1,w-1,-w+1,-w-1];
  // Visit the emblem from the crown down and the calligraphy from left to right.
  for(const [left,top,width,height,vertical] of [
    [250,4,137,123,true],[207,283,230,81,false],[285,370,67,30,false],[10,400,620,74,false]
  ]){
    for(let i=0;i<width*height;i++){
      const x=vertical?i%width:Math.floor(i/height);
      const y=vertical?Math.floor(i/width):i%height;
      const seed=(y+top)*w+left+x;
      if(distance[seed]||rgba[seed*4+3]<35)continue;
      let head=0,tail=1;
      queue[0]=seed;
      distance[seed]=1;
      let extent=0;
      while(head<tail){
        const k=queue[head++];
        extent=Math.max(extent,vertical?Math.floor(k/w)-top:k%w-left);
        for(const delta of neighbours){
          const q=k+delta;
          if(!distance[q]&&rgba[q*4+3]>=35){
            queue[tail++]=q;
            distance[q]=distance[k]+1;
          }
        }
      }
      const origin=vertical?y:x;
      for(let j=0;j<tail;j++){
        const k=queue[j];
        const along=origin+(extent-origin)*distance[k]/distance[queue[tail-1]];
        const axis=vertical?Math.floor(k/w)-top:k%w-left;
        timing[k]=Math.max(1,Math.min(255,255*(.8*along+.2*axis)/(vertical?height:width)));
      }
    }
  }
  // Give antialiased stroke edges the time of their nearest ink.
  for(let k=0;k<timing.length;k++){
    if(!distance[k])continue;
    for(const delta of neighbours)if(!distance[k+delta])timing[k+delta]=timing[k];
  }
  const tex=new THREE.DataTexture(timing,w,h,THREE.RedFormat);
  tex.needsUpdate=true;
  return tex;
}

// The mask contains only the printed vines, the emblem and the original script.
// Offset the relief in real depth, leaving the ink underneath on the paper.
function gilding(parent,ink) {
  const uniforms={cameraInk:{value:ink},projectCard:{value:new THREE.Matrix4()},trace:{value:traceMap(ink.image)},ink:{value:ink},time:{value:0},preview:{value:false},angle:{value:0}};
  const foil=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      uniform float time;
      varying vec2 vUv;
      void main(){
        vUv=uv;
        vec2 p=uv-.5;
        vec3 q=position;
        float lift=smoothstep(2.6,4.2,time)*(1.-smoothstep(5.,7.,time)*.72);
        float deity=1.-smoothstep(.045,.059,length(p-vec2(0.,.312)));
        q.z+=deity*.003*lift;
        q.xy+=deity*(p-vec2(0.,.312))*.008*lift;
        // The foil follows the ink plane. Raised objects have separate geometry.
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
      }`,
    fragmentShader:`
      uniform sampler2D ink,trace,cameraInk;
      uniform mat4 projectCard;
      float pigment(vec2 uv){
        vec3 c=texture2D(cameraInk,uv).rgb;
        return smoothstep(.045,.26,c.r-c.g);
      }
      uniform float time,angle;
      uniform bool preview;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv-.5;
        float edge=max(abs(p.x),abs(p.y));
        float a=texture2D(ink,vUv).a;
        bool frame=edge>.368;
        bool emblem=!frame && p.y>.223;
        vec2 d=p-vec2(-.002,.312);
        float radial=length(d);
        float phase=atan(d.y,d.x+.000001);
        float halo=(1.-smoothstep(.008,.063,radial))*smoothstep(.6,1.6,time);
        float rays=pow(.5+.5*cos(24.*phase-time*.5),4.);
        halo*=.25+.34*rays+.36*(1.-smoothstep(3.5,6.,time));
        float around=abs(atan(p.x+.000001,p.y))/3.141593;
        float line=1.-smoothstep(.004,.009,min(abs(edge-.382),abs(edge-.474)));
        float start=0.;
        vec2 lookup=(vec2(vUv.x,1.-vUv.y)*vec2(1280.,1262.)-vec2(320.,170.))/vec2(640.,480.);
        float path=texture2D(trace,lookup).r;
        if(frame){
          start=1.35+around*3.12+(1.-line)*(1.25+.38*sin(edge*32.+around*12.));
        }else if(emblem){
          start=.14+1.58*path;
        }else{
          start=p.y>.079?6.7+path*.85:(p.y>.049?7.35+path*.18:7.49+path*1.1);
        }
        float age=time-start;
        float reveal=smoothstep(0.,.19,age);
        float hot=1.-smoothstep(0.,.27,abs(age-.17));
        float sweep=pow(max(0.,cos(15.*p.x+6.*p.y-time*1.57+angle*5.)),12.);
        vec2 px=vec2(.0012,-.0012);
        float bevel=texture2D(ink,vUv+px).a-texture2D(ink,vUv-px).a;
        float grain=.5+.5*sin(67.*p.x+123.*p.y+sin(33.*p.y+time*.52)+angle*4.);
        float light=clamp(.17+.5*grain+.42*bevel+.74*sweep,0.,1.);
        vec3 gold=mix(vec3(.46,.18,.034),vec3(1.,.737,.24),light);
        gold=mix(gold,vec3(1.,.975,.764),max(hot,smoothstep(.81,1.,light)));
        float shimmer=1.-smoothstep(.0,.095,abs(around-mod(time*.21,1.72)+.14));
        float fill=frame?mix(.15,.61,line)+.58*hot+.68*shimmer:.98;
        if(frame) gold=mix(gold,vec3(1.,.86,.5),.72*shimmer);
        if(!frame&&!emblem) fill=.18+.75*max(sweep,hot)+.72*abs(bevel);

        float amount=reveal*fill;
        amount=min(1.,amount);
        vec3 wine=vec3(.48,.023,.106);
        float shadow=texture2D(ink,vUv+vec2(-.001,.002)).a*.47*reveal*(frame?.2:1.);
        if(!preview && !frame){
          vec4 q=projectCard*vec4(p.x,p.y*.986,0.,1.);
          vec2 uv=q.xy/q.w*.5+.5;
          vec2 delta=vec2(.85,-1.25)/vec2(textureSize(cameraInk,0));
          float area=emblem ? 1.-smoothstep(.045,.056,radial) : 1.-smoothstep(.061,.068,abs(p.y-.061));
          a=pigment(uv)*area;
          float lip=pigment(uv+delta);
          shadow=pigment(uv-delta)*area*.44*reveal;
          if(!emblem){
            amount=reveal*(.21+.79*max(1.-lip,max(sweep,hot)));
            gold=mix(wine,vec3(1.,.77,.34),max(1.-lip,max(sweep,hot)));
          }
        }
        float alpha=max(shadow,halo);
        vec3 color=mix(vec3(.26,.075,.012),vec3(1.,.79,.33),step(shadow,halo));
        if(preview){
          vec3 paper=vec3(1.,.95,.83)-.10*dot(p,p);
          color=mix(paper,color,alpha);
          color=mix(color,mix(wine,gold,amount),a);
          alpha=1.;
        }else{
          float coverage=a*amount;
          alpha=coverage+alpha*(1.-coverage);
          color=mix(color,gold,coverage/max(alpha,.00001));
        }
        // A translucent wine wash settles underneath the branches. Keep
        // the print visible near both edges and let the foil catch light.
        if(frame){
          float band=smoothstep(.38,.41,edge)*(1.-smoothstep(.451,.476,edge));
          float wash=band*smoothstep(1.37,2.34,time-around*2.7);
          float opacity=wash*(.74-.26*hot-.14*shimmer);
          vec3 velvet=mix(vec3(.203,.027,.074),vec3(.43,.11,.105),.32*grain+.38*a);
          float outAlpha=alpha+(1.-alpha)*opacity;
          color=mix(color*alpha,velvet,opacity)/max(.00001,outAlpha);
          alpha=outAlpha;
        }
        // Fade the ink beneath the moving inscription using the blank
        // side margins of the same camera frame to follow local lighting.
        float clearInk=smoothstep(6.92,7.68,time)*(1.-smoothstep(20.35,21.48,time));
        if(clearInk>0. && !frame){
          float field=1.-smoothstep(.284,.366,abs(p.x));
          field*=smoothstep(-.143,-.079,p.y)*(1.-smoothstep(.35,.372,p.y));
          float mask=field*clearInk;
          if(mask>0.){
            vec3 paper=vec3(1.,.95,.83)-.10*dot(p,p);
            if(!preview){
              vec4 l=projectCard*vec4(-.328,clamp(p.y,-.025,.3),0.,1.);
              vec4 r=projectCard*vec4(.328,clamp(p.y,-.025,.3),0.,1.);
              vec3 left=texture2D(cameraInk,l.xy/l.w*.5+.5).rgb;
              vec3 right=texture2D(cameraInk,r.xy/r.w*.5+.5).rgb;
              paper=mix(left,right,clamp(.5+p.x/.656,0.,1.));
              paper=mix(paper,vec3(1.,.925,.79),.24);
            }
            paper+=.045*exp(-18.*dot(p,p));
            alpha=mask+alpha*(1.-mask);
            color=mix(color,paper,mask/max(alpha,.00001));
          }
        }
        gl_FragColor=vec4(color,alpha);
      }`
  });
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(1,paperHeight,108,108),foil);
  sheet.renderOrder=-5;
  parent.add(sheet);
  return uniforms;
}

export async function createLetter(parent) {
  const fonts=Promise.allSettled([

    document.fonts.load('200px "Great Vibes"'),
    document.fonts.load('600 132px "Bodoni Moda"'),
    document.fonts.load('600 94px "DM Sans"'),
    document.fonts.load('italic 600 245px "Cormorant Garamond"')
  ]);
  const loader=new THREE.TextureLoader();
  const [ink,arch,botany,atlas,sprays,birdArt]=await Promise.all(['letter-ink.png','garden-arch.webp','garden-botany.webp','garden-jewels.webp','garden-sprays.webp','garden-songbird.webp'].map(name=>loader.loadAsync('assets/'+name)));
  const foil=gilding(parent,ink);
  const garden=makeGarden(parent,arch,atlas,birdArt);
  const border=createBorder(parent,botany,sprays);
  await Promise.race([fonts,new Promise(resolve=>setTimeout(resolve,1200))]);
  const lift=inscription(parent);
  return {inkImage:ink.image,update(t,angle,preview,view,frame,projection){
    // Only upload when the matched camera pose changes. Keep the frame on device.
    if(frame && foil.cameraInk.value===ink){
      const live=new THREE.CanvasTexture(frame);
      live.generateMipmaps=false;
      live.minFilter=THREE.LinearFilter;
      foil.cameraInk.value=live;
    }
    if(frame && !foil.projectCard.value.equals(projection)){
      foil.projectCard.value.copy(projection);
      foil.cameraInk.value.needsUpdate=true;
    }
    foil.time.value=t;
    foil.preview.value=preview;
    foil.angle.value=angle;
    garden(t,angle);
    border(t);
    lift(t);
  }};
}
