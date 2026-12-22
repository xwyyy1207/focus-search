(() => {
  const $ = id => document.getElementById(id);
  const panel = $("md-panel"), files = [], host = "com.focussearch.mineru";
  let port, busy = false, folder = "";
  const tell = text => $("md-info").textContent = text;
  let checking, tick, started;
  const engine = $("md-engine");
  const clock = () => ((performance.now()-started)/1000).toFixed(1);
  const open = () => { if (!panel.open) { panel.showModal(); checking = vault("status"); } };
  const kinds = {
    pdf:"pdf", image:"png jpg jpeg webp heic heif bmp tif tiff avif",
    video:"ts m2ts mp4 mov mkv flv webm avi m4v", audio:"mp3 wav flac m4a aac ogg opus",
    book:"epub mobi azw3", word:"docx", textfile:"txt md markdown"
  };
  const type = f => Object.keys(kinds).find(k=>kinds[k].split(" ").includes(f.name.split(".").pop().toLowerCase()));
  const labels = {
    zotero:"导出 Zotero · RIS",vlm:"转 Markdown · MinerU",text:"快速提取文字",merge:"合并 PDF",split:"逐页拆分",pages:"提取指定页",
    shrink:"压缩 PDF",rotate:"顺时针旋转 90°",raster:"每页转 PNG",pdf:"转 PDF",images:"合成 PDF",
    jpg:"转 JPG",png:"转 PNG",webp:"转 WebP",light:"压缩图片",ocr:"识别文字 · OCR",
    mp4:"转 MP4",small:"压缩视频",mp3:"转 MP3",wav:"转 WAV",flac:"转 FLAC",voice:"语音转文字及字幕",
    md:"转 Markdown",epub:"转 EPUB",txt:"转 TXT",docx:"转 Word",read:"打开阅读版"
  };
  const choices = {
    pdf:["vlm","text","merge","pages","split","shrink","rotate","raster","zotero"],
    image:["images","ocr","light","jpg","png","webp"],
    video:["mp4","mp3","small","wav","voice"], audio:["mp3","wav","flac","voice"],
    book:["pdf","md","epub","txt","read"], word:["md","pdf","epub","txt"],
    textfile:["docx","pdf","epub","md","txt"]
  };
  const isArticle = () => ["vlm","text","md","ocr","voice"].includes(engine.value);
  function selectAction() {
    const op = engine.value, pdfMd = ["vlm","text"].includes(op);
    target.hidden = !isArticle();
    if (target.hidden) target.value = "local";
    $("md-range").hidden = op !== "pages";
    $("cache-wrap").hidden = !pdfMd;
    $("md-settings").hidden = op !== "vlm";
    const notes = {
      vlm:"未命中缓存的 PDF 会上传至 MinerU。", text:"仅提取文字，扫描页请用 MinerU。",
      voice:"本机离线转写，生成 Markdown 和 SRT 字幕。",
      merge:"按上方顺序合并，可用箭头排序。",images:"按上方顺序排版，一张图片一页。",
      mp4:"优先无损封装，不兼容时重新编码。",light:"输出压缩版 JPG，透明区域填白。",
      zotero:"生成 RIS 和原文副本，打开 RIS 导入 Zotero。请核对书目信息。",
      read:"使用本地 PDF 阅读器打开转换结果。"
    };
    $("md-privacy").textContent = files.length ? (notes[op] || "在本机处理，原文件保留。") : "";
    $("md-run").hidden = !files.length;
    destination();
  }
  function options() {
    const prev = engine.value;
    const groups = [...new Set(files.map(type))];
    let ops = groups.length ? choices[groups[0]].filter(op=>groups.every(g=>choices[g].includes(op))) : [];
    if (groups.length>1 && groups.every(g=>["pdf","word","book","textfile","image"].includes(g))) ops=["md"];
    if(files.length<2) ops=ops.filter(op=>op!=="merge");
    if(files.length>1) ops=ops.filter(op=>op!=="read");
    if(files.every(f=>f.name.toLowerCase().endsWith(".epub"))) ops=ops.filter(op=>op!=="epub");
    engine.replaceChildren(...ops.map(op=>new Option(labels[op],op)));
    if (ops.includes(prev)) engine.value=prev;
    $("md-content").hidden = !files.length;
    selectAction();
  }
  engine.onchange = selectAction;
  $("md-trigger").onclick = open;
  $("search-form").addEventListener("submit", e => {
    if ($("query-input").value.trim() === "/md") {
      e.preventDefault();
      e.stopImmediatePropagation();
      $("query-input").value = "";
      open();
    }
  }, true);
  chrome.storage.session.remove("mineruToken");
  let saved = false, parts = [];
  const target = $("md-target");
  function destination() {
    const web = target.value.startsWith("https://");
    $("md-destination").textContent = web
      ? "将合并后的 Markdown 作为附件交给该网站，可能立即上传。Markdown 和插图保存在本地结果文件夹，不逐张下载。提问由你发送。"
      : target.value === "obsidian" ? "用剪贴板传递全文，在当前 Obsidian 库中新建笔记。"
      : target.value === "codex" ? "转换后复制资料路径，进入 Codex 按 Ctrl+V 再提问。" : "";
    $("md-run").textContent = web ? "转换并添加附件" : "开始转换";
  }
  target.onchange = destination;
  options();
  const readToken = () => $("md-token").value.trim().replace(/^Bearer\s+/i,"");
  async function vault(action) {
    const token = action === "save" ? readToken() : "";
    if (action === "save" && !token) return tell("请先输入 Token");
    $("md-save").disabled = $("md-forget").disabled = true;
    try {
      const res = await chrome.runtime.sendNativeMessage(host,{action,token});
      if (res.error) return tell(res.error);
      saved = res.saved;
      $("md-settings").open = !saved;
      $("md-summary").textContent = saved ? "MinerU 已配置 · 管理" : "首次设置 MinerU";
      $("md-vault").textContent = saved ? "已存入 Windows 凭据管理器" : "仅在个人电脑上保存";
      $("md-token").placeholder = saved ? "已保存，留空自动使用" : "首次填写后保存在本机";
      $("md-forget").hidden = !saved;
      $("md-save").textContent = saved ? "更新" : "保存到本机";
      if (action !== "status") { $("md-token").value = ""; tell(saved ? "已保存，尚未验证有效性" : "已移除"); }
    } catch { tell("无法连接本地助手，请检查安装"); }
    finally { $("md-save").disabled = $("md-forget").disabled = false; }
  }
  $("md-save").onclick = () => vault("save");
  $("md-forget").onclick = () => vault("forget");
  panel.onclose = () => { $("md-token").value = ""; };
  function render() {
    $("md-count").textContent = files.length + " 个文件";
    $("md-list").replaceChildren(...files.map((file,i) => {
      const row = document.createElement("li"), name = document.createElement("span");
      const state = document.createElement("small"), remove = document.createElement("button");
      name.textContent = name.title = file.name;
      state.textContent = file.size<1048576 ? Math.ceil(file.size/1024)+" KB" : (file.size / 1048576).toFixed(1) + " MB";
      remove.textContent = "×";
      remove.title = "移除 " + file.name;
      remove.onclick = () => { files.splice(i,1); reset(); };
      row.append(name,state);
      if(files.length>1) for(const step of [-1,1]){
        const btn=document.createElement("button");
        btn.textContent=step<0?"↑":"↓";
        btn.title=step<0?"上移":"下移";
        btn.disabled=!files[i+step];
        btn.onclick=()=>{[files[i],files[i+step]]=[files[i+step],files[i]];reset();};
        row.append(btn);
      }
      row.append(remove);
      return row;
    }));
  }
  function reset() {
    folder = "";
    $("md-folder").textContent = "打开下载位置";
    webBatch = "";
    downloadId=undefined;
    parts = [];
    $("md-time").textContent = "";
    $("md-result").hidden = true;
    tell("");
    render();
    options();
  }
  function add(list) {
    if (busy) return;
    open();
    let skipped = 0;
    for (const f of list) {
      if (files.length >= 50 || !type(f) || !f.size || f.size > (["video","audio"].includes(type(f)) ? 8*1024**3 : 209715200) ||
          files.some(x => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) skipped++;
      else files.push(f);
    }
    reset();
    if (files.length && !engine.value) tell("这些文件没有共同的处理方式，请分批选择");
    else if (skipped) tell("已跳过 " + skipped + " 个重复、超限或无效文件");
  }
  document.addEventListener("dragover", e => {
    if (e.dataTransfer.types.includes("Files")) {e.preventDefault();$("search-form").classList.add("dragging");}
  });
  document.addEventListener("dragleave", e=>{if(!e.relatedTarget)$("search-form").classList.remove("dragging");});
  document.addEventListener("drop", e => {
    $("search-form").classList.remove("dragging");
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    add(e.dataTransfer.files);
  });
  function chooseFiles(groups=Object.keys(kinds)) {
    $("md-files").accept=groups.flatMap(group=>kinds[group].split(" ")).map(ext=>"."+ext).join(",");
    $("md-files").click();
  }
  $("md-pick").onclick = () => chooseFiles();
  $("file-guide").querySelectorAll("button").forEach(button=>{
    button.onclick=()=>chooseFiles(button.dataset.kinds.split(" "));
  });
  $("md-files").onchange = e => { add(e.target.files); e.target.value = ""; };
  $("md-clear").onclick = () => { files.length = 0; reset(); };
  $("md-close").onclick = () => panel.close();
  panel.oncancel = e => { if (busy) e.preventDefault(); };
  window.addEventListener("beforeunload", e => { if (busy) e.preventDefault(); });
  let downloadId, pendingDownload, webBatch = "";
  $("md-folder").onclick = async () => {
    if (webBatch) {
      try {
        const result = await chrome.runtime.sendNativeMessage(host,{action:"open",batch:webBatch});
        if (!result?.opened) throw Error();
      } catch { tell("请复制文件路径，在资源管理器中打开。"); }
      return;
    }
    try {
      const id = downloadId ?? (await chrome.storage.local.get("lastFocusDownload")).lastFocusDownload;
      if (Number.isInteger(id)) {
        const [item] = await chrome.downloads.search({id});
        if (item?.exists && item.state==="complete") {
          chrome.downloads.show(id);
          return;
        }
      }
    } catch {}
    chrome.downloads.showDefaultFolder();
  };
  async function saveResult(download, current) {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/[\w-]+\.[a-z0-9]+$/i.test(download.url) ||
        /[\\:]/.test(download.filename) || download.filename.split("/").some(s=>!s || s==="." || s==="..")) throw Error();
    const id = await chrome.downloads.download({...download,conflictAction:"uniquify"});
    if (current!==port) { chrome.downloads.cancel(id).catch(()=>{}); return; }
    pendingDownload=id;
    while (current===port) {
      const [item]=await chrome.downloads.search({id});
      if (!item || item.state==="interrupted") throw Error();
      if (item.state==="complete") {
        pendingDownload=undefined;
        if (downloadId!=null) { current.postMessage({downloaded:true}); return; }
        downloadId=id;
        chrome.storage.local.set({lastFocusDownload:id}).catch(()=>{});
        $("md-path").textContent=item.filename;
        $("md-result").hidden=false;
        current.postMessage({downloaded:true});
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
  const copy = async text => {
    try { await navigator.clipboard.writeText(text); tell("已复制，切换到目标应用按 Ctrl+V"); }
    catch { tell("复制失败，请打开转换结果"); }
  };
  $("md-copy").onclick = () => copy($("md-path").textContent);
  $("md-text").onclick = () => copy(new TextDecoder().decode(joinParts()));

  function joinParts() {
    const decoded = parts.map(part=>Uint8Array.from(atob(part), ch=>ch.charCodeAt(0)));
    const data = new Uint8Array(decoded.reduce((sum,p) => sum+p.length,0));
    let offset = 0;
    for (const part of decoded) { data.set(part,offset); offset += part.length; }
    return data;
  }

  // Runs in an isolated world on the one site the user selected.
  async function attach(url, encoded) {
    const {origin,pathname} = new URL(url);
    if (location.origin !== origin) return false;
    for (let i=0;i<60;i++) {
      if (location.pathname.replace(/\/$/,"") !== pathname.replace(/\/$/,"")) return false;
      const editor = [...document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')].find(el => el.getClientRects().length && !el.disabled);
      const inputs = [...document.querySelectorAll('input[type="file"]:not(:disabled)')].filter(el =>
        !el.webkitdirectory && !el.files.length && !el.closest('[role="dialog"]') &&
        !/avatar|profile|photo|头像/i.test(el.outerHTML) &&
        (!el.accept || /\.md|\.txt|text\/|\*\/\*/i.test(el.accept)));
      if (editor && inputs.length) {
        if ((editor.value || editor.textContent || "").trim()) return false;
        const input = inputs.find(el => el.closest("form")?.contains(editor)) ||
          (inputs.length === 1 ? inputs[0] : null);
        if (!input) return false;
        const transfer = new DataTransfer();
        const bytes = encoded.map(part => Uint8Array.from(atob(part), ch=>ch.charCodeAt(0)));
        transfer.items.add(new File(bytes,"阅读资料.md",{type:"text/markdown"}));
        input.files = transfer.files;
        input.dispatchEvent(new Event("change",{bubbles:true}));
        return true;
      }
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    return false;
  }
  async function handoff(url, data, preload) {
    const tab = await preload;
    if (!tab) return false;
    await chrome.tabs.update(tab.id,{active:true});
    for (let i=0;i<80;i++) {
      const current = await chrome.tabs.get(tab.id);
      if ((current.status === "complete" || i >= 30) && current.url && current.url.startsWith(new URL(url).origin+"/")) {
        const [result] = await chrome.scripting.executeScript({
          target:{tabId:tab.id},injectImmediately:true,func:attach,args:[url,data]
        });
        return result?.result;
      }
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    return false;
  }
  function lock(flag) {
    busy = flag;
    $("md-inputs").disabled = flag;
    $("md-close").disabled = flag;
    $("md-run").disabled = flag;
    $("md-stop").hidden = !flag;
  }
  function finish(text) {
    const current = port;
    port = null;
    if (pendingDownload!=null) chrome.downloads.cancel(pendingDownload).catch(()=>{});
    pendingDownload=undefined;
    current?.disconnect();
    clearInterval(tick);
    lock(false);
    tell(text);
  }
  $("md-stop").onclick = () => finish("本地处理已停止。已提交的云端任务可能继续运行。");
  async function* chunks() {
    for (const [i,file] of files.entries()) {
      tell("读取文件 " + (i+1) + " / " + files.length + "，请保留此标签页");
      yield {name:file.name};
      for (let off=0; off<file.size; off+=524288) {
        const bytes = new Uint8Array(await file.slice(off,off+524288).arrayBuffer());
        if (bytes.toBase64) { yield {chunk:bytes.toBase64()}; continue; }
        let str = "";
        for (let j=0; j<bytes.length; j+=16384)
          str += String.fromCharCode(...bytes.subarray(j,j+16384));
        yield {chunk:btoa(str)};
      }
    }
    tell("正在处理，请保留此标签页");
    yield {start:true};
  }
  $("md-run").onclick = async () => {
    if (!engine.value) return tell("请选择能一起处理的文件");
    if (engine.value === "pages" && !$("md-range").value.trim()) return tell("请输入要提取的页码");
    const local = engine.value !== "vlm";
    if (!local && !saved && !readToken()) {
      await checking;
    }
    if (!local && !saved && !readToken()) {
      $("md-settings").open = true;
      $("md-token").focus();
      return tell("首次使用请填写 MinerU Token，之后自动读取");
    }
    const url = isArticle() ? target.value : "local";
    const web = url.startsWith("https://");
    if (web) {
      try {
        const ok = await chrome.permissions.request({origins:[new URL(url).origin+"/*"]});
        if (!ok) return tell("未授权网页访问，可改选仅保存到本机");
      } catch { return tell("未能获取网页权限，请刷新扩展"); }
    }
    if (!local && readToken()) {
      await vault("save");
      if (readToken() || !saved) return;
    }
    reset();
    lock(true);
    started = performance.now();
    let details = "", phase = "读取文件";
    const showTime = () => { $("md-time").textContent = phase + " · " + clock() + " 秒" + details; };
    tick = setInterval(showTime, 500);
    showTime();
    const preload = web ? chrome.tabs.create({url,active:false}).catch(()=>null) : null;
    tell("连接本地助手…");
    const stream = chunks(), p = port = chrome.runtime.connectNative(host);
    p.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (p === port) finish("本地助手断开，请检查 helper/install.ps1 安装情况。" + (error || ""));
    });
    p.onMessage.addListener(async msg => {
      if (p !== port) return;
      if (msg.error) return finish(msg.error);
      if (msg.ready) {
        try {
          const next = await stream.next();
          if (p === port) p.postMessage(next.value);
        } catch { if (p === port) finish("无法读取文件，请重新选择"); }
      }
      if (msg.message) tell(msg.message);
      if (msg.row) {
        const r = msg.row;
        phase = r.status;
        if (r.saved_s != null && r.parsed_s != null) {
          const description = "上传完成 " + r.uploaded_s.toFixed(1) + " 秒 · 云端等待 " +
            (r.parsed_s-r.uploaded_s).toFixed(1) + " 秒 · 下载保存 " + (r.saved_s-r.parsed_s).toFixed(1) + " 秒";
          if (files.length === 1) details = " / " + description;
          $("md-list").children[Number(r.id)-1].title = description;
        }
        showTime();
        const state = $("md-list").children[Number(msg.row.id)-1].querySelector("small");
        state.textContent = msg.row.status;
        state.className = msg.row.failed ? "bad" : "";
      }
      if (msg.download) {
        phase="Chrome 下载 "+msg.number+" / "+msg.total;
        showTime();
        tell("请保留此标签页直到下载完成");
        try { await saveResult(msg.download,p); }
        catch { if (p===port) {pendingDownload=undefined;p.postMessage({downloaded:false});} }
        return;
      }
      if (msg.folder) {
        folder = msg.folder;
        if (web) {
          webBatch = folder.split(/[\\/]/).pop();
          $("md-folder").textContent = "打开 Markdown 文件夹";
          $("md-result").hidden = false;
        }
        $("md-copy").hidden = false;
        $("md-text").hidden = true;
        $("md-path").textContent = web ? folder + "\\阅读资料.md" : "";
      }
      if (msg.part) parts.push(msg.part);
      if (msg.done) {
        if (!msg.count) return finish("没有可下载的文件，请查看各项提示");
        phase = "转换完成";
        showTime();
        if (!isArticle()) {

          return finish("已下载处理结果 · " +msg.count+" / "+files.length+" 个文件");
        }
        const summary = "已保存 " + msg.count + " / " + files.length + " 份 Markdown。";
        if (!web) return finish(summary + (url === "codex" ? "路径已复制，在 Codex 按 Ctrl+V。" : ""));
        if (!parts.length) return finish(summary+"未收到附件内容，文件可能超过 16 MB。可打开 Markdown 文件夹手动添加。");
        $("md-text").hidden = false;
        const ready = performance.now();
        finish(summary+"正在添加附件…");
        const batch = folder;
        const attempted = await handoff(url,parts,preload).catch(()=>false);
        if (batch === folder) $("md-time").textContent += " / 网页交接 " + ((performance.now()-ready)/1000).toFixed(1) + " 秒";
        if (batch === folder) tell(summary+(attempted ? "请在网页确认附件已就绪，再输入问题。" :
          "未能自动添加附件。可点「复制全文」后在网页粘贴，或上传「阅读资料.md」。"));
      }
    });
    p.postMessage({browserDownload:!web,token:"",range:$("md-range").value,engine:engine.value,cache:$("md-cache").checked,target:web ? "web" : url});
  };
})();
