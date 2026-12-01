"""Fetch approved CC0 assets on GitHub runner, never on client devices."""
import hashlib, json, struct, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parent
OUT=ROOT/'assets'/'v3'
OUT.mkdir(parents=True,exist_ok=True)
SOURCES=[
    ('fruit','24320',58968,'fresh-produce-and-groceries-apple-red-5bd9c939'),
    ('bread','24412',115564,'fresh-produce-and-groceries-sliced-loaf-bag-0a2aa4f8'),
    ('cold','24390',29932,'fresh-produce-and-groceries-milk-bottle-cc9d2c0b'),
]
manifest=[]
old=OUT/'manifest.json'
expected={x['key']:x['sha256'] for x in json.loads(old.read_text())} if old.exists() else {}
for key,asset_id,size,slug in SOURCES:
    url=f'https://cdn.3dassets.dev/assets/{asset_id}/v1/model.glb'
    path=OUT/(key+'.glb')
    if path.exists(): data=path.read_bytes()
    else:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Freshmart-Asset-CI/1.0'}),timeout=45) as response:
            data=response.read(size+1)
    if len(data)!=size or data[:4]!=b'glTF' or struct.unpack_from('<II',data,4)!=(2,len(data)): raise ValueError(f'Invalid GLB: {key}')
    n,typ=struct.unpack_from('<I4s',data,12)
    if typ!=b'JSON': raise ValueError(f'Invalid GLB JSON: {key}')
    doc=json.loads(data[20:20+n]); sha=hashlib.sha256(data).hexdigest()
    if key in expected and expected[key]!=sha: raise ValueError(f'Pinned hash mismatch: {key}')
    if any(x.get('uri') and not x['uri'].startswith('data:') for x in doc.get('images',[])+doc.get('buffers',[])): raise ValueError('External GLB resource')
    if not doc.get('meshes') or set(doc.get('extensionsRequired',[]))-{'KHR_mesh_quantization'}: raise ValueError('Unsupported GLB')
    path.write_bytes(data)
    manifest.append({'key':key,'file':path.name,'source':f'https://3dassets.dev/assets/{slug}','url':url,'revision':'v1','bytes':size,'sha256':sha,'license':'CC0-1.0','license_url':'https://creativecommons.org/publicdomain/zero/1.0/','creator':'3D Assets','ai_generated':True})
old.write_text(json.dumps(manifest,indent=2)+'\n')
print(f'Validated {len(manifest)} source models')
