"""Import a small, pinned Metro Rush asset set, without changing the shared catalog."""
from pathlib import Path, PurePosixPath
import json, shutil, struct, subprocess, sys, tempfile, zipfile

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
        report["note"] = "Archive and GLB header checks only. Rig compatibility, animation retargeting and rendering are not yet validated."
        (DEST/"asset-manifest.json").write_text(json.dumps(report,indent=2)+"\n")
        print(f"Verified packages: {len(report['verified'])}/{len(selected)}; embedded GLBs: {len(files)}")
if __name__ == "__main__":
    main()
