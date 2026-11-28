import { useEffect, useRef } from "react";

// A rotating dotted globe. Points sit on a Fibonacci sphere; depth drives size
// and alpha. Each time a new ledger closes (`pulseKey` changes) a gold ripple
// runs across the surface from a point facing the viewer, so the motion you see
// is tied to the real network. Static under prefers-reduced-motion; paused
// while offscreen or while the tab is hidden.

const N = 2600;
const TILT = 0.38;
const SPIN = 0.085; // rad/s
const RIPPLE_SPEED = 1.05; // rad/s across the surface
const RIPPLE_LIFE = 2.6; // s

const PALETTE = ["#00d4b4", "#29a8ff", "#1f5eff", "#7a3cff"];
const GOLD = "#ffb636";

function makeSprite(color, px) {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d");
  const r = px / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, color);
  grad.addColorStop(0.55, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  return c;
}

export default function Globe({ pulseKey, className = "" }) {
  const canvasRef = useRef(null);
  const pulseRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Points and their palette band (by latitude, with a little longitude mix).
    const pts = new Float32Array(N * 3);
    const band = new Uint8Array(N);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - ((i + 0.5) / N) * 2;
      const r = Math.sqrt(1 - y * y);
      const phi = i * golden;
      const x = Math.cos(phi) * r;
      const z = Math.sin(phi) * r;
      pts[i * 3] = x;
      pts[i * 3 + 1] = y;
      pts[i * 3 + 2] = z;
      const v = (1 - y) / 2 + 0.12 * x;
      band[i] = Math.max(0, Math.min(PALETTE.length - 1, Math.floor(v * PALETTE.length)));
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let dpr = 1;
    let size = 0;
    let sprites = [];
    let gold = null;
    let raf = 0;
    let visible = true;
    let angle = 0.6;
    let last = 0;
    const ripples = [];

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = canvas.clientWidth;
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = canvas.height = px;
      }
      const spritePx = Math.max(10, Math.round(10 * dpr));
      sprites = PALETTE.map((c) => makeSprite(c, spritePx));
      gold = makeSprite(GOLD, spritePx);
    }

    const ca = Math.cos(TILT);
    const sa = Math.sin(TILT);

    // Model-space point currently facing the viewer (slightly above centre).
    function frontPoint() {
      let best = 0;
      let bestZ = -2;
      const target = 0.55 + Math.random() * 0.4;
      const cs = Math.cos(angle);
      const sn = Math.sin(angle);
      for (let k = 0; k < 40; k++) {
        const i = (Math.random() * N) | 0;
        const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
        const z1 = -x * sn + z * cs;
        const z2 = y * sa + z1 * ca;
        const score = -Math.abs(z2 - target);
        if (score > bestZ) {
          bestZ = score;
          best = i;
        }
      }
      return [pts[best * 3], pts[best * 3 + 1], pts[best * 3 + 2]];
    }

    pulseRef.current = () => {
      if (reduce.matches) return;
      ripples.push({ o: frontPoint(), t0: performance.now() / 1000 });
      if (ripples.length > 4) ripples.shift();
    };

    function draw(nowS) {
      if (!size) return;
      const W = canvas.width;
      const R = W * 0.44;
      const cx = W / 2;
      const cy = W / 2;
      ctx.clearRect(0, 0, W, W);

      // Soft halo behind the sphere.
      const halo = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.18);
      halo.addColorStop(0, "rgba(31,94,255,0.10)");
      halo.addColorStop(1, "rgba(31,94,255,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, W);

      for (let k = ripples.length - 1; k >= 0; k--) {
        if (nowS - ripples[k].t0 > RIPPLE_LIFE) ripples.splice(k, 1);
      }

      const cs = Math.cos(angle);
      const sn = Math.sin(angle);
      const base = 3.4 * dpr;
      for (let i = 0; i < N; i++) {
        const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
        const x1 = x * cs + z * sn;
        const z1 = -x * sn + z * cs;
        const y2 = y * ca - z1 * sa;
        const z2 = y * sa + z1 * ca; // +1 faces the viewer
        const depth = (z2 + 1) / 2;
        let alpha = z2 > 0 ? 0.28 + 0.72 * Math.pow(depth, 1.6) : 0.06 + 0.16 * depth;
        let s = base * (0.55 + 0.6 * depth);
        let sprite = sprites[band[i]];

        if (ripples.length && z2 > -0.1) {
          let hit = 0;
          for (const rp of ripples) {
            const age = nowS - rp.t0;
            const ang = Math.acos(Math.max(-1, Math.min(1, x * rp.o[0] + y * rp.o[1] + z * rp.o[2])));
            const front = age * RIPPLE_SPEED;
            const dd = (ang - front) / 0.075;
            const v = Math.exp(-dd * dd) * (1 - age / RIPPLE_LIFE);
            if (v > hit) hit = v;
          }
          if (hit > 0.08) {
            sprite = gold;
            alpha = Math.min(1, alpha + hit);
            s *= 1 + 0.7 * hit;
          }
        }

        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, cx + x1 * R - s / 2, cy - y2 * R - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      raf = 0;
      if (!visible || document.hidden || reduce.matches) {
        last = 0;
        return;
      }
      const s = now / 1000;
      if (last) angle += SPIN * Math.min(0.05, s - last);
      last = s;
      draw(s);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduce.matches) {
        draw(performance.now() / 1000);
        return;
      }
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    const ro = new ResizeObserver(() => {
      resize();
      draw(performance.now() / 1000);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);
    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);

    resize();
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      pulseRef.current = null;
    };
  }, []);

  // Fire a ripple when a new ledger arrives (not on the very first value).
  const seen = useRef(null);
  useEffect(() => {
    if (pulseKey == null) return;
    if (seen.current != null && seen.current !== pulseKey) pulseRef.current?.();
    seen.current = pulseKey;
  }, [pulseKey]);

  return <canvas ref={canvasRef} className={`block aspect-square w-full ${className}`} aria-hidden="true" />;
}
