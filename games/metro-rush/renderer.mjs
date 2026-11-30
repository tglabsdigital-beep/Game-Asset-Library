import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assets } from './embedded-assets.mjs';

const diagnostics = window.metroAssetDiagnostics = {status:'loading', loaded:[], frames:0, clip:null, errors:[], bindings:{}};
let active = null;
const loader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();
const v = new THREE.Vector3();
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
const laneX = n => n*2.9;
const mat = (c, options={}) => new THREE.MeshStandardMaterial({color:c, roughness:.65, ...options});
const dataURL = (key,mime) => 'data:'+mime+';base64,'+assets[key];
function buffer(key) {
  const raw=atob(assets[key]), arr=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++) arr[i]=raw.charCodeAt(i);
  return arr.buffer;
}
async function model(key) {
  if(!assets[key]) throw new Error('Missing embedded asset '+key);
  const result = await loader.parseAsync(buffer(key),'');
  diagnostics.loaded.push(key);
  return result;
}
async function texture(key,color=false,repeat=[1,1]) {
  const t=await textureLoader.loadAsync(dataURL(key,'image/jpeg'));
  t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy=4;
  diagnostics.loaded.push(key);
  return t;
}
function fit(template,dimensions,{longitudinal=false,turn=0}={}) {
  const result = new THREE.Group(), pivot = new THREE.Group(), scene=template.clone(true);
  pivot.add(scene); result.add(pivot);
  pivot.updateMatrixWorld(true);
  let b=new THREE.Box3().setFromObject(pivot), s=b.getSize(new THREE.Vector3());
  if(longitudinal && s.x>s.z*1.15) scene.rotation.y+=Math.PI/2;
  scene.rotation.y+=turn;
  pivot.updateMatrixWorld(true);
  b=new THREE.Box3().setFromObject(pivot); s=b.getSize(new THREE.Vector3());
  const center=b.getCenter(new THREE.Vector3());
  scene.position.x-=center.x; scene.position.y-=b.min.y; scene.position.z-=center.z;
  pivot.scale.set(dimensions[0]/Math.max(.001,s.x),dimensions[1]/Math.max(.001,s.y),dimensions[2]/Math.max(.001,s.z));
  result.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  return result;
}
function mesh(geo,material,x=0,y=0,z=0) {
  const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.receiveShadow=true;m.castShadow=true;return m;
}
function status(text) {
  let node=document.getElementById('asset-status');
  if(!node){node=document.createElement('div');node.id='asset-status';node.style.cssText='position:fixed;z-index:20;left:50%;top:50%;transform:translate(-50%,-50%);background:#0b162bed;border:1px solid #8ba5b855;border-radius:14px;padding:14px 18px;color:white;font:600 13px system-ui;text-align:center;max-width:85%;pointer-events:none';document.body.append(node);}
  node.textContent=text;
  node.hidden=!text;
}
async function initialize() {
  status('3D varlıklar yükleniyor…');
  const input=document.getElementById('game');
  const canvas=document.createElement('canvas');
  canvas.id='asset-webgl'; canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden';
  input.after(canvas);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.35;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog('#b4bcc8',32,125);
  const camera=new THREE.PerspectiveCamera(56,1,.08,180);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(160,24,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{}, vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 d;void main(){vec3 p=normalize(d);float h=max(p.y,0.);vec3 c=mix(vec3(0.74,0.56,0.43),vec3(0.11,0.27,0.51),smoothstep(0.,.85,h));float s=dot(p,normalize(vec3(.55,.23,-.85)));c+=vec3(.7,.39,.13)*pow(max(s,0.),32.);c+=vec3(1.,.72,.38)*smoothstep(.998,.999,s);gl_FragColor=vec4(c,1.);}'
  }));scene.add(sky);
  scene.add(new THREE.HemisphereLight('#d5e6ff','#65515c',2.2));
  const sun=new THREE.DirectionalLight('#ffd8ae',3.2);
  sun.position.set(-13,22,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:15,bottom:-15,near:.5,far:65});
  sun.shadow.bias=-.00025;sun.shadow.normalBias=.025;sun.target.position.set(0,0,-12);
  scene.add(sun,sun.target);
  const fill=new THREE.DirectionalLight('#98cfff',1.05);fill.position.set(8,9,-20);scene.add(fill);
  const keys=['runner','animations','building1','building2','building3','building4','building5','building6','train1','train2','train3','rail','barrier','lamp','bench'];
  const results=await Promise.all(keys.map(model));
  const lib=Object.fromEntries(keys.map((k,i)=>[k,results[i]]));
  const [gravel,gravelN,gravelR,concrete,concreteN,concreteR]=await Promise.all([
    texture('gravel',true,[3,3]),texture('gravelN',false,[3,3]),texture('gravelR',false,[3,3]),
    texture('concrete',true,[1,3]),texture('concreteN',false,[1,3]),texture('concreteR',false,[1,3])]);
  const groundMat=mat('#9f9ba1',{map:gravel,normalMap:gravelN,roughnessMap:gravelR,roughness:1,normalScale:new THREE.Vector2(.45,.45)});
  const sidewalkMat=mat('#c3c4c9',{map:concrete,normalMap:concreteN,roughnessMap:concreteR,roughness:1,normalScale:new THREE.Vector2(.32,.32)});
  const trimMat=mat('#576375'), barrierPost=mat('#43516a',{metalness:.4});
  const groundGeo=new THREE.BoxGeometry(11,.16,8);
  const sidewalkGeo=new THREE.BoxGeometry(3.5,.2,8);
  const rail=fit(lib.rail.scene,[2.46,.19,8],{longitudinal:true});
  const buildings=['building1','building2','building3','building4','building5','building6'].map((k,i)=>fit(lib[k].scene,[6.4,[12,15,19,13,22,17][i],7.7]));
  const lamp=fit(lib.lamp.scene,[1.1,4.4,.6]);
  const bench=fit(lib.bench.scene,[1.45,.78,.65]);
  const sections=[];
  for(let i=0;i<19;i++){
    const g=new THREE.Group();scene.add(g);
    g.add(mesh(groundGeo,groundMat,0,-.08,0));
    for(const side of [-1,1]){
      g.add(mesh(sidewalkGeo,sidewalkMat,side*7.15,0,0));
      const building=buildings[(i*5+(side>0?2:0))%buildings.length].clone(true);
      building.position.set(side*12,0,0);building.rotation.y=side>0?Math.PI/2:-Math.PI/2;
      g.add(building);
      if(i%2===0){const l=lamp.clone(true);l.position.set(side*6.1,.1,1.3);l.rotation.y=side<0?Math.PI:0;g.add(l);}
      if(i%3===1){const b=bench.clone(true);b.position.set(side*7.4,.1,-1);b.rotation.y=side>0?-Math.PI/2:Math.PI/2;g.add(b);}
    }
    for(let l=-1;l<=1;l++){const track=rail.clone(true);track.position.set(laneX(l),.005,0);g.add(track);}
    sections.push(g);
  }
  const player=new THREE.Group();scene.add(player);
  const rig=lib.runner.scene;
  rig.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(rig), size=bounds.getSize(v), height=size.y;
  const center=bounds.getCenter(new THREE.Vector3());
  if(height<.1||height>1000) throw Error('Invalid character bounds');
  const rigPivot=new THREE.Group();
  rigPivot.add(rig);rig.position.set(-center.x,-bounds.min.y,-center.z);
  rigPivot.scale.setScalar(1.98/height);rigPivot.rotation.y=Math.PI;player.add(rigPivot);
  const materials=new Set();
  rig.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;const list=Array.isArray(o.material)?o.material:[o.material];for(const m of list) if(m?.color){materials.add(m);m.userData.originalColor=m.color.clone();}}});
  const nodes=new Map(),canonical=new Map();
  const normalize=n=>n.toLowerCase().replace(/[^a-z0-9]/g,'');
  rig.traverse(o=>{if(o.name){nodes.set(o.name,o);canonical.set(normalize(o.name),o.name);}});
  const mixer=new THREE.AnimationMixer(rig);
  const wanted=['Idle_Loop','Jog_Fwd_Loop','Sprint_Loop','Jump_Start','Jump_Loop','Jump_Land','Roll','Crouch_Idle_Loop'];
  const actions={};
  for(const source of lib.animations.animations.filter(a=>wanted.includes(a.name))){
    const tracks=[];
    for(const track of source.tracks){
      const parsed=THREE.PropertyBinding.parseTrackName(track.name);
      const name=parsed.nodeName;
      const target=nodes.has(name)?name:canonical.get(normalize(name||''));
      if(!target)continue;
      const next=track.clone();next.name=target+'.'+parsed.propertyName+(parsed.propertyIndex!==undefined?'['+parsed.propertyIndex+']':'');tracks.push(next);
    }
    diagnostics.bindings[source.name]={bound:tracks.length,total:source.tracks.length};
    if(tracks.length<source.tracks.length*.65)throw Error('Incompatible animation rig: '+source.name+' '+tracks.length+'/'+source.tracks.length);
    const clip=new THREE.AnimationClip(source.name,source.duration,tracks);
    const action=mixer.clipAction(clip);
    if(['Roll','Jump_Start','Jump_Land'].includes(source.name)){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
    actions[source.name]=action;
  }
  for(const name of wanted)if(!actions[name])throw Error('Missing animation '+name);
  let current=null;
  function animate(name,duration=0){
    if(current===name)return;
    if(current)actions[current].fadeOut(.12);
    const a=actions[name];a.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
    if(duration)a.setDuration(duration);a.fadeIn(.12).play();current=name;diagnostics.clip=name;
  }
  animate('Idle_Loop');
  const board=new THREE.Group();
  const deck=mesh(new THREE.CapsuleGeometry(.19,.75,4,8),mat('#0bd4c7',{metalness:.65,emissive:'#006c78',emissiveIntensity:.7}));
  deck.rotation.z=Math.PI/2;deck.rotation.y=Math.PI/2;deck.scale.set(1,.13,1);board.add(deck);
  board.position.y=.07;board.visible=false;player.add(board);
  const aura=mesh(new THREE.SphereGeometry(1,20,12),new THREE.MeshBasicMaterial({color:'#77dcff',transparent:true,opacity:.13,depthWrite:false}));
  aura.scale.set(.8,1.1,.8);aura.position.y=.94;aura.visible=false;player.add(aura);
  const coinGeo=new THREE.CylinderGeometry(.29,.29,.09,20);
  const coinMaterial=mat('#ffbc30',{metalness:.8,roughness:.25,emissive:'#a66a07',emissiveIntensity:.24});
  const rimGeo=new THREE.TorusGeometry(.245,.025,6,20);
  const rimMat=mat('#ffed91',{metalness:.55,roughness:.35,emissive:'#815507',emissiveIntensity:.22});
  const powerGeo=new THREE.IcosahedronGeometry(.36,1);
  const powerMats={magnet:mat('#eb536d',{emissive:'#e92d61',emissiveIntensity:.8}),shield:mat('#38cfff',{emissive:'#167ecc',emissiveIntensity:.8}),double:mat('#ffcf47',{emissive:'#b3770c',emissiveIntensity:.8})};
  const low=fit(lib.barrier.scene,[2.1,1.02,.45]);
  const high=new THREE.Group();
  high.add(fit(lib.barrier.scene,[2.05,.55,.35]));high.children[0].position.y=1.43;
  for(const s of [-1,1])high.add(mesh(new THREE.BoxGeometry(.14,2.12,.21),barrierPost,s*.96,1.06,0));
  const ramp=new THREE.Group();
  const verts=new Float32Array([-1.02,.13,0,1.02,.13,0,1.02,3,-5,-1.02,3,-5,-1.02,0,-5,1.02,0,-5,-1.02,0,0,1.02,0,0]);
  const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.BufferAttribute(verts,3));rg.setIndex([0,1,2,0,2,3,0,3,4,0,4,6,1,7,5,1,5,2,3,2,5,3,5,4,6,7,1,6,1,0]);rg.computeVertexNormals();
  const rampMat=mat('#ca9b4d',{metalness:.32,roughness:.62});rampMat.side=THREE.DoubleSide;
  ramp.add(mesh(rg,rampMat));for(let n=1;n<7;n++){let z=-n*.7;ramp.add(mesh(new THREE.BoxGeometry(1.95,.055,.08),trimMat,0,.13+(-z/5)*2.87,z));}
  const templates={low,high,ramp};
  for(const type of ['magnet','shield','double']){const g=new THREE.Group();g.add(mesh(powerGeo,powerMats[type]));templates[type]=g;}
  const coin=new THREE.Group();const disc=mesh(coinGeo,coinMaterial);disc.rotation.x=Math.PI/2;coin.add(disc,mesh(rimGeo,rimMat,0,0,.055),mesh(rimGeo,rimMat,0,0,-.055));templates.coin=coin;
  const carModels=[lib.train1.scene,lib.train2.scene,lib.train3.scene];
  const cars=carModels.map(m=>fit(m,[2.29,3,4.3],{longitudinal:true}));
  const nodesByObject=new Map(),pool={};
  function acquire(type) {
    const p=pool[type]||[];if(p.length)return p.pop();
    if(type!=='train')return templates[type].clone(true);
    const g=new THREE.Group();
    for(const car of cars)g.add(car.clone(true));
    return g;
  }
  function updateObjects(objects,time){
    const visible=new Set();
    for(const o of objects){
      if(o.done||o.z>120||o.z<-22)continue;
      visible.add(o);
      let g=nodesByObject.get(o);
      if(!g){g=acquire(o.type);nodesByObject.set(o,g);scene.add(g);}
      g.position.set(laneX(o.lane),o.height||0,-o.z);if(o.type==='ramp')g.rotation.y=0;
      if(o.type==='train'){
        const count=o.length>12?3:2, unit=o.length/count;
        for(let i=0;i<3;i++){
          const c=g.children[i];c.visible=i<count;
          c.position.z=(i-(count-1)/2)*unit;
          c.scale.z=(unit-.12)/4.3;
        }
      }else if(o.type==='coin'||o.type in powerMats){g.rotation.y=time*3+o.z*.04;g.position.y+=(o.type==='coin'?0:.09*Math.sin(time*4));}
    }
    for(const [o,g] of nodesByObject)if(!visible.has(o)){scene.remove(g);nodesByObject.delete(o);(pool[o.type]??=[]).push(g);}
  }
  const demo=[];
  for(let i=0;i<4;i++){demo.push({type:'train',lane:i%2?1:-1,z:15+i*23,length:15});for(let j=0;j<5;j++)demo.push({type:'coin',lane:0,z:8+i*15+j*1.65,height:.85});}
  const pmesh=new THREE.InstancedMesh(new THREE.SphereGeometry(.045,5,4),new THREE.MeshBasicMaterial({color:0xffffff}),128);
  pmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(pmesh);pmesh.count=0;
  const matrix=new THREE.Matrix4(),color=new THREE.Color();
  let lastTime=0,lastSkin='',lastJump=false,lastW=0,lastH=0;
  function draw(state){
    const {run,mode,menuTime,worldShift,cameraX,W,H,particles,skin}=state;
    if(W!==lastW||H!==lastH){lastW=W;lastH=H;renderer.setSize(W,H,false);camera.aspect=W/H;camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(H/(2*Math.min(H*.91,W*1.38))));camera.updateProjectionMatrix();}
    const dt=lastTime?clamp(menuTime-lastTime,0,.06):0;lastTime=menuTime;
    const base=Math.floor(worldShift/8),off=worldShift%8;
    for(let i=0;i<sections.length;i++){const g=sections[i];g.position.z=-((i-1)*8-off+4);g.visible=g.position.z<16; }
    const y=run?.y||0;
    camera.position.set(cameraX*.65,3.65+y*.28,6.7);camera.lookAt(cameraX*.65,1.95+y*.28,-6.0);
    sky.position.copy(camera.position);
    player.position.set(run?.x||0,y,0);player.visible=!run||run.inv<=0||Math.floor(menuTime*14)%2===0;
    board.visible=!!run?.power.board;rigPivot.position.y=board.visible?.16:0;
    aura.visible=!!(run?.power.shield||run?.power.board);
    if(skin!==lastSkin){lastSkin=skin;const tint=new THREE.Color({classic:'#ffffff',neon:'#65d9c7',ember:'#ff9a85',ice:'#9fd8ff'}[skin]||'#fff');for(const m of materials)m.color.copy(m.userData.originalColor).lerp(tint,skin==='classic'?0:.28);}
    if(!run||mode==='menu'||mode==='over'){animate('Idle_Loop');mixer.update(dt);lastJump=false;}
    else if(mode==='play'){
      const jumping=run.y>run.roof+.13;
      if(run.roll>0)animate('Roll',.78);
      else if(jumping){if(!lastJump)animate('Jump_Start',.23);else if(current==='Jump_Start'&&actions.Jump_Start.time>=actions.Jump_Start.getClip().duration*.85)animate('Jump_Loop');}
      else if(lastJump)animate('Jump_Land',.2);
      else if(current==='Jump_Land'&&actions.Jump_Land.time<actions.Jump_Land.getClip().duration*.8){}
      else if(board.visible)animate('Crouch_Idle_Loop');
      else animate(run.speed>21?'Sprint_Loop':'Jog_Fwd_Loop');
      if(current==='Jog_Fwd_Loop'||current==='Sprint_Loop')actions[current].setEffectiveTimeScale(clamp(run.speed/20,.85,1.65));
      mixer.update(dt);lastJump=jumping;
    }
    updateObjects(run?run.objects:demo,menuTime);
    const ps=particles.slice(0,128);pmesh.count=ps.length;
    for(let i=0;i<ps.length;i++){const p=ps[i];matrix.makeTranslation(p.x,p.y,-p.z);pmesh.setMatrixAt(i,matrix);pmesh.setColorAt(i,color.set(p.color));}
    pmesh.instanceMatrix.needsUpdate=true;if(pmesh.instanceColor)pmesh.instanceColor.needsUpdate=true;
    renderer.render(scene,camera);diagnostics.frames++;diagnostics.seenClips??={};diagnostics.seenClips[current]=(diagnostics.seenClips[current]||0)+1;diagnostics.calls=renderer.info.render.calls;diagnostics.triangles=renderer.info.render.triangles;
    return true;
  }
  active=draw;diagnostics.status='ready';input.style.opacity='0';canvas.style.visibility='visible';status('');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();active=null;input.style.opacity='0';canvas.style.visibility='hidden';diagnostics.status='error';status('3D grafik bağlantısı kesildi. Sayfayı yeniden açın.');});
}
window.MetroAssets={draw(state){if(!active)return false;try{return active(state);}catch(e){diagnostics.errors.push(String(e));diagnostics.status='error';active=null;document.getElementById('game').style.opacity='0';document.getElementById('asset-webgl').style.visibility='hidden';status('3D çizim hatası. Sayfayı yeniden açın.');return false;}}};
initialize().catch(e=>{diagnostics.status='error';diagnostics.errors.push(String(e));console.error('Metro Rush asset initialization',e);status('3D varlıklar açılamadı. WebGL 2 destekli tarayıcı kullanın.');});
