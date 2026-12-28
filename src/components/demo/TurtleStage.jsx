import React, { useEffect, useRef, useState } from "react";

// Shapes as in Python's turtle, pointing up (+y); drawn rotated by heading - 90.
const POLYS = {
  classic: [[0, 0], [-5, -9], [0, -7], [5, -9]],
  arrow: [[-10, 0], [10, 0], [0, 10]],
  triangle: [[10, -5.77], [0, 11.55], [-10, -5.77]],
  square: [[10, -10], [10, 10], [-10, 10], [-10, -10]],
  turtle: [
    [0, 16], [-2, 14], [-1, 10], [-4, 7], [-7, 9], [-9, 8], [-6, 5], [-7, 1], [-5, -3], [-8, -6], [-6, -8],
    [-4, -5], [0, -7], [4, -5], [6, -8], [8, -6], [5, -3], [7, 1], [6, 5], [9, 8], [7, 9], [4, 7], [1, 10], [2, 14],
  ],
};

// Browser key names -> Tk key names, which turtle programs bind to.
const KEY_NAMES = {
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  " ": "space", Enter: "Return", Escape: "Escape", Backspace: "BackSpace", Tab: "Tab",
  Shift: "Shift_L", Control: "Control_L", Alt: "Alt_L", Delete: "Delete",
};
const KEEP_FROM_PAGE = new Set(["Up", "Down", "Left", "Right", "space", "Tab", "BackSpace"]);

function fontOf(f) {
  const [family, size, style] = f || ["Arial", 8, "normal"];
  const px = Math.max(6, Math.round(Number(size || 8) * 1.333));
  const s = String(style || "").toLowerCase();
  const fam = /courier/i.test(family) ? `"Courier New", Courier, monospace` : `"${family}", Arial, sans-serif`;
  return `${s.includes("italic") ? "italic " : ""}${s.includes("bold") ? "bold " : ""}${px}px ${fam}`;
}

function drawShape(ctx, t, images, toCanvas) {
  const [cx, cy] = toCanvas(t.x, t.y);
  if (t.img) {
    const img = images[t.img];
    if (img && img.complete) ctx.drawImage(img, cx - img.width / 2, cy - img.height / 2);
    return;
  }
  if (t.shape === "blank") return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-(t.h - 90) * Math.PI) / 180);
  ctx.fillStyle = t.f;
  ctx.strokeStyle = t.c;
  ctx.lineWidth = t.o ?? t.o2 ?? 1;
  ctx.beginPath();
  if (t.shape === "circle") {
    ctx.ellipse(0, 0, 10 * t.sw, 10 * t.sl, 0, 0, Math.PI * 2);
  } else {
    const pts = t.poly || POLYS[t.shape] || POLYS.classic;
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * t.sw, -y * t.sl) : ctx.moveTo(x * t.sw, -y * t.sl)));
    ctx.closePath();
  }
  ctx.fill();
  if (ctx.lineWidth) ctx.stroke();
  ctx.restore();
}

function drawScene(canvas, scene, images) {
  const ctx = canvas.getContext("2d");
  const { w, h } = scene;
  const toCanvas = (x, y) => [w / 2 + x, h / 2 - y];
  ctx.fillStyle = scene.bg || "white";
  ctx.fillRect(0, 0, w, h);
  if (scene.bgpic && images[scene.bgpic]?.complete) {
    const img = images[scene.bgpic];
    ctx.drawImage(img, (w - img.width) / 2, (h - img.height) / 2);
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const it of scene.items) {
    if (it.k === "l" || it.k === "p") {
      ctx.beginPath();
      it.pts.forEach(([x, y], i) => {
        const [px, py] = toCanvas(x, y);
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      });
      if (it.k === "p") {
        ctx.closePath();
        ctx.fillStyle = it.f;
        ctx.fill();
      }
      if (it.w) {
        ctx.strokeStyle = it.c;
        ctx.lineWidth = it.w;
        ctx.stroke();
      }
    } else if (it.k === "t") {
      const [px, py] = toCanvas(it.x, it.y);
      ctx.font = fontOf(it.f);
      ctx.fillStyle = it.c;
      ctx.textAlign = it.a === "center" ? "center" : it.a === "right" ? "right" : "left";
      ctx.textBaseline = "bottom";
      const lines = String(it.s).split("\n");
      const lh = parseInt(ctx.font.match(/(\d+)px/)[1], 10) * 1.2;
      lines.forEach((line, i) => ctx.fillText(line, px, py - (lines.length - 1 - i) * lh));
    } else if (it.k === "d") {
      const [px, py] = toCanvas(it.x, it.y);
      ctx.beginPath();
      ctx.arc(px, py, it.r, 0, Math.PI * 2);
      ctx.fillStyle = it.c;
      ctx.fill();
    } else if (it.k === "s") {
      drawShape(ctx, it, images, toCanvas);
    }
  }
  for (const t of scene.turtles) drawShape(ctx, t, images, toCanvas);
}

/**
 * The turtle "window". scene comes from the program; key presses and clicks go
 * back through onEvent. dialog is a pending textinput/numinput, answered by onAnswer.
 */
export default function TurtleStage({ scene, images, onEvent, dialog, onAnswer }) {
  const canvasRef = useRef(null);
  const [focused, setFocused] = useState(false);
  const [value, setValue] = useState("");

  useEffect(() => {
    if (canvasRef.current && scene) drawScene(canvasRef.current, scene, images);
  }, [scene, images]);

  // start with the keyboard on the game
  useEffect(() => {
    canvasRef.current && canvasRef.current.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (dialog) setValue(dialog.spec.default != null ? String(dialog.spec.default) : "");
  }, [dialog]);

  const keyName = (e) => KEY_NAMES[e.key] || e.key;

  const onKeyDown = (e) => {
    const k = keyName(e);
    if (KEEP_FROM_PAGE.has(k)) e.preventDefault();
    onEvent({ t: "key", k });
  };

  const onClick = (e) => {
    const c = canvasRef.current;
    c.focus({ preventScroll: true });
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) * c.width) / r.width - c.width / 2;
    const y = c.height / 2 - ((e.clientY - r.top) * c.height) / r.height;
    onEvent({ t: "click", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  };

  const answer = (e, cancel) => {
    e.preventDefault();
    onAnswer(cancel ? null : value);
    canvasRef.current && canvasRef.current.focus({ preventScroll: true });
  };

  return (
    <div className="turtle-stage">
      <div className="turtle-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={scene?.w || 800}
          height={scene?.h || 600}
          tabIndex={0}
          aria-label={scene?.title || "Turtle graphics"}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => onEvent({ t: "keyup", k: keyName(e) })}
          onClick={onClick}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {!focused && !dialog && <div className="turtle-hint">Click here to use your keyboard</div>}
        {dialog && (
          <form className="turtle-dialog" onSubmit={(e) => answer(e, false)} onKeyDown={(e) => e.stopPropagation()}>
            <strong>{dialog.spec.title}</strong>
            <label>
              {dialog.spec.prompt}
              <input
                autoFocus
                value={value}
                inputMode={dialog.spec.kind === "num" ? "decimal" : undefined}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") answer(e, true);
                }}
              />
            </label>
            <div className="turtle-dialog-actions">
              <button type="button" onClick={(e) => answer(e, true)}>
                Cancel
              </button>
              <button type="submit">OK</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
