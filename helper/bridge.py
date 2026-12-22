"""Native messaging host for Focus Search. Never print diagnostics on stdout."""
import base64
import hashlib
from concurrent.futures import ThreadPoolExecutor
import json
import os
import re
import shutil
import struct
import sys
import tempfile
import time
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

import requests

ROOT = Path.home() / "Documents/Codex/FocusInbox"
API = "https://mineru.net/api/v4/"
LIMIT = 200 * 1024 * 1024


def send(**data):
    raw = json.dumps(data, ensure_ascii=False).encode()
    protocol_output.write(struct.pack("<I", len(raw)) + raw)
    protocol_output.flush()


def receive():
    header = sys.stdin.buffer.read(4)
    if not header:
        raise EOFError
    size, = struct.unpack("<I", header)
    if size > 2_000_000:
        raise ValueError("消息过大")
    return json.loads(sys.stdin.buffer.read(size))


def check_url(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or not (parts.hostname or "").endswith(
            (".aliyuncs.com", ".openxlab.org.cn", ".mineru.net")):
        raise ValueError("MinerU 返回了未识别的文件地址")
    return url


def api(token, endpoint, body=None):
    response = requests.request("POST" if body else "GET", API + endpoint,
        headers={"Authorization": "Bearer " + token}, json=body, timeout=45,
        allow_redirects=False)
    response.raise_for_status()
    result = response.json()
    if result.get("code") != 0:
        raise ValueError(str(result.get("msg", "MinerU 请求失败"))[:180])
    return result["data"]


def save_zip(stream, folder):
    # Only restore the Markdown and ordinary raster images. No archive paths
    # are passed straight to extractall.
    with zipfile.ZipFile(stream) as z:
        entries = z.infolist()
        if sum(i.file_size for i in entries) > 1024**3:
            raise ValueError("解压后超过 1 GB")
        docs = [i for i in entries if i.filename.lower().endswith(".md")]
        if not docs:
            raise ValueError("结果缺少 Markdown")
        doc = next((i for i in docs if i.filename.split("/")[-1] == "full.md"), docs[0])
        prefix = doc.filename[:-len(doc.filename.split("/")[-1])]
        text = z.read(doc).decode("utf-8-sig")
        if not text.strip():
            raise ValueError("Markdown 内容为空")
        folder.mkdir()
        for entry in entries:
            if not entry.filename.startswith(prefix):
                continue
            name = entry.filename[len(prefix):]
            if re.fullmatch(r"images/[\w-][\w.-]*\.(png|jpg|jpeg|webp|gif)", name, re.I):
                (folder / "images").mkdir(exist_ok=True)
                with z.open(entry) as source, (folder / name).open("xb") as target:
                    shutil.copyfileobj(source, target)
        (folder / "full.md").write_text(text, encoding="utf8")


def download(url, folder):
    with requests.get(check_url(url), stream=True, timeout=90) as response, tempfile.TemporaryFile() as buf:
        response.raise_for_status()
        for chunk in response.iter_content(256 * 1024):
            buf.write(chunk)
            if buf.tell() > 512 * 1024**2:
                raise ValueError("结果压缩包超过 512 MB")
        save_zip(buf, folder)


def error_message(e):
    if isinstance(e, requests.HTTPError):
        code = e.response.status_code
        return "请检查 MinerU Token 是否有效" if code in (401, 403) else f"网络请求返回 HTTP {code}"
    if isinstance(e, requests.RequestException):
        return "连接失败，请检查网络或代理"
    if isinstance(e, ValueError):
        return str(e)[:180]
    if isinstance(e, OSError):
        return "读写失败，请检查磁盘空间和文件权限"
    return "处理失败，请检查接口响应和文件格式"


def export_batch(batch, rows, target):
    merged = batch / "阅读资料.md"
    with merged.open("wb") as out:
        for row in rows:
            if "path" not in row:
                continue
            out.write(("# " + row["id"] + " · " + row["name"] + "\n\n").encode())
            with (batch / row["path"]).open("rb") as src:
                shutil.copyfileobj(src, out)
            out.write(b"\n\n---\n\n")
    send(folder=str(batch), size=merged.stat().st_size)
    if target == "web" and merged.stat().st_size <= 16 * 1024**2:
        with merged.open("rb") as f:
            while chunk := f.read(384 * 1024):
                send(part=base64.b64encode(chunk).decode("ascii"))
    elif target == "preview":
        import html
        from markdown import markdown
        preview = batch / "阅读预览.html"
        body = markdown(html.escape(merged.read_text(encoding="utf8")),extensions=["tables","fenced_code"])
        preview.write_text("""<!doctype html><meta charset="utf-8">
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
          <title>Focus Search · 阅读预览</title>
          <style>body{max-width:46em;margin:6vh auto;padding:0 6%;font:18px/1.9 system-ui;color:#292931;overflow-wrap:anywhere}
          h1{font-size:1.55em}h2{font-size:1.25em}hr{margin:3em 0;border:0;border-top:1px solid #ddd}
          pre,td,th{padding:.4em;background:#f6f6fa}pre{white-space:pre-wrap}</style>""" + body,encoding="utf8")
        os.startfile(preview)
    elif target in ("codex","obsidian"):
        import win32clipboard as clipboard
        clipboard.OpenClipboard()
        try:
            clipboard.EmptyClipboard()
            content = str(merged) if target=="codex" else merged.read_text(encoding="utf8")
            clipboard.SetClipboardText(content, clipboard.CF_UNICODETEXT)
        finally:
            clipboard.CloseClipboard()
        os.startfile("codex://" if target=="codex" else "obsidian://new?name=Focus-"+batch.name+"&clipboard")


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def cached_sources(engine):
    hits = {}
    for directory in sorted(ROOT.iterdir(), reverse=True)[:100]:
        if not re.fullmatch(r"\d{8}-\d{6}-[0-9a-f]{8}", directory.name):
            continue
        try:
            for row in json.loads((directory / "index.json").read_text(encoding="utf8")):
                if (row.get("engine") == engine and row.get("path") and
                        re.fullmatch(r"\d{3}", row["id"])):
                    source = directory / row["id"]
                    if (source / "full.md").is_file():
                        hits.setdefault(row["sha256"], (source, row["md_sha256"]))
        except (OSError, ValueError, AttributeError, KeyError, TypeError):
            continue
    return hits


def reuse(hit, dest):
    if not hit:
        return False
    source, fingerprint = hit
    try:
        if not source.resolve().is_relative_to(ROOT.resolve()) or digest(source / "full.md") != fingerprint:
            return False
        with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
            stage = Path(tmp) / "result"
            stage.mkdir()
            shutil.copyfile(source / "full.md", stage / "full.md")
            images = source / "images"
            if images.is_dir() and not images.is_symlink() and images.resolve().parent == source.resolve():
                (stage / "images").mkdir()
                for img in images.iterdir():
                    if img.is_file() and not img.is_symlink() and img.suffix.lower() in (".jpg",".jpeg",".png",".gif",".webp"):
                        shutil.copyfile(img, stage / "images" / img.name)
            stage.rename(dest)
        return True
    except OSError:
        return False


def extract_text(path, folder):
    from pypdf import PdfReader
    reader = PdfReader(path)
    pages = []
    for n, page in enumerate(reader.pages, 1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(f"## 第 {n} 页\n\n{text}")
    if not pages:
        raise ValueError("未提取到文字，请改用 MinerU")
    folder.mkdir()
    (folder / "full.md").write_text("\n\n".join(pages), encoding="utf8")
    return len(reader.pages) - len(pages)


def upload(url, path):
    with path.open("rb") as f:
        response = requests.put(check_url(url), data=f, timeout=180, allow_redirects=False)
        if not 200 <= response.status_code < 300:
            raise ValueError(f"上传失败 HTTP {response.status_code}")


def run_batch(files, token, target, engine="vlm", cache=True):
    start = time.monotonic()
    def elapsed():
        return round(time.monotonic()-start, 2)
    batch = ROOT / (time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8])
    batch.mkdir(parents=True)
    rows = [{"name": name, "id": f"{i:03}", "engine":engine} for i, (name, _) in enumerate(files, 1)]
    def update(row, status, **extra):
        if row.get("status") == status and not extra:
            return
        row.update(status=status, **extra)
        send(row=dict(row))
    def saved(row, status="已保存"):
        rel = row["id"] + "/full.md"
        update(row, status, path=rel, md_sha256=digest(batch / rel), saved_s=elapsed())
    hits = cached_sources(engine) if cache else {}
    todo = []
    for row, (_, path) in zip(rows, files):
        row["sha256"] = digest(path)
        dest = batch / row["id"]
        if reuse(hits.get(row["sha256"]), dest):
            saved(row, "复用本地结果")
        elif engine == "text":
            update(row, "本地提取中")
            try:
                skipped = extract_text(path, dest)
                saved(row, f"跳过 {skipped} 页无文字内容" if skipped else "已保存")
            except Exception as e:
                update(row, error_message(e), failed=True)
        else:
            todo.append((row,path))
    if todo:
        send(message="正在申请 MinerU 上传地址…")
        data = api(token, "file-urls/batch", {"model_version":"vlm","files":[
            {"name":r["id"]+".pdf","data_id":r["id"]} for r,_ in todo]})
        if len(data["file_urls"]) != len(todo):
            raise ValueError("上传地址数量不匹配")
        pending, uploads, downloads = {}, {}, {}
        deadline = time.monotonic() + 1800
        retries, interval, next_poll = 0, 1, time.monotonic() + 1
        with ThreadPoolExecutor(3) as up, ThreadPoolExecutor(3) as down:
            for (row,path), url in zip(todo,data["file_urls"]):
                update(row,"等待上传")
                uploads[up.submit(upload,url,path)] = row
            while uploads or pending or downloads:
                for jobs in (uploads,downloads):
                    for job in list(jobs):
                        row = jobs[job]
                        if not job.done():
                            if jobs is uploads and job.running():
                                update(row,"上传中")
                            continue
                        del jobs[job]
                        try:
                            job.result()
                            if jobs is uploads:
                                pending[row["id"]] = row
                                update(row,"云端等待",uploaded_s=elapsed())
                            else:
                                saved(row)
                        except Exception as e:
                            update(row,error_message(e),failed=True)
                now = time.monotonic()
                if now >= deadline:
                    for row in pending.values():
                        update(row,"等待超时",failed=True)
                    pending.clear()
                if not pending or now < next_poll:
                    if uploads or downloads or pending:
                        time.sleep(0.1)
                    continue
                try:
                    results = api(token,"extract-results/batch/"+data["batch_id"])["extract_result"]
                    retries = 0
                except Exception as e:
                    retries += 1
                    next_poll = now + 2**retries
                    if retries >= 4:
                        for row in pending.values():
                            update(row,error_message(e),failed=True)
                        pending.clear()
                    continue
                for result in results:
                    key = result.get("data_id") or Path(result.get("file_name","")).stem
                    if key not in pending:
                        continue
                    row = pending[key]
                    state = result["state"]
                    if state == "failed":
                        update(row,str(result.get("err_msg") or "解析失败")[:160],failed=True)
                    elif state == "done":
                        update(row,"下载中",parsed_s=elapsed())
                        downloads[down.submit(download,result.get("full_zip_url",""),batch/key)] = row
                    else:
                        update(row,"解析中" if state in ("running","converting") else "排队中")
                        continue
                    del pending[key]
                next_poll = time.monotonic() + interval
                interval = min(3,interval+0.5)
    index = batch / "index.json"
    index.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf8")
    count = sum("path" in r for r in rows)
    if not count:
        raise ValueError("没有成功转换的文件，请查看各项提示")
    temp = ROOT / (batch.name + ".tmp")
    temp.write_text(str(index), encoding="utf8")
    temp.replace(ROOT / "latest.txt")
    try:
        export_batch(batch, rows, target)
    except Exception:
        send(error="原始 Markdown 已保存，合并或打开应用失败，请查看转换结果")
        return
    return batch, count


def credential(action, token=""):
    import win32cred as vault
    from pywintypes import error
    target = "FocusSearch/MinerU"
    kind = vault.CRED_TYPE_GENERIC
    try:
        if action == "save":
            if not token or len(token) > 2400 or not token.isascii() or not token.isprintable():
                raise ValueError("请检查 MinerU Token")
            vault.CredWrite(dict(Type=kind, TargetName=target, UserName="MinerU",
                CredentialBlob=token, Persist=vault.CRED_PERSIST_LOCAL_MACHINE), 0)
            return True
        if action == "forget":
            vault.CredDelete(target, kind, 0)
            return False
        blob = vault.CredRead(target, kind, 0)["CredentialBlob"]
        return blob.decode("utf-16-le") if isinstance(blob, bytes) else blob
    except error as exc:
        if exc.winerror == 1168 and action != "save":
            return ""
        raise ValueError("无法访问 Windows 凭据管理器") from None


def main():
    config = receive()
    if config.get("action") in ("save", "forget", "status"):
        send(saved=bool(credential(config["action"], config.get("token", "").strip())))
        return
    if config.get("action") == "open":
        ROOT.mkdir(parents=True, exist_ok=True)
        name = config.get("batch", "")
        os.startfile(ROOT / name if re.fullmatch(r"\d{8}-\d{6}-[a-f0-9]{8}", name) else ROOT)
        send(opened=True)
        return
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import converters, delivery
    engine = config.get("engine","vlm")
    token = "local" if engine != "vlm" else (config["token"].strip() or credential("read"))
    if not token or len(token) > 8192 or not token.isascii() or not token.isprintable():
        raise ValueError("请检查 MinerU Token")
    files = []
    with tempfile.TemporaryDirectory() as tmp:
        while True:
            send(ready=True)
            msg = receive()
            if msg.get("start"):
                if not files:
                    raise ValueError("请选择 PDF")
                break
            if "name" in msg:
                ext = Path(msg["name"]).suffix.lower()[1:]
                if len(files) >= 50 or ext not in converters.SUPPORTED:
                    raise ValueError("不支持的文件或超过 50 份")
                files.append((msg["name"], Path(tmp) / f"{len(files)}.{ext}"))
                continue
            path = files[-1][1]
            with path.open("ab") as f:
                f.write(base64.b64decode(msg["chunk"], validate=True))
                limit = 8*1024**3 if path.suffix[1:] in converters.VIDEO | converters.AUDIO else LIMIT
                if f.tell() > limit:
                    raise ValueError("文件过大")
        bridge = sys.modules[__name__]
        if engine not in ("vlm","text"):
            if engine not in converters.ARTICLE | {"zotero","read"}:
                bridge.ROOT = Path(tmp) / "converted"
            batch, count = converters.run(files,config,bridge)
        else:
            for _, path in files:
                with path.open("rb") as f:
                    if b"%PDF-" not in f.read(1024):
                        raise ValueError("存在无效 PDF，请检查文件")
            output = run_batch(files, token, config.get("target", "local"), engine, config.get("cache", True))
            if not output:
                return
            batch,count = output
        if count and config.get("browserDownload"):
            delivery.deliver(batch,files,engine,bridge)
        send(done=True,count=count)


if __name__ == "__main__":
    import msvcrt
    for pipe in (sys.stdin, sys.stdout):
        msvcrt.setmode(pipe.fileno(), os.O_BINARY)
    # Only framed Native Messaging responses may reach Chrome. MuPDF and
    # other dependencies can print diagnostics even on successful conversions.
    protocol_output = os.fdopen(os.dup(sys.stdout.fileno()), "wb")
    with open(os.devnull, "wb") as sink:
        os.dup2(sink.fileno(), sys.stdout.fileno())
    try:
        main()
    except EOFError:
        pass
    except Exception as exc:
        send(error=error_message(exc))
