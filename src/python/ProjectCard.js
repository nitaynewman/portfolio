import React, { useEffect, useRef, useState } from "react";
import { FaGithub } from "react-icons/fa";
import ProjectCover from "./ProjectCover";
import { warmVideo, isReady } from "./videoPool";
import { TryItButton } from "../components/demo/DemoModal";
import { getDemo } from "../components/demo/demoUtils";

const WARM_AFTER_MS = 140; // hovering this long starts loading the video
const PREVIEW_AFTER_MS = 650; // and this long shows a silent preview in the card

// where the demo runs, shown as a badge on the cover
const WHERE = { terminal: "runs in browser", replay: "recorded run", embed: "live site" };

// the one primary action, named for what happens
const actionLabel = (demo, category) => {
  if (demo.type === "terminal") return /game/i.test(category || "") ? "Play" : "Try it";
  if (demo.type === "replay") return "Watch it run";
  return "Try it live";
};

const fileName = (title) =>
  (String(title || "main").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "main") + ".py";

export default function ProjectCard({ project, index, onPlay }) {
  const mediaRef = useRef(null);
  const slotRef = useRef(null);
  const timers = useRef([]);
  const [previewing, setPreviewing] = useState(false);
  const [previewSecs, setPreviewSecs] = useState(0);
  const videoUrl = project.video || "";
  const demo = getDemo(project);
  const badge = demo ? WHERE[demo.type] : videoUrl ? "video" : "";

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const stopPreview = () => {
    clearTimers();
    const slot = slotRef.current;
    const video = slot && slot.firstChild;
    if (video) {
      video.pause();
      video.remove();
    }
    setPreviewing(false);
  };

  useEffect(() => () => stopPreview(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const onEnter = (e) => {
    if (!videoUrl || e.pointerType === "touch") return;
    clearTimers();
    timers.current.push(setTimeout(() => warmVideo(videoUrl), WARM_AFTER_MS));
    timers.current.push(
      setTimeout(() => {
        const video = warmVideo(videoUrl);
        const slot = slotRef.current;
        if (!video || !slot || video.isConnected) return;
        video.muted = true;
        video.controls = false;
        slot.appendChild(video);
        const show = () => {
          // the progress bar runs for what's left of the clip
          const left = (video.duration || 0) - (video.currentTime || 0);
          setPreviewSecs(Number.isFinite(left) && left > 1 ? left : 8);
          setPreviewing(true);
        };
        if (isReady(video)) show();
        else video.addEventListener("canplay", show, { once: true });
        video.play().catch(() => {});
      }, PREVIEW_AFTER_MS)
    );
  };

  const play = () => {
    const rect = mediaRef.current ? mediaRef.current.getBoundingClientRect() : null;
    stopPreview();
    if (videoUrl) {
      // start inside the click, so the browser allows playback with sound
      const video = warmVideo(videoUrl);
      video.currentTime = 0;
      video.muted = false;
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    }
    onPlay(project, rect);
  };

  return (
    <article
      className="pylab-card"
      style={{ "--i": Math.min(index, 12) }}
      onPointerEnter={onEnter}
      onPointerLeave={stopPreview}
    >
      <div className="pylab-card-bar">
        <span className="pylab-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="pylab-card-file">{fileName(project.title)}</span>
        <span className="pylab-card-tag">{project.category}</span>
      </div>

      <button
        type="button"
        ref={mediaRef}
        className={`pylab-card-media${previewing ? " is-previewing" : ""}`}
        onPointerDown={() => videoUrl && warmVideo(videoUrl)}
        onClick={play}
        aria-label={videoUrl ? `Play the ${project.title} video` : `Open ${project.title}`}
      >
        <ProjectCover project={project} />
        <div className="pylab-slot" ref={slotRef} />
        {videoUrl && (
          <span className="pylab-play" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
          </span>
        )}
        {badge && <span className="pylab-badge">{badge}</span>}
        {previewing && (
          <span className="pylab-progress" style={{ animationDuration: `${previewSecs}s` }} aria-hidden="true" />
        )}
      </button>

      <div className="pylab-card-body">
        <h3>{project.title}</h3>
        <p>{project.paragraph}</p>
      </div>

      <div className="pylab-card-actions">
        {demo ? (
          <TryItButton project={project} label={actionLabel(demo, project.category)} />
        ) : (
          <button type="button" className="try-it-btn" onClick={play}>
            {videoUrl ? "Watch video" : "Details"}
          </button>
        )}
        {demo && (
          <button type="button" className="pylab-more" onClick={play}>
            {videoUrl ? "Video" : "Details"}
          </button>
        )}
        {project.git_url && (
          <a className="pylab-code-link" href={project.git_url} target="_blank" rel="noopener noreferrer">
            <FaGithub aria-hidden="true" /> Code
          </a>
        )}
      </div>
    </article>
  );
}
