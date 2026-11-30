"""Import verified asset ZIPs; preserve original archives and checksums."""
import hashlib
import json
import pathlib
import subprocess
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
LIMIT = 45 * 1024 * 1024
sources = json.loads((ROOT / "catalog/sources.json").read_text())
inventory = []
failures = []
for source in sources:
    dest = ROOT / source["category"] / "Kenney" / (source["id"] + ".zip")
    try:
        assert source["license"] == "CC0-1.0"
        assert source["url"].startswith(("https://kenney.nl/media/pages/assets/", "https://github.com/WaviestSun/atelier-packs/releases/download/", "https://opengameart.org/sites/default/files/"))
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            archive = pathlib.Path(tmp) / "asset.zip"
            if dest.is_file() and source.get("expected_sha256") and hashlib.sha256(dest.read_bytes()).hexdigest() == source["expected_sha256"]:
                archive.write_bytes(dest.read_bytes())
                print(f"Using verified cached archive: {source['id']}", flush=True)
            else:
                subprocess.run(["curl", "--fail", "--location", "--proto", "=https",
                            "--proto-redir", "=https", "--retry", "2",
                            "--connect-timeout", "20", "--max-time", "180",
                            "--max-filesize", str(LIMIT), "--output", str(archive),
                            source["url"]], check=True)
            size = archive.stat().st_size
            if not 0 < size <= LIMIT:
                raise ValueError("Archive exceeds size budget")
            with zipfile.ZipFile(archive) as z:
                files = [i for i in z.infolist() if not i.is_dir()]
                if not files or sum(i.file_size for i in files) > 400 * 1024 * 1024:
                    raise ValueError("Invalid archive or excessive expanded size")
                if z.testzip():
                    raise ValueError("ZIP integrity check failed")
                models = sum(i.filename.lower().endswith((".glb",".gltf",".fbx",".obj")) for i in files)
                if not models:
                    raise ValueError("Expected 3D models missing")
            data = archive.read_bytes()
            if source.get("expected_sha256") and hashlib.sha256(data).hexdigest() != source["expected_sha256"]:
                raise ValueError("Pinned SHA-256 mismatch")
            dest.write_bytes(data)
            inventory.append({**source, "path": dest.relative_to(ROOT).as_posix(),
                              "bytes": size, "sha256": hashlib.sha256(data).hexdigest(),
                              "archive_entries": len(files), "model_files": models})
    except Exception as exc:
        failures.append({"id": source["id"], "error": str(exc)})
        print(f"FAILED {source['id']}: {exc}", flush=True)
(ROOT / "catalog/inventory.json").write_text(json.dumps({"verified": inventory, "failures": failures}, indent=2) + "\n")
print(f"Verified {len(inventory)} of {len(sources)} archives.")
