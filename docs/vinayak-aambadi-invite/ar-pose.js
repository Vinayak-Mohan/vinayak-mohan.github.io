import {Matrix4, Vector3, Quaternion, MathUtils} from 'three';

// Measure motion where guests see it. A change in tilt can move the far
// corners even when the centre is stationary. Units are projected card widths.
function corners(){
  return Array.from({length:4},()=>new Vector3());
}
function project(points,matrix,halfHeight){
  for(let i=0;i<4;i++){
    const p=points[i].set((i&1) ? .5 : -.5,(i&2) ? halfHeight : -halfHeight,0).applyMatrix4(matrix);
    if(p.z>=0)return false;
    p.divideScalar(-p.z);
  }
  return true;
}
function difference(a,b,range){
  let total=0;
  for(let i=0;i<4;i++)total+=a[i].distanceToSquared(b[i]);
  return Math.sqrt(total*.25)*range;
}

export function createPoseFilter(anchor){
  const raw=new Matrix4(),scale=new Vector3(),size=new Vector3();
  const position=new Vector3(),sample=new Vector3(),goal=new Vector3();
  const orientation=new Quaternion(),rotation=new Quaternion(),target=new Quaternion();
  const observed=corners(),filtered=corners(),previous=corners(),direction=corners();
  const step=new Vector3();
  const prior=new Vector3(),prediction=new Vector3();
  const priorRotation=new Quaternion(),predictedRotation=new Quaternion();
  let lead=0,interval=33;
  let ready=false,suspect=false,last=0,lastReading=0;
  return {
    accept(matrix,centre,reset,now=performance.now()){
      raw.fromArray(matrix).multiply(centre).decompose(sample,rotation,scale);
      rotation.normalize();
      const width=centre.elements[0];
      if(![...sample,...rotation,...scale].every(Number.isFinite)||sample.z>=0||scale.x<width*.65)return false;
      size.setScalar(width);
      raw.compose(sample,rotation,size);
      const halfHeight=centre.elements[13]/width;
      if(!project(observed,raw,halfHeight))return false;
      const range=-sample.z/width;
      if(reset||!ready||now-lastReading>350){
        goal.copy(sample);
        target.copy(rotation);
        position.copy(sample);
        orientation.copy(rotation);
        prior.copy(sample);
        priorRotation.copy(rotation);
        lead=0;
        last=0;
        ready=true;
        for(const d of direction)d.setScalar(0);
      }else{
        const jump=difference(observed,previous,range);
        if(jump>.115 || target.angleTo(rotation)>.24){
          lead=0;
          if(!suspect){
            suspect=true;
            return true;
          }
        }
        // Use a single gain for all axes to preserve the relationship between
        // rotation and translation. Consistent corner errors across observations
        // indicate a real tilt. Alternating estimates get a longer average.
        raw.compose(goal,target,size);
        project(filtered,raw,halfHeight);
        const error=difference(observed,filtered,range);
        let dot=0,norm=0;
        for(let i=0;i<4;i++){
          step.subVectors(observed[i],filtered[i]);
          dot+=direction[i].dot(step);
          norm+=direction[i].lengthSq();
          direction[i].lerp(step,.36);
        }
        const alignment=MathUtils.clamp(dot*range/(2*error*Math.sqrt(norm)+1e-10),0,1);
        const coherent=MathUtils.smoothstep(alignment,.1,.9);
        const motion=MathUtils.smoothstep(error,.0018,.021-.015*coherent);
        const dt=MathUtils.clamp(now-lastReading,8,95);
        const gain=(1-Math.exp(-dt/MathUtils.lerp(155,6,motion**.56)))*
          Math.max(0,1-.00048/Math.max(error,1e-8));
        interval=dt;
        lead=MathUtils.lerp(lead,(.24+.76*alignment)*motion,.5);
        prior.copy(goal);
        priorRotation.copy(target);
        goal.lerp(sample,gain);
        target.slerp(rotation,gain);
      }
      for(let i=0;i<4;i++)previous[i].copy(observed[i]);
      suspect=false;
      lastReading=now;
      return true;
    },
    render(now){
      if(!ready)return;
      const dt=MathUtils.clamp(now-last,0,75);
      last=now;
      const gain=1-Math.exp(-dt/9);
      // Bridge only a fraction of one camera frame while movement is consistent.
      const ahead=lead*MathUtils.clamp((now-lastReading+10)/interval,0,.8);
      prediction.lerpVectors(prior,goal,1+ahead);
      predictedRotation.copy(priorRotation).slerp(target,1+ahead);
      position.lerp(prediction,gain);
      orientation.slerp(predictedRotation,gain);
      anchor.matrix.compose(position,orientation,size);
      anchor.matrixWorldNeedsUpdate=true;
    }
  };
}






