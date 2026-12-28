import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

/*
 * Draws the windows of a tkinter program running in the "Try it" terminal.
 * pyterm-tk.py sends the window tree ({wins:[...]}); widgets are drawn with HTML,
 * grid/pack/place become CSS grid / nested flex / absolute positions, a Canvas
 * becomes SVG. Clicks, typing and key presses go back to Python as events.
 */

const KEY_NAMES = {
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  " ": "space", Enter: "Return", Escape: "Escape", Backspace: "BackSpace", Tab: "Tab",
  Shift: "Shift_L", Control: "Control_L", Alt: "Alt_L", Delete: "Delete", Home: "Home", End: "End",
  PageUp: "Prior", PageDown: "Next", Insert: "Insert",
};
const keysym = (e) => KEY_NAMES[e.key] || (/^F\d+$/.test(e.key) ? e.key : e.key);

const DEFAULT_BG = "#f0f0f0";
// Draw like Windows at 150% display scaling, which these programs were made on.
// customtkinter makes its program DPI-aware: point sizes and customtkinter sizes grow by 1.5,
// Tk pixel sizes (canvas, images) don't. A plain Tkinter program isn't DPI-aware, so Windows
// enlarges its whole window evenly: drawn at 1:1, the stage's fit-to-size zoom does the rest.
const DPI = 1.5;
let ptScale = DPI; // set from the tree on each render: DPI for customtkinter programs, else 1

function family(name) {
  const n = String(name || "").toLowerCase();
  if (!n || n.startsWith("tk") || n === "segoe ui") return `"Segoe UI", system-ui, Arial, sans-serif`;
  if (n.includes("courier") || n.includes("mono") || n === "consolas") return `"Courier New", Courier, monospace`;
  if (n === "ariel") return `Arial, sans-serif`;
  if (n.includes("times")) return `"Times New Roman", Times, serif`;
  return `"${name}", "Segoe UI", Arial, sans-serif`;
}

// Tk sizes are points (negative: pixels); customtkinter sizes are pixels.
function fontPx(f, px) {
  const s = Number(f && f.s) || (px ? 13 : 9);
  if (px) return Math.abs(s) * DPI;
  return s < 0 ? Math.abs(s) : ((s * 4) / 3) * ptScale;
}

function fontStyle(f, px) {
  const spec = f || { f: px ? "Roboto" : "TkDefaultFont", s: px ? 13 : 9 };
  const deco = [spec.u && "underline", spec.o && "line-through"].filter(Boolean).join(" ");
  return {
    fontFamily: family(spec.f),
    fontSize: `${fontPx(spec, px)}px`,
    fontWeight: spec.b ? 700 : 400,
    fontStyle: spec.i ? "italic" : "normal",
    textDecoration: deco || undefined,
  };
}

// "n", "se", "center"... -> compass letters only ("center" has an n and an e in it)
const compass = (anchor, fallback = "center") => {
  const a = String(anchor || fallback).toLowerCase();
  return a === "center" ? "" : a;
};

const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

// padx=5 or padx=(2, 8) -> [before, after]
const pair = (v) => (Array.isArray(v) ? [num(v[0]), num(v[1] ?? v[0])] : [num(v), num(v)]);

function reliefBorder(o) {
  const bd = num(o.borderwidth, 0);
  const relief = o.relief || "flat";
  if (!bd || relief === "flat") return undefined;
  const styles = { raised: "outset", sunken: "inset", groove: "groove", ridge: "ridge", solid: "solid" };
  return `${bd}px ${styles[relief] || "solid"} ${relief === "solid" ? "#000" : "#c8c8c8"}`;
}

function colors(node, fallbackBg) {
  const o = node.o || {};
  if (node.px) {
    const fg = o.fg_color && o.fg_color !== "transparent" ? o.fg_color : null;
    return { background: fg || o.bg_color || o.background || fallbackBg, color: o.text_color || o.foreground || "#1a1a1a" };
  }
  return { background: o.background || fallbackBg, color: o.foreground || "#000" };
}

// anchor (n, se, center...) -> flex alignment
function anchorFlex(anchor) {
  const a = compass(anchor);
  return {
    justifyContent: a.includes("w") ? "flex-start" : a.includes("e") ? "flex-end" : "center",
    alignItems: a.includes("n") ? "flex-start" : a.includes("s") ? "flex-end" : "center",
  };
}

function imgUrl(images, ref) {
  const img = ref && images[ref.n];
  return img ? img.src : null;
}

// ── layout ──────────────────────────────────────────────────────────────────
function gridItemStyle(l, k = 1) {
  const sticky = String(l.sticky || "").toLowerCase();
  const [pl, pr] = pair(l.padx).map((v) => v * k);
  const [pt, pb] = pair(l.pady).map((v) => v * k);
  const h = sticky.includes("e") && sticky.includes("w") ? "stretch" : sticky.includes("w") ? "start" : sticky.includes("e") ? "end" : "center";
  const v = sticky.includes("n") && sticky.includes("s") ? "stretch" : sticky.includes("n") ? "start" : sticky.includes("s") ? "end" : "center";
  return {
    gridRow: `${num(l.row) + 1} / span ${Math.max(1, num(l.rowspan, 1))}`,
    gridColumn: `${num(l.column) + 1} / span ${Math.max(1, num(l.columnspan, 1))}`,
    justifySelf: h,
    alignSelf: v,
    margin: `${pt}px ${pr}px ${pb}px ${pl}px`,
    ...(h === "stretch" ? { width: "auto" } : null),
    ...(v === "stretch" ? { height: "auto" } : null),
  };
}

function placeStyle(l, k = 1) {
  const x = num(l.x) * k;
  const y = num(l.y) * k;
  const relx = num(l.relx);
  const rely = num(l.rely);
  const a = compass(l.anchor, "nw");
  const tx = a.includes("e") ? "-100%" : a.includes("w") ? "0" : "-50%";
  const ty = a.includes("s") ? "-100%" : a.includes("n") ? "0" : "-50%";
  const style = {
    position: "absolute",
    left: `calc(${relx * 100}% + ${x}px)`,
    top: `calc(${rely * 100}% + ${y}px)`,
    transform: tx === "0" && ty === "0" ? undefined : `translate(${tx}, ${ty})`,
    zIndex: 1,
  };
  if (l.width != null) style.width = `${num(l.width) * k}px`;
  if (l.height != null) style.height = `${num(l.height) * k}px`;
  if (l.relwidth != null) style.width = `calc(${num(l.relwidth) * 100}% + ${num(l.width) * k}px)`;
  if (l.relheight != null) style.height = `calc(${num(l.relheight) * 100}% + ${num(l.height) * k}px)`;
  return style;
}

function packItemStyle(l, vertical, k = 1) {
  const fill = String(l.fill || "none");
  const [pl, pr] = pair(l.padx).map((v) => v * k);
  const [pt, pb] = pair(l.pady).map((v) => v * k);
  const stretch = vertical ? fill === "x" || fill === "both" : fill === "y" || fill === "both";
  const a = compass(l.anchor);
  let align = "center";
  if (vertical) align = a.includes("w") ? "flex-start" : a.includes("e") ? "flex-end" : "center";
  else align = a.includes("n") ? "flex-start" : a.includes("s") ? "flex-end" : "center";
  const grow = l.expand && l.expand !== "0" && l.expand !== "false";
  const fillsMain = vertical ? fill === "y" || fill === "both" : fill === "x" || fill === "both";
  return {
    alignSelf: stretch ? "stretch" : align,
    flex: grow ? "1 1 auto" : "0 0 auto",
    margin: `${pt}px ${pr}px ${pb}px ${pl}px`,
    ...(stretch ? (vertical ? { width: "auto" } : { height: "auto" }) : null),
    ...(grow && !fillsMain ? { display: "flex", justifyContent: "center" } : null),
  };
}

// Tk's packer: each widget takes a strip off one side of what's left.
function PackCavity({ kids, index, ctx }) {
  if (index >= kids.length) return null;
  const k = kids[index];
  const side = (k.l && k.l.side) || "top";
  const vertical = side === "top" || side === "bottom";
  const direction = { top: "column", bottom: "column-reverse", left: "row", right: "row-reverse" }[side] || "column";
  const rest = index + 1 < kids.length;
  return (
    <div className="tk-pack" style={{ display: "flex", flexDirection: direction, flex: "1 1 auto", alignItems: "center" }}>
      <TkWidget node={k} ctx={ctx} outer={packItemStyle(k.l || {}, vertical, k.px ? DPI : 1)} />
      {rest && (
        <div style={{ display: "flex", flex: "1 1 auto", alignSelf: "stretch", flexDirection: "column" }}>
          <PackCavity kids={kids} index={index + 1} ctx={ctx} />
        </div>
      )}
    </div>
  );
}

function Children({ node, ctx }) {
  const kids = node.c || [];
  const grid = kids.filter((k) => k.m === "grid");
  const pack = kids.filter((k) => k.m === "pack");
  const place = kids.filter((k) => k.m === "place");
  return (
    <>
      {grid.length > 0 && (
        <div className="tk-grid" style={{ display: "grid", gridAutoRows: "auto", gridAutoColumns: "auto", justifyItems: "center" }}>
          {grid.map((k) => (
            <TkWidget key={k.id} node={k} ctx={ctx} outer={gridItemStyle(k.l || {}, k.px ? DPI : 1)} />
          ))}
        </div>
      )}
      {pack.length > 0 && <PackCavity kids={pack} index={0} ctx={ctx} />}
      {place.map((k) => (
        <TkWidget key={k.id} node={k} ctx={ctx} outer={placeStyle(k.l || {}, k.px ? DPI : 1)} />
      ))}
    </>
  );
}

// ── widgets ─────────────────────────────────────────────────────────────────
function useLocalValue(node) {
  const [value, setValue] = useState(node.v ?? "");
  const rev = useRef(node.rev);
  useEffect(() => {
    if (node.rev !== rev.current) {
      rev.current = node.rev;
      setValue(node.v ?? "");
    }
  }, [node.rev, node.v]);
  return [value, setValue];
}

function useFocus(node, ctx, ref) {
  useEffect(() => {
    if (ctx.focus === node.id && ref.current) ref.current.focus({ preventScroll: true });
  }, [ctx.focus, ctx.focusRev, node.id, ref]);
}

// customtkinter sizes (pixels before display scaling)
const cpx = (v, d = 0) => num(v, d) * DPI;

function charWidth(o, px, fallback) {
  const w = o.width != null ? num(o.width) : fallback;
  if (px) return w ? `${w * DPI}px` : undefined;
  return w ? `${w}ch` : undefined;
}

function TkEntry({ node, ctx, outer, ipad }) {
  const o = node.o || {};
  const ref = useRef(null);
  const [value, setValue] = useLocalValue(node);
  useFocus(node, ctx, ref);
  const { background, color } = node.px
    ? { background: o.fg_color || "#F9F9FA", color: o.text_color || "#1a1a1a" }
    : { background: o.background || "#fff", color: o.foreground || "#000" };
  const style = {
    ...fontStyle(o.font, node.px),
    background,
    color,
    textAlign: o.justify === "right" ? "right" : o.justify === "center" ? "center" : "left",
    boxSizing: node.px ? "border-box" : "content-box",
    width: charWidth(o, node.px, 20),
    height: node.px ? `${cpx(o.height, 28) + 2 * ipad[1]}px` : undefined,
    padding: node.px ? `0 ${cpx(6)}px` : `${1 + ipad[1]}px ${2 + ipad[0]}px`,
    border: node.px ? `${cpx(o.border_width, 2)}px solid ${o.border_color || "#979DA2"}` : "1px solid #7a7a7a",
    borderRadius: node.px ? `${cpx(o.corner_radius, 6)}px` : 0,
    ...outer,
  };
  return (
    <input
      ref={ref}
      data-wid={node.id}
      className="tkw-entry"
      style={style}
      value={value}
      type={o.show ? "password" : "text"}
      placeholder={o.placeholder_text || undefined}
      disabled={o.state === "disabled"}
      readOnly={o.state === "readonly"}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => {
        setValue(e.target.value);
        ctx.send({ t: "input", id: node.id, v: e.target.value });
      }}
    />
  );
}

function TkText({ node, ctx, outer }) {
  const o = node.o || {};
  const ref = useRef(null);
  const [value, setValue] = useLocalValue(node);
  useFocus(node, ctx, ref);
  const lines = num(o.height, node.px ? 0 : 24);
  const style = {
    ...fontStyle(o.font, node.px),
    background: node.px ? o.fg_color || "#F9F9FA" : o.background || "#fff",
    color: node.px ? o.text_color || "#1a1a1a" : o.foreground || "#000",
    width: charWidth(o, node.px, 80),
    height: node.px ? `${cpx(o.height, 200)}px` : `${lines * 1.25}em`,
    boxSizing: node.px ? "border-box" : "content-box",
    padding: `${num(o.pady, 1)}px ${num(o.padx, 1)}px`,
    border: "1px solid #7a7a7a",
    borderRadius: node.px ? `${cpx(o.corner_radius, 6)}px` : 0,
    whiteSpace: o.wrap === "none" ? "pre" : "pre-wrap",
    wordBreak: o.wrap === "word" ? "normal" : "break-all",
    resize: "none",
    ...outer,
  };
  return (
    <textarea
      ref={ref}
      data-wid={node.id}
      className="tkw-text"
      style={style}
      value={value}
      readOnly={o.state === "disabled"}
      spellCheck={false}
      onChange={(e) => {
        setValue(e.target.value);
        ctx.send({ t: "input", id: node.id, v: e.target.value });
      }}
    />
  );
}

function TkListbox({ node, ctx, outer }) {
  const o = node.o || {};
  const items = node.items || [];
  const sel = new Set(node.sel || []);
  const font = fontStyle(o.font, node.px);
  const lines = num(o.height, 10);
  const style = {
    ...font,
    background: o.background || "#fff",
    color: o.foreground || "#000",
    width: charWidth(o, false, 20),
    height: lines ? `${lines * 1.25}em` : undefined,
    boxSizing: "content-box",
    border: "1px solid #828790",
    overflowY: "auto",
    textAlign: o.justify === "right" ? "right" : o.justify === "center" ? "center" : "left",
    cursor: o.cursor === "hand2" ? "pointer" : "default",
    ...outer,
  };
  return (
    <div className="tkw-listbox" data-wid={node.id} style={style} tabIndex={0} role="listbox">
      {items.map((it, i) => {
        const on = sel.has(i);
        return (
          <div
            key={i}
            role="option"
            aria-selected={on}
            className="tkw-listbox-item"
            style={{
              background: on ? it.selectbackground || o.selectbackground || "#0078d7" : it.background,
              color: on ? it.selectforeground || o.selectforeground || "#fff" : it.foreground,
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.currentTarget.parentElement.focus({ preventScroll: true });
              ctx.send({ t: "select", id: node.id, i: [i] });
            }}
          >
            {it.t || "\u00a0"}
          </div>
        );
      })}
    </div>
  );
}

let measureCtx = null;
function measure(text, st) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  measureCtx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  return measureCtx.measureText(text).width;
}

// Tk wraps a canvas text item at its `width` (in pixels), breaking between words
function wrapLines(text, maxW, st) {
  const out = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const next = line + word;
      if (line.trim() && measure(next.trimEnd(), st) > maxW) {
        out.push(line.trimEnd());
        line = word.trimStart();
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

function svgText(item, key, images) {
  const [x, y] = item.xy;
  const f = item.font || { f: "TkDefaultFont", s: 9 };
  const px = fontPx(f, false);
  const wrap = Number(item.width) > 0 ? Number(item.width) : 0;
  const lines = wrap ? wrapLines(item.text ?? "", wrap, fontStyle(f, false)) : String(item.text ?? "").split("\n");
  const lineH = px * 1.2;
  const a = compass(item.anchor);
  let anchor = a.includes("e") ? "end" : a.includes("w") ? "start" : "middle";
  let lineX = x;
  if (wrap && lines.length > 1) {
    // the block is as wide as its longest line; `justify` (left by default) lines up the rest inside it
    const st0 = fontStyle(f, false);
    const blockW = Math.max(...lines.map((l) => measure(l, st0)));
    const left = a.includes("e") ? x - blockW : a.includes("w") ? x : x - blockW / 2;
    const j = item.justify || "left";
    anchor = j === "right" ? "end" : j === "center" ? "middle" : "start";
    lineX = j === "right" ? left + blockW : j === "center" ? left + blockW / 2 : left;
  }
  let y0 = y - ((lines.length - 1) * lineH) / 2;
  let baseline = "central";
  if (a.includes("n")) {
    y0 = y;
    baseline = "text-before-edge";
  } else if (a.includes("s")) {
    y0 = y - (lines.length - 1) * lineH;
    baseline = "text-after-edge";
  }
  const st = fontStyle(f, false);
  return (
    <text
      key={key}
      x={lineX}
      y={y0}
      fill={item.fill && item.fill !== "none" ? item.fill : "#000"}
      textAnchor={anchor}
      dominantBaseline={baseline}
      style={{ ...st, unicodeBidi: "plaintext", whiteSpace: "pre" }}
    >
      {lines.map((line, i) => (
        <tspan key={i} x={lineX} dy={i ? lineH : 0} dominantBaseline={baseline}>
          {line || " "}
        </tspan>
      ))}
    </text>
  );
}

function arcPath(x1, y1, x2, y2, start, extent, style) {
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const rx = Math.abs(x2 - x1) / 2;
  const ry = Math.abs(y2 - y1) / 2;
  const a0 = (-start * Math.PI) / 180;
  const a1 = (-(start + extent) * Math.PI) / 180;
  const p0 = [cx + rx * Math.cos(a0), cy + ry * Math.sin(a0)];
  const p1 = [cx + rx * Math.cos(a1), cy + ry * Math.sin(a1)];
  const large = Math.abs(extent) > 180 ? 1 : 0;
  const sweep = extent > 0 ? 0 : 1;
  const arc = `M ${p0[0]} ${p0[1]} A ${rx} ${ry} 0 ${large} ${sweep} ${p1[0]} ${p1[1]}`;
  if (style === "arc") return arc;
  if (style === "chord") return `${arc} Z`;
  return `M ${cx} ${cy} L ${p0[0]} ${p0[1]} A ${rx} ${ry} 0 ${large} ${sweep} ${p1[0]} ${p1[1]} Z`;
}

function CanvasItem({ item, images, ctx }) {
  const xy = item.xy || [];
  const width = num(item.width, 1);
  const stroke = (c, d) => (c === undefined ? d : c === "none" ? "none" : c);
  switch (item.k) {
    case "image": {
      const url = imgUrl(images, item.image);
      if (!url) return null;
      const w = item.image.w * (item.image.s || 1);
      const h = item.image.h * (item.image.s || 1);
      const a = compass(item.anchor);
      const x = xy[0] - (a.includes("w") ? 0 : a.includes("e") ? w : w / 2);
      const y = xy[1] - (a.includes("n") ? 0 : a.includes("s") ? h : h / 2);
      return <image href={url} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />;
    }
    case "text":
      return svgText(item, undefined, images);
    case "rect": {
      const [x1, y1, x2, y2] = xy;
      return (
        <rect
          x={Math.min(x1, x2)}
          y={Math.min(y1, y2)}
          width={Math.abs(x2 - x1)}
          height={Math.abs(y2 - y1)}
          fill={stroke(item.fill, "none")}
          stroke={stroke(item.outline, "#000")}
          strokeWidth={width}
        />
      );
    }
    case "oval": {
      const [x1, y1, x2, y2] = xy;
      return (
        <ellipse
          cx={(x1 + x2) / 2}
          cy={(y1 + y2) / 2}
          rx={Math.abs(x2 - x1) / 2}
          ry={Math.abs(y2 - y1) / 2}
          fill={stroke(item.fill, "none")}
          stroke={stroke(item.outline, "#000")}
          strokeWidth={width}
        />
      );
    }
    case "line": {
      const pts = [];
      for (let i = 0; i + 1 < xy.length; i += 2) pts.push(`${xy[i]},${xy[i + 1]}`);
      return <polyline points={pts.join(" ")} fill="none" stroke={stroke(item.fill, "#000")} strokeWidth={width} strokeLinecap="round" />;
    }
    case "polygon": {
      const pts = [];
      for (let i = 0; i + 1 < xy.length; i += 2) pts.push(`${xy[i]},${xy[i + 1]}`);
      return <polygon points={pts.join(" ")} fill={stroke(item.fill, "#000")} stroke={stroke(item.outline, "none")} strokeWidth={width} />;
    }
    case "arc": {
      const [x1, y1, x2, y2] = xy;
      const style = item.style || "pieslice";
      return (
        <path
          d={arcPath(x1, y1, x2, y2, num(item.start, 0), num(item.extent, 90), style)}
          fill={style === "arc" ? "none" : stroke(item.fill, "none")}
          stroke={stroke(item.outline, "#000")}
          strokeWidth={width}
        />
      );
    }
    case "window":
      if (!item.win) return null;
      return (
        <foreignObject x={xy[0]} y={xy[1]} width="2000" height="2000" style={{ overflow: "visible" }}>
          <TkWidget node={item.win} ctx={ctx} outer={{}} />
        </foreignObject>
      );
    default:
      return null;
  }
}

function TkCanvas({ node, ctx, outer }) {
  const o = node.o || {};
  const w = num(o.width, 380);
  const h = num(o.height, 265);
  const ht = num(o.highlightthickness, 2);
  const onMouseDown = node.btn
    ? (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - r.left) * w) / r.width;
        const y = ((e.clientY - r.top) * h) / r.height;
        ctx.send({ t: "btn", id: node.id, x: Math.round(x), y: Math.round(y), n: e.button + 1 });
      }
    : undefined;
  return (
    <svg
      data-wid={node.id}
      className="tkw-canvas"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      style={{ background: colors(node, DEFAULT_BG).background, margin: ht, display: "block", overflow: "hidden", ...outer }}
      onMouseDown={onMouseDown}
    >
      {(node.items || []).map((item, i) => (
        <CanvasItem key={i} item={item} images={ctx.images} ctx={ctx} />
      ))}
    </svg>
  );
}

function LabelLike({ node, ctx, outer, ipad, as }) {
  const o = node.o || {};
  const px = node.px;
  const isButton = as === "button";
  const url = imgUrl(ctx.images, o.image);
  const hasText = o.text !== undefined && o.text !== "";
  const { background, color } = isButton && !px
    ? { background: o.background || "#e1e1e1", color: o.foreground || "#000" }
    : colors(node, px ? "transparent" : DEFAULT_BG);
  // Tk: with an image, the text shows only if compound is set. customtkinter: both.
  const compound = o.compound || (px ? (isButton ? "left" : "center") : "none");
  const showText = hasText && (!url || compound !== "none");
  const imgW = url ? o.image.w * (o.image.s || 1) : 0;
  const imgH = url ? o.image.h * (o.image.s || 1) : 0;
  const imgStyle = url ? { width: imgW, height: imgH, display: "block", flex: "none" } : null;
  const k = px ? DPI : 1;
  const widthUnits = url || px ? "px" : "ch";
  const w = o.width != null && num(o.width) > 0 ? `${num(o.width) * k}${widthUnits}` : undefined;
  const h =
    o.height != null && num(o.height) > 0 ? (url || px ? `${num(o.height) * k}px` : `${num(o.height) * 1.25}em`) : undefined;
  const [padx, pady] = [num(o.padx, px ? 0 : 1) * k + ipad[0], num(o.pady, px ? 0 : 1) * k + ipad[1]];
  const style = {
    ...fontStyle(o.font, px),
    background,
    color: o.state === "disabled" ? o.disabledforeground || "#8a8a8a" : color,
    ...anchorFlex(o.anchor),
    display: "flex",
    flexDirection: compound === "top" || compound === "bottom" ? "column" : "row",
    gap: url && showText ? 6 : 0,
    whiteSpace: o.wraplength ? "pre-wrap" : "pre",
    maxWidth: o.wraplength ? `${num(o.wraplength)}px` : undefined,
    textAlign: o.justify === "right" ? "right" : o.justify === "left" ? "left" : "center",
    boxSizing: px ? "border-box" : "content-box",
    width: w,
    minWidth: w,
    height: px ? undefined : h,
    minHeight: px ? h : undefined,
    padding: `${pady}px ${padx}px`,
    border: reliefBorder(o),
    borderRadius: px ? `${cpx(o.corner_radius, 0)}px` : undefined,
    position: "relative",
    lineHeight: 1.2,
    ...outer,
  };
  const order = compound === "right" || compound === "bottom";
  const content = (
    <>
      {url && compound === "center" && showText ? null : url && !order && <img src={url} alt="" style={imgStyle} draggable={false} />}
      {showText && <span style={{ position: "relative" }}>{String(o.text)}</span>}
      {url && order && <img src={url} alt="" style={imgStyle} draggable={false} />}
    </>
  );
  if (url && compound === "center" && showText) {
    style.backgroundImage = `url(${url})`;
    style.backgroundRepeat = "no-repeat";
    style.backgroundPosition = "center";
    style.backgroundSize = `${imgW}px ${imgH}px`;
    style.minWidth = style.minWidth || imgW;
    style.minHeight = style.minHeight || imgH;
  }
  if (isButton) {
    const ctk = px;
    return (
      <button
        type="button"
        data-wid={node.id}
        className={ctk ? "tkw-btn tkw-btn--ctk" : "tkw-btn"}
        style={{
          ...style,
          border: ctk ? (num(o.border_width) ? `${cpx(o.border_width)}px solid ${o.border_color || "transparent"}` : "none") : style.border || "1px solid #adadad",
          padding: ctk ? `0 ${Math.max(4, padx)}px` : `${pady + 1}px ${padx + 4}px`,
          "--tkw-hover": o.hover_color || o.activebackground || (ctk ? background : "#e5f1fb"),
          cursor: o.cursor === "hand2" ? "pointer" : undefined,
        }}
        disabled={o.state === "disabled"}
        onClick={() => ctx.send({ t: "click", id: node.id })}
      >
        {content}
      </button>
    );
  }
  const onMouseDown = node.btn
    ? (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        ctx.send({ t: "btn", id: node.id, x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top), n: e.button + 1 });
      }
    : undefined;
  return (
    <div data-wid={node.id} className="tkw-label" style={style} onMouseDown={onMouseDown}>
      {content}
    </div>
  );
}

function TkCheck({ node, ctx, outer, radio }) {
  const o = node.o || {};
  const { background, color } = colors(node, node.px ? "transparent" : DEFAULT_BG);
  return (
    <label
      data-wid={node.id}
      className="tkw-check"
      style={{ ...fontStyle(o.font, node.px), background, color, display: "inline-flex", alignItems: "center", gap: 6, padding: "1px 2px", ...outer }}
    >
      <input type={radio ? "radio" : "checkbox"} checked={!!node.on} disabled={o.state === "disabled"} onChange={() => ctx.send({ t: "click", id: node.id })} />
      {o.text}
    </label>
  );
}

function TkScale({ node, ctx, outer }) {
  const o = node.o || {};
  const from = num(o.from_, 0);
  const to = num(o.to, 100);
  const [value, setValue] = useState(node.v);
  useEffect(() => setValue(node.v), [node.v]);
  const vertical = o.orient === "vertical";
  return (
    <div data-wid={node.id} className="tkw-scale" style={{ ...fontStyle(o.font, node.px), background: colors(node, DEFAULT_BG).background, padding: 4, ...outer }}>
      {o.label && <div>{o.label}</div>}
      <div style={{ textAlign: "center" }}>{value}</div>
      <input
        type="range"
        min={Math.min(from, to)}
        max={Math.max(from, to)}
        step={num(o.resolution, 1) || 1}
        value={value}
        style={vertical ? { writingMode: "vertical-lr", height: num(o.length, 100) } : { width: num(o.length, node.px ? num(o.width, 200) : 100) }}
        onChange={(e) => {
          setValue(e.target.value);
          ctx.send({ t: "input", id: node.id, v: e.target.value });
        }}
      />
    </div>
  );
}

function TkSelect({ node, ctx, outer }) {
  const o = node.o || {};
  const values = node.values || o.values || [];
  const [value, setValue] = useState(node.v ?? "");
  useEffect(() => setValue(node.v ?? ""), [node.v, node.rev]);
  return (
    <select
      data-wid={node.id}
      className="tkw-select"
      style={{ ...fontStyle(o.font, node.px), ...outer }}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        ctx.send({ t: "input", id: node.id, v: e.target.value });
      }}
    >
      {!values.includes(value) && <option value={value}>{value}</option>}
      {values.map((v) => (
        <option key={String(v)} value={String(v)}>
          {String(v)}
        </option>
      ))}
    </select>
  );
}

function Container({ node, ctx, outer, scroll }) {
  const o = node.o || {};
  const [padx, pady] = [pair(o.padx), pair(o.pady)];
  const { background } = colors(node, node.px ? "transparent" : DEFAULT_BG);
  const hasKids = (node.c || []).length > 0;
  const fixed = scroll || node.np || !hasKids;
  const style = {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    background,
    padding: `${pady[0]}px ${padx[1]}px ${pady[1]}px ${padx[0]}px`,
    border: reliefBorder(o),
    borderRadius: node.px ? `${cpx(o.corner_radius, 0)}px` : undefined,
    width: fixed && o.width != null ? `${num(o.width) * (node.px ? DPI : 1)}px` : undefined,
    height: fixed && o.height != null ? `${num(o.height) * (node.px ? DPI : 1)}px` : undefined,
    overflow: scroll ? "auto" : fixed && hasKids ? "hidden" : undefined,
    boxSizing: scroll ? "content-box" : undefined,
    ...outer,
  };
  if (node.k === "labelframe") {
    return (
      <fieldset data-wid={node.id} className="tkw-labelframe" style={{ ...style, border: "2px groove #d6d6d6", margin: 0 }}>
        {o.text && <legend style={fontStyle(o.font, node.px)}>{o.text}</legend>}
        <Children node={node} ctx={ctx} />
      </fieldset>
    );
  }
  return (
    <div data-wid={node.id} className={`tkw-${node.k}`} style={style}>
      <Children node={node} ctx={ctx} />
    </div>
  );
}

function TkWidget({ node, ctx, outer }) {
  const l = node.l || {};
  const ipad = [num(l.ipadx), num(l.ipady)];
  switch (node.k) {
    case "label":
      return <LabelLike node={node} ctx={ctx} outer={outer} ipad={ipad} />;
    case "button":
      return <LabelLike node={node} ctx={ctx} outer={outer} ipad={ipad} as="button" />;
    case "entry":
    case "combo":
      return node.k === "combo" && (node.o.values || []).length ? (
        <TkSelect node={node} ctx={ctx} outer={outer} />
      ) : (
        <TkEntry node={node} ctx={ctx} outer={outer} ipad={ipad} />
      );
    case "text":
      return <TkText node={node} ctx={ctx} outer={outer} />;
    case "listbox":
      return <TkListbox node={node} ctx={ctx} outer={outer} />;
    case "canvas":
      return <TkCanvas node={node} ctx={ctx} outer={outer} />;
    case "check":
      return <TkCheck node={node} ctx={ctx} outer={outer} />;
    case "radio":
      return <TkCheck node={node} ctx={ctx} outer={outer} radio />;
    case "scale":
      return <TkScale node={node} ctx={ctx} outer={outer} />;
    case "select":
      return <TkSelect node={node} ctx={ctx} outer={outer} />;
    case "progress":
      return <progress className="tkw-progress" value={num(node.v)} max={num(node.max, 100)} style={outer} />;
    case "separator":
      return <hr className="tkw-sep" style={outer} />;
    case "scrollbar":
    case "menu":
      return null;
    case "scrollframe":
      return <Container node={node} ctx={ctx} outer={outer} scroll />;
    default:
      return <Container node={node} ctx={ctx} outer={outer} />;
  }
}

// ── windows, dialogs, scaling to fit ────────────────────────────────────────
function TkWindow({ win, ctx, floating, index }) {
  const o = win.o || {};
  const body = { ...win, o: { ...o, width: win.geo ? win.geo[0] : undefined, height: win.geo ? win.geo[1] : undefined }, np: !!win.geo };
  const onKeyDown = (e) => {
    if (!ctx.keys) return;
    const target = e.target.closest && e.target.closest("[data-wid]");
    const mods = (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 4 : 0) | (e.altKey ? 8 : 0);
    ctx.send({
      t: "key",
      k: keysym(e),
      c: e.key.length === 1 ? e.key : e.key === "Enter" ? "\r" : "",
      id: target ? target.getAttribute("data-wid") : win.id,
      m: mods,
    });
  };
  return (
    <div
      className={`tk-window${floating ? " tk-window--floating" : ""}`}
      style={floating ? { top: 28 + index * 26, left: `calc(50% - 160px + ${index * 26}px)` } : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="tk-titlebar">
        <span className="tk-title">{win.title || "tk"}</span>
        <button type="button" className="tk-close" aria-label="Close window" onClick={() => ctx.send({ t: "close", id: win.id })}>
          ✕
        </button>
      </div>
      <Container node={body} ctx={ctx} outer={{}} />
    </div>
  );
}

const ICONS = { info: "ℹ", warning: "⚠", error: "✖", question: "?" };

function TkDialog({ dialog, onAnswer }) {
  const spec = dialog.spec || {};
  const [value, setValue] = useState(spec.default != null ? String(spec.default) : "");
  if (spec.kind === "msg") {
    const buttons = spec.buttons || ["OK"];
    return (
      <div className="turtle-dialog tk-dialog" role="alertdialog" onKeyDown={(e) => e.stopPropagation()}>
        <strong>{spec.title}</strong>
        <div className="tk-dialog-msg">
          <span className={`tk-dialog-icon tk-dialog-icon--${spec.icon || "info"}`}>{ICONS[spec.icon] || "ℹ"}</span>
          <span>{spec.message}</span>
        </div>
        <div className="turtle-dialog-actions">
          {buttons.map((b, i) => (
            <button key={b} type={i === 0 ? "submit" : "button"} autoFocus={i === 0} onClick={() => onAnswer(b)}>
              {b}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const submit = (e, cancel) => {
    e.preventDefault();
    onAnswer(cancel ? null : value);
  };
  return (
    <form className="turtle-dialog tk-dialog" onSubmit={(e) => submit(e, false)} onKeyDown={(e) => e.stopPropagation()}>
      <strong>{spec.title}</strong>
      <label>
        {spec.prompt}
        <input
          autoFocus
          value={value}
          inputMode={spec.kind === "num" ? "decimal" : undefined}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") submit(e, true);
          }}
        />
      </label>
      <div className="turtle-dialog-actions">
        <button type="button" onClick={(e) => submit(e, true)}>
          Cancel
        </button>
        <button type="submit">OK</button>
      </div>
    </form>
  );
}

export default function TkStage({ tree, images, onEvent, dialog, onAnswer }) {
  const stageRef = useRef(null);
  const innerRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, w: 0, h: 0 });
  const wins = tree.wins || [];
  ptScale = tree.dpiAware === false ? 1 : DPI;
  const main = wins[0];
  const mainId = main ? main.id : null;
  const ctx = { send: onEvent, images, focus: tree.focus, focusRev: tree.focusRev, keys: tree.keys };

  // scale the main window down (never up) to fit the space in the panel
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const inner = innerRef.current;
    if (!stage || !inner) return undefined;
    const measure = () => {
      const w = inner.offsetWidth;
      const h = inner.offsetHeight;
      const availW = stage.clientWidth - 24;
      const availH = stage.clientHeight - 24;
      const scale = w && h ? Math.min(1, availW / w, availH / h) : 1;
      setFit((prev) => (prev.scale === scale && prev.w === w && prev.h === h ? prev : { scale, w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [mainId]);

  return (
    <div className="tk-stage" ref={stageRef}>
      {main && (
        <div className="tk-fit" style={{ width: fit.w * fit.scale || undefined, height: fit.h * fit.scale || undefined }}>
          <div ref={innerRef} className="tk-fit-inner" style={{ transform: fit.scale < 1 ? `scale(${fit.scale})` : undefined }}>
            <TkWindow win={main} ctx={ctx} />
          </div>
        </div>
      )}
      {wins.slice(1).map((w, i) => (
        <TkWindow key={w.id} win={w} ctx={ctx} floating index={i} />
      ))}
      {dialog && <TkDialog key={dialog.id} dialog={dialog} onAnswer={onAnswer} />}
    </div>
  );
}
