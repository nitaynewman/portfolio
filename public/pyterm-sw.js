/*
 * Keyboard input for the in-browser Python terminal.
 *
 * Python runs in a Web Worker, and input() there must block until the visitor
 * types a line. The worker makes a synchronous request to /__pyterm__/read?id=…,
 * this service worker holds that request open, and the page posts the typed line
 * here, which answers it. Every other request passes through untouched.
 *
 * Turtle graphics and tkinter windows also use /__pyterm__/tick?session=…&ms=…: it
 * waits up to ms (a sleep that doesn't spin the CPU) and returns the key presses,
 * clicks and typing the page queued for that run. It answers as soon as an event
 * arrives, so a click reaches the program right away.
 */
const waiting = new Map(); // id -> respond(value)
const early = new Map();   // id -> value that arrived before the request
const MAX_WAIT_MS = 4 * 60 * 1000; // browsers stop a service worker event after ~5 min
const events = new Map(); // session -> [event, ...]
const MAX_EVENTS = 200;
const HEADERS = { "Cache-Control": "no-store", "X-Pyterm": "1" };
const ticking = new Map(); // session -> answer the tick that is waiting now

function takeEvents(session) {
  const queue = events.get(session) || [];
  events.set(session, []);
  return new Response(JSON.stringify(queue), { headers: { ...HEADERS, "Content-Type": "application/json" } });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "pyterm-event" && data.session) {
    const queue = events.get(data.session) || [];
    if (queue.length < MAX_EVENTS) queue.push(data.event);
    events.set(data.session, queue);
    const answer = ticking.get(data.session);
    if (answer) answer();
    return;
  }
  if (data.type === "pyterm-end" && data.session) {
    events.delete(data.session);
    const answer = ticking.get(data.session);
    if (answer) answer();
    return;
  }
  if (data.type !== "pyterm-input" || !data.id) return;
  const respond = waiting.get(data.id);
  if (respond) {
    waiting.delete(data.id);
    respond(200, String(data.value ?? ""));
  } else {
    early.set(data.id, String(data.value ?? ""));
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/__pyterm__/tick") {
    const session = url.searchParams.get("session") || "";
    const ms = Math.min(5000, Math.max(0, Number(url.searchParams.get("ms")) || 0));
    event.respondWith(
      new Promise((resolve) => {
        if ((events.get(session) || []).length) {
          resolve(takeEvents(session));
          return;
        }
        const previous = ticking.get(session);
        if (previous) previous();
        let timer = null;
        const answer = () => {
          clearTimeout(timer);
          if (ticking.get(session) === answer) ticking.delete(session);
          resolve(takeEvents(session));
        };
        ticking.set(session, answer);
        timer = setTimeout(answer, ms);
      })
    );
    return;
  }
  if (url.pathname !== "/__pyterm__/read") return;
  const id = url.searchParams.get("id") || "";

  event.respondWith(
    new Promise((resolve) => {
      let timer = null;
      const respond = (status, body) => {
        clearTimeout(timer);
        resolve(
          new Response(status === 204 ? null : body, {
            status,
            headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      };
      if (early.has(id)) {
        const value = early.get(id);
        early.delete(id);
        respond(200, value);
        return;
      }
      waiting.set(id, respond);
      // 204 tells the worker to ask again, so a slow typist never hits the browser's limit
      timer = setTimeout(() => {
        if (waiting.get(id) === respond) waiting.delete(id);
        respond(204, "");
      }, MAX_WAIT_MS);
    })
  );
});
