import React, { useState, useEffect, useRef } from 'react';
import Section from '../Section.js';
import Footer from '../footer.js';
import '../Home/About.css';
import './Security.css';

const API_BASE_URL = process.env.REACT_APP_BACKEND_URL;

const SEC_STRINGS = [
  'Secure Coding (OWASP)',
  'CCNA-Level Networking',
  'DevSecOps Engineering',
  'Security Automation',
  'Infrastructure Hardening',
];
const SEC_TITLE = 'Security & Infrastructure';
const SEC_PARAGRAPH =
  'Hands-on experience in secure development, network infrastructure, and cybersecurity — backed by 650 hours of CCNA-level training and a dedicated Secure Development course.';

const CATEGORY_ORDER = [
  'Networking',
  'Cloud Infrastructure',
  'Windows & AD',
  'Linux',
  'Automation',
  'Secure Development',
];

const clean = (t) => String(t || "").replace(/\s+/g, " ").trim();
const firstSentence = (t) => {
  const m = clean(t).match(/^.*?[.!?](\s|$)/);
  return m ? m[0].trim() : clean(t);
};

// A project card that opens in place to show the whole write-up.
function SecurityProject({ project, category, open, onToggle }) {
  const tags = project.tags ? project.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const id = `sec-more-${project.id}`;
  return (
    <article className={`sec-item${open ? " is-open" : ""}`}>
      <button type="button" className="sec-item-head" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        {project.image && <img src={project.image} alt="" className="sec-item-thumb" loading="lazy" />}
        <span className="sec-item-text">
          <span className="sec-item-cat">{category}</span>
          <span className="sec-item-title">{project.title}</span>
          <span className="sec-item-summary">{firstSentence(project.paragraph)}</span>
          {tags.length > 0 && (
            <span className="sec-item-tags">
              {tags.map((t) => (
                <span key={t} className="sec-tag">{t}</span>
              ))}
            </span>
          )}
        </span>
        <span className="sec-item-plus" aria-hidden="true">+</span>
      </button>
      <div className="sec-item-body" id={id} role="region" aria-hidden={!open}>
        <div className="sec-item-body-inner">
          <div className="sec-item-more">
            <p>{clean(project.paragraph)}</p>
            {project.image && open && (
              <a href={project.image} target="_blank" rel="noopener noreferrer" className="sec-item-figure">
                <img src={project.image} alt={`${project.title} diagram`} loading="lazy" />
              </a>
            )}
            {project.link && (
              <a href={project.link} target="_blank" rel="noopener noreferrer" className="sec-item-link" tabIndex={open ? 0 : -1}>
                View project ↗
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

// Hours drawn to scale; the bars fill once when they scroll into view.
const TRAINING = [
  {
    title: "Cyber Security Specialist",
    org: "ITQ IT Experts",
    date: "Apr – Aug 2026",
    hours: 650,
    diploma: "cyber-security",
    topics: [
      "Cisco networking infrastructure & device security hardening",
      "Windows Server & Active Directory configuration",
      "Linux Essentials & practical administration",
      "FortiGate NGFW deployment & configuration",
      "Firewall technologies & enterprise network security",
    ],
  },
  {
    title: "Secure Development",
    org: "John Bryce College, Tel Aviv",
    date: "Apr 2024",
    hours: 45,
    diploma: "secure-development",
    topics: [
      "OWASP Proactive Controls & secure coding lifecycle",
      "Input validation, output sanitization, secure error handling",
      "Cryptography fundamentals: symmetric/asymmetric, hashing, PKI",
      "Identity & access management: JWT, OAuth 2.0, OIDC",
    ],
  },
];
const MAX_HOURS = Math.max(...TRAINING.map((t) => t.hours));

function Training() {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return setShown(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setShown(true), io.disconnect()), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section className="sec-training" ref={ref}>
      <h2 className="sec-h2">Training</h2>
      {TRAINING.map((t, i) => (
        <div className="sec-course" key={t.title}>
          <div className="sec-course-name">
            <strong>{t.title}</strong>
            <span>{t.org} · {t.date}</span>
          </div>
          <div className="sec-bar" aria-hidden="true">
            <span
              className={`sec-bar-fill${shown ? " is-shown" : ""}`}
              style={{ width: `${(t.hours / MAX_HOURS) * 100}%`, transitionDelay: `${i * 150}ms` }}
            />
          </div>
          <span className="sec-course-hours">{t.hours} h</span>
          <a className="sec-course-cert" href={`${API_BASE_URL}/data/diploma/${t.diploma}`} target="_blank" rel="noopener noreferrer">
            Certificate ↗
          </a>
          <ul className="sec-course-topics">
            {t.topics.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default function Security() {
  const [projects, setProjects] = useState({});
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE_URL}/data/security`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => setProjects(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const orderedCategories = [
    ...CATEGORY_ORDER.filter((c) => projects[c]?.length > 0),
    ...Object.keys(projects).filter(
      (c) => !CATEGORY_ORDER.includes(c) && projects[c]?.length > 0
    ),
  ];

  return (
    <div className="python">
      <Section Strings={SEC_STRINGS} Title={SEC_TITLE} Paragraph={SEC_PARAGRAPH} />

      {!loading && orderedCategories.length > 0 && (
        <section className="sec-projects" aria-label="Security projects">
          <h2 className="sec-h2">Projects</h2>
          <div className="sec-list">
            {orderedCategories.flatMap((category) =>
              projects[category].map((project) => (
                <SecurityProject
                  key={project.id}
                  project={project}
                  category={category}
                  open={openId === project.id}
                  onToggle={() => setOpenId(openId === project.id ? null : project.id)}
                />
              ))
            )}
          </div>
        </section>
      )}

      <Training />

      <div className="about-container">
        <section className="about-section experience-section">
          <h2 className="section-title">Security-Relevant Experience</h2>
          <div className="timeline">
            <div className="timeline-item">
              <div className="timeline-marker"></div>
              <div className="timeline-content">
                <div className="timeline-header">
                  <h3>Full Stack Developer</h3>
                  <span className="timeline-date">May 2025 – Present</span>
                </div>
                <h4 className="company-name">Mothershipcorp – Remote</h4>
                <ul className="experience-list">
                  <li>Applied OWASP-aligned secure coding practices across all full-stack development work.</li>
                  <li>Implemented secure authentication, input validation, and hardened inter-service communication in RESTful APIs.</li>
                  <li>Deployed AWS S3 with access-controlled configuration for file storage.</li>
                  <li>Built enterprise automation workflows (n8n) for DevOps processes.</li>
                </ul>
              </div>
            </div>
            <div className="timeline-item">
              <div className="timeline-marker"></div>
              <div className="timeline-content">
                <div className="timeline-header">
                  <h3>Full Stack Developer</h3>
                  <span className="timeline-date">Feb 2022 – Oct 2024</span>
                </div>
                <h4 className="company-name">IDF, 8200 Unit</h4>
                <ul className="experience-list">
                  <li>Worked in a security-cleared, high-assurance development environment within the IDF's 8200 intelligence unit.</li>
                  <li>Security requirements were embedded throughout the entire development lifecycle.</li>
                  <li>Delivered automation tools, internal tooling, and full-stack applications with strict security constraints.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </div>

      <Footer />
    </div>
  );
}
