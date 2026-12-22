(() => {
  const el = id => document.getElementById(id);
  const page = document.querySelector(".search-page");
  const dialog = el("appearance");
  const picker = el("wallpaper");
  const key = "focusAppearance";
  const defaults = { shortcutMode:"smart", mode:"solid", color:"#ffffff", shade:40, light:false, soften:6, position:50 };
  const options = [...dialog.querySelectorAll("button[data-color]")];
  let saved = defaults, draft, generation = 0;
  function dark(color) {
    const rgb = color.slice(1).match(/../g).map(x=>parseInt(x,16)/255)
      .map(x=>x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
    return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722<.26;
  }
  function paint(theme) {
    const photo = theme.mode==="photo" && theme.image?.startsWith("data:image/jpeg;base64,");
    page.dataset.bg=theme.mode;
    page.classList.toggle("paper-white",theme.mode==="solid" && theme.color==="#ffffff");
    page.classList.toggle("light-ink",photo ? theme.light : theme.mode==="solid" && dark(theme.color));
    page.style.setProperty("--paper",theme.color);
    if(photo) {
      page.style.setProperty("--blur",theme.soften+"px");
      page.style.setProperty("--scale",1+theme.soften*5/Math.max(280,Math.min(innerWidth,innerHeight)));
      page.style.setProperty("--pos",theme.position+"%");
      page.style.setProperty("--picture",'url("'+theme.image+'")');
      const tint=theme.light ? "0 0 0" : "255 255 255";
      page.style.setProperty("--veil","rgb("+tint+" / "+theme.shade+"%)");
    } else page.style.removeProperty("--picture");
  }
  function preview() {
    paint(draft);
    el("shortcut-mode").value=draft.shortcutMode;
    for(const button of options) button.setAttribute("aria-pressed",String(draft.mode==="solid" && button.dataset.color===draft.color));
    const custom=draft.mode==="solid" && !options.some(b=>b.dataset.color===draft.color);
    el("custom-color").classList.toggle("selected",custom);
    el("custom-color").style.backgroundColor=custom ? draft.color : "";
    el("custom-color").style.color=custom && dark(draft.color) ? "white" : "";
    el("bg-color").value=draft.color;
    el("soften").value=draft.soften;
    el("position").value=draft.position;
    el("photo-options").hidden=draft.mode!=="photo";
    el("light-ink").checked=draft.light;
    el("shade").value=draft.shade;
    el("choose-photo").textContent=draft.mode==="photo"?"更换图片":"从电脑选择图片";
    el("theme-note").textContent="图片仅保存在本机浏览器。";
  }
  function load(value) {
    saved={...defaults,...value};
    if(!["solid","photo"].includes(saved.mode) || (saved.mode==="photo" && !saved.image)) saved={...defaults};
    if(!dialog.open) paint(saved);
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local" && changes[key]) load(changes[key].newValue);
  });
  chrome.storage.local.get(key).then(result=>load(result[key]));
  el("customize").onclick=()=>{
    draft={...saved};
    preview();
    dialog.showModal();
  };
  dialog.onclose=()=>{ generation++; paint(saved); };
  el("dismiss-theme").onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target!==dialog) return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close();
  };
  el("shortcut-mode").onchange=e=>{draft.shortcutMode=e.target.value;};
  function setColor(color){
    generation++;
    draft.mode="solid";
    draft.color=color;
    preview();
  }
  for(const button of options){
    button.style.backgroundColor=button.dataset.color;
    button.title=button.getAttribute("aria-label");
    button.onclick=()=>setColor(button.dataset.color);
  }
  el("bg-color").oninput=e=>setColor(e.target.value);
  for(const name of ["soften","position"]) el(name).oninput=e=>{draft[name]=Number(e.target.value);paint(draft);};
  window.addEventListener("resize",()=>{const theme=dialog.open?draft:saved;if(theme.mode==="photo")paint(theme);});
  el("shade").oninput=e=>{ draft.shade=Number(e.target.value);paint(draft); };
  el("light-ink").onchange=e=>{ draft.light=e.target.checked;paint(draft); };
  el("reset-theme").onclick=()=>{ generation++; draft={...defaults}; preview(); };
  el("choose-photo").onclick=()=>picker.click();
  picker.onchange=async()=>{
    const file=picker.files[0];
    picker.value="";
    if(!file) return;
    const current=++generation;
    let bitmap;
    el("save-theme").disabled=true;
    try {
      if(file.size>32*1024*1024 || !["image/png","image/jpeg","image/webp"].includes(file.type)) throw Error();
      bitmap=await createImageBitmap(file);
      if(current!==generation) return;
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d",{alpha:false});
      let scale=Math.min(1,2560/Math.max(bitmap.width,bitmap.height));
      let image;
      do {
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));
        canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        ctx.fillStyle="#fff";
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        image=canvas.toDataURL("image/jpeg",.89);
        scale*=.8;
      } while(image.length>2200000);
      if(!image.startsWith("data:image/jpeg;")) throw Error();
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      let lightness=0,n=0;
      for(let i=0;i<pixels.length;i+=4*53) {
        lightness+=pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;
        n++;
      }
      draft={...draft,mode:"photo",image,position:50,light:lightness/n<142};
      preview();
    } catch {
      el("theme-note").textContent="请选择 32 MB 以内的 JPG、PNG 或 WebP 图片。";
    } finally {
      bitmap?.close();
      el("save-theme").disabled=false;
    }
  };
  el("save-theme").onclick=async()=>{
    const next={...draft,shortcutMode:el("shortcut-mode").value};
    if(next.mode!=="photo") delete next.image;
    try {
      await chrome.storage.local.set({[key]:next});
      saved=next;
      dialog.close();
    } catch {
      el("theme-note").textContent="本机保存失败，请尝试更小的图片。";
    }
  };
})();
