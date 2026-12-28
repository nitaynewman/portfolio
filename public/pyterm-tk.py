"""A browser stand-in for Python's tkinter, for the site's "Try it" terminal.

Real tkinter needs a desktop window system, which the browser doesn't have. This
module keeps the tkinter API for the common widgets, sends the window tree to the
page to draw with HTML, and gets clicks, typing and key presses back while the
program runs (in mainloop(), update(), or time.sleep()).

Saved as tkinter.py next to the program. Submodules (messagebox, ttk, ...) are
registered in sys.modules, so `from tkinter import messagebox` works.
"""
import base64
import json
import re
import sys
import time as _time
import traceback
import types

import _pyterm

__path__ = []  # makes this module a package, so `import tkinter.messagebox` works

TkVersion = 8.6
TclVersion = 8.6
wantobjects = 1

# ── constants ──────────────────────────────────────────────────────────────
N, S, E, W = "n", "s", "e", "w"
NE, NW, SE, SW = "ne", "nw", "se", "sw"
NS, EW, NSEW = "ns", "ew", "nsew"
CENTER = "center"
NONE, X, Y, BOTH = "none", "x", "y", "both"
LEFT, RIGHT, TOP, BOTTOM = "left", "right", "top", "bottom"
RAISED, SUNKEN, FLAT, RIDGE, GROOVE, SOLID = "raised", "sunken", "flat", "ridge", "groove", "solid"
HORIZONTAL, VERTICAL = "horizontal", "vertical"
NUMERIC = "numeric"
CHAR, WORD = "char", "word"
BASELINE = "baseline"
INSIDE, OUTSIDE = "inside", "outside"
NORMAL, DISABLED, ACTIVE, HIDDEN = "normal", "disabled", "active", "hidden"
CASCADE, CHECKBUTTON, COMMAND, RADIOBUTTON, SEPARATOR = "cascade", "checkbutton", "command", "radiobutton", "separator"
SINGLE, BROWSE, MULTIPLE, EXTENDED = "single", "browse", "multiple", "extended"
DOTBOX, UNDERLINE = "dotbox", "underline"
PIESLICE, CHORD, ARC = "pieslice", "chord", "arc"
FIRST, LAST, BUTT, PROJECTING, ROUND, BEVEL, MITER = "first", "last", "butt", "projecting", "round", "bevel", "miter"
MOVETO, SCROLL, UNITS, PAGES = "moveto", "scroll", "units", "pages"
END, INSERT, CURRENT, ANCHOR, ALL = "end", "insert", "current", "anchor", "all"
SEL, SEL_FIRST, SEL_LAST = "sel", "sel.first", "sel.last"
TRUE = YES = True
FALSE = NO = False


class TclError(Exception):
    pass


_SYSTEM_COLORS = {
    "systembuttonface": "#f0f0f0", "systemwindow": "#ffffff", "systembuttontext": "#000000",
    "systemwindowtext": "#000000", "systemhighlight": "#0078d7", "systemhighlighttext": "#ffffff",
    "systemface": "#f0f0f0", "systemtransparent": "transparent",
}
_DEFAULT_BG = "#f0f0f0"
_real_sleep = _time.sleep


def _color(c):
    if c is None or c == "":
        return None
    if isinstance(c, (tuple, list)):  # customtkinter (light, dark)
        c = c[0] if c else None
        if c is None:
            return None
    s = str(c)
    low = s.lower().replace(" ", "")
    if low in _SYSTEM_COLORS:
        return _SYSTEM_COLORS[low]
    m = re.fullmatch(r"gr[ae]y(\d{1,3})", low)
    if m:
        v = round(int(m.group(1)) * 255 / 100)
        return "rgb(%d,%d,%d)" % (v, v, v)
    if re.fullmatch(r"#[0-9a-fA-F]{12}", s):  # #rrrrggggbbbb
        return "#" + s[1:3] + s[5:7] + s[9:11]
    return s


def _font(f):
    """Tk font (tuple, string or Font) -> {f: family, s: size, b, i, u, o}. Size < 0 means pixels."""
    if f is None or f == "":
        return None
    if isinstance(f, _FontBase):
        return f._spec()
    if isinstance(f, str):
        parts = re.findall(r"\{[^}]*\}|\S+", f)
        parts = [p.strip("{}") for p in parts]
    else:
        parts = list(f)
    family = str(parts[0]) if parts else "TkDefaultFont"
    size = 9
    styles = []
    if len(parts) > 1:
        try:
            size = int(float(parts[1]))
        except (TypeError, ValueError):
            styles.append(str(parts[1]))
    for p in parts[2:]:
        styles += str(p).split()
    st = " ".join(styles).lower()
    return {"f": family, "s": size, "b": "bold" in st, "i": "italic" in st,
            "u": "underline" in st, "o": "overstrike" in st}


# ── the runtime: widget registry, timers, events, drawing ──────────────────
class _App:
    def __init__(self):
        self.seq = 0
        self.widgets = {}
        self.toplevels = []
        self.timers = {}
        self.images = {}
        self.sent_images = set()
        self.bind_all = {}
        self.dirty = True
        self.last_render = 0.0
        self.focus = None
        self.focus_rev = 0
        self.clipboard = ""
        self.patched_sleep = False

    def new_id(self, prefix="w"):
        self.seq += 1
        return "%s%d" % (prefix, self.seq)

    def changed(self):
        self.dirty = True

    # images
    def send_image(self, img):
        if img is None or img.name in self.sent_images:
            return
        _pyterm.send("image", json.dumps({"name": img.name, "url": img._url}))
        self.sent_images.add(img.name)

    def image_ref(self, image):
        if image is None or image == "":
            return None
        if isinstance(image, str):
            image = self.images.get(image)
            if image is None:
                return None
        img = getattr(image, "_tk_image", None) or image  # CTkImage / ImageTk wrappers
        if not isinstance(img, PhotoImage):
            return None
        self.send_image(img)
        ref = {"n": img.name, "w": img._w, "h": img._h}
        if getattr(img, "_ctk", False):
            ref["s"] = 1.5  # customtkinter images grow with display scaling, like its widgets
        return ref

    def render(self):
        tree = {
            "wins": [t._tree() for t in self.toplevels if not t._destroyed and not t._withdrawn],
            "focus": self.focus, "focusRev": self.focus_rev,
            "keys": bool(self.bind_all) or any(w._binds for w in self.widgets.values()),
            # customtkinter programs are DPI-aware on Windows; plain Tkinter ones are scaled as a bitmap
            "dpiAware": "customtkinter" in sys.modules,
        }
        _pyterm.send("tk", json.dumps(tree, default=str))
        self.dirty = False
        self.last_render = _time.monotonic()

    def finish(self):
        if self.toplevels:
            self.render()

    # timers
    def add_timer(self, ms, fn, args):
        tid = "after#%d" % self.seq
        self.seq += 1
        self.timers[tid] = (_time.monotonic() + max(0, ms) / 1000.0, fn, args)
        return tid

    def call(self, fn, *args):
        try:
            return fn(*args)
        except (SystemExit, KeyboardInterrupt):
            raise
        except Exception:
            traceback.print_exc()
        return None

    def run_timers(self):
        now = _time.monotonic()
        due = sorted(((t, k) for k, t in self.timers.items() if t[0] <= now), key=lambda x: x[0][0])
        for (when, fn, args), key in due:
            if key in self.timers:
                del self.timers[key]
                self.call(fn, *args)

    # events from the page
    def handle(self, events):
        for ev in events:
            kind = ev.get("t")
            w = self.widgets.get(ev.get("id"))
            if kind == "input" and w is not None:
                w._from_page(ev.get("v", ""))
            elif kind == "click" and w is not None:
                w._clicked()
            elif kind == "select" and w is not None:
                w._select_from_page(ev.get("i", []))
            elif kind == "key":
                self.key(w, ev)
            elif kind == "btn" and w is not None:
                self.dispatch(w, "button", str(ev.get("n", 1)), ev)
            elif kind == "focus" and w is not None:
                self.focus = w._id
            elif kind == "close" and w is not None:
                w._close_requested()
        self.run_timers()

    def key(self, w, ev):
        target = w if w is not None else (self.toplevels[0] if self.toplevels else None)
        if target is not None:
            self.dispatch(target, "key", ev.get("k", ""), ev)

    def dispatch(self, w, etype, detail, ev):
        """Call bindings on the widget, then its window, then bind_all, as Tk's bindtags do."""
        event = Event()
        event.widget = w
        event.x, event.y = ev.get("x", 0), ev.get("y", 0)
        event.x_root, event.y_root = event.x, event.y
        event.keysym = detail if etype == "key" else "??"
        event.char = ev.get("c", "") if etype == "key" else ""
        event.num = int(detail) if etype == "button" and detail.isdigit() else "??"
        event.type = "2" if etype == "key" else "4"
        event.state = ev.get("m", 0)
        event.delta = 0
        event.keycode = 0
        chain = [w._binds]
        top = w.winfo_toplevel()
        if top is not w:
            chain.append(top._binds)
        chain.append(self.bind_all)
        for table in chain:
            for seq, fns in list(table.items()):
                if _matches(seq, etype, detail, event):
                    for fn in list(fns):
                        if self.call(fn, event) == "break":
                            return

    def pump(self, ms):
        """Wait up to ms (without spinning), handling page events and due timers meanwhile."""
        end = _time.monotonic() + ms / 1000.0
        while True:
            if self.dirty:
                self.render()
            now = _time.monotonic()
            left = end - now
            if self.timers:
                left = min(left, min(t[0] for t in self.timers.values()) - now)
            wait = max(0, int(left * 1000))
            raw = _pyterm.tick(wait)
            if raw is None:
                _real_sleep(wait / 1000.0)
                raw = "[]"
            self.handle(json.loads(raw))
            if self.dirty:
                self.render()
            if _time.monotonic() >= end or not self.alive():
                return

    def alive(self):
        return any(not t._destroyed for t in self.toplevels if isinstance(t, Tk))


_app = _App()
_default_root = None
_support_default_root = True


def _matches(seq, etype, detail, event):
    s = seq.strip()
    if not s:
        return False
    if not s.startswith("<"):  # a plain character, e.g. "a"
        return etype == "key" and (detail == s or event.char == s)
    if s.startswith("<<"):
        return etype == "virtual" and s == detail
    parts = s.strip("<>").split("-")
    mods = {"Control": 4, "Shift": 1, "Alt": 8, "Option": 8, "Command": 4, "Meta": 8}
    need = 0
    while parts and parts[0] in mods:
        need |= mods[parts.pop(0)]
    if need and (event.state & need) != need:
        return False
    if not parts:
        return False
    first = parts[0]
    rest = parts[1] if len(parts) > 1 else None
    if etype == "key":
        if first in ("Key", "KeyPress"):
            return rest is None or rest == detail
        if first in ("KeyRelease", "Button", "ButtonPress", "ButtonRelease", "Motion", "Enter", "Leave",
                     "FocusIn", "FocusOut", "Configure", "Destroy", "MouseWheel", "Double", "Triple"):
            return False
        if first.isdigit():
            return False
        return first == detail
    if etype == "button":
        if first in ("Button", "ButtonPress"):
            return rest is None or rest == detail
        if first.isdigit():
            return first == detail
        if first == "Double" or first == "Triple":
            return False
        return False
    return False


class Event:
    def __repr__(self):
        return "<Event %s keysym=%s x=%s y=%s>" % (getattr(self, "type", "?"), getattr(self, "keysym", "?"),
                                                  getattr(self, "x", "?"), getattr(self, "y", "?"))


def _get_root():
    global _default_root
    if _default_root is None or _default_root._destroyed:
        Tk()
    return _default_root


def _sleep(secs):
    if not _app.toplevels:
        return _real_sleep(secs)
    _app.pump(max(0.0, float(secs)) * 1000.0)


# ── variables ──────────────────────────────────────────────────────────────
class Variable:
    _default = ""

    def __init__(self, master=None, value=None, name=None):
        self._value = self._default if value is None else value
        self._traces = []
        self._name = name or _app.new_id("PY_VAR")

    def __str__(self):
        return self._name

    def set(self, value):
        self._value = value
        _app.changed()
        for mode, cb in list(self._traces):
            _app.call(cb, self._name, "", "write")

    def get(self):
        return self._value

    def trace_add(self, mode, callback):
        self._traces.append((mode, callback))
        return str(len(self._traces))

    def trace(self, mode, callback):
        return self.trace_add(mode, callback)

    trace_variable = trace

    def trace_remove(self, mode, cbname):
        pass

    trace_vdelete = trace_remove

    def trace_info(self):
        return []


class StringVar(Variable):
    _default = ""

    def get(self):
        return str(self._value)


class IntVar(Variable):
    _default = 0

    def get(self):
        try:
            return int(float(self._value))
        except (TypeError, ValueError):
            raise TclError('expected integer but got "%s"' % self._value)


class DoubleVar(Variable):
    _default = 0.0

    def get(self):
        try:
            return float(self._value)
        except (TypeError, ValueError):
            raise TclError('expected floating-point number but got "%s"' % self._value)


class BooleanVar(Variable):
    _default = False

    def get(self):
        v = self._value
        if isinstance(v, str):
            return v.lower() in ("1", "true", "yes", "on")
        return bool(v)


# ── images ─────────────────────────────────────────────────────────────────
def _image_size(data):
    try:
        if data[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
        if data[:6] in (b"GIF87a", b"GIF89a"):
            return int.from_bytes(data[6:8], "little"), int.from_bytes(data[8:10], "little")
        if data[:2] == b"\xff\xd8":
            i = 2
            while i < len(data):
                if data[i] != 0xFF:
                    i += 1
                    continue
                marker = data[i + 1]
                if marker in (0xC0, 0xC1, 0xC2):
                    return int.from_bytes(data[i + 7:i + 9], "big"), int.from_bytes(data[i + 5:i + 7], "big")
                i += 2 + int.from_bytes(data[i + 2:i + 4], "big")
    except Exception:
        pass
    return 0, 0


def _mime(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"GIF":
        return "image/gif"
    if data[:2] == b"\xff\xd8":
        return "image/jpeg"
    return "image/png"


class Image:
    pass


class PhotoImage(Image):
    def __init__(self, name=None, cnf={}, master=None, **kw):
        kw = dict(cnf, **kw)
        self.name = name or _app.new_id("pyimage")
        data = kw.get("data")
        file = kw.get("file")
        raw = b""
        if file:
            try:
                with open(file, "rb") as f:
                    raw = f.read()
            except OSError:
                raise TclError("couldn't open \"%s\": no such file or directory" % file)
        elif data:
            raw = data if isinstance(data, bytes) else base64.b64decode(data)
        self._raw = raw
        w, h = _image_size(raw) if raw else (int(kw.get("width", 0)), int(kw.get("height", 0)))
        self._w, self._h = int(kw.get("width") or w), int(kw.get("height") or h)
        self._url = "data:%s;base64,%s" % (_mime(raw), base64.b64encode(raw).decode("ascii")) if raw else ""
        _app.images[self.name] = self

    def __str__(self):
        return self.name

    def width(self):
        return self._w

    def height(self):
        return self._h

    def _scaled(self, fx, fy):
        img = PhotoImage.__new__(PhotoImage)
        img.name = _app.new_id("pyimage")
        img._raw, img._url = self._raw, self._url
        img._w, img._h = max(1, int(self._w * fx)), max(1, int(self._h * fy))
        _app.images[img.name] = img
        return img

    def zoom(self, x, y=""):
        y = x if y == "" else y
        return self._scaled(x, y)

    def subsample(self, x, y=""):
        y = x if y == "" else y
        return self._scaled(1 / x, 1 / y)

    def configure(self, **kw):
        if "file" in kw or "data" in kw:
            fresh = PhotoImage(**kw)
            self._raw, self._url, self._w, self._h = fresh._raw, fresh._url, fresh._w, fresh._h
            _app.sent_images.discard(self.name)
            _app.changed()

    config = configure

    def blank(self):
        pass

    def copy(self):
        return self._scaled(1, 1)

    def type(self):
        return "photo"


BitmapImage = PhotoImage


def _photo_from_pil(pil_image, size=None):
    import io
    buf = io.BytesIO()
    img = pil_image
    if img.mode not in ("RGB", "RGBA", "L", "LA", "P"):
        img = img.convert("RGBA")
    img.save(buf, format="PNG")
    photo = PhotoImage(data=buf.getvalue())
    if size:
        photo._w, photo._h = int(size[0]), int(size[1])
    return photo


# PIL.ImageTk needs real Tk; this one makes tkinter images from PIL images.
_imagetk = types.ModuleType("PIL.ImageTk")


class _ImageTkPhoto:
    def __init__(self, image=None, size=None, **kw):
        if image is None:
            raise TclError("ImageTk.PhotoImage needs an image here")
        self._tk_image = _photo_from_pil(image)
        self.name = self._tk_image.name

    def __str__(self):
        return self.name

    def width(self):
        return self._tk_image._w

    def height(self):
        return self._tk_image._h


_imagetk.PhotoImage = _ImageTkPhoto
_imagetk.BitmapImage = _ImageTkPhoto
sys.modules.setdefault("PIL.ImageTk", _imagetk)


# ── widgets ────────────────────────────────────────────────────────────────
_ALIASES = {"bg": "background", "fg": "foreground", "bd": "borderwidth"}


class Misc:
    _kind = "frame"
    _px = False  # customtkinter: sizes in pixels, fonts in pixels

    # options
    def _norm(self, kw):
        return {_ALIASES.get(k, k): v for k, v in kw.items()}

    def configure(self, cnf=None, **kw):
        if cnf is None and not kw:
            return {k: (k, v) for k, v in self._opts.items()}
        if isinstance(cnf, str):
            return self.cget(cnf)
        if cnf:
            kw = dict(cnf, **kw)
        self._set_opts(self._norm(kw))
        _app.changed()

    config = configure

    def _set_opts(self, kw):
        self._opts.update(kw)

    def cget(self, key):
        key = _ALIASES.get(key, key)
        if key == "text" and "textvariable" in self._opts and self._opts["textvariable"] is not None:
            return self._opts["textvariable"].get()
        return self._opts.get(key, "")

    def __setitem__(self, key, value):
        self.configure(**{key: value})

    def __getitem__(self, key):
        return self.cget(key)

    def keys(self):
        return list(self._opts.keys())

    # timers
    def after(self, ms, func=None, *args):
        if func is None:
            _sleep(ms / 1000.0)
            return None
        return _app.add_timer(int(ms), func, args)

    def after_idle(self, func, *args):
        return _app.add_timer(0, func, args)

    def after_cancel(self, id):
        if id is not None:
            _app.timers.pop(id, None)

    # events
    def bind(self, sequence=None, func=None, add=None):
        if sequence is None:
            return list(self._binds)
        if func is None:
            return ""
        fns = self._binds.setdefault(sequence, [])
        if not add:
            fns.clear()
        fns.append(func)
        _app.changed()
        return "%s-%s" % (sequence, len(fns))

    def unbind(self, sequence, funcid=None):
        self._binds.pop(sequence, None)

    def bind_all(self, sequence=None, func=None, add=None):
        if func is None:
            return ""
        fns = _app.bind_all.setdefault(sequence, [])
        if not add:
            fns.clear()
        fns.append(func)
        _app.changed()

    def unbind_all(self, sequence):
        _app.bind_all.pop(sequence, None)

    bind_class = bind_all

    def event_generate(self, sequence, **kw):
        if sequence.startswith("<<"):
            _app.dispatch(self, "virtual", sequence, kw)

    def focus_set(self):
        _app.focus = self._id
        _app.focus_rev += 1
        _app.changed()

    focus = focus_set
    focus_force = focus_set

    def focus_get(self):
        return _app.widgets.get(_app.focus)

    # the loop
    def update(self):
        _app.pump(0)

    def update_idletasks(self):
        if _app.dirty:
            _app.render()

    def mainloop(self, n=0):
        _app.render()
        while _app.alive():
            _app.pump(1000)

    def quit(self):
        for t in list(_app.toplevels):
            if isinstance(t, Tk):
                t.destroy()

    def wait_window(self, window=None):
        window = window or self
        while not window._destroyed and _app.alive():
            _app.pump(1000)

    def wait_variable(self, name=None):
        _app.pump(1000)

    waitvar = wait_variable

    def wait_visibility(self, window=None):
        pass

    def grab_set(self):
        pass

    grab_release = grab_set
    grab_set_global = grab_set

    def lift(self, *a):
        pass

    tkraise = lift
    lower = lift

    def clipboard_clear(self):
        _app.clipboard = ""

    def clipboard_append(self, text):
        _app.clipboard += str(text)
        _pyterm.send("clipboard", json.dumps({"text": _app.clipboard}))

    def clipboard_get(self):
        return _app.clipboard

    def selection_get(self, **kw):
        return _app.clipboard

    def nametowidget(self, name):
        return _app.widgets.get(str(name).split(".")[-1])

    def register(self, func, *a):
        return func

    def option_add(self, *a, **kw):
        pass

    def tk_setPalette(self, *a, **kw):
        pass

    def winfo_toplevel(self):
        w = self
        while w is not None and not isinstance(w, (Tk, Toplevel)):
            w = w.master
        return w or self

    def winfo_children(self):
        return [c for c in self._kids if not c._destroyed]

    def winfo_exists(self):
        return 0 if self._destroyed else 1

    def winfo_ismapped(self):
        return 0 if self._destroyed or self._mgr is None else 1

    def winfo_viewable(self):
        return self.winfo_ismapped()

    def _size_hint(self, key):
        v = self._opts.get(key)
        try:
            return int(v)
        except (TypeError, ValueError):
            return 1

    def winfo_width(self):
        return self._size_hint("width")

    def winfo_height(self):
        return self._size_hint("height")

    winfo_reqwidth = winfo_width
    winfo_reqheight = winfo_height

    def winfo_screenwidth(self):
        return 1280

    def winfo_screenheight(self):
        return 800

    def winfo_x(self):
        return 0

    winfo_y = winfo_rootx = winfo_rooty = winfo_x

    def winfo_pointerx(self):
        return 0

    winfo_pointery = winfo_pointerx

    def winfo_pointerxy(self):
        return (0, 0)

    def winfo_id(self):
        return hash(self._id) & 0xFFFFFF

    def winfo_name(self):
        return self._id

    def winfo_class(self):
        return type(self).__name__

    def winfo_rgb(self, color):
        return (0, 0, 0)

    def winfo_fpixels(self, n):
        return float(n)

    def winfo_pixels(self, n):
        return int(float(n))

    # layout managers
    def _place_in(self, mgr, opts):
        self._mgr = mgr
        self._layout = opts
        _app.changed()

    def grid(self, cnf={}, **kw):
        opts = dict(cnf, **kw)
        if not opts and self._saved.get("grid") is not None and self._mgr is None:
            self._place_in("grid", self._saved["grid"])
            return
        if "row" not in opts:
            rows = [c._layout.get("row", 0) + c._layout.get("rowspan", 1)
                    for c in self.master._kids if c is not self and c._mgr == "grid"]
            opts["row"] = max(rows) if rows else 0
        opts.setdefault("column", 0)
        self._place_in("grid", opts)

    grid_configure = grid

    def grid_remove(self):
        if self._mgr == "grid":
            self._saved["grid"] = self._layout
        self._mgr = None
        _app.changed()

    def grid_forget(self):
        self._saved.pop("grid", None)
        self._mgr = None
        _app.changed()

    def grid_info(self):
        return dict(self._layout) if self._mgr == "grid" else {}

    def pack(self, cnf={}, **kw):
        self._place_in("pack", dict(cnf, **kw))

    pack_configure = pack

    def pack_forget(self):
        self._mgr = None
        _app.changed()

    def pack_info(self):
        return dict(self._layout) if self._mgr == "pack" else {}

    def place(self, cnf={}, **kw):
        self._place_in("place", dict(cnf, **kw))

    place_configure = place

    def place_forget(self):
        self._mgr = None
        _app.changed()

    def place_info(self):
        return dict(self._layout) if self._mgr == "place" else {}

    def columnconfigure(self, index, cnf={}, **kw):
        self._cols[str(index)] = dict(cnf, **kw)
        _app.changed()

    def rowconfigure(self, index, cnf={}, **kw):
        self._rows[str(index)] = dict(cnf, **kw)
        _app.changed()

    grid_columnconfigure = columnconfigure
    grid_rowconfigure = rowconfigure

    def grid_propagate(self, flag=None):
        if flag is None:
            return self._propagate
        self._propagate = bool(flag)
        _app.changed()

    pack_propagate = grid_propagate

    def grid_slaves(self, row=None, column=None):
        return [c for c in self._kids if c._mgr == "grid"
                and (row is None or c._layout.get("row") == row)
                and (column is None or c._layout.get("column") == column)]

    def pack_slaves(self):
        return [c for c in self._kids if c._mgr == "pack"]

    def place_slaves(self):
        return [c for c in self._kids if c._mgr == "place"]

    def grid_size(self):
        cols = [c._layout.get("column", 0) + 1 for c in self._kids if c._mgr == "grid"]
        rows = [c._layout.get("row", 0) + 1 for c in self._kids if c._mgr == "grid"]
        return (max(cols) if cols else 0, max(rows) if rows else 0)

    def destroy(self):
        if self._destroyed:
            return
        for c in list(self._kids):
            c.destroy()
        self._destroyed = True
        _app.widgets.pop(self._id, None)
        if self.master is not None and self in self.master._kids:
            self.master._kids.remove(self)
        _app.changed()

    # drawing
    def _common(self):
        o = self._opts
        out = {}
        for key in ("width", "height", "padx", "pady", "relief", "borderwidth", "anchor", "justify",
                    "wraplength", "state", "cursor", "highlightthickness", "corner_radius", "border_width",
                    "compound", "show", "placeholder_text", "selectmode", "orient", "from_", "to",
                    "resolution", "label", "values", "text", "underline", "takefocus", "indicatoron"):
            v = o.get(key)
            if v is not None and v != "":
                out[key] = v
        for key in ("background", "foreground", "activebackground", "activeforeground", "highlightbackground",
                    "selectbackground", "selectforeground", "disabledforeground", "insertbackground",
                    "fg_color", "bg_color", "text_color", "hover_color", "border_color",
                    "placeholder_text_color", "button_color", "progress_color", "highlightcolor"):
            c = _color(o.get(key))
            if c:
                out[key] = c
        if o.get("font"):
            out["font"] = _font(o["font"])
        tv = o.get("textvariable")
        if tv is not None and self._kind not in ("entry",):
            out["text"] = str(tv.get())
        img = _app.image_ref(o.get("image"))
        if img:
            out["image"] = img
        return out

    def _extra(self):
        return {}

    def _tree(self):
        node = {"id": self._id, "k": self._kind, "o": self._common(), "px": self._px}
        if self._mgr:
            node["m"] = self._mgr
            node["l"] = self._layout
        kids = [c._tree() for c in self._kids if not c._destroyed and c._mgr is not None and not isinstance(c, Toplevel)]
        if kids:
            node["c"] = kids
        if self._cols or self._rows:
            node["cols"], node["rows"] = self._cols, self._rows
        if not self._propagate:
            node["np"] = True
        if any(not s.startswith("<Key") and not s.startswith("<Return") and ("Button" in s or s.strip("<>").isdigit())
               for s in self._binds):
            node["btn"] = True
        node.update(self._extra())
        return node

    def _from_page(self, v):
        pass

    def _clicked(self):
        pass

    def _select_from_page(self, i):
        pass

    def _close_requested(self):
        pass


class Widget(Misc):
    _defaults = {}

    def __init__(self, master=None, cnf={}, **kw):
        if master is None:
            master = _get_root()
        self.master = master
        self._kids = []
        self._binds = {}
        self._mgr = None
        self._layout = {}
        self._saved = {}
        self._cols, self._rows = {}, {}
        self._propagate = True
        self._destroyed = False
        self._id = _app.new_id()
        self._name = kw.pop("name", self._id)
        self._opts = dict(self._defaults)
        self._opts.update(self._norm(dict(cnf, **kw)))
        self.children = {}
        self.tk = self
        _app.widgets[self._id] = self
        if master is not None:
            master._kids.append(self)
            master.children[self._name] = self
        self._init()
        _app.changed()

    def _init(self):
        pass

    def __str__(self):
        return "." + self._id

    def call(self, *a):
        return ""

    def eval(self, *a):
        return ""


class Wm:
    def title(self, string=None):
        if string is None:
            return self._title
        self._title = str(string)
        _app.changed()

    wm_title = title

    def geometry(self, newGeometry=None):
        if newGeometry is None:
            return "%sx%s+0+0" % (self._opts.get("width", 200), self._opts.get("height", 200))
        m = re.match(r"(\d+)x(\d+)", str(newGeometry))
        if m:
            self._geometry = (int(m.group(1)), int(m.group(2)))
            _app.changed()

    wm_geometry = geometry

    def resizable(self, width=None, height=None):
        return (0, 0)

    wm_resizable = resizable

    def protocol(self, name=None, func=None):
        if name and func:
            self._protocols[name] = func

    wm_protocol = protocol

    def withdraw(self):
        self._withdrawn = True
        _app.changed()

    wm_withdraw = withdraw
    iconify = withdraw

    def deiconify(self):
        self._withdrawn = False
        _app.changed()

    wm_deiconify = deiconify

    def state(self, newstate=None):
        return "withdrawn" if self._withdrawn else "normal"

    def _noop(self, *a, **kw):
        return ""

    iconbitmap = wm_iconbitmap = iconphoto = wm_iconphoto = iconname = _noop
    minsize = maxsize = wm_minsize = wm_maxsize = attributes = wm_attributes = overrideredirect = _noop
    transient = wm_transient = group = positionfrom = sizefrom = aspect = focusmodel = _noop
    wm_overrideredirect = _noop

    def _close_requested(self):
        fn = self._protocols.get("WM_DELETE_WINDOW")
        if fn:
            _app.call(fn)
        else:
            self.destroy()

    def _extra(self):
        extra = {"title": self._title}
        if self._geometry:
            extra["geo"] = self._geometry
        return extra


class Tk(Wm, Misc):
    _kind = "tk"

    def __init__(self, screenName=None, baseName=None, className="Tk", useTk=True, sync=False, use=None):
        global _default_root
        self.master = None
        self._kids = []
        self._binds = {}
        self._mgr = None
        self._layout = {}
        self._saved = {}
        self._cols, self._rows = {}, {}
        self._propagate = True
        self._destroyed = False
        self._withdrawn = False
        self._protocols = {}
        self._geometry = None
        self._title = "tk"
        self._id = _app.new_id()
        self._opts = {"background": _DEFAULT_BG}
        self.children = {}
        self.tk = self
        _app.widgets[self._id] = self
        _app.toplevels.append(self)
        if _default_root is None or _default_root._destroyed:
            _default_root = self
        if not _app.patched_sleep:
            _time.sleep = _sleep
            _app.patched_sleep = True
        _app.changed()

    def destroy(self):
        global _default_root
        Misc.destroy(self)
        if _default_root is self:
            _default_root = None
        _app.render()

    def report_callback_exception(self, exc, val, tb):
        traceback.print_exception(exc, val, tb)

    def __str__(self):
        return "."

    def call(self, *a):
        return ""

    def eval(self, *a):
        return ""


class Toplevel(Wm, Widget):
    _kind = "toplevel"

    def _init(self):
        self._withdrawn = False
        self._protocols = {}
        self._geometry = None
        self._title = self._opts.pop("title", "") or "tk"
        self._opts.setdefault("background", _DEFAULT_BG)
        self._mgr = "top"
        _app.toplevels.append(self)

    def destroy(self):
        Misc.destroy(self)
        _app.render()


class Frame(Widget):
    _kind = "frame"


class LabelFrame(Widget):
    _kind = "labelframe"
    _defaults = {"borderwidth": 2, "relief": "groove"}


class Label(Widget):
    _kind = "label"


class Message(Widget):
    _kind = "label"


class Button(Widget):
    _kind = "button"

    def _clicked(self):
        if self._opts.get("state") == DISABLED:
            return
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd)

    def invoke(self):
        self._clicked()

    def flash(self):
        pass


class Checkbutton(Widget):
    _kind = "check"

    def _init(self):
        if self._opts.get("variable") is None:
            self._opts["variable"] = IntVar()

    def _on(self):
        return self._opts.get("onvalue", 1)

    def _extra(self):
        var = self._opts.get("variable")
        return {"on": var is not None and var.get() == self._on()}

    def _clicked(self):
        var = self._opts["variable"]
        var.set(self._opts.get("offvalue", 0) if var.get() == self._on() else self._on())
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd)

    def select(self):
        self._opts["variable"].set(self._on())

    def deselect(self):
        self._opts["variable"].set(self._opts.get("offvalue", 0))

    def toggle(self):
        self._clicked()

    invoke = _clicked


class Radiobutton(Widget):
    _kind = "radio"

    def _extra(self):
        var = self._opts.get("variable")
        return {"on": var is not None and var.get() == self._opts.get("value")}

    def _clicked(self):
        var = self._opts.get("variable")
        if var is not None:
            var.set(self._opts.get("value"))
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd)

    def select(self):
        self._clicked()

    invoke = _clicked


def _index(value, length, insert=None):
    if value in (END, "end"):
        return length
    if value in (INSERT, "insert"):
        return length if insert is None else insert
    if isinstance(value, str) and value.isdigit():
        return min(int(value), length)
    try:
        return max(0, min(int(value), length))
    except (TypeError, ValueError):
        return length


class Entry(Widget):
    _kind = "entry"

    def _init(self):
        self._value = ""
        self._rev = 0
        tv = self._opts.get("textvariable")
        if tv is not None:
            tv.trace_add("write", lambda *a: self._var_changed())

    def _var_changed(self):
        self._rev += 1

    def _text(self):
        tv = self._opts.get("textvariable")
        return str(tv.get()) if tv is not None else self._value

    def _store(self, text, from_page=False):
        tv = self._opts.get("textvariable")
        if not from_page:
            self._rev += 1
        if tv is not None:
            if from_page:
                tv._value = text
                for mode, cb in list(tv._traces):
                    _app.call(cb, tv._name, "", "write")
            else:
                tv.set(text)
        else:
            self._value = text
        _app.changed()

    def get(self):
        return self._text()

    def insert(self, index, string):
        t = self._text()
        i = _index(index, len(t))
        self._store(t[:i] + str(string) + t[i:])

    def delete(self, first, last=None):
        t = self._text()
        a = _index(first, len(t))
        b = a + 1 if last is None else _index(last, len(t))
        self._store(t[:a] + t[b:])

    def icursor(self, index):
        pass

    def index(self, index):
        return _index(index, len(self._text()))

    def select_range(self, start, end):
        pass

    selection_range = select_range

    def select_clear(self):
        pass

    selection_clear = select_clear

    def xview(self, *a):
        pass

    xview_moveto = xview_scroll = xview

    def _from_page(self, v):
        self._store(str(v), from_page=True)

    def _extra(self):
        return {"v": self._text(), "rev": self._rev}


Spinbox = Entry


class Text(Widget):
    _kind = "text"

    def _init(self):
        self._value = ""
        self._rev = 0

    def _pos(self, index):
        """Tk text index ("line.col", "end", "insert", with +/- offsets) -> offset into the string."""
        t = self._value
        s = str(index).strip()
        m = re.match(r"^(\S+?)\s*([+-]\s*\d+\s*(c|chars|l|lines)?)?\s*(linestart|lineend)?$", s)
        base = m.group(1) if m else s
        if base in ("end", "insert", "current"):
            pos = len(t)
        else:
            mm = re.match(r"(\d+)\.(\d+|end)", base)
            if not mm:
                pos = len(t)
            else:
                line, col = int(mm.group(1)), mm.group(2)
                lines = t.split("\n")
                if line > len(lines):
                    pos = len(t)
                else:
                    start = sum(len(x) + 1 for x in lines[:line - 1])
                    ln = lines[line - 1] if line >= 1 else ""
                    pos = start + (len(ln) if col == "end" else min(int(col), len(ln)))
        if m and m.group(2):
            off = int(m.group(2).replace(" ", "").rstrip("charslines").rstrip("c").rstrip("l") or 0)
            unit = m.group(3) or "c"
            if unit.startswith("l"):
                pos = len(t) if off > 0 else 0
            else:
                pos = max(0, min(len(t), pos + off))
        if m and m.group(4):
            if m.group(4) == "linestart":
                pos = t.rfind("\n", 0, pos) + 1
            else:
                nl = t.find("\n", pos)
                pos = len(t) if nl == -1 else nl
        return pos

    def insert(self, index, chars, *tags):
        i = self._pos(index)
        self._value = self._value[:i] + str(chars) + self._value[i:]
        self._rev += 1
        _app.changed()

    def delete(self, index1, index2=None):
        a = self._pos(index1)
        b = a + 1 if index2 is None else self._pos(index2)
        self._value = self._value[:a] + self._value[b:]
        self._rev += 1
        _app.changed()

    def get(self, index1="1.0", index2=None):
        a = self._pos(index1)
        if index2 is None:
            return self._value[a:a + 1]
        b = self._pos(index2)
        out = self._value[a:b]
        if str(index2).startswith("end") and not str(index2).startswith("end-"):
            out += "\n"
        return out

    def index(self, index):
        pos = self._pos(index)
        before = self._value[:pos]
        return "%d.%d" % (before.count("\n") + 1, len(before) - (before.rfind("\n") + 1))

    def see(self, index):
        pass

    def mark_set(self, *a):
        pass

    def tag_add(self, *a):
        pass

    def tag_config(self, *a, **kw):
        pass

    tag_configure = tag_config

    def tag_remove(self, *a):
        pass

    def tag_bind(self, *a, **kw):
        pass

    def yview(self, *a):
        pass

    yview_moveto = yview_scroll = xview = yview

    def edit_reset(self):
        pass

    def _from_page(self, v):
        self._value = str(v)
        _app.changed()

    def _extra(self):
        return {"v": self._value, "rev": self._rev}


class Listbox(Widget):
    _kind = "listbox"

    def _init(self):
        self._items = []
        self._item_opts = {}
        self._sel = []
        lv = self._opts.get("listvariable")
        if lv is not None:
            v = lv.get()
            self._items = list(v) if isinstance(v, (list, tuple)) else str(v).split()

    def _i(self, index):
        if index in (END, "end"):
            return len(self._items)
        if index in (ACTIVE, ANCHOR, "active", "anchor"):
            return self._sel[0] if self._sel else 0
        return int(index)

    def insert(self, index, *elements):
        i = self._i(index)
        self._items[i:i] = [str(e) if not isinstance(e, str) else e for e in elements]
        _app.changed()

    def delete(self, first, last=None):
        a = self._i(first)
        b = a if last is None else min(self._i(last), len(self._items) - 1)
        if last in (END, "end"):
            b = len(self._items) - 1
        del self._items[a:b + 1]
        self._item_opts = {k: v for k, v in self._item_opts.items() if k < a}
        self._sel = [s for s in self._sel if s < a]
        _app.changed()

    def get(self, first, last=None):
        if last is None:
            i = self._i(first)
            return self._items[i] if 0 <= i < len(self._items) else ""
        b = len(self._items) - 1 if last in (END, "end") else self._i(last)
        return tuple(self._items[self._i(first):b + 1])

    def size(self):
        return len(self._items)

    def curselection(self):
        return tuple(self._sel)

    def selection_set(self, first, last=None):
        a = self._i(first)
        b = a if last is None else self._i(last)
        mode = self._opts.get("selectmode", BROWSE)
        if mode in (SINGLE, BROWSE):
            self._sel = [a]
        else:
            self._sel = sorted(set(self._sel) | set(range(a, b + 1)))
        _app.changed()

    select_set = selection_set

    def selection_clear(self, first=0, last=None):
        self._sel = []
        _app.changed()

    select_clear = selection_clear

    def selection_includes(self, index):
        return self._i(index) in self._sel

    select_includes = selection_includes

    def activate(self, index):
        pass

    def see(self, index):
        pass

    def nearest(self, y):
        return 0

    def index(self, index):
        return self._i(index)

    def itemconfig(self, index, cnf=None, **kw):
        opts = dict(cnf or {}, **kw)
        self._item_opts.setdefault(self._i(index), {}).update(self._norm(opts))
        _app.changed()

    itemconfigure = itemconfig

    def itemcget(self, index, option):
        return self._item_opts.get(self._i(index), {}).get(_ALIASES.get(option, option), "")

    def yview(self, *a):
        pass

    yview_moveto = yview_scroll = xview = yview

    def _select_from_page(self, idx):
        self._sel = [int(i) for i in idx if 0 <= int(i) < len(self._items)]
        _app.changed()
        _app.dispatch(self, "virtual", "<<ListboxSelect>>", {})

    def _extra(self):
        items = []
        for i, text in enumerate(self._items):
            o = self._item_opts.get(i, {})
            item = {"t": text}
            for key in ("foreground", "background", "selectbackground", "selectforeground"):
                if o.get(key):
                    item[key] = _color(o[key])
            items.append(item)
        return {"items": items, "sel": self._sel}


class Scrollbar(Widget):
    _kind = "scrollbar"

    def set(self, *a):
        pass

    def get(self):
        return (0.0, 1.0)


class Scale(Widget):
    _kind = "scale"

    def _init(self):
        var = self._opts.get("variable")
        self._value = var.get() if var is not None else self._opts.get("from_", 0)

    def get(self):
        var = self._opts.get("variable")
        return var.get() if var is not None else self._value

    def set(self, value):
        var = self._opts.get("variable")
        if var is not None:
            var.set(value)
        self._value = value
        _app.changed()

    def _from_page(self, v):
        try:
            v = float(v)
            if float(self._opts.get("resolution", 1)) >= 1:
                v = int(v)
        except ValueError:
            return
        self.set(v)
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd, str(v))

    def _extra(self):
        return {"v": self.get()}


class OptionMenu(Widget):
    _kind = "select"

    def __init__(self, master, variable, value=None, *values, **kw):
        self._var = variable
        self._values = [v for v in ((value,) + values) if v is not None]
        cmd = kw.pop("command", None)
        Widget.__init__(self, master)
        self._opts["command"] = cmd
        self._opts["values"] = self._values

    def _from_page(self, v):
        self._var.set(v)
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd, v)

    def _extra(self):
        return {"v": str(self._var.get()), "values": [str(v) for v in self._values]}

    def __getitem__(self, key):
        if key == "menu":
            return _MenuStub(self)
        return Misc.__getitem__(self, key)


class _MenuStub:
    def __init__(self, owner):
        self.owner = owner

    def delete(self, *a):
        self.owner._values = []
        _app.changed()

    def add_command(self, label="", command=None, **kw):
        self.owner._values.append(label)
        _app.changed()


class Menu(Widget):
    _kind = "menu"

    def add_command(self, **kw):
        pass

    add_cascade = add_separator = add_checkbutton = add_radiobutton = add = add_command

    def delete(self, *a):
        pass

    def entryconfig(self, *a, **kw):
        pass

    entryconfigure = entryconfig

    def post(self, *a):
        pass

    tk_popup = unpost = post


class Menubutton(Button):
    pass


class PanedWindow(Frame):
    def add(self, child, **kw):
        child.pack(side=LEFT if self._opts.get("orient") != VERTICAL else TOP, fill=BOTH, expand=True)


# canvas
class Canvas(Widget):
    _kind = "canvas"
    _defaults = {"width": 380, "height": 265, "highlightthickness": 2}

    def _init(self):
        self._items = {}
        self._order = []
        self._item_seq = 0
        self._tag_binds = {}

    def _new(self, kind, coords, kw):
        self._item_seq += 1
        iid = self._item_seq
        flat = []
        for c in coords:
            if isinstance(c, (tuple, list)):
                for d in c:
                    flat += list(d) if isinstance(d, (tuple, list)) else [d]
            else:
                flat.append(c)
        tags = kw.pop("tags", kw.pop("tag", ()))
        if isinstance(tags, str):
            tags = tags.split()
        self._items[iid] = {"k": kind, "xy": [float(c) for c in flat], "o": self._norm(kw), "tags": list(tags)}
        self._order.append(iid)
        _app.changed()
        return iid

    def create_image(self, *args, **kw):
        return self._new("image", args, kw)

    def create_text(self, *args, **kw):
        return self._new("text", args, kw)

    def create_rectangle(self, *args, **kw):
        return self._new("rect", args, kw)

    def create_oval(self, *args, **kw):
        return self._new("oval", args, kw)

    def create_line(self, *args, **kw):
        return self._new("line", args, kw)

    def create_polygon(self, *args, **kw):
        return self._new("polygon", args, kw)

    def create_arc(self, *args, **kw):
        return self._new("arc", args, kw)

    def create_window(self, *args, **kw):
        return self._new("window", args, kw)

    def _find(self, tag):
        if tag in (ALL, "all"):
            return list(self._order)
        if isinstance(tag, int) or (isinstance(tag, str) and tag.isdigit()):
            return [int(tag)] if int(tag) in self._items else []
        return [i for i in self._order if tag in self._items[i]["tags"]]

    def itemconfig(self, tagOrId, cnf=None, **kw):
        opts = self._norm(dict(cnf or {}, **kw))
        if "tags" in opts or "tag" in opts:
            tags = opts.pop("tags", opts.pop("tag", ()))
            tags = tags.split() if isinstance(tags, str) else list(tags)
        else:
            tags = None
        for i in self._find(tagOrId):
            self._items[i]["o"].update(opts)
            if tags is not None:
                self._items[i]["tags"] = tags
        _app.changed()

    itemconfigure = itemconfig

    def itemcget(self, tagOrId, option):
        ids = self._find(tagOrId)
        return self._items[ids[0]]["o"].get(option, "") if ids else ""

    def coords(self, tagOrId, *args):
        ids = self._find(tagOrId)
        if not ids:
            return []
        if not args:
            return list(self._items[ids[0]]["xy"])
        flat = []
        for a in args:
            flat += list(a) if isinstance(a, (tuple, list)) else [a]
        self._items[ids[0]]["xy"] = [float(c) for c in flat]
        _app.changed()

    def move(self, tagOrId, dx, dy):
        for i in self._find(tagOrId):
            xy = self._items[i]["xy"]
            self._items[i]["xy"] = [v + (dx if n % 2 == 0 else dy) for n, v in enumerate(xy)]
        _app.changed()

    def moveto(self, tagOrId, x="", y=""):
        for i in self._find(tagOrId):
            xy = self._items[i]["xy"]
            if len(xy) >= 2:
                dx = float(x) - xy[0] if x != "" else 0
                dy = float(y) - xy[1] if y != "" else 0
                self._items[i]["xy"] = [v + (dx if n % 2 == 0 else dy) for n, v in enumerate(xy)]
        _app.changed()

    def delete(self, *tags):
        for tag in tags:
            for i in self._find(tag):
                self._items.pop(i, None)
                if i in self._order:
                    self._order.remove(i)
        _app.changed()

    def find_all(self):
        return tuple(self._order)

    def find_withtag(self, tag):
        return tuple(self._find(tag))

    def gettags(self, tagOrId):
        ids = self._find(tagOrId)
        return tuple(self._items[ids[0]]["tags"]) if ids else ()

    def addtag_withtag(self, newtag, tagOrId):
        for i in self._find(tagOrId):
            self._items[i]["tags"].append(newtag)

    def type(self, tagOrId):
        ids = self._find(tagOrId)
        return {"rect": "rectangle"}.get(self._items[ids[0]]["k"], self._items[ids[0]]["k"]) if ids else None

    def bbox(self, *tags):
        xs, ys = [], []
        for tag in tags or (ALL,):
            for i in self._find(tag):
                xy = self._items[i]["xy"]
                xs += xy[0::2]
                ys += xy[1::2]
        return (int(min(xs)), int(min(ys)), int(max(xs)), int(max(ys))) if xs else None

    def tag_raise(self, tagOrId, above=None):
        for i in self._find(tagOrId):
            self._order.remove(i)
            self._order.append(i)
        _app.changed()

    lift = tag_raise

    def tag_lower(self, tagOrId, below=None):
        for i in reversed(self._find(tagOrId)):
            self._order.remove(i)
            self._order.insert(0, i)
        _app.changed()

    def tag_bind(self, tagOrId, sequence=None, func=None, add=None):
        if func is not None:
            self.bind(sequence, func, add=True)

    def canvasx(self, x, gridspacing=None):
        return float(x)

    def canvasy(self, y, gridspacing=None):
        return float(y)

    def xview(self, *a):
        pass

    yview = xview_moveto = yview_moveto = xview_scroll = yview_scroll = xview

    def postscript(self, *a, **kw):
        return ""

    def _extra(self):
        items = []
        for i in self._order:
            it = self._items[i]
            o = it["o"]
            if o.get("state") == HIDDEN:
                continue
            d = {"k": it["k"], "xy": it["xy"]}
            for key in ("text", "anchor", "justify", "width", "start", "extent", "style", "arrow", "dash",
                        "smooth", "capstyle", "joinstyle", "angle"):
                if o.get(key) not in (None, ""):
                    d[key] = o[key]
            for key in ("fill", "outline"):
                if key in o:
                    d[key] = _color(o[key]) or "none"
            if o.get("font"):
                d["font"] = _font(o["font"])
            img = _app.image_ref(o.get("image"))
            if img:
                d["image"] = img
            if it["k"] == "window" and o.get("window") is not None:
                d["win"] = o["window"]._tree()
            items.append(d)
        return {"items": items}


# ── fonts ──────────────────────────────────────────────────────────────────
class _FontBase:
    pass


_fontmod = types.ModuleType("tkinter.font")


class Font(_FontBase):
    def __init__(self, root=None, font=None, name=None, exists=False, **options):
        base = _font(font) or {"f": "TkDefaultFont", "s": 9, "b": False, "i": False, "u": False, "o": False}
        self._o = {"family": base["f"], "size": base["s"], "weight": "bold" if base["b"] else "normal",
                   "slant": "italic" if base["i"] else "roman", "underline": base["u"], "overstrike": base["o"]}
        self._o.update(options)
        self.name = name or _app.new_id("font")

    def _spec(self):
        o = self._o
        return {"f": o["family"], "s": int(o["size"]), "b": o["weight"] == "bold", "i": o["slant"] == "italic",
                "u": bool(o["underline"]), "o": bool(o["overstrike"])}

    def configure(self, **kw):
        if not kw:
            return dict(self._o)
        self._o.update(kw)
        _app.changed()

    config = configure

    def cget(self, key):
        return self._o.get(key)

    def actual(self, option=None):
        return self._o.get(option) if option else dict(self._o)

    def measure(self, text, displayof=None):
        return int(len(str(text)) * abs(int(self._o["size"])) * 0.6) + 1

    def metrics(self, *options, **kw):
        size = abs(int(self._o["size"]))
        m = {"ascent": size, "descent": size // 4, "linespace": int(size * 1.3), "fixed": 0}
        return m[options[0]] if options else m

    def copy(self):
        return Font(**self._o)

    def __str__(self):
        return self.name


def _families(root=None, displayof=None):
    return ("Arial", "Courier New", "Helvetica", "Times New Roman", "Verdana", "Segoe UI")


def _nametofont(name, root=None):
    return Font(font=("Segoe UI", 9))


_fontmod.Font = Font
_fontmod.families = _families
_fontmod.names = lambda root=None: ("TkDefaultFont", "TkTextFont", "TkFixedFont")
_fontmod.nametofont = _nametofont
_fontmod.NORMAL, _fontmod.BOLD, _fontmod.ITALIC, _fontmod.ROMAN = "normal", "bold", "italic", "roman"


# ── dialogs: messagebox, simpledialog, filedialog, colorchooser ────────────
def _ask(spec):
    _app.render()
    raw = _pyterm.dialog(json.dumps(spec))
    if raw is None:
        return None
    return json.loads(raw).get("v")


def _msg(icon, buttons, default_title):
    def show(title=None, message=None, **options):
        text = str(message or "")
        if options.get("detail"):
            text += "\n\n" + str(options["detail"])
        return _ask({"kind": "msg", "title": str(title or default_title), "message": text,
                     "icon": icon, "buttons": buttons})
    return show


_mb = types.ModuleType("tkinter.messagebox")
_mb.ERROR, _mb.INFO, _mb.QUESTION, _mb.WARNING = "error", "info", "question", "warning"
_mb.ABORTRETRYIGNORE, _mb.OK, _mb.OKCANCEL, _mb.RETRYCANCEL, _mb.YESNO, _mb.YESNOCANCEL = (
    "abortretryignore", "ok", "okcancel", "retrycancel", "yesno", "yesnocancel")
_mb.ABORT, _mb.RETRY, _mb.IGNORE, _mb.CANCEL, _mb.YES, _mb.NO = "abort", "retry", "ignore", "cancel", "yes", "no"


def _mb_wrap(icon, buttons, convert):
    show = _msg(icon, buttons, "")

    def fn(title=None, message=None, **options):
        return convert(show(title, message, **options))
    return fn


_mb.showinfo = _mb_wrap("info", ["OK"], lambda v: "ok")
_mb.showwarning = _mb_wrap("warning", ["OK"], lambda v: "ok")
_mb.showerror = _mb_wrap("error", ["OK"], lambda v: "ok")
_mb.askquestion = _mb_wrap("question", ["Yes", "No"], lambda v: "yes" if v == "Yes" else "no")
_mb.askyesno = _mb_wrap("question", ["Yes", "No"], lambda v: v == "Yes")
_mb.askokcancel = _mb_wrap("question", ["OK", "Cancel"], lambda v: v == "OK")
_mb.askretrycancel = _mb_wrap("warning", ["Retry", "Cancel"], lambda v: v == "Retry")
_mb.askyesnocancel = _mb_wrap("question", ["Yes", "No", "Cancel"],
                              lambda v: True if v == "Yes" else (False if v == "No" else None))
messagebox = _mb

_sd = types.ModuleType("tkinter.simpledialog")


def _askstring(title, prompt, **kw):
    v = _ask({"kind": "text", "title": str(title), "prompt": str(prompt), "default": kw.get("initialvalue")})
    return None if v is None else str(v)


def _asknum(cast):
    def fn(title, prompt, **kw):
        while True:
            v = _ask({"kind": "num", "title": str(title), "prompt": str(prompt), "default": kw.get("initialvalue")})
            if v is None:
                return None
            try:
                n = cast(v)
            except ValueError:
                continue
            if (kw.get("minvalue") is None or n >= kw["minvalue"]) and (kw.get("maxvalue") is None or n <= kw["maxvalue"]):
                return n
    return fn


_sd.askstring = _askstring
_sd.askinteger = _asknum(lambda v: int(float(v)))
_sd.askfloat = _asknum(float)
simpledialog = _sd

_fd = types.ModuleType("tkinter.filedialog")


def _no_files(*a, **kw):
    _ask({"kind": "msg", "title": "Files", "message": "Picking files from your computer isn't available in this demo.",
          "icon": "info", "buttons": ["OK"]})
    return ""


for _n in ("askopenfilename", "asksaveasfilename", "askdirectory"):
    setattr(_fd, _n, _no_files)
_fd.askopenfilenames = lambda *a, **kw: ()
_fd.askopenfile = _fd.asksaveasfile = lambda *a, **kw: None
filedialog = _fd

_cc = types.ModuleType("tkinter.colorchooser")
_cc.askcolor = lambda color=None, **kw: (None, None)
colorchooser = _cc

_const = types.ModuleType("tkinter.constants")


# ── ttk: the themed widgets, drawn like the classic ones ───────────────────
_ttk = types.ModuleType("tkinter.ttk")


class _TtkStyle:
    def __init__(self, master=None):
        pass

    def configure(self, style, query_opt=None, **kw):
        return {}

    def map(self, style, query_opt=None, **kw):
        return {}

    def theme_use(self, name=None):
        return "default"

    def theme_names(self):
        return ("default",)

    def layout(self, *a, **kw):
        return []

    def lookup(self, *a, **kw):
        return ""

    def element_create(self, *a, **kw):
        pass


class _TtkMixin:
    def _init(self):
        self._opts.pop("style", None)
        self._opts.pop("bootstyle", None)

    def state(self, statespec=None):
        if statespec:
            for s in statespec:
                if s == "disabled":
                    self._opts["state"] = DISABLED
                elif s == "!disabled":
                    self._opts["state"] = NORMAL
            _app.changed()
        return ()

    def instate(self, statespec, callback=None):
        return False


def _ttk_class(base, name, defaults=None):
    cls = type(name, (_TtkMixin, base), {"_defaults": dict(base._defaults, **(defaults or {}))})
    return cls


class _Combobox(Entry):
    _kind = "combo"

    def current(self, newindex=None):
        values = list(self._opts.get("values") or [])
        if newindex is None:
            return values.index(self.get()) if self.get() in values else -1
        self.delete(0, END)
        self.insert(0, values[newindex])

    def set(self, value):
        self.delete(0, END)
        self.insert(0, value)

    def _from_page(self, v):
        Entry._from_page(self, v)
        _app.dispatch(self, "virtual", "<<ComboboxSelected>>", {})


class _Progressbar(Widget):
    _kind = "progress"

    def _extra(self):
        var = self._opts.get("variable")
        value = var.get() if var is not None else self._opts.get("value", 0)
        return {"v": value, "max": self._opts.get("maximum", 100)}

    def step(self, amount=1.0):
        self._opts["value"] = (float(self._opts.get("value", 0)) + amount) % float(self._opts.get("maximum", 100))
        _app.changed()

    def start(self, interval=None):
        pass

    def stop(self):
        pass


class _Separator(Widget):
    _kind = "separator"


class _Notebook(Frame):
    def add(self, child, text="", **kw):
        child.pack(fill=BOTH, expand=True)

    def select(self, tab_id=None):
        return ""


class _Treeview(Widget):
    _kind = "listbox"

    def _init(self):
        self._rows = []
        self._sel = []
        self._items = []
        self._item_opts = {}

    def heading(self, column, **kw):
        pass

    def column(self, column, **kw):
        pass

    def insert(self, parent, index, iid=None, **kw):
        values = kw.get("values") or ()
        text = kw.get("text", "")
        row_id = iid or _app.new_id("I")
        self._rows.append((row_id, " | ".join([str(text)] * bool(text) + [str(v) for v in values])))
        self._items = [r[1] for r in self._rows]
        _app.changed()
        return row_id

    def delete(self, *items):
        self._rows = [r for r in self._rows if r[0] not in items]
        self._items = [r[1] for r in self._rows]
        _app.changed()

    def get_children(self, item=None):
        return tuple(r[0] for r in self._rows)

    def selection(self):
        return tuple(self._rows[i][0] for i in self._sel if i < len(self._rows))

    def item(self, item, option=None, **kw):
        for r in self._rows:
            if r[0] == item:
                return {"text": "", "values": r[1].split(" | ")}
        return {}

    def focus(self, item=None):
        sel = self.selection()
        return sel[0] if sel else ""

    def _select_from_page(self, idx):
        self._sel = [int(i) for i in idx]
        _app.changed()
        _app.dispatch(self, "virtual", "<<TreeviewSelect>>", {})

    def _extra(self):
        return {"items": [{"t": t} for t in self._items], "sel": self._sel}


_ttk.Style = _TtkStyle
_ttk.Button = _ttk_class(Button, "Button")
_ttk.Label = _ttk_class(Label, "Label")
_ttk.Entry = _ttk_class(Entry, "Entry")
_ttk.Frame = _ttk_class(Frame, "Frame")
_ttk.LabelFrame = _ttk.Labelframe = _ttk_class(LabelFrame, "LabelFrame")
_ttk.Checkbutton = _ttk_class(Checkbutton, "Checkbutton")
_ttk.Radiobutton = _ttk_class(Radiobutton, "Radiobutton")
_ttk.Scale = _ttk_class(Scale, "Scale")
_ttk.Scrollbar = _ttk_class(Scrollbar, "Scrollbar")
_ttk.Spinbox = _ttk_class(Entry, "Spinbox")
_ttk.Combobox = _ttk_class(_Combobox, "Combobox")
_ttk.Progressbar = _ttk_class(_Progressbar, "Progressbar")
_ttk.Separator = _ttk_class(_Separator, "Separator")
_ttk.Notebook = _ttk_class(_Notebook, "Notebook")
_ttk.Treeview = _ttk_class(_Treeview, "Treeview")
_ttk.OptionMenu = OptionMenu
_ttk.Menubutton = _ttk_class(Button, "Menubutton")
_ttk.Sizegrip = _ttk_class(_Separator, "Sizegrip")
_ttk.PanedWindow = _ttk.Panedwindow = PanedWindow
ttk = _ttk

_st = types.ModuleType("tkinter.scrolledtext")
_st.ScrolledText = Text
scrolledtext = _st

_dnd = types.ModuleType("tkinter.dnd")

# names that `from tkinter import *` brings in
_SUBMODULES = {
    "messagebox": _mb, "simpledialog": _sd, "filedialog": _fd, "colorchooser": _cc, "font": _fontmod,
    "ttk": _ttk, "scrolledtext": _st, "constants": _const, "dnd": _dnd,
}
font = _fontmod


def mainloop(n=0):
    if _default_root is not None:
        _default_root.mainloop()


def NoDefaultRoot():
    global _support_default_root
    _support_default_root = False


def getint(s):
    return int(s)


def getdouble(s):
    return float(s)


def getboolean(s):
    return str(s).lower() in ("1", "true", "yes", "on")


def image_names():
    return tuple(_app.images)


def _finish():
    _app.finish()


__all__ = [n for n, v in list(globals().items())
           if not n.startswith("_") and not isinstance(v, types.ModuleType)
           and n not in ("base64", "json", "re", "sys", "traceback", "types", "wantobjects")]
for _n in __all__:
    if _n.isupper() or _n in ("TRUE", "FALSE", "YES", "NO"):
        setattr(_const, _n, globals()[_n])
for _name, _mod in _SUBMODULES.items():
    sys.modules["tkinter." + _name] = _mod
    _mod.__package__ = "tkinter"
sys.modules.setdefault("Tkinter", sys.modules[__name__])
sys.modules.setdefault("_tkinter", types.ModuleType("_tkinter"))
