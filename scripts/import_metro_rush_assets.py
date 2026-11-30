"""Import a small, pinned Metro Rush asset set, without changing the shared catalog."""
from pathlib import Path, PurePosixPath
import json, shutil, struct, subprocess, sys, tempfile, zipfile, base64, posixpath, hashlib, urllib.request, urllib.parse

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "games/metro-rush"
IDS = (
    "toon-characters", "city-kit-commercial", "city-kit-industrial",
    "retro-urban-kit", "train-kit", "Quaternius-Universal-Animation-Library-Standard",
)
def glb_metadata(data):
    if len(data) < 20:
        raise ValueError("truncated GLB")
    magic, version, size, chunk_size, chunk_type = struct.unpack_from("<4sIIII", data)
    if magic != b"glTF" or version != 2 or size != len(data) or chunk_type != 0x4e4f534a or chunk_size > len(data)-20:
        raise ValueError("invalid GLB header")
    obj = json.loads(data[20:20+chunk_size])
    external = [v["uri"] for k in ("buffers","images") for v in obj.get(k,[]) if "uri" in v and not v["uri"].startswith("data:")]
    return {"meshes":len(obj.get("meshes",[])), "skins":len(obj.get("skins",[])),
            "animations":[v.get("name",str(i)) for i,v in enumerate(obj.get("animations",[]))],
            "external":external}

def embed_textures(data, archive, member):
    _, _, _, length, _ = struct.unpack_from("<4sIIII",data)
    doc = json.loads(data[20:20+length])
    if any("uri" in b and not b["uri"].startswith("data:") for b in doc.get("buffers",[])):
        raise ValueError("external geometry buffer")
    names = {n.replace(chr(92),"/").casefold():n for n in archive.namelist()}
    for img in doc.get("images",[]):
        uri = img.get("uri","")
        if not uri or uri.startswith("data:"):
            continue
        decoded = urllib.parse.unquote(uri).replace(chr(92),"/")
        if ":" in decoded or decoded.startswith("/"):
            raise ValueError("nonlocal texture")
        key = posixpath.normpath(posixpath.join(posixpath.dirname(member),decoded)).casefold()
        target = names.get(key)
        if not target:
            matches = [n for k,n in names.items() if posixpath.basename(k)==posixpath.basename(decoded).casefold()]
            if len(matches)!=1:
                raise ValueError("texture missing or ambiguous")
            target=matches[0]
        raw=archive.read(target)
        if raw.startswith(bytes.fromhex("89504e470d0a1a0a")):
            mime="image/png"
        elif raw.startswith(bytes.fromhex("ffd8")):
            mime="image/jpeg"
        else:
            raise ValueError("unsupported image encoding")
        img["uri"]="data:"+mime+";base64,"+base64.b64encode(raw).decode("ascii")
    chunk=json.dumps(doc,separators=(",",":")).encode("utf-8")
    chunk+=b" "*((-len(chunk))%4)
    rest=data[20+length:]
    return struct.pack("<4sIIII",b"glTF",2,20+len(chunk)+len(rest),len(chunk),0x4e4f534a)+chunk+rest

def add_character(report):
    base="https://raw.githubusercontent.com/Seyamalam/blood-league-kickoff/main/public/assets/vendor/quaternius/"
    pinned={
        "night-striker.glb":"a466828c67a4acc9b2413212ce6d9cde235e3aed9b675680c14fd9673858f118",
        "universal-animation-library.glb":"4c748767741a3e495d89667b9a218b690ba9810b9517a12e960780e3ca72c4e9"
    }
    for name,digest in pinned.items():
        relative=Path("assets/quaternius-character")/name
        dest=DEST/relative
        dest.parent.mkdir(parents=True,exist_ok=True)
        if dest.exists() and hashlib.sha256(dest.read_bytes()).hexdigest()==digest:
            data=dest.read_bytes()
        else:
            with urllib.request.urlopen(base+name,timeout=90) as response:
                data=response.read(40*1024*1024+1)
        if hashlib.sha256(data).hexdigest()!=digest:
            raise ValueError("Character file hash mismatch: "+name)
        meta=glb_metadata(data)
        if meta["external"] or not meta["skins"]:
            raise ValueError("Character dependency or missing rig: "+name)
        dest.write_bytes(data)
        report["models"].append({"package":"quaternius-character","path":relative.as_posix(),"bytes":len(data),**meta,"license":"CC0-1.0","source":base+name,"sha256":digest})
    (DEST/"assets/quaternius-character/CREDITS.txt").write_text("Quaternius Universal Base Characters (Superhero Male FullBody) and Universal Animation Library Standard, CC0 1.0. Optimized GLB mirror: Seyamalam/blood-league-kickoff, docs/ASSET_CREDITS.md. https://quaternius.com/packs/universalbasecharacters.html https://quaternius.com/packs/universalanimationlibrary.html https://creativecommons.org/publicdomain/zero/1.0/\\n")

def main():
    all_sources = json.loads((ROOT/"catalog/studio-pack-sources.json").read_text())
    selected = [x for x in all_sources if x["id"] in IDS]
    if set(x["id"] for x in selected) != set(IDS):
        raise ValueError("Missing pinned package")
    DEST.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as directory:
        staging = Path(directory)
        (staging/"catalog").mkdir()
        (staging/"scripts").mkdir()
        (staging/"catalog/studio-pack-sources.json").write_text(json.dumps(selected))
        shutil.copy2(ROOT/"scripts/import_studio_packs.py",staging/"scripts/import_studio_packs.py")
        for pack in selected:
            relative=Path(pack["category"])/pack["provider"]/(pack["id"]+".zip")
            if (ROOT/relative).exists():
                (staging/relative).parent.mkdir(parents=True,exist_ok=True)
                shutil.copy2(ROOT/relative,staging/relative)
        subprocess.run([sys.executable,str(staging/"scripts/import_studio_packs.py")],check=True)
        report = json.loads((staging/"catalog/studio-pack-inventory.json").read_text())
        files = []
        for package in report["verified"]:
            archive = staging/package["path"]
            original = ROOT/package["path"]
            original.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(archive,original)
            with zipfile.ZipFile(archive) as z:
                for info in z.infolist():
                    name = PurePosixPath(info.filename.replace("\\","/"))
                    if info.is_dir() or name.suffix.lower() != ".glb":
                        continue
                    if name.is_absolute() or ".." in name.parts or info.file_size > 20*1024*1024:
                        continue
                    data = z.read(info)
                    try:
                        data = embed_textures(data,z,info.filename.replace(chr(92),"/"))
                        meta = glb_metadata(data)
                    except (ValueError, UnicodeError, struct.error):
                        continue
                    if meta["external"]:
                        continue
                    relative = Path("assets")/package["id"]/Path(*name.parts)
                    output = DEST/relative
                    output.parent.mkdir(parents=True,exist_ok=True)
                    output.write_bytes(data)
                    files.append({"package":package["id"],"path":relative.as_posix(),"bytes":len(data),**meta})
        report["models"] = files
        try:
            add_character(report)
        except Exception as exc:
            report["failures"].append({"id":"quaternius-character","error":str(exc)})
        report["note"] = "Archive and GLB header checks only. Rig compatibility, animation retargeting and rendering are not yet validated."
        (DEST/"asset-manifest.json").write_text(json.dumps(report,indent=2)+"\n")
        print(f"Verified packages: {len(report['verified'])}/{len(selected)}; embedded GLBs: {len(report['models'])}")
if __name__ == "__main__":
    main()
