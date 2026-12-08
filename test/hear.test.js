import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHearing } from '../app/src/hear.js';
import { mix, SOUNDS, ksFracNote } from './synth.js';

// Pitches of the standard tuning valiha-16, in string order.
const STD = [55, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const RATES = [44100, 48000];
const TIME = 0.03; // Seconds. Allowed error on the time of an event.

// Push the signal in blocks of 128 samples (the size of an AudioWorklet block). Returns all the events.
function hear(sr, signal, { pitches = STD, expect = [] } = {}) {
  const h = createHearing({ sampleRate: sr, pitches });
  h.expect(expect);
  const events = [];
  for (let k = 0; k < signal.length; k += 128) events.push(...h.push(signal.subarray(k, k + 128)));
  return events.filter((e) => !e.weak); // Weak events are for the display only.
}

// The events are exactly the notes, in this order, each at its time.
const same = (events, notes) => events.length === notes.length
  && notes.every((n, j) => events[j].string === n.string && Math.abs(events[j].time - n.time) <= TIME);
const show = (events) => events.map((e) => `${e.string}@${e.time.toFixed(3)}`).join(' ') || 'none';

// Runs check(sr, sound) for each sample rate and each sound. check returns [passed, total, failures].
function each(t, check, sounds = SOUNDS) {
  for (const sr of RATES) {
    for (const [name, sound] of Object.entries(sounds)) {
      const [ok, total, bad] = check(sr, sound);
      t.diagnostic(`${sr} Hz, ${name}: ${ok}/${total}`);
      assert.equal(ok, total, `${sr} Hz, ${name}: ${bad.join(' | ')}`);
    }
  }
}

test('each string alone: the right string and no other', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    for (let i = 0; i < 16; i++) {
      const e = hear(sr, mix({ sr, seconds: 1, notes: [{ pitch: STD[i], time: 0.5 }], sound, seed: 1000 + i }));
      if (!same(e, [{ string: i, time: 0.5 }])) bad.push(`string ${i}: ${show(e)}`);
    }
    return [16 - bad.length, 16, bad];
  });
});

// The third sound has strong high harmonics. With seed 59 at 48 kHz, mi 4 has a very strong harmonic 3 (si 5).
test('each string alone with the third sound: the right string and no other', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    for (let i = 0; i < 16; i++) {
      const e = hear(sr, mix({ sr, seconds: 1, notes: [{ pitch: STD[i], time: 0.5 }], sound, seed: 56 + i }));
      if (!same(e, [{ string: i, time: 0.5 }])) bad.push(`string ${i}: ${show(e)}`);
    }
    return [16 - bad.length, 16, bad];
  }, { ksFrac: ksFracNote });
});

// The twelfths of the standard tuning: sol 3 + ré 5, do 4 + sol 5, ré 4 + la 5, mi 4 + si 5, fa 4 + do 6.
// Harmonic 3 of the low string is the fundamental of the high string.
const TWELFTHS = [[0, 9], [1, 12], [2, 13], [3, 14], [4, 15]];
const ALL = { ...SOUNDS, ksFrac: ksFracNote };

test('the low string of a twelfth alone: no high string', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    for (const seed of [56, 156, 256]) {
      for (const [a] of TWELFTHS) {
        const e = hear(sr, mix({ sr, seconds: 1, notes: [{ pitch: STD[a], time: 0.5 }], sound, seed: seed + a }));
        if (!same(e, [{ string: a, time: 0.5 }])) bad.push(`string ${a}, seed ${seed + a}: ${show(e)}`);
      }
    }
    return [15 - bad.length, 15, bad];
  }, ALL);
});

test('a twelfth played together and expected: both strings in 80 % of the cases or more', (t) => {
  for (const sr of RATES) {
    for (const [name, sound] of Object.entries(ALL)) {
      const bad = [];
      for (const seed of [1600, 2600, 3600]) {
        for (const [a, b] of TWELFTHS) {
          const notes = [a, b].map((s) => ({ pitch: STD[s], time: 0.5 }));
          const got = new Set(hear(sr, mix({ sr, seconds: 1, notes, sound, seed: seed + a }), { expect: [a, b] }).map((e) => e.string));
          if (!got.has(a) || !got.has(b) || got.size !== 2) bad.push(`${a}+${b}, seed ${seed + a}: ${[...got]}`);
        }
      }
      t.diagnostic(`${sr} Hz, ${name}: ${15 - bad.length}/15`);
      assert.ok(15 - bad.length >= 12, `${sr} Hz, ${name}: ${bad.join(' | ')}`);
    }
  }
});

test('octaves one after the other: sol 3, sol 4, sol 5 and do 4, do 5, do 6', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    for (const list of [[0, 5, 12], [1, 8, 15]]) {
      const notes = list.map((string, j) => ({ string, pitch: STD[string], time: 0.3 + 0.5 * j }));
      const e = hear(sr, mix({ sr, seconds: 1.8, notes, sound, seed: 1000 + list[0] }));
      if (!same(e, notes)) bad.push(`${list}: ${show(e)}`);
    }
    return [2 - bad.length, 2, bad];
  });
});

test('chords of 2 strings (the thirds of lesson 8): both strings, at most 1 string too many in all', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    let extra = 0;
    for (let i = 1; i <= 13; i++) {
      const notes = [i, i + 2].map((s) => ({ pitch: STD[s], time: 0.5 }));
      const e = hear(sr, mix({ sr, seconds: 1, notes, sound, seed: 1050 + i }));
      const got = new Set(e.map((x) => x.string));
      if (!got.has(i) || !got.has(i + 2)) bad.push(`${i}+${i + 2}: ${show(e)}`);
      extra += e.filter((x) => x.string !== i && x.string !== i + 2).length;
    }
    t.diagnostic(`${sr} Hz: ${extra} string(s) too many`);
    assert.ok(extra <= 1, `${extra} strings too many`);
    return [13 - bad.length, 13, bad];
  });
});

test('strum of 4 strings, 40 ms apart: 4 events in order, each at its time', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    const lists = [[1, 3, 5, 7], [0, 2, 4, 6], [8, 10, 12, 14], [9, 11, 13, 15]];
    for (const list of lists) {
      const notes = list.map((string, j) => ({ string, pitch: STD[string], time: 0.5 + 0.04 * j }));
      const e = hear(sr, mix({ sr, seconds: 1.2, notes, sound, seed: 1070 + list[0] }));
      if (!same(e, notes)) bad.push(`${list}: ${show(e)}`);
    }
    return [lists.length - bad.length, lists.length, bad];
  });
});

test('the tuning of the learner: all strings +35 cents, string 7 one semitone down', (t) => {
  const pitches = STD.map((p, i) => (i === 6 ? p - 1 : p + 0.35));
  each(t, (sr, sound) => {
    const bad = [];
    for (let i = 0; i < 16; i++) {
      const e = hear(sr, mix({ sr, seconds: 1, notes: [{ pitch: pitches[i], time: 0.5 }], sound, seed: 1100 + i }), { pitches });
      if (!same(e, [{ string: i, time: 0.5 }])) bad.push(`string ${i}: ${show(e)}`);
    }
    return [16 - bad.length, 16, bad];
  });
});

test('3 s of silence, then 3 s of noise alone: no event', () => {
  for (const sr of RATES) {
    assert.deepEqual(hear(sr, mix({ sr, seconds: 3, noiseDb: null })), []);
    assert.deepEqual(hear(sr, mix({ sr, seconds: 3, seed: 2 })), []);
  }
});

test('wait mode: a soft pluck (-20 dB) is heard on an expected string only', (t) => {
  each(t, (sr, sound) => {
    const bad = [];
    for (let i = 0; i < 16; i++) {
      const signal = mix({ sr, seconds: 1, notes: [{ pitch: STD[i], time: 0.5, db: -20 }], sound, seed: 1200 + i });
      const e = hear(sr, signal, { expect: [i] });
      if (!same(e, [{ string: i, time: 0.5 }])) bad.push(`expected ${i}: ${show(e)}`);
      const other = hear(sr, signal, { expect: [(i + 3) % 16] });
      if (other.length) bad.push(`not expected ${i}: ${show(other)}`);
    }
    return [32 - bad.length, 32, bad];
  });
});

test('melody of lesson 1: strings 1 to 10 going up, 0.5 s apart', (t) => {
  each(t, (sr, sound) => {
    const notes = [...Array(10).keys()].map((string) => ({ string, pitch: STD[string], time: 0.3 + 0.5 * string }));
    const e = hear(sr, mix({ sr, seconds: 5.5, notes, sound, seed: 1300 }));
    const found = notes.filter((n) => e.some((x) => x.string === n.string && Math.abs(x.time - n.time) <= TIME)).length;
    return [same(e, notes) ? 10 : Math.min(found, 9), 10, [show(e)]]; // A string too many fails too.
  });
});

test('reset forgets the onset in progress; the time goes on', () => {
  const sr = 48000, h = createHearing({ sampleRate: sr, pitches: STD });
  const signal = mix({ sr, seconds: 1.5, notes: [{ pitch: STD[3], time: 0.5 }, { pitch: STD[9], time: 1 }] });
  const cut = Math.round(0.52 * sr), events = [...h.push(signal.subarray(0, cut))];
  h.reset();
  events.push(...h.push(signal.subarray(cut)));
  assert.ok(same(events, [{ string: 9, time: 1 }]), show(events));
});

// String 8 at -25 dB in free play is under the levels of a note (a weak event). The option weak raises the level
// of the weak events (the setting "Sensibilité de la membrane" lowers it).
test('a soft pluck gives a weak event, and none with the option weak at 1000', () => {
  const sr = 48000, signal = mix({ sr, seconds: 1, notes: [{ pitch: STD[8], time: 0.5, db: -25 }] });
  const events = (opts) => {
    const h = createHearing({ sampleRate: sr, pitches: STD, ...opts }), out = [];
    for (let k = 0; k < signal.length; k += 128) out.push(...h.push(signal.subarray(k, k + 128)));
    return out;
  };
  const soft = events({});
  assert.ok(soft.length === 1 && soft[0].string === 8 && soft[0].weak === true, show(soft));
  assert.deepEqual(events({ weak: 1000 }), []);
});

test('speed: less than 2 ms of computation for each hop of 512 samples', (t) => {
  const sr = 48000, notes = [...Array(20).keys()].map((k) => ({ pitch: STD[k % 16], time: 0.2 + 0.25 * k }));
  const signal = mix({ sr, seconds: 5.5, notes });
  hear(sr, signal); // Warm up the JIT.
  const h = createHearing({ sampleRate: sr, pitches: STD }), start = performance.now();
  for (let k = 0; k < signal.length; k += 512) h.push(signal.subarray(k, k + 512));
  const ms = (performance.now() - start) / Math.floor(signal.length / 512);
  t.diagnostic(`${ms.toFixed(3)} ms per hop`);
  assert.ok(ms < 2, `${ms} ms per hop`);
});

// A real valiha through a low-cost microphone (Donovan, 2026-12-08): strings 1 to 16 in order, mono 16-bit WAV.
// Plucks at -45 to -25 dB, noise floor at -45 dB, strong hum under 80 Hz, strings up to 30 cents from the
// standard tuning, pitch drift after the attack.
const REAL = (() => {
  const buf = readFileSync(new URL('./fixtures/valiha-scale-lowcost-mic.wav', import.meta.url));
  const sr = buf.readUInt32LE(24), x = new Float32Array((buf.length - 44) / 2);
  for (let j = 0; j < x.length; j++) x[j] = buf.readInt16LE(44 + 2 * j) / 32768;
  return { sr, x, times: [0.56, 1.22, 1.85, 2.37, 2.94, 3.48, 4.0, 4.53, 5.06, 5.61, 6.39, 6.86, 7.4, 7.87, 8.27, 8.69] };
})();

// Over 20 cents, a string of this valiha can be nearer to the next string of the app (mi 4 is 28 cents sharp,
// fa 4 is 20 cents flat): the screen Accorder must tune the app first.
test('real recording, wait mode: 16 of 16 in order, with the app tuning 20 cents flat to 20 cents sharp', () => {
  for (const cents of [-20, 0, 20]) {
    const h = createHearing({ sampleRate: REAL.sr, pitches: STD.map((p) => p + cents / 100) });
    let next = 0;
    const wrong = [];
    h.expect([0]);
    for (let k = 0; k < REAL.x.length; k += 128) {
      for (const e of h.push(REAL.x.subarray(k, k + 128)).filter((x) => !x.weak)) {
        if (e.string !== next) wrong.push(`${e.string}@${e.time.toFixed(2)}`);
        else h.expect(++next < 16 ? [next] : []);
      }
    }
    assert.equal(next, 16, `${cents} cents: ${next} of 16`);
    assert.deepEqual(wrong, [], `${cents} cents`);
  }
});

test('real recording, free play (nothing expected): 16 of 16 strings, nothing more', () => {
  const e = hear(REAL.sr, REAL.x);
  assert.ok(same(e, REAL.times.map((time, string) => ({ string, time }))), show(e));
});

// A chord of strings a and b from the real recording: each pluck with the 0.3 s before it (the previous string
// still rings), added at 0.8 s over the quiet start of the recording. Returns the events near 0.8 s.
function realChord(a, b, expect) {
  const { sr, x } = REAL, at = Math.round(0.5 * sr), length = Math.round(1.05 * sr);
  const signal = new Float32Array(at + length);
  signal.set(x.subarray(0, Math.round(0.4 * sr)));
  for (const s of [a, b]) {
    const from = Math.round((REAL.times[s] - 0.3) * sr);
    for (let j = 0; j < length; j++) signal[at + j] += x[from + j];
  }
  return hear(sr, signal, { expect }).filter((e) => Math.abs(e.time - 0.8) < 0.02);
}

test('real chords of strings i - 1 and i + 1, expected: both strings in 12 of 14 chords or more', () => {
  const bad = [];
  for (let i = 1; i <= 14; i++) {
    const got = new Set(realChord(i - 1, i + 1, [i - 1, i + 1]).map((e) => e.string));
    if (!got.has(i - 1) || !got.has(i + 1)) bad.push(`${i - 1}+${i + 1}: ${[...got]}`);
  }
  assert.ok(bad.length <= 2, bad.join(' | '));
});

test('real chords of strings i - 1 and i + 1, string i expected: string i is not reported', () => {
  const bad = [];
  for (let i = 1; i <= 14; i++) {
    const e = realChord(i - 1, i + 1, [i]);
    if (e.some((x) => x.string === i)) bad.push(`${i - 1}+${i + 1}: ${show(e)}`);
  }
  assert.deepEqual(bad, []);
});
