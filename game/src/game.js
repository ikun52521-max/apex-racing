// game.js — the race itself: states, laps, positions, timing. Everything
// runs on a fixed 1/60 s step, driven by a seeded RNG, so the same seed
// and the same inputs always produce the same race.
import { Car, collideCars, CAR_HALF_LENGTH } from './car.js';
import { AiDriver } from './ai.js';
import {
  SAMPLES, TRACK_LENGTH, gridSlot, nearestSample,
} from './track.js';
import { makeRng } from './random.js';

export const TOTAL_LAPS = 3;
export const FIXED_DT = 1 / 60;
export const TRACK_NAME = 'Crimson Coast Circuit';

// The field: the player plus three AI rivals, each with its own handling
// so the cars genuinely play differently.
const FIELD = [
  { name: 'YOU', color: '#e8352c', accent: '#ffffff', number: 7, topSpeed: 505, accel: 310, grip: 1.0, isPlayer: true },
  { name: 'NOVA', color: '#2b6fe3', accent: '#cfe1ff', number: 12, topSpeed: 500, accel: 305, grip: 0.99, skill: 0.88, courage: 0.8, wobble: -10 },
  { name: 'JUNO', color: '#f2b705', accent: '#3a2c00', number: 23, topSpeed: 492, accel: 312, grip: 1.02, skill: 0.8, courage: 0.62, wobble: 12 },
  { name: 'ORIN', color: '#1fae6b', accent: '#d8ffe9', number: 41, topSpeed: 484, accel: 300, grip: 0.97, skill: 0.72, courage: 0.5, wobble: 4 },
];

export class Race {
  constructor(seed = 1) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.state = 'title'; // title | countdown | racing | finished
    this.stateTime = 0;
    this.raceTime = 0;
    this.countdownStep = -1;
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.positions = [];
    this.results = [];
    this.winner = null;
    this.message = '';
    this.autoDrive = false; // AI drives the player car (title attract + shots)
    this.tireMarks = []; // {x, y, angle, life}
    this.events = []; // one-frame events for sound: {type}
    this.buildField();
  }

  buildField() {
    // Shuffle the grid with the seeded RNG so the start order varies by seed.
    const order = [0, 1, 2, 3];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.cars = order.map((fieldIdx, slot) => {
      const spec = FIELD[fieldIdx];
      const grid = gridSlot(slot);
      const car = new Car({
        ...spec, x: grid.x, y: grid.y, angle: grid.angle,
      });
      car.sampleIndex = 0;
      car.progress = -((slot * 46 + 34) % TRACK_LENGTH);
      return car;
    });
    this.player = this.cars.find((c) => c.isPlayer);
    this.drivers = this.cars.map((car) => {
      const spec = FIELD.find((f) => f.name === car.name);
      return new AiDriver(car, {
        skill: spec.skill ?? 0.85,
        courage: spec.courage ?? 0.7,
        wobble: spec.wobble ?? 0,
      });
    });
    this.updatePositions();
  }

  startCountdown() {
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdownStep = -1;
    this.raceTime = 0;
    for (const car of this.cars) {
      car.lapStartTime = 0;
      car.lap = 1;
      car.finished = false;
      car.finishTime = null;
    }
  }

  playerInput(keys) {
    return {
      throttle: keys.up ? 1 : 0,
      brake: keys.down ? 1 : 0,
      steer: (keys.left ? -1 : 0) + (keys.right ? 1 : 0),
      handbrake: !!keys.space,
    };
  }

  step(keys, sound) {
    this.stateTime += FIXED_DT;
    if (this.state === 'title') {
      // Attract mode: the field races itself behind the title screen.
      const inputs = this.driveAll(null, true);
      this.simulatePhysics(inputs);
      return;
    }
    if (this.state === 'countdown') {
      const step = Math.floor(this.stateTime / 0.8);
      if (step !== this.countdownStep) {
        this.countdownStep = step;
        if (sound) sound.countdownTick(step >= 3);
        if (step >= 3) {
          this.state = 'racing';
          this.stateTime = 0;
          this.raceTime = 0;
          for (const car of this.cars) car.lapStartTime = 0;
        }
      }
      return;
    }
    if (this.state === 'racing' || this.state === 'finished') {
      if (this.state === 'racing') this.raceTime += FIXED_DT;
      const inputs = this.driveAll(keys, this.autoDrive);
      this.simulatePhysics(inputs);
      if (sound && this.state === 'racing') {
        sound.update(
          Math.min(1, Math.abs(this.player.forwardSpeed()) / this.player.topSpeed),
          this.player.skid,
          true,
        );
      }
      if (this.state === 'racing' && this.player.finished) {
        this.finishRace();
      }
    }
  }

  driveAll(keys, autoPlayer) {
    return this.cars.map((car, i) => {
      if (car.isPlayer && !autoPlayer) return this.playerInput(keys);
      return this.drivers[i].drive(this.cars);
    });
  }

  simulatePhysics(inputs) {
    const n = this.cars.length;
    for (let i = 0; i < n; i++) {
      const car = this.cars[i];
      // Finished cars keep circulating (a cool-down lap) instead of
      // parking on the racing line, so they never block the finish.
      const prevIndex = car.sampleIndex;
      const prevS = SAMPLES[prevIndex].s;
      const pos = nearestSample(car.x, car.y, car.sampleIndex);
      car.step(inputs ? inputs[i] : { throttle: 0, brake: 0, steer: 0, handbrake: false }, FIXED_DT, pos);
      // Stuck safety net: a car wedged against a wall or another car for
      // more than a couple of seconds is put back on the centreline,
      // facing the right way, keeping its lap and progress.
      if (this.state === 'racing') {
        if (Math.abs(car.forwardSpeed()) < 25) car.stuckTime += FIXED_DT;
        else car.stuckTime = 0;
        if (car.stuckTime > 2.5) {
          const s = SAMPLES[car.sampleIndex];
          car.x = s.x;
          car.y = s.y;
          car.angle = s.angle;
          car.vx = 0;
          car.vy = 0;
          car.stuckTime = 0;
        }
      }
      // Continuous progress: wrap the sample-distance delta.
      const newS = SAMPLES[car.sampleIndex].s;
      let delta = newS - prevS;
      if (delta > TRACK_LENGTH / 2) delta -= TRACK_LENGTH;
      if (delta < -TRACK_LENGTH / 2) delta += TRACK_LENGTH;
      car.progress += delta;
      // Lap bookkeeping, only while actually racing.
      if (this.state === 'racing' && !car.finished) {
        const lap = Math.floor(car.progress / TRACK_LENGTH) + 1;
        if (lap > car.lap) {
          const lapTime = this.raceTime - car.lapStartTime;
          car.lastLapTime = lapTime;
          if (!car.bestLapTime || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
          car.lap = lap;
          car.lapStartTime = this.raceTime;
          if (car.lap > TOTAL_LAPS) {
            car.finished = true;
            car.finishTime = this.raceTime;
            car.vx = 0;
            car.vy = 0;
            this.events.push({ type: 'finish', car });
          }
        }
      }
      // Tyre marks while drifting.
      if (car.drifting && Math.abs(car.forwardSpeed()) > 140) {
        const bx = car.x - Math.cos(car.angle) * CAR_HALF_LENGTH;
        const by = car.y - Math.sin(car.angle) * CAR_HALF_LENGTH;
        this.tireMarks.push({ x: bx, y: by, angle: car.angle, life: 1 });
        if (this.tireMarks.length > 420) this.tireMarks.splice(0, this.tireMarks.length - 420);
      }
    }
    for (const mark of this.tireMarks) mark.life -= FIXED_DT * 0.12;
    this.tireMarks = this.tireMarks.filter((m) => m.life > 0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) collideCars(this.cars[i], this.cars[j]);
    }
    this.updatePositions();
  }

  updatePositions() {
    const sorted = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    this.positions = sorted;
    sorted.forEach((car, i) => { car.position = i + 1; });
  }

  finishRace() {
    this.state = 'finished';
    this.stateTime = 0;
    this.results = [...this.positions];
    this.winner = this.results[0];
  }

  reset(seed) {
    const fresh = new Race(seed ?? this.seed);
    Object.assign(this, fresh);
  }

  // Current lap time of the player, for the HUD.
  playerLapTime() {
    return this.raceTime - this.player.lapStartTime;
  }
}

export function formatTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function kmh(pxPerSec) {
  // The cars run ~560 px/s flat out: call that 248 km/h.
  return Math.round(Math.abs(pxPerSec) * 0.443);
}
