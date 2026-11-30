"""Download selected redistributable CC0 archives, verifying pinned original byte hashes.
No archive is executed or extracted. Existing verified archives are reused.
"""
import concurrent.futures, hashlib, json, pathlib, re, tempfile, urllib.request, zipfile, os, time
ROOT=pathlib.Path(__file__).resolve().parents[1]
CAT=ROOT/"catalog/studio-pack-sources.json"
REPORT=ROOT/"catalog/studio-pack-inventory.json"
MAX_FILE=40*1024*1024
MAX_BATCH=400*1024*1024
sources=json.loads(CAT.read_text())
assert sum(p["bytes"] for p in sources)<=MAX_BATCH
def checksum(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()
def validate(path,p):
    if path.stat().st_size!=p["bytes"] or checksum(path)!=p["expected_sha256"]:
        raise ValueError("Size or pinned SHA-256 mismatch")
    with zipfile.ZipFile(path) as z:
        entries=[i for i in z.infolist() if not i.is_dir()]
        if not entries or sum(i.file_size for i in entries)>800*1024*1024:
            raise ValueError("Archive expanded size outside limits")
        for entry in entries:
            path=pathlib.PurePosixPath(entry.filename.replace("\\","/"))
            if path.is_absolute() or ".." in path.parts:
                raise ValueError("Unsafe archive member")
        if z.testzip():raise ValueError("Archive CRC mismatch")
        counts={}
        for e in entries:
            ext=pathlib.PurePosixPath(e.filename).suffix.lower()
            if ext:counts[ext]=counts.get(ext,0)+1
        return len(entries),counts
def import_one(p):
    try:
        assert p["license"]=="CC0-1.0" and re.fullmatch("[A-Za-z0-9._-]+",p["id"])
        assert p["category"] in {"Audio","UI-UX","VFX-Shaders","2D-Sprites","3D-Models","Environments","HDRI-Lighting","PBR-Textures","Animations"}
        assert 0<p["bytes"]<=MAX_FILE
        assert re.fullmatch("[0-9a-f]{64}",p["expected_sha256"])
        dest=ROOT/p["category"]/p["provider"]/(p["id"]+".zip")
        dest.parent.mkdir(parents=True,exist_ok=True)
        used="existing verified archive"
        if dest.exists() and dest.stat().st_size==p["bytes"] and checksum(dest)==p["expected_sha256"]:
            count,types=validate(dest,p)
        else:
            urls=[p["mirror"]]
            if p["official"].endswith(".zip"):urls.append(p["official"])
            errors=[]
            with tempfile.TemporaryDirectory() as td:
                tmp=pathlib.Path(td)/"download.zip"
                for url in urls:
                    try:
                        if not url.startswith(("https://media.githubusercontent.com/media/MightyBubble/Ludots-Assets/","https://kenney.nl/media/","https://github.com/KayKit-Game-Assets/")):
                            raise ValueError("Unexpected origin")
                        req=urllib.request.Request(url,headers={"User-Agent":"TGLabs-GameAssetLibrary/1.0"})
                        with urllib.request.urlopen(req,timeout=70) as response,tmp.open("wb") as output:
                            size=0
                            while True:
                                chunk=response.read(1024*1024)
                                if not chunk:break
                                size+=len(chunk)
                                if size>p["bytes"]:raise ValueError("Download exceeds pinned size")
                                output.write(chunk)
                        count,types=validate(tmp,p)
                        os.replace(tmp,dest)
                        used=url
                        break
                    except Exception as exc:
                        errors.append(str(exc))
                else:raise ValueError("; ".join(errors))
        print("VERIFIED",p["id"],count,flush=True)
        return {**p,"path":dest.relative_to(ROOT).as_posix(),"archive_entries":count,"extensions":types,"downloaded_from":used},None
    except Exception as exc:
        print("FAILED",p["id"],exc,flush=True)
        return None,{"id":p["id"],"error":str(exc)}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    results=list(pool.map(import_one,sources))
verified=[a for a,b in results if a]
failures=[b for a,b in results if b]
REPORT.write_text(json.dumps({"verified":verified,"failures":failures},indent=2)+"\n")
print(f"Verified {len(verified)} of {len(sources)}; {sum(p['bytes'] for p in verified)} bytes.")
