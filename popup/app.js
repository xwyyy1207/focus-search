const toggle = document.querySelector("#focus-toggle");
const bilibiliToggle = document.querySelector("#bilibili-focus-toggle");
const zhihuToggle = document.querySelector("#zhihu-focus-toggle");
const status = document.querySelector("#status");

chrome.storage.local.get({ focusModeEnabled: true, bilibiliFocusModeEnabled: true, zhihuFocusModeEnabled: true }, ({ focusModeEnabled, bilibiliFocusModeEnabled, zhihuFocusModeEnabled }) => {
  toggle.checked = focusModeEnabled !== false;
  bilibiliToggle.checked = bilibiliFocusModeEnabled !== false;
  zhihuToggle.checked = zhihuFocusModeEnabled !== false;
});

toggle.addEventListener("change", () => {
  chrome.storage.local.set({ focusModeEnabled: toggle.checked }, () => {
    status.textContent = toggle.checked ? "已开启" : "已关闭";
  });
});

bilibiliToggle.addEventListener("change", () => {
  chrome.storage.local.set({ bilibiliFocusModeEnabled: bilibiliToggle.checked }, () => {
    status.textContent = bilibiliToggle.checked ? "Bilibili 专注模式已开启" : "Bilibili 专注模式已关闭";
  });
});

zhihuToggle.addEventListener("change", () => {
  chrome.storage.local.set({ zhihuFocusModeEnabled: zhihuToggle.checked }, () => {
    status.textContent = zhihuToggle.checked ? "知乎专注模式已开启" : "知乎专注模式已关闭";
  });
});

document.querySelector("#enable-search").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!/^https?:\/\//.test(tab?.url || "")) throw new Error();
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:["selection.js"]});
    window.close();
  } catch {
    status.textContent = "此页无法启用，请在普通网页中使用。";
  }
});

async function prepareSelection() {
  const remember = document.querySelector("#remember-search");
  const once = document.querySelector("#enable-search");
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!/^https?:\/\//.test(tab?.url || "")) {
    remember.textContent = "请在普通网页启用";
    once.hidden = true;
    return;
  }
  const url = new URL(tab.url);
  const pattern = url.protocol + "//" + url.hostname + "/*";
  const manifest = chrome.runtime.getManifest();
  if (manifest.content_scripts.some(s => s.js.includes("selection.js") && s.matches.includes(pattern))) {
    remember.textContent = "本站已默认启用划词检索";
    once.textContent = "立即在本页加载";
    return;
  }
  const id = "selection-" + url.protocol.slice(0,-1) + "-" + url.hostname;
  const scripting = chrome.scripting;
  const [registered] = await scripting.getRegisteredContentScripts({ids:[id]});
  remember.textContent = (registered ? "关闭本站划词检索 · " : "在此网站始终启用 · ") + url.hostname;
  remember.disabled = false;
  remember.onclick = async () => {
    remember.disabled = true;
    try {
      const request = {origins:[pattern]};
      if (registered) {
        await scripting.unregisterContentScripts({ids:[id]});
        if (!manifest.optional_host_permissions.includes(pattern)) await chrome.permissions.remove(request);
        status.textContent = "已关闭，刷新已打开的网页后生效。";
        await prepareSelection();
        return;
      }
      if (!await chrome.permissions.request(request)) {
        status.textContent = "未授权，可选择仅在当前页启用。";
        return;
      }
      await scripting.registerContentScripts([{id,matches:[pattern],js:["selection.js"],persistAcrossSessions:true}]);
      await scripting.executeScript({target:{tabId:tab.id},files:["selection.js"]});
      window.close();
    } catch {
      status.textContent = "请刷新网页后重新检查本站设置。";
    } finally {
      remember.disabled = false;
    }
  };
}
prepareSelection().catch(() => {status.textContent = "无法读取本站设置，请尝试仅在当前页启用。"});
