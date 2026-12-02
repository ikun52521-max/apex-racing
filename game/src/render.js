// render.js — everything the player sees, drawn on one 2D canvas. The
// circuit (grass, asphalt, curbs, start line, trees, grandstands) is
// painted once to an offscreen canvas; each frame blits it through the
// camera, then draws tyre marks, cars, particles and the HUD on top.
import {
  WORLD_W, WORLD_H, SAMPLES, TRACK_LENGTH, TRACK_HALF_WIDTH,
} from './track.js';
import { TOTAL_LAPS, formatTime, kmh } from './game.js';
import { makeRng } from './random.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

// ---- static background -------------------------------------------------

function trackPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(SAMPLES[0].x, SAMPLES[0].y);
  for (let i = 1; i < SAMPLES.length; i++) ctx.lineTo(SAMPLES[i].x, SAMPLES[i].y);
  ctx.closePath();
}

function curvatureAt(i) {
  const a0 = SAMPLES[(i - 14 + SAMPLES.length) % SAMPLES.length].angle;
  const a1 = SAMPLES[(i + 14) % SAMPLES.length].angle;
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function paintBackground() {
  const bg = document.createElement('canvas');
  bg.width = WORLD_W;
  bg.height = WORLD_H;
  const ctx = bg.getContext('2d');
  const rng = makeRng(20261202);

  // Grass with a mown two-tone checker and speckles.
  ctx.fillStyle = '#3f8f3a';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = '#3a8336';
  const cell = 100;
  for (let y = 0; y < WORLD_H / cell; y++) {
    for (let x = 0; x < WORLD_W / cell; x++) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rng.next() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rng.next() * WORLD_W, rng.next() * WORLD_H, 3, 3);
  }

  // Run-off gravel ring around the asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx);
  ctx.strokeStyle = '#b59a6a';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 34;
  ctx.stroke();

  // Asphalt.
  trackPath(ctx);
  ctx.strokeStyle = '#3c4148';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#454b54';
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 14;
  ctx.stroke();

  // Centre dashes.
  ctx.setLineDash([34, 42]);
  trackPath(ctx);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Edge lines, left and right of the centreline.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES.length; i++) {
      const s = SAMPLES[i % SAMPLES.length];
      const nx = -Math.sin(s.angle) * side * (TRACK_HALF_WIDTH - 4);
      const ny = Math.cos(s.angle) * side * (TRACK_HALF_WIDTH - 4);
      if (i === 0) ctx.moveTo(s.x + nx, s.y + ny);
      else ctx.lineTo(s.x + nx, s.y + ny);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Red/white curbs on the outside of the sharp corners.
  for (let i = 0; i < SAMPLES.length; i += 2) {
    if (curvatureAt(i) < 0.16) continue;
    const s = SAMPLES[i];
    const bend = SAMPLES[(i + 14) % SAMPLES.length].angle - SAMPLES[(i - 14 + SAMPLES.length) % SAMPLES.length].angle;
    let d = bend;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const side = d > 0 ? -1 : 1; // outside of the corner
    const nx = -Math.sin(s.angle) * side;
    const ny = Math.cos(s.angle) * side;
    ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#e23b3b' : '#f5f5f5';
    ctx.save();
    ctx.translate(s.x + nx * (TRACK_HALF_WIDTH + 4), s.y + ny * (TRACK_HALF_WIDTH + 4));
    ctx.rotate(s.angle);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // Start/finish line: checkered band across the asphalt at sample 0.
  const s0 = SAMPLES[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.fillRect(r * 9, -TRACK_HALF_WIDTH + c * (TRACK_HALF_WIDTH * 2 / 8), 9, TRACK_HALF_WIDTH * 2 / 8);
    }
  }
  ctx.restore();

  // Grandstands along the start straight, and a few trees away from the track.
  ctx.fillStyle = '#5a6270';
  ctx.fillRect(560, 880, 420, 46);
  ctx.fillStyle = '#7c8798';
  for (let i = 0; i < 12; i++) ctx.fillRect(572 + i * 34, 886, 22, 12);
  ctx.fillStyle = '#e8e8e8';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('CRIMSON COAST', 600, 924);

  for (let i = 0; i < 70; i++) {
    const x = 40 + rng.next() * (WORLD_W - 80);
    const y = 40 + rng.next() * (WORLD_H - 80);
    let near = false;
    for (let k = 0; k < SAMPLES.length; k += 8) {
      const dx = SAMPLES[k].x - x;
      const dy = SAMPLES[k].y - y;
      if (dx * dx + dy * dy < 130 * 130) { near = true; break; }
    }
    if (near) continue;
    ctx.fillStyle = '#2c6e2a';
    ctx.beginPath();
    ctx.arc(x, y, 13 + rng.next() * 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#35853a';
    ctx.beginPath();
    ctx.arc(x - 4, y - 4, 8 + rng.next() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Infield lake and a tyre wall near the hairpin, for a landmark.
  ctx.fillStyle = '#3f7fb5';
  ctx.beginPath();
  ctx.ellipse(870, 590, 90, 55, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6fb3e0';
  ctx.beginPath();
  ctx.ellipse(870, 590, 70, 40, 0.4, 0, Math.PI * 2);
  ctx.fill();

  return bg;
}

// ---- cars ---------------------------------------------------------------

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -18, -10, 36, 20, 6);
  ctx.fill();
  ctx.fillStyle = car.accent;
  roundRect(ctx, -18, -10, 36, 20, 6);
  ctx.strokeStyle = car.accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Nose and spoiler.
  ctx.fillStyle = car.color;
  ctx.fillRect(14, -8, 5, 16);
  ctx.fillStyle = '#1c1e22';
  ctx.fillRect(-20, -11, 4, 22);
  // Cockpit and windshield.
  ctx.fillStyle = '#20242c';
  roundRect(ctx, -6, -7, 12, 14, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(140,200,255,0.85)';
  ctx.fillRect(4, -6, 4, 12);
  // Wheels.
  ctx.fillStyle = '#14161a';
  ctx.fillRect(-13, -12, 8, 4);
  ctx.fillRect(-13, 8, 8, 4);
  ctx.fillRect(8, -12, 8, 4);
  ctx.fillRect(8, 8, 8, 4);
  // Number on the roof.
  ctx.fillStyle = car.accent;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -1, 0.5);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- the frame ----------------------------------------------------------

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bg = paintBackground();
    this.camX = 800;
    this.camY = 500;
    this.zoom = 1;
  }

  render(race, keys) {
    const ctx = this.ctx;
    const player = race.player;
    // Camera follows the player, easing toward it; zooms out slightly at speed.
    const targetZoom = 1 - Math.min(0.22, Math.abs(player.forwardSpeed()) / 2600);
    this.zoom += (targetZoom - this.zoom) * 0.05;
    const tx = player.x;
    const ty = player.y;
    this.camX += (tx - this.camX) * 0.12;
    this.camY += (ty - this.camY) * 0.12;

    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    const scale = this.zoom;
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(scale, scale);
    ctx.translate(-this.camX, -this.camY);
    ctx.drawImage(this.bg, 0, 0);

    // Tyre marks.
    for (const m of race.tireMarks) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = `rgba(20,20,20,${0.4 * m.life})`;
      ctx.fillRect(-8, -11, 16, 3);
      ctx.fillRect(-8, 8, 16, 3);
      ctx.restore();
    }

    // Cars, furthest first so overlaps read correctly.
    const sorted = [...race.cars].sort((a, b) => (a.y - b.y));
    for (const car of sorted) drawCar(ctx, car);

    // Speed streaks at the screen edge when flat out.
    const spd = Math.abs(player.forwardSpeed());
    if (spd > 420 && race.state === 'racing') {
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = player.angle + Math.PI + (Math.sin(i * 7.3 + performance.now() / 90) * 0.5);
        const d = 240 + (i % 3) * 60;
        const x1 = player.x + Math.cos(a) * d;
        const y1 = player.y + Math.sin(a) * d;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + Math.cos(player.angle) * 46, y1 + Math.sin(player.angle) * 46);
        ctx.stroke();
      }
    }
    ctx.restore();

    this.drawHud(race);
    if (race.state === 'title') this.drawTitle(race);
    if (race.state === 'countdown') this.drawCountdown(race);
    if (race.state === 'finished') this.drawResults(race);
    void keys;
  }

  drawHud(race) {
    const ctx = this.ctx;
    const player = race.player;
    ctx.textBaseline = 'alphabetic';

    // Top-left: lap and position.
    ctx.fillStyle = 'rgba(10,12,16,0.72)';
    roundRect(ctx, 16, 14, 300, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'left';
    const lapText = race.state === 'finished' ? `LAP ${TOTAL_LAPS}/${TOTAL_LAPS}` : `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    ctx.fillText(lapText, 30, 42);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = player.position === 1 ? '#ffd94d' : '#ffffff';
    ctx.fillText(`P${player.position} / ${race.cars.length}`, 30, 68);
    ctx.fillStyle = '#9fe870';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(race.state === 'racing' || race.state === 'finished' ? formatTime(race.raceTime) : 'READY', 302, 40);
    ctx.fillStyle = '#c9d2de';
    ctx.fillText(`BEST ${formatTime(player.bestLapTime)}`, 302, 64);

    // Minimap, top-right.
    const mw = 210;
    const mh = 132;
    const mx = VIEW_W - mw - 16;
    const my = 14;
    ctx.fillStyle = 'rgba(10,12,16,0.72)';
    roundRect(ctx, mx, my, mw, mh, 10);
    ctx.fill();
    const sx = mw / WORLD_W;
    const sy = mh / WORLD_H;
    ctx.save();
    ctx.translate(mx, my);
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES.length; i += 4) {
      const s = SAMPLES[i % SAMPLES.length];
      if (i === 0) ctx.moveTo(s.x * sx, s.y * sy);
      else ctx.lineTo(s.x * sx, s.y * sy);
    }
    ctx.strokeStyle = '#8b939e';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#e8ecf1';
    ctx.lineWidth = 4;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#c9d2de';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CRIMSON COAST', mx + 4, my + mh - 8);

    // Speedometer, bottom-right.
    const speed = kmh(player.forwardSpeed());
    ctx.fillStyle = 'rgba(10,12,16,0.72)';
    roundRect(ctx, VIEW_W - 236, VIEW_H - 96, 220, 80, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(speed), VIEW_W - 84, VIEW_H - 36);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = '#9fe870';
    ctx.fillText('km/h', VIEW_W - 28, VIEW_H - 36);
    // Speed bar.
    const frac = Math.min(1, Math.abs(player.forwardSpeed()) / player.topSpeed);
    ctx.fillStyle = '#2a2f36';
    roundRect(ctx, VIEW_W - 220, VIEW_H - 22, 188, 8, 4);
    ctx.fill();
    ctx.fillStyle = frac > 0.85 ? '#ff5a4d' : '#9fe870';
    roundRect(ctx, VIEW_W - 220, VIEW_H - 22, 188 * frac, 8, 4);
    ctx.fill();
    if (player.offTrack && race.state === 'racing') {
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('OFF TRACK — SLOW!', VIEW_W - 28, VIEW_H - 108);
    }

    // Race position list, left edge.
    ctx.textAlign = 'left';
    race.positions.forEach((car, i) => {
      const y = 108 + i * 26;
      ctx.fillStyle = 'rgba(10,12,16,0.55)';
      roundRect(ctx, 16, y - 18, 168, 22, 6);
      ctx.fill();
      ctx.fillStyle = car.color;
      ctx.fillRect(22, y - 13, 12, 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(`${i + 1}. ${car.name}`, 40, y - 2);
      ctx.fillStyle = '#c9d2de';
      ctx.textAlign = 'right';
      ctx.fillText(car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, TOTAL_LAPS)}`, 176, y - 2);
      ctx.textAlign = 'left';
    });

    // Final-lap banner.
    if (race.state === 'racing' && player.lap === TOTAL_LAPS && !player.finished) {
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FINAL LAP', VIEW_W / 2, 120);
    }
    if (race.message) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(race.message, VIEW_W / 2, 150);
    }
  }

  drawCountdown(race) {
    const ctx = this.ctx;
    const step = Math.floor(race.stateTime / 0.8);
    ctx.fillStyle = 'rgba(10,12,16,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Start lights.
    for (let i = 0; i < 3; i++) {
      const lit = step > i;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a2020';
      ctx.beginPath();
      ctx.arc(VIEW_W / 2 - 70 + i * 70, 300, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(step >= 3 ? 'GO!' : String(3 - step), VIEW_W / 2, 420);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#c9d2de';
    ctx.fillText('Hold UP to launch — first to 3 laps wins', VIEW_W / 2, 470);
  }

  drawTitle(race) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('APEX RACING', VIEW_W / 2, 250);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('Crimson Coast Circuit  •  3 laps  •  4 cars', VIEW_W / 2, 305);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#dfe6ee';
    ctx.fillText('Out-brake your rivals into the hairpin. Drift the S-curves. Mind the grass.', VIEW_W / 2, 345);
    ctx.fillStyle = '#9fe870';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Press ENTER to race', VIEW_W / 2, 430);
    ctx.fillStyle = '#ffffff';
    ctx.font = '19px sans-serif';
    ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → / A D steer    SPACE handbrake drift', VIEW_W / 2, 490);
    ctx.fillText('R restart    M sound on/off', VIEW_W / 2, 520);
    ctx.fillStyle = '#9aa5b1';
    ctx.font = '16px sans-serif';
    ctx.fillText('Same seed, same race — every rival drives the same line every time.', VIEW_W / 2, 580);
    void race;
  }

  drawResults(race) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    const playerPos = race.player.position;
    ctx.fillStyle = playerPos === 1 ? '#ffd94d' : '#ffffff';
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText(playerPos === 1 ? 'YOU WIN!' : `FINISH — P${playerPos}`, VIEW_W / 2, 150);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Winner: ${race.winner.name}  •  ${formatTime(race.winner.finishTime)}`, VIEW_W / 2, 190);
    // Results table.
    const x = VIEW_W / 2 - 260;
    let y = 250;
    ctx.textAlign = 'left';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#9aa5b1';
    ctx.fillText('POS', x, y);
    ctx.fillText('DRIVER', x + 70, y);
    ctx.fillText('TIME', x + 260, y);
    ctx.fillText('BEST LAP', x + 400, y);
    y += 14;
    ctx.fillStyle = '#5a636e';
    ctx.fillRect(x, y, 520, 2);
    y += 34;
    race.results.forEach((car, i) => {
      ctx.fillStyle = car.isPlayer ? '#ffd94d' : '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`P${i + 1}`, x, y);
      ctx.fillStyle = car.color;
      ctx.fillRect(x + 62, y - 15, 16, 16);
      ctx.fillStyle = car.isPlayer ? '#ffd94d' : '#ffffff';
      ctx.fillText(car.name, x + 88, y);
      ctx.fillText(formatTime(car.finishTime), x + 260, y);
      ctx.fillText(formatTime(car.bestLapTime), x + 400, y);
      y += 38;
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fe870';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('Press R to race again', VIEW_W / 2, y + 40);
  }
}
