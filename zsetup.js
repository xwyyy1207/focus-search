const site = document.querySelector("#site");
const query = document.querySelector("#query");
const statusText = document.querySelector("#status");
const submit = document.querySelector("button");
query.value = decodeURIComponent(location.hash.slice(1));
function updateLabel() {
  submit.textContent = query.value.trim() ? "保存并搜索" : "保存设置";
}
query.addEventListener("input", updateLabel);
updateLabel();
chrome.storage.local.get({zOrigin: DEFAULT_Z_ORIGIN}, ({zOrigin}) => {
  if (!site.value) site.value = zHost(zOrigin);
});
document.querySelector("form").addEventListener("submit", async event => {
  event.preventDefault();
  const zOrigin = zHost(site.value);
  if (!zOrigin) {
    statusText.textContent = "请填写有效的 HTTPS 网址，不要包含登录凭据。";
    return;
  }
  await chrome.storage.local.set({zOrigin});
  site.value = zOrigin;
  statusText.textContent = "已保存。";
  const target = zSearch(zOrigin, query.value.trim());
  if (target) location.assign(target);
});
