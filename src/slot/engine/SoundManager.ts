/**
 * 効果音。素材がまだないので Web Audio で合成した仮の音を鳴らす。
 * 本番の音声ファイルが支給されたら、play() の中で AudioBuffer を再生する形に差し替える。
 */
export type SoundName =
  | "click"
  | "spin"
  | "land"
  | "scatterLand"
  | "win"
  | "pop"
  | "tumble"
  | "orb"
  | "orbApply"
  | "tick"
  | "bigwin"
  | "fsIntro"
  | "retrigger"
  | "error";

export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastTick = 0;
  enabled = true;

  /** ユーザー操作（タップ）の中で呼ぶ。iOS では操作の中でしか音を出せない */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
  }

  private tone(
    freq: number,
    dur: number,
    opt: { type?: OscillatorType; gain?: number; when?: number; to?: number; attack?: number } = {},
  ) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (opt.when ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opt.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (opt.to) osc.frequency.exponentialRampToValueAtTime(opt.to, t0 + dur);
    const a = opt.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opt.gain ?? 0.2, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, f0: number, f1: number, gain = 0.15, when = 0, q = 1.2) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t0);
    bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  play(name: SoundName, n = 0) {
    if (!this.enabled || !this.ctx || !this.master || this.ctx.state !== "running") return;
    const C = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
    switch (name) {
      case "click":
        this.tone(1200, 0.06, { type: "triangle", gain: 0.12 });
        break;
      case "spin":
        this.noise(0.45, 300, 2400, 0.22);
        this.tone(220, 0.3, { type: "triangle", gain: 0.08, to: 440 });
        break;
      case "land":
        this.tone(150 + n * 12, 0.12, { gain: 0.22, to: 70 });
        this.noise(0.05, 2500, 1800, 0.05);
        break;
      case "scatterLand":
        this.tone(1318.5, 0.9, { gain: 0.14 });
        this.tone(1975.5, 0.7, { gain: 0.08, when: 0.02 });
        this.tone(2637, 0.5, { gain: 0.05, when: 0.04 });
        break;
      case "win": {
        const base = Math.min(n, 4);
        [0, 2, 4].forEach((k, i) => this.tone(C[base + k] ?? 2093, 0.25, { type: "triangle", gain: 0.13, when: i * 0.07 }));
        break;
      }
      case "pop":
        this.tone(520, 0.14, { gain: 0.15, to: 1400 });
        this.noise(0.12, 4000, 1200, 0.07);
        break;
      case "tumble":
        this.noise(0.25, 900, 250, 0.06);
        break;
      case "orb":
        this.tone(440 * Math.pow(1.12246, n), 0.35, { type: "sine", gain: 0.16, to: 880 * Math.pow(1.12246, n) });
        this.tone(1760, 0.2, { type: "triangle", gain: 0.05, when: 0.05 });
        break;
      case "orbApply":
        [0, 1, 2, 3, 4].forEach((k) => this.tone(C[k + 1], 0.3, { type: "square", gain: 0.05, when: k * 0.05 }));
        this.noise(0.5, 800, 6000, 0.08);
        break;
      case "tick": {
        const now = performance.now();
        if (now - this.lastTick < 55) return;
        this.lastTick = now;
        this.tone(1800 + Math.random() * 400, 0.04, { type: "square", gain: 0.035 });
        break;
      }
      case "bigwin":
        [
          [0, 0],
          [2, 0.12],
          [4, 0.24],
          [6, 0.36],
        ].forEach(([k, w]) => this.tone(C[k] ?? 2093, 0.5, { type: "sawtooth", gain: 0.06, when: w }));
        this.tone(C[3], 1.2, { type: "triangle", gain: 0.12, when: 0.48 });
        this.tone(C[5], 1.2, { type: "triangle", gain: 0.08, when: 0.48 });
        break;
      case "fsIntro":
        for (let i = 0; i < 8; i++) this.tone(C[i % 7] * (i >= 7 ? 2 : 1), 0.3, { type: "triangle", gain: 0.1, when: i * 0.08 });
        this.noise(1.0, 300, 5000, 0.1);
        break;
      case "retrigger":
        [0, 2, 4, 6].forEach((k, i) => this.tone(C[k] ?? 2093, 0.3, { type: "triangle", gain: 0.12, when: i * 0.06 }));
        break;
      case "error":
        this.tone(160, 0.3, { type: "square", gain: 0.06 });
        break;
    }
  }
}
