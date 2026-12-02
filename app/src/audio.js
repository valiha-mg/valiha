// Sound: a plucked string by Karplus-Strong, one cached buffer per MIDI note.
export function createAudio() {
  let ctx = null;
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
    on: true,
    // Call on a user gesture. Browsers start an AudioContext only after one.
    unlock(midis = []) {
      if (!ctx) {
        try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
        midis.forEach(buffer); // Build all buffers now, so that the first pluck has no delay.
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    pluck(midi) {
      if (!this.on || !ctx) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer(midi);
      g.gain.value = 0.5;
      src.connect(g).connect(ctx.destination);
      src.start();
    },
  };
}
