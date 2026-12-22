"""File conversions local to Focus Search. No input filename becomes a command."""
from pathlib import Path
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

TOOLS = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData/Local")) / "FocusSearch/engines"
VIDEO = set("ts m2ts mp4 mov mkv flv webm avi m4v".split())
AUDIO = set("mp3 wav flac m4a aac ogg opus".split())
IMG = set("png jpg jpeg webp heic heif bmp tif tiff avif".split())
BOOK = {"epub", "mobi", "azw3"}
TEXT = {"docx", "txt", "md", "markdown"}
SUPPORTED = VIDEO | AUDIO | IMG | BOOK | TEXT | {"pdf"}
ARTICLE = {"md","ocr","voice"}
_model = None


def command(args, timeout=3600):
    result = subprocess.run([str(a) for a in args], shell=False, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
        creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise ValueError("转换未完成，请检查文件是否损坏、加密或格式不兼容")
    return result.stdout


def pages(spec, count):
    result = []
    for piece in spec.replace("，",",").split(","):
        match = re.fullmatch(r"\s*(\d+)(?:\s*-\s*(\d+))?\s*", piece)
        if not match:
            raise ValueError("页码示例 1-3, 5")
        a, b = int(match[1]), int(match[2] or match[1])
        if not 1 <= a <= b <= count or len(result)+b-a+1 > 10000:
            raise ValueError(f"页码超出范围，共 {count} 页")
        result.extend(range(a-1,b))
    return result


def pdf_tools(inputs, op, dest, spec):
    import pymupdf as pdf
    if op in {"merge","pages"}:
        with pdf.open() as result:
            for path in inputs:
                with pdf.open(path) as doc:
                    if op == "pages":
                        doc.select(pages(spec, len(doc)))
                    result.insert_pdf(doc)
            result.save(dest, garbage=3, deflate=True)
        return
    with pdf.open(inputs[0]) as doc:
        if doc.needs_pass:
            raise ValueError("请先提供未加密的 PDF")
        if op in {"split","raster"}:
            dest.mkdir()
            for n in range(len(doc)):
                if op == "split":
                    with pdf.open() as page:
                        page.insert_pdf(doc,from_page=n,to_page=n)
                        page.save(dest / f"{n+1:04}.pdf")
                else:
                    page=doc[n]
                    scale=min(2, 4096/max(page.rect.width,page.rect.height))
                    page.get_pixmap(matrix=pdf.Matrix(scale,scale)).save(dest/f"{n+1:04}.png")
        elif op in {"rotate","shrink"}:
            if op=="rotate":
                for page in doc:
                    page.set_rotation((page.rotation+90)%360)
            doc.save(dest, garbage=4, deflate=True, deflate_images=True, deflate_fonts=True,
                     use_objstms=int(op=="shrink"))
            if op=="shrink" and dest.stat().st_size>=inputs[0].stat().st_size:
                shutil.copyfile(inputs[0], dest)
        else:
            raise ValueError("不支持的 PDF 操作")


def load_image(src):
    from PIL import Image, ImageOps
    if src.suffix.lower() in {".heif",".heic"}:
        import pillow_heif
        pillow_heif.register_heif_opener()
    with Image.open(src) as raw:
        return ImageOps.exif_transpose(raw).convert("RGBA")


def white(im):
    from PIL import Image
    rgb = Image.new("RGB", im.size, "white")
    rgb.paste(im, mask=im.getchannel("A"))
    return rgb


def image_pdf(inputs,dest):
    import pymupdf as pdf
    with pdf.open() as doc:
        for src in inputs:
            import io
            im=white(load_image(src))
            buf=io.BytesIO()
            im.save(buf,"JPEG",quality=93)
            ratio=min(1,1191/max(im.size))
            page=doc.new_page(width=im.width*ratio,height=im.height*ratio)
            page.insert_image(page.rect,stream=buf.getvalue())
        doc.save(dest)


def media(src, op, dest):
    args=[TOOLS/"ffmpeg.exe","-hide_banner","-nostdin","-loglevel","error","-y",
          "-protocol_whitelist","file,pipe","-i",src]
    if op in {"mp4","small"}:
        args+=["-map","0:v:0","-map","0:a:0?"]
        if op=="mp4":
            try:
                command(args+["-c","copy","-movflags","+faststart",dest],14400)
                return
            except ValueError:
                pass
        args+=["-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-crf",
               "28" if op=="small" else "19","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
               "-c:a","aac","-movflags","+faststart"]
    else:
        args+=["-map","0:a:0","-vn","-c:a",{"mp3":"libmp3lame","wav":"pcm_s16le","flac":"flac"}[op]]
    command(args+[dest],14400)


def transcribe(src,dest):
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        model=TOOLS/"whisper-base"
        try:
            _model=WhisperModel(str(model) if (model/"model.bin").exists() else "base",
                                device="cpu", compute_type="int8", download_root=str(TOOLS/"models"))
        except Exception:
            raise ValueError("语音模型尚未就绪，请检查下载连接") from None
    def stamp(s):
        m,ms=divmod(round(s*1000),1000)
        h,r=divmod(m,3600)
        return f"{h:02}:{r//60:02}:{r%60:02},{ms:03}"
    import numpy as np
    with tempfile.TemporaryDirectory() as tmp, dest.open("w",encoding="utf8") as md, dest.with_suffix(".srt").open("w",encoding="utf8") as sub:
        command([TOOLS/"ffmpeg.exe","-nostdin","-loglevel","error","-protocol_whitelist","file,pipe",
                 "-i",src,"-vn","-ar","16000","-ac","1","-c:a","pcm_s16le","-f","segment",
                 "-segment_time","600",Path(tmp)/"%06d.wav"])
        import wave
        offset,n=0,0
        for piece in sorted(Path(tmp).glob("*.wav")):
            with wave.open(str(piece),"rb") as audio:
                pcm=np.frombuffer(audio.readframes(audio.getnframes()),dtype=np.int16).astype(np.float32)/32768.0
            segments,_=_model.transcribe(pcm,beam_size=2)
            for seg in segments:
                n+=1
                md.write(f"**{stamp(offset+seg.start)[:8]}**  {seg.text.strip()}\n\n")
                sub.write(f"{n}\n{stamp(offset+seg.start)} --> {stamp(offset+seg.end)}\n{seg.text.strip()}\n\n")
            offset+=len(pcm)/16000
    if not dest.stat().st_size:
        raise ValueError("没有识别到语音")


def text_convert(src, dest, fmt):
    import pymupdf as pdf
    suffix=src.suffix[1:].lower()
    if suffix in {"mobi","azw3","pdf"}:
        with pdf.open(stream=src.read_bytes(),filetype="pdf" if suffix=="pdf" else "mobi") as doc:
            text="\n\n".join(p.get_text() for p in doc)
        if not text.strip():
            raise ValueError("未提取到文字，请检查文档或使用 MinerU")
        if fmt in {"txt","md"}:
            dest.write_text(text,encoding="utf8")
            return
        src=src.with_suffix(".txt")
        src.write_text(text,encoding="utf8")
        suffix="txt"
    if suffix=="txt":
        raw=src.read_bytes()
        try:
            text=raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text=raw.decode("gb18030")
        src=src.with_suffix(".md")
        src.write_text(text.replace("\r\n","\n").replace("\n","  \n"),encoding="utf8")
        suffix="md"
    if suffix=="epub" and fmt=="epub":
        shutil.copyfile(src,dest)
        return
    if fmt=="pdf":
        if suffix!="epub":
            epub=src.with_suffix(".epub")
            text_convert(src,epub,"epub")
            src=epub
        with pdf.open(src) as book:
            book.layout(width=595,height=842,fontsize=12)
            with pdf.open(stream=book.convert_to_pdf(),filetype="pdf") as converted:
                if len(converted)>1 and not converted[0].get_text().strip() and not converted[0].get_images() and not converted[0].get_drawings():
                    converted.delete_page(0)
                converted.save(dest,deflate=True,garbage=3)
        return
    fmt_out={"md":"gfm","txt":"plain","docx":"docx","epub":"epub3"}[fmt]
    fmt_in={"md":"gfm","markdown":"gfm","docx":"docx","epub":"epub"}[suffix]
    command([TOOLS/"pypandoc/files/pandoc.exe","--sandbox","--wrap=none","-f",fmt_in,
             "-t",fmt_out,src,"-o",dest],600)
    if fmt=="docx":
        style_docx(dest)


def style_docx(path):
    from docx import Document
    from docx.shared import Pt, Inches, Mm
    from docx.oxml.ns import qn
    from docx.enum.text import WD_ALIGN_PARAGRAPH as Align
    doc=Document(path)
    for sec in doc.sections:
        sec.page_height,sec.page_width=Mm(297),Mm(210)
        sec.left_margin=sec.right_margin=Inches(1.25)
        sec.top_margin=sec.bottom_margin=Inches(1)
        sec.header_distance,sec.footer_distance=Inches(.59),Inches(.69)
    for name in ("Normal","Body Text","First Paragraph","Title","Heading 1","Heading 2","Heading 3"):
        if name not in doc.styles: continue
        st=doc.styles[name]
        body=name in ("Normal","Body Text","First Paragraph")
        st.font.name="宋体" if body else "黑体"
        st.element.rPr.rFonts.set(qn("w:eastAsia"),st.font.name)
        st.font.size=Pt(12 if body else 16 if name=="Title" else 14)
        st.font.bold=name in ("Title","Heading 1","Heading 3")
        pf=st.paragraph_format
        pf.first_line_indent=Pt(24 if body else 0)
        pf.alignment=Align.JUSTIFY if body else Align.CENTER if name in ("Title","Heading 1") else Align.LEFT
        pf.space_before=pf.space_after=Pt(0 if body else 13 if name in ("Heading 2","Heading 3") else 6)
        pf.line_spacing=1.5
        pf.keep_with_next=not body
    doc.save(path)


def single(path,op,dest,spec):
    suffix=path.suffix[1:].lower()
    if op=="voice":
        transcribe(path,dest)
    elif suffix in VIDEO|AUDIO:
        media(path,op,dest)
    elif suffix in IMG:
        im=load_image(path)
        if op in {"ocr","md"}:
            temp=path.with_suffix(".ocr.png")
            white(im).save(temp)
            text=command([os.environ.get("TESSERACT_CMD") or shutil.which("tesseract") or TOOLS/"tesseract.exe",temp,"stdout","-l","chi_sim+eng"],300).decode("utf8").strip()
            if not text: raise ValueError("未识别出文字")
            dest.write_text(text,encoding="utf8")
        elif op in {"jpg","light"}:
            white(im).save(dest,quality=76 if op=="light" else 95,optimize=True)
        else:
            im.save(dest,quality=90)
    elif suffix=="pdf" and op!="md":
        pdf_tools([path],op,dest,spec)
    else:
        text_convert(path,dest,dest.suffix[1:])


def run(files,config,bridge):
    sys.path.insert(0,str(TOOLS))
    op=config["engine"]
    suffixes={"mp4":"mp4","small":"mp4","mp3":"mp3","flac":"flac","wav":"wav","light":"jpg",
        "jpg":"jpg","png":"png","webp":"webp","pdf":"pdf","read":"pdf","epub":"epub","docx":"docx",
        "txt":"txt","split":"","raster":"","rotate":"pdf","shrink":"pdf","pages":"pdf"}
    if op not in ARTICLE | set(suffixes) | {"merge","images","zotero"}:
        raise ValueError("处理方式无效")
    batch=bridge.ROOT/(time.strftime("%Y%m%d-%H%M%S-")+uuid.uuid4().hex[:8])
    batch.mkdir(parents=True)
    rows=[dict(name=name,id=f"{i:03}") for i,(name,_) in enumerate(files,1)]
    def update(row,state,**extra):
        row.update(status=state,**extra)
        bridge.send(row=row)
    if op=="zotero":
        from pypdf import PdfReader
        with (batch/"Zotero.ris").open("w",encoding="utf8") as output:
            for row,(name,path) in zip(rows,files):
                try:
                    meta=PdfReader(path).metadata or {}
                    saved=batch/(row["id"]+".pdf")
                    shutil.copyfile(path,saved)
                    title=" ".join(str(meta.get("/Title") or Path(name).stem).split())
                    output.write(f"TY  - GEN\nTI  - {title}\nL1  - {saved.as_uri()}\nER  - \n\n")
                    update(row,"已导出")
                except Exception as exc:
                    update(row,bridge.error_message(exc),failed=True)
    elif op in {"merge","images"}:
        paths=[p for _,p in files]
        bridge.send(message="正在合并…")
        if op=="merge": pdf_tools(paths,op,batch/"合并.pdf","")
        else: image_pdf(paths,batch/"图片合订.pdf")
        for row in rows: update(row,"已合并")
    else:
        for row,(name,path) in zip(rows,files):
            update(row,"处理中")
            try:
                stem=re.sub(r'[<>:"/\\|?*\x00-\x1f]',"_",Path(name).stem)[:80].strip(" .")
                ext=suffixes.get(op,"md")
                dest=batch/(row["id"]+" "+stem+("."+ext if ext else ""))
                if op in ARTICLE:
                    dest=batch/row["id"]/"full.md"
                    dest.parent.mkdir()
                single(path,op,dest,config.get("range",""))
                if not dest.exists() or (dest.is_file() and not dest.stat().st_size):
                    raise ValueError("输出为空，请检查原文件")
                update(row,"已保存",path=dest.relative_to(batch).as_posix())
                if op=="read" and len(files)==1: os.startfile(dest)
            except Exception as exc:
                update(row,bridge.error_message(exc),failed=True)
    count=sum(not row.get("failed") for row in rows)
    if op in ARTICLE and count:
        index=batch/"index.json"
        index.write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding="utf8")
        (bridge.ROOT/"latest.txt").write_text(str(index),encoding="utf8")
        bridge.export_batch(batch,[r for r in rows if not r.get("failed")],config.get("target","local"))
    else:
        bridge.send(folder=str(batch))
    return batch,count
