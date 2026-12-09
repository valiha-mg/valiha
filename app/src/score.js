// Scoring of a run. Times are song seconds at the base tempo.

export const WINDOWS = { perfect: 0.08, good: 0.18 }; // Half widths. Wide: a human plays, not a machine.
export const STRUM_GAP = 0.06; // A note that starts at most this long after the previous note is in the same group.
export const CHORD = 0.03; // A group that spans at most this long is played at once (a chord), else it is a strum.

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
  let wrong = 0; // Presses that match no note.
  const open = (n) => !grades.has(n.id);

  return {
    // held: the open notes that wait mode holds the clock for. A press on the string of one of them
    // hits it at any song time and grades 'perfect', with no offset: the clock waits, so there is no timing error.
    hit(string, t, held = []) {
      let best = held.find((n) => n.string === string && open(n)) ?? null;
      const waited = best !== null;
      if (!waited) for (const n of notes) {
        const d = Math.abs(n.time - t);
        if (n.string === string && open(n) && d <= WINDOWS.good && (!best || d < Math.abs(best.time - t))) best = n;
      }
      if (!best) return null;
      const grade = waited || Math.abs(best.time - t) <= WINDOWS.perfect ? 'perfect' : 'good';
      const offset = waited ? null : t - best.time;
      grades.set(best.id, grade);
      if (!waited) offsets.set(best.id, offset);
      return { note: best, grade, offset };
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
        if (n.time >= from && n.time < to) { grades.delete(n.id); offsets.delete(n.id); }
      }
      wrong = 0;
    },

    grade(noteId) {
      return grades.get(noteId) ?? null;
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
        total: notes.length,
        accuracy: (count.perfect + 0.7 * count.good) / Math.max(1, judged + wrong),
        meanOffset: offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : null,
      };
    },
  };
}
