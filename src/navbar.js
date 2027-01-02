import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { Link, useLocation } from 'react-router-dom';

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/Python', label: 'Python' },
  { to: '/React', label: 'React' },
  { to: '/Js', label: 'JavaScript' },
  { to: '/Security', label: 'Security' },
  { to: '/contact', label: 'Contact' },
];

let lastMark = null;

export default function Navbar() {
  const { pathname } = useLocation();
  const navRef = useRef(null);
  // start where the marker was on the previous page, so it slides over to this one
  const [mark, setMark] = useState(lastMark);
  const active = LINKS.findIndex((l) => l.to.toLowerCase() === pathname.toLowerCase());

  // the marker sits under the active link; measured so it follows font and layout changes
  const measure = useCallback(() => {
    const el = navRef.current && navRef.current.querySelector('a.active');
    lastMark = el ? { x: el.offsetLeft, w: el.offsetWidth } : null;
    setMark(lastMark);
  }, []);

  useEffect(() => {
    // after the first paint, so the move from the old spot is animated
    let alive = true;
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => alive && measure());
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [measure, active]);

  return (
    <header className="Header">
      <Link to="/" className="logo">Nitay Newman<span className="logo-dot">.</span></Link>
      <nav className="navbar" ref={navRef} aria-label="Main">
        {LINKS.map((l, i) => (
          <Link key={l.to} to={l.to} className={i === active ? 'active' : undefined} aria-current={i === active ? 'page' : undefined}>
            {l.label}
          </Link>
        ))}
        {mark && (
          <span className="nav-mark" aria-hidden="true" style={{ width: mark.w, transform: `translateX(${mark.x}px)` }} />
        )}
      </nav>
    </header>
  );
}
