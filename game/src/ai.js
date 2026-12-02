// ai.js — the AI drivers. Each one chases a point on the racing line a
// little ahead, brakes for the corner speed the track suggests, and eases
// off when another car is right in front of it. Off the asphalt it forgets
// the racing line and heads straight back to the centreline, slowly, so a
// mistake costs time instead of ending the race. Skill differs per driver
// (reaction, cornering courage, top speed), so the field spreads out and
// the race stays close without rubber-banding.
import { SAMPLES, racingLinePoint, targetSpeedAt } from './track.js';

export class AiDriver {
  constructor(car, opts) {
    this.car = car;
    this.skill = opts.skill; // 0..1
    this.courage = opts.courage; // 0..1, how late it brakes
    this.lookAhead = Math.round(13 + this.skill * 7);
    this.wobble = opts.wobble; // seeded per-driver line offset
  }

  // Returns the same input shape the player's keyboard produces.
  drive(cars) {
    const car = this.car;
    // Off-track recovery: aim at the centreline itself and slow down,
    // instead of chasing a racing-line point across the grass.
    let target;
    let speedCap = Infinity;
    if (car.offTrack) {
      const s = SAMPLES[car.sampleIndex];
      target = { x: s.x, y: s.y, angle: s.angle };
      speedCap = 250;
    } else {
      target = racingLinePoint(car.sampleIndex, this.lookAhead);
    }
    // Aim at the target point, with a small per-driver offset so the
    // cars don't stack on one identical line.
    const tx = target.x + Math.cos(target.angle + Math.PI / 2) * this.wobble;
    const ty = target.y + Math.sin(target.angle + Math.PI / 2) * this.wobble;
    const dx = tx - car.x;
    const dy = ty - car.y;
    const want = Math.atan2(dy, dx);
    let diff = want - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 3.0));

    // Corner speed: brake early when the bend ahead demands it.
    const ahead = targetSpeedAt(car.sampleIndex) * (0.92 + this.courage * 0.1);
    let throttle = 1;
    let brake = 0;
    if (car.forwardSpeed() > ahead || car.forwardSpeed() > speedCap) {
      brake = 1;
      throttle = 0;
    }
    // A hard turn ahead means lift, even before the corner speed bites.
    if (Math.abs(diff) > 0.55 && car.forwardSpeed() > 240) {
      throttle = 0;
      brake = 0.6;
    }

    // Don't ram the car ahead: lift when close and roughly in line.
    for (const other of cars) {
      if (other === car) continue;
      const ox = other.x - car.x;
      const oy = other.y - car.y;
      const dist = Math.hypot(ox, oy);
      if (dist < 64) {
        const along = ox * Math.cos(car.angle) + oy * Math.sin(car.angle);
        const side = Math.abs(-ox * Math.sin(car.angle) + oy * Math.cos(car.angle));
        if (along > 0 && side < 26) {
          throttle = 0.35;
          if (dist < 40) brake = 0.7;
        }
      }
    }

    return { throttle, brake, steer, handbrake: false };
  }
}
