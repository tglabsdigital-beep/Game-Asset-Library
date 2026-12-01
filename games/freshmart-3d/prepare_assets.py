from pathlib import Path
import zipfile, hashlib, json, base64, struct, posixpath, mimetypes, subprocess
from urllib.parse import unquote
root=Path(__file__).resolve().parents[2]
out=Path(__file__).resolve().parent
inventory=json.loads((root/'catalog/inventory.json').read_text())
models={}; report=[]
def digest(b): return hashlib.sha256(b).hexdigest()
def archive_for(key):
    e=next(x for x in inventory['verified'] if x['id']==key)
    p=root/e['path']; assert digest(p.read_bytes())==e['sha256']
    return e,zipfile.ZipFile(p)
def parse(data):
    assert data[:4]==b'glTF' and struct.unpack_from('<I',data,4)[0]==2
    size=struct.unpack_from('<I',data,12)[0]
    return json.loads(data[20:20+size]),size
def embed(key,z,n,e):
    source=z.read(n); doc,size=parse(source)
    for item in doc.get('images',[])+doc.get('buffers',[]):
        uri=item.get('uri','')
        if not uri or uri.startswith('data:'): continue
        relative=unquote(uri).replace('\\','/')
        assert '://' not in relative and not relative.startswith('/'),relative
        target=posixpath.normpath(posixpath.join(posixpath.dirname(n),relative))
        if target not in z.namelist():
            matches=[x for x in z.namelist() if posixpath.basename(x)==posixpath.basename(relative)]
            assert len(matches)==1,(target,matches)
            target=matches[0]
        item['uri']='data:'+(mimetypes.guess_type(target)[0] or 'application/octet-stream')+';base64,'+base64.b64encode(z.read(target)).decode()
    raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4)
    chunks=struct.pack('<I4s',len(raw),b'JSON')+raw+source[20+size:]
    data=struct.pack('<4sII',b'glTF',2,12+len(chunks))+chunks
    models[key]=base64.b64encode(data).decode()
    report.append({'key':key,'archive':e['path'],'archive_sha256':e['sha256'],'entry':n,'source_sha256':digest(source),'embedded_sha256':digest(data),'animations':[a.get('name','') for a in doc.get('animations',[])],'license':e['license'],'source':e['source']})
def select(e,z,wanted):
    names=[n for n in z.namelist() if n.lower().endswith('.glb')]
    for key,stem in wanted.items():
        candidates=[n for n in names if Path(n).stem.lower().replace('_','-')==stem]
        assert candidates,(stem,names)
        embed(key,z,candidates[0],e)
e,z=archive_for('kenney-mini-market')
with z:
    assert z.testzip() is None
    select(e,z,{'register':'cash-register','cart':'shopping-cart','basket':'shopping-basket','freezer':'freezer','display':'display-fruit'})
e,z=archive_for('kenney-food-kit')
with z:
    assert z.testzip() is None
    select(e,z,{'bread':'bread','fruit':'apple','box':'carton','bag':'bag','cold':'carton-small'})
e,z=archive_for('kenney-blocky-characters')
with z:
    assert z.testzip() is None
    choices=[]
    for n in sorted(z.namelist()):
        if not n.lower().endswith('.glb'): continue
        doc,_=parse(z.read(n)); clips=[a.get('name','').lower() for a in doc.get('animations',[])]
        if any('walk' in a for a in clips) and any('idle' in a for a in clips): choices.append(n)
    assert len(choices)>=4,choices
    for i,n in enumerate(choices[:4]): embed('person'+str(i),z,n,e)
audio_root=root/'games/metro-rush/assets/audio-v9'
audio_manifest=json.loads((audio_root/'manifest.json').read_text())
audio={}; audio_report=[]
for key in ['step0','step1','step2','step3','step4','click','coin','cloth','reward','musicMenu']:
    e=next(x for x in audio_manifest if x['key']==key)
    data=(audio_root/e['file']).read_bytes();assert digest(data)==e['sha256']
    args=['ffmpeg','-hide_banner','-loglevel','error','-i',str(audio_root/e['file']),'-vn','-map_metadata','-1','-ar','48000','-ac','2' if key=='musicMenu' else '1','-af','loudnorm=I=-23:TP=-2:LRA=7','-c:a','libopus','-b:a','64k' if key=='musicMenu' else '40k','-f','ogg','pipe:1']
    encoded=subprocess.check_output(args);assert encoded[:4]==b'OggS'
    audio[key]='data:audio/ogg;base64,'+base64.b64encode(encoded).decode()
    audio_report.append({**e,'embedded_sha256':digest(encoded),'transformation':'FFmpeg Opus encode, loudness normalization, 48kHz output resample'})
# Replace the selected stock visuals with validated, repository-pinned V3 GLBs.
v3=out/'assets/v3'
for e in json.loads((v3/'manifest.json').read_text()):
    data=(v3/e['file']).read_bytes()
    assert digest(data)==e['sha256'] and len(data)==e['bytes']
    doc,_=parse(data)
    models[e['key']]=base64.b64encode(data).decode()
    report=[x for x in report if x['key']!=e['key']]
    report.append({**e,'entry':str((v3/e['file']).relative_to(root)),'embedded_sha256':digest(data),'animations':[a.get('name','') for a in doc.get('animations',[])]})
# V5 rigged civilian characters replace blocky V3 NPCs; fail if CI assets are absent.
v5=out/'assets/v5'
for e in json.loads((v5/'manifest.json').read_text()):
    data=(v5/e['file']).read_bytes()
    assert digest(data)==e['sha256'] and len(data)==e['bytes']
    doc,_=parse(data)
    assert doc.get('skins')
    models[e['key']]=base64.b64encode(data).decode()
    report=[x for x in report if x['key']!=e['key']]
    report.append({**e,'entry':str((v5/e['file']).relative_to(root)),'embedded_sha256':digest(data)})
(out/'models.generated.json').write_text(json.dumps(models))
(out/'audio.generated.json').write_text(json.dumps(audio))
(out/'asset-manifest.json').write_text(json.dumps({'models':report,'audio':audio_report},indent=2))
print(json.dumps([{k:v for k,v in x.items() if k in ('key','entry','animations')} for x in report],indent=2))
