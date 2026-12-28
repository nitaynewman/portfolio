// Videos are only requested once a visitor shows intent: hovering a card for a
// moment, pressing on it, or pressing play. The same <video> element is then
// moved into the player, so whatever it already buffered plays at once.
const MAX_WARM = 4;
const pool = new Map(); // url -> HTMLVideoElement, oldest first

export function warmVideo(url) {
  if (!url) return null;
  let video = pool.get(url);
  if (video) {
    pool.delete(url); // re-insert as most recent
    pool.set(url, video);
    return video;
  }
  video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.className = "pylab-video";
  video.src = url;
  video.load();
  pool.set(url, video);

  // free the least recently used videos that aren't on screen
  for (const [oldUrl, old] of pool) {
    if (pool.size <= MAX_WARM) break;
    if (old.isConnected) continue;
    old.removeAttribute("src");
    old.load();
    pool.delete(oldUrl);
  }
  return video;
}

export function isReady(video) {
  return !!video && video.readyState >= 3; // HAVE_FUTURE_DATA
}
