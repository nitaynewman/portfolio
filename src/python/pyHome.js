import React, { useCallback, useEffect, useMemo, useState } from "react";
import Section from "../Section.js";
import Footer from "../footer.js";
import Spinner from "../components/Spinner";
import ProjectCard from "./ProjectCard";
import Theater from "./Theater";
import { getDemo } from "../components/demo/demoUtils";
import "./pyLab.css";

const API_BASE_URL = process.env.REACT_APP_BACKEND_URL;

const PY_CACHE_KEY = "cache_python_all";
const PY_CACHE_TTL = 10 * 60 * 1000;

// Known categories first, in this order; any other category follows.
const CATEGORY_ORDER = [
  "AI",
  "API",
  "Automations and Selenium",
  "Flask",
  "webscraping",
  "Tkinter GUI",
  "Games",
  "Microservices",
];

const PYstring = [
  "API",
  "Automations and Selenium",
  "Microservices",
  "AI Integration",
  "FastApi and Flask",
  "SQL, Postgres, Elastic, MongoDB, S3 Integration",
];
const PyP =
  "Here you can see all my journey in Python. This includes API calls, automations, backend projects, Games, GUI apps, and more.";
const PyTitle = "My Python Journey";

function getPyCache() {
  try {
    const item = localStorage.getItem(PY_CACHE_KEY);
    if (!item) return null;
    const { data, timestamp } = JSON.parse(item);
    if (Date.now() - timestamp > PY_CACHE_TTL) return null;
    return data;
  } catch {
    return null;
  }
}

function setPyCache(data) {
  try {
    localStorage.setItem(PY_CACHE_KEY, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {}
}

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function Python() {
  const [grouped, setGrouped] = useState(() => getPyCache());
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  // the project playing in the theater, and where its card was (for the zoom animation)
  const [playing, setPlaying] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/data/python`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setGrouped(data);
      setPyCache(data);
    } catch (err) {
      console.error("Error fetching Python projects:", err);
      setError("Couldn't load the projects. Please try again.");
    }
  }, []);

  useEffect(() => {
    if (!getPyCache()) load();
  }, [load]);

  const categories = useMemo(() => {
    if (!grouped) return [];
    const names = Object.keys(grouped).filter((c) => grouped[c]?.length);
    return names.sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a);
      const ib = CATEGORY_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
  }, [grouped]);

  // every project once, tagged with its category, in category order
  const allProjects = useMemo(
    () => categories.flatMap((c) => grouped[c].map((p) => ({ ...p, category: p.type || c }))),
    [categories, grouped]
  );

  const visible = useMemo(
    () => (filter === "all" ? allProjects : allProjects.filter((p) => slug(p.category) === filter)),
    [allProjects, filter]
  );

  const runnable = allProjects.filter((p) => getDemo(p)).length;

  const openTheater = (project, rect) => setPlaying({ id: project.id, rect });
  const playingIndex = playing ? visible.findIndex((p) => p.id === playing.id) : -1;

  return (
    <div className="python pylab-page">
      <Section Strings={PYstring} Title={PyTitle} Paragraph={PyP} />

      <section className="pylab" aria-label="Python projects">
        <div className="pylab-prompt">
          <span className="pylab-prompt-user">nitay@portfolio</span>
          <span className="pylab-prompt-sep">:</span>
          <span className="pylab-prompt-path">~/python</span>
          <span className="pylab-prompt-sep">$ </span>
          <span className="pylab-prompt-cmd">
            ls projects{filter !== "all" ? ` --category=${filter}` : ""}
          </span>
          <span className="pylab-prompt-caret" />
        </div>

        {grouped && (
          <p className="pylab-stats">
            <b>{allProjects.length}</b> projects · <b>{categories.length}</b> categories
            {runnable > 0 && (
              <>
                {" "}
                · <b>{runnable}</b> you can try right here
              </>
            )}
          </p>
        )}

        {grouped && (
          <div className="pylab-filters" role="tablist">
            {[{ key: "all", label: "all", count: allProjects.length }]
              .concat(categories.map((c) => ({ key: slug(c), label: c, count: grouped[c].length })))
              .map(({ key, label, count }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`pylab-filter${filter === key ? " is-active" : ""}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                  <span className="pylab-filter-count">{count}</span>
                </button>
              ))}
          </div>
        )}

        {error && (
          <div className="pylab-error">
            <p>{error}</p>
            <button type="button" onClick={load}>
              Retry
            </button>
          </div>
        )}

        {!grouped && !error && (
          <div className="pylab-loading">
            <Spinner />
            <p>Loading projects…</p>
          </div>
        )}

        {grouped && (
          <div className="pylab-grid" key={filter}>
            {visible.map((project, i) => (
              <ProjectCard key={project.id} project={project} index={i} onPlay={openTheater} />
            ))}
          </div>
        )}
      </section>

      {playing && playingIndex !== -1 && (
        <Theater
          projects={visible}
          index={playingIndex}
          originRect={playing.rect}
          onNavigate={(i) => setPlaying({ id: visible[i].id, rect: null })}
          onClose={() => setPlaying(null)}
        />
      )}

      <Footer />
    </div>
  );
}
