import React, { useEffect, useState } from 'react';
import Navbar from './navbar';
import { Link } from 'react-router-dom/cjs/react-router-dom.min';
import HexBackground from './HexBackground';

const ROLE_EVERY_MS = 2500;

export default function Section({ Strings, Title, Paragraph }) {
  const [role, setRole] = useState(0);

  useEffect(() => {
    setRole(0);
    if (!Strings || Strings.length < 2) return undefined;
    const id = setInterval(() => setRole((r) => (r + 1) % Strings.length), ROLE_EVERY_MS);
    return () => clearInterval(id);
  }, [Strings]);

  const words = String(Title || '').split(' ');

  return (
    <section className="home">
      <HexBackground />
      <Navbar />
      <div className="home-content">
        <h1 aria-label={Title}>
          {words.map((w, i) => (
            <span className="rise-mask" key={`${w}-${i}`} aria-hidden="true">
              <span className="rise-word" style={{ '--d': `${i * 60}ms` }}>{w}</span>
            </span>
          ))}
        </h1>
        {Strings && Strings.length > 0 && (
          <h3 className="home-role" aria-label={Strings.join(', ')}>
            {/* keyed so each new role replays the flip-in */}
            <span className="home-role-text" key={role} aria-hidden="true">{Strings[role]}</span>
          </h3>
        )}
        <p className="rise-block" style={{ '--d': `${words.length * 60 + 80}ms` }}>{Paragraph}</p>
        <div className="btn-box rise-block" style={{ '--d': `${words.length * 60 + 160}ms` }}>
          <Link className="LInk" to="/#resume">Information</Link>
          <Link to="/contact" className="LInk">
            Let's Talk
          </Link>
        </div>
      </div>
      <div className="home-sci">
        <Link to="/contact" aria-label="Contact">
          <i className="bx bxl-gmail"></i>
        </Link>
        <a href="https://github.com/nitaynewman?tab=repositories" aria-label="GitHub">
          <i className="bx bxl-github"></i>
        </a>
        <a href="https://www.linkedin.com/in/nitay-newman-6a109a331/" aria-label="LinkedIn">
          <i className="bx bxl-linkedin"></i>
        </a>
      </div>
    </section>
  );
}
