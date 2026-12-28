/* eslint-disable no-restricted-globals */
/*
 * Runs a Python program with Pyodide (CPython compiled to WebAssembly) for the
 * site's "Try it" terminal. Messages to the page:
 *   {type:"status", text}  {type:"out"|"err", text}  {type:"input", id}  {type:"exit"}  {type:"fail", text}
 * input() is answered through the pyterm service worker (see pyterm-sw.js).
 */
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/";
importScripts(PYODIDE_URL + "pyodide.js");

const post = (type, data) => self.postMessage(Object.assign({ type }, data));
let inputSeq = 0;

// Blocks until the visitor sends a line. Returns undefined for end of input.
function readLine() {
  const id = Date.now().toString(36) + "-" + ++inputSeq;
  post("input", { id });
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
  post("input-closed", { id });
  return undefined;
}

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
_GUI = {"tkinter", "_tkinter", "turtle", "pygame", "pyautogui", "selenium"}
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
except BaseException:
    traceback.print_exc()
finally:
    sys.stdout.flush()
    sys.stderr.flush()
`;

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type !== "run") return;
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
