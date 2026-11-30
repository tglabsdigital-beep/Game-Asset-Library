import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root=path.dirname(fileURLToPath(import.meta.url));
const repo=path.resolve(root,'../..');
const manifest=JSON.parse(await fs.readFile(path.join(root,'asset-manifest.json'),'utf8'));
if(manifest.failures.length)throw Error('Asset import incomplete');
const selection={
  runner:['quaternius-character','night-striker.glb'],
  animations:['quaternius-character','universal-animation-library.glb'],
  building1:['city-kit-commercial','building-e.glb'],
  building2:['city-kit-commercial','building-i.glb'],
  building3:['city-kit-commercial','building-j.glb'],
  building4:['city-kit-industrial','building-b.glb'],
  building5:['city-kit-commercial','building-skyscraper-a.glb'],
  building6:['city-kit-commercial','building-f.glb'],
  building7:['city-kit-commercial','building-a.glb'],
  building8:['city-kit-commercial','building-skyscraper-c.glb'],
  building9:['city-kit-industrial','building-h.glb'],
  building10:['city-kit-industrial','building-p.glb'],
  tree:['retro-urban-kit','tree-park-large.glb'],
  dumpster:['retro-urban-kit','detail-dumpster-closed.glb'],
  awning:['retro-urban-kit','detail-awning-wide.glb'],
  fence:['retro-urban-kit','wall-fence.glb'],
  stationRoof:['retro-urban-kit','roof-metal-type-a.glb'],
  warningBarrier:['retro-urban-kit','detail-barrier-type-a.glb'],
  train1:['train-kit','train-electric-subway-a.glb'],
  train2:['train-kit','train-electric-subway-b.glb'],
  train3:['train-kit','train-electric-subway-c.glb'],
  rail:['train-kit','railroad-straight.glb'],
  barrier:['retro-urban-kit','detail-barrier-strong-type-a.glb'],
  lamp:['retro-urban-kit','detail-light-single.glb'],
  bench:['retro-urban-kit','detail-bench.glb'],
};
const assets={},used=[];
for(const [key,[pack,name]] of Object.entries(selection)){
  const entry=manifest.models.find(x=>x.package===pack&&x.path.endsWith('/'+name));
  if(!entry||entry.external.length)throw Error('Missing self-contained asset: '+key);
  const bytes=await fs.readFile(path.join(root,entry.path));
  if(bytes.length!==entry.bytes)throw Error('Size mismatch '+key);
  assets[key]=bytes.toString('base64');used.push({key,...entry});
}
// Licensed, fully modelled outfit assets (not recoloured mannequin).
const {createHash}=await import('node:crypto');
const upstream='https://raw.githubusercontent.com/LuanDucate/Ducz.CharacterCreator/fcd215b58eec5c9ed97d0ba5f696d0e7dc085e08/public/models/Male/';
const outfits={
  hoodie:['Casual_Hoodie.glb','bdae92bff1aef0bf58b6bee99a3ea22a53cfd1c1'],
  casual:['Casual_2.glb','dde65b2952f58b05392a139c1bad297e401d9f1d'],
  punk:['Punk.glb','863b2e2f2400ac5f86e7ea43c0c04c03c9fa448f'],
  worker:['Worker.glb','3979f271e62242b046bfd3c07d6962064c699eff']
};
const outfitDir=path.join(root,'assets','modular-men');await fs.mkdir(outfitDir,{recursive:true});
for(const [key,[name,hash]] of Object.entries(outfits)){
  const file=path.join(outfitDir,name);let bytes;
  try{bytes=await fs.readFile(file);}catch{const response=await fetch(upstream+name,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('Outfit download '+response.status);bytes=Buffer.from(await response.arrayBuffer());}
  const digest=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(digest!==hash)throw Error('Outfit Git blob mismatch '+name);
  const meta=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  if(!meta.skins?.length||!meta.animations?.length||meta.images?.some(x=>x.uri&&!x.uri.startsWith('data:'))||meta.buffers?.some(x=>x.uri&&!x.uri.startsWith('data:')))throw Error('Incomplete outfit '+name);
  await fs.writeFile(file,bytes);assets[key]=bytes.toString('base64');
  const details={key,source:upstream+name,license:'CC0-1.0',gitBlob:hash,bytes:bytes.length,meshes:meta.meshes.map(x=>x.name),bones:meta.skins[0].joints.map(i=>meta.nodes[i].name),animations:meta.animations.map(x=>x.name)};
  used.push(details);console.log('OUTFIT',JSON.stringify(details));
}
await fs.writeFile(path.join(outfitDir,'LICENSE.txt'),'Ultimate Modular Men by Quaternius — CC0 1.0 Universal. Converted GLBs: LuanDucate/Ducz.CharacterCreator. https://quaternius.com/packs/ultimatemodularcharacters.html https://creativecommons.org/publicdomain/zero/1.0/\n');
const textures={
  gravel:'gravel_road/diff.jpg',gravelN:'gravel_road/nor_gl.jpg',gravelR:'gravel_road/rough.jpg',
  concrete:'concrete_slab_wall_02/diff.jpg',concreteN:'concrete_slab_wall_02/nor_gl.jpg',concreteR:'concrete_slab_wall_02/rough.jpg'
};
for(const [key,name] of Object.entries(textures)){
  const bytes=await fs.readFile(path.join(repo,'PBR-Textures/PolyHaven',name));assets[key]=bytes.toString('base64');used.push({key,source:'Poly Haven',path:name,bytes:bytes.length,license:'CC0-1.0'});
}
await fs.writeFile(path.join(root,'embedded-assets.mjs'),'export const assets='+JSON.stringify(assets)+';\n');
try{
  const bundle=await build({entryPoints:[path.join(root,'renderer.mjs')],bundle:true,minify:true,format:'iife',target:['es2020'],write:false,legalComments:'inline'});
  let html=await fs.readFile(path.join(root,'source.html'),'utf8');
  if(!html.includes('function render(){')||!html.includes('</body>'))throw Error('Original source changed');
  html=html.replace('function render(){','function render(){window.MetroAssets?.draw({run,mode,menuTime,worldShift,cameraX,W,H,particles,skin:mode==="shop"?(previewSkin||save.skin):save.skin});return;');
  html=html.replace('function start(){','function start(){if(window.metroAssetDiagnostics?.status!=="ready"){toast("3B motor henüz hazır değil");return;}');
  html=html.replace('</head>','<style>#game{opacity:0}#start:disabled{opacity:.45;cursor:wait}#asset-status{pointer-events:auto!important}#ui{z-index:2}#asset-webgl{z-index:1}</style></head>');
  html=html.replace('<title>METRO RUSH • Gece Ekspresi</title>','<title>METRO RUSH • Street Edition V5</title>');
  const script=bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
  const license=await fs.readFile(path.join(root,'node_modules/three/LICENSE'),'utf8');
  const credits='Kenney (city, rail, props) CC0 1.0; Quaternius (character, animation) CC0 1.0; Poly Haven (PBR) CC0 1.0. See asset-manifest.json for exact sources and checksums. Three.js license:\n'+license;
  html=html.replace('</body>',()=>'<script>'+script+'</script>\n<!-- '+credits.replace(/--/g,'—')+' -->\n</body>');
  const out=path.join(root,'dist');await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(out,'metro-rush.html'),html);
  await fs.writeFile(path.join(out,'used-assets.json'),JSON.stringify(used,null,2));
  console.log('Single HTML built:',Buffer.byteLength(html),'bytes; assets:',used.length);
}finally{await fs.rm(path.join(root,'embedded-assets.mjs'),{force:true});}
