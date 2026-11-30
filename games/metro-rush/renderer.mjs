import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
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
  const basisManager=new THREE.LoadingManager();basisManager.setURLModifier(url=>url.endsWith('basis_transcoder.js')?'data:text/javascript;base64,'+assets.basisJs:url.endsWith('basis_transcoder.wasm')?'data:application/wasm;base64,'+assets.basisWasm:url);const ktx2=new KTX2Loader(basisManager).setTranscoderPath('metro-basis/').setWorkerLimit(1).detectSupport(renderer);loader.setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.28;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog('#777b99',40,125);
  const camera=new THREE.PerspectiveCamera(56,1,.08,180);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(160,24,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{}, vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 d;void main(){vec3 p=normalize(d);float h=max(p.y,0.);vec3 c=mix(vec3(.83,.48,.32),vec3(.08,.14,.35),smoothstep(0.,.65,h));float s=dot(p,normalize(vec3(-.5,.13,-.86)));c+=vec3(.45,.21,.05)*pow(max(s,0.),12.);c+=vec3(1.,.66,.24)*smoothstep(.998,.999,s);float cloud=sin(p.x*17.+p.z*8.+sin(p.z*19.))*sin(p.y*46.+p.x*7.);c+=vec3(.18,.07,.07)*smoothstep(.1,.7,cloud)*smoothstep(.015,.18,h)*(1.-smoothstep(.22,.62,h));gl_FragColor=vec4(c,1.);}'
  }));scene.add(sky);
  scene.add(new THREE.HemisphereLight('#c7d6ff','#69545b',1.45));
  const sun=new THREE.DirectionalLight('#ffc48a',3.4);
  sun.position.set(-12,12,-18);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:15,bottom:-15,near:.5,far:65});
  sun.shadow.bias=-.00025;sun.shadow.normalBias=.025;sun.target.position.set(0,0,-12);
  scene.add(sun,sun.target);
  const fill=new THREE.DirectionalLight('#9dc8ff',1.35);fill.position.set(8,9,-20);scene.add(fill);
  const keys=['hoodie','casual','punk','worker','skateboard','building1','building2','building3','building4','building5','building6','building7','building8','building9','building10','train1','train2','train3','rail','barrier','lamp','bench','tree','dumpster','awning','fence','stationRoof','warningBarrier'];
  const results=await Promise.all(keys.map(model));
  const lib=Object.fromEntries(keys.map((k,i)=>[k,results[i]]));
  const [gravel,gravelN,gravelR,concrete,concreteN,concreteR]=await Promise.all([
    texture('gravel',true,[3,3]),texture('gravelN',false,[3,3]),texture('gravelR',false,[3,3]),
    texture('concrete',true,[1,3]),texture('concreteN',false,[1,3]),texture('concreteR',false,[1,3])]);
  const groundMat=mat('#d0c2b5',{map:gravel,normalMap:gravelN,roughnessMap:gravelR,roughness:1,normalScale:new THREE.Vector2(.45,.45)});
  const sidewalkMat=mat('#bfc4ce',{map:concrete,normalMap:concreteN,roughnessMap:concreteR,roughness:1,normalScale:new THREE.Vector2(.32,.32)});
  const trimMat=mat('#576375'), barrierPost=mat('#43516a',{metalness:.4});
  const SEG=8,COUNT=20,SPAN=SEG*COUNT,REAR=20;
  const mod=(n,m)=>((n%m)+m)%m;
  const rand=(i,k=0)=>{let n=Math.sin(i*127.1+k*311.7+73.31)*43758.5453;return n-Math.floor(n);};
  const groundGeo=new THREE.BoxGeometry(11,.16,SEG), sidewalkGeo=new THREE.BoxGeometry(3.4,.2,SEG);
  // Realistic rail cross-section, shared geometry and one instanced draw per part.
  const railParts=[];
  const railSteel=mat('#b4b4b6',{metalness:.58,roughness:.32});
  const railWeb=mat('#383d42',{metalness:.4,roughness:.8});
  const sleeper=mat('#777d85',{map:concrete,roughness:.94});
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
  const stationBeam=mat('#344456',{metalness:.52,roughness:.63}), stationLight=new THREE.MeshBasicMaterial({color:'#a5ffed'}), warmLight=new THREE.MeshBasicMaterial({color:'#ffcf83'});
  const beamGeometry=new THREE.BoxGeometry(.16,.25,11.5), postGeometry=new THREE.BoxGeometry(.22,5.15,.22), stripGeometry=new THREE.BoxGeometry(.045,.055,6.4), windowGeometry=new THREE.PlaneGeometry(.64,1.12), windowMats=[new THREE.MeshBasicMaterial({color:'#eab87a'}),new THREE.MeshBasicMaterial({color:'#7a9db3'}),new THREE.MeshBasicMaterial({color:'#283a50'})];
  for(let i=0;i<COUNT;i++){
    const g=new THREE.Group();g.userData.buildings=[];g.userData.sectionIndex=null;scene.add(g);g.add(mesh(groundGeo,groundMat,0,-.12,0));
    for(const side of [-1,1]){
      g.add(mesh(sidewalkGeo,sidewalkMat,side*7.12,0,0),mesh(curbGeo,curbMat,side*5.48,.06,0));
      const building=buildings[Math.floor(rand(i,side+5)*buildings.length)].clone(true);building.position.set(side*(11.5+rand(i,side+9)*1.2),0,0);building.rotation.y=side>0?Math.PI/2:-Math.PI/2;building.scale.y=.78+rand(i,side+13)*.38;g.add(building);g.userData.buildings.push({side,node:building});
      if(i%3!==1){const l=lamp.clone(true);l.position.set(side*6.1,.1,1.2);l.rotation.y=side<0?Math.PI:0;g.add(l);g.add(mesh(new THREE.BoxGeometry(.22,.09,.34),lampGlow,side*5.9,4.28,1.2));}
      const addProp=(model,x,y,z)=>{const p=model.clone(true);p.position.set(side*x,y,z);g.add(p);};
      if(i%4===1)addProp(tree,7.3,.1,0);if(i%4===2)addProp(bench,7.2,.1,-1);if(i%5===2)addProp(dumpster,8.1,.1,2.3);if(i%5===4)addProp(fence,5.7,.1,-.8);if(i%5===0)addProp(awning,8.25,2.5,0);
      if(i%7===3||i%7===4){addProp(roof,7.35,3.65,0);for(const zz of[-3.6,3.6])g.add(mesh(new THREE.BoxGeometry(.11,3.55,.12),signalMat,side*5.85,1.8,zz));}
      if(i%3===0){const sign=mesh(new THREE.PlaneGeometry(3.2,.8),signMats[(i+(side>0?1:0))%signMats.length],side*8.25,3.35,0);sign.rotation.y=side>0?-Math.PI/2:Math.PI/2;sign.castShadow=false;g.add(sign);}
    }
    // Keep decorative structure above player/trains; no change to collision geometry.
    if(i%5===0){for(const side of[-1,1])g.add(mesh(postGeometry,stationBeam,side*5.65,2.575,0));const cross=mesh(beamGeometry,stationBeam,0,5.2,0);cross.rotation.y=Math.PI/2;g.add(cross);for(const lane of[-1,0,1]){const signal=mesh(new THREE.BoxGeometry(.48,.34,.22),stationBeam,laneX(lane),4.94,0);g.add(signal,mesh(new THREE.BoxGeometry(.30,.08,.025),stationLight,laneX(lane),4.94,.13));}}
    for(const side of[-1,1]){if(i%3===0||i%3===1){const strip=mesh(stripGeometry,stationLight,side*5.62,.21,0);strip.castShadow=false;g.add(strip);}}
    sections.push(g);
  }
  const districtNames=['KARAKÖY','LİMAN DEPOSU','MERKEZ İSTASYON'];
  const districtModels=[[0,1,2,4,5,7],[3,8,9,6],[0,2,5,6,7,8]];
  function dressSection(g,index){
    if(g.userData.sectionIndex===index)return;
    g.userData.sectionIndex=index;
    const district=mod(Math.floor(index/22),3),set=districtModels[district];
    for(const entry of g.userData.buildings){
      const side=entry.side,choice=set[Math.floor(rand(index,side+71)*set.length)];
      g.remove(entry.node);const next=buildings[choice].clone(true);entry.node=next;
      next.position.set(side*(11.4+rand(index,side+90)*1.5),0,0);next.rotation.y=side>0?Math.PI/2:-Math.PI/2;
      next.scale.y=(district===1?.65:district===2?.88:.82)+rand(index,side+40)*.33;g.add(next);
    }
  }
  const railMatrix=new THREE.Matrix4(),railTransform=new THREE.Matrix4();
  function moveSections(distance){
    const positions=[];let instanceIndex=0;
    for(let i=0;i<COUNT;i++){const g=sections[i];g.position.z=REAR-SPAN+mod(12-i*SEG+distance-(REAR-SPAN),SPAN);g.visible=g.position.z>-126&&g.position.z<REAR;positions.push(g.position.z);dressSection(g,Math.round((12+distance-g.position.z)/SEG));
      if(g.visible)for(let lane=-1;lane<=1;lane++)for(let tile=0;tile<4;tile++){railTransform.makeTranslation(laneX(lane),.005,g.position.z-3+tile*2);for(const part of railParts){railMatrix.multiplyMatrices(railTransform,part.matrix);part.instance.setMatrixAt(instanceIndex,railMatrix);}instanceIndex++;}
    }for(const part of railParts){part.instance.count=instanceIndex;part.instance.instanceMatrix.needsUpdate=true;}diagnostics.sectionPositions=positions;diagnostics.district=districtNames[mod(Math.floor(distance/(SEG*22)),3)];
  }
  const player=new THREE.Group();scene.add(player);
  const rigPivot=new THREE.Group();player.add(rigPivot);
  // Four complete licensed clothing meshes, each using its own original rig.
  const avatarKeys={classic:'hoodie',neon:'casual',ember:'punk',ice:'worker'};
  const avatars={};
  const aliases={Idle_Loop:'Idle_Neutral',Jog_Fwd_Loop:'Run',Sprint_Loop:'Run',Roll:'Roll',Hit_Chest:'HitRecieve',Death01:'Death'};
  // Build short transition clips from baked poses on the SAME skeleton.
  // No foreign-rig quaternion copying; native roll and running motion supply the key poses.
  function poseClip(name,clips,poses){
    const trackByName=new Map();
    for(const clip of clips)for(const track of clip.tracks)if(!trackByName.has(track.name))trackByName.set(track.name,track);
    const tracks=[];
    for(const [key,template] of trackByName){
      const size=template.getValueSize(),values=[],times=[];
      for(const [time,clip,at] of poses){
        const source=clip.tracks.find(t=>t.name===key)||template;
        const sample=source.createInterpolant().evaluate(clamp(at,source.times[0],source.times[source.times.length-1]));
        times.push(time);values.push(...Array.from(sample).slice(0,size));
      }
      const track=template.clone();track.times=new Float32Array(times);track.values=new Float32Array(values);tracks.push(track);
    }
    return new THREE.AnimationClip(name,poses.at(-1)[0],tracks);
  }
  for(const [id,key] of Object.entries(avatarKeys)){
    const gltf=lib[key],rig=gltf.scene;rig.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(rig,true),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    if(size.y<.1||size.y>100)throw Error('Invalid clothed character dimensions '+id);
    const holder=new THREE.Group();holder.add(rig);rig.position.set(-center.x,-bounds.min.y,-center.z);
    holder.scale.setScalar(2.04/size.y);holder.visible=false;rigPivot.add(holder);
    const footSamples=[],parts=new Set(),boneNames=new Set();
    rig.traverse(o=>{
      if(o.isBone)boneNames.add(o.name);
      if(!o.isMesh)return;
      o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;
      let part=o;while(part&&part!==rig&&!/(?:_Head|_Body|_Legs|_Pants|_Feet)$/.test(part.name))part=part.parent;
      if(part&&part!==rig)parts.add(part.name);
      if(o.isSkinnedMesh&&part&&/_Feet$/.test(part.name)){
        const pos=o.geometry.attributes.position;
        const box=o.geometry.boundingBox|| (o.geometry.computeBoundingBox(),o.geometry.boundingBox);
        for(let i=0;i<pos.count;i+=2)if(pos.getY(i)<box.min.y+(box.max.y-box.min.y)*.40)footSamples.push({mesh:o,index:i,side:pos.getX(i)<0?0:1});
      }
    });
    if(parts.size!==4||!footSamples.length)throw Error('Missing real clothing parts '+id+' '+[...parts]);
    const native=Object.fromEntries(gltf.animations.map(clip=>[clip.name,clip]));
    const mixer=new THREE.AnimationMixer(rig),actions={};
    const clips={};
    for(const [name,nativeName] of Object.entries(aliases)){if(!native[nativeName])throw Error('Missing native animation '+nativeName);clips[name]=native[nativeName].clone();clips[name].name=name;}
    const run=native.Run,roll=native.Roll,idle=native.Idle_Neutral;
    clips.Jump_Start=poseClip('Jump_Start',[run,roll],[[0,run,.10],[.10,run,.20],[.23,run,.25]]);
    clips.Jump_Loop=poseClip('Jump_Loop',[run],[[0,run,.25],[.18,run,.22],[.36,run,.25]]);
    clips.Jump_Land=poseClip('Jump_Land',[run,roll],[[0,run,.25],[.10,roll,1.20],[.24,run,.04]]);
    clips.Crouch_Idle_Loop=poseClip('Crouch_Idle_Loop',[roll],[[0,roll,1.255],[.5,roll,1.265],[1,roll,1.255]]);
    for(const [name,clip] of Object.entries(clips)){
      const action=mixer.clipAction(clip);if(['Roll','Jump_Start','Jump_Land','Hit_Chest','Death01'].includes(name)){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
      actions[name]=action;
    }
    avatars[id]={holder,rig,mixer,actions,footSamples,parts:[...parts],boneCount:boneNames.size};
  }
  let avatar=avatars.classic,actions=avatar.actions,mixer=avatar.mixer,current=null;
  avatar.holder.visible=true;
  const footV=new THREE.Vector3();
  function animate(name,duration=0){
    if(current===name)return;
    if(current)actions[current].fadeOut(.10);
    const action=actions[name];if(!action)throw Error('Unknown animation '+name);
    action.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
    if(duration)action.setDuration(duration);action.fadeIn(.10).play();current=name;diagnostics.clip=name;diagnostics.nativeClip=aliases[name]||'Authored pose blend: '+name;
  }
  function selectAvatar(id){
    const next=avatars[id]||avatars.classic;
    if(next!==avatar){mixer.stopAllAction();avatar.holder.visible=false;avatar=next;avatar.holder.visible=true;actions=avatar.actions;mixer=avatar.mixer;current=null;}
    diagnostics.outfit=id;diagnostics.clothingParts=avatar.parts;diagnostics.avatarBones=avatar.boneCount;
  }
  selectAvatar('classic');animate('Idle_Loop');
  const board=fit(lib.skateboard.scene,[.39,.245,1.30],{longitudinal:true});
  const boardGlow=mesh(new THREE.BoxGeometry(.26,.014,.92),new THREE.MeshBasicMaterial({color:'#42e8e5'}),0,.045,0);boardGlow.castShadow=false;board.add(boardGlow);
  const wheels=[];board.traverse(o=>{if(/^skateboard_wheel_(FL|FR|RL|RR)$/i.test(o.name))wheels.push(o);});
  if(wheels.length!==4)throw Error('Skateboard requires four original wheels');
  board.position.y=.025;board.visible=false;player.add(board);
  const deckTop=.265;
  const aura=mesh(new THREE.SphereGeometry(1,20,12),new THREE.MeshBasicMaterial({color:'#77dcff',transparent:true,opacity:.13,depthWrite:false}));
  aura.scale.set(.8,1.1,.8);aura.position.y=.94;aura.visible=false;player.add(aura);
  const coinGeo=new THREE.CylinderGeometry(.29,.29,.09,20);
  const coinMaterial=mat('#ffbc30',{metalness:.8,roughness:.25,emissive:'#a66a07',emissiveIntensity:.24});
  const rimGeo=new THREE.TorusGeometry(.245,.025,6,20);
  const rimMat=mat('#ffed91',{metalness:.55,roughness:.35,emissive:'#815507',emissiveIntensity:.22});
  // Purpose-built collectible meshes: readable silhouette from the runner camera.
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
  const polishedRed=mat('#d31d35',{metalness:.38,roughness:.25,emissive:'#850719',emissiveIntensity:.32});
  const chrome=mat('#dde8f4',{metalness:.82,roughness:.24});
  const gold=mat('#ffb623',{metalness:.62,roughness:.28,emissive:'#a05b04',emissiveIntensity:.38});
  const navy=mat('#142b4c',{metalness:.48,roughness:.30});
  const cyan=mat('#4ef9ff',{emissive:'#12cfe9',emissiveIntensity:1.1,metalness:.25,roughness:.25});
  const bevel=(shape,material,depth=.11)=>{const m=mesh(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.027,bevelSize:.024,bevelSegments:3,curveSegments:18,steps:1}),material);m.position.z=-depth/2;return m;};
  const magnet=new THREE.Group();
  const u=new THREE.Shape();u.moveTo(-.43,.36);u.lineTo(-.43,-.03);u.absarc(0,-.03,.43,Math.PI,2*Math.PI,false);u.lineTo(.43,.36);u.lineTo(.20,.36);u.lineTo(.20,-.03);u.absarc(0,-.03,.20,0,-Math.PI,true);u.lineTo(-.20,.36);u.closePath();
  magnet.add(bevel(u,polishedRed,.20));for(const x of[-.315,.315])magnet.add(mesh(new THREE.BoxGeometry(.245,.17,.265),chrome,x,.31,0));
  const bolt=new THREE.Shape();bolt.moveTo(.05,.18);bolt.lineTo(-.09,-.03);bolt.lineTo(.01,-.03);bolt.lineTo(-.035,-.20);bolt.lineTo(.13,.045);bolt.lineTo(.025,.045);bolt.closePath();
  for(const x of[-.31,.31]){const b=bevel(bolt,gold,.025);b.position.set(x,.63,0);b.scale.setScalar(.68);magnet.add(b);}
  templates.magnet=magnet;
  const shield=new THREE.Group();
  const sh=new THREE.Shape();sh.moveTo(0,.48);sh.quadraticCurveTo(.15,.36,.42,.33);sh.lineTo(.39,-.05);sh.quadraticCurveTo(.32,-.34,0,-.49);sh.quadraticCurveTo(-.32,-.34,-.39,-.05);sh.lineTo(-.42,.33);sh.quadraticCurveTo(-.15,.36,0,.48);sh.closePath();
  shield.add(bevel(sh,gold,.13));const inset=bevel(sh,navy,.10);inset.scale.set(.82,.82,1);inset.position.z=.06;shield.add(inset);
  const trainIcon=new THREE.Shape();trainIcon.moveTo(-.18,-.17);trainIcon.lineTo(-.18,.14);trainIcon.quadraticCurveTo(-.18,.24,-.08,.24);trainIcon.lineTo(.08,.24);trainIcon.quadraticCurveTo(.18,.24,.18,.14);trainIcon.lineTo(.18,-.17);trainIcon.closePath();const icon=bevel(trainIcon,cyan,.022);icon.position.z=.155;shield.add(icon);shield.add(mesh(new THREE.BoxGeometry(.25,.12,.025),navy,0,.10,.183));for(const x of[-.10,.10])shield.add(mesh(new THREE.SphereGeometry(.035,10,8),gold,x,-.09,.19));
  templates.shield=shield;
  const double=new THREE.Group();
  const plate=new THREE.Shape();plate.moveTo(-.48,-.30);plate.lineTo(.38,-.30);plate.lineTo(.52,-.16);plate.lineTo(.52,.28);plate.lineTo(-.37,.28);plate.lineTo(-.52,.13);plate.lineTo(-.52,-.20);plate.closePath();double.add(bevel(plate,navy,.12));
  const c=document.createElement('canvas');c.width=512;c.height=256;const cx=c.getContext('2d');cx.clearRect(0,0,512,256);cx.textAlign='center';cx.textBaseline='middle';cx.font='italic 1000 190px system-ui';cx.strokeStyle='#3a2008';cx.lineWidth=15;cx.strokeText('×2',256,132);const grad=cx.createLinearGradient(0,40,0,230);grad.addColorStop(0,'#fff2a5');grad.addColorStop(.48,'#ffc44b');grad.addColorStop(1,'#e28b16');cx.fillStyle=grad;cx.fillText('×2',256,132);
  const labelTex=new THREE.CanvasTexture(c);labelTex.colorSpace=THREE.SRGBColorSpace;const labelMat=new THREE.MeshBasicMaterial({map:labelTex,transparent:true,depthWrite:false});double.add(mesh(new THREE.PlaneGeometry(.99,.49),labelMat,0,0,.092));const back=mesh(new THREE.PlaneGeometry(.99,.49),labelMat,0,0,-.092);back.rotation.y=Math.PI;double.add(back);for(const x of[-.43,.43])double.add(mesh(new THREE.BoxGeometry(.045,.34,.05),cyan,x,0,.10));templates.double=double;
  for(const type of ['magnet','shield','double']){const g=templates[type];g.userData.collectible=type;g.traverse(o=>{if(o.isMesh)o.castShadow=false;});}
  diagnostics.pickupModels={magnet:'Beveled U magnet with chrome poles',shield:'Layered shield and metro crest',double:'Two-sided readable ×2 badge'};

  const coin=new THREE.Group();const disc=mesh(coinGeo,coinMaterial);disc.rotation.x=Math.PI/2;coin.add(disc,mesh(rimGeo,rimMat,0,0,.055),mesh(rimGeo,rimMat,0,0,-.055));templates.coin=coin;
  const carModels=[lib.train1.scene,lib.train2.scene,lib.train3.scene];
  const cars=carModels.map((m,i)=>{
    const g=fit(m,[2.29,3,4.3],{longitudinal:true});
    const trim=mat(['#c34e45','#2e8e91','#d3a642'][i],{roughness:.58,metalness:.3});
    const glass=mat('#20364c',{roughness:.27,metalness:.32,emissive:'#27485c',emissiveIntensity:.28});
    const frame=mat('#414f5a',{roughness:.65,metalness:.4});
    for(const side of[-1,1]){
      g.add(mesh(new THREE.BoxGeometry(.025,.14,4.19),trim,side*1.151,.92,0));
      for(const z of[-1.36,0,1.36])g.add(mesh(new THREE.BoxGeometry(.024,.58,.86),glass,side*1.155,1.82,z));
      for(const z of[-.70,.70])g.add(mesh(new THREE.BoxGeometry(.027,1.39,.024),frame,side*1.158,1.12,z));
    }
    const light=new THREE.MeshBasicMaterial({color:'#ffe7b0'});
    for(const x of[-.76,.76])g.add(mesh(new THREE.BoxGeometry(.18,.13,.027),light,x,.68,2.153));
    g.add(mesh(new THREE.BoxGeometry(1.38,.56,.025),glass,0,1.90,2.157));
    g.add(mesh(new THREE.BoxGeometry(.92,.045,2.5),frame,0,3.01,0));
    return g;
  });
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
      g.position.set(o.pull?o.pullX:laneX(o.lane),o.pull?o.pullY:o.height||0,-o.z);if(o.type==='ramp')g.rotation.y=0;
      if(o.type==='train'){
        const count=o.length>12?3:2, unit=o.length/count;
        for(let i=0;i<3;i++){
          const c=g.children[i];c.visible=i<count;
          c.position.z=(i-(count-1)/2)*unit;
          c.scale.z=(unit-.12)/4.3;
        }
      }else if(o.type==='coin'||o.type in powerMats){g.rotation.y=o.type==='coin'?time*3+o.z*.04:Math.sin(time*2.4+o.z*.04)*.57;g.position.y+=(o.type==='coin'?0:.12*Math.sin(time*4));if(o.type!=='coin')g.scale.setScalar(1+.045*Math.sin(time*5));}
    }
    for(const [o,g] of nodesByObject)if(!visible.has(o)){scene.remove(g);nodesByObject.delete(o);(pool[o.type]??=[]).push(g);}
  }
  const demo=[];
  const lobbyTrain={type:'train',lane:1,z:10,length:15};
  demo.push(lobbyTrain);for(let i=0;i<4;i++){demo.push({type:'train',lane:-1,z:22+i*26,length:15});for(let j=0;j<5;j++)demo.push({type:'coin',lane:0,z:8+i*15+j*1.65,height:.85});}
  const magnetRing=mesh(new THREE.TorusGeometry(.83,.022,6,44),new THREE.MeshBasicMaterial({color:'#ffc746',transparent:true,opacity:.8,depthWrite:false}));magnetRing.rotation.x=Math.PI/2;magnetRing.position.y=.83;magnetRing.visible=false;player.add(magnetRing);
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
    if(lobby)lobbyTrain.z=10+((menuTime*2.4)%28);
    diagnostics.liveLobby=lobby;diagnostics.lobbyTrainZ=lobbyTrain.z;
    const portrait=H>W,crash=run?.crash||0,impact=crash?Math.max(0,1-(1.35-crash)*5):0;const follow=run?.x||0;camera.position.set(follow*(portrait?.90:.62)+Math.sin(menuTime*67)*impact*.11,(portrait?3.15:3.8)+y*.72,(portrait?4.95:6.8));camera.lookAt(follow*(portrait?.66:.40),1.65+y*.64,-5.0);if(lobby){if(mode==='shop'){camera.position.set(portrait?1.3:2.6,portrait?1.3:1.8,portrait?5.3:5.8);camera.lookAt(portrait?0:1.25,portrait?-.82:1.05,-.2);}else{const orbit=Math.sin(menuTime*.32)*.42;camera.position.set((portrait?1.0:3.0)+orbit,portrait?1.32:1.9,portrait?3.4:5.3);camera.lookAt(0,1.22,-.15);}}camera.updateMatrixWorld(true);const screenPoint=new THREE.Vector3(follow,y+.95,0).project(camera);diagnostics.playerScreen={x:screenPoint.x,y:screenPoint.y};if(mode==='shop'){const foot=new THREE.Vector3(0,0,0).project(camera),head=new THREE.Vector3(0,2.08,0).project(camera);diagnostics.previewBounds={head:head.y,foot:foot.y};}
    sky.position.copy(camera.position);
    player.position.set(run?.x||0,y,run?.crashStarted?Math.min(1.05,(1.35-crash)*1.1):0);player.visible=true;
    board.visible=!!run?.power.board&&!crash;board.rotation.y=board.visible?clamp((laneX(run.lane)-run.x)*-.12,-.22,.22):0;board.rotation.z=board.visible?clamp((laneX(run.lane)-run.x)*-.07,-.12,.12):0;
    for(const wheel of wheels)if(board.visible)wheel.rotation.x+=dt*run.speed/.115;
    rigPivot.position.y=board.visible?deckTop:0;rigPivot.rotation.y=lobby?-.22+Math.sin(menuTime*.65)*.18:Math.PI+(board.visible?.95:clamp((laneX(run?.lane||0)-(run?.x||0))*.055,-.14,.14));rigPivot.rotation.z=board.visible?board.rotation.z:run&&!crash?clamp((laneX(run.lane)-run.x)*-.055,-.14,.14):0;
    aura.visible=!!(run?.power.shield||run?.power.magnet);aura.material.color.set(run?.power.shield?'#77dcff':'#ffd25b');aura.material.opacity=run?.power.shield?.13:.055+.025*Math.sin(menuTime*8);aura.scale.set(.8+.07*Math.sin(menuTime*5),1.1,.8+.07*Math.sin(menuTime*5));diagnostics.boardVisible=board.visible;diagnostics.boardWheels=wheels.length;diagnostics.boardAsset='Tevy Street Skateboard';diagnostics.playerVisible=player.visible;
    if(skin!==lastSkin){lastSkin=skin;selectAvatar(skin);lastJump=false;}
    if(mode==='over'&&run?.crashStarted){/* preserve fall pose */}else if(!run||mode==='menu'||mode==='over'){animate('Idle_Loop');mixer.update(dt);lastJump=false;}
    else if(mode==='play'){
      const jumping=run.y>run.roof+.13;
      if(run.crash>0){animate(run.crash>1.02?'Hit_Chest':'Death01',run.crash>1.02?.33:1.02);}
      else if(run.recover>0)animate('Hit_Chest',.42);
      else if(run.roll>0&&!board.visible)animate('Roll',.78);
      else if(jumping){if(!lastJump)animate('Jump_Start',.23);else if(current==='Jump_Start'&&actions.Jump_Start.time>=actions.Jump_Start.getClip().duration*.85)animate('Jump_Loop');}
      else if(lastJump)animate('Jump_Land',.2);
      else if(current==='Jump_Land'&&actions.Jump_Land.time<actions.Jump_Land.getClip().duration*.8){}
      else if(board.visible)animate('Crouch_Idle_Loop');
      else animate(run.speed>21?'Sprint_Loop':'Jog_Fwd_Loop');
      if(current==='Jog_Fwd_Loop'||current==='Sprint_Loop')actions[current].setEffectiveTimeScale(clamp(run.speed/20,.85,1.65));
      mixer.update(dt);lastJump=jumping;
    }
    if(board.visible&&avatar.footSamples.length){
      player.updateMatrixWorld(true);let minY=Infinity;const feet=[{x:0,z:0,n:0},{x:0,z:0,n:0}];
      // Sample the actual skinned shoe geometry, not the unrigged bind-pose vertex.
      const visited=new Set();for(const sample of avatar.footSamples){const m=sample.mesh;if(!visited.has(m)){m.skeleton.update();visited.add(m);}m.getVertexPosition(sample.index,footV);m.localToWorld(footV);player.worldToLocal(footV);minY=Math.min(minY,footV.y);const f=feet[sample.side];f.x+=footV.x;f.z+=footV.z;f.n++;}
      if(Number.isFinite(minY)&&feet.every(f=>f.n)){for(const f of feet){f.x/=f.n;f.z/=f.n;}const delta=clamp(deckTop-minY,-.70,.70);rigPivot.position.y+=delta;
        board.position.x=(feet[0].x+feet[1].x)/2;board.position.z=(feet[0].z+feet[1].z)/2;
        let yaw=Math.atan2(feet[1].x-feet[0].x,feet[1].z-feet[0].z);while(yaw>Math.PI/2)yaw-=Math.PI;while(yaw< -Math.PI/2)yaw+=Math.PI;
        board.rotation.y=yaw;board.rotation.z=0;diagnostics.footGap=Math.abs(deckTop-(minY+delta));diagnostics.footSpan=Math.hypot(feet[1].x-feet[0].x,feet[1].z-feet[0].z);
      }
    }else{board.position.x=0;board.position.z=0;}
    updateObjects(run?run.objects:demo,menuTime);
    if(lobby){diagnostics.lobbyCameraX=camera.position.x;}
    magnetRing.visible=!!run?.power.magnet&&!crash;magnetRing.rotation.x=Math.PI/2+Math.sin(menuTime*4)*.24;magnetRing.rotation.y=menuTime*1.5;magnetRing.material.opacity=.45+.35*Math.sin(menuTime*8)**2;
    const ps=particles.slice(0,104);if(lobby)for(let n=0;n<24;n++)ps.push({x:Math.sin(n*2.399+menuTime*.21)*(2+n%3),y:.35+((n*.39+menuTime*.19)%2.8),z:1+n%8,color:n%3===0?'#66e5ff':'#ffcc78'});pmesh.count=ps.length;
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
