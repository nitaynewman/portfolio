import React from "react";

const CATEGORY_ICON = {
  AI: "🤖",
  API: "🛰️",
  "Automations and Selenium": "⚙️",
  Flask: "🧪",
  webscraping: "🕸️",
  "Tkinter GUI": "🪟",
  Games: "🎮",
  Microservices: "🧩",
};

function hueOf(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

const ident = (s) =>
  String(s || "project")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || "project";

// The project's thumbnail, or a generated "code" cover when it has none.
export default function ProjectCover({ project, eager = false }) {
  if (project.thumbnail) {
    return (
      <img
        className="pylab-cover-img"
        src={project.thumbnail}
        alt=""
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
      />
    );
  }
  const hue = hueOf(project.title);
  const fn = ident(project.title);
  return (
    <div
      className="pylab-cover-gen"
      style={{ "--hue": hue, "--hue2": (hue + 60) % 360 }}
      aria-hidden="true"
    >
      <span className="pylab-cover-icon">{CATEGORY_ICON[project.category] || "🐍"}</span>
      <code className="pylab-cover-code">
        <span className="k">def</span> <span className="f">{fn}</span>():
        <br />
        &nbsp;&nbsp;&nbsp;&nbsp;<span className="k">return</span> <span className="s">"{project.title}"</span>
      </code>
    </div>
  );
}
