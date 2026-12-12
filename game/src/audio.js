// Tiny WebAudio synth: footsteps, gems, oil, bump and the exit chime. No audio files.
export class LanternAudio {
  constructor() { this.ctx = null; this.enabled = true; }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }
  tone(freq, dur = 0.12, type = "sine", gain = 0.08, slide = 0) {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  step() { this.tone(190 + Math.random() * 40, 0.05, "triangle", 0.025); }
  bump() { this.tone(90, 0.09, "square", 0.04, -30); }
  gem() { this.tone(880, 0.14, "sine", 0.07); setTimeout(() => this.tone(1320, 0.18, "sine", 0.06), 70); }
  oil() { this.tone(440, 0.16, "sine", 0.06, 220); }
  hint() { this.tone(660, 0.2, "sine", 0.05, 330); }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.28, "triangle", 0.08), i * 120)); }
  toggle() { this.enabled = !this.enabled; return this.enabled; }
}
