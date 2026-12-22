(() => {
  const STORAGE_KEY = "customShortcuts";
  const list = document.querySelector("#shortcuts");
  const dialog = document.querySelector("#shortcut-dialog");
  const form = document.querySelector("#shortcut-form");
  const dialogTitle = document.querySelector("#shortcut-dialog-title");
  const nameInput = document.querySelector("#shortcut-name");
  const urlInput = document.querySelector("#shortcut-url");
  const errorMessage = document.querySelector("#shortcut-form-error");
  const cancelButton = document.querySelector("#shortcut-cancel");
  const contextMenu = document.querySelector("#shortcut-context-menu");
  const FAVICON_PATHS = [
    "/favicon.ico",
    "/favicon.svg",
    "/favicon.png",
    "/apple-touch-icon.png",
    "/apple-touch-icon-precomposed.png"
  ];

  let shortcuts = [];
  let mode = "smart", excluded = [], suggested = [], visible = [];
  const siteKey = url => new URL(url).host.replace(/^www\./i, "");
  function displayedSites() {
    if (mode === "hidden") return [];
    const items = [...shortcuts];
    if (mode !== "smart") return items;
    const seen = new Set([...excluded, ...items.map(item=>siteKey(item.url))]);
    for (const entry of suggested) {
      if (items.length >= 10) break;
      const url = parseHttpUrl(entry.url);
      if (!url) continue;
      const page = new URL(url), host = siteKey(url);
      if (page.username || page.password || seen.has(host)) continue;
      seen.add(host);
      const name = (entry.title || "").trim().slice(0,40) || host;
      items.push({id:"top:"+host, name, url, auto:true});
    }
    return items;
  }
  let requestId = 0;
  async function switchMode(value) {
    mode = value || "smart";
    const request = ++requestId;
    suggested = [];
    render();
    if (mode !== "smart" || !chrome.topSites) return;
    try {
      const sites = await chrome.topSites.get();
      if (request !== requestId) return;
      suggested = sites;
      render();
    } catch { /* Keep manual shortcuts available. */ }
  }
  let editingId = null;
  let contextShortcutId = null;

  function createId() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function parseHttpUrl(value) {
    try {
      const parsed = new URL(value.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  function sanitizeShortcuts(value) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item) => item && typeof item.name === "string" && typeof item.url === "string")
      .map((item) => ({
        id: typeof item.id === "string" ? item.id : createId(),
        name: item.name.trim().slice(0, 40),
        icon: typeof item.icon === "string" && item.icon.startsWith("data:image/png;base64,") ? item.icon : "",
        url: parseHttpUrl(item.url)
      }))
      .filter((item) => item.name && item.url);
  }

  function saveShortcuts() {
    chrome.storage.local.set({ [STORAGE_KEY]: shortcuts });
  }

  const letters = new Intl.Segmenter("zh", {granularity:"grapheme"});
  const builtin = {"google.com":"google","www.google.com":"google","zhihu.com":"zhihu","www.zhihu.com":"zhihu",
    "www.bilibili.com":"bilibili","bilibili.com":"bilibili","xiaohongshu.com":"xiaohongshu","www.xiaohongshu.com":"xiaohongshu"};
  function clock() {
    const now = new Date();
    document.getElementById("today-clock").textContent = now.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    document.getElementById("today-date").textContent = now.toLocaleDateString("zh-CN",{month:"long",day:"numeric",weekday:"long"});
    setTimeout(clock,60000-now.getSeconds()*1000);
  }
  clock();

  // Compare Chrome's built-in default icon with each local lookup. Never send
  // the bookmark URL to an external favicon service.
  async function cachedIcon(pageUrl) {
    const url=new URL(chrome.runtime.getURL("/_favicon/"));
    url.searchParams.set("pageUrl",pageUrl);
    url.searchParams.set("size","64");
    const res=await fetch(url);
    if(!res.ok) return "";
    const bytes=new Uint8Array(await res.arrayBuffer());
    if(!bytes.length || bytes.length>100000) return "";
    let raw="";
    for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return "data:image/png;base64,"+btoa(raw);
  }
  let defaultIcon;
  function createFavicon(item, preview=false) {
    const badge=document.createElement("span");
    badge.className="site-badge";
    badge.setAttribute("aria-hidden","true");
    const host=item.url ? new URL(item.url).hostname : "";
    const letter=letters.segment(item.name || host || "☆")[Symbol.iterator]().next().value.segment;
    badge.textContent=letter.toUpperCase();
    let hash=0;
    for(const c of host+letter) hash=(hash*31+c.codePointAt(0))>>>0;
    badge.style.setProperty("--h", [250,337,200,166,26,280,218,355][hash%8]);
    const img=new Image();
    img.className="shortcut-favicon";
    img.alt="";
    img.referrerPolicy="no-referrer";
    img.onload=()=>{
      if(img.naturalWidth<8) return img.onerror?.();
      badge.replaceChildren(img);
      badge.classList.add("has-image");
    };
    if(item.icon) img.src=item.icon;
    else if(Object.hasOwn(builtin,host)) img.src="../assets/logos/"+builtin[host]+".png";
    else if(item.url && !preview) {
      const candidates=FAVICON_PATHS.map(p=>new URL(p,item.url).href);
      if(host==="treehole.pku.edu.cn") candidates.unshift("https://treehole.pku.edu.cn/web/favicon.ico");
      if(host==="chatgpt.com" || host==="chat.openai.com") candidates.unshift("https://cdn.oaistatic.com/assets/favicon-eex17e9e.ico");
      const next=()=>{
        if(item.auto || !badge.isConnected || !candidates.length) return;
        img.src=candidates.shift();
      };
      img.onerror=next;
      (async()=>{
        defaultIcon ||= cachedIcon("https://missing.invalid/").catch(()=>"");
        const fallback=await defaultIcon;
        for(const url of new Set([item.url,new URL(item.url).origin+"/"])) {
          const icon=await cachedIcon(url);
          if(icon && icon!==fallback) {img.src=icon;return;}
        }
        next();
      })().catch(next);
    }
    return badge;
  }

  const picker=document.querySelector("#custom-icon"), sample=document.querySelector("#icon-sample");
  let selectedIcon="", rev=0;
  function previewIcon(){
    sample.replaceChildren(createFavicon({name:nameInput.value.trim(),url:parseHttpUrl(urlInput.value),icon:selectedIcon},true));
    document.querySelector("#auto-icon").hidden=!selectedIcon;
  }
  nameInput.oninput=urlInput.oninput=previewIcon;
  document.querySelector("#choose-icon").onclick=()=>picker.click();
  document.querySelector("#auto-icon").onclick=()=>{rev++;selectedIcon="";previewIcon();};
  picker.onchange=async()=>{
    const file=picker.files[0];picker.value="";
    if(!file) return;
    const current=++rev;
    try{
      if(file.size>5242880) throw Error();
      const bitmap=await createImageBitmap(file);
      if(current!==rev){bitmap.close();return;}
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=80;
      const scale=80/Math.max(bitmap.width,bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
      canvas.getContext("2d").drawImage(bitmap,(80-w)/2,(80-h)/2,w,h);
      bitmap.close();
      selectedIcon=canvas.toDataURL("image/png");
      errorMessage.textContent="";
      previewIcon();
    }catch{errorMessage.textContent="请选用 5 MB 以内的 PNG、JPG 或 WebP 图片";}
  };

  function fitRow() {
    if (list.hidden || !list.clientWidth) return;
    const sites = list.querySelectorAll(".shortcut-chip");
    const slot = list.clientWidth < 600 ? 76 : 100;
    const limit = Math.max(1, Math.floor((list.clientWidth+4)/slot)-1);
    sites.forEach((site,i)=>site.hidden=i>=limit && visible[i].auto);
  }
  new ResizeObserver(fitRow).observe(list);
  function render() {
    list.replaceChildren();

    closeContextMenu();
    list.hidden = mode === "hidden";
    visible = displayedSites();
    if (list.hidden) return;
    visible.forEach((item) => {
      const link = document.createElement("a");
      link.className = "shortcut-chip";
      link.href = item.url;
      link.dataset.shortcutId = item.id;
      link.title = `${item.name}\n${item.auto ? "右键固定或不再推荐" : "右键编辑或删除"}`;

      link.append(createFavicon(item));
      const label = document.createElement("span");
      label.textContent = item.name;
      link.append(label);

      link.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        openContextMenu(item.id, event.clientX, event.clientY);
      });

      list.append(link);
    });

    const addButton = document.createElement("button");
    addButton.className = "shortcut-add";
    addButton.type = "button";
    addButton.innerHTML = '<span class="site-badge plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg></span><span>添加快捷方式</span>';
    addButton.title = "添加快捷入口";
    addButton.setAttribute("aria-label", "添加快捷入口");
    addButton.addEventListener("click", () => openDialog());
    list.append(addButton);
    fitRow();
  }

  function openDialog(item = null) {
    editingId = item?.id || null;
    dialogTitle.textContent = editingId ? "编辑快捷入口" : "添加快捷入口";
    nameInput.value = item?.name || "";
    urlInput.value = item?.url || "";
    errorMessage.textContent = "";
    rev++;
    selectedIcon=item?.icon || "";
    previewIcon();
    dialog.hidden = false;
    nameInput.focus();
  }

  function closeDialog() {
    dialog.hidden = true;
    editingId = null;
    form.reset();
    errorMessage.textContent = "";
  }

  function openContextMenu(id, x, y) {
    contextShortcutId = id;
    const auto = visible.find(item=>item.id===id)?.auto;
    contextMenu.querySelector('[data-shortcut-action="edit"]').textContent=auto?"固定":"编辑";
    contextMenu.querySelector('[data-shortcut-action="delete"]').textContent=auto?"不再推荐":"删除";
    contextMenu.hidden = false;
    contextMenu.style.left = `${Math.min(x, window.innerWidth - contextMenu.offsetWidth - 6)}px`;
    contextMenu.style.top = `${Math.min(y, window.innerHeight - contextMenu.offsetHeight - 6)}px`;
  }

  function closeContextMenu() {
    contextMenu.hidden = true;
    contextShortcutId = null;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim().slice(0, 40);
    const url = parseHttpUrl(urlInput.value);

    if (!name) {
      errorMessage.textContent = "请输入网站名称";
      nameInput.focus();
      return;
    }

    if (!url) {
      errorMessage.textContent = "请输入有效的 HTTP 或 HTTPS 网址";
      urlInput.focus();
      return;
    }

    if (editingId) {
      shortcuts = shortcuts.map((item) => item.id === editingId ? { ...item, name, url, icon:selectedIcon } : item);
    } else {
      shortcuts = [...shortcuts, { id: createId(), name, url, icon:selectedIcon }];
    }

    saveShortcuts();
    render();
    closeDialog();
  });

  cancelButton.addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target.matches("[data-dialog-close]")) closeDialog();
  });

  contextMenu.addEventListener("click", (event) => {
    const action = event.target.closest("[data-shortcut-action]")?.dataset.shortcutAction;
    if (!action || !contextShortcutId) return;

    const item = visible.find((shortcut) => shortcut.id === contextShortcutId);
    closeContextMenu();
    if (!item) return;

    if (item.auto && action === "edit") {
      shortcuts.push({id:createId(),name:item.name,url:item.url,icon:""});
      saveShortcuts();
      render();
      return;
    }
    if (item.auto && action === "delete") {
      excluded = [...new Set([...excluded,siteKey(item.url)])];
      chrome.storage.local.set({excludedSites:excluded});
      render();
      return;
    }
    if (action === "edit") openDialog(item);
    if (action === "delete" && window.confirm(`删除“${item.name}”？`)) {
      shortcuts = shortcuts.filter((shortcut) => shortcut.id !== item.id);
      excluded = [...new Set([...excluded,siteKey(item.url)])];
      chrome.storage.local.set({excludedSites:excluded,[STORAGE_KEY]:shortcuts});
      render();
    }
  });

  document.addEventListener("click", (event) => {
    if (!contextMenu.contains(event.target)) closeContextMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!dialog.hidden) closeDialog();
    closeContextMenu();
  });

  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=="local") return;
    if(changes[STORAGE_KEY]) shortcuts=sanitizeShortcuts(changes[STORAGE_KEY].newValue);
    if(changes.excludedSites) excluded=changes.excludedSites.newValue || [];
    if(changes.focusAppearance) switchMode(changes.focusAppearance.newValue?.shortcutMode);
    else if(changes[STORAGE_KEY] || changes.excludedSites) render();
  });
  chrome.storage.local.get([STORAGE_KEY,"excludedSites","focusAppearance"]).then(result=>{
    shortcuts=sanitizeShortcuts(result[STORAGE_KEY]);
    excluded=result.excludedSites || [];
    switchMode(result.focusAppearance?.shortcutMode);
  });
})();
