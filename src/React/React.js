import React, { useState, useEffect } from "react";
import Section from "../Section.js";
import Footer from "../footer.js";
import { WebProjects, NativeProjects } from "./ReactCard.js";

const API_BASE_URL = process.env.REACT_APP_BACKEND_URL;

const CACHE_KEY = 'cache_react_projects';
const CACHE_TTL = 10 * 60 * 1000;

function getCached() {
  try {
    const item = localStorage.getItem(CACHE_KEY);
    if (!item) return null;
    const { data, timestamp } = JSON.parse(item);
    if (Date.now() - timestamp > CACHE_TTL) return null;
    return data;
  } catch { return null; }
}

function setCache(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {}
}

export default function ReactPage() {
  const cached = getCached();
  const [reactProjects, setReactProjects] = useState(cached?.React_Apps || []);
  const [reactNativeProjects, setReactNativeProjects] = useState(cached?.React_Native_Apps || []);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("web");

  const RString = [
    "Front End Proficiency",
    "CSS Skills",
    "Dynamic website",
    "React projects",
  ];
  const ReP =
    "Here are my React and React Native projects, including modern web applications and mobile apps with interactive features and beautiful UIs.";
  const RTitle = "My React Journey";

  useEffect(() => {
    if (!getCached()) fetchReactProjects();
  }, []);

  const fetchReactProjects = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE_URL}/data/react`);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setReactProjects(data.React_Apps || []);
      setReactNativeProjects(data.React_Native_Apps || []);
      setCache(data);
      setError(null);
    } catch (err) {
      console.error("Error fetching React projects:", err);
      setError("Failed to load projects. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="react">
        <Section Strings={RString} Title={RTitle} Paragraph={ReP} />
        <div style={{ textAlign: "center", padding: "50px" }}>
          <h3>Loading projects...</h3>
        </div>
        <Footer />
      </div>
    );
  }

  if (error) {
    return (
      <div className="react">
        <Section Strings={RString} Title={RTitle} Paragraph={ReP} />
        <div style={{ textAlign: "center", padding: "50px", color: "red" }}>
          <h3>{error}</h3>
          <button onClick={fetchReactProjects}>Retry</button>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="react">
      <Section Strings={RString} Title={RTitle} Paragraph={ReP} />

      <section className="rx" aria-label="React projects">
        <div className="rx-tabs" role="tablist">
          {[
            { key: "web", label: "Web apps", count: reactProjects.length },
            { key: "native", label: "Mobile apps", count: reactNativeProjects.length },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`rx-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="rx-panel"
              className={`rx-tab${tab === t.key ? " is-active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label} <span className="rx-count">{t.count}</span>
            </button>
          ))}
          <span className="rx-tab-mark" aria-hidden="true" style={{ transform: `translateX(${tab === "web" ? 0 : 100}%)` }} />
        </div>
        {/* keyed so switching tabs replays the panel's entrance */}
        <div className="rx-panel" id="rx-panel" role="tabpanel" aria-labelledby={`rx-tab-${tab}`} key={tab}>
          {tab === "web" ? <WebProjects data={reactProjects} /> : <NativeProjects data={reactNativeProjects} />}
        </div>
      </section>

      <Footer />
    </div>
  );
}
