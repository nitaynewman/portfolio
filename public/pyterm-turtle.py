"""A browser stand-in for Python's turtle module, for the site's "Try it" terminal.

The real module draws with Tkinter, which doesn't exist in the browser. This one
keeps the same API, sends what's on screen to the page to draw on a <canvas>, and
gets key presses and clicks back from the page while the program runs, including
while it's inside `time.sleep()` or a `while` loop that calls `screen.update()`.
"""
import base64
import json
import math
import os
import time as _time
import traceback

import _pyterm

__all__ = ["Screen", "Turtle", "RawTurtle", "Pen", "RawPen", "Vec2D", "Terminator", "TurtleGraphicsError"]

_real_sleep = _time.sleep
_RENDER_EVERY = 0.016  # with tracer on, redraw at most ~60 times a second


class Terminator(Exception):
    """Raised when the window is closed (bye / exitonclick)."""


class TurtleGraphicsError(Exception):
    pass


class Vec2D(tuple):
    def __new__(cls, x, y):
        return tuple.__new__(cls, (x, y))

    def __add__(self, other):
        return Vec2D(self[0] + other[0], self[1] + other[1])

    def __sub__(self, other):
        return Vec2D(self[0] - other[0], self[1] - other[1])

    def __mul__(self, other):
        if isinstance(other, (tuple, list)):
            return self[0] * other[0] + self[1] * other[1]
        return Vec2D(self[0] * other, self[1] * other)

    def __rmul__(self, other):
        return Vec2D(self[0] * other, self[1] * other)

    def __neg__(self):
        return Vec2D(-self[0], -self[1])

    def __abs__(self):
        return math.hypot(self[0], self[1])

    def rotate(self, angle):
        a = math.radians(angle)
        c, s = math.cos(a), math.sin(a)
        return Vec2D(self[0] * c - self[1] * s, self[0] * s + self[1] * c)

    def __getnewargs__(self):
        return (self[0], self[1])

    def __repr__(self):
        return "(%.2f,%.2f)" % self


def _color_arg(args):
    if len(args) == 1:
        return args[0]
    if len(args) == 3:
        return tuple(args)
    raise TurtleGraphicsError("bad color arguments: %r" % (args,))


def _xy(x, y=None):
    if y is None:
        x, y = x
    return float(x), float(y)


class _Screen:
    def __init__(self):
        self._w, self._h = 800, 600
        self._bg = "white"
        self._bgpic = None
        self._title = "Python Turtle Graphics"
        self._tracer = 1
        self._turtles = []
        self._items = []  # drawings in creation order: dicts with an "o" (owner) key
        self._keys = {}
        self._keys_up = {}
        self._click = None
        self._timers = []  # [due, fn]
        self._shapes = {}  # name -> {"img": name} or {"poly": [...]}
        self._sent_images = set()
        self._colormode = 1.0
        self._dirty = True
        self._last_render = 0.0
        self._ids = 0

    # ── drawing to the page ──────────────────────────────────────────────
    def _css(self, color):
        if isinstance(color, (tuple, list)) and len(color) == 3:
            r, g, b = color
            if self._colormode == 1.0:
                r, g, b = (round(c * 255) for c in (r, g, b))
            return "rgb(%d,%d,%d)" % (int(r), int(g), int(b))
        return str(color)

    def _changed(self):
        self._dirty = True
        if self._tracer and _time.monotonic() - self._last_render >= _RENDER_EVERY:
            self._render()

    def _send_image(self, name):
        if name in self._sent_images:
            return
        with open(name, "rb") as f:
            data = base64.b64encode(f.read()).decode("ascii")
        ext = os.path.splitext(name)[1].lower().lstrip(".") or "gif"
        mime = "image/jpeg" if ext in ("jpg", "jpeg") else "image/" + ext
        _pyterm.send("image", json.dumps({"name": name, "url": "data:%s;base64,%s" % (mime, data)}))
        self._sent_images.add(name)

    def _render(self):
        css = self._css
        turtles = []
        for t in self._turtles:
            if not t._visible:
                continue
            shape = self._shapes.get(t._shape, {})
            turtles.append({
                "x": t._x, "y": t._y, "h": t._h, "shape": t._shape,
                "img": shape.get("img"), "poly": shape.get("poly"),
                "c": css(t._pencolor), "f": css(t._fillcolor),
                "sw": t._sw, "sl": t._sl, "o": t._outline,
            })
        scene = {
            "w": self._w, "h": self._h, "bg": css(self._bg), "bgpic": self._bgpic,
            "title": self._title, "items": self._items, "turtles": turtles,
        }
        _pyterm.send("scene", json.dumps(scene, default=float))
        self._dirty = False
        self._last_render = _time.monotonic()

    # ── events from the page ─────────────────────────────────────────────
    def _call(self, fn, *args):
        try:
            fn(*args)
        except (Terminator, SystemExit, KeyboardInterrupt):
            raise
        except Exception:
            traceback.print_exc()

    def _handle(self, events):
        for ev in events:
            kind = ev.get("t")
            if kind in ("key", "keyup"):
                table = self._keys if kind == "key" else self._keys_up
                key = ev.get("k", "")
                fn = table.get(key) or table.get(key.lower()) or table.get(None)
                if fn:
                    self._call(fn)
            elif kind == "click" and self._click:
                self._call(self._click, ev.get("x", 0), ev.get("y", 0))
            elif kind == "close":
                raise Terminator()
        now = _time.monotonic()
        due = [t for t in self._timers if t[0] <= now]
        if due:
            self._timers = [t for t in self._timers if t[0] > now]
            for _, fn in sorted(due, key=lambda t: t[0]):
                self._call(fn)

    def _pump(self, ms):
        """Wait ms milliseconds (without busy-waiting) and handle what happened meanwhile."""
        end = _time.monotonic() + ms / 1000.0
        while True:
            if self._dirty:
                self._render()
            left = end - _time.monotonic()
            if self._timers:
                left = min(left, min(t[0] for t in self._timers) - _time.monotonic())
            wait = max(0, int(left * 1000))
            raw = _pyterm.tick(wait)
            if raw is None:  # no event channel: just wait
                _real_sleep(wait / 1000.0)
                raw = "[]"
            self._handle(json.loads(raw))
            if _time.monotonic() >= end:
                return

    # ── public API ───────────────────────────────────────────────────────
    def setup(self, width=0.5, height=0.75, startx=None, starty=None):
        self._w = int(width * 1280) if isinstance(width, float) and width <= 1 else int(width)
        self._h = int(height * 900) if isinstance(height, float) and height <= 1 else int(height)
        self._changed()

    def screensize(self, canvwidth=None, canvheight=None, bg=None):
        if canvwidth is None and canvheight is None and bg is None:
            return self._w, self._h
        if canvwidth:
            self._w = int(canvwidth)
        if canvheight:
            self._h = int(canvheight)
        if bg is not None:
            self._bg = bg
        self._changed()

    def window_width(self):
        return self._w

    def window_height(self):
        return self._h

    def bgcolor(self, *args):
        if not args:
            return self._bg
        self._bg = _color_arg(args)
        self._changed()

    def bgpic(self, picname=None):
        if picname is None:
            return self._bgpic or "nopic"
        if picname == "nopic":
            self._bgpic = None
        else:
            self._send_image(picname)
            self._bgpic = picname
        self._changed()

    def title(self, titlestring):
        self._title = str(titlestring)
        self._changed()

    def tracer(self, n=None, delay=None):
        if n is None:
            return self._tracer
        self._tracer = int(n)
        if self._tracer:
            self._render()

    def delay(self, delay=None):
        return 0 if delay is None else None

    def update(self):
        self._render()
        self._pump(0)

    def colormode(self, cmode=None):
        if cmode is None:
            return self._colormode
        self._colormode = 1.0 if cmode == 1.0 else 255

    def mode(self, mode=None):
        return "standard" if mode is None else None

    def register_shape(self, name, shape=None):
        if shape is None:
            self._send_image(name)
            self._shapes[name] = {"img": name}
        else:
            self._shapes[name] = {"poly": [list(map(float, p)) for p in shape]}

    addshape = register_shape

    def getshapes(self):
        return sorted(["arrow", "blank", "circle", "classic", "square", "triangle", "turtle"] + list(self._shapes))

    def turtles(self):
        return list(self._turtles)

    def listen(self, xdummy=None, ydummy=None):
        pass

    def onkey(self, fun, key=None):
        self._keys_up[key] = fun  # real turtle: onkey == onkeyrelease
        self._keys[key] = fun  # fire on press too, so held keys repeat like in a game
        if fun is None:
            self._keys.pop(key, None)
            self._keys_up.pop(key, None)

    onkeyrelease = onkey

    def onkeypress(self, fun, key=None):
        if fun is None:
            self._keys.pop(key, None)
        else:
            self._keys[key] = fun

    def onclick(self, fun, btn=1, add=None):
        self._click = fun

    onscreenclick = onclick

    def ontimer(self, fun, t=0):
        self._timers.append([_time.monotonic() + t / 1000.0, fun])

    def mainloop(self):
        self._render()
        while True:
            self._pump(50)

    done = mainloop

    def exitonclick(self):
        def _bye(x, y):
            self.bye()
        self._click = _bye
        self.mainloop()

    def bye(self):
        raise Terminator()

    def textinput(self, title, prompt):
        self._render()
        raw = _pyterm.dialog(json.dumps({"title": str(title), "prompt": str(prompt), "kind": "text"}))
        if raw is None:
            return None
        return json.loads(raw).get("v")

    def numinput(self, title, prompt, default=None, minval=None, maxval=None):
        self._render()
        while True:
            spec = {"title": str(title), "prompt": str(prompt), "kind": "num",
                    "default": default, "min": minval, "max": maxval}
            raw = _pyterm.dialog(json.dumps(spec))
            value = None if raw is None else json.loads(raw).get("v")
            if value is None:
                return None
            try:
                number = float(value)
            except ValueError:
                continue
            if (minval is None or number >= minval) and (maxval is None or number <= maxval):
                return number

    def clear(self):
        self._items = []
        self._turtles = []
        self._keys, self._keys_up, self._timers, self._click = {}, {}, [], None
        self._bg, self._bgpic = "white", None
        self._changed()

    clearscreen = clear

    def reset(self):
        for t in self._turtles:
            Turtle.reset(t)

    resetscreen = reset

    def getcanvas(self):
        raise TurtleGraphicsError("there's no Tk canvas in the browser")

    def _finish(self):
        if self._dirty or self._turtles:
            self._render()


_screen = None


def Screen():
    global _screen
    if _screen is None:
        _screen = _Screen()
        _time.sleep = _sleep  # sleeping now also delivers key presses
    return _screen


def _sleep(secs):
    if _screen is None:
        return _real_sleep(secs)
    _screen._pump(max(0.0, float(secs)) * 1000.0)


class Turtle:
    _pen = None

    def __init__(self, shape="classic", undobuffersize=1000, visible=True):
        s = self._screen = Screen()
        s._ids += 1
        self._id = s._ids
        s._turtles.append(self)
        self._shape = shape
        self._visible = visible
        self._init_state()
        s._changed()

    def _init_state(self):
        self._x = self._y = 0.0
        self._h = 0.0
        self._down = True
        self._pensize = 1
        self._pencolor = "black"
        self._fillcolor = "black"
        self._sw = self._sl = 1.0
        self._outline = 1
        self._speed = 3
        self._line = None
        self._fillpts = None

    # ── movement ────────────────────────────────────────────────────────
    def _moveto(self, x, y):
        x, y = float(x), float(y)
        if self._down:
            if self._line is None or self._line["pts"][-1] != [self._x, self._y]:
                self._line = {"o": self._id, "k": "l", "pts": [[self._x, self._y]],
                              "c": self._screen._css(self._pencolor), "w": self._pensize}
                self._screen._items.append(self._line)
            self._line["pts"].append([x, y])
        if self._fillpts is not None:
            self._fillpts.append([x, y])
        self._x, self._y = x, y
        self._screen._changed()

    def forward(self, distance):
        a = math.radians(self._h)
        self._moveto(self._x + distance * math.cos(a), self._y + distance * math.sin(a))

    fd = forward

    def back(self, distance):
        self.forward(-distance)

    bk = backward = back

    def left(self, angle):
        self._h = (self._h + angle) % 360
        self._screen._changed()

    lt = left

    def right(self, angle):
        self.left(-angle)

    rt = right

    def goto(self, x, y=None):
        self._moveto(*_xy(x, y))

    setpos = setposition = goto

    def setx(self, x):
        self._moveto(x, self._y)

    def sety(self, y):
        self._moveto(self._x, y)

    def setheading(self, to_angle):
        self._h = float(to_angle) % 360
        self._screen._changed()

    seth = setheading

    def home(self):
        self.goto(0, 0)
        self.setheading(0)

    def circle(self, radius, extent=None, steps=None):
        if extent is None:
            extent = 360
        frac = abs(extent) / 360.0
        if steps is None:
            steps = 1 + int(min(11 + abs(radius) / 6.0, 59.0) * frac)
        w = extent / steps
        w2 = 0.5 * w
        length = 2.0 * radius * math.sin(math.radians(w2))
        if radius < 0:
            length, w, w2 = -length, -w, -w2
        tracer = self._screen._tracer
        self._screen._tracer = 0
        self.left(w2)
        for _ in range(steps):
            self.forward(length)
            self.left(w)
        self.left(-w2)
        self._screen._tracer = tracer
        self._screen._changed()

    def speed(self, speed=None):
        if speed is None:
            return self._speed
        self._speed = speed

    # ── state ───────────────────────────────────────────────────────────
    def position(self):
        return Vec2D(self._x, self._y)

    pos = position

    def xcor(self):
        return self._x

    def ycor(self):
        return self._y

    def heading(self):
        return self._h

    def towards(self, x, y=None):
        if isinstance(x, Turtle):
            x, y = x._x, x._y
        x, y = _xy(x, y)
        return math.degrees(math.atan2(y - self._y, x - self._x)) % 360

    def distance(self, x, y=None):
        if isinstance(x, Turtle):
            x, y = x._x, x._y
        x, y = _xy(x, y)
        return math.hypot(x - self._x, y - self._y)

    def degrees(self, fullcircle=360.0):
        pass

    def radians(self):
        pass

    # ── pen ─────────────────────────────────────────────────────────────
    def pendown(self):
        self._down = True

    pd = down = pendown

    def penup(self):
        self._down = False
        self._line = None

    pu = up = penup

    def isdown(self):
        return self._down

    def pensize(self, width=None):
        if width is None:
            return self._pensize
        self._pensize = width
        self._line = None

    width = pensize

    def pencolor(self, *args):
        if not args:
            return self._pencolor
        self._pencolor = _color_arg(args)
        self._line = None
        self._screen._changed()

    def fillcolor(self, *args):
        if not args:
            return self._fillcolor
        self._fillcolor = _color_arg(args)
        self._screen._changed()

    def color(self, *args):
        if not args:
            return self._pencolor, self._fillcolor
        if len(args) == 2:
            self._pencolor, self._fillcolor = args
        else:
            self._pencolor = self._fillcolor = _color_arg(args)
        self._line = None
        self._screen._changed()

    def filling(self):
        return self._fillpts is not None

    def begin_fill(self):
        self._fillpts = [[self._x, self._y]]

    def end_fill(self):
        if self._fillpts and len(self._fillpts) > 2:
            css = self._screen._css
            poly = {"o": self._id, "k": "p", "pts": self._fillpts, "f": css(self._fillcolor),
                    "c": css(self._pencolor), "w": self._pensize if self._down else 0}
            # the fill goes under the outline that was drawn while filling
            items = self._screen._items
            idx = len(items)
            while idx > 0 and items[idx - 1].get("o") == self._id and items[idx - 1].get("k") == "l":
                idx -= 1
            items.insert(idx, poly)
        self._fillpts = None
        self._screen._changed()

    def dot(self, size=None, *color):
        if size is None:
            size = max(self._pensize + 4, 2 * self._pensize)
        c = _color_arg(color) if color else self._pencolor
        self._screen._items.append({"o": self._id, "k": "d", "x": self._x, "y": self._y,
                                    "r": size / 2.0, "c": self._screen._css(c)})
        self._screen._changed()

    def write(self, arg, move=False, align="left", font=("Arial", 8, "normal")):
        font = tuple(font) + ("Arial", 8, "normal")[len(tuple(font)):]
        self._screen._items.append({"o": self._id, "k": "t", "x": self._x, "y": self._y, "s": str(arg),
                                    "a": align, "f": [str(font[0]), float(font[1]), str(font[2])],
                                    "c": self._screen._css(self._pencolor)})
        self._screen._changed()

    def stamp(self):
        s = self._screen
        shape = s._shapes.get(self._shape, {})
        s._ids += 1
        s._items.append({"o": self._id, "k": "s", "id": s._ids, "x": self._x, "y": self._y, "h": self._h,
                         "shape": self._shape, "img": shape.get("img"), "poly": shape.get("poly"),
                         "c": s._css(self._pencolor), "f": s._css(self._fillcolor),
                         "sw": self._sw, "sl": self._sl, "o2": self._outline})
        s._changed()
        return s._ids

    def clearstamp(self, stampid):
        self._screen._items = [i for i in self._screen._items if i.get("id") != stampid]
        self._screen._changed()

    def clearstamps(self, n=None):
        mine = [i for i in self._screen._items if i.get("k") == "s" and i.get("o") == self._id]
        drop = mine if n is None else (mine[:n] if n >= 0 else mine[n:])
        ids = {i["id"] for i in drop}
        self._screen._items = [i for i in self._screen._items if i.get("id") not in ids]
        self._screen._changed()

    def clear(self):
        self._screen._items = [i for i in self._screen._items if i.get("o") != self._id]
        self._line = None
        self._screen._changed()

    def reset(self):
        self.clear()
        self._init_state()
        self._screen._changed()

    # ── look ────────────────────────────────────────────────────────────
    def shape(self, name=None):
        if name is None:
            return self._shape
        self._shape = name
        self._screen._changed()

    def shapesize(self, stretch_wid=None, stretch_len=None, outline=None):
        if stretch_wid is None and stretch_len is None and outline is None:
            return self._sw, self._sl, self._outline
        if stretch_wid is not None:
            self._sw = float(stretch_wid)
            if stretch_len is None:
                self._sl = float(stretch_wid)
        if stretch_len is not None:
            self._sl = float(stretch_len)
        if outline is not None:
            self._outline = outline
        self._screen._changed()

    turtlesize = shapesize

    def showturtle(self):
        self._visible = True
        self._screen._changed()

    st = showturtle

    def hideturtle(self):
        self._visible = False
        self._screen._changed()

    ht = hideturtle

    def isvisible(self):
        return self._visible

    def tilt(self, angle):
        pass

    def settiltangle(self, angle):
        pass

    def setundobuffer(self, size):
        pass

    def undo(self):
        pass

    def onclick(self, fun, btn=1, add=None):
        pass

    onrelease = ondrag = onclick

    def getscreen(self):
        return self._screen

    def getturtle(self):
        return self

    getpen = getturtle

    def clone(self):
        t = Turtle(self._shape, visible=self._visible)
        for k, v in self.__dict__.items():
            if k not in ("_id", "_line"):
                setattr(t, k, v)
        return t


RawTurtle = RawPen = Pen = Turtle


def _getpen():
    if Turtle._pen is None:
        Turtle._pen = Turtle()
    return Turtle._pen


def getscreen():
    return Screen()


getturtle = getpen = _getpen


def _make_turtle_fn(name):
    def fn(*args, **kwargs):
        return getattr(_getpen(), name)(*args, **kwargs)
    fn.__name__ = name
    return fn


def _make_screen_fn(name):
    def fn(*args, **kwargs):
        return getattr(Screen(), name)(*args, **kwargs)
    fn.__name__ = name
    return fn


for _name in ["back", "backward", "begin_fill", "bk", "circle", "clear", "clearstamp", "clearstamps", "clone",
              "color", "degrees", "distance", "dot", "down", "end_fill", "fd", "fillcolor", "filling", "forward",
              "goto", "heading", "hideturtle", "home", "ht", "isdown", "isvisible", "left", "lt", "pd", "pencolor",
              "pendown", "pensize", "penup", "pos", "position", "pu", "radians", "reset", "right", "rt", "seth",
              "setheading", "setpos", "setposition", "setx", "sety", "shape", "shapesize", "showturtle", "speed",
              "st", "stamp", "towards", "turtlesize", "up", "width", "write", "xcor", "ycor", "tilt"]:
    globals()[_name] = _make_turtle_fn(_name)

for _name in ["addshape", "bgcolor", "bgpic", "bye", "clearscreen", "colormode", "delay", "exitonclick",
              "getshapes", "listen", "mainloop", "mode", "numinput", "onkey", "onkeypress", "onkeyrelease",
              "onscreenclick", "ontimer", "register_shape", "resetscreen", "screensize", "setup", "textinput",
              "title", "tracer", "turtles", "update", "window_height", "window_width"]:
    globals()[_name] = _make_screen_fn(_name)

done = mainloop  # noqa: F821  (defined in the loop above)
