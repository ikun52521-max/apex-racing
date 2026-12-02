// track.js — the Crimson Coast Circuit: one closed loop, sampled from a
// Catmull-Rom spline through hand-placed control points. The track is a
// dense polyline with cumulative distances, so cars can ask for the nearest
// point on the centreline, their progress along the lap, and the racing line.
export const WORLD_W = 1600;
export const WORLD_H = 1000;
export const TRACK_HALF_WIDTH = 46;
export const GRASS_LIMIT = 128; // beyond this, the barrier pushes a car back

// Control points of the circuit, clockwise. The start/finish straight is
// along the bottom (y ~ 830), heading +x.
const CONTROL = [
  [420, 830], [1150, 830], [1400, 780], [1490, 620], [1440, 430],
  [1260, 300], [1010, 290], [830, 380], [640, 300], [430, 330],
  [280, 470], [250, 660],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const n = CONTROL.length;
  const pts = [];
  const SEGMENTS = 24; // samples per spline span
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SEGMENTS; s++) {
      pts.push(catmullRom(p0, p1, p2, p3, s / SEGMENTS));
    }
  }
  // Cumulative distance and heading per sample.
  let dist = 0;
  const samples = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const seg = Math.hypot(dx, dy);
    const out = { x: p[0], y: p[1], s: dist, angle: Math.atan2(dy, dx) };
    dist += seg;
    return out;
  });
  return { samples, length: dist };
}

const { samples, length } = buildSamples();
export const TRACK_LENGTH = length;
export const SAMPLES = samples;

// Curvature ahead of a sample: how sharply the track bends in the next
// stretch. AI uses it to pick a cornering speed.
function curvatureAt(index, ahead) {
  const a0 = samples[index].angle;
  const a1 = samples[(index + ahead) % samples.length].angle;
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

// Suggested speed (px/s) at a sample, from the bend ahead of it.
export function targetSpeedAt(index) {
  const bend = curvatureAt(index, 26) + 0.6 * curvatureAt(index, 52);
  // Straight: ~520 px/s. Hairpin: ~190 px/s.
  return Math.max(185, 540 - bend * 620);
}

// Nearest centreline sample to (x, y). Searches around a hint index first
// (cars move little per step), falling back to a full scan.
export function nearestSample(x, y, hint = 0) {
  const n = samples.length;
  let best = hint;
  let bestD = Infinity;
  const span = 90;
  for (let k = -span; k <= span; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the local search landed far away, the hint was stale: scan all.
  if (bestD > 120 * 120) {
    for (let i = 0; i < n; i++) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// A point on the racing line: centreline eased toward the inside of the
// corner ahead, so AI cars take a believable line instead of the middle.
export function racingLinePoint(index, lookAhead) {
  const i = (index + lookAhead) % samples.length;
  const bend = samples[(index + 30) % samples.length].angle - samples[index].angle;
  let d = bend;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const side = d > 0 ? 1 : -1; // turning left => inside is to the left
  const inset = Math.min(26, Math.abs(d) * 40);
  const a = samples[i].angle;
  const nx = -Math.sin(a) * side * inset;
  const ny = Math.cos(a) * side * inset;
  return { x: samples[i].x + nx, y: samples[i].y + ny, angle: a };
}

// Start-line sample (index 0) and the grid slots behind it.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 34 + row * 46;
  const side = col === 0 ? -24 : 24;
  const a = samples[0].angle;
  const x = samples[0].x - Math.cos(a) * back - Math.sin(a) * side;
  const y = samples[0].y - Math.sin(a) * back + Math.cos(a) * side;
  return { x, y, angle: a };
}
