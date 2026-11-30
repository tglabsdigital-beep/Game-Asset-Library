"""Import curated permissively licensed production resources, preserving source provenance.
Never execute downloaded code. Engine projects are references, not validated game plugins.
"""
from pathlib import Path, PurePosixPath
from urllib.parse import urljoin, urlparse, unquote, quote
from urllib.request import Request, urlopen
from html.parser import HTMLParser
import hashlib, json, os, re, shutil, subprocess, tempfile, zipfile

ROOT=Path(__file__).resolve().parents[1]
REPORT=ROOT/"catalog/production-inventory.json"
SOURCES=json.loads((ROOT/"catalog/production-sources.json").read_text())
LIMIT=40*1024*1024
TOTAL=250*1024*1024
used=0
old=json.loads(REPORT.read_text()).get("verified",[]) if REPORT.exists() else []
verified=[];failures=[]
def digest(p):
    with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def download(url,path,limit=LIMIT):
    assert url.startswith("https://"),url
    with urlopen(Request(url,headers={"User-Agent":"TGLabs-GameAssetLibrary/1.0"}),timeout=35) as r,path.open("wb") as out:
        n=0
        while True:
            data=r.read(1024*1024)
            if not data:break
            n+=len(data)
            if n>limit:raise ValueError("Download exceeds file budget")
            out.write(data)
    if not path.stat().st_size:raise ValueError("Empty response")
def record(path):
    return {"path":path.relative_to(ROOT).as_posix(),"bytes":path.stat().st_size,"sha256":digest(path)}
class Links(HTMLParser):
    def __init__(self):super().__init__();self.links=[]
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            href=dict(attrs).get("href")
            if href:self.links.append(href)
def check_audio(p):
    ext=p.suffix.lower()
    allowed={".wav",".ogg",".mp3",".flac",".aiff",".aif",".m4a",".opus",".mid",".xm",".it",".mod"}
    if ext==".zip":
        with zipfile.ZipFile(p) as z:
            entries=[i for i in z.infolist() if not i.is_dir()]
            if sum(i.file_size for i in entries)>500*1024*1024:raise ValueError("Expanded archive too large")
            for i in entries:
                path=PurePosixPath(i.filename.replace("\\","/"))
                if path.is_absolute() or ".." in path.parts:raise ValueError("Unsafe archive entry")
            if z.testzip():raise ValueError("Invalid ZIP CRC")
            return sum(PurePosixPath(i.filename).suffix.lower() in allowed for i in entries)
    if ext==".7z":
        subprocess.run(["7z","t",str(p)],check=True,capture_output=True,timeout=60)
        listing=subprocess.check_output(["7z","l","-slt",str(p)],text=True,timeout=30)
        return sum(PurePosixPath(line[7:]).suffix.lower() in allowed for line in listing.splitlines() if line.startswith("Path = "))
    if ext in allowed:
        result=subprocess.run(["ffprobe","-v","error","-select_streams","a:0","-show_entries","stream=codec_name","-of","csv=p=0",str(p)],capture_output=True,text=True,timeout=25)
        if result.returncode or not result.stdout.strip():raise ValueError("Not decodable audio")
        return 1
    raise ValueError("Unsupported audio archive")
def import_audio(p,stage):
    urls=[]
    page_error=[]
    for host in ["opengameart.org","lpc.opengameart.org"]:
        page="https://"+host+"/content/"+p["slug"]
        try:
            html=stage/"page.html";download(page,html,3*1024*1024)
            txt=html.read_text(errors="replace");parser=Links();parser.feed(txt)
            needle="creativecommons.org/publicdomain/zero/1.0" if p["license"]=="CC0-1.0" else "creativecommons.org/licenses/by/4.0"
            if needle not in txt:raise ValueError("License link not found")
            for link in parser.links:
                url=urljoin(page,link)
                parsed=urlparse(url)
                name=unquote(PurePosixPath(parsed.path).name)
                if parsed.hostname not in ("opengameart.org","lpc.opengameart.org"):continue
                if "/sites/default/files/" not in parsed.path:continue
                if not name.lower().endswith((".zip",".7z",".wav",".ogg",".mp3",".flac",".aif",".aiff",".opus",".m4a")):continue
                if p.get("files") and name not in p["files"]:continue
                # Ignore previews; download only published asset attachments.
                if "/preview" in parsed.path.lower():continue
                if url not in urls:urls.append(url)
            if urls:break
        except Exception as e:page_error.append(str(e))
    if not urls:
        # Explicit filenames independently checked against the creator's asset page.
        urls=["https://opengameart.org/sites/default/files/"+quote(n) for n in p.get("files",[])]
    if not urls:raise ValueError("No licensed attachment links: "+"; ".join(page_error))
    out=stage/"files";out.mkdir()
    count=0;size=0;downloads=[];errors=[]
    for url in urls[:24]:
        name=unquote(PurePosixPath(urlparse(url).path).name)
        if "/" in name or "\\" in name or name in (".",".."):continue
        f=out/name
        if f.exists():continue
        try:
            download(url,f)
            n=check_audio(f)
            if n<1:raise ValueError("No audio content")
            size+=f.stat().st_size
            if size>65*1024*1024:raise ValueError("Collection exceeds audio budget")
            count+=n;downloads.append(url)
        except Exception as exc:
            f.unlink(missing_ok=True);errors.append({"url":url,"error":str(exc)})
    if not count:raise ValueError("No verified audio files: "+str(errors))
    return out,{"audio_files":count,"download_urls":downloads,"attachment_failures":errors}
def import_video(p,stage):
    out=stage/"files";out.mkdir()
    target=out/"sintel-trailer-480p.mp4"
    download(p["url"],target)
    result=subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=codec_name,width,height","-of","csv=p=0",str(target)],capture_output=True,text=True,timeout=25)
    if result.returncode or not result.stdout.strip():raise ValueError("Video decode validation failed")
    (out/"ATTRIBUTION.txt").write_text(p["attribution"]+"\n"+p["license_url"]+"\n"+p["source"]+"\n",encoding="utf-8")
    return out,{"video_stream":result.stdout.strip(),"download_url":p["url"]}
def run(*args,cwd=None):
    return subprocess.check_output(args,cwd=cwd,text=True,stderr=subprocess.STDOUT,timeout=180).strip()
def import_git(p,stage):
    src=stage/"upstream";out=stage/"files";out.mkdir()
    url="https://github.com/"+p["repo"]+".git"
    # Sparse checkout: resolve and record actual commit, then copy only reviewed paths.
    run("git","clone","--depth","1","--filter=blob:none","--sparse",url,str(src))
    commit=run("git","rev-parse","HEAD",cwd=src)
    paths=p.get("paths",[])
    if p["kind"]=="godot":
        all_paths=[]
        for base in ("2d","3d","gui","misc"):
            try:
                names=run("git","ls-tree","-d","--name-only","HEAD:"+base,cwd=src).splitlines()
            except Exception:continue
            all_paths.extend(base+"/"+n for n in names)
        groups={"Tilemaps-Level-Data":r"tile.?map|grid.?map|platformer",
                "Navigation-Meshes":r"navigation|astar|pathfind",
                "Physics-Materials-Colliders":r"physics|kinematic|rigid.?body",
                "Lighting-Reflection-Probes":r"light|reflection|global.?illumination",
                "Prefabs":r"instanc|scene.?chang|scene.?instanc",
                "Data-Assets":r"resource|saving|serialization",
                "Particle-Systems":r"particle"}
        paths=[]
        mapping={}
        for category,pattern in groups.items():
            matches=[n for n in all_paths if re.search(pattern,n,re.I)][:3]
            mapping[category]=matches
            for n in matches:
                if n not in paths:paths.append(n)
        if not paths:raise ValueError("No matching Godot reference projects")
    if paths and paths!=["."]:run("git","sparse-checkout","set","--",*paths,cwd=src)
    else:run("git","sparse-checkout","disable",cwd=src)
    licenses=[]
    if p.get("root_license"):
        for name in [p["root_license"],"LICENSE.md","LICENSE.txt","LICENSE","COPYING"]:
            f=src/name
            if f.is_file():
                licenses.append(f);break
        if not licenses:raise ValueError("Upstream license missing")
    if p.get("per_dir_license"):
        for name in paths:
            f=src/name/p["per_dir_license"]
            if not f.is_file():raise ValueError("Font license missing: "+name)
            licenses.append(f)
    for f in licenses:
        dest=out/f.relative_to(src);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,dest)
    selected=[]
    for name in paths:
        folder=src/name
        if not folder.exists():continue
        for f in folder.rglob("*"):
            if not f.is_file() or f.is_symlink():continue
            rel=f.relative_to(src)
            if ".git" in rel.parts or ".godot" in rel.parts or "node_modules" in rel.parts:continue
            if p["kind"]=="godot" and f.suffix.lower() not in {".gd",".gdshader",".gdshaderinc",".tscn",".tres",".godot",".json",".md",".txt",".cfg",".cs"}:continue
            if p["kind"]!="godot" and f.suffix.lower() not in p["extensions"]:continue
            if f.stat().st_size>LIMIT:continue
            with f.open("rb") as handle:
                if handle.read(64).startswith(b"version https://git-lfs.github.com/spec/v1"):continue
            selected.append(f)
    if p.get("max_files"):
        selected=sorted((f for f in selected if f.suffix.lower() in {".mp4",".webm",".mov",".ogv"}),key=lambda f:f.stat().st_size)[:p["max_files"]]
    total=sum(f.stat().st_size for f in selected)
    if not selected or total>90*1024*1024:raise ValueError("No files or repo selection exceeds budget")
    for f in selected:
        rel=f.relative_to(src);dest=out/rel;dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(f,dest)
    readme=src/"README.md"
    if readme.is_file() and not (out/"README.md").exists():shutil.copyfile(readme,out/"README.md")
    extra={"upstream_commit":commit,"selected_paths":paths,"source_files":len(selected)}
    if p["kind"]=="godot":extra["reference_categories"]=mapping
    return out,extra
for p in SOURCES:
    try:
        assert re.fullmatch(r"[a-zA-Z0-9_-]+",p["id"])
        cached=next((x for x in old if x["id"]==p["id"]),None)
        if cached and cached.get("files") and all((ROOT/f["path"]).is_file() and digest(ROOT/f["path"])==f["sha256"] for f in cached["files"]):
            verified.append(cached);continue
        with tempfile.TemporaryDirectory() as tmp:
            stage=Path(tmp)
            out,extra=import_audio(p,stage) if p["kind"]=="oga" else import_video(p,stage) if p["kind"]=="video" else import_git(p,stage)
            entries=[f for f in out.rglob("*") if f.is_file()]
            size=sum(f.stat().st_size for f in entries)
            if used+size>TOTAL:raise ValueError("Total import budget exceeded")
            dest=ROOT/p["category"]/p["id"];dest.mkdir(parents=True,exist_ok=True)
            records=[]
            for f in entries:
                target=dest/f.relative_to(out);target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,target);records.append(record(target))
            attribution=dest/"SOURCE.json"
            attribution.write_text(json.dumps({**p,**extra},indent=2,ensure_ascii=False)+"\n")
            records.append(record(attribution))
            used+=size
            verified.append({**p,**extra,"files":records,"bytes":size})
            print("VERIFIED",p["id"],size,flush=True)
    except Exception as exc:
        failures.append({"id":p["id"],"error":str(exc)[-1500:]})
        print("FAILED",p["id"],exc,flush=True)
    REPORT.write_text(json.dumps({"verified":verified,"failures":failures},indent=2,ensure_ascii=False)+"\n")
print("Verified",len(verified),"of",len(SOURCES))
