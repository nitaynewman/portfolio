// A project's "demo" says how a visitor can try it on the site:
//   {type: "terminal", files: [url, ...]}  Python run in the browser (first .py file is the entry)
//   {type: "embed",    url}                a live site / Trinket / anything that can sit in an iframe
//   {type: "expo",     url}                an Expo Snack, for React Native apps
//   {type: "replay",   url}                a recorded terminal run (asciinema .cast), for programs that can't
//                                          run in a browser: they send email, need private keys, run on a schedule

export const DEMO_LABELS = {
  terminal: "Try it in the terminal",
  embed: "Try it live",
  expo: "Try the app",
  replay: "Watch it run",
};

// The demo column is JSONB (an object), but tolerate a JSON string too.
export function getDemo(project) {
  let demo = project?.demo;
  if (!demo) return null;
  if (typeof demo === "string") {
    try {
      demo = JSON.parse(demo);
    } catch (_) {
      return null;
    }
  }
  if (!demo || typeof demo !== "object") return null;
  if (demo.type === "terminal" && Array.isArray(demo.files) && demo.files.length) return demo;
  if ((demo.type === "embed" || demo.type === "expo" || demo.type === "replay") && demo.url) return demo;
  return null;
}

// github.com/<user>/<repo>/blob/<branch>/<path>  ->  raw.githubusercontent.com/<user>/<repo>/<branch>/<path>
export function toRawGithubUrl(url) {
  const trimmed = String(url || "").trim();
  const m = trimmed.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}` : trimmed;
}

// snack.expo.dev/@user/name  ->  the embeddable player, showing the web preview
export function toSnackEmbedUrl(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)snack\.expo\.(dev|io)$/.test(u.hostname)) return url;
    let path = u.pathname;
    if (!path.startsWith("/embedded")) path = "/embedded" + path;
    const embed = new URL("https://snack.expo.dev" + path);
    u.searchParams.forEach((v, k) => embed.searchParams.set(k, v));
    embed.searchParams.set("preview", "true");
    embed.searchParams.set("platform", embed.searchParams.get("platform") || "web");
    embed.searchParams.set("theme", "dark");
    return embed.toString();
  } catch (_) {
    return url;
  }
}

export function fileNameOf(url) {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/").pop() || "main.py");
  } catch (_) {
    return "main.py";
  }
}
