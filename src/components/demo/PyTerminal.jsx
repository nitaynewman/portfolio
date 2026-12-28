import React, { useCallback, useEffect, useRef, useState } from "react";
import { fileNameOf } from "./demoUtils";

const SW_URL = "/pyterm-sw.js";
const WORKER_URL = "/pyterm-worker.js";
const MAX_OUTPUT = 200000;

// The service worker that answers input(). Resolves once it controls this page.
async function ensureInputChannel() {
  if (!("serviceWorker" in navigator)) return false;
  const sw = navigator.serviceWorker;
  if (sw.controller && sw.controller.scriptURL.endsWith(SW_URL)) return true;
  await sw.register(SW_URL, { scope: "/" });
  if (sw.controller) return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 8000);
    sw.addEventListener(
      "controllerchange",
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      { once: true }
    );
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

  const stop = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setInputId(null);
  }, []);

  const start = useCallback(async () => {
    stop();
    screenRef.current = "";
    setScreen("");
    setValue("");
    setPhase("loading");
    setStatusText("Preparing the terminal…");

    let canType = false;
    try {
      canType = await ensureInputChannel();
    } catch (_) {
      canType = false;
    }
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
    worker.postMessage({ type: "run", files });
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

  const entry = fileNameOf(files[0]);
  const live = phase === "loading" || phase === "running";

  return (
    <div className="pyterm" onClick={() => inputRef.current && inputRef.current.focus({ preventScroll: true })}>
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
      <div className="pyterm-body" ref={bodyRef}>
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
