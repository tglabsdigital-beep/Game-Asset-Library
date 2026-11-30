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

(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('Actual imported assets:',list(manifest))
