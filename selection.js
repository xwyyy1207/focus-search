(() => {
  if (globalThis.focusSearchBarReady) {
    globalThis.focusSearchBarReady();
    return;
  }
  const host = document.createElement("div");
  host.style.cssText = "all:initial!important;position:fixed!important;z-index:2147483647!important;";
  const root = host.attachShadow({mode:"closed"});
  const style = document.createElement("style");
  style.textContent = `

    div{display:flex;align-items:center;white-space:nowrap;background:#fff;padding:3px;
      border:1px solid #24252a20;box-shadow:0 3px 12px #24252a18,0 1px 3px #24252a0c;
      border-radius:10px;direction:ltr}
    button{display:flex;align-items:center;gap:6px;font:500 13px/1 "Segoe UI","Microsoft YaHei",sans-serif;
      height:28px;padding:0 9px;border:none;border-radius:7px;background:transparent;color:#24252a;cursor:pointer}
    svg{color:#626477}
    i{height:14px;width:1px;background:#dadce2;margin:0 2px}
    button:hover,button:focus-visible{background:#f2f1fc;color:#4942a6}
    button:hover svg,button:focus-visible svg{color:inherit}
    button:focus-visible{outline:2px solid #7671d8;outline-offset:-2px}
    button:active{background:#e6e4fa}
    @media(prefers-color-scheme:dark){
      div{background:#26262e;border-color:#ffffff26}
      button{color:#fafaff}svg{color:#c4c4d5}i{background:#50505a}
      button:hover,button:focus-visible{background:#403c58;color:#e2dfff}
    }
  `;
  const bar = document.createElement("div");
  root.append(style,bar);
  let query = "";
  function hide() {
    host.remove();
    query = "";
  }
  for (const [id,label] of [["pku-catalog","北大馆藏"],["z-selection","Z-Library"]]) {
    const button = document.createElement("button");
    const library = id === "pku-catalog";
    if (!library) bar.append(document.createElement("i"));
    const icon = document.createElementNS("http://www.w3.org/2000/svg","svg");
    const path = document.createElementNS(icon.namespaceURI,"path");
    for (const [name,value] of Object.entries({width:15,height:15,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":1.7,"stroke-linejoin":"round","stroke-linecap":"round","aria-hidden":"true"})) icon.setAttribute(name,value);
    path.setAttribute("d", library
      ? "M2 9 12 3l10 6H2Zm3 3v6m4.7-6v6m4.6-6v6m4.7-6v6M2 21h20"
      : "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14");
    icon.append(path);
    button.append(icon,label);
    button.onmousedown = e => e.preventDefault();
    button.onclick = e => {
      if (!e.isTrusted || !query) return;
      chrome.runtime.sendMessage({action:"focus-library-search",menuItemId:id,selectionText:query});
      hide();
    };
    bar.append(button);
  }
  function show() {
    const s = window.getSelection();
    if (!chrome.runtime?.id || !s?.rangeCount || s.isCollapsed ||
        document.activeElement?.matches("input,textarea,[contenteditable=true]") ||
        s.anchorNode?.parentElement?.isContentEditable) return;
    const text = s.toString().trim();
    if (!text) return;
    const r = s.getRangeAt(0).getBoundingClientRect();
    if (!r.height) return;
    query = text;
    document.documentElement.append(host);
    const {width,height} = host.getBoundingClientRect();
    const x = Math.max(4,Math.min(innerWidth-width-4,r.left+(r.width-width)/2));
    const y = r.top > height+10 ? r.top-height-7 : Math.min(innerHeight-height-4,r.bottom+7);
    host.style.setProperty("left",x+"px","important");
    host.style.setProperty("top",Math.max(4,y)+"px","important");
  }
  globalThis.focusSearchBarReady = show;
  show();
  document.addEventListener("pointerdown", e => {if(e.target!==host) hide()},true);
  document.addEventListener("mouseup", e => {
    if(e.isTrusted && e.button===0 && e.target!==host) show();
  },true);
  document.addEventListener("keyup", e => {
    if(e.isTrusted && e.key==="Shift") show();
  },true);
  document.addEventListener("keydown", e => {if(e.key==="Escape" || e.shiftKey) hide()},true);
  document.addEventListener("contextmenu",hide,true);
  window.addEventListener("scroll",hide,true);
  window.addEventListener("resize",hide);
})();
