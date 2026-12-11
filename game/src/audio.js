// Synthesised sound: no audio files, everything is WebAudio oscillators
// and filtered noise. A slow pentatonic pluck loop under the maze, and
// small honest noises for steps, gems, gates and wardens.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  // Browsers only allow audio after a gesture; call from any key/click.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch { this.ctx = null; }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  noise(dur, { vol = 0.15, freq = 800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
  }

  step()    { this.noise(0.05, { vol: 0.035, freq: 500 }); }
  bump()    { this.tone(90, 0.09, { type: 'triangle', vol: 0.12, slide: -30 }); }
  gem()     { this.tone(1320, 0.16, { vol: 0.16 }); this.tone(1980, 0.22, { vol: 0.12, delay: 0.06 }); }
  shard()   { this.tone(880, 0.14, { type: 'triangle', vol: 0.16, slide: 440 }); }
  pickup()  { this.tone(660, 0.12, { type: 'triangle', vol: 0.15, slide: 220 }); }
  key()     { [784, 988, 1319].forEach((f, i) => this.tone(f, 0.22, { vol: 0.16, delay: i * 0.09 })); }
  gate()    { this.noise(0.5, { vol: 0.2, freq: 300 }); this.tone(196, 0.5, { type: 'sawtooth', vol: 0.06, slide: 98 }); }
  flare()   { this.noise(0.35, { vol: 0.14, freq: 2400 }); this.tone(1568, 0.3, { vol: 0.08, slide: 800 }); }
  breakWall(){ this.noise(0.4, { vol: 0.3, freq: 700 }); this.tone(70, 0.35, { type: 'triangle', vol: 0.25, slide: -25 }); }
  portal()  { this.tone(523, 0.35, { vol: 0.14, slide: 1046 }); this.tone(1046, 0.3, { vol: 0.1, delay: 0.12, slide: -523 }); }
  hurt()    { this.tone(220, 0.28, { type: 'sawtooth', vol: 0.18, slide: -140 }); this.noise(0.2, { vol: 0.12, freq: 900 }); }
  wardenNear(){ this.tone(147, 0.4, { type: 'triangle', vol: 0.07, slide: 30 }); }
  win()     { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.45, { vol: 0.18, delay: i * 0.11 })); }
  lose()    { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', vol: 0.16, delay: i * 0.16 })); }
  click()   { this.tone(740, 0.06, { type: 'triangle', vol: 0.1 }); }

  // Ambient plucks: a wandering pentatonic line, sparse enough to think to.
  updateMusic(dt, playing) {
    if (!this.ctx || this.muted || !playing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.9 + Math.random() * 1.4;
    const scale = [262, 294, 330, 392, 440, 523, 587];
    this.noteIndex = Math.max(0, Math.min(scale.length - 1,
      this.noteIndex + [0, 1, -1, 2, -2][Math.floor(Math.random() * 5)]));
    this.tone(scale[this.noteIndex], 1.6, { type: 'triangle', vol: 0.045 });
    if (Math.random() < 0.3) this.tone(scale[this.noteIndex] / 2, 2.4, { vol: 0.035 });
  }
}
