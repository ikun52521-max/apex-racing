// main.js — Apex Racing bootstrap. Owns the canvas, the keyboard, the
// fixed-step loop and the sound engine, and hands screenshot staging to
// shots.js when the URL carries ?shot=.
import { Race, FIXED_DT } from './game.js';
import { Renderer, VIEW_W, VIEW_H } from './render.js';
import { SoundEngine } from './audio.js';
import { stageForScreenshot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shot = params.get('shot');

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const race = new Race(seed);
const renderer = new Renderer(canvas);
const sound = new SoundEngine();

const keys = { up: false, down: false, left: false, right: false, space: false };

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'space',
};

window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code] !== undefined) {
    keys[KEYMAP[e.code]] = true;
    e.preventDefault();
  }
  if (e.code === 'Enter') {
    sound.ensure();
    if (race.state === 'title') race.startCountdown();
  }
  if (e.code === 'KeyR') {
    sound.ensure();
    race.reset();
  }
  if (e.code === 'KeyM') {
    sound.ensure();
    const on = sound.toggle();
    race.message = on ? '' : 'SOUND OFF';
    setTimeout(() => { race.message = ''; }, 1200);
  }
});
window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code] !== undefined) keys[KEYMAP[e.code]] = false;
});
// Any pointer press counts as "start" for mouse players.
canvas.addEventListener('pointerdown', () => {
  sound.ensure();
  if (race.state === 'title') race.startCountdown();
});

// Screenshot mode: stage deterministically, render once, and stop.
if (shot) {
  stageForScreenshot(race, shot);
  renderer.render(race, keys);
  window.__apexReady = true;
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    acc += elapsed;
    while (acc >= FIXED_DT) {
      race.step(keys, sound);
      acc -= FIXED_DT;
    }
    renderer.render(race, keys);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__apexReady = true;
}
