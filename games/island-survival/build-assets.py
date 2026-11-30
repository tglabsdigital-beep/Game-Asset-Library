import json, pathlib, zipfile, re, base64, hashlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
catalog = json.loads((ROOT / 'catalog/inventory.json').read_text())
files = []
for pack in catalog['verified']:
    archive = ROOT / pack['path']
    assert hashlib.sha256(archive.read_bytes()).hexdigest() == pack['sha256'], archive
    with zipfile.ZipFile(archive) as z:
        for path in z.namelist():
            if path.lower().endswith('.glb'):
                files.append((pack['id'], path, z.read(path)))
def pick(key, patterns, preferred=None, optional=False):
    for pattern in patterns:
        candidates = [f for f in files if re.search(pattern, pathlib.PurePosixPath(f[1]).stem.lower()) and (not preferred or preferred in f[0])]
        if candidates:
            pack,path,data = sorted(candidates, key=lambda f:(len(pathlib.PurePosixPath(f[1]).stem),f[1]))[0]
            return {'url':'data:model/gltf-binary;base64,'+base64.b64encode(data).decode(),'pack':pack,'path':path,'sha256':hashlib.sha256(data).hexdigest()}
    if not optional:
        raise ValueError(f'No GLB for {key}; available names: '+str([(p,n) for p,n,_ in files][:200]))
    return None
spec = {
 'palm': (['^tree[-_ ]?palm$','palm'], 'nature'),
 'tree': (['^tree[-_ ]?simple$','^tree[-_ ]?oak','^tree[-_ ]?default','^tree[-_ ]?pine','^tree'], 'nature'),
 'rock': (['^rock[-_ ]?large$','^rock[-_ ]?a$','^rock'], 'nature'),
 'bush': (['^plant[-_ ]?bush','^bush','^plant[-_ ]?grass','^grass','^plant'], 'nature'),
 'log': (['^log','^wood','trunk'], 'nature'),
 'fire': (['^campfire$','^campfire[-_ ]?logs','campfire'], 'nature'),
 'tent': (['^tent','shelter'], 'nature'),
 'food': (['^apple$','apple','banana','coconut','fruit'], 'food'),
 'fish': (['^fish$','fish'], 'food'),
 'boat': (['^boat','^raft','ship'], 'pirate'),
 'axe': (['^axe','hatchet'], 'survival'),
 'spear': (['^spear','spear'], 'survival'),
 'crate': (['^crate','^chest','barrel'], 'pirate'),
 'animal': (['^animal','^pig','^boar','^wolf','^bear','^deer','^chicken','^crab','^rat','^spider'], None),
 'shark': (['^shark','shark'], None),
 'water': (['^bottle','^water','^flask','^cup'], 'food'),
}
assets = {}
for key,(patterns,preferred) in spec.items():
    found = pick(key,patterns,preferred,True) or pick(key,patterns,None,True)
    if found: assets[key] = found
for key in ['palm','tree','rock','bush','fire','tent','food','boat','crate']:
    if key not in assets: raise ValueError('Missing required GLB '+key)
(HERE/'assets.generated.js').write_text('export default '+json.dumps(assets,separators=(',',':'))+';\n')
(HERE/'asset-manifest.json').write_text(json.dumps({k:{a:b for a,b in v.items() if a!='url'} for k,v in assets.items()},indent=2))
(HERE/'available-models.json').write_text(json.dumps([(p,n) for p,n,_ in files],indent=2))
print('Embedded models:', list(assets))
