"""A browser stand-in for customtkinter, built on the site's tkinter stand-in.

Same widget names and options as customtkinter (CTkButton, CTkEntry, fg_color,
corner_radius, ...). Sizes and font sizes are in pixels, as in customtkinter.
"""
import tkinter as _tk
from tkinter import _app, _photo_from_pil, END, DISABLED, NORMAL  # noqa: F401

__version__ = "5.2.2"

# customtkinter follows the system theme; these programs were made in dark mode
_MODE = {"mode": "dark"}
_BLUE = ("#3B8ED0", "#1F6AA5")
_HOVER = ("#36719F", "#144870")


def set_appearance_mode(mode):
    _MODE["mode"] = str(mode).lower()


def get_appearance_mode():
    return "Light" if _MODE["mode"] == "light" else "Dark"


def _pick(value):
    """customtkinter (light, dark) colour pairs -> the one for the current mode."""
    if isinstance(value, (tuple, list)) and len(value) == 2:
        return value[0] if _MODE["mode"] == "light" else value[1]
    return value


def set_default_color_theme(theme):
    pass


def set_widget_scaling(value):
    pass


def set_window_scaling(value):
    pass


def deactivate_automatic_dpi_awareness():
    pass


class CTkFont:
    def __init__(self, family="Roboto", size=13, weight="normal", slant="roman", underline=False, overstrike=False):
        self._o = {"family": family, "size": size, "weight": weight, "slant": slant,
                   "underline": underline, "overstrike": overstrike}

    def configure(self, **kw):
        self._o.update(kw)
        _app.changed()

    def cget(self, key):
        return self._o.get(key)

    def measure(self, text):
        return int(len(str(text)) * self._o["size"] * 0.6)

    def _tuple(self):
        styles = []
        if self._o["weight"] == "bold":
            styles.append("bold")
        if self._o["slant"] == "italic":
            styles.append("italic")
        if self._o["underline"]:
            styles.append("underline")
        return (self._o["family"], self._o["size"], " ".join(styles))


class CTkImage:
    def __init__(self, light_image=None, dark_image=None, size=(20, 20)):
        self._light, self._dark, self._size = light_image, dark_image, size
        self._build()

    def _build(self):
        src = self._light or self._dark
        self._tk_image = _photo_from_pil(src, self._size) if src is not None else None
        if self._tk_image is not None:
            self._tk_image._ctk = True
        self.name = self._tk_image.name if self._tk_image else ""

    def configure(self, **kw):
        self._light = kw.get("light_image", self._light)
        self._dark = kw.get("dark_image", self._dark)
        self._size = kw.get("size", self._size)
        self._build()
        _app.changed()

    def cget(self, key):
        return {"light_image": self._light, "dark_image": self._dark, "size": self._size}.get(key)


def _ctk_opts(kw):
    """customtkinter option names -> what the page draws; fonts become tk tuples."""
    out = dict(kw)
    f = out.get("font")
    if isinstance(f, CTkFont):
        out["font"] = f._tuple()
    elif f is None:
        out.pop("font", None)
    for key in ("fg_color", "bg_color", "text_color", "hover_color", "border_color", "placeholder_text_color",
                "button_color", "progress_color"):
        if key in out:
            out[key] = _pick(out[key])
    return out


class _CTkMixin:
    _px = True
    _ctk_defaults = {}

    def _init(self):
        merged = dict(self._ctk_defaults)
        merged.update({k: v for k, v in self._opts.items() if v is not None})
        self._opts = _ctk_opts(merged)
        if hasattr(super(), "_init"):
            super()._init()

    def _set_opts(self, kw):
        self._opts.update(_ctk_opts(kw))


class CTk(_tk.Tk):
    _px = True

    def __init__(self, fg_color=None, **kw):
        super().__init__()
        self._opts["background"] = _tk._color(_pick(fg_color or ("gray92", "gray14")))

    def _set_opts(self, kw):
        if "fg_color" in kw:
            kw["background"] = _pick(kw.pop("fg_color"))
        self._opts.update(kw)


class CTkToplevel(_tk.Toplevel):
    _px = True

    def __init__(self, master=None, fg_color=None, **kw):
        super().__init__(master, **kw)
        self._opts["background"] = _tk._color(_pick(fg_color or ("gray92", "gray14")))


class CTkFrame(_CTkMixin, _tk.Frame):
    _ctk_defaults = {"fg_color": ("#dbdbdb", "#2b2b2b"), "corner_radius": 6, "width": 200, "height": 200}


class CTkScrollableFrame(_CTkMixin, _tk.Frame):
    _kind = "scrollframe"
    _ctk_defaults = {"fg_color": ("#dbdbdb", "#2b2b2b"), "corner_radius": 6, "width": 200, "height": 200}

    def _init(self):
        super()._init()
        self._label = self._opts.pop("label_text", "")


class CTkLabel(_CTkMixin, _tk.Label):
    _ctk_defaults = {"fg_color": "transparent", "text_color": ("gray10", "#DCE4EE"), "width": 0, "height": 28,
                     "corner_radius": 0, "font": ("Roboto", 13)}


class CTkButton(_CTkMixin, _tk.Button):
    _ctk_defaults = {"fg_color": _BLUE, "hover_color": _HOVER, "text_color": "#ffffff", "width": 140, "height": 28,
                     "corner_radius": 6, "font": ("Roboto", 13), "text": "CTkButton"}


class CTkEntry(_CTkMixin, _tk.Entry):
    _ctk_defaults = {"fg_color": ("#F9F9FA", "#343638"), "text_color": ("gray10", "#DCE4EE"),
                     "border_color": ("#979DA2", "#565B5E"), "border_width": 2, "width": 140, "height": 28,
                     "corner_radius": 6, "font": ("Roboto", 13), "placeholder_text_color": ("gray52", "gray62")}


class CTkTextbox(_CTkMixin, _tk.Text):
    _ctk_defaults = {"fg_color": ("#F9F9FA", "#1D1E1E"), "text_color": ("gray10", "#DCE4EE"), "width": 200,
                     "height": 200, "corner_radius": 6, "font": ("Roboto", 13)}


class CTkCheckBox(_CTkMixin, _tk.Checkbutton):
    _ctk_defaults = {"text_color": ("gray10", "#DCE4EE"), "font": ("Roboto", 13), "text": "CTkCheckBox"}

    def get(self):
        return self._opts["variable"].get()


class CTkSwitch(CTkCheckBox):
    _ctk_defaults = dict(CTkCheckBox._ctk_defaults, text="CTkSwitch")


class CTkRadioButton(_CTkMixin, _tk.Radiobutton):
    _ctk_defaults = {"text_color": ("gray10", "#DCE4EE"), "font": ("Roboto", 13), "text": "CTkRadioButton"}


class CTkSlider(_CTkMixin, _tk.Scale):
    _ctk_defaults = {"from_": 0, "to": 1, "width": 200}

    def _init(self):
        self._opts.setdefault("resolution", 0.01 if self._opts.get("number_of_steps") is None else 1)
        super()._init()


class CTkProgressBar(_CTkMixin, _tk.ttk.Progressbar):
    _ctk_defaults = {"width": 200}

    def set(self, value):
        self._opts["value"] = float(value) * 100
        _app.changed()

    def get(self):
        return float(self._opts.get("value", 0)) / 100


class CTkOptionMenu(_tk.Widget):
    _kind = "select"
    _px = True

    def _init(self):
        self._values = list(self._opts.get("values") or ["CTkOptionMenu"])
        self._var = self._opts.get("variable") or _tk.StringVar(value=self._values[0] if self._values else "")

    def get(self):
        return self._var.get()

    def set(self, value):
        self._var.set(value)

    def configure(self, cnf=None, **kw):
        if "values" in kw:
            self._values = list(kw["values"])
        return super().configure(cnf, **kw)

    def _from_page(self, v):
        self._var.set(v)
        cmd = self._opts.get("command")
        if cmd:
            _app.call(cmd, v)

    def _extra(self):
        return {"v": str(self._var.get()), "values": [str(v) for v in self._values]}


CTkComboBox = CTkOptionMenu
CTkSegmentedButton = CTkOptionMenu


class CTkTabview(CTkFrame):
    def __init__(self, master=None, **kw):
        super().__init__(master, **kw)
        self._tabs = {}

    def add(self, name):
        tab = CTkFrame(self)
        tab.pack(fill="both", expand=True)
        self._tabs[name] = tab
        return tab

    def tab(self, name):
        return self._tabs[name]

    def set(self, name):
        pass


class CTkInputDialog:
    def __init__(self, title="CTkDialog", text="CTkDialog", **kw):
        self._title, self._text = title, text

    def get_input(self):
        return _tk.simpledialog.askstring(self._title, self._text)


ThemeManager = type("ThemeManager", (), {"theme": {}})
StringVar, IntVar, DoubleVar, BooleanVar, Variable = _tk.StringVar, _tk.IntVar, _tk.DoubleVar, _tk.BooleanVar, _tk.Variable
CTkCanvas = _tk.Canvas
CTkScrollbar = _tk.Scrollbar
