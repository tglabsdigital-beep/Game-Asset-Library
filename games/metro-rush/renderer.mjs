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
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog('#a0a8ae',42,125);
  const camera=new THREE.PerspectiveCamera(56,1,.08,180);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(160,24,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{}, vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 d;void main(){vec3 p=normalize(d);float h=max(p.y,0.);vec3 c=mix(vec3(0.70,0.64,0.57),vec3(0.12,0.29,0.49),smoothstep(0.,.85,h));float s=dot(p,normalize(vec3(.55,.23,-.85)));c+=vec3(.7,.39,.13)*pow(max(s,0.),32.);c+=vec3(1.,.72,.38)*smoothstep(.998,.999,s);gl_FragColor=vec4(c,1.);}'
  }));scene.add(sky);
  scene.add(new THREE.HemisphereLight('#cedfff','#555960',1.85));
  const sun=new THREE.DirectionalLight('#ffd0a1',2.6);
  sun.position.set(-13,22,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:15,bottom:-15,near:.5,far:65});
  sun.shadow.bias=-.00025;sun.shadow.normalBias=.025;sun.target.position.set(0,0,-12);
  scene.add(sun,sun.target);
  const fill=new THREE.DirectionalLight('#98cfff',1.05);fill.position.set(8,9,-20);scene.add(fill);
  const keys=['runner','animations','building1','building2','building3','building4','building5','building6','building7','building8','building9','building10','train1','train2','train3','rail','barrier','lamp','bench','tree','dumpster','awning','fence','stationRoof','warningBarrier'];
  const results=await Promise.all(keys.map(model));
  const lib=Object.fromEntries(keys.map((k,i)=>[k,results[i]]));
  const [gravel,gravelN,gravelR,concrete,concreteN,concreteR]=await Promise.all([
    texture('gravel',true,[3,3]),texture('gravelN',false,[3,3]),texture('gravelR',false,[3,3]),
    texture('concrete',true,[1,3]),texture('concreteN',false,[1,3]),texture('concreteR',false,[1,3])]);
  const groundMat=mat('#777c7d',{map:gravel,normalMap:gravelN,roughnessMap:gravelR,roughness:1,normalScale:new THREE.Vector2(.45,.45)});
  const sidewalkMat=mat('#a7aaa8',{map:concrete,normalMap:concreteN,roughnessMap:concreteR,roughness:1,normalScale:new THREE.Vector2(.32,.32)});
  const trimMat=mat('#576375'), barrierPost=mat('#43516a',{metalness:.4});
  const SEG=8,COUNT=20,SPAN=SEG*COUNT,REAR=20;
  const mod=(n,m)=>((n%m)+m)%m;
  const rand=(i,k=0)=>{let n=Math.sin(i*127.1+k*311.7+73.31)*43758.5453;return n-Math.floor(n);};
  const groundGeo=new THREE.BoxGeometry(11,.16,SEG), sidewalkGeo=new THREE.BoxGeometry(3.4,.2,SEG);
  // Realistic rail cross-section, shared geometry and one instanced draw per part.
  const railParts=[];
  const railSteel=mat('#71787e',{metalness:.55,roughness:.48});
  const railWeb=mat('#383d42',{metalness:.4,roughness:.8});
  const sleeper=mat('#64645e',{roughness:1});
  const fastener=mat('#3f4549',{metalness:.3,roughness:.8});
  function railPart(geo,material,x,y,z){
    const instance=new THREE.InstancedMesh(geo,material,COUNT*12);instance.instanceMatrix.setUsage(THREE.DynamicDrawUsage);instance.frustumCulled=false;instance.receiveShadow=true;scene.add(instance);
    railParts.push({instance,matrix:new THREE.Matrix4().makeTranslation(x,y,z)});
  }
  for(const x of[-.77,.77]){
    railPart(new THREE.BoxGeometry(.065,.055,2.005),railSteel,x,.155,0);
    railPart(new THREE.BoxGeometry(.035,.105,2.005),railWeb,x,.09,0);
    railPart(new THREE.BoxGeometry(.13,.025,2.005),railWeb,x,.041,0);
    for(const z of[-.67,0,.67])railPart(new THREE.BoxGeometry(.18,.025,.17),fastener,x,.053,z);
  }
  for(const z of[-.67,0,.67])railPart(new THREE.BoxGeometry(2.15,.075,.20),sleeper,0,.007,z);
  const buildings=Array.from({length:10},(_,i)=>{
    const g=fit(lib['building'+(i+1)].scene,[5.9,[12,15,10,8,20,14,9,17,7,11][i],7.4]);
    const colors=['#c6a992','#a5bac9','#a5b2b3','#bda48c','#a3b2c2','#b3a8ab','#b7c3ab','#a9b3cb','#c5a884','#a5b4b8'];
    g.traverse(o=>{if(o.isMesh){o.material=Array.isArray(o.material)?o.material.map(m=>m.clone()):o.material.clone();for(const m of(Array.isArray(o.material)?o.material:[o.material])){m.color?.multiply(new THREE.Color(colors[i]));m.roughness=.87;}o.castShadow=false;}});return g;
  });
  const lamp=fit(lib.lamp.scene,[1.1,4.4,.6]),bench=fit(lib.bench.scene,[1.45,.78,.65]);
  const tree=fit(lib.tree.scene,[2.6,4.9,2.6]),dumpster=fit(lib.dumpster.scene,[1.35,1.1,.8]),awning=fit(lib.awning.scene,[1.4,.9,3.2]),fence=fit(lib.fence.scene,[.2,1.45,3.6]),roof=fit(lib.stationRoof.scene,[3.5,.65,7.6]);
  const curbMat=mat('#717782'),lampGlow=new THREE.MeshBasicMaterial({color:'#ffd58b'}),signalMat=mat('#213143'),curbGeo=new THREE.BoxGeometry(.21,.24,SEG);
  const signs=['KARAKÖY','METRO 07','GECE HATTI','DEPO 03','EXPRESS','İSTASYON'];
  const signMats=signs.map((label,i)=>{const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=['#154d53','#183047','#713b33'][i%3];ctx.fillRect(0,0,512,128);ctx.fillStyle='#f2c569';ctx.fillRect(0,0,9,128);ctx.fillStyle='#fff4de';ctx.font='900 46px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,65);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshBasicMaterial({map:tex});});
  const sections=[];
  for(let i=0;i<COUNT;i++){
    const g=new THREE.Group();scene.add(g);g.add(mesh(groundGeo,groundMat,0,-.12,0));
    for(const side of [-1,1]){
      g.add(mesh(sidewalkGeo,sidewalkMat,side*7.12,0,0),mesh(curbGeo,curbMat,side*5.48,.06,0));
      const building=buildings[Math.floor(rand(i,side+5)*buildings.length)].clone(true);building.position.set(side*(11.5+rand(i,side+9)*1.2),0,0);building.rotation.y=side>0?Math.PI/2:-Math.PI/2;building.scale.y=.78+rand(i,side+13)*.38;g.add(building);
      if(i%3!==1){const l=lamp.clone(true);l.position.set(side*6.1,.1,1.2);l.rotation.y=side<0?Math.PI:0;g.add(l);g.add(mesh(new THREE.BoxGeometry(.22,.09,.34),lampGlow,side*5.9,4.28,1.2));}
      const addProp=(model,x,y,z)=>{const p=model.clone(true);p.position.set(side*x,y,z);g.add(p);};
      if(i%4===1)addProp(tree,7.3,.1,0);if(i%4===2)addProp(bench,7.2,.1,-1);if(i%5===2)addProp(dumpster,8.1,.1,2.3);if(i%5===4)addProp(fence,5.7,.1,-.8);if(i%5===0)addProp(awning,8.25,2.5,0);
      if(i%7===3||i%7===4){addProp(roof,7.35,3.65,0);for(const zz of[-3.6,3.6])g.add(mesh(new THREE.BoxGeometry(.11,3.55,.12),signalMat,side*5.85,1.8,zz));}
      if(i%3===0){const sign=mesh(new THREE.PlaneGeometry(3.2,.8),signMats[(i+(side>0?1:0))%signMats.length],side*8.25,3.35,0);sign.rotation.y=side>0?-Math.PI/2:Math.PI/2;sign.castShadow=false;g.add(sign);}
    }sections.push(g);
  }
  const railMatrix=new THREE.Matrix4(),railTransform=new THREE.Matrix4();
  function moveSections(distance){
    const positions=[];let instanceIndex=0;
    for(let i=0;i<COUNT;i++){const g=sections[i];g.position.z=REAR-SPAN+mod(12-i*SEG+distance-(REAR-SPAN),SPAN);g.visible=g.position.z>-126&&g.position.z<REAR;positions.push(g.position.z);
      if(g.visible)for(let lane=-1;lane<=1;lane++)for(let tile=0;tile<4;tile++){railTransform.makeTranslation(laneX(lane),.005,g.position.z-3+tile*2);for(const part of railParts){railMatrix.multiplyMatrices(railTransform,part.matrix);part.instance.setMatrixAt(instanceIndex,railMatrix);}instanceIndex++;}
    }for(const part of railParts){part.instance.count=instanceIndex;part.instance.instanceMatrix.needsUpdate=true;}diagnostics.sectionPositions=positions;
  }
  const player=new THREE.Group();scene.add(player);
  const rig=lib.runner.scene;
  rig.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(rig), size=bounds.getSize(v), height=size.y;
  const center=bounds.getCenter(new THREE.Vector3());
  if(height<.1||height>1000) throw Error('Invalid character bounds');
  const rigPivot=new THREE.Group();
  rigPivot.add(rig);rig.position.set(-center.x,-bounds.min.y,-center.z);
  rigPivot.scale.setScalar(2.08/height);rigPivot.rotation.y=Math.PI;player.add(rigPivot);
  // Paint a fitted sports outfit on the actual UV atlas; preserve the rig and head/hands.
  let bodyMesh=null,baseImage=null;const outfitCache=new Map();
  rig.traverse(o=>{if(o.isSkinnedMesh&&o.material?.name==='MI_Superhero_Male'){bodyMesh=o;baseImage=o.material.map?.image;}});
  if(!bodyMesh||!baseImage)throw Error('Runner outfit UV source missing');
  const geometry=bodyMesh.geometry,pos=geometry.attributes.position,uv=geometry.attributes.uv,indices=geometry.index;
  const maskCanvas=document.createElement('canvas');maskCanvas.width=maskCanvas.height=1024;
  const maskCtx=maskCanvas.getContext('2d',{willReadFrequently:true});maskCtx.imageSmoothingEnabled=false;
  const paletteIndex=(x,y,z)=>{
    const ax=Math.abs(x);
    if(y>1.56||ax>.57)return 0;
    if(y<.15)return 5;
    if(y<.96)return 3;
    if(y<1.025)return 4;
    if(ax>.34|| (y>1.43&&ax>.22))return 2;
    if(z<-.055&&y>1.18&&y<1.39&&ax<.13)return 6;
    return 1;
  };
  for(let i=0;i<indices.count;i+=3){
    const ids=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
    const x=ids.reduce((n,j)=>n+pos.getX(j),0)/3,y=ids.reduce((n,j)=>n+pos.getY(j),0)/3,z=ids.reduce((n,j)=>n+pos.getZ(j),0)/3;
    const id=paletteIndex(x,y,z);if(!id)continue;
    maskCtx.fillStyle=maskCtx.strokeStyle='rgb('+id*32+',0,0)';maskCtx.lineWidth=1.5;maskCtx.beginPath();
    ids.forEach((j,k)=>{const u=uv.getX(j)*1024,v=uv.getY(j)*1024;k?maskCtx.lineTo(u,v):maskCtx.moveTo(u,v);});maskCtx.closePath();maskCtx.fill();maskCtx.stroke();
  }
  const maskData=maskCtx.getImageData(0,0,1024,1024).data;
  const sourceCanvas=document.createElement('canvas');sourceCanvas.width=sourceCanvas.height=1024;const sourceCtx=sourceCanvas.getContext('2d',{willReadFrequently:true});sourceCtx.drawImage(baseImage,0,0,1024,1024);const original=sourceCtx.getImageData(0,0,1024,1024);
  function outfit(skin){
    if(outfitCache.has(skin))return outfitCache.get(skin);
    const colors={classic:['#e5a63b','#273746','#25374c','#1c2631','#e7e5da','#e9f4f1'],neon:['#1ba899','#172e40','#243a4e','#152e35','#f0f8f6','#ebffae'],ember:['#ad3c40','#402b39','#313344','#241b2d','#f4cfaa','#ffcf62'],ice:['#a5d1e4','#355c78','#263d57','#1c3045','#eef7fd','#ffdf85']}[skin]||['#e5a63b','#273746','#25374c','#1c2631','#e7e5da','#e9f4f1'];
    const rgb=colors.map(c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;const ctx=canvas.getContext('2d');const data=ctx.createImageData(1024,1024);data.data.set(original.data);
    for(let i=0;i<data.data.length;i+=4){if(maskData[i+3]<128)continue;const id=Math.round(maskData[i]/32);if(id<1||id>6)continue;const c=rgb[id-1],shade=.74+.40*(original.data[i]+original.data[i+1]+original.data[i+2])/765,grain=((i*17%29)/29-.5)*6;for(let j=0;j<3;j++)data.data[i+j]=clamp(c[j]*shade+grain,0,255);}
    ctx.putImageData(data,0,0);const tex=new THREE.CanvasTexture(canvas);tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;outfitCache.set(skin,tex);return tex;
  }
  bodyMesh.material.normalScale.set(.35,.35);bodyMesh.material.roughness=.88;
  const footSamples=[];for(let i=0;i<pos.count;i++)if(pos.getY(i)<.10&&i%3===0)footSamples.push(i);
  const footV=new THREE.Vector3();
  const materials=new Set();
  rig.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;const list=Array.isArray(o.material)?o.material:[o.material];for(const m of list) if(m?.color){materials.add(m);m.userData.originalColor=m.color.clone();}}});
  const nodes=new Map(),canonical=new Map();
  const normalize=n=>n.toLowerCase().replace(/[^a-z0-9]/g,'');
  rig.traverse(o=>{if(o.name){nodes.set(o.name,o);canonical.set(normalize(o.name),o.name);}});
  const mixer=new THREE.AnimationMixer(rig);
  const wanted=['Idle_Loop','Jog_Fwd_Loop','Sprint_Loop','Jump_Start','Jump_Loop','Jump_Land','Roll','Crouch_Idle_Loop','Hit_Chest','Death01'];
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
    if(['Roll','Jump_Start','Jump_Land','Hit_Chest','Death01'].includes(source.name)){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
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
  const deckShape=new THREE.Shape();deckShape.moveTo(-.22,-.73);deckShape.quadraticCurveTo(-.34,-1.06,0,-1.06);deckShape.quadraticCurveTo(.34,-1.06,.22,-.73);deckShape.lineTo(.23,.73);deckShape.quadraticCurveTo(.34,1.06,0,1.06);deckShape.quadraticCurveTo(-.34,1.06,-.22,.73);deckShape.closePath();
  const deck=mesh(new THREE.ExtrudeGeometry(deckShape,{depth:.065,bevelEnabled:true,bevelSize:.035,bevelThickness:.02,bevelSegments:2,steps:1,curveSegments:9}),mat('#f2b84c',{roughness:.55,metalness:.15}));deck.rotation.x=-Math.PI/2;deck.position.y=.19;board.add(deck);
  const grip=mesh(new THREE.ShapeGeometry(deckShape,12),mat('#18232b',{roughness:.98}));grip.rotation.x=-Math.PI/2;grip.scale.set(.88,.9,1);grip.position.y=.277;board.add(grip);
  board.add(mesh(new THREE.BoxGeometry(.075,.008,1.5),mat('#17d8c9',{emissive:'#0a938a',emissiveIntensity:.6,roughness:.4}),0,.286,0));
  const metal=mat('#b8c6cf',{metalness:.8,roughness:.28}),rubber=mat('#232f3d',{roughness:.65}),hub=mat('#f6b741',{metalness:.55,roughness:.35}),wheels=[];
  for(const z of[-.64,.64]){board.add(mesh(new THREE.BoxGeometry(.55,.075,.13),metal,0,.13,z));for(const x of[-.29,.29]){const wheelGroup=new THREE.Group();wheelGroup.position.set(x,.12,z);const wheel=mesh(new THREE.CylinderGeometry(.115,.115,.095,16),rubber);wheel.rotation.z=Math.PI/2;const cap=mesh(new THREE.CylinderGeometry(.056,.056,.102,12),hub);cap.rotation.z=Math.PI/2;wheelGroup.add(wheel,cap);board.add(wheelGroup);wheels.push(wheelGroup);}}
  board.position.y=.025;board.visible=false;player.add(board);
  const aura=mesh(new THREE.SphereGeometry(1,20,12),new THREE.MeshBasicMaterial({color:'#77dcff',transparent:true,opacity:.13,depthWrite:false}));
  aura.scale.set(.8,1.1,.8);aura.position.y=.94;aura.visible=false;player.add(aura);
  const coinGeo=new THREE.CylinderGeometry(.29,.29,.09,20);
  const coinMaterial=mat('#ffbc30',{metalness:.8,roughness:.25,emissive:'#a66a07',emissiveIntensity:.24});
  const rimGeo=new THREE.TorusGeometry(.245,.025,6,20);
  const rimMat=mat('#ffed91',{metalness:.55,roughness:.35,emissive:'#815507',emissiveIntensity:.22});
  const powerGeo=new THREE.IcosahedronGeometry(.36,1);
  const powerMats={magnet:mat('#eb536d',{emissive:'#e92d61',emissiveIntensity:.8}),shield:mat('#38cfff',{emissive:'#167ecc',emissiveIntensity:.8}),double:mat('#ffcf47',{emissive:'#b3770c',emissiveIntensity:.8})};
  const low=fit(lib.warningBarrier.scene,[2.1,1.02,.45]);
  const high=new THREE.Group();
  high.add(fit(lib.warningBarrier.scene,[2.05,.55,.35]));high.children[0].position.y=1.43;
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
    moveSections(worldShift);
    const lobby=!run&&(mode==='menu'||mode==='shop');const y=run?.y||0;
    const portrait=H>W,crash=run?.crash||0,impact=crash?Math.max(0,1-(1.35-crash)*5):0;const follow=run?.x||0;camera.position.set(follow*(portrait?.76:.45)+Math.sin(menuTime*67)*impact*.11,(portrait?3.15:3.65)+y*.35,(portrait?5.95:7.2));camera.lookAt(follow*(portrait?.48:.25),1.85+y*.35,-5.6);if(lobby){if(mode==='shop'){camera.position.set(portrait?1.3:2.6,portrait?1.3:1.8,portrait?5.3:5.8);camera.lookAt(portrait?0:1.25,portrait?-.82:1.05,-.2);}else{camera.position.set(portrait?1.5:3.1,portrait?1.65:2.1,portrait?3.9:5.8);camera.lookAt(0,1.25,-.3);}}camera.updateMatrixWorld(true);const screenPoint=new THREE.Vector3(follow,y+.95,0).project(camera);diagnostics.playerScreen={x:screenPoint.x,y:screenPoint.y};if(mode==='shop'){const foot=new THREE.Vector3(0,0,0).project(camera),head=new THREE.Vector3(0,2.08,0).project(camera);diagnostics.previewBounds={head:head.y,foot:foot.y};}
    sky.position.copy(camera.position);
    player.position.set(run?.x||0,y,crash?Math.min(1.05,(1.35-crash)*1.1):0);player.visible=true;
    board.visible=!!run?.power.board&&!crash;board.rotation.y=board.visible?clamp((laneX(run.lane)-run.x)*-.12,-.22,.22):0;board.rotation.z=board.visible?clamp((laneX(run.lane)-run.x)*-.07,-.12,.12):0;
    for(const wheel of wheels)if(board.visible)wheel.rotation.x+=dt*run.speed/.115;
    rigPivot.position.y=board.visible?.30:0;rigPivot.rotation.y=lobby?-.30+Math.sin(menuTime*.5)*.12:Math.PI+(board.visible?.90:0);rigPivot.rotation.z=board.visible?board.rotation.z:0;
    aura.visible=!!run?.power.shield;diagnostics.boardVisible=board.visible;diagnostics.boardWheels=wheels.length;diagnostics.playerVisible=player.visible;
    if(skin!==lastSkin){lastSkin=skin;bodyMesh.material.map=outfit(skin);bodyMesh.material.needsUpdate=true;diagnostics.outfit=skin;}
    if(mode==='over'&&run?.crashStarted){/* preserve fall pose */}else if(!run||mode==='menu'||mode==='over'){animate('Idle_Loop');mixer.update(dt);lastJump=false;}
    else if(mode==='play'){
      const jumping=run.y>run.roof+.13;
      if(run.crash>0){animate(run.crash>1.02?'Hit_Chest':'Death01',run.crash>1.02?.33:1.02);}
      else if(board.visible)animate('Crouch_Idle_Loop');
      else if(run.roll>0)animate('Roll',.78);
      else if(jumping){if(!lastJump)animate('Jump_Start',.23);else if(current==='Jump_Start'&&actions.Jump_Start.time>=actions.Jump_Start.getClip().duration*.85)animate('Jump_Loop');}
      else if(lastJump)animate('Jump_Land',.2);
      else if(current==='Jump_Land'&&actions.Jump_Land.time<actions.Jump_Land.getClip().duration*.8){}
      else if(board.visible)animate('Crouch_Idle_Loop');
      else animate(run.speed>21?'Sprint_Loop':'Jog_Fwd_Loop');
      if(current==='Jog_Fwd_Loop'||current==='Sprint_Loop')actions[current].setEffectiveTimeScale(clamp(run.speed/20,.85,1.65));
      mixer.update(dt);lastJump=jumping;
    }
    if(board.visible&&footSamples.length){
      player.updateMatrixWorld(true);let minY=Infinity;const feet=[{x:0,z:0,n:0},{x:0,z:0,n:0}];
      for(const idx of footSamples){bodyMesh.getVertexPosition(idx,footV);bodyMesh.localToWorld(footV);player.worldToLocal(footV);minY=Math.min(minY,footV.y);const f=feet[pos.getX(idx)<0?0:1];f.x+=footV.x;f.z+=footV.z;f.n++;}
      if(Number.isFinite(minY)&&feet.every(f=>f.n)){for(const f of feet){f.x/=f.n;f.z/=f.n;}const delta=clamp(.30-minY,-.32,.32);rigPivot.position.y+=delta;
        const cx=(feet[0].x+feet[1].x)/2,cz=(feet[0].z+feet[1].z)/2;board.position.x=cx;board.position.z=cz;
        let yaw=Math.atan2(feet[1].x-feet[0].x,feet[1].z-feet[0].z);while(yaw>Math.PI/2)yaw-=Math.PI;while(yaw< -Math.PI/2)yaw+=Math.PI;
        board.rotation.y=yaw;board.rotation.z=0;diagnostics.footGap=Math.abs(.30-(minY+delta));diagnostics.footSpan=Math.hypot(feet[1].x-feet[0].x,feet[1].z-feet[0].z);
      }
    }else{board.position.x=0;board.position.z=0;}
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
