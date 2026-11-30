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
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('Actual imported assets:',list(manifest))
