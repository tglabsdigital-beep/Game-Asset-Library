from pathlib import Path
import zipfile, hashlib, json, base64, struct, posixpath, mimetypes
from urllib.parse import unquote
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
        # Kenney GLB references shared atlas files outside the binary container.
        # Inline the original bytes from the verified archive, never the network.
        for item in doc.get('images',[])+doc.get('buffers',[]):
            uri=item.get('uri','')
            if not uri or uri.startswith('data:'): continue
            relative=unquote(uri).replace('\\','/')
            assert '://' not in relative and not relative.startswith('/'), relative
            target=posixpath.normpath(posixpath.join(posixpath.dirname(candidates[0]),relative))
            if target not in z.namelist():
                matches=[n for n in z.namelist() if posixpath.basename(n)==posixpath.basename(relative)]
                assert len(matches)==1,(target,matches)
                target=matches[0]
            payload=z.read(target)
            mime=mimetypes.guess_type(target)[0] or 'application/octet-stream'
            item['uri']='data:'+mime+';base64,'+base64.b64encode(payload).decode()
        raw=json.dumps(doc,separators=(',',':')).encode()
        raw+=b' '*((-len(raw))%4)
        chunks=struct.pack('<I4s',len(raw),b'JSON')+raw+data[20+size:]
        data=struct.pack('<4sII',b'glTF',2,12+len(chunks))+chunks
        models[key]=base64.b64encode(data).decode()
        report.append({'key':key,'archive':str(archive.relative_to(root)),'entry':candidates[0],'sha256':hashlib.sha256(data).hexdigest(),'animations':[a.get('name','') for a in doc.get('animations',[])],'license':'CC0-1.0','source':entry['source']})
(out/'models.generated.json').write_text(json.dumps(models))
(out/'asset-manifest.json').write_text(json.dumps(report,indent=2))
