import { useEffect, useRef } from "react";

// Animated mesh gradient for the hero. It is drawn inside a container that is
// skewed by -12deg (transform-origin 0 0), so every pixel works out where it
// lands on screen (sy = localY - x * tan12) and colours itself in screen space.
//
// The h1 sits on top with `mix-blend-mode: color-burn`. Colour-burn of a dark
// grey over pure blue, violet or gold collapses to a saturated colour with poor
// contrast, so the area behind the text column (`zone`, in hero pixels) leans
// to lagoon and teal, which burn to deep navy and near-black. The header strip
// stays blue/violet so the white nav reads. Everything else is free to be loud.

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Ashima Arts 3D simplex noise (MIT), followed by the palette.
const FRAG = `
precision highp float;
uniform vec2 uSize;
uniform float uScale;
uniform float uTime;
uniform float uSkew;
uniform vec4 uZone;
uniform float uHeader;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

const vec3 BLUE   = vec3(0.122, 0.369, 1.000); // #1f5eff
const vec3 VIOLET = vec3(0.478, 0.235, 1.000); // #7a3cff
const vec3 GOLD   = vec3(1.000, 0.714, 0.212); // #ffb636
const vec3 TEAL   = vec3(0.000, 0.831, 0.706); // #00d4b4
const vec3 LAGOON = vec3(0.361, 0.784, 0.961); // #5cc8f5
const vec3 ICE    = vec3(0.580, 0.890, 0.985); // #94e3fb

void main() {
  vec2 frag = gl_FragCoord.xy / uScale;
  float x = frag.x;
  float ly = uSize.y - frag.y;
  vec2 p = vec2(x, ly - x * uSkew);   // where this pixel lands on screen
  vec2 q = p / 820.0;
  float t = uTime;

  // Domain warp: slow, large swirls.
  float w1 = snoise(vec3(q * 0.85, t * 0.045));
  float w2 = snoise(vec3(q * 0.85 + vec2(7.3, -2.1), t * 0.045 + 3.1));
  vec2 qw = q + 0.42 * vec2(w1, w2);

  float n1 = snoise(vec3(qw * 1.05, t * 0.065));
  float n2 = snoise(vec3(qw * 1.45 + vec2(11.0, 4.0), t * 0.08));
  float n3 = snoise(vec3(qw * 0.75 - vec2(5.0, 9.0), t * 0.055));

  // Header strip: no gold or teal behind white nav text.
  float below = smoothstep(uHeader + 10.0, uHeader + 150.0, p.y + 40.0 * w2);

  // Warm corner: gold gathers toward the lower right, away from the text.
  float warm = smoothstep(uZone.z - 60.0, uZone.z + 560.0, p.x) * smoothstep(uHeader + 160.0, max(uZone.w, uHeader + 260.0), p.y);

  vec3 col = mix(BLUE, VIOLET, smoothstep(-0.35, 0.55, n1));
  col = mix(col, GOLD, smoothstep(0.18 - 0.5 * warm, 0.72 - 0.38 * warm, n2) * 0.96 * below);
  col = mix(col, TEAL, smoothstep(0.32, 0.85, n3) * 0.85 * below);
  col = mix(col, LAGOON, smoothstep(0.55, 0.95, -n2) * 0.55 * below);

  // Text zone: lagoon and teal, softly warped edges.
  vec3 zc = mix(LAGOON, TEAL, smoothstep(-0.45, 0.65, n1 * 0.7 + n3 * 0.5));
  zc = mix(zc, ICE, smoothstep(0.15, 0.85, n2) * 0.45);
  float dx = max(uZone.x - p.x, p.x - uZone.z);
  float dy = max(uZone.y - p.y, p.y - uZone.w);
  float d = max(dx, dy) + 55.0 * snoise(vec3(q * 2.4, t * 0.07));
  float m = (1.0 - smoothstep(0.0, 210.0, d)) * below;
  col = mix(col, zc, m);

  // A touch of grain so the blends never band.
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * (1.6 / 255.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const SKEW = Math.tan((12 * Math.PI) / 180);

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(log || "shader compile failed");
  }
  return sh;
}

export default function GradientCanvas({ zone, header = 72, className = "" }) {
  const canvasRef = useRef(null);
  const zoneRef = useRef(zone);
  const redrawRef = useRef(null);

  useEffect(() => {
    zoneRef.current = zone;
    redrawRef.current?.();
  }, [zone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl = null;
    try {
      gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: "low-power" });
    } catch {
      gl = null;
    }
    if (!gl) return; // the wrapper's CSS gradient stays visible

    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link failed");
    } catch (err) {
      console.warn("[hero gradient] falling back to CSS:", err.message);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = {
      size: gl.getUniformLocation(prog, "uSize"),
      scale: gl.getUniformLocation(prog, "uScale"),
      time: gl.getUniformLocation(prog, "uTime"),
      skew: gl.getUniformLocation(prog, "uSkew"),
      zone: gl.getUniformLocation(prog, "uZone"),
      header: gl.getUniformLocation(prog, "uHeader"),
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0;
    let h = 0;
    let scale = 0.5;
    let raf = 0;
    let visible = true;
    let elapsed = 9; // seconds of animation time; a pleasant starting frame
    let last = 0;
    let drewOnce = false;

    function resize() {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      scale = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
      const bw = Math.max(1, Math.round(w * scale));
      const bh = Math.max(1, Math.round(h * scale));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      gl.viewport(0, 0, bw, bh);
    }

    function draw() {
      if (!w || !h) return;
      const z = zoneRef.current;
      gl.uniform2f(u.size, w, h);
      gl.uniform1f(u.scale, canvas.width / w);
      gl.uniform1f(u.time, elapsed);
      gl.uniform1f(u.skew, SKEW);
      if (z) gl.uniform4f(u.zone, z.x0, z.y0, z.x1, z.y1);
      else gl.uniform4f(u.zone, 0, 0, w * 0.55, h * 0.6);
      gl.uniform1f(u.header, header);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!drewOnce) {
        drewOnce = true;
        canvas.dataset.ready = "true";
      }
    }

    function frame(now) {
      raf = 0;
      if (!visible || document.hidden || reduce.matches) {
        last = 0;
        return;
      }
      if (last) elapsed += Math.min(0.05, (now - last) / 1000);
      last = now;
      draw();
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (reduce.matches) {
        draw(); // one frozen frame
        return;
      }
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    redrawRef.current = () => {
      if (reduce.matches || !raf) draw();
    };

    const ro = new ResizeObserver(() => {
      resize();
      draw(); // resizing clears the buffer; repaint immediately
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);

    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);
    const onMotion = () => start();
    reduce.addEventListener?.("change", onMotion);

    resize();
    draw();
    start();

    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      reduce.removeEventListener?.("change", onMotion);
      redrawRef.current = null;
      // No loseContext(): StrictMode re-runs this effect on the same canvas,
      // and a lost context would be handed straight back.
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [header]);

  return <canvas ref={canvasRef} className={`mk-gradient-canvas ${className}`} aria-hidden="true" />;
}
