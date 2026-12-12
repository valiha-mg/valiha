// Scoring of a run. Times are song seconds at the base tempo.

export const WINDOWS = { perfect: 0.08, good: 0.18 }; // Half widths. Wide: a human plays, not a machine.
export const STRUM_GAP = 0.06; // A note that starts at most this long after the previous note is in the same group.
export const CHORD = 0.03; // A group that spans at most this long is played at once (a chord), else it is a strum.

// Chord tolerance of wait mode: the notes of a group, played together, that let the clock go on. 'none': all,
// 'mid': 2 of 3, 'high': one note.
export const TOLERANCES = ['none', 'mid', 'high'];
export function needed(size, tolerance) {
  return tolerance === 'high' ? 1 : tolerance === 'mid' ? Math.ceil((2 * size) / 3) : size;
}
// Real seconds. In wait mode the notes of a group count together only when they are played this near, plus the span
// of the group (a strum). A note played alone long before is forgotten: the learner plays the chord again.
export const TOGETHER = 0.15;

// The first group of a list of notes sorted by time: a chord or a strum.
export function firstGroup(notes) {
  let e = 1;
  while (e < notes.length && notes[e].time - notes[e - 1].time <= STRUM_GAP) e++;
  return notes.slice(0, e);
}

// notes: sorted by time.
export function createScorer(notes) {
  const grades = new Map(); // note id -> 'perfect' | 'good' | 'miss'
  const offsets = new Map(); // note id -> press time minus note time, for hits
  const passed = new Set(); // note ids that the chord tolerance let pass: no grade, not in the accuracy.
  const tries = new Map(); // note id -> real time of a press in wait mode, until its group counts.
  let wrong = 0; // Presses that match no note.
  const open = (n) => !grades.has(n.id) && !passed.has(n.id);
  // The group (chord or strum) of the note at index k.
  const groupAt = (k) => {
    while (k > 0 && notes[k].time - notes[k - 1].time <= STRUM_GAP) k--;
    return firstGroup(notes.slice(k));
  };

  return {
    // held: the open notes that wait mode holds the clock for. A press on the string of one of them is a try at any
    // song time. When the tries of its group in TOGETHER seconds (now: real seconds) reach `needed` (tolerance), the
    // tries grade 'perfect' with no offset (the clock waits, so there is no timing error) and the other open notes
    // of the group pass. Before that the result has grade null: the string lights, nothing is graded.
    // Returns { note, grade, offset, chord: the notes graded now, passed: the notes that passed now }.
    hit(string, t, held = [], tolerance = 'none', now = 0) {
      let best = held.find((n) => n.string === string && open(n)) ?? null;
      if (best) {
        const group = groupAt(notes.indexOf(best));
        const span = group.at(-1).time - group[0].time; // ponytail: song seconds, not scaled by the tempo of the learner.
        for (const [id, at] of tries) if (now - at > TOGETHER + span) tries.delete(id);
        tries.set(best.id, now);
        const chord = group.filter((n) => tries.has(n.id));
        if (chord.length < needed(group.length, tolerance)) return { note: best, grade: null, offset: null, chord: [], passed: [] };
        for (const n of chord) { grades.set(n.id, 'perfect'); tries.delete(n.id); }
        const pass = group.filter(open);
        for (const n of pass) passed.add(n.id);
        return { note: best, grade: 'perfect', offset: null, chord, passed: pass };
      }
      for (const n of notes) {
        const d = Math.abs(n.time - t);
        if (n.string === string && open(n) && d <= WINDOWS.good && (!best || d < Math.abs(best.time - t))) best = n;
      }
      if (!best) return null;
      const grade = Math.abs(best.time - t) <= WINDOWS.perfect ? 'perfect' : 'good';
      grades.set(best.id, grade);
      offsets.set(best.id, t - best.time);
      return { note: best, grade, offset: t - best.time, chord: [best], passed: [] };
    },

    // A press on a string with no note near. It lowers the accuracy.
    wrong() {
      wrong++;
    },

    expire(t) {
      const missed = notes.filter((n) => open(n) && n.time + WINDOWS.good < t);
      for (const n of missed) grades.set(n.id, 'miss');
      return missed;
    },

    // The open notes of the group of the first open note with time >= t - WINDOWS.good.
    nextGroup(t = -Infinity) {
      let k = notes.findIndex((n) => open(n) && n.time >= t - WINDOWS.good);
      if (k < 0) return [];
      while (k > 0 && notes[k].time - notes[k - 1].time <= STRUM_GAP) k--; // Back to the start of the group.
      return firstGroup(notes.slice(k)).filter(open);
    },

    // The strings that the microphone waits for at song time t. wait: the strings of the next group (the group that
    // wait mode holds, or goes to). Else the strings of the open notes up to `ahead` song seconds after t. This
    // includes the open notes just before t: the microphone hears a string late, and they are not expired yet.
    expect(t, wait, ahead = 0) {
      const list = wait ? this.nextGroup(t) : notes.filter((n) => open(n) && n.time <= t + ahead);
      return [...new Set(list.map((n) => n.string))];
    },

    reset(from = 0, to = Infinity) {
      for (const n of notes) {
        if (n.time >= from && n.time < to) { grades.delete(n.id); offsets.delete(n.id); passed.delete(n.id); }
      }
      tries.clear();
      wrong = 0;
    },

    grade(noteId) {
      return grades.get(noteId) ?? null;
    },

    // No grade and not passed: the note is still to play.
    isOpen(noteId) {
      return !grades.has(noteId) && !passed.has(noteId);
    },

    // Accuracy of the judged notes with from <= time < to (a section), or null when none is judged.
    // No wrong press here: a wrong press has no time in a section.
    accuracyIn(from, to) {
      const c = { perfect: 0, good: 0, miss: 0 };
      for (const n of notes) if (n.time >= from && n.time < to && grades.has(n.id)) c[grades.get(n.id)]++;
      const judged = c.perfect + c.good + c.miss;
      return judged ? (c.perfect + 0.7 * c.good) / judged : null;
    },

    stats() {
      const count = { perfect: 0, good: 0, miss: 0 };
      for (const g of grades.values()) count[g]++;
      const judged = count.perfect + count.good + count.miss;
      const offs = [...offsets.values()];
      return {
        ...count,
        wrong,
        judged,
        passed: passed.size,
        total: notes.length,
        accuracy: (count.perfect + 0.7 * count.good) / Math.max(1, judged + wrong),
        meanOffset: offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : null,
      };
    },
  };
}

// Pure. The early or late bar of focus total (app.js). offsets: the last offsets of the hits, song seconds (press time
// minus note time), oldest first. ratio: real seconds per song second (lesson bpm / bpm). Returns x, the place of the
// tick of the last offset from -1 (early, WINDOWS.good) to 1 (late), mean, the mean of the last DRIFT.hits offsets in
// real ms (null with fewer), and calibrate, true when that mean is more than DRIFT.ms early or late.
export const DRIFT = { hits: 12, ms: 40 };
export function timing(offsets, ratio) {
  const last = offsets.slice(-DRIFT.hits), o = offsets.at(-1) ?? 0;
  const mean = last.length < DRIFT.hits ? null : (1000 * ratio * last.reduce((a, b) => a + b, 0)) / last.length;
  return { x: Math.max(-1, Math.min(1, o / WINDOWS.good)), mean, calibrate: mean !== null && Math.abs(mean) > DRIFT.ms };
}

// Pure. The note thread of focus total (app.js): the place of each group, in em from the first one. starts: the time
// of each group (song seconds), widths: the width of each group (em), beat: song seconds per beat. A gap is 4 em per
// beat, at most 2 beats, and at least the width of the group before it, so that the names never overlap.
export function threadX(starts, widths, beat) {
  const x = [];
  starts.forEach((s, k) => x.push(k ? x[k - 1] + Math.max(widths[k - 1], 4 * Math.min(2, (s - starts[k - 1]) / beat)) : 0));
  return x;
}
