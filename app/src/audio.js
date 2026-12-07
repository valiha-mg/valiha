// Sound: a plucked string by Karplus-Strong, one cached buffer per MIDI note, and metronome clicks.
export function createAudio() {
  let ctx = null, master = null, volume = 0.8;
  const bufs = new Map();

  function buffer(midi) {
    if (bufs.has(midi)) return bufs.get(midi);
    const sr = ctx.sampleRate, f = 440 * 2 ** ((midi - 69) / 12);
    const len = Math.floor(sr * 1.8), N = Math.round(sr / f);
    const b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    let prev = 0;
    for (let k = 0; k < N; k++) { prev = 0.6 * prev + 0.4 * (Math.random() * 2 - 1); d[k] = prev; }
    d[N] = d[0];
    for (let k = N + 1; k < len; k++) d[k] = 0.4975 * (d[k - N] + d[k - N - 1]);
    bufs.set(midi, b);
    return b;
  }

  return {
    on: true, // false mutes the valiha. The metronome still clicks.
    metronomeVolume: 0.6, // 0 to 1.
    // Volume of the valiha, 0 to 1.
    get volume() { return volume; },
    set volume(v) {
      volume = Math.min(1, Math.max(0, Number(v) || 0));
      if (master) master.gain.value = volume;
    },
    // Audio clock in seconds, 0 before unlock.
    get now() { return ctx?.currentTime ?? 0; },
    // Time from the audio clock to the speaker, in seconds.
    get latency() { return ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0; },
    // Call on a user gesture. Browsers start an AudioContext only after one.
    unlock(midis = []) {
      if (!ctx) {
        try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
        // Master volume, then a small peak at 800 Hz for the body of the bamboo tube.
        master = ctx.createGain();
        master.gain.value = volume;
        const body = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 800, Q: 1, gain: 4 });
        master.connect(body).connect(ctx.destination);
        midis.forEach(buffer); // Build all buffers now, so that the first pluck has no delay.
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // velocity: MIDI velocity 1 to 127. Touch and computer keys use 100.
    pluck(midi, velocity = 100) {
      if (!this.on || !ctx) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer(midi);
      g.gain.value = 0.15 + 0.55 * velocity / 127;
      src.connect(g).connect(master);
      src.start();
    },
    // One metronome click. when: audio time, 0 means now.
    // Returns the oscillator, so that the caller can cancel a planned click with disconnect(), or null.
    click(accent = false, when = 0) {
      if (!ctx || !(this.metronomeVolume > 0)) return null;
      const at = when || ctx.currentTime;
      const osc = new OscillatorNode(ctx, { frequency: accent ? 1400 : 1000 }), g = ctx.createGain();
      g.gain.setValueAtTime(this.metronomeVolume * (accent ? 0.9 : 0.6), at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
      osc.connect(g).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.05);
      return osc;
    },
  };
}
