importScripts("newtab/pku.js", "zsearch.js");

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get("zOrigin", ({zOrigin}) => {
    if (zHost(zOrigin) === "https://zh.z-library.sk") {
      chrome.storage.local.set({zOrigin: DEFAULT_Z_ORIGIN});
    }
  });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "pku-catalog", title: "在北大图书馆查馆藏", contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "z-selection", title: "在 Z-Library 搜索选中文字", contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "z-catalog", title: "用当前馆藏检索词查 Z-Library", contexts: ["page"],
      documentUrlPatterns: ["https://opac.lib.pku.edu.cn/search*"]
    });
  });
});

function searchLibrary({menuItemId, selectionText, pageUrl}) {
  let query = selectionText?.trim();
  if (menuItemId === "pku-catalog" && query) {
    chrome.tabs.create({url: PKU.search(query)});
    return;
  }
  if (menuItemId === "z-catalog") {
    query = new URL(pageUrl).searchParams.get("cc_all")?.trim();
  } else if (menuItemId !== "z-selection") return;
  if (query) query = new URL(PKU.search(query)).searchParams.get("cc_all");
  chrome.storage.local.get({zOrigin: DEFAULT_Z_ORIGIN}, ({zOrigin}) => {
    const target = zSearch(zOrigin, query);
    chrome.tabs.create({url: target || chrome.runtime.getURL("zsetup.html") + "#" + encodeURIComponent(query || "")});
  });
}
chrome.contextMenus.onClicked.addListener(searchLibrary);
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab || message?.action !== "focus-library-search" ||
      !["pku-catalog","z-selection"].includes(message.menuItemId) ||
      typeof message.selectionText !== "string") return;
  searchLibrary(message);
});
