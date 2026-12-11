// Microphone input, shared by the tuner and the lessons. Call openMic() inside a user gesture (a click).
import { t } from './i18n.js';

const MESSAGES = {
  NotAllowedError: t('Accès au micro refusé. Autorisez-le dans les réglages du site, puis réessayez.'),
  SecurityError: t('Accès au micro refusé. Autorisez-le dans les réglages du site, puis réessayez.'),
  NotFoundError: t('Aucun micro détecté. Branchez un micro, puis réessayez.'),
  insecure: t('Le micro demande une adresse https ou localhost.'),
  worklet: t('Ce navigateur ne permet pas de jouer au micro. Utilisez un navigateur récent.'),
  other: t("Le micro n'a pas pu démarrer. Réessayez."),
};

// Why the microphone cannot start here, or ''. samples: the continuous stream of openMic({ onSamples }) is needed.
export function micProblem(samples = false) {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) return MESSAGES.insecure;
  if (samples && !globalThis.AudioWorkletNode) return MESSAGES.worklet;
  return '';
}

// Returns a promise of { ctx, analyser, sampleRate, read(buf), close() }.
// read(buf) fills a Float32Array of analyser.fftSize samples. close() stops the tracks and closes the context.
// onSamples(block, first): optional. It gets all the samples in Float32Array blocks of 1024, with no gap and no
// overlap (mic-worklet.js). first is the index of the first sample of the block in the stream of the context
// (first / sampleRate is a time on the audio clock of ctx). The block belongs to the caller.
// On failure the promise rejects with an Error whose message is a short text for the learner, in the interface language.
export async function openMic({ onSamples = null } = {}) {
  const problem = micProblem(Boolean(onSamples));
  if (problem) throw new Error(problem);
  let ctx, stream;
  // The context starts here, before the first await, so that it belongs to the user gesture.
  try { ctx = new AudioContext(); } catch { throw new Error(MESSAGES.other); }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    ctx.close();
    throw new Error(MESSAGES[e?.name] ?? MESSAGES.other);
  }
  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
  };
  const analyser = new AnalyserNode(ctx, { fftSize: 4096 });
  // High-pass: a low-cost microphone adds a hum under 80 Hz (a third of the energy in a test recording),
  // which hides the period of the string from the tuner. The lowest string of a valiha is over 65 Hz.
  const source = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 80 });
  ctx.createMediaStreamSource(stream).connect(source);
  source.connect(analyser);
  if (onSamples) {
    try {
      await ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url));
      // No output: the browser pulls the node by itself. One channel: a stereo microphone is mixed down.
      const node = new AudioWorkletNode(ctx, 'mic-blocks', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = (e) => onSamples(e.data.block, e.data.first);
      source.connect(node);
    } catch {
      close();
      throw new Error(MESSAGES.other);
    }
  }
  ctx.resume();
  return { ctx, analyser, sampleRate: ctx.sampleRate, read: (buf) => analyser.getFloatTimeDomainData(buf), close };
}

// performance.now() (ms) of sample `index` of the microphone stream. clock: { audio, perf }, a time of the audio
// clock of the microphone (s) and the performance.now() (ms) of the same instant.
export const micPerf = (index, sampleRate, clock) => clock.perf + (index / sampleRate - clock.audio) * 1000;

// Song time of an attack heard on the microphone. index: sample index of the attack in the microphone stream.
// clock: see micPerf. frame: { perf, song }, the song time at a performance.now() (ms), from the last frame.
// rate: song seconds per second (bpm / base bpm). latencyMs: input latency of the microphone, removed.
export function attackSongTime(index, sampleRate, clock, frame, rate, latencyMs) {
  return frame.song + ((micPerf(index, sampleRate, clock) - latencyMs - frame.perf) / 1000) * rate;
}

// A mono 16-bit PCM WAV file of samples (-1 to 1, clipped), or of an Int16Array as it is. Returns an ArrayBuffer.
export function encodeWav(samples, sampleRate) {
  const int = samples instanceof Int16Array, n = samples.length, buf = new ArrayBuffer(44 + 2 * n), v = new DataView(buf);
  const text = (at, s) => { for (let k = 0; k < s.length; k++) v.setUint8(at + k, s.charCodeAt(k)); };
  text(0, 'RIFF');
  v.setUint32(4, 36 + 2 * n, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true); // Size of the fmt chunk.
  v.setUint16(20, 1, true); // PCM.
  v.setUint16(22, 1, true); // One channel.
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, 2 * sampleRate, true); // Bytes per second.
  v.setUint16(32, 2, true); // Bytes per frame.
  v.setUint16(34, 16, true); // Bits per sample.
  text(36, 'data');
  v.setUint32(40, 2 * n, true);
  for (let k = 0; k < n; k++) v.setInt16(44 + 2 * k, int ? samples[k] : Math.round(Math.max(-1, Math.min(1, samples[k])) * 32767), true);
  return buf;
}
