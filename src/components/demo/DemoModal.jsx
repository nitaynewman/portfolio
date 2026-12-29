import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import PyTerminal from "./PyTerminal";
import ReplayTerminal from "./ReplayTerminal";
import { DEMO_LABELS, getDemo, toSnackEmbedUrl } from "./demoUtils";
import "./Demo.css";

function EmbedFrame({ url, title, phone }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={`demo-frame${phone ? " demo-frame--phone" : ""}`}>
      {!loaded && (
        <div className="demo-frame-loading">
          <span className="pyterm-spinner" /> Loading {title}…
        </div>
      )}
      <iframe
        src={url}
        title={title}
        onLoad={() => setLoaded(true)}
        allow="autoplay; clipboard-write; fullscreen; geolocation; gamepad"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads"
      />
    </div>
  );
}

// Full-screen "try it" view for a project with a demo.
export default function DemoModal({ project, onClose }) {
  const demo = getDemo(project);
  const [phone, setPhone] = useState(demo?.type === "expo");

  useEffect(() => {
    // defaultPrevented: Escape already used inside, e.g. to cancel a turtle dialog
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  if (!demo) return null;
  const title = project.title || "Project";
  const frameUrl = demo.type === "expo" ? toSnackEmbedUrl(demo.url) : demo.url;

  return createPortal(
    // stopPropagation: React passes portal clicks up to the button's parents (e.g. an accordion row)
    <div
      className="demo-overlay"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={`demo-panel demo-panel--${demo.type}`} role="dialog" aria-modal="true" aria-label={`${title} demo`}>
        <header className="demo-head">
          <div>
            <span className="demo-kicker">{DEMO_LABELS[demo.type]}</span>
            <h3>{title}</h3>
          </div>
          <div className="demo-head-actions">
            {demo.type === "embed" && (
              <button type="button" className="demo-chip" onClick={() => setPhone((p) => !p)}>
                {phone ? "🖥 Desktop" : "📱 Phone"}
              </button>
            )}
            {(demo.type === "embed" || demo.type === "expo") && (
              <a className="demo-chip" href={demo.url} target="_blank" rel="noopener noreferrer">
                Open in new tab ↗
              </a>
            )}
            <button type="button" className="demo-close" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
        </header>
        <div className="demo-body">
          {demo.type === "terminal" ? (
            <PyTerminal files={demo.files} />
          ) : demo.type === "replay" ? (
            <ReplayTerminal url={demo.url} title={title} />
          ) : (
            <EmbedFrame url={frameUrl} title={title} phone={phone} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// A "Try it" button that opens the demo, or nothing when the project has none.
export function TryItButton({ project, className = "", label }) {
  const [open, setOpen] = useState(false);
  const demo = getDemo(project);
  if (!demo) return null;
  return (
    <>
      <button
        type="button"
        className={`try-it-btn ${className}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <span className="try-it-icon">{demo.type === "terminal" || demo.type === "replay" ? ">_" : "▶"}</span>
        {label || DEMO_LABELS[demo.type]}
      </button>
      {open && <DemoModal project={project} onClose={() => setOpen(false)} />}
    </>
  );
}
