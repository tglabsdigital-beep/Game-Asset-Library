import hashlib, json, pathlib, re, zipfile, struct
here=pathlib.Path(__file__).resolve().parent
root=here.parents[1]
catalog=json.loads((root/'catalog/inventory.json').read_text())
models=[]
for pack in catalog['verified']:
    archive=root/pack['path']
    assert hashlib.sha256(archive.read_bytes()).hexdigest()==pack['sha256']
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            if name.lower().endswith('.glb'):
                data=z.read(name)
                if data[:4]!=b'glTF': continue
                n,typ=struct.unpack_from('<II',data,12)
                doc=json.loads(data[20:20+n])
                if any(i.get('uri','').startswith(('../','./')) or ('uri' in i and not i['uri'].startswith('data:')) for i in doc.get('images',[])): continue
                models.append((pack['id'],name,data))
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
