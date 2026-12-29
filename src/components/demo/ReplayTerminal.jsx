import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

// Plays a recorded terminal session (asciinema v2 ".cast": a JSON header line, then one
// [seconds, "o", text] event per line) in the same window the live terminal uses.
// Used for programs that can't run in a visitor's browser: ones that send email, need
// private API keys, or run on a schedule.

const COLORS = {
  30: "#4b5563", 31: "#f87171", 32: "#4ade80", 33: "#fbbf24", 34: "#60a5fa", 35: "#e879f9", 36: "#22d3ee", 37: "#e5e7eb",
  90: "#6b7280", 91: "#fca5a5", 92: "#86efac", 93: "#fde68a", 94: "#93c5fd", 95: "#f0abfc", 96: "#67e8f9", 97: "#ffffff",
};

function parseCast(text) {
  const lines = String(text || "").split("\n").filter((l) => l.trim());
  if (!lines.length) throw new Error("empty recording");
  const header = JSON.parse(lines[0]);
  const events = [];
  for (const line of lines.slice(1)) {
    const ev = JSON.parse(line);
    if (Array.isArray(ev) && ev[1] === "o") events.push([Number(ev[0]) || 0, String(ev[2] ?? "")]);
  }
  return { header, events, duration: events.length ? events[events.length - 1][0] : 0 };
}

// Turn the output so far into lines of styled pieces (SGR colours, bold, dim; \r rewrites the line).
function toLines(output) {
  const lines = [[]];
  let style = {};
  let cur = lines[0];
  // eslint-disable-next-line no-control-regex -- matching terminal escape codes is the point
  const re = /\x1b\[([0-9;]*)m|\r\n|\n|\r|[^\x1b\r\n]+|\x1b/g;
  let m;
  while ((m = re.exec(output))) {
    const tok = m[0];
    if (m[1] !== undefined) {
      for (const code of (m[1] || "0").split(";").map(Number)) {
        if (code === 0) style = {};
        else if (code === 1) style = { ...style, b: true };
        else if (code === 2) style = { ...style, d: true };
        else if (code === 3) style = { ...style, i: true };
        else if (code === 22) style = { ...style, b: false, d: false };
        else if (code === 39) style = { ...style, c: undefined };
        else if (COLORS[code]) style = { ...style, c: COLORS[code] };
      }
    } else if (tok === "\n" || tok === "\r\n") {
      cur = [];
      lines.push(cur);
    } else if (tok === "\r") {
      cur.length = 0;
    } else if (tok !== "\x1b") {
      cur.push([tok, style]);
    }
  }
  return lines;
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function ReplayTerminal({ url, title }) {
  const [cast, setCast] = useState(null);
  const [error, setError] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const bodyRef = useRef(null);
  const clock = useRef({ t: 0, at: 0 });

  useEffect(() => {
    let gone = false;
    setCast(null);
    setError("");
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then((text) => !gone && setCast(parseCast(text)))
      .catch((e) => !gone && setError(String(e.message || e)));
    return () => {
      gone = true;
    };
  }, [url]);

  // advance the clock while playing
  useEffect(() => {
    if (!cast || !playing) return undefined;
    let raf;
    clock.current = { t: time, at: performance.now() };
    const step = (now) => {
      const t = clock.current.t + ((now - clock.current.at) / 1000) * speed;
      if (t >= cast.duration) {
        setTime(cast.duration);
        setPlaying(false);
        return;
      }
      setTime(t);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `time` is read once when play starts
  }, [cast, playing, speed]);

  const output = useMemo(() => {
    if (!cast) return "";
    let s = "";
    for (const [t, text] of cast.events) {
      if (t > time) break;
      s += text;
    }
    return s;
  }, [cast, time]);
  const lines = useMemo(() => toLines(output), [output]);

  // keep the newest output in view
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  const restart = useCallback(() => {
    setTime(0);
    setPlaying(true);
  }, []);
  const seek = (e) => {
    if (!cast) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * cast.duration;
    clock.current = { t, at: performance.now() }; // the running clock continues from here
    setTime(t);
  };

  const ended = cast && time >= cast.duration;
  const label = cast?.header?.title || title || "recording";

  return (
    <div className="pyterm pyterm--replay">
      <div className="pyterm-bar">
        <span className="pyterm-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="pyterm-title">{label}</span>
        <span className="pyterm-actions">
          <button type="button" onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))} title="Playback speed">
            {speed}×
          </button>
          <button type="button" onClick={() => (ended ? restart() : setPlaying((p) => !p))}>
            {ended ? "↻ Replay" : playing ? "❚❚ Pause" : "▶ Play"}
          </button>
        </span>
      </div>
      <div className="pyterm-body" ref={bodyRef}>
        {error ? (
          <div className="pyterm-loading">Couldn't load the recording ({error}).</div>
        ) : !cast ? (
          <div className="pyterm-loading">
            <span className="pyterm-spinner" /> Loading the recording…
          </div>
        ) : (
          <pre className="pyterm-screen">
            {lines.map((line, i) => (
              <div key={i} className="replay-line">
                {line.map(([text, st], j) => (
                  <span
                    key={j}
                    style={{
                      color: st.c,
                      fontWeight: st.b ? 700 : undefined,
                      opacity: st.d ? 0.6 : undefined,
                      fontStyle: st.i ? "italic" : undefined,
                    }}
                  >
                    {text}
                  </span>
                ))}
                {i === lines.length - 1 && !ended && <span className="pyterm-cursor" />}
              </div>
            ))}
          </pre>
        )}
      </div>
      <div className="replay-bar">
        <span className="replay-badge">● Recorded run</span>
        <div
          className="replay-track"
          onClick={seek}
          role="slider"
          aria-label="Position in the recording"
          aria-valuemin={0}
          aria-valuemax={Math.round(cast?.duration || 0)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
        >
          <div className="replay-fill" style={{ width: `${cast?.duration ? (time / cast.duration) * 100 : 0}%` }} />
        </div>
        <span className="replay-time">
          {fmt(time)} / {fmt(cast?.duration || 0)}
        </span>
      </div>
    </div>
  );
}
