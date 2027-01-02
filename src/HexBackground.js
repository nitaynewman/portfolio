import React, { useRef, useEffect } from "react";

const HEX_SIZE = 40;
const GAP = 2;
const BG = "#081b29";
const GLOW_RGB = "0, 171, 240";

// A still hex texture, lit from the top right. It used to follow the mouse on every
// frame, which made the hero feel busy and kept a render loop running.
export default function HexBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    const drawHex = (cx, cy, r) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const x = cx + r * Math.cos(a);
        const y = cy + r * Math.sin(a);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const draw = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      const { width, height } = canvas;
      const gx = width * 0.82;
      const gy = height * 0.25;
      const radius = Math.max(width, height) * 0.55;

      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, width, height);

      // shows only through the gaps between hexes
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius);
      glow.addColorStop(0, `rgba(${GLOW_RGB}, 0.45)`);
      glow.addColorStop(0.5, `rgba(${GLOW_RGB}, 0.12)`);
      glow.addColorStop(1, `rgba(${GLOW_RGB}, 0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      const hexW = HEX_SIZE * Math.sqrt(3);
      const rowH = HEX_SIZE * 1.5;
      const cols = Math.ceil(width / hexW) + 2;
      const rows = Math.ceil(height / rowH) + 2;
      ctx.fillStyle = BG;
      for (let row = -1; row < rows; row++) {
        const offset = row % 2 !== 0 ? hexW / 2 : 0;
        for (let col = -1; col < cols; col++) {
          drawHex(col * hexW + offset, row * rowH, HEX_SIZE - GAP);
          ctx.fill();
        }
      }
    };

    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
}
