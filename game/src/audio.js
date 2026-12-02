// audio.js — all sound is synthesised with WebAudio, no audio files.
// Engine hum (two detuned oscillators pitched by speed), tyre skid
// (filtered noise), countdown beeps and a short finish fanfare.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.skidFilter = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: sawtooth + square an octave up, through a lowpass.
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc1.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc1.start();
    this.engineOsc2.start();
    // Skid: looped noise buffer through a bandpass.
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = this.ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    this.skidFilter = this.ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1100;
    this.skidFilter.Q.value = 1.2;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(this.skidFilter);
    this.skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    this.skidSrc.start();
  }

  // Called every frame while racing: speed 0..1, skid 0..1.
  update(speedNorm, skid, racing) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const target = racing ? 0.045 + speedNorm * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 55 + speedNorm * 165;
    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 2, t, 0.06);
    this.skidGain.gain.setTargetAtTime(racing ? skid * 0.09 : 0, t, 0.05);
  }

  beep(freq, dur, when = 0, vol = 0.16) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.18);
  }

  fanfare() {
    // Little rising arpeggio for the finish.
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.35, i * 0.13, 0.18));
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled && this.ctx) {
      this.engineGain.gain.value = 0;
      this.skidGain.gain.value = 0;
    }
    return this.enabled;
  }
}
