// Procedurally synthesized sound effects (Web Audio). No samples, all original.
export class Sfx {
  constructor() { this.ctx = null; this.muted = true; this.budget = 0; this.last = 0; this.noiseBuf = null; }
  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.35; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate; const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
  }
  setMuted(m) { this.muted = m; if (!m) { this.ensure(); this.ctx && this.ctx.resume(); } }
  // Simple rate limit so busy streams don't become a wall of noise.
  allow(cost = 1) {
    const now = performance.now();
    this.budget = Math.max(0, this.budget - (now - this.last) / 1000 * 6); this.last = now;
    if (this.budget + cost > 8) return false;
    this.budget += cost; return true;
  }
  ok(cost) { return !this.muted && this.ctx && this.ctx.state === 'running' && this.allow(cost); }
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  tone(freq, dur, type = 'sine', peak = 0.3, at = 0, glide = 0) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * glide), t + dur);
    this.env(g, t, 0.005, peak, dur); o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, freq, q = 1, peak = 0.3, at = 0, type = 'bandpass', sweepTo = 0) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    this.env(g, t, 0.01, peak, dur); s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  step() { if (!this.ok(0.5)) return; this.tone(180 + Math.random() * 60, 0.07, 'triangle', 0.12, 0, 0.6); }
  clank() { if (!this.ok(2)) return; [1, 2.76, 5.4].forEach((m, i) => this.tone(620 * m, 0.35 - i * 0.08, 'square', 0.06, 0)); this.noise(0.08, 4000, 2, 0.25); }
  tick() { if (!this.ok(0.6)) return; this.noise(0.02, 6000, 8, 0.2); this.noise(0.02, 3500, 8, 0.15, 0.12); }
  curtain() { if (!this.ok(2)) return; this.noise(0.9, 600, 0.7, 0.18, 0, 'bandpass', 2400); this.tone(392, 0.5, 'sine', 0.05, 0.4); this.tone(523, 0.6, 'sine', 0.05, 0.55); }
  brawl() {
    if (!this.ok(3)) return;
    for (let i = 0; i < 6; i++) { this.tone(90 + Math.random() * 50, 0.12, 'sine', 0.35, i * 0.11, 0.5); this.noise(0.1, 900 + Math.random() * 900, 1, 0.15, i * 0.11 + 0.03); }
    this.tone(880, 0.2, 'square', 0.04, 0.7, 1.5);
  }
  fanfare() { if (!this.ok(2)) return; [523, 659, 784].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.1, i * 0.12)); }
}
