import hashlib, json, pathlib, re, zipfile, struct, posixpath, base64, mimetypes
from urllib.parse import unquote
here=pathlib.Path(__file__).resolve().parent
root=here.parents[1]
catalog=json.loads((root/'catalog/inventory.json').read_text())
models=[]
def pack_gltf(z, name):
    raw=z.read(name)
    binary=b''
    if name.lower().endswith('.glb'):
        if raw[:4]!=b'glTF': raise ValueError('Invalid GLB')
        n,_=struct.unpack_from('<II',raw,12)
        doc=json.loads(raw[20:20+n])
        if 20+n+8<=len(raw):
            size,kind=struct.unpack_from('<II',raw,20+n)
            if kind==0x004e4942: binary=raw[28+n:28+n+size]
    else:
        doc=json.loads(raw)
    base=posixpath.dirname(name)
    def read_uri(uri):
        if uri.startswith('data:'): return base64.b64decode(uri.split(',',1)[1])
        return z.read(posixpath.normpath(posixpath.join(base,unquote(uri))))
    blob=bytearray()
    def append(data):
        while len(blob)%4:blob.append(0)
        offset=len(blob);blob.extend(data);return offset
    offsets=[]
    for b in doc.get('buffers',[]):
        data=read_uri(b['uri']) if 'uri' in b else binary
        offsets.append(append(data[:b['byteLength']]))
    views=doc.setdefault('bufferViews',[])
    for v in views:
        v['byteOffset']=v.get('byteOffset',0)+offsets[v.get('buffer',0)]
        v['buffer']=0
    for image in doc.get('images',[]):
        if 'uri' not in image:continue
        uri=image.pop('uri')
        data=read_uri(uri)
        offset=append(data)
        image['bufferView']=len(views)
        views.append({'buffer':0,'byteOffset':offset,'byteLength':len(data)})
        image['mimeType']=uri.split(';',1)[0][5:] if uri.startswith('data:') else (mimetypes.guess_type(uri)[0] or 'image/png')
    doc['buffers']=[{'byteLength':len(blob)}]
    j=json.dumps(doc,separators=(',',':')).encode()
    j+=b' '*((-len(j))%4)
    blob.extend(b'\0'*((-len(blob))%4))
    return struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(blob))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(blob),0x004e4942)+blob
for pack in catalog['verified']:
    archive=root/pack['path']
    assert hashlib.sha256(archive.read_bytes()).hexdigest()==pack['sha256']
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            if name.lower().endswith(('.glb','.gltf')):
                try: models.append((pack['id'],name,pack_gltf(z,name)))
                except Exception as exc: print('Skip',name,str(exc))
        print(pack['id'], 'model names:', [pathlib.PurePosixPath(n).stem for p,n,d in models if p==pack['id']][:400])
out=here/'assets';out.mkdir(exist_ok=True)
spec={
 'palm':('nature',['^tree.?palm','palm']),
 'tree':('nature',['^tree.?oak','^tree.?simple','^tree.?pine','^tree']),
 'rock':('nature',['^rock.?large','^rock']),
 'bush':('nature',['^plant.?bush','^bush','^plant']),
 'log':('nature',['^log','^wood','trunk']),
 'fire':('nature',['campfire','fire']),
 'tent':('survival',['tent','shelter']),
 'fruit':('food',['^apple','banana','fruit']),
 'fish':('food',['^fish','fish']),
 'boat':('pirate',['^boat','^raft','ship']),
 'crate':('pirate',['^crate','^chest','barrel']),
 'axe':('survival',['axe']),
 'spear':('survival',['spear']),
 'animal':('', ['^boar','^pig','^wolf','^bear','^deer','^crab','^rat','^spider']),
 'water':('food',['bottle','cup','glass']),
}
manifest={}
for key,(pack,patterns) in spec.items():
    choice=None
    for preference in [pack,'']:
        for pat in patterns:
            found=[m for m in models if preference in m[0] and re.search(pat,pathlib.PurePosixPath(m[1]).stem.lower())]
            if found:
                choice=min(found,key=lambda m:(len(pathlib.PurePosixPath(m[1]).stem),m[1]))
                break
        if choice:break
    if choice:
        p,n,data=choice
        (out/(key+'.glb')).write_bytes(data)
        manifest[key]={'pack':p,'source':n,'sha256':hashlib.sha256(data).hexdigest(),'license':'CC0-1.0'}
    else: print('Unavailable:',key)
for key in ['palm','tree','rock','fruit','boat','crate']:
    assert key in manifest, f'No valid model for {key}'

# Use verified high-detail assets for the island's visual upgrade.
import shutil, subprocess, tempfile
coastal=json.loads((root/'catalog/coastal-inventory.json').read_text())
production=json.loads((root/'catalog/production-inventory.json').read_text())
def verified_copy(rec,dest):
    src=root/rec['path']
    assert hashlib.sha256(src.read_bytes()).hexdigest()==rec['sha256'],src
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(src,dest)
def byid(collection,key):
    return next(x for x in collection['verified'] if x['id']==key)
class LocalFiles:
    def __init__(self,folder): self.folder=folder
    def read(self,name): return (self.folder/name).read_bytes()
for key,aid in {'rock':'boulder_01','crate':'wooden_crate_01','log':'dead_tree_trunk','bush':'shrub_02','stump':'tree_stump_01','fern':'fern_02','grass':'grass_medium_01'}.items():
    pack=byid(coastal,aid)
    for rec in pack['files']:
        assert hashlib.sha256((root/rec['path']).read_bytes()).hexdigest()==rec['sha256']
    scene=next(root/r['path'] for r in pack['files'] if r['path'].endswith('.gltf'))
    data=pack_gltf(LocalFiles(scene.parent),scene.name)
    (out/(key+'.glb')).write_bytes(data)
    manifest[key]={'pack':'Poly Haven/'+aid,'source':str(scene.relative_to(root)),'sha256':hashlib.sha256(data).hexdigest(),'license':'CC0-1.0'}
for key,aid in {'sand':'coast_sand_01','forest':'forrest_sand_01','rockground':'aerial_grass_rock','wood':'wooden_rough_planks'}.items():
    pack=byid(coastal,aid)
    for rec in pack['files']:
        verified_copy(rec,out/'materials'/key/pathlib.Path(rec['path']).name)
    manifest['material_'+key]={'pack':'Poly Haven/'+aid,'license':'CC0-1.0','files':pack['files']}
pack=byid(coastal,'secluded_beach')
verified_copy(pack['files'][0],out/'sky.hdr')
manifest['sky']={'pack':'Poly Haven/secluded_beach','license':'CC0-1.0','files':pack['files']}
font=byid(production,'google-fonts')
for family,filename,target in [('barlowcondensed','BarlowCondensed-SemiBold.ttf','display.ttf'),('notosans','NotoSans[wdth,wght].ttf','body.ttf')]:
    rec=next(r for r in font['files'] if r['path'].endswith('/'+family+'/'+filename))
    verified_copy(rec,out/'fonts'/target)
    license_file=next(r for r in font['files'] if r['path'].endswith('/'+family+'/OFL.txt'))
    verified_copy(license_file,out/'licenses'/(family+'-OFL.txt'))
    manifest['font_'+family]={'pack':'Google Fonts/'+family,'license':'OFL-1.1','source':rec['path']}
def convert_audio(src,dest,seconds=None):
    dest.parent.mkdir(parents=True,exist_ok=True)
    args=['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(src)]
    if seconds:args+=['-t',str(seconds)]
    args+=['-vn','-ac','2' if dest.stem in ('ambience','music') else '1','-ar','44100' if dest.stem in ('ambience','music') else '22050','-c:a','libvorbis','-q:a','3',str(dest)]
    subprocess.run(args,check=True)
    assert dest.stat().st_size>200
music=byid(production,'ragnar-orchestral-world')
rec=next(r for r in music['files'] if 'the_tribe_is_mellow' in r['path'])
assert hashlib.sha256((root/rec['path']).read_bytes()).hexdigest()==rec['sha256']
convert_audio(root/rec['path'],out/'audio'/'music.ogg')
manifest['music']={'pack':music['id'],'license':music['license'],'source':rec['path']}
for key,aid,patterns in [('impact','metal-wood-sfx',['wood','hit','impact']),('footstep','fantozzi-footsteps',['grass','sand','stone']),('ambience','nature-sounds',['ocean','sea','wave','wind','forest','birds'])]:
    pack=byid(production,aid)
    rec=next(r for r in pack['files'] if pathlib.Path(r['path']).suffix.lower() in ('.zip','.7z'))
    archive=root/rec['path']
    assert hashlib.sha256(archive.read_bytes()).hexdigest()==rec['sha256']
    with tempfile.TemporaryDirectory() as tmp:
        temp=pathlib.Path(tmp)
        if archive.suffix=='.zip':
            with zipfile.ZipFile(archive) as z:
                names=[n for n in z.namelist() if pathlib.PurePosixPath(n).suffix.lower() in ('.wav','.ogg','.mp3','.flac')]
                assert names
                name=min(names,key=lambda n:(next((i for i,p in enumerate(patterns) if p in n.lower()),len(patterns)),len(n),n))
                src=temp/('source'+pathlib.Path(name).suffix)
                src.write_bytes(z.read(name))
        else:
            # Import from verified archive in a disposable directory; no scripts run.
            subprocess.run(['7z','x','-y','-o'+tmp,str(archive)],check=True,capture_output=True)
            candidates=[n for n in temp.rglob('*') if n.is_file() and n.suffix.lower() in ('.wav','.ogg','.mp3','.flac')]
            assert candidates
            src=min(candidates,key=lambda n:(next((i for i,p in enumerate(patterns) if p in n.name.lower()),len(patterns)),len(n.name),str(n)))
            name=src.relative_to(temp).as_posix()
        convert_audio(src,out/'audio'/(key+'.ogg'),60 if key=='ambience' else 2)
        manifest[key+'_audio']={'pack':aid,'license':pack['license'],'author':pack.get('author',''),'source':pack['source'],'archive_member':name}
(out/'licenses'/'ASSET_ATTRIBUTION.txt').write_text('Poly Haven CC0: https://polyhaven.com/license\nKenney CC0: https://kenney.nl/assets\nMusic: Ragnar Random, CC0, https://opengameart.org/content/orchestral-and-world-music-pack\nFootsteps: Fantozzi, CC0, https://opengameart.org/content/fantozzis-footsteps-grasssand-stone\nNature sounds: Antoine Goumain (Antoinemax), CC BY 4.0, https://opengameart.org/content/nature-sounds-pack — selected and converted to Ogg Vorbis. https://creativecommons.org/licenses/by/4.0/\nMetal and wood SFX: CC0, https://opengameart.org/content/100-cc0-metal-and-wood-sfx\n',encoding='utf8')


# V0.3 art gate: obtain the original, publicly licensed source files from
# Poly Haven's documented API. Never silently accept the previous toy trees.
import urllib.request, urllib.parse, time
UA='TGLabs-Game-Studio/0.3 (+https://github.com/tglabsdigital-beep/Game-Asset-Library)'
MAX_FILE=128*1024*1024
def fetch_bytes(url, expected=None):
    if urllib.parse.urlparse(url).scheme!='https':
        raise ValueError('Only HTTPS asset sources are allowed')
    if expected is not None and not 0<int(expected)<=MAX_FILE:
        raise ValueError(f'File outside mobile source budget: {expected}')
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=90) as response:
                data=response.read(MAX_FILE+1)
            if not data or len(data)>MAX_FILE or (expected is not None and len(data)!=int(expected)):
                raise ValueError(f'Download size mismatch: {len(data)} vs {expected}')
            return data
        except Exception:
            if attempt==2: raise
            time.sleep(2**attempt)
def download_record(rec):
    data=fetch_bytes(rec['url'],rec.get('size'))
    digest=rec.get('md5')
    if digest and hashlib.md5(data).hexdigest()!=digest:
        raise ValueError('Provider MD5 verification failed')
    return data
def poly_info(aid):
    return json.loads(fetch_bytes('https://api.polyhaven.com/files/'+aid))
def import_poly_model(key, candidates, simplify=False):
    errors=[]
    for aid in candidates:
        try:
            info=poly_info(aid)
            record=info['gltf']['1k']['gltf']
            with tempfile.TemporaryDirectory() as tmp:
                folder=pathlib.Path(tmp)
                name=pathlib.PurePosixPath(urllib.parse.urlparse(record['url']).path).name
                (folder/name).write_bytes(download_record(record))
                doc=json.loads((folder/name).read_bytes())
                dependencies=record.get('include',{})
                for uri,dep in dependencies.items():
                    target=(folder/urllib.parse.unquote(uri)).resolve()
                    if not target.is_relative_to(folder.resolve()): raise ValueError('Unsafe dependency path')
                    target.parent.mkdir(parents=True,exist_ok=True)
                    target.write_bytes(download_record(dep))
                data=pack_gltf(LocalFiles(folder),name)
                raw=folder/'original.glb'
                raw.write_bytes(data)
                final=raw
                if simplify:
                    final=folder/'mobile.glb'
                    subprocess.run(['npx','--yes','@gltf-transform/cli@4.5.1','simplify',str(raw),str(final),'--ratio','0.12','--error','0.025'],check=True,timeout=300)
                    data=final.read_bytes()
                n=struct.unpack_from('<I',data,12)[0]
                packed=json.loads(data[20:20+n])
                triangles=sum((packed['accessors'][p['indices']]['count'] if 'indices' in p else packed['accessors'][p['attributes']['POSITION']]['count'])//3 for m in packed['meshes'] for p in m['primitives'] if p.get('mode',4)==4)
                if not triangles or not packed.get('images'): raise ValueError('Missing geometry or textures')
                if simplify and triangles>150000: raise ValueError(f'Mobile triangle budget exceeded: {triangles}')
                (out/(key+'.glb')).write_bytes(data)
                manifest[key]={'pack':'Poly Haven/'+aid,'source':'https://polyhaven.com/a/'+aid,'license':'CC0-1.0','sha256':hashlib.sha256(data).hexdigest(),'triangles':triangles,'bytes':len(data),'optimized':simplify}
                print('ART_GATE',key,aid,triangles,len(data),flush=True)
                return
        except Exception as e:
            errors.append(f'{aid}: {e}')
            print('Art candidate failed:',errors[-1],flush=True)
    raise RuntimeError(f'No approved model for {key}: {errors}')
import_poly_model('tree',['pine_sapling_medium','pine_sapling_small'],True)
import_poly_model('palm',['fir_sapling_medium','pine_sapling_small'],True)
import_poly_model('fruit',['food_apple_01'])
import_poly_model('axe',['hatchet','wooden_axe_03'])
sky_id='kloofendal_38d_partly_cloudy_puresky'
sky_record=poly_info(sky_id)['hdri']['2k']['hdr']
sky_bytes=download_record(sky_record)
(out/'sky.hdr').write_bytes(sky_bytes)
manifest['sky']={'pack':'Poly Haven/'+sky_id,'source':'https://polyhaven.com/a/'+sky_id,'license':'CC0-1.0','sha256':hashlib.sha256(sky_bytes).hexdigest()}
for rec in byid(coastal,'mud_forest')['files']:
    verified_copy(rec,out/'materials'/'soil'/pathlib.Path(rec['path']).name)
manifest['material_soil']={'pack':'Poly Haven/mud_forest','license':'CC0-1.0'}
print('ART_GATE_PASS: textured conifers, fruit, hatchet, HDRI and soil',flush=True)


# Reuse the verified ISC-licensed Lucide artwork, not emoji or text placeholders.
icons=byid(production,'lucide')
for name in ['backpack','hammer','pause','axe','hand','footprints','droplet','apple','fish','heart','flame','compass','tree-pine','pickaxe','package']:
    rec=next(r for r in icons['files'] if r['path'].endswith('/'+name+'.svg'))
    source=root/rec['path']
    assert hashlib.sha256(source.read_bytes()).hexdigest()==rec['sha256']
    target=out/'icons'/(name+'.svg')
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(source.read_text().replace('currentColor','#eee9db').replace('width="24"','width="96"').replace('height="24"','height="96"'))
verified_copy(next(r for r in icons['files'] if r['path'].endswith('/LICENSE')),out/'licenses'/'Lucide-LICENSE.txt')
manifest['hud_icons']={'pack':'Lucide','source':'https://lucide.dev','license':'ISC','count':15}

(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('Actual imported assets:',list(manifest))
