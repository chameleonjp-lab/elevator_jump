export class GameAudio {
  private ctx: AudioContext | null = null;
  private voices = new Set<OscillatorNode>();
  enabled = true;
  volume = 0.55;
  unlock() {
    if (!this.enabled) return;
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume().catch(() => {});
    } catch {
      /* Playback is optional. */
    }
  }
  stop() {
    for (const s of this.voices) {
      try {
        s.stop();
      } catch {}
    }
    this.voices.clear();
  }
  play(event: string) {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    const notes: Record<string, number[]> = {
      start: [262, 392],
      jump: [190, 550],
      break: [1330, 420],
      floor: [110, 36],
      return: [82, 30],
      ceiling: [510, 160],
      passenger: [132, 68],
      debris: [1100, 620],
      survived: [523, 659, 784],
      failed: [277, 196],
      click: [520],
    };
    const seq = notes[event];
    if (!seq) return;
    const ctx = this.ctx;
    seq.forEach((f, i) => {
      const osc = ctx.createOscillator(),
        g = ctx.createGain(),
        at = ctx.currentTime + i * 0.085;
      osc.type = ["floor", "return", "break", "ceiling", "debris"].includes(
        event,
      )
        ? "triangle"
        : "sine";
      osc.frequency.setValueAtTime(f, at);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(
        Math.max(0.0002, this.volume * 0.16),
        at + 0.012,
      );
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.21);
      osc.connect(g);
      g.connect(ctx.destination);
      this.voices.add(osc);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
        this.voices.delete(osc);
      };
      osc.start(at);
      osc.stop(at + 0.23);
    });
  }
}
