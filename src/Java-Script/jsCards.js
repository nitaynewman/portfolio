import { useEffect, useRef, useState } from "react";
import { FaGithub, FaExternalLinkAlt } from "react-icons/fa";
import "./Js.css";
import { getDemo } from "../components/demo/demoUtils";

const GAME_W = 1440; // the games are laid out for a desktop window
const GAME_H = 900;

// The game page at desktop size, scaled down to fit the row, so it isn't cropped.
function ScaledFrame({ src, title }) {
  const boxRef = useRef(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const fit = () => setScale(box.clientWidth / GAME_W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="jsx-scaled" ref={boxRef}>
      <iframe
        src={src}
        title={title}
        loading="lazy"
        style={{ width: GAME_W, height: GAME_H, transform: `scale(${scale})` }}
      />
    </div>
  );
}

// What shows inside an open row: the live game when it can be embedded, else its video.
function Stage({ project }) {
  const demo = getDemo(project);
  if (demo && demo.type === "embed") {
    return <ScaledFrame src={demo.url} title={`${project.title}, playable`} />;
  }
  if (project.video) {
    return <video className="jsx-frame" src={project.video} poster={project.thumbnail || undefined} controls muted playsInline preload="none" />;
  }
  return null;
}

function Row({ project, index, open, onToggle }) {
  const id = `jsx-panel-${project.id || index}`;
  const demo = getDemo(project);
  const fullPage = (demo && demo.url) || project.url;
  return (
    <section className={`jsx-row${open ? " is-open" : ""}`}>
      <h3 className="jsx-head-wrap">
        <button type="button" className="jsx-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className="jsx-num">{String(index + 1).padStart(2, "0")}</span>
          <span className="jsx-title">{project.title}</span>
          <span className="jsx-plus" aria-hidden="true">+</span>
        </button>
      </h3>
      {/* grid rows 0fr → 1fr animates to the content's real height */}
      <div className="jsx-body" id={id} role="region" aria-hidden={!open}>
        <div className="jsx-body-inner">
          <div className="jsx-content">
            {/* mount the game only while open, so closed rows cost nothing */}
            <div className="jsx-stage">{open && <Stage project={project} />}</div>
            <div className="jsx-text">
              <p>{project.paragraph}</p>
              <div className="jsx-links">
                {project.git_url && (
                  <a href={project.git_url} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>
                    <FaGithub aria-hidden="true" /> Code
                  </a>
                )}
                {fullPage && (
                  <a href={fullPage} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>
                    <FaExternalLinkAlt aria-hidden="true" /> Open full page
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Accordion({ data }) {
  const [openIndex, setOpenIndex] = useState(0);

  if (!data || !Array.isArray(data) || data.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <p>No JavaScript projects available.</p>
      </div>
    );
  }

  return (
    <div className="jsx-list">
      {data.map((p, i) => (
        <Row
          key={p.id || i}
          project={p}
          index={i}
          open={openIndex === i}
          onToggle={() => setOpenIndex(openIndex === i ? null : i)}
        />
      ))}
    </div>
  );
}
