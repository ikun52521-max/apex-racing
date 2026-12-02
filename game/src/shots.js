// shots.js — deterministic staging for screenshots. A ?shot= URL stages the
// race by fast-forwarding the fixed-step simulation with the AI driving
// every car, so the same seed always renders the same frame:
//   start  — cars on the grid under the title screen
//   play   — mid-race, lap 2, the pack through the S-curves
//   chase  — flat out on the back straight, cars nose to tail
//   finish — the results table after a full 3-lap race
import { TOTAL_LAPS } from './game.js';

const EMPTY_KEYS = { up: false, down: false, left: false, right: false, space: false };

function runSteps(race, count) {
  for (let i = 0; i < count; i++) race.step(EMPTY_KEYS, null);
}

function runRace(race) {
  race.autoDrive = true;
  race.startCountdown();
  // Countdown (3 lights x 0.8 s) plus racing until the player finishes.
  let guard = 0;
  while (race.state !== 'finished' && guard < 36000) {
    race.step(EMPTY_KEYS, null);
    guard++;
  }
}

export function stageForScreenshot(race, shot) {
  race.autoDrive = true;
  if (shot === 'start') {
    // Title state, cars untouched on the grid.
    return;
  }
  if (shot === 'play') {
    race.startCountdown();
    runSteps(race, 144); // countdown
    runSteps(race, 60 * 24); // ~24 s of racing: lap 2, S-curves
    return;
  }
  if (shot === 'chase') {
    race.startCountdown();
    runSteps(race, 144);
    runSteps(race, 60 * 42); // ~42 s: back straight, pack together
    return;
  }
  if (shot === 'finish') {
    runRace(race);
    return;
  }
  // Unknown shot: show the title.
}

export function shotList() {
  return [
    { name: '1-play.jpg', query: '?shot=play&seed=7' },
    { name: '2-start.jpg', query: '?shot=start&seed=7' },
    { name: '3-chase.jpg', query: '?shot=chase&seed=7' },
    { name: '4-finish.jpg', query: '?shot=finish&seed=7' },
  ];
}

export { TOTAL_LAPS };
