"""CI-only import for attributed animated civilian assets. No runtime network."""
from pathlib import Path
import urllib.request, hashlib, struct, json
root=Path(__file__).resolve().parent
out=root/'assets'/'v5';out.mkdir(parents=True,exist_ok=True)
source='https://vinish.dev/free-3d-models/casual-people'
items=[
 ('person0','man-in-polo-shirt','Man in Polo Shirt'),
 ('person1','woman-in-denim-jacket','Woman in Denim Jacket'),
 ('person2','man-in-flannel-shirt','Man in Flannel Shirt'),
 ('person3','older-man-in-cardigan','Older Man in Cardigan'),
]
manifest=out/'manifest.json'
previous={e['key']:e for e in json.loads(manifest.read_text())} if manifest.exists() else {}
result=[]
for key,slug,title in items:
    url=f'https://vinish-models.pages.dev/casual-people/{slug}.glb'
    dest=out/(key+'.glb')
    if dest.exists(): data=dest.read_bytes()
    else:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Freshmart-Asset-CI/1.0'}),timeout=60) as res:
            data=res.read(2_500_001)
    if not 20<=len(data)<=2_500_000 or data[:4]!=b'glTF' or struct.unpack_from('<II',data,4)!=(2,len(data)): raise ValueError(f'Bad GLB: {key}')
    n,kind=struct.unpack_from('<I4s',data,12)
    if kind!=b'JSON': raise ValueError(f'Bad JSON chunk: {key}')
    doc=json.loads(data[20:20+n]);sha=hashlib.sha256(data).hexdigest()
    if key in previous and previous[key]['sha256']!=sha: raise ValueError(f'Unexpected hash: {key}')
    if any(x.get('uri') and not x['uri'].startswith('data:') for x in doc.get('buffers',[])+doc.get('images',[])): raise ValueError('External resource')
    clips=[a.get('name','') for a in doc.get('animations',[])]
    if not all(any(name in c.lower() for c in clips) for name in ['idle','walk','run']): raise ValueError(f'Missing clips: {key} {clips}')
    if not doc.get('skins') or not doc.get('meshes'): raise ValueError(f'Missing rig: {key}')
    if set(doc.get('extensionsRequired',[]))-{'KHR_mesh_quantization'}: raise ValueError(f'Unsupported extensions: {key}')
    accessors=doc['accessors']
    triangles=sum(accessors[q['indices']]['count']//3 if 'indices' in q else accessors[q['attributes']['POSITION']]['count']//3 for mesh in doc['meshes'] for q in mesh['primitives'] if q.get('mode',4)==4)
    if triangles>22000: raise ValueError(f'Geometry budget exceeded: {key}: {triangles}')
    dest.write_bytes(data)
    result.append({'key':key,'file':dest.name,'title':title,'creator':'vinish.dev','source':source,'url':url,'sha256':sha,'bytes':len(data),'triangles':triangles,'animations':clips,'license':'CC-BY-4.0','license_url':'https://creativecommons.org/licenses/by/4.0/','changes':'In-game scale normalization; no source mesh modification'})
manifest.write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result,indent=2))
