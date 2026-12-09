// Entry by the valiha in the studio: pure logic. The page (studio.js) owns the microphone and hear.js.
import { attackSongTime } from './mic.js';
import { snap } from './studio-model.js';

export const ONSET_GROUP = 0.05; // s. The strings heard within this time of the first string of a group are one entry.
export const HEAR_WAIT = 0.25; // s. hear.js gives a string about 0.2 s after its attack: a group is complete this long after its end.
export const EARLY = 0.5; // Beats. A string heard this far before the start of a take, or less, belongs to the take.
export const APP_SOUND = 500; // ms. The microphone ignores a string that starts this long after the start of a studio pluck.
export const CLICK_SOUND = 80; // ms. The same for a metronome click: it is short. With APP_SOUND, the strings near the click
                               // frequencies were lost for 60 % of a take at 72 bpm.
const CLICK_HZ = [1000, 1400]; // Frequencies of the metronome clicks (audio.js).
const hz = (p) => 440 * 2 ** ((p - 69) / 12);

// The pitches that the microphone listens for: the strings of the valiha of the learner (valiha.instruments.v1)
// when it has as many strings as the draft tuning, else the pitches of the draft tuning.
export function hearingPitches(instrument, tuning) {
  return instrument?.strings.length === tuning.strings.length
    ? instrument.strings.map((s) => s.pitch)
    : tuning.strings.map((s) => s.pitch ?? s.midi);
}

// Splits the heard strings [{ string, time (s) }] into the onset groups that are complete at stream time `now`
// and the rest, to keep. A group: the strings heard less than ONSET_GROUP after its first string, each one once.
export function takeGroups(pending, now) {
  const list = [...pending].sort((a, b) => a.time - b.time), groups = [];
  let k = 0;
  while (k < list.length && now >= list[k].time + ONSET_GROUP + HEAR_WAIT) {
    const t0 = list[k].time, strings = [];
    for (; k < list.length && list[k].time - t0 < ONSET_GROUP; k++) if (!strings.includes(list[k].string)) strings.push(list[k].string);
    groups.push(strings);
  }
  return { groups, rest: list.slice(k) };
}

// Beat of an attack in a take, rounded to one tick. start: { perf, song }, the performance.now() (ms) of the
// start beat `song`. The input latency latencyMs (setting micLatencyMs) is removed.
export const attackBeat = (index, sampleRate, clock, start, bpm, latencyMs) =>
  snap(attackSongTime(index, sampleRate, clock, start, bpm / 60, latencyMs), 0);

// Studio sounds, so that the microphone does not take them for the valiha. sounds: [{ at: performance.now() of
// the start, strings: Set of the strings that it looks like (a click, for CLICK_SOUND ms), or null for all (a pluck,
// for APP_SOUND ms) }].
export const addSound = (sounds, at, strings) => [...sounds.filter((s) => s.at > at - 2000), { at, strings }];
export const ignored = (sounds, at, string) => sounds.some((s) => at >= s.at
  && at < s.at + (s.strings ? CLICK_SOUND : APP_SOUND) && (!s.strings || s.strings.has(string)));

// Strings with one of their harmonics 1 to 4 within 50 cents of a click frequency.
export const clickStrings = (pitches) => new Set(pitches.flatMap((p, i) => (CLICK_HZ.some((f) => [1, 2, 3, 4]
  .some((h) => Math.abs(1200 * Math.log2(f / (h * hz(p)))) < 50)) ? [i] : [])));
