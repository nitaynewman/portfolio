import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./React.css";
import { FaGithub, FaGooglePlay, FaApple, FaExternalLinkAlt } from "react-icons/fa";
import { TryItButton } from "../components/demo/DemoModal";
import { getDemo } from "../components/demo/demoUtils";

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};

// React Native rows keep screenshots, icon and store links as JSON in the video column
function parseNative(project) {
  const out = { images: [], icon: null, googlePlay: "", appStore: "" };
  try {
    const parsed = project.video ? JSON.parse(project.video) : null;
    if (Array.isArray(parsed)) out.images = parsed.filter(Boolean);
    else if (parsed && typeof parsed === "object") {
      out.images = (parsed.images || []).filter(Boolean);
      out.icon = parsed.icon || null;
      out.googlePlay = parsed.google_play || "";
      out.appStore = parsed.app_store || "";
    }
  } catch (_) {}
  return out;
}

const firstLine = (text) => String(text || "").split("\n").map((s) => s.trim()).find(Boolean) || "";

// ── Web apps: wide rows with the site in a browser frame ─────────────────────

function BrowserFrame({ project }) {
  const videoRef = useRef(null);
  const host = hostOf(project.url) || "localhost";
  const play = () => videoRef.current && videoRef.current.play().catch(() => {});
  const stop = () => videoRef.current && videoRef.current.pause();

  return (
    <div className="rx-browser" onPointerEnter={play} onPointerLeave={stop}>
      <div className="rx-browser-bar" aria-hidden="true">
        <span className="rx-dots"><i /><i /><i /></span>
        <span className="rx-url">{host}</span>
      </div>
      <div className="rx-browser-view">
        {project.video ? (
          // plays only while hovered, instead of every video autoplaying at once
          <video ref={videoRef} src={project.video} poster={project.thumbnail || undefined} muted loop playsInline preload="none" />
        ) : project.thumbnail ? (
          // a tall screenshot scrolls top to bottom on hover
          <img className="rx-shot" src={project.thumbnail} alt={`${project.title} screenshot`} loading="lazy" />
        ) : (
          <div className="rx-empty">{project.title}</div>
        )}
      </div>
    </div>
  );
}

function WebProject({ project, flip }) {
  const demo = getDemo(project);
  return (
    <article className={`rx-web${flip ? " rx-web--flip" : ""}`}>
      <BrowserFrame project={project} />
      <div className="rx-web-text">
        <span className="rx-meta">React{project.url ? " · live" : ""}</span>
        <h3>{project.title}</h3>
        <p>{project.paragraph}</p>
        <div className="rx-actions">
          {demo ? (
            <TryItButton project={project} className="rx-primary" label="Try it live" />
          ) : (
            project.url && (
              <a className="try-it-btn rx-primary" href={project.url} target="_blank" rel="noopener noreferrer">
                Open site
              </a>
            )
          )}
          {project.git_url && (
            <a className="rx-link" href={project.git_url} target="_blank" rel="noopener noreferrer">
              <FaGithub aria-hidden="true" /> Code
            </a>
          )}
          {demo && project.url && (
            <a className="rx-link" href={project.url} target="_blank" rel="noopener noreferrer">
              <FaExternalLinkAlt aria-hidden="true" /> Open site
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export function WebProjects({ data }) {
  return (
    <div className="rx-web-list">
      {data.map((p, i) => (
        <WebProject key={p.id} project={p} flip={i % 2 === 1} />
      ))}
    </div>
  );
}

// ── Mobile apps: a row of phones, tap one for its screens ────────────────────

function PhoneGallery({ project, info, onClose }) {
  const stripRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    closeRef.current && closeRef.current.focus();
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      opener && opener.focus && opener.focus();
    };
  }, [onClose]);

  const scrollBy = (dir) => {
    const strip = stripRef.current;
    if (strip) strip.scrollBy({ left: dir * strip.clientWidth * 0.8, behavior: "smooth" });
  };

  const links = [
    project.git_url && { href: project.git_url, label: "Code", Icon: FaGithub },
    info.googlePlay && { href: info.googlePlay, label: "Google Play", Icon: FaGooglePlay },
    info.appStore && { href: info.appStore, label: "App Store", Icon: FaApple },
    project.url && { href: project.url, label: "Open", Icon: FaExternalLinkAlt },
  ].filter(Boolean);

  // portal: the animated panel around the phones would otherwise trap position: fixed
  return createPortal(
    <div className="rx-overlay" onClick={onClose}>
      <div className="rx-gallery" role="dialog" aria-modal="true" aria-label={project.title} onClick={(e) => e.stopPropagation()}>
        <div className="rx-gallery-head">
          {info.icon && <img src={info.icon} alt="" className="rx-app-icon" />}
          <h3>{project.title}</h3>
          <button ref={closeRef} type="button" className="rx-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {info.images.length > 0 && (
          <div className="rx-strip-wrap">
            <div className="rx-strip" ref={stripRef} tabIndex={0} aria-label="Screenshots, scroll sideways">
              {info.images.map((src, i) => (
                <img key={src} src={src} alt={`${project.title} screen ${i + 1}`} loading="lazy" draggable={false} />
              ))}
            </div>
            {info.images.length > 2 && (
              <>
                <button type="button" className="rx-arrow rx-arrow--prev" onClick={() => scrollBy(-1)} aria-label="Previous screens">‹</button>
                <button type="button" className="rx-arrow rx-arrow--next" onClick={() => scrollBy(1)} aria-label="Next screens">›</button>
              </>
            )}
          </div>
        )}
        <p className="rx-gallery-desc">{project.paragraph}</p>
        <div className="rx-actions">
          <TryItButton project={project} className="rx-primary" />
          {links.map(({ href, label, Icon }) => (
            <a key={label} className="rx-link" href={href} target="_blank" rel="noopener noreferrer">
              <Icon aria-hidden="true" /> {label}
            </a>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

function Phone({ project }) {
  const [open, setOpen] = useState(false);
  const info = parseNative(project);
  return (
    <>
      <button type="button" className="rx-phone" onClick={() => setOpen(true)}>
        <span className="rx-phone-screen">
          {info.images[0] ? (
            <img src={info.images[0]} alt="" loading="lazy" draggable={false} />
          ) : (
            <span className="rx-empty">{project.title}</span>
          )}
        </span>
        <span className="rx-phone-text">
          <strong>{project.title}</strong>
          <span>{firstLine(project.paragraph)}</span>
        </span>
      </button>
      {open && <PhoneGallery project={project} info={info} onClose={() => setOpen(false)} />}
    </>
  );
}

export function NativeProjects({ data }) {
  return (
    <div className="rx-phones">
      {data.map((p) => (
        <Phone key={p.id} project={p} />
      ))}
    </div>
  );
}
