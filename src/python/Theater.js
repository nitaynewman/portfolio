import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaGithub, FaExternalLinkAlt } from "react-icons/fa";
import ProjectCover from "./ProjectCover";
import { warmVideo, isReady } from "./videoPool";
import { TryItButton } from "../components/demo/DemoModal";

// Full-screen player. It grows out of the card that was clicked, which also
// covers the moment the video needs before its first frame.
export default function Theater({ projects, index, originRect, onNavigate, onClose }) {
  const project = projects[index];
  const videoUrl = project.video || "";
  const mediaRef = useRef(null);
  const slotRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [closing, setClosing] = useState(false);

  // grow from the card
  useLayoutEffect(() => {
    const box = mediaRef.current;
    if (!box || !originRect || !box.animate) return;
    const to = box.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const dx = originRect.left - to.left;
    const dy = originRect.top - to.top;
    const sx = originRect.width / to.width;
    const sy = originRect.height / to.height;
    box.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, borderRadius: "14px" },
        { transform: "none", borderRadius: "16px" },
      ],
      { duration: 460, easing: "cubic-bezier(0.2, 0.85, 0.25, 1)" }
    );
    // only for the first project shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // put the (already loading) video in the player
  useEffect(() => {
    setReady(false);
    if (!videoUrl) return undefined;
    const video = warmVideo(videoUrl);
    const slot = slotRef.current;
    video.controls = true;
    video.loop = true;
    slot.appendChild(video);
    const show = () => setReady(true);
    if (isReady(video)) show();
    video.addEventListener("playing", show);
    video.addEventListener("canplay", show);
    if (video.paused) {
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    }
    return () => {
      video.removeEventListener("playing", show);
      video.removeEventListener("canplay", show);
      video.pause();
      video.controls = false;
      video.muted = true;
      video.remove();
    };
  }, [videoUrl]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, 220);
  };

  const go = (step) => {
    const next = (index + step + projects.length) % projects.length;
    const nextUrl = projects[next].video;
    if (nextUrl) {
      const video = warmVideo(nextUrl);
      video.currentTime = 0;
      video.muted = false;
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    }
    onNavigate(next);
  };

  const neighbour = (step) => projects[(index + step + projects.length) % projects.length];

  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector(".demo-overlay")) return; // the "Try it" window handles its own keys
      if (e.key === "Escape") close();
      if (projects.length > 1 && e.key === "ArrowRight") go(1);
      if (projects.length > 1 && e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  });

  return createPortal(
    <div
      className={`pylab-theater${closing ? " is-closing" : ""}`}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="pylab-theater-inner" role="dialog" aria-modal="true" aria-label={project.title}>
        <div className="pylab-theater-media" ref={mediaRef}>
          <div className={`pylab-theater-poster${ready ? " is-hidden" : ""}`}>
            <ProjectCover project={project} eager />
            {videoUrl && !ready && <span className="pylab-theater-buffer" />}
          </div>
          <div className={`pylab-theater-slot${ready ? " is-ready" : ""}`} ref={slotRef} />
          {!videoUrl && <div className="pylab-theater-novideo">No video for this one yet</div>}
        </div>

        <aside className="pylab-theater-info" key={project.id}>
          <span className="pylab-card-tag">{project.category}</span>
          <h2>{project.title}</h2>
          <p>{project.paragraph}</p>
          <div className="pylab-theater-actions">
            <TryItButton project={project} />
            {project.git_url && (
              <a className="pylab-btn" href={project.git_url} target="_blank" rel="noopener noreferrer">
                <FaGithub /> Code
              </a>
            )}
            {project.url && (
              <a className="pylab-btn" href={project.url} target="_blank" rel="noopener noreferrer">
                <FaExternalLinkAlt /> Download
              </a>
            )}
          </div>
          {projects.length > 1 && (
            <div className="pylab-theater-nav">
              <button
                type="button"
                onClick={() => go(-1)}
                onPointerEnter={() => neighbour(-1).video && warmVideo(neighbour(-1).video)}
                aria-label="Previous project"
              >
                ←
              </button>
              <span>
                {index + 1} / {projects.length}
              </span>
              <button
                type="button"
                onClick={() => go(1)}
                onPointerEnter={() => neighbour(1).video && warmVideo(neighbour(1).video)}
                aria-label="Next project"
              >
                →
              </button>
            </div>
          )}
        </aside>

        <button type="button" className="pylab-theater-close" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
    </div>,
    document.body
  );
}
