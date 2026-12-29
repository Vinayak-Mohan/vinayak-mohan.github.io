import {Matrix4, Vector3, Quaternion, MathUtils} from 'three';

// Work in card widths so the tuning is independent of the target resolution.
export function createPoseFilter(anchor) {
  const raw=new Matrix4(), scale=new Vector3(), size=new Vector3();
  const position=new Vector3(), goal=new Vector3(), sample=new Vector3();
  const orientation=new Quaternion(), target=new Quaternion(), rotation=new Quaternion();
  let ready=false, suspect=false, last=0;
  return {
    accept(matrix,centre,reset){
      raw.fromArray(matrix).multiply(centre).decompose(sample,rotation,scale);
      rotation.normalize();
      const width=centre.elements[0];
      if(![...sample,...rotation,...scale].every(Number.isFinite)||sample.z>=0||scale.x<width*.65) return false;
      size.setScalar(width);
      if(reset||!ready){
        position.copy(sample);
        orientation.copy(rotation);
        last=0;
        ready=true;
      } else if(!suspect && (goal.distanceTo(sample)>width*.12 || target.angleTo(rotation)>.24)){
        // Require another observation before following a sudden tracking jump.
        suspect=true;
        return true;
      }
      suspect=false;
      goal.copy(sample);
      target.copy(rotation);
      return true;
    },
    render(now){
      if(!ready)return;
      const dt=MathUtils.clamp((now-last)*.001,0,.05);
      last=now;
      const move=position.distanceTo(goal)/size.x, turn=orientation.angleTo(target);
      const follow=(d,threshold,range,tau)=>d<=threshold?0:
        (1-Math.exp(-dt/MathUtils.lerp(tau,.012,MathUtils.smoothstep(d,threshold,range))))*(1-threshold/d);
      position.lerp(goal,follow(move,.00085,.014,.085));
      orientation.slerp(target,follow(turn,.0024,.036,.12));
      anchor.matrix.compose(position,orientation,size);
      anchor.matrixWorldNeedsUpdate=true;
    }
  };
}
