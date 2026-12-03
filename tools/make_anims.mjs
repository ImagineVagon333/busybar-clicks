// Renders the firework and flame animations into src/animations/*.anim.
//
// The .anim encoder is not reimplemented here: it is taken from the BUSY Bar's own Local Web (the Draw Tool chunk,
// `/_nuxt/index-<hash>.js`), so the files are exactly what the firmware expects.
//
//   node tools/make_anims.mjs <path to index-<hash>.js from the bar's Local Web>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const chunk = readFileSync(process.argv[2], "utf8");
const from = chunk.indexOf('du="bicycle1"');
const to = chunk.indexOf("async function bo(");
if (from < 0 || to < 0) throw new Error("encoder not found in the chunk");
// The slice declares constants and functions only; the encoder entry point is `pu(frames, {fps, colorMode, sections})`.
const encode = new Function(`const ${chunk.slice(from, to)}; return pu;`)();

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "src", "animations");
mkdirSync(out, { recursive: true });

function frame(w, h) {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(0).map((v, i) => (i % 4 === 3 ? 255 : 0)) };
}
function set(f, x, y, [r, g, b], k = 1) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= f.width || y >= f.height) return;
  const o = (y * f.width + x) * 4;
  // Brightest wins where sparks overlap.
  f.data[o] = Math.max(f.data[o], r * k);
  f.data[o + 1] = Math.max(f.data[o + 1], g * k);
  f.data[o + 2] = Math.max(f.data[o + 2], b * k);
}

async function save(name, frames, fps) {
  const blob = encode(frames, { fps, colorMode: "rgb888" });
  const bytes = Buffer.from(await blob.arrayBuffer());
  writeFileSync(join(out, name), bytes);
  console.log(`${name}: ${frames.length} frames @ ${fps} fps, ${bytes.length} bytes`);
}

// ---------- Firework: 24x16, rocket from the bottom, then two rings of sparks that spread, sag and fade. ----------
const FW_W = 24;
const FW_H = 16;
const FW_FPS = 30;
const RISE_MS = 400;
const BURST_MS = 1100;
const FW_COLORS = {
  cyan: [[0, 220, 255], [255, 255, 255]],
  pink: [[255, 60, 200], [255, 220, 120]],
  gold: [[255, 200, 0], [255, 120, 0]],
  green: [[60, 255, 90], [200, 255, 255]],
};

for (const [name, [outerColor, innerColor]] of Object.entries(FW_COLORS)) {
  const frames = [];
  const total = Math.round(((RISE_MS + BURST_MS) / 1000) * FW_FPS);
  const cx = 12;
  const cy = 6;
  for (let n = 0; n <= total; n++) {
    const t = (n / FW_FPS) * 1000;
    const f = frame(FW_W, FW_H);
    if (t < RISE_MS) {
      const u = t / RISE_MS;
      const y = 15 - (15 - cy) * (1 - (1 - u) * (1 - u));
      const wiggle = Math.sin(u * 9) * 0.6;
      set(f, cx + wiggle, y, [255, 240, 200]);
      set(f, cx + wiggle * 0.5, y + 1, [255, 150, 40], 0.8);
      set(f, cx, y + 2, [200, 70, 10], 0.5);
      set(f, cx, y + 3, [120, 30, 0], 0.3);
    } else {
      const u = Math.min(1, (t - RISE_MS) / BURST_MS);
      const ease = 1 - (1 - u) ** 3;
      const k = Math.max(0, 1 - u * 1.05);
      const sag = 4 * u * u;
      if (u < 0.12) {
        const b = 1 - u / 0.12;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set(f, cx + dx, cy + dy, [255, 255, 255], dx && dy ? b * 0.5 : b);
      }
      const outer = 20;
      for (let i = 0; i < outer; i++) {
        const a = (i / outer) * Math.PI * 2;
        const r = 1 + 10 * ease;
        const twinkle = u > 0.55 && (i + n) % 3 === 0 ? 0.35 : 1;
        set(f, cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 0.85 + sag, outerColor, k * twinkle);
        const rt = r * 0.8;
        set(f, cx + Math.cos(a) * rt * 1.15, cy + Math.sin(a) * rt * 0.85 + sag * 0.8, outerColor, k * 0.35);
      }
      const inner = 10;
      for (let i = 0; i < inner; i++) {
        const a = ((i + 0.5) / inner) * Math.PI * 2;
        const r = 0.5 + 5.5 * ease;
        set(f, cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 0.85 + sag, innerColor, k);
      }
    }
    frames.push(f);
  }
  // Last frame black, so whatever stays on screen until the element times out is invisible.
  frames.push(frame(FW_W, FW_H));
  await save(`firework_${name}.anim`, frames, FW_FPS);
}

// ---------- Flames: 72x16, a seamless loop of fire along the bottom with embers. ----------
{
  const W = 72;
  const H = 16;
  const FPS = 20;
  const N = 24; // loop length in frames
  // Deterministic noise so the loop is reproducible.
  let s = 12345;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const phases = Array.from({ length: W / 2 }, () => rnd() * Math.PI * 2);
  const speeds = Array.from({ length: W / 2 }, () => 1 + Math.floor(rnd() * 3));
  const embers = Array.from({ length: 10 }, () => ({ x: rnd() * W, off: Math.floor(rnd() * N), drift: rnd() - 0.5 }));
  const frames = [];
  for (let n = 0; n < N; n++) {
    const f = frame(W, H);
    for (let i = 0; i < W / 2; i++) {
      // Integer multiples of the loop period keep the loop seamless.
      const p = (n / N) * Math.PI * 2 * speeds[i] + phases[i];
      const wobble = 0.5 + 0.5 * Math.sin(p) * 0.75 + 0.25 * Math.sin(2 * p + i);
      const h = Math.max(1, Math.round(2 + 9 * wobble));
      for (let j = 0; j < h; j++) {
        const fr = j / Math.max(1, h - 1);
        const rgb = fr < 0.3 ? [255, 230, 90] : fr < 0.6 ? [255, 140, 0] : fr < 0.85 ? [230, 50, 0] : [120, 10, 0];
        set(f, i * 2, 15 - j, rgb, 0.7);
        set(f, i * 2 + 1, 15 - j, rgb, 0.7);
      }
    }
    for (const e of embers) {
      const age = (n + e.off) % N;
      const y = 13 - age * 0.6;
      if (y >= 0) set(f, (e.x + e.drift * age + W) % W, y, [255, 200, 60], 1 - age / N);
    }
    frames.push(f);
  }
  await save("flames.anim", frames, FPS);
}
