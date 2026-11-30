"""Fetch a bounded, curated CC0 collection using the official Poly Haven API."""
import hashlib, json, pathlib, shutil, tempfile, urllib.request, urllib.parse, time
ROOT=pathlib.Path(__file__).resolve().parents[1]
LIMIT=40*1024*1024
UA="TGLabs-GameAssetLibrary/1.0 (curated offline game assets)"
def request(url):
    if urllib.parse.urlparse(url).scheme!="https":
        raise ValueError("HTTPS required")
    return urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=60)
def get(url, limit=LIMIT):
    for attempt in range(3):
        try:
            with request(url) as r:
                data=r.read(limit+1)
            if not data or len(data)>limit: raise ValueError("Invalid download size")
            return data
        except Exception:
            if attempt==2: raise
            time.sleep(2**attempt)
def save(meta,target):
    url=meta if isinstance(meta,str) else meta["url"]
    data=get(url)
    if isinstance(meta,dict) and meta.get("md5") and hashlib.md5(data).hexdigest()!=meta["md5"]:
        raise ValueError("Provider MD5 mismatch")
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_bytes(data)
    return {"file":target.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"url":url}
def find_variant(tree,fmt):
    if fmt in tree and isinstance(tree[fmt],dict) and "url" in tree[fmt]:return tree[fmt]
    for k,v in tree.items():
        if isinstance(v,dict):
            result=find_variant(v,fmt)
            if result:return result
    return None
def variants(tree, keys=()):
    if isinstance(tree,dict):
        if isinstance(tree.get("url"),str):
            yield keys,tree
        for k,v in tree.items():
            if isinstance(v,dict) and k!="include":
                yield from variants(v,keys+(str(k).lower(),))
def choose_map(tree, aliases, extensions):
    import re
    matches=[]
    for keys,meta in variants(tree):
        name=pathlib.PurePosixPath(urllib.parse.urlparse(meta["url"]).path).name.lower()
        tokens=re.split(r"[^a-z0-9]+",name)
        if "1k" not in keys and "1k" not in tokens:continue
        ext=pathlib.PurePosixPath(name).suffix.lstrip(".")
        if ext not in extensions:continue
        if not any(a in keys or a in name for a in aliases):continue
        matches.append((extensions.index(ext),meta["url"],meta))
    return min(matches,key=lambda x:x[:2])[2] if matches else None
def safe_rel(name):
    p=pathlib.PurePosixPath(name)
    if p.is_absolute() or ".." in p.parts:raise ValueError("Unsafe asset path "+name)
    return p
sources=json.loads((ROOT/"catalog/coastal-sources.json").read_text())
previous=ROOT/"catalog/coastal-inventory.json"
old=json.loads(previous.read_text()).get("verified",[]) if previous.exists() else []
verified=[];failures=[]
for item in sources:
    aid=item["id"];kind=item["type"]
    category={"texture":"PBR-Textures","model":"3D-Models","hdri":"HDRI-Lighting"}[kind]
    dest=ROOT/category/"PolyHaven"/aid
    try:
        cached=next((x for x in old if x["id"]==aid),None)
        if cached and all((ROOT/f["path"]).is_file() and hashlib.sha256((ROOT/f["path"]).read_bytes()).hexdigest()==f["sha256"] for f in cached["files"]):
            verified.append(cached);continue
        api=json.loads(get("https://api.polyhaven.com/files/"+aid,4*1024*1024))
        with tempfile.TemporaryDirectory() as tmp:
            stage=pathlib.Path(tmp)
            records=[]
            if kind=="texture":
                for key in ["diff","nor_gl","rough","arm"]:
                    aliases={"diff":["diff","diffuse","albedo","color"],"nor_gl":["nor_gl","normal_gl","normalgl"],"rough":["rough","roughness"],"arm":["arm","orm"]}[key]
                    meta=choose_map(api,aliases,["jpg","png"])
                    if not meta:
                        if key=="arm":continue
                        raise ValueError("Missing texture map "+key+"; API keys: "+str(list(api)))
                    ext=pathlib.PurePosixPath(urllib.parse.urlparse(meta["url"]).path).suffix
                    name=key+ext
                    records.append((name,save(meta,stage/name)))
            elif kind=="hdri":
                meta=next((m for keys,m in variants(api) if ("1k" in keys or "_1k." in m["url"].lower()) and m["url"].lower().endswith(".hdr")),None)
                if not meta: raise ValueError("Missing 1k HDRI; API keys: "+str(list(api)))
                records.append(("sky.hdr",save(meta,stage/"sky.hdr")))
            else:
                meta=find_variant(api.get("gltf",{}).get("1k",{}),"gltf")
                if not meta:raise ValueError("Missing 1k glTF")
                name=pathlib.PurePosixPath(urllib.parse.urlparse(meta["url"]).path).name
                records.append((name,save(meta,stage/name)))
                includes=meta.get("include",{})
                for rel,entry in includes.items():
                    target=safe_rel(rel)
                    records.append((str(target),save(entry,stage/target)))
                doc=json.loads((stage/name).read_text())
                for obj in doc.get("buffers",[])+doc.get("images",[]):
                    uri=obj.get("uri","")
                    if uri and not uri.startswith("data:") and not (stage/safe_rel(uri)).is_file():
                        raise ValueError("Missing glTF dependency: "+uri)
                if not doc.get("meshes"):raise ValueError("No meshes")
            total=sum(x["bytes"] for _,x in records)
            if total>90*1024*1024:raise ValueError("Asset exceeds budget")
            dest.mkdir(parents=True,exist_ok=True)
            for rel,record in records:
                target=dest/rel
                target.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(stage/rel,target)
                record["path"]=target.relative_to(ROOT).as_posix()
            verified.append({**item,"files":[r for _,r in records],"bytes":total})
            print("VERIFIED",aid,total,flush=True)
    except Exception as exc:
        failures.append({"id":aid,"error":str(exc)})
        print("FAILED",aid,exc,flush=True)
previous.write_text(json.dumps({"verified":verified,"failures":failures},indent=2)+"\n")
print("Verified",len(verified),"of",len(sources))
