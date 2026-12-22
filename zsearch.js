const DEFAULT_Z_ORIGIN = "https://z-lib.sk";
function zHost(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  } catch {}
  return "";
}

function zSearch(value, query) {
  const origin = zHost(value);
  if (!origin || !query || /^\.{1,2}$/.test(query)) return "";
  return origin + "/s/" + encodeURIComponent(query);
}
