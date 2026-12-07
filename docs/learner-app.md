# Learner app: contract (task 1)

The learner app is the validated mockup
(`~/dev/valiha-docs/maquette/valiha-maquette.html`, also the current
`app/index.html`) made real: real input, real scoring, real lessons, saved
progress, offline.

## Decisions from Donovan (2026-12-02)

1. No Malagasy words in the UI for now. All UI text is French.
2. Tuning of the valiha: 16 strings, evenly spaced around the tube
   (22.5 degrees). String 1 (sol, G3) is at the top centre. Then the strings
   alternate right and left: string 2 (do, C4) at +22.5 degrees (right),
   string 3 (ré, D4) at -22.5 degrees (left), string 4 (mi, E4) at +45
   degrees, string 5 (fa, F4) at -45 degrees, and so on. String 16 (do, C6)
   is at the bottom centre (180 degrees).
3. Hands: even strings (2, 4, ..., 16) are on the right side, right hand.
   Odd strings (1, 3, ..., 15) are on the left side, left hand. String 1 is
   played by the left hand.

Assumption (data, easy to change in `valiha-library/tunings/valiha-16.json`): string 1
is G3, a fourth below C4.

| String | Note | MIDI | Hand | Angle |
|---|---|---|---|---|
| 1 | sol 3 (G3) | 55 | left | 0 |
| 2 | do 4 (C4) | 60 | right | 22.5 |
| 3 | ré 4 (D4) | 62 | left | -22.5 |
| 4 | mi 4 (E4) | 64 | right | 45 |
| 5 | fa 4 (F4) | 65 | left | -45 |
| 6 | sol 4 (G4) | 67 | right | 67.5 |
| 7 | la 4 (A4) | 69 | left | -67.5 |
| 8 | si 4 (B4) | 71 | right | 90 |
| 9 | do 5 (C5) | 72 | left | -90 |
| 10 | ré 5 (D5) | 74 | right | 112.5 |
| 11 | mi 5 (E5) | 76 | left | -112.5 |
| 12 | fa 5 (F5) | 77 | right | 135 |
| 13 | sol 5 (G5) | 79 | left | -135 |
| 14 | la 5 (A5) | 81 | right | 157.5 |
| 15 | si 5 (B5) | 83 | left | -157.5 |
| 16 | do 6 (C6) | 84 | right | 180 |

Angle: degrees, clockwise from the top, negative is the left side.
Rule for n strings: step = 360 / n; index k (0-based): k = 0 gives 0;
odd k gives +ceil(k / 2) * step; even k gives -(k / 2) * step.

## Files and owners

| File | Owner | Role |
|---|---|---|
| `package.json` | logic agent | `"type": "module"`, `"private": true`, scripts `test`, `lessons`, `sync` only |
| `app/vendor/Midi.js` | done | @tonejs/midi 2.0.28 (MIT). Browser global `Midi` (class). Node: `createRequire(import.meta.url)('../app/vendor/Midi.js').Midi` (`app/vendor/package.json` marks it CommonJS) |
| `app/tunings/valiha-16.json` | library | The tuning table above. Copy of `valiha-library/tunings/` |
| `app/lessons/index.json` | library | Ordered list of lesson ids (the path). Copy of `valiha-library/lessons/` |
| `app/lessons/<id>/lesson.json`, `song.mid` | library | 10 lessons. Copy of `valiha-library/lessons/` |
| `tools/make-lessons.mjs` | logic agent | Writes the lesson folders into `../valiha-library/lessons/` from a compact notation (`npm run lessons`) |
| `tools/sync-library.mjs` | logic agent | Copies `lessons/` and `tunings/` of `../valiha-library` into `app/` (`npm run sync`) |
| `app/src/tuning.js`, `lesson.js`, `score.js`, `progress.js` | logic agent | Pure logic, API below |
| `test/*.test.js` | logic agent | `npm test` |
| `app/index.html`, `app/style.css` | UI agent | Page and styles, from the mockup |
| `app/src/ring.js`, `lanes.js`, `audio.js`, `input.js`, `app.js` | UI agent | Rendering, sound, input, state and game loop |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icon.svg` | UI agent | Offline and install |

## Lesson format

The spec is `valiha-library/FORMAT.md`. Summary below.

Where the lessons come from: the library is the source. `npm run lessons`
writes the 10 starter lessons into `../valiha-library/lessons/`.
`npm run sync` copies `lessons/` and `tunings/` of the library into `app/`.
The app reads `app/` (base `.`) and keeps this copy for the first offline
run. Do not edit `app/lessons/` or `app/tunings/` by hand.

A lesson is a folder `lessons/<id>/` with:

- `song.mid`: standard MIDI file. Notes of all tracks are used. Tempo from
  the file (default 120 if none).
- `lesson.json`:

```json
{
  "id": "04-alternance",
  "title": "Alternance des mains",
  "instruction": "Montez la gamme de do. Les mains alternent à chaque note.",
  "tuning": "valiha-16",
  "bpm": 66,
  "sections": [{ "name": "Montée", "startBeat": 0, "endBeat": 8 }],
  "author": "Valiha",
  "source": "Exercice original",
  "licence": "CC BY-SA 4.0"
}
```

`bpm` is the base tempo of the lesson. It must match the tempo in
`song.mid`. Sections are in beats (quarter notes).

`lessons/index.json`: `{ "path": ["01-cordes", "02-main-droite", ...] }`.

## Module API (ES modules, no dependency except `Midi`)

### `app/src/tuning.js`

- `SOLFEGE`: `['do','do♯','ré','ré♯','mi','fa','fa♯','sol','sol♯','la','la♯','si']`.
- `noteName(midi)` returns `{ name, octave }`, for example `noteName(55)`
  gives `{ name: 'sol', octave: 3 }` (octave = floor(midi / 12) - 1).
- `stringAngle(k, n)` returns the angle in degrees (rule above).
- `buildTuning(json)` returns
  `{ id, name, strings: [{ index, midi, name, octave, hand, angle }] }`.
  `index` is 0-based. `hand` is `'left'` or `'right'` (from the JSON).
- `stringForMidi(tuning, midi)` returns the string index, or `-1`.

### `app/src/lesson.js`

- `parseLesson(meta, bytes, tuning, MidiClass = globalThis.Midi)` returns

```js
{
  id, title, instruction, bpm,
  duration,            // seconds at base tempo, last note end + 1 s
  notes: [{ id, time, beat, midi, string, hand, duration }], // sorted by time, then string
  sections: [{ name, start, end }],   // seconds at base tempo
  unplayable: [midi]   // MIDI notes with no string, removed from notes
}
```

  `time` is in seconds at the base tempo. `id` is the position in `notes`.
- `loadPath(base)` fetches `${base}/lessons/index.json`, returns the array
  of ids.
- `loadTuning(base, id)` fetches `${base}/tunings/${id}.json`, returns
  `buildTuning(json)`.
- `loadLesson(base, id, tuning)` fetches `lesson.json` and `song.mid`,
  returns `parseLesson(...)`.

### `app/src/score.js`

Times are song seconds (base tempo).

- `WINDOWS = { perfect: 0.06, good: 0.13 }`. A note not hit after
  `time + WINDOWS.good` is a miss (only when wait mode is off).
- `createScorer(notes)` returns an object:
  - `hit(string, t)`: finds the closest unjudged note on this string with
    `|note.time - t| <= WINDOWS.good`. Grades it `'perfect'` or `'good'`.
    Returns `{ note, grade }` or `null` (wrong string or no note near).
  - `expire(t)`: grades as `'miss'` every unjudged note with
    `note.time + WINDOWS.good < t`. Returns the array of missed notes.
  - `nextGroup(t = -Infinity)`: the unjudged notes with the smallest time
    `>= t - WINDOWS.good` (notes within 0.03 s of that time are one group).
    Returns an array (empty at the end). Used by wait mode and by the guide.
  - `reset(from = 0, to = Infinity)`: clears the grades of notes with
    `from <= time < to`, and resets combo. Used by restart and loop.
  - `grade(noteId)`: `'perfect' | 'good' | 'miss' | null`.
  - `stats()`: `{ perfect, good, miss, judged, total, combo, maxCombo,
    accuracy, xp }`. `accuracy = (perfect + 0.7 * good) / max(1, judged)`.
    `xp = 10 * perfect + 5 * good`. A miss sets combo to 0.

### `app/src/progress.js`

Progress object: `{ xp: 0, lessons: { [id]: { stars, best } }, days: ['YYYY-MM-DD'] }`.

- `KEY = 'valiha.progress.v1'`.
- `loadProgress(storage = globalThis.localStorage)`: returns the saved
  object, or a new empty one. Never throws (try/catch, bad JSON included).
- `saveProgress(p, storage = globalThis.localStorage)`: never throws.
- `starsFor(accuracy)`: `>= 0.95` gives 3, `>= 0.85` gives 2, `>= 0.7`
  gives 1, else 0.
- `recordRun(p, lessonId, stats, today)`: returns a new object. Adds
  `stats.xp` to `p.xp`, keeps the best accuracy and the max stars, adds
  `today` to `days` once.
- `practiceDay(p, today)`: returns a new object with `today` in `days` once
  (called on the first scored note of the day).
- `streak(days, today)`: number of consecutive days that end today, or end
  yesterday if today is not in `days`.
- `week(days, today)`: 7 entries Monday to Sunday of the week of `today`:
  `{ label, date, done, isToday }`, labels `L M M J V S D`.
- `LEVELS`: `[{ name: 'Découverte', xp: 0 }, { name: 'Débutant', xp: 300 },
  { name: 'Apprenti', xp: 800 }, { name: 'Joueur', xp: 1500 },
  { name: 'Musicien', xp: 2500 }, { name: 'Virtuose', xp: 4000 }]`.
- `level(xp)`: `{ index, name, from, to, next }` (`to` and `next` are null
  at the last level).
- `isUnlocked(p, path, id)`: the first lesson is always unlocked. Another
  lesson is unlocked when the lesson before it has `stars >= 1`.

`today` is a local date string `YYYY-MM-DD`.

## The 10 lessons

| Id | Title | Content | Base bpm |
|---|---|---|---|
| `01-cordes` | Découvrir les cordes | Strings 1 to 16 in tube order (G3 C4 D4 ... C6), one per beat | 60 |
| `02-main-droite` | Main droite seule | C4 E4 G4 B4 D5 F5 A5 C6 up, then down | 66 |
| `03-main-gauche` | Main gauche seule | G3 D4 F4 A4 C5 E5 G5 B5 up, then down | 66 |
| `04-alternance` | Alternance des mains | Scale C4 to C6 up | 66 |
| `05-descente` | Gamme descendante | Scale C6 to C4 down | 66 |
| `06-tierces` | Tierces brisées | C4 E4, D4 F4, E4 G4 ... up to A5 C6, eighth notes | 72 |
| `07-arpeges` | Arpèges | C4 E4 G4 C5 E5 G5 C6 and back, then G4 B4 D5 G5 and back, then F4 A4 C5 F5 and back | 72 |
| `08-deux-cordes` | Deux cordes ensemble | Simultaneous thirds C4+E4, D4+F4 ... A5+C6, one per beat | 60 |
| `09-frere-jacques` | Frère Jacques | Traditional, in C, uses G3 | 80 |
| `10-ah-vous-dirai-je` | Ah ! vous dirai-je, maman | Traditional, in C | 80 |

Each lesson has 2 to 4 sections with French names, a one-sentence
instruction, `author: "Valiha"`, `source: "Exercice original"` or
`"Mélodie traditionnelle"`, `licence: "CC BY-SA 4.0"`. The lesson starts at
beat 2 (two empty beats before the first note).

## Screen (UI agent)

Same layout and visual identity as the mockup. Changes:

- Ring view: the 16 strings at the angles of the tuning. Labels inside the
  tube, solfège name plus octave subscript. Each string has an invisible hit
  circle of radius 24 for touch. Left hand palm and fingers use angles in
  202.5 to 360 (string 1 is 360), right hand in 22.5 to 180, so that the
  rotation transitions never cross 0.
- Header HUD: Précision, Combo, Séance (+XP). MIDI pill: a button. Click asks
  for Web MIDI access. States: "Connecter un clavier MIDI", "Clavier MIDI"
  with the device name in the tooltip, "MIDI non disponible" (disabled,
  tooltip says the browser does not support Web MIDI). Theme toggle.
- Sidebar: path from `index.json` with stars, current lesson, locks (tooltip
  "Obtenez une étoile à la leçon précédente pour l'ouvrir"). Click on an
  unlocked lesson loads it. Série: "N jours" and the week row L M M J V S D.
  Niveau: level name, XP bar, "X / Y XP".
- Lanes view: as in the mockup, columns in pitch order. Judgement text:
  "Parfait", "Bien", "Raté". Toast at combo 10, 25, 50: "N notes justes
  d'affilée". Wrong string: the string flashes in the muted colour on the
  ring and in its column.
- Transport: restart, play/pause (also Space), loop (on the selected
  section, or the whole lesson), wait mode (on by default), listen (the app
  plays the lesson itself, no scoring, the ring and lanes still light), sound
  on or off, tempo minus and plus (step 4 bpm, 50 % to 150 % of the base
  bpm, shown in bpm).
- Piano roll overview: notes, sections as bands, playhead. Section chips
  above it: "Tout" plus one chip per section. A chip selects the loop range
  and moves the playhead to its start. A click in the overview moves the
  playhead.
- End of the lesson (loop off): a summary panel over the lanes view: stars,
  accuracy, XP of the run, buttons "Rejouer" and "Leçon suivante" (disabled
  with a tooltip when the next lesson stays locked).
- Status bar: lesson number and title, current bpm, "Valiha 16 cordes",
  a (?) icon button that opens the keyboard help popover.
- Computer keyboard (by `event.code`, layout independent): left hand strings
  in pitch order G3 D4 F4 A4 C5 E5 G5 B5 on `KeyA KeyS KeyD KeyF KeyQ KeyW
  KeyE KeyR`; right hand strings C4 E4 G4 B4 D5 F5 A5 C6 on `KeyJ KeyK KeyL
  Semicolon KeyU KeyI KeyO KeyP`. The help popover shows the printed key
  (`navigator.keyboard.getLayoutMap()` when available, else the letter of the
  code).
- MIDI input: note-on with velocity > 0 maps to `stringForMidi`. Other notes
  are ignored.
- Sound: Karplus-Strong from the mockup, one cached buffer per string,
  `AudioContext({ latencyHint: 'interactive' })`, created on the first user
  gesture.
- Clock: song time advances by `dt * bpm / baseBpm` while playing. Wait mode:
  when song time reaches the time of the next group, it stops there until all
  notes of the group are hit. Wait mode off: `expire` runs each frame.
- Progress: `practiceDay` on the first scored note, `recordRun` at the end of
  a run, saved with `saveProgress`. The page renders correctly with no
  storage.
- First view: the current lesson (first unlocked lesson without 3 stars) is
  loaded, paused at time 0, notes visible at the top of the lanes, the play
  button focused. No simulated data.
- Offline: `sw.js` precaches the app shell, `vendor/Midi.js`, the tunings,
  every lesson in `index.json` and the icon. Cache name with a version
  constant. Network first for `index.html`, cache first for the rest.
  Google Fonts responses go to the cache on first load.
- `prefers-reduced-motion`: no sparks, no pulse, no toast animation. Notes
  still move (they are the content).
- Phone (390 px wide): ring first (full width, touch to play), lanes below
  (360 px high), then transport, overview, sidebar. No horizontal scroll.
