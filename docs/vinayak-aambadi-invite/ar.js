import {createPaperLock} from './ar-paper.js?v=plane5';
import * as THREE from 'three';
import {createLetter} from './ar-scene.js?v=plane5';

import {createPoseFilter} from './ar-pose.js?v=anchor3';
const video = document.querySelector('#camera');
const canvas = document.querySelector('#stage');
const matchedFrame=document.createElement('canvas');
matchedFrame.hidden=true;
matchedFrame.style.objectFit='cover';
video.after(matchedFrame);
const backdrop=matchedFrame.getContext('2d',{alpha:false});
const status = document.querySelector('#status');
const guide = document.querySelector('#guide');
const scene = new THREE.Scene();
const anchor = new THREE.Group();
scene.add(anchor);
const pose=createPoseFilter(anchor);
const camera = new THREE.PerspectiveCamera();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const preview = new URLSearchParams(location.search).has('preview');
let renderer, letter, tracker, stream, generation = 0;
let paperLocked=false;
let startTime = 0, lostTime = 0;
let targetData, staticFrame=false;

function resize() {
  const aspect = canvas.clientWidth / canvas.clientHeight;
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = aspect;
  if (tracker) {
    // Match the centre crop applied to the camera by object-fit: cover.
    const crop = Math.min(1, tracker.inputWidth / tracker.inputHeight / aspect);
    const projection = tracker.getProjectionMatrix();
    camera.fov = 2 * Math.atan(crop / projection[5]) * 180 / Math.PI;
    camera.near = 10;
    camera.far = 100000;
  } else {
    camera.fov = 38;
    camera.near = .01;
    camera.far = 20;
    const distance = 1.82 / Math.min(1, aspect);
    camera.position.set(0, -.62 * distance, .785 * distance);
    camera.lookAt(0, 0, .06);
  }
  camera.updateProjectionMatrix();
}

const inverse=new THREE.Matrix4(), view=new THREE.Vector3();
function draw(now) {
  if (anchor.visible) {
    if(tracker && !paperLocked) pose.render(now);
    const seconds = reduced.matches ? 23 : (now - startTime) / 1000;
    inverse.copy(anchor.matrix).invert();
    view.copy(camera.position).applyMatrix4(inverse).normalize();
    if (!staticFrame || !reduced.matches || tracker) letter.update(seconds, Math.acos(THREE.MathUtils.clamp(view.z,0,1)), !tracker, view);
  }
  staticFrame=reduced.matches;
  renderer.render(scene, camera);
  matchedFrame.hidden=!(tracker && paperLocked && anchor.visible);
}

function stop() {
  generation++;
  paperLocked=false;
  staticFrame=false;
  renderer?.setAnimationLoop(null);
  tracker?.dispose();
  tracker = null;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  matchedFrame.hidden=true;
  video.srcObject = null;
  video.hidden = true;
  guide.hidden = true;
  startTime = 0;
}

function showPreview(message) {
  stop();
  status.hidden = false;
  status.textContent = message;
  canvas.hidden = false;
  anchor.matrix.identity();
  anchor.visible = true;
  startTime = performance.now();
  resize();
  renderer.setAnimationLoop(draw);
}

async function scan() {
  if (document.hidden || !letter) return;
  stop();
  const token = generation;
  if (preview || !navigator.mediaDevices?.getUserMedia) {
    showPreview(preview ? 'Invitation preview' : 'Camera unavailable · Invitation preview');
    return;
  }
  status.hidden = false;
  status.textContent = 'Opening camera…';
  canvas.hidden = true;
  try {
    const input = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:960}, height:{ideal:720}}
    });
    if (token !== generation) {
      input.getTracks().forEach(track => track.stop());
      return;
    }
    stream = input;
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    if (token !== generation) return;
    status.textContent = 'Fit the whole printed invitation inside the frame';
    guide.hidden = false;
    const {Controller} = await import('./vendor/mindar-image.prod.js');
    if (!targetData) {
      const response = await fetch('assets/letter.mind');
      if (!response.ok) throw Error('Tracking data unavailable');
      targetData = await response.arrayBuffer();
    }
    if (token !== generation) return;
    anchor.visible = false;
    const centre = new THREE.Matrix4();
    video.width = video.videoWidth;
    video.height = video.videoHeight;
    matchedFrame.width=video.width;
    matchedFrame.height=video.height;
    let refine;
    tracker = new Controller({
      inputWidth:video.width, inputHeight:video.height, warmupTolerance:2, missTolerance:6,
      onUpdate({type,worldMatrix}) {
        if (token !== generation || type !== 'updateMatrix') return;
        const found = Boolean(worldMatrix);
        let refined;
        if(found && refine){
          try{
            refined=refine(worldMatrix,centre,!anchor.visible);
          }catch(error){
            console.warn("Border refinement unavailable",error);
            refine=null;
          }
        }
        if(refined){
          // The live video advances while the tracker solves the card. Present
          // the exact analysed frame together with its corresponding overlay.
          backdrop.drawImage(tracker.inputLoader.context.canvas,0,0);
          anchor.matrix.copy(refined);
          anchor.matrixWorldNeedsUpdate=true;
        }else if(found && !pose.accept(worldMatrix,centre,!anchor.visible||paperLocked))return;
        paperLocked=Boolean(refined);
        if (found === anchor.visible) return;
        const now = performance.now();
        if (!found) lostTime = now;
        else if (!startTime || now - lostTime > 3000) startTime = now;
        else startTime += now - lostTime;
        anchor.visible = found;
        guide.hidden = status.hidden = found;
      }
    });
    const {dimensions:[[width,height]]} = tracker.addImageTargetsFromBuffer(targetData);
    if(tracker.inputLoader?.context?.canvas && letter.inkImage){
      refine=createPaperLock(tracker,letter.inkImage);
    }
    centre.makeScale(width,width,width).setPosition(width/2,height/2,0);
    canvas.hidden = false;
    resize();
    await tracker.dummyRun(video);
    if (token !== generation) return;
    renderer.setAnimationLoop(draw);
    await tracker.processVideo(video);
  } catch (error) {
    if (generation !== token) return;
    console.warn('Letter tracking unavailable',error);
    showPreview('Camera unavailable · Invitation preview');
  }
}

async function init() {
  try {
    renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
    renderer.setPixelRatio(Math.min(Math.max(1.5,devicePixelRatio),2));
    anchor.matrixAutoUpdate = false;
    letter = await createLetter(anchor);
    window.addEventListener('resize',resize);
    video.addEventListener('resize',()=>{
      if (tracker && video.videoWidth && video.videoWidth !== tracker.inputWidth) scan();
    });
    document.addEventListener('visibilitychange',()=>document.hidden ? stop() : scan());
    window.addEventListener('pagehide',stop);
    window.addEventListener('pageshow',event=>{if(event.persisted && !stream) scan()});
    await scan();
  } catch (error) {
    console.error(error);
    stop();
    canvas.hidden = true;
    status.textContent = '3D view unavailable on this device';
    document.querySelector('#fallback').hidden = false;
  }
}
init();






