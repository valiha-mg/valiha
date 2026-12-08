// Sound: a plucked string by Karplus-Strong, one cached buffer per MIDI note, and metronome clicks.
const hz = (pitch) => 440 * 2 ** ((pitch - 69) / 12);

// Playback rate that gives the exact frequency of pitch (a MIDI number with a fraction)
// from the buffer of the whole note Math.round(pitch). The loop of that buffer has N samples
// plus half a sample of the averaging filter, so its real frequency is sampleRate / (N + 0.5).
export function playbackRate(pitch, sampleRate) {
  const N = Math.round(sampleRate / hz(Math.round(pitch)));
  return (hz(pitch) * (N + 0.5)) / sampleRate;
}

// The samples of one plucked string (Karplus-Strong) at the whole MIDI note midi.
// The loop has N = round(sampleRate / f) samples. random: a function that gives 0 to 1.
export function pluckSamples(midi, sampleRate, length, random = Math.random) {
  const d = new Float32Array(length), N = Math.round(sampleRate / hz(midi));
  let prev = 0;
  for (let k = 0; k < N; k++) { prev = 0.6 * prev + 0.4 * (random() * 2 - 1); d[k] = prev; }
  d[N] = d[0];
  for (let k = N + 1; k < length; k++) d[k] = 0.4975 * (d[k - N] + d[k - N - 1]);
  return d;
}

export function createAudio() {
  let ctx = null, master = null, volume = 0.8;
  const bufs = new Map();

  function buffer(midi) {
    if (bufs.has(midi)) return bufs.get(midi);
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.8);
    const b = ctx.createBuffer(1, len, sr);
    b.getChannelData(0).set(pluckSamples(midi, sr, len));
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
    // pitches: the pitch of each string, to build the buffers before the first pluck.
    unlock(pitches = []) {
      if (!ctx) {
        try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
        // Master volume, then a small peak at 800 Hz for the body of the bamboo tube.
        master = ctx.createGain();
        master.gain.value = volume;
        const body = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 800, Q: 1, gain: 4 });
        master.connect(body).connect(ctx.destination);
        for (const p of pitches) buffer(Math.round(p)); // Build all buffers now, so that the first pluck has no delay.
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // pitch: MIDI number, a fraction gives the cents. velocity: MIDI velocity 1 to 127. Touch and computer keys use 100.
    pluck(pitch, velocity = 100) {
      if (!this.on || !ctx) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer(Math.round(pitch));
      src.playbackRate.value = playbackRate(pitch, ctx.sampleRate);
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
