// Sound: a plucked string by Karplus-Strong, one cached buffer per MIDI note, and metronome clicks.
// SOUNDS: the sounds of the valiha that the learner can choose. All are synthesized: no recorded sample.
import { t } from './i18n.js';

const hz = (pitch) => 440 * 2 ** ((pitch - 69) / 12);

// Playback rate that gives the exact frequency of pitch (a MIDI number with a fraction)
// from the buffer of the whole note Math.round(pitch). The loop of that buffer has N samples
// plus half a sample of the averaging filter, so its real frequency is sampleRate / (N + 0.5).
export function playbackRate(pitch, sampleRate) {
  const N = Math.round(sampleRate / hz(Math.round(pitch)));
  return (hz(pitch) * (N + 0.5)) / sampleRate;
}

// The sounds of the valiha. colour: 0 (white noise, bright attack) to under 1 (dark noise, soft attack).
// loss: the gain of the loop per period, 0.5 keeps all; nearer 0.5 rings longer. As on a real string, low notes ring
// longer than high notes. seconds: length of the buffer. fade: seconds of a fade to silence at the end of the buffer.
// body: the filter of the tube.
export const SOUNDS = [
  { id: 'standard', name: t('Standard'), colour: 0.6, loss: 0.4975, seconds: 1.8, fade: 0, body: { type: 'peaking', frequency: 800, Q: 1, gain: 4 } },
  { id: 'metal', name: t('Cordes métal'), colour: 0.15, loss: 0.4991, seconds: 3, fade: 0.8, body: { type: 'peaking', frequency: 3200, Q: 0.9, gain: 5 } },
  { id: 'bambou', name: t('Cordes de bambou'), colour: 0.75, loss: 0.4935, seconds: 1, fade: 0.2, body: { type: 'peaking', frequency: 380, Q: 1.6, gain: 9 } },
  { id: 'doux', name: t('Doux'), colour: 0.88, loss: 0.4965, seconds: 1.8, fade: 0.4, body: { type: 'lowpass', frequency: 1600, Q: 0.6, gain: 0 } },
];
export const soundOf = (id) => SOUNDS.find((s) => s.id === id) ?? SOUNDS[0];

// The samples of one plucked string (Karplus-Strong) at the whole MIDI note midi.
// The loop has N = round(sampleRate / f) samples. random: a function that gives 0 to 1.
// options: { colour, loss, fade } of a sound of SOUNDS; none gives "Standard". The noise has the level of "Standard"
// for every colour.
export function pluckSamples(midi, sampleRate, length, random = Math.random, { colour = 0.6, loss = 0.4975, fade = 0 } = {}) {
  const d = new Float32Array(length), N = Math.round(sampleRate / hz(midi));
  const gain = (1 - colour) * Math.sqrt((1 + colour) / (1 - colour)) / 2; // 0.4 for colour 0.6.
  let prev = 0;
  for (let k = 0; k < N; k++) { prev = colour * prev + gain * (random() * 2 - 1); d[k] = prev; }
  d[N] = d[0];
  for (let k = N + 1; k < length; k++) d[k] = loss * (d[k - N] + d[k - N - 1]);
  // Half a cosine from 1 to 0 on the last `fade` seconds: the end of the buffer makes no click.
  const F = Math.min(length, Math.round(fade * sampleRate));
  for (let k = 0; k < F; k++) d[length - F + k] *= 0.5 + 0.5 * Math.cos((Math.PI * (k + 1)) / F);
  return d;
}

export function createAudio() {
  let ctx = null, master = null, body = null, volume = 0.8, sound = SOUNDS[0], worklet = null;
  const bufs = new Map();

  function buffer(midi) {
    if (bufs.has(midi)) return bufs.get(midi);
    const sr = ctx.sampleRate, len = Math.floor(sr * sound.seconds);
    const b = ctx.createBuffer(1, len, sr);
    b.getChannelData(0).set(pluckSamples(midi, sr, len, Math.random, sound));
    bufs.set(midi, b);
    return b;
  }
  function setBody() {
    const { type, frequency, Q, gain } = sound.body;
    body.type = type;
    body.frequency.value = frequency;
    body.Q.value = Q;
    body.gain.value = gain;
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
    // The id of the sound of the valiha (SOUNDS). An unknown id gives "standard". A new sound builds new buffers.
    get sound() { return sound.id; },
    set sound(id) {
      if (soundOf(id) === sound) return;
      sound = soundOf(id);
      bufs.clear();
      if (body) setBody();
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
        // Master volume, then the filter of the body of the bamboo tube (a small peak at 800 Hz for "Standard").
        master = ctx.createGain();
        master.gain.value = volume;
        body = new BiquadFilterNode(ctx);
        setBody();
        master.connect(body).connect(ctx.destination);
        for (const p of pitches) buffer(Math.round(p)); // Build all buffers now, so that the first pluck has no delay.
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // Sample rate of the context, 0 before unlock.
    get sampleRate() { return ctx?.sampleRate ?? 0; },
    // Sends the sound of the valiha (the output of the body filter: not the metronome) to onBlock(block, first) in
    // Float32Array blocks of 1024 samples with no gap (mic-worklet.js). first: the index of the first sample of the
    // block on the audio clock (first / sampleRate is a time of `now`). Call after unlock. Resolves with stop(),
    // rejects when the browser has no AudioWorklet.
    async capture(onBlock) {
      worklet ??= ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url));
      await worklet;
      const node = new AudioWorkletNode(ctx, 'mic-blocks', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      // A silent source keeps the input of the node alive: with no string sounding, the body filter gives no channel,
      // and the worklet would send no block (a gap in the take).
      const hold = new ConstantSourceNode(ctx, { offset: 0 });
      node.port.onmessage = (e) => onBlock(e.data.block, e.data.first);
      body.connect(node);
      hold.connect(node);
      hold.start();
      return () => { body.disconnect(node); hold.stop(); hold.disconnect(); node.port.onmessage = null; };
    },
    // pitch: MIDI number, a fraction gives the cents. velocity: MIDI velocity 1 to 127. Touch and computer keys use 100.
    // when: audio time, 0 means now.
    pluck(pitch, velocity = 100, when = 0) {
      if (!this.on || !ctx) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer(Math.round(pitch));
      src.playbackRate.value = playbackRate(pitch, ctx.sampleRate);
      g.gain.value = 0.15 + 0.55 * velocity / 127;
      src.connect(g).connect(master);
      src.start(when);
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
