from pathlib import Path
import zipfile, hashlib, json, base64, struct
root=Path(__file__).resolve().parents[2]
out=Path(__file__).resolve().parent
archive=root/'3D-Models/Kenney/kenney-mini-market.zip'
inventory=json.loads((root/'catalog/inventory.json').read_text())
entry=next(x for x in inventory['verified'] if x['id']=='kenney-mini-market')
assert hashlib.sha256(archive.read_bytes()).hexdigest()==entry['sha256']
wanted={'bread':'display-bread','fruit':'display-fruit','box':'shelf-boxes','bag':'shelf-bags','cold':'freezer','register':'cash-register','person':'character-employee','cart':'shopping-cart'}
models={}
report=[]
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    for key,stem in wanted.items():
        candidates=[n for n in z.namelist() if Path(n).stem.lower().replace('_','-')==stem and n.lower().endswith('.glb')]
        assert candidates, (stem,[n for n in z.namelist() if n.lower().endswith('.glb')])
        data=z.read(candidates[0]); assert data[:4]==b'glTF'
        size=struct.unpack_from('<I',data,12)[0]
        doc=json.loads(data[20:20+size])
        assert not any('uri' in x and not x['uri'].startswith('data:') for x in doc.get('images',[])+doc.get('buffers',[])), stem
        models[key]=base64.b64encode(data).decode()
        report.append({'key':key,'archive':str(archive.relative_to(root)),'entry':candidates[0],'sha256':hashlib.sha256(data).hexdigest(),'animations':[a.get('name','') for a in doc.get('animations',[])],'license':'CC0-1.0','source':entry['source']})
(out/'models.generated.json').write_text(json.dumps(models))
(out/'asset-manifest.json').write_text(json.dumps(report,indent=2))
