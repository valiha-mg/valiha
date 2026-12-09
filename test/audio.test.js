import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, soundOf, pluckSamples, createAudio } from '../app/src/audio.js';
import { random } from './synth.js';

const SR = 48000;
const hz = (p) => 440 * 2 ** ((p - 69) / 12);
// The Karplus-Strong string of the app before the sounds (2026-12-09), copied as it was.
function before(midi, sampleRate, length, rnd) {
  const d = new Float32Array(length), N = Math.round(sampleRate / hz(midi));
  let prev = 0;
  for (let k = 0; k < N; k++) { prev = 0.6 * prev + 0.4 * (rnd() * 2 - 1); d[k] = prev; }
  d[N] = d[0];
  for (let k = N + 1; k < length; k++) d[k] = 0.4975 * (d[k - N] + d[k - N - 1]);
  return d;
}
const bytes = (a) => Buffer.from(a.buffer);
// Root mean square of the samples from second a to second b.
const rms = (d, a, b) => {
  const s = d.subarray(Math.floor(a * SR), Math.floor(b * SR));
  return Math.sqrt(s.reduce((n, x) => n + x * x, 0) / s.length);
};
const db = (x) => 20 * Math.log10(x);

test('SOUNDS: four sounds with French names, "standard" first', () => {
  assert.deepEqual(SOUNDS.map((s) => [s.id, s.name]),
    [['standard', 'Standard'], ['metal', 'Cordes métal'], ['bambou', 'Cordes de bambou'], ['doux', 'Doux']]);
  assert.equal(soundOf('bambou').name, 'Cordes de bambou');
  assert.equal(soundOf('piano'), SOUNDS[0]);
  assert.equal(soundOf(undefined), SOUNDS[0]);
});

test('"Standard" is the sound of before, byte for byte', () => {
  for (const midi of [55, 69, 84]) {
    const len = Math.floor(SR * 1.8), old = before(midi, SR, len, random(midi));
    assert.ok(bytes(pluckSamples(midi, SR, len, random(midi))).equals(bytes(old)), `${midi}`);
    assert.ok(bytes(pluckSamples(midi, SR, len, random(midi), soundOf('standard'))).equals(bytes(old)), `${midi} standard`);
  }
});

test('decay: metal rings longest, bambou shortest, the end of a buffer is silent', () => {
  // dB at 0.95 s under the first 50 ms, for sol 3, sol 4 and do 6.
  const at = (id, midi) => {
    const s = soundOf(id), d = pluckSamples(midi, SR, Math.floor(SR * s.seconds), random(midi), s);
    return db(rms(d, 0.95, 1)) - db(rms(d, 0, 0.05));
  };
  for (const midi of [55, 67, 84]) {
    assert.ok(at('metal', midi) > at('standard', midi), `metal ${midi}`);
    assert.ok(at('bambou', midi) < at('standard', midi) - 20, `bambou ${midi}`);
    assert.ok(at('doux', midi) < at('metal', midi), `doux ${midi}`);
  }
  for (const s of SOUNDS.slice(1)) {
    const d = pluckSamples(55, SR, Math.floor(SR * s.seconds), random(1), s);
    assert.ok(Math.abs(d.at(-1)) < 1e-6 && rms(d, s.seconds - 0.01, s.seconds) < 1e-3, s.id);
  }
});

test('the noise colour: metal is brighter than standard, doux darker, all at the same level', () => {
  // Brightness: mean square of the first difference over the mean square, on the first period.
  const bright = (s) => {
    const d = pluckSamples(48, SR, 2000, random(3), s), N = Math.round(SR / hz(48)), x = d.subarray(0, N);
    let e = 0, f = 0;
    for (let k = 1; k < N; k++) { e += x[k] ** 2; f += (x[k] - x[k - 1]) ** 2; }
    return { b: f / e, level: Math.sqrt(e / N) };
  };
  const [st, metal, doux] = ['standard', 'metal', 'doux'].map((id) => bright(soundOf(id)));
  assert.ok(metal.b > st.b && st.b > doux.b);
  for (const s of [metal, doux]) assert.ok(Math.abs(db(s.level / st.level)) < 3, `${s.level} ${st.level}`);
});

test('audio.sound: an id of SOUNDS, an unknown id gives "standard"', () => {
  const a = createAudio();
  assert.equal(a.sound, 'standard');
  a.sound = 'metal';
  assert.equal(a.sound, 'metal');
  a.sound = 'piano';
  assert.equal(a.sound, 'standard');
});
