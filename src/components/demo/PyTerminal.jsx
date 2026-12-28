import React, { useCallback, useEffect, useRef, useState } from "react";
import { fileNameOf } from "./demoUtils";
import TurtleStage from "./TurtleStage";
import TkStage from "./TkStage";

const SW_URL = "/pyterm-sw.js?v=3"; // bump when pyterm-sw.js changes, so browsers swap it in
const WORKER_URL = "/pyterm-worker.js";
const MAX_OUTPUT = 200000;

// The service worker that answers input(). Resolves once it controls this page.
async function ensureInputChannel() {
  if (!("serviceWorker" in navigator)) return false;
  const sw = navigator.serviceWorker;
  const ours = () => !!sw.controller && sw.controller.scriptURL.endsWith(SW_URL);
  if (ours()) return true;
  await sw.register(SW_URL, { scope: "/" });
  if (ours()) return true;
  // wait for this version to take over (an older version may control the page)
  return new Promise((resolve) => {
    const done = (ok) => {
      clearTimeout(timer);
      sw.removeEventListener("controllerchange", check);
      resolve(ok);
    };
    const check = () => ours() && done(true);
    const timer = setTimeout(() => done(ours()), 8000);
    sw.addEventListener("controllerchange", check);
  });
}

// Apply terminal text to the screen buffer: clear-screen codes, \r overwrites, colours stripped.
function applyText(screen, text) {
  let out = screen;
  const clearAt = Math.max(text.lastIndexOf("\x1b[2J"), text.lastIndexOf("\x1bc"));
  if (clearAt !== -1) {
    out = "";
    // eslint-disable-next-line no-control-regex
    text = text.slice(clearAt).replace(/^\x1b(\[2J|c)/, "");
  }
  // eslint-disable-next-line no-control-regex
  text = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
  for (const part of text.split(/(\r\n|\r|\n)/)) {
    if (part === "\r") out = out.slice(0, out.lastIndexOf("\n") + 1);
    else if (part === "\r\n") out += "\n";
    else out += part;
  }
  return out.length > MAX_OUTPUT ? out.slice(out.length - MAX_OUTPUT) : out;
}

export default function PyTerminal({ files, autoStart = true }) {
  const [screen, setScreen] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | loading | running | done | failed
  const [statusText, setStatusText] = useState("");
  const [inputId, setInputId] = useState(null);
  const [value, setValue] = useState("");
  // turtle graphics: what to draw, images it uses, and a pending textinput()/numinput()
  const [scene, setScene] = useState(null);
  const [images, setImages] = useState({});
  const [dialog, setDialog] = useState(null);
  // tkinter windows: the window tree to draw
  const [tk, setTk] = useState(null);
  const tkRef = useRef(null);
  const sessionRef = useRef("");
  const sceneRef = useRef(null);
  const workerRef = useRef(null);
  const screenRef = useRef("");
  const flushRef = useRef(0);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const historyRef = useRef({ items: [], pos: 0 });

  const write = useCallback((text, kind) => {
    screenRef.current = applyText(screenRef.current, kind === "sys" ? `\n${text}\n` : text);
    if (!flushRef.current) {
      flushRef.current = requestAnimationFrame(() => {
        flushRef.current = 0;
        setScreen(screenRef.current);
      });
    }
  }, []);

  const postToSw = (msg) => {
    const controller = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (controller) controller.postMessage(msg);
  };

  const stop = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (sessionRef.current) postToSw({ type: "pyterm-end", session: sessionRef.current });
    setInputId(null);
    setDialog(null);
  }, []);

  const start = useCallback(async () => {
    stop();
    screenRef.current = "";
    setScreen("");
    setValue("");
    setScene(null);
    setTk(null);
    setImages({});
    setDialog(null);
    const session = Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionRef.current = session;
    setPhase("loading");
    setStatusText("Preparing the terminal…");

    let canType = false;
    try {
      canType = await ensureInputChannel();
    } catch (_) {
      canType = false;
    }
    // a newer start (Restart, or React running effects twice) replaced this one while it waited:
    // starting a second Python here would share the session and take half the clicks
    if (sessionRef.current !== session) return;
    if (!canType) {
      write("[Typing isn't available in this browser tab. Reload the page to enable it.]", "sys");
    }

    const worker = new Worker(WORKER_URL);
    workerRef.current = worker;
    worker.onmessage = (e) => {
      if (workerRef.current !== worker) return;
      const msg = e.data || {};
      switch (msg.type) {
        case "status":
          setStatusText(msg.text);
          break;
        case "running":
          setPhase("running");
          setStatusText("");
          break;
        case "out":
        case "err":
          write(msg.text, msg.type);
          break;
        case "input":
          setInputId(msg.id);
          break;
        case "input-closed":
          setInputId(null);
          break;
        case "turtle":
          if (msg.kind === "scene") {
            // draw at most once per frame however fast the program renders
            sceneRef.current = msg.data;
            requestAnimationFrame(() => {
              if (sceneRef.current) {
                setScene(JSON.parse(sceneRef.current));
                sceneRef.current = null;
              }
            });
          } else if (msg.kind === "tk") {
            tkRef.current = msg.data;
            requestAnimationFrame(() => {
              if (tkRef.current) {
                setTk(JSON.parse(tkRef.current));
                tkRef.current = null;
              }
            });
          } else if (msg.kind === "clipboard") {
            try {
              const { text } = JSON.parse(msg.data);
              if (navigator.clipboard && document.hasFocus()) navigator.clipboard.writeText(text).catch(() => {});
            } catch (_) {
              /* clipboard is optional */
            }
          } else if (msg.kind === "image") {
            const { name, url } = JSON.parse(msg.data);
            const img = new Image();
            img.onload = () => setImages((prev) => ({ ...prev, [name]: img }));
            img.src = url;
          }
          break;
        case "dialog":
          setDialog({ id: msg.id, spec: msg.spec });
          break;
        case "exit":
          setPhase("done");
          setInputId(null);
          write("[Program finished]", "sys");
          worker.terminate();
          workerRef.current = null;
          break;
        case "fail":
          setPhase("failed");
          setInputId(null);
          write(`[Couldn't run the program: ${msg.text}]`, "sys");
          break;
        default:
      }
    };
    worker.onerror = (e) => {
      setPhase("failed");
      write(`[The terminal stopped: ${e.message || "unknown error"}]`, "sys");
    };
    worker.postMessage({ type: "run", files, session });
  }, [files, stop, write]);

  useEffect(() => {
    if (autoStart) start();
    return () => {
      stop();
      cancelAnimationFrame(flushRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [screen, inputId]);

  useEffect(() => {
    if (inputId && inputRef.current) inputRef.current.focus({ preventScroll: true });
  }, [inputId]);

  const send = (e) => {
    e.preventDefault();
    if (!inputId) return;
    const controller = navigator.serviceWorker && navigator.serviceWorker.controller;
    write(value + "\n");
    if (value.trim()) {
      historyRef.current.items.push(value);
      historyRef.current.pos = historyRef.current.items.length;
    }
    if (controller) controller.postMessage({ type: "pyterm-input", id: inputId, value });
    setInputId(null);
    setValue("");
  };

  const onKeyDown = (e) => {
    const h = historyRef.current;
    if (e.key === "ArrowUp" && h.items.length) {
      e.preventDefault();
      h.pos = Math.max(0, h.pos - 1);
      setValue(h.items[h.pos]);
    } else if (e.key === "ArrowDown" && h.items.length) {
      e.preventDefault();
      h.pos = Math.min(h.items.length, h.pos + 1);
      setValue(h.items[h.pos] || "");
    } else if (e.key === "c" && e.ctrlKey && !window.getSelection().toString()) {
      e.preventDefault();
      stop();
      setPhase("done");
      write("^C\n[Stopped]", "sys");
    }
  };

  const sendEvent = useCallback((event) => {
    postToSw({ type: "pyterm-event", session: sessionRef.current, event });
  }, []);

  const answerDialog = (v) => {
    if (!dialog) return;
    postToSw({ type: "pyterm-input", id: dialog.id, value: JSON.stringify({ v }) });
    setDialog(null);
  };

  const entry = fileNameOf(files.find((f) => /\.py$/i.test(fileNameOf(f))) || files[0]);
  const live = phase === "loading" || phase === "running";
  // a tkinter program's windows (or a message box it shows before any window)
  const tkTree = tk || (dialog && !scene ? { wins: [] } : null);
  const graphics = !!(scene || (tkTree && (tkTree.wins.length || dialog)));

  return (
    <div
      className={`pyterm${graphics ? " pyterm--turtle" : ""}`}
      onClick={() => !graphics && inputRef.current && inputRef.current.focus({ preventScroll: true })}
    >
      <div className="pyterm-bar">
        <span className="pyterm-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="pyterm-title">python3 {entry}</span>
        <span className="pyterm-actions">
          {live ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stop();
                setPhase("done");
                write("[Stopped]", "sys");
              }}
            >
              ■ Stop
            </button>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              start();
            }}
          >
            ↻ {phase === "idle" ? "Run" : "Restart"}
          </button>
        </span>
      </div>
      {scene && (
        <TurtleStage scene={scene} images={images} onEvent={sendEvent} dialog={dialog} onAnswer={answerDialog} />
      )}
      {!scene && graphics && (
        <TkStage tree={tkTree} images={images} onEvent={sendEvent} dialog={dialog} onAnswer={answerDialog} />
      )}
      <div className="pyterm-body" ref={bodyRef} onClick={() => inputRef.current && inputRef.current.focus({ preventScroll: true })}>
        {phase === "loading" && (
          <div className="pyterm-loading">
            <span className="pyterm-spinner" /> {statusText}
            <small>Python runs right here in your browser, so the first start takes a few seconds.</small>
          </div>
        )}
        <pre className="pyterm-screen">
          {screen}
          {inputId ? (
            <form className="pyterm-inline" onSubmit={send}>
              <input
                ref={inputRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={onKeyDown}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                aria-label="Program input"
              />
            </form>
          ) : (
            live && phase === "running" && <span className="pyterm-cursor" />
          )}
        </pre>
      </div>
    </div>
  );
}
