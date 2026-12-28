/* eslint-disable no-restricted-globals */
/*
 * Runs a Python program with Pyodide (CPython compiled to WebAssembly) for the
 * site's "Try it" terminal. Messages to the page:
 *   {type:"status", text}  {type:"out"|"err", text}  {type:"input", id}  {type:"exit"}  {type:"fail", text}
 *   {type:"turtle", kind:"scene"|"image", data}  {type:"dialog", id, spec}
 * input() and dialogs are answered through the pyterm service worker (see pyterm-sw.js).
 * Programs that use turtle get pyterm-turtle.py, which draws on a canvas in the page.
 */
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";
importScripts(PYODIDE_URL + "pyodide.js");

const post = (type, data) => self.postMessage(Object.assign({ type }, data));
let inputSeq = 0;

let session = "";

// Blocks until the page answers request id. Returns undefined if it can't.
function waitForAnswer(id) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const xhr = new XMLHttpRequest();
    try {
      xhr.open("GET", self.location.origin + "/__pyterm__/read?id=" + encodeURIComponent(id), false);
      xhr.send(null);
    } catch (e) {
      break;
    }
    // without the header the request reached the web server, not our service worker
    if (xhr.getResponseHeader("X-Pyterm") !== "1") break;
    if (xhr.status === 200) return xhr.responseText;
    if (xhr.status !== 204) break; // 204: nothing typed yet, ask again
  }
  return undefined;
}

const nextId = () => Date.now().toString(36) + "-" + ++inputSeq;

// Blocks until the visitor sends a line. Returns undefined for end of input.
function readLine() {
  const id = nextId();
  post("input", { id });
  const line = waitForAnswer(id);
  if (line === undefined) post("input-closed", { id });
  return line;
}

// For turtle: sleep ms without spinning, then return the queued key presses / clicks (JSON).
function tick(ms) {
  const xhr = new XMLHttpRequest();
  try {
    xhr.open("GET", `${self.location.origin}/__pyterm__/tick?session=${encodeURIComponent(session)}&ms=${ms | 0}`, false);
    xhr.send(null);
  } catch (e) {
    return undefined;
  }
  return xhr.getResponseHeader("X-Pyterm") === "1" ? xhr.responseText : undefined;
}

// For turtle's textinput / numinput: a dialog in the page. Returns {"v": ...} JSON.
function dialog(spec) {
  const id = nextId();
  post("dialog", { id, spec: JSON.parse(spec) });
  return waitForAnswer(id);
}

const USES_TURTLE = /^\s*(import\s+turtle\b|from\s+turtle\s+import\b)/m;

function streamWriter(type) {
  const decoder = new TextDecoder();
  return {
    write: (buf) => {
      const text = decoder.decode(buf, { stream: true });
      if (text) post(type, { text });
      return buf.length;
    },
  };
}

const RUNNER = `
import builtins, os, runpy, sys, traceback
os.chdir("/home/pyodide")
if "/home/pyodide" not in sys.path:
    sys.path.insert(0, "/home/pyodide")

def _input(prompt=""):
    if prompt:
        sys.stdout.write(str(prompt))
    sys.stdout.flush()
    line = _read_line()
    if line is None:
        raise EOFError("keyboard input isn't available in this browser")
    return line

builtins.input = _input
_GUI = {"tkinter", "_tkinter", "pygame", "pyautogui", "selenium"}
try:
    runpy.run_path(_entry, run_name="__main__")
except SystemExit:
    pass
except KeyboardInterrupt:
    print("\\n^C")
except ModuleNotFoundError as e:
    if (e.name or "").split(".")[0] in _GUI:
        print(f"\\n[{e.name} needs a desktop window or a real browser, so it can't run in this terminal. Watch the video instead.]", file=sys.stderr)
    else:
        traceback.print_exc()
except BaseException as e:
    if type(e).__name__ != "Terminator":  # Terminator: the turtle window was closed
        traceback.print_exc()
finally:
    _turtle = sys.modules.get("turtle")
    if getattr(_turtle, "_screen", None) is not None:
        try:
            _turtle._screen._finish()
        except BaseException:
            pass
    sys.stdout.flush()
    sys.stderr.flush()
`;

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type !== "run") return;
  session = msg.session || "";
  try {
    post("status", { text: "Starting Python…" });
    const pyodide = await self.loadPyodide({ indexURL: PYODIDE_URL });
    pyodide.setStdout(streamWriter("out"));
    pyodide.setStderr(streamWriter("err"));
    pyodide.setStdin({
      stdin: () => {
        const line = readLine();
        return line === undefined ? undefined : line + "\n";
      },
    });

    post("status", { text: "Downloading the code…" });
    const textDecoder = new TextDecoder();
    const sources = [];
    let entry = null;
    for (const url of msg.files || []) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Couldn't download ${url} (HTTP ${res.status})`);
      const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "main.py");
      const bytes = new Uint8Array(await res.arrayBuffer());
      pyodide.FS.writeFile("/home/pyodide/" + name, bytes);
      if (name.endsWith(".py")) {
        sources.push(textDecoder.decode(bytes));
        if (!entry) entry = name;
      }
    }
    if (!entry) throw new Error("No .py file to run");

    if (sources.some((src) => USES_TURTLE.test(src))) {
      const res = await fetch(self.location.origin + "/pyterm-turtle.py");
      if (!res.ok) throw new Error("Couldn't load turtle graphics");
      pyodide.FS.writeFile("/home/pyodide/turtle.py", new Uint8Array(await res.arrayBuffer()));
    }
    pyodide.registerJsModule("_pyterm", {
      send: (kind, data) => post("turtle", { kind, data }),
      tick,
      dialog,
    });

    post("status", { text: "Loading packages…" });
    for (const src of sources) {
      try {
        await pyodide.loadPackagesFromImports(src);
      } catch (e) {
        /* a missing package shows up as an ImportError when the program runs */
      }
    }

    pyodide.globals.set("_read_line", readLine);
    pyodide.globals.set("_entry", entry);
    post("running", { entry });
    pyodide.runPython(RUNNER);
    post("exit");
  } catch (e) {
    post("fail", { text: String((e && e.message) || e) });
  }
};
