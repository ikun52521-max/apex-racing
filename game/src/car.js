// car.js — arcade car physics for Apex Racing. One velocity vector, a
// heading, and a grip model: on asphalt the car sticks to its heading,
// on grass it slides and slows, and the handbrake breaks the rear loose
// for a drift. Fixed timestep only; no randomness here.
import { TRACK_HALF_WIDTH, GRASS_LIMIT, SAMPLES, nearestSample } from './track.js';

export const CAR_HALF_LENGTH = 17;
export const CAR_HALF_WIDTH = 9;

export class Car {
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.accent = opts.accent;
    this.number = opts.number;
    this.isPlayer = !!opts.isPlayer;
    // Tuning: top speed, acceleration and grip differ per car.
    this.topSpeed = opts.topSpeed; // px/s
    this.accel = opts.accel; // px/s^2
    this.grip = opts.grip; // 0..1, how fast sideways velocity is killed
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0; // forward speed along heading
    this.steer = 0; // -1..1, smoothed
    this.drifting = false;
    this.offTrack = false;
    this.skid = 0; // 0..1, how hard the tyres are sliding (for marks/sound)
    this.sampleIndex = 0;
    this.sampleDist = 0;
    this.progress = 0; // metres along the lap, for lap/position logic
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.checkpoint = false; // passed the halfway mark this lap
    this.lastLapTime = null;
    this.bestLapTime = null;
    this.lapStartTime = 0;
    this.stuckTime = 0;
  }

  forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  lateralSpeed() {
    return -this.vx * Math.sin(this.angle) + this.vy * Math.cos(this.angle);
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }
  // dt: fixed step in seconds. trackPos: { index, dist } from nearestSample.
  step(input, dt, trackPos) {
    this.sampleIndex = trackPos.index;
    this.sampleDist = trackPos.dist;
    this.offTrack = trackPos.dist > TRACK_HALF_WIDTH;

    const fwd = this.forwardSpeed();
    const lat = this.lateralSpeed();

    // Steering: sharper at low speed, gentler flat-out; drift widens it.
    const steerTarget = input.steer;
    this.steer += (steerTarget - this.steer) * Math.min(1, dt * 9);
    const speedFactor = Math.max(0.35, 1 - Math.abs(fwd) / (this.topSpeed * 1.6));
    const turnRate = this.steer * 2.5 * speedFactor * (input.handbrake ? 1.5 : 1);
    this.angle += turnRate * dt * Math.sign(fwd || 1) * Math.min(1, Math.abs(fwd) / 60 + 0.15);

    // Engine and brakes along the heading.
    let accel = 0;
    if (input.throttle > 0) accel += this.accel * input.throttle;
    if (input.brake > 0) accel -= (fwd > 0 ? this.accel * 1.4 : this.accel * 0.8) * input.brake;
    // Drag + rolling resistance; grass drags much harder.
    const drag = this.offTrack ? 0.9 : 0.22;
    accel -= fwd * drag * Math.abs(fwd) / 240;
    if (this.offTrack) accel -= fwd * 0.55;
    if (input.handbrake) accel -= fwd * 0.5;

    let newFwd = fwd + accel * dt;
    const cap = this.offTrack ? this.topSpeed * 0.55 : this.topSpeed;
    if (newFwd > cap) newFwd = cap;
    if (newFwd < -this.topSpeed * 0.32) newFwd = -this.topSpeed * 0.32;

    // Lateral grip: asphalt holds, grass slides, handbrake lets go.
    let gripRate = this.offTrack ? 3.2 : 8.5;
    if (input.handbrake) gripRate = 2.1;
    const gripKeep = Math.exp(-gripRate * this.grip * dt);
    const newLat = lat * gripKeep;

    this.drifting = Math.abs(newLat) > 55 || (input.handbrake && Math.abs(fwd) > 120);
    this.skid = Math.min(1, Math.abs(newLat) / 160 + (this.drifting ? 0.35 : 0));

    this.vx = Math.cos(this.angle) * newFwd - Math.sin(this.angle) * newLat;
    this.vy = Math.sin(this.angle) * newFwd + Math.cos(this.angle) * newLat;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = newFwd;

    // Barrier: a soft wall beyond the grass runoff pushes the car back in
    // and scrubs speed, so nobody can cut the whole circuit.
    if (trackPos.dist > GRASS_LIMIT) {
      const s = nearestSample(this.x, this.y, this.sampleIndex);
      const sample = SAMPLES[s.index];
      const rx = this.x - sample.x;
      const ry = this.y - sample.y;
      const rl = Math.hypot(rx, ry) || 1;
      const nx = rx / rl;
      const ny = ry / rl;
      this.x = sample.x + nx * (GRASS_LIMIT - 6);
      this.y = sample.y + ny * (GRASS_LIMIT - 6);
      // Kill the outward velocity component.
      const out = this.vx * nx + this.vy * ny;
      if (out > 0) {
        this.vx -= nx * out * 1.4;
        this.vy -= ny * out * 1.4;
      }
    }
  }
}

// Resolve a pairwise collision: two circles, push apart and trade a little
// speed so bumps feel physical instead of ghosting through.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d === 0) return;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = (min - d) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}
