// Original WebAudio sound: granite clacks, brush swish, sliding rumble,
// a small crowd swell and a clubhouse chime. Everything is synthesised,
// so the game ships no audio files and makes no network requests.

export class CurlingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rumble = null;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  noiseBuffer(seconds) {
    const rate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  playNoise({ seconds = 0.2, filterType = 'bandpass', freq = 900, q = 1, gain = 0.3, sweepTo = null }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer(seconds);
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.setValueAtTime(freq, t); filter.Q.value = q;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + seconds);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    source.connect(filter).connect(amp).connect(this.master);
    source.start(t);
  }

  playTone(freq, seconds, gain = 0.12, type = 'sine', delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type; osc.frequency.value = freq;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(amp).connect(this.master);
    osc.start(t); osc.stop(t + seconds + 0.05);
  }

  stoneClack(impact) {
    const strength = Math.min(1, impact / 3);
    this.playNoise({ seconds: 0.09, freq: 2400, q: 6, gain: 0.12 + strength * 0.4 });
    this.playTone(620 + strength * 420, 0.16, 0.05 + strength * 0.1, 'triangle');
  }

  brushSwish() {
    this.playNoise({ seconds: 0.16, filterType: 'highpass', freq: 2600, gain: 0.10, sweepTo: 4200 });
  }

  deliveryWhoosh() {
    this.playNoise({ seconds: 0.5, freq: 500, q: 0.8, gain: 0.16, sweepTo: 1400 });
  }

  uiClick() { this.playTone(840, 0.07, 0.06, 'triangle'); }

  endChime(points) {
    const notes = points > 0 ? [523, 659, 784, 1046] : [392, 330];
    notes.forEach((freq, i) => this.playTone(freq, 0.5, 0.1, 'triangle', i * 0.13));
    if (points >= 2) {
      this.playNoise({ seconds: 1.1, freq: 1100, q: 0.4, gain: 0.10, sweepTo: 700 });
    }
  }

  setRumble(speed, sweeping) {
    if (!this.ctx) return;
    if (speed <= 0.05) {
      if (this.rumble) { try { this.rumble.stop(); } catch { /* already stopped */ } this.rumble = null; }
      return;
    }
    if (!this.rumble) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer(2);
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 320;
      const amp = this.ctx.createGain(); amp.gain.value = 0;
      source.connect(filter).connect(amp).connect(this.master);
      source.start();
      this.rumble = source; this.rumbleAmp = amp; this.rumbleFilter = filter;
    }
    const t = this.ctx.currentTime;
    this.rumbleAmp.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.16, speed * 0.035), t, 0.1);
    this.rumbleFilter.frequency.setTargetAtTime(sweeping ? 620 : 320, t, 0.1);
  }
}
