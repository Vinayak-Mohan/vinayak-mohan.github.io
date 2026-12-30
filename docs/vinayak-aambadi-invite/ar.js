import {createPaperLock} from './ar-paper.js?v=blessing13';
import * as THREE from 'three';
import {createLetter} from './ar-scene.js?v=blessing13';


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

const camera = new THREE.PerspectiveCamera();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const preview = new URLSearchParams(location.search).has('preview');
let renderer, letter, tracker, stream, generation = 0;
let paperLocked=false;
let lastMatch=0;
const holdMs=150;
const music=document.querySelector('#music');
const sound=document.querySelector('#sound');
let musicEnabled=true;
let needsTap=false;

function syncSound(){
  const playing=!music.paused;
  sound.classList.toggle('playing',playing);
  sound.setAttribute('aria-label',playing?'Pause music':'Play music');
}
async function startMusic(){
  sound.hidden=false;
  if(!musicEnabled || needsTap || document.hidden)return;
  try{
    await music.play();
  }catch(error){
    if(error.name==='NotAllowedError')needsTap=true;
    syncSound();
  }
}
music.addEventListener('playing',syncSound);
music.addEventListener('pause',syncSound);
sound.addEventListener('click',()=>{
  musicEnabled=music.paused;
  needsTap=false;
  if(musicEnabled)startMusic();
  else {
    music.pause();
    syncSound();
  }
});

function loseCard(now){
  if(!anchor.visible)return;
  lostTime=now;
  music.pause();
  sound.hidden=true;
  anchor.visible=false;
  paperLocked=false;
  guide.hidden=status.hidden=false;
}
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
    sensorProjection.fromArray(projection);
    camera.fov = 2 * Math.atan(crop / projection[5]) * 180 / Math.PI;
    camera.near = 10;
    camera.far = 100000;
  } else {
    camera.fov = 38;
    camera.near = .01;
    camera.far = 20;
    const distance = Math.max(2.85, 2.02 / aspect);
    camera.position.set(0, -.818 * distance, .575 * distance);
    camera.lookAt(0, 0, .26);
  }
  camera.updateProjectionMatrix();
}

const inverse=new THREE.Matrix4(), view=new THREE.Vector3();
const printProjection=new THREE.Matrix4(),sensorProjection=new THREE.Matrix4();
let pendingFrame=null;
function draw(now) {
  // Present camera pixels and their matching 3D pose in the same paint.
  if(pendingFrame && tracker && anchor.visible){
    backdrop.drawImage(pendingFrame,0,0);
  }
  pendingFrame=null;
  if(tracker && anchor.visible && now-lastMatch>holdMs)loseCard(now);
  if (anchor.visible) {

    const seconds = reduced.matches ? 23 : (now - startTime) / 1000;
    if(tracker)printProjection.multiplyMatrices(sensorProjection,anchor.matrix);
    inverse.copy(anchor.matrix).invert();
    view.copy(camera.position).applyMatrix4(inverse).normalize();
    if (!staticFrame || !reduced.matches || tracker) letter.update(seconds, Math.acos(THREE.MathUtils.clamp(view.z,0,1)), !tracker, view, tracker ? matchedFrame : null,printProjection);
  }
  staticFrame=reduced.matches;
  renderer.render(scene, camera);
  matchedFrame.hidden=!(tracker && lastMatch && anchor.visible);
}

function stop() {
  music.pause();
  sound.hidden=true;
  pendingFrame=null;
  generation++;
  lastMatch=0;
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
  startMusic();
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
    let candidate=null,observedAt=0;
    tracker = new Controller({
      inputWidth:video.width, inputHeight:video.height, warmupTolerance:1, missTolerance:0,
      onUpdate({type,worldMatrix}) {
        if(token!==generation || type!=='updateMatrix')return;
        candidate=worldMatrix;
        observedAt=performance.now();
      }
    });
    const {dimensions:[[width,height]]} = tracker.addImageTargetsFromBuffer(targetData);
    const refine=createPaperLock(tracker,letter.inkImage);
    centre.makeScale(width,width,width).setPosition(width/2,height/2,0);

    // Detection runs asynchronously. Use it only to seed the search. Every
    // visible pose must be confirmed against the same pixels we present.
    const capture=document.createElement('canvas');
    capture.width=video.width;
    capture.height=video.height;
    const pixels=capture.getContext('2d',{willReadFrequently:true,alpha:false});
    function follow(){
      if(token!==generation)return;
      const now=performance.now();
      if(pendingFrame===capture){
        if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(follow);
        else requestAnimationFrame(follow);
        return;
      }
      const recentLock=paperLocked || (lastMatch>0 && now-lastMatch<500);
      if(recentLock || (candidate && now-observedAt<300)){
        pixels.drawImage(video,0,0);
        const refined=refine(now-observedAt<300 ? candidate : null,centre,!recentLock,capture,now);
        if(refined){
          pendingFrame=capture;
          anchor.matrix.copy(refined);
          anchor.matrixWorldNeedsUpdate=true;
          paperLocked=true;
          lastMatch=now;
          if(!anchor.visible){
            if(!startTime || now-lostTime>3000)startTime=now;
            else startTime+=now-lostTime;
            anchor.visible=true;
            startMusic();
            guide.hidden=status.hidden=true;
          }
        }
      }
      if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(follow);
      else requestAnimationFrame(follow);
    }

    canvas.hidden = false;
    resize();
    await tracker.dummyRun(video);
    if (token !== generation) return;
    renderer.setAnimationLoop(draw);
    follow();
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




