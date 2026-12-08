// Microphone input, shared by the tuner and the lessons. Call openMic() inside a user gesture (a click).
const MESSAGES = {
  NotAllowedError: 'Accès au micro refusé. Autorisez-le dans les réglages du site, puis réessayez.',
  SecurityError: 'Accès au micro refusé. Autorisez-le dans les réglages du site, puis réessayez.',
  NotFoundError: 'Aucun micro détecté. Branchez un micro, puis réessayez.',
  insecure: 'Le micro demande une adresse https ou localhost.',
  other: "Le micro n'a pas pu démarrer. Réessayez.",
};

// Returns a promise of { ctx, analyser, sampleRate, read(buf), close() }.
// read(buf) fills a Float32Array of analyser.fftSize samples. close() stops the tracks and closes the context.
// On failure the promise rejects with an Error whose message is a short French text for the learner.
export async function openMic() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(MESSAGES.insecure);
  let ctx, stream;
  // The context starts here, before the first await, so that it belongs to the user gesture.
  try { ctx = new AudioContext(); } catch { throw new Error(MESSAGES.other); }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    ctx.close();
    throw new Error(MESSAGES[e?.name] ?? MESSAGES.other);
  }
  const analyser = new AnalyserNode(ctx, { fftSize: 4096 });
  ctx.createMediaStreamSource(stream).connect(analyser);
  ctx.resume();
  return {
    ctx,
    analyser,
    sampleRate: ctx.sampleRate,
    read: (buf) => analyser.getFloatTimeDomainData(buf),
    close() {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}
