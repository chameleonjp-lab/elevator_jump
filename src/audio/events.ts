// Start/end pitch, duration, waveform and optional filtered noise for physical sounds.
type Effect = [number, number, number, OscillatorType, number?];
const effects: Record<string, Effect> = {
  click: [565, 670, 0.065, "sine"],
  select: [380, 560, 0.1, "triangle"],
  back: [440, 270, 0.12, "sine"],
  adjust: [610, 650, 0.045, "sine"],
  open: [300, 475, 0.12, "triangle"],
  pause: [470, 235, 0.16, "sine"],
  resume: [235, 470, 0.16, "sine"],
  skip: [480, 840, 0.11, "triangle"],
  invalid: [166, 118, 0.15, "square"],
  start: [293, 587, 0.22, "sine"],
  crouch: [145, 70, 0.22, "sine", 720],
  halt: [310, 245, 0.24, "triangle", 440],
  drop: [220, 56, 0.35, "triangle", 950],
  jump: [105, 410, 0.18, "triangle", 1300],
  riderJump: [145, 290, 0.13, "sine", 800],
  pass: [790, 640, 0.055, "sine"],
  approach: [550, 790, 0.15, "triangle"],
  brake: [160, 45, 0.32, "sawtooth", 570],
  floor: [114, 32, 0.31, "sine", 380],
  return: [85, 32, 0.4, "triangle", 640],
  ceiling: [610, 180, 0.16, "triangle", 2000],
  break: [1080, 190, 0.35, "sawtooth", 3500],
  passenger: [150, 64, 0.12, "sine", 420],
  farFlight: [680, 420, .18, "sine", 1850],
  reentry: [320, 130, .14, "triangle", 1100],
  apex: [660, 392, 0.32, "sine"],
  injury: [145, 98, 0.25, "triangle"],
  wall: [425, 125, 0.18, "triangle", 1250],
  debris: [1320, 390, 0.2, "square", 3100],
  survived: [392, 523, 0.28, "sine"],
  failed: [220, 98, 0.35, "triangle"],
  finish: [392, 659, 0.27, "sine"],
  replay: [350, 520, 0.11, "triangle"],
};
export class GameAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private voices = new Set<AudioScheduledSourceNode>();
  private last = new Map<string, number>();
  private musicBuffer?: AudioBuffer;
  private musicLoading = false;
  private musicRetryAt = 0;
  private musicSource?: AudioBufferSourceNode;
  private musicGain?: GainNode;
  private musicLevel = 0;
  private musicOffset = 0;
  private musicStartedAt = 0;
  private musicAfter = 0;
  enabled = true;
  private level = 0.55;
  set volume(value: number) {
    this.level = value;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(value, this.ctx.currentTime, 0.015);
  }
  unlock() {
    if (!this.enabled || document.hidden) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.level;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    } catch {
      /* The game can run without an audio device. */
    }
  }
  private envelope(
    source: AudioScheduledSourceNode,
    output: AudioNode,
    at: number,
    duration: number,
    gain: number,
  ) {
    const ctx = this.ctx!,
      env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    output.connect(env);
    env.connect(this.master!);
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      output.disconnect();
      env.disconnect();
    };
    source.start(at);
    source.stop(at + duration + 0.01);
  }
  private tone(
    from: number,
    to: number,
    at: number,
    length: number,
    wave: OscillatorType,
    gain: number,
  ) {
    const osc = this.ctx!.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    this.envelope(osc, osc, at, length, gain);
  }
  private rustle(at: number, length: number, cutoff: number) {
    const ctx = this.ctx!;
    if (!this.noise) {
      this.noise = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * 0.5),
        ctx.sampleRate,
      );
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    source.buffer = this.noise;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.25, at + length);
    source.connect(filter);
    this.envelope(source, filter, at, length, 0.17);
  }
  stopEffects() {
    for (const voice of this.voices) voice.stop();
    this.voices.clear();
    this.last.clear();
    this.musicAfter = 0;
  }
  stop() {
    this.stopEffects();
    this.pauseMusic();
  }
  play(event: string) {
    const ctx = this.ctx,
      cue = effects[event];
    if (!this.enabled || !ctx || !cue || document.hidden) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(event) ?? -1) < (event === "pass" ? 0.11 : 0.055))
      return;
    this.last.set(event, now);
    const [from, to, length, wave, noise] = cue;
    this.tone(
      from,
      to,
      now,
      length,
      wave,
      wave === "square" || wave === "sawtooth" ? 0.09 : 0.23,
    );
    if (noise) this.rustle(now, length, noise);
    if (event === "survived" || event === "finish")
      this.tone(to * 1.25, to * 1.5, now + 0.16, 0.26, "sine", 0.15);
  }
  private phrase(notes: readonly number[], beat: number, at: number, layers=1) {
    let end=at;
    notes.forEach((pitch,i)=>{
      const start=at+i*beat;
      const duration=i===notes.length-1 ? beat*1.8 : beat*.92;
      for(let voice=0;voice<layers;voice++){
        const frequency=pitch*[1,1.25,1.5,2][voice];
        this.tone(frequency,frequency,start,duration,voice?"sine":"triangle",.16/(voice+1));
      }
      end=start+duration+.02;
    });
    return end;
  }
  attemptResult(alive:boolean, points:number) {
    this.stop();
    if (!this.enabled || !this.ctx || document.hidden) return;
    const now=this.ctx.currentTime;
    if (!alive) this.musicAfter=this.phrase([196,146.83,98],.16,now);
    else if (points>=400) this.musicAfter=this.phrase([392,494,587,784,659,784],.28,now,2);
    else if (points>=200) this.musicAfter=this.phrase(points>=300?[392,494,587,784]:[392,494,587],.14,now);
    else this.musicAfter=this.phrase([294,330],.15,now);
  }
  summaryResult(end:string|null, tier:number, best:boolean) {
    this.stop();
    if (!this.enabled || !this.ctx || document.hidden) return;
    const now=this.ctx.currentTime;
    const layers=Math.min(4,1+Math.floor(tier/1.5));
    if(end==="allClear") this.musicAfter=this.phrase([392,494,587,784,659,587,784,880,988,1046],.32,now,layers);
    else if(end==="gameOver") this.musicAfter=this.phrase([220,196,147,110],.24,now,Math.min(3,layers));
    else this.musicAfter=this.phrase([294,262],.16,now,Math.min(2,layers));
    if(best) this.musicAfter=this.phrase([659,831,988,1318],.11,this.musicAfter+.04,2);
  }
  private async loadMusic(ctx: AudioContext) {
    this.musicLoading = true;
    try {
      const url = new URL("./tracks/elevator-fall.mp3", import.meta.url);
      const response = await fetch(url);
      if (!response.ok) throw new Error("Music unavailable");
      this.musicBuffer = await ctx.decodeAudioData(await response.arrayBuffer());
      // The next update checks the current screen and mute state before playing.
    } catch {
      this.musicRetryAt = ctx.currentTime + 30;
    } finally {
      this.musicLoading = false;
    }
  }
  private pauseMusic() {
    const source = this.musicSource;
    if (!source) return;
    const elapsed = this.ctx!.currentTime - this.musicStartedAt;
    this.musicOffset = (this.musicOffset + elapsed) % this.musicBuffer!.duration;
    source.stop();
    source.disconnect();
    this.musicSource = undefined;
  }
  updateMusic(mix: "game" | "menu" | null) {
    const ctx = this.ctx;
    if (
      !mix || !this.enabled || !this.level || ctx?.state !== "running" ||
      document.hidden || ctx.currentTime < this.musicAfter
    ) {
      this.pauseMusic();
      return;
    }
    if (!this.musicBuffer) {
      if (!this.musicLoading && ctx.currentTime >= this.musicRetryAt)
        void this.loadMusic(ctx);
      return;
    }

    const level = mix === "game" ? 0.3 : 1;
    if (!this.musicGain) {
      this.musicGain = ctx.createGain();
      this.musicGain.connect(this.master!);
    }
    if (!this.musicSource) {
      this.musicSource = ctx.createBufferSource();
      this.musicSource.buffer = this.musicBuffer;
      this.musicSource.loop = true;
      this.musicSource.connect(this.musicGain);
      this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
      this.musicGain.gain.setValueAtTime(0, ctx.currentTime);
      this.musicStartedAt = ctx.currentTime;
      this.musicSource.start(this.musicStartedAt, this.musicOffset);
      this.musicLevel = 0;
    }
    if (this.musicLevel !== level) {
      this.musicGain.gain.setTargetAtTime(level, ctx.currentTime, 0.08);
      this.musicLevel = level;
    }
  }
}
