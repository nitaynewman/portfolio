import React, { useState, useEffect, useRef, useCallback } from "react";
import "./React.css";
import "../App.css";
import {
  VerticalTimeline,
  VerticalTimelineElement,
} from "react-vertical-timeline-component";
import ReactPlayer from "react-player";
import { FaGithub, FaGooglePlay, FaApple, FaExternalLinkAlt } from "react-icons/fa";
import { TryItButton } from "../components/demo/DemoModal";

// React Native cards: cyan -> violet, matching the site's navy + cyan palette
export const NATIVE_GRADIENT = "linear-gradient(135deg, #00abf0 0%, #7b5cf0 100%)";

function NativeLinks({ project, googlePlay, appStore }) {
  const links = [
    project.git_url && { href: project.git_url, label: "GitHub Code", Icon: FaGithub, cls: "rn-link--code" },
    googlePlay && { href: googlePlay, label: "Google Play", Icon: FaGooglePlay, cls: "rn-link--store" },
    appStore && { href: appStore, label: "App Store", Icon: FaApple, cls: "rn-link--store" },
    project.url && { href: project.url, label: "Go To", Icon: FaExternalLinkAlt, cls: "rn-link--code" },
  ].filter(Boolean);
  if (!links.length) return null;
  return (
    <div className="rn-links">
      {links.map(({ href, label, Icon, cls }) => (
        <a key={label} className={`rn-link ${cls}`} href={href} target="_blank" rel="noopener noreferrer">
          <Icon className="rn-link-icon" />
          <span>{label}</span>
        </a>
      ))}
    </div>
  );
}

// ── 3-D Spinning Carousel ────────────────────────────────────────────────────

function NativeCarousel({ images, title, description, onClose }) {
  const validImages = images.filter(Boolean);
  const count = validImages.length;
  const anglePerItem = count > 0 ? 360 / count : 0;
  const radius = count === 1 ? 0 : count === 2 ? 180 : 260;

  const [displayIndex, setDisplayIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const ringRef = useRef(null);
  const ringAngleRef = useRef(0);
  const isDragging = useRef(false);
  const dragStartX = useRef(0);

  const setAngle = (deg, animate) => {
    if (!ringRef.current) return;
    ringRef.current.style.transition = animate
      ? "transform 0.75s cubic-bezier(0.25, 0.46, 0.45, 0.94)"
      : "none";
    ringRef.current.style.transform = `rotateY(${deg}deg)`;
  };

  const goTo = useCallback(
    (idx) => {
      const n = ((idx % count) + count) % count;
      activeIndexRef.current = n;
      setDisplayIndex(n);
      const angle = -n * anglePerItem;
      ringAngleRef.current = angle;
      setAngle(angle, true);
    },
    [count, anglePerItem]
  );

  const goNext = useCallback(() => goTo(activeIndexRef.current + 1), [goTo]);
  const goPrev = useCallback(() => goTo(activeIndexRef.current - 1), [goTo]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [goNext, goPrev, onClose]);

  const onDragStart = (clientX) => {
    isDragging.current = true;
    dragStartX.current = clientX;
    if (ringRef.current) ringRef.current.style.transition = "none";
  };

  const onDragMove = (clientX) => {
    if (!isDragging.current || !ringRef.current) return;
    const delta = (clientX - dragStartX.current) * 0.35;
    ringRef.current.style.transform = `rotateY(${ringAngleRef.current + delta}deg)`;
  };

  const onDragEnd = (clientX) => {
    if (!isDragging.current) return;
    isDragging.current = false;
    const delta = (clientX - dragStartX.current) * 0.35;
    if (delta < -(anglePerItem / 3)) goNext();
    else if (delta > anglePerItem / 3) goPrev();
    else setAngle(ringAngleRef.current, true);
  };

  if (!count) return null;

  return (
    <div className="rn-overlay" onClick={onClose}>
      <div className="rn-modal" onClick={(e) => e.stopPropagation()}>
        <button className="rn-close" onClick={onClose}>✕</button>
        <p className="rn-modal-title">{title}</p>

        <div className="rn-carousel-wrapper">
          <div
            className="rn-scene"
            onMouseDown={(e) => onDragStart(e.clientX)}
            onMouseMove={(e) => onDragMove(e.clientX)}
            onMouseUp={(e) => onDragEnd(e.clientX)}
            onMouseLeave={(e) => onDragEnd(e.clientX)}
            onTouchStart={(e) => onDragStart(e.touches[0].clientX)}
            onTouchMove={(e) => { e.preventDefault(); onDragMove(e.touches[0].clientX); }}
            onTouchEnd={(e) => onDragEnd(e.changedTouches[0].clientX)}
          >
            <div ref={ringRef} className="rn-ring">
              {validImages.map((img, i) => (
                <div
                  key={i}
                  className="rn-item"
                  style={{
                    transform: `rotateY(${i * anglePerItem}deg) translateZ(${radius}px)`,
                  }}
                >
                  <img src={img} alt={`${title} ${i + 1}`} draggable={false} />
                </div>
              ))}
            </div>
          </div>

          {count > 1 && (
            <>
              <button className="rn-arrow rn-arrow--left" onClick={goPrev}>‹</button>
              <button className="rn-arrow rn-arrow--right" onClick={goNext}>›</button>
            </>
          )}
        </div>

        {count > 1 && (
          <div className="rn-dots">
            {validImages.map((_, i) => (
              <button
                key={i}
                className={`rn-dot${i === displayIndex ? " rn-dot--active" : ""}`}
                onClick={() => goTo(i)}
              />
            ))}
          </div>
        )}

        {description && <p className="rn-modal-desc">{description}</p>}
      </div>
    </div>
  );
}

// ── Native project card (needs own state for carousel open/close) ─────────────

function NativeProjectItem({ project, accentColor, backgroundColor }) {
  const [carouselOpen, setCarouselOpen] = useState(false);
  let validImages = [];
  let iconUrl = null;
  let googlePlay = "";
  let appStore = "";
  try {
    const raw = project.video;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        validImages = parsed.filter(Boolean);
      } else if (parsed && typeof parsed === "object") {
        validImages = (parsed.images || []).filter(Boolean);
        iconUrl = parsed.icon || null;
        googlePlay = parsed.google_play || "";
        appStore = parsed.app_store || "";
      }
    }
  } catch (_) {}

  const hasImages = validImages.length > 0;

  return (
    <VerticalTimelineElement
      key={project.id}
      className="vertical-timeline-element--education native-project"
      visible={false}
      iconStyle={{
        backgroundColor,
        boxShadow: `0 0 0 4px ${accentColor}, inset 0 2px 0 rgba(0,0,0,.08), 0 3px 0 4px rgba(0,0,0,.05)`,
      }}
      contentStyle={{
        border: `2px solid ${accentColor}`,
        boxShadow: `0 3px 0 ${accentColor}`,
        padding: "1em",
      }}
      contentArrowStyle={{ borderRight: `7px solid ${accentColor}` }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
        {iconUrl
          ? <img src={iconUrl} alt="app icon" className="rn-app-icon" />
          : <span style={{ fontSize: "2rem" }}>📱</span>
        }
        <h3 style={{ fontSize: "3rem", margin: 0 }}>{project.title}</h3>
      </div>

      <span
        style={{
          display: "inline-block",
          background: NATIVE_GRADIENT,
          color: "#fff",
          padding: "4px 12px",
          borderRadius: "4px",
          fontSize: "14px",
          fontWeight: "bold",
          marginBottom: "14px",
        }}
      >
        React Native
      </span>

      {hasImages ? (
        <div className="rn-card-image-wrap" onClick={() => setCarouselOpen(true)}>
          <img src={validImages[0]} alt={project.title} className="rn-card-image" draggable={false} />
          <div className="rn-card-hint">Tap to see all screenshots</div>
        </div>
      ) : (
        <p style={{ fontSize: "16px" }}>{project.paragraph}</p>
      )}

      <NativeLinks project={project} googlePlay={googlePlay} appStore={appStore} />
      <div style={{ marginTop: "12px" }}>
        <TryItButton project={project} />
      </div>

      {carouselOpen && (
        <NativeCarousel
          images={validImages}
          title={project.title}
          description={project.paragraph}
          onClose={() => setCarouselOpen(false)}
        />
      )}
    </VerticalTimelineElement>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export default function ReactCard({ data, type = "web" }) {
  if (!data || !Array.isArray(data) || data.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <p>No {type === "native" ? "React Native" : "React"} projects available.</p>
      </div>
    );
  }

  const isNative = type === "native";
  const accentColor = "#00abf0";
  const backgroundColor = "#081b29";

  if (isNative) {
    return (
      <div>
        <VerticalTimeline lineColor={accentColor}>
          {data.map((project) => (
            <NativeProjectItem
              key={project.id}
              project={project}
              accentColor={accentColor}
              backgroundColor={backgroundColor}
            />
          ))}
        </VerticalTimeline>
      </div>
    );
  }

  return (
    <div>
      <VerticalTimeline lineColor={accentColor}>
        {data.map((project) => {
          const videoUrl = project.video || "";
          return (
            <VerticalTimelineElement
              key={project.id}
              className="vertical-timeline-element--education"
              visible={false}
              iconStyle={{
                backgroundColor,
                boxShadow: `0 0 0 4px ${accentColor}, inset 0 2px 0 rgba(0,0,0,.08), 0 3px 0 4px rgba(0,0,0,.05)`,
              }}
              contentStyle={{
                border: `2px solid ${accentColor}`,
                boxShadow: `0 3px 0 ${accentColor}`,
              }}
              contentArrowStyle={{ borderRight: `7px solid ${accentColor}` }}
            >
              <h3 style={{ fontSize: "3rem", margin: 0, marginBottom: "10px" }}>{project.title}</h3>
              <p style={{ fontSize: "16px" }}>{project.paragraph}</p>

              {project.git_url && (
                <button className="BTNN" style={{ background: accentColor, borderColor: accentColor }}>
                  <a className="LINK" href={project.git_url} target="_blank" rel="noopener noreferrer">
                    GitHub Code
                  </a>
                </button>
              )}

              {project.url && (
                <button className="BTNN" style={{ background: accentColor, borderColor: accentColor }}>
                  <a href={project.url} className="LINK">Go To</a>
                </button>
              )}

              <div style={{ margin: "14px 0 0" }}>
                <TryItButton project={project} />
              </div>

              {videoUrl && (
                <ReactPlayer
                  className="video"
                  url={videoUrl}
                  width="90%"
                  height="200px"
                  style={{ margin: "20px" }}
                  controls={false}
                  loop
                  playing
                  muted
                  config={project.thumbnail ? { file: { attributes: { poster: project.thumbnail } } } : undefined}
                />
              )}
            </VerticalTimelineElement>
          );
        })}
      </VerticalTimeline>
    </div>
  );
}
