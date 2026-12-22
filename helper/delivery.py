"""Individual Chrome downloads. Only the generated file is served on loopback."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import secrets
import shutil
import json
import re



def prepare(batch, files, op):
    index = batch / "index.json"
    result = sorted(f for f in batch.rglob("*") if f.is_file() and not f.is_symlink()
                    and f.name not in ("阅读预览.html","index.json","阅读资料.md"))
    if index.exists():
        rows = json.loads(index.read_text(encoding="utf8"))
        ids = {row["id"] for row in rows if row.get("path") and not row.get("failed")}
        result = [f for f in result if f.relative_to(batch).parts[0] in ids]
    if not result:
        raise ValueError("没有可下载的结果")
    def base(name):
        stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", Path(name).stem)[:68].strip(" .") or "Focus"
        if re.fullmatch(r"(?i:con|nul|aux|prn|com\d|lpt\d)", stem):
            stem = "Focus-" + stem
        return stem

    if len(result)==1:
        name = result[0].name if op in {"merge","images"} else base(files[0][0]) + result[0].suffix.lower()
        return [(result[0],name)]
    group = "Focus-" + batch.name
    outputs=[]
    if index.exists():
        for row in rows:
            key=row["id"]
            if key not in ids:
                continue
            prefix=(key+" " if len(files)>1 else "")+base(row["name"])
            assets=[f for f in result if f.relative_to(batch).parts[0]==key]
            for f in assets:
                rel=f.relative_to(batch/key)
                if len(rel.parts)==1:
                    name=prefix+f.suffix
                else:
                    name=rel.as_posix()
                if len(files)>1 and any(len(a.relative_to(batch/key).parts)>1 for a in assets):
                    name=key+"/"+name
                outputs.append((f,group+"/"+name))
        if len(ids)>1:
            outputs.insert(0,(batch/"阅读资料.md",group+"/阅读资料.md"))
    else:
        for f in result:
            rel=f.relative_to(batch)
            if len(files)==1 and op in {"split","raster"}:
                name=base(files[0][0])+"-"+f.name
            else:
                name=rel.as_posix()
            outputs.append((f,group+"/"+name))
    return outputs


def deliver(batch,files,op,bridge):
    outputs=prepare(batch,files,op)
    routes={}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass

        def do_GET(self):
            source=routes.get(self.path)
            if self.headers.get("Host")!=host or source is None:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type","application/octet-stream")
            self.send_header("Content-Disposition","attachment")
            self.send_header("Content-Length",str(source.stat().st_size))
            self.send_header("Cache-Control","no-store")
            self.send_header("X-Content-Type-Options","nosniff")
            self.end_headers()
            try:
                with source.open("rb") as f:
                    shutil.copyfileobj(f,self.wfile,1024*1024)
            except (ConnectionError,OSError):
                pass
    with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server:
        host="127.0.0.1:"+str(server.server_port)
        thread=Thread(target=server.serve_forever,args=(0.1,),daemon=True)
        thread.start()
        try:
            for i,(source,name) in enumerate(outputs,1):
                route="/"+secrets.token_urlsafe(32)+source.suffix.lower()
                routes[route]=source
                bridge.send(download={"url":"http://"+host+route,"filename":name},
                            number=i,total=len(outputs))
                if bridge.receive().get("downloaded") is not True:
                    raise ValueError(f"下载已停止，已完成 {i-1}/{len(outputs)} 个文件。请查看 Chrome 下载记录。")
                routes.pop(route,None)
        finally:
            server.shutdown()
            thread.join()
