# Learner app: contract (task 1)

The learner app is `app/index.html`. It started from the validated mockup
(`~/dev/valiha-docs/maquette/valiha-maquette.html`) and made it real: real
input, real scoring, real lessons, saved progress, offline. The teacher
studio is a second page of the same PWA: see `docs/studio.md`.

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

## Valihas of the learner (2026-12-08)

Each learner can make several valihas (instruments) with other tunings and
other numbers of strings, and change from one to the other quickly. To tune
a real valiha is often hard, so the app tunes to the valiha.

- An instrument is `{ id, name, strings: [{ pitch, hand }] }`. The strings
  are in tube order: string 1 at the top, then right and left in turn
  (`stringAngle`). 8 to 24 strings. `pitch` is a MIDI number with a
  fraction (60.25 is do 4 plus 25 cents), 24 to 108 (do 1 to do 8, since
  2026-12-11; before 36 to 96). Name: 1 to 40
  characters.
- Standard strings for n strings (`defaultStrings(n)`): the first n strings
  of `valiha-16`. Strings 17 to 24 continue the scale of do major up to
  ré 7 (86, 88, 89, 91, 93, 95, 96, 98): the strings always go up, no note
  two times. Before 2026-12-11 string 24 was fa 3 (53), under the lowest
  string; a valiha saved with it keeps it ("Rétablir l'accordage standard"
  gives ré 7). Even index: left
  hand, odd index: right hand, as in `valiha-16`. In Sol
  (`defaultStrings(n, 'sol')`) each fa string is one semitone up (fa♯).
- Valiha in Do and valiha in Sol (2026-12-09). The standard valiha is in Do.
  Raise each fa string by one semitone and it is in Sol. Two predefined
  valihas always exist: "Valiha en Do" (id `valiha-16`, `defaultStrings(16)`)
  and "Valiha en Sol" (id `valiha-16-sol`, `defaultStrings(16, 'sol')`). The
  learner tunes, renames and copies them like the others, but cannot delete
  them ("Supprimer…" is inactive, the tooltip says why). Old saved data gets
  the missing one at the next load. A valiha `valiha-16` that still has the
  old default name "Valiha 16 cordes" becomes "Valiha en Do".
- The app builds the tuning of the current valiha with `buildInstrument`.
  `midi = Math.round(pitch)` is the note of the string: it gives the order
  of the lanes columns, the computer keys and the MIDI keyboard notes.
- A lesson is a list of strings, not of pitches. `parseLesson` reads a
  lesson with its reference tuning, the tuning of its field `tuning`:
  `valiha-16` (Do) or `valiha-16-sol` (Sol) (string k of reference). The app
  loads both at start (`refs` in `app.js`, the ids of `TUNINGS` in
  `disks.js`); another id gives `valiha-16`.
  Then `fitNotes` places each note on the valiha of the learner: string k
  stays string k when the valiha has it. Else the note goes to the string
  of the same note name, the nearest one below, else the nearest one above.
  With no string of that name, the note is removed. A note that lands on a
  string with a note at the same time is removed too. The hand of a note
  comes from the string of the valiha. The studio preview uses the same
  rule.
- A new pitch changes the sound and the name of a string. The lessons keep
  the same strings.
- Key of the lesson: when the key of the open lesson (`keyOf` of its
  reference tuning) is not the key of the valiha of the learner (`keyOf` of
  its tuning), a paper label shows at the place of the comment on the sheet
  (`#keyhint`, fixed height, it moves nothing; the comment goes under it):
  "Leçon en Sol : montez les cordes fa d'un demi-ton." and the button
  "Passer au valiha en Sol" (`#keyhintbtn`), or "Leçon en Do : baissez les
  cordes fa♯ d'un demi-ton." and "Passer au valiha en Do". The button makes
  the predefined valiha of that key current. If the learner keeps the other
  valiha, the notes stay on their strings (`fitNotes`) and the label stays
  until the lesson or the valiha changes. Two rows of fixed height, the full
  width of the sheet: the sentence (room for 2 lines, never cut), then the
  button on the right.
- The valihas are not settings: "Rétablir les réglages par défaut" keeps
  them. The progress of the lessons does not depend on the valiha.

## Decisions from Donovan (2026-12-08): Pupitre redesign

Donovan validated the mockup E "Pupitre et disques"
(`~/dev/valiha-docs/maquette/directions/e-pupitre-disques.html`, captures in
`captures/e-pupitre-disques-*.png`). The style comes from his blog (bamboo,
Antemoro paper, typed labels). The redesign has 3 steps:

1. The room and the layout (done): all the functions of the app stay.
2. A shelf of discs in place of the path cards, a record player that turns,
   no XP, stars and locks on the discs (done). On 2026-12-10 the "Séance du
   jour" and the repertoire replace the shelf (section "Decisions from
   Donovan (2026-12-10): Séance du jour et répertoire").
3. Three ways for the notes to come: they fall on the sheet, from outside
   the ring, from the centre of the ring (done, section "Arrival of the
   notes").

Decisions of step 1:

- The screen is a room: a lime wall, a floor of planks, a light layer in
  `multiply`. Day: light from a window on the left, dust in the light.
  Dark theme, "la lampe allumée": the room falls into shadow around the
  flame of the lamp on the cabinet, the paper stays light.
- Fonts: Source Serif 4 (text, titles, italics for the selectors) and
  Courier Prime (typed labels, figures). They replace Unbounded, Figtree and
  JetBrains Mono, also in the studio.
- Left: a bamboo cabinet with the path; on top a kraft notebook (streak,
  time of today, the week), the oil lamp and a record player.
- Centre: the ring of `ring.js` with its membrane and hand pictures. Only
  its colours change (pigment tones). In the mode "Tombent" its centre is
  empty: the sheet names the next string (step 3 changes this for the
  radial modes). The finger markers have no letter.
- Right: a bamboo lectern with a sheet of Antemoro paper: lesson number,
  title, instruction, the lanes, the next string.
- Floor: section chips as kraft tags, the overview on a strip of paper with
  the section names above it, the time, round cream transport buttons.
- No status bar, no Combo, no Séance XP, no Niveau in the interface.
- The hit effects of the lanes keep their logic and their durations. Their
  colours follow the paper: the colour of the note, a warm lamp glow, ink
  grains (bamboo fibres for "Parfait"), the string as a thin blade.

Decisions of step 2:

- The path was a shelf of 78 rpm discs in their sleeves, until 2026-12-10.
  The record player on the cabinet holds the disc of the current lesson; its
  platter turns while the lesson plays.
- No gamification: no locks (all the lessons are open), no stars, no XP, no
  level, no combo. The learner sees the record of each lesson ("Record N %")
  and the figures of the run summary.
- The section names are written once: the kraft tags above the overview
  strip are the buttons of the sections. Left of the strip stay "Tout" and
  "Sélection".
- On a computer the room takes the full height of the window also on a 4:3
  or 5:4 window (section "Scale on a computer"). No text under 10 px at
  1024 x 768.

Decisions of step 3:

- A control under the valiha chooses where the notes come from: "Tombent"
  (the lanes on the sheet, as before), "De l'extérieur", "De l'intérieur"
  (radial lanes on the ring). The choice is the setting `arrival`.
- The radial notes have depth (`depth` in `radial.js`): one tunnel seen from
  its end for the two modes. The centre of the ring is far, the outside of the
  ring is near. A note moves at a constant speed in depth, so its radius on
  the screen is DOT / z: it moves faster when it is near. Its scale is
  proportional to its radius (0.6 at the centre disc, 1.4 on the string point,
  2.2 at the outside of the ring), and it is half transparent at the two ends
  of the lanes and opaque on the string point. From the centre, a note grows
  and goes faster to the string point; from outside, it gets smaller and
  slower. On the string point both modes give the same size. A thin target
  circle (radius 14 units) is on the string point, and an approach circle
  closes on it: the two circles are one when it is time to play.
  A note is an orb of plasma in the colour of its note, with a hot core and no
  outline. With the effects, it has an electric trail: the path of the note in
  depth (each point is where the note was a little earlier, at its own depth,
  no zoom), thin to nothing at its tail, with a body in the colour of the
  note, a white core, and white arcs of lightning with a coloured edge that
  change 16 times per second and get thin to a thread at the tail. A glow comes
  from a blur of the canvas (`ctx.filter`, at a sixth of the size): light added
  over the notes in the dark theme, a coloured haze under them in the light
  theme. With no canvas filter in the browser, there is no glow. A hit gives a
  flash, a shock wave and small electric bolts. A note that is not hit keeps
  its speed through the string point (out of the ring from the centre, to the
  centre from outside) and fades in 0.25 song seconds, just past the string
  point. A miss turns it to light smoke there in 0.35 s, and the approach
  circle breaks. In listen mode each note that the app plays is shown as a
  perfect hit at its time (an example of the timing). Reduced motion or no
  effects keeps the orb, the depth and the circles.
- Close notes stay readable (Donovan, 2026-12-12): per hand only the next
  note to play (and its chord) is live, with its trail and its circles; the
  other notes wait smaller and paler. A trail stops before the next note
  on the same string. The hit and miss effects go away from the lanes (to
  the centre in "Extérieur", to the outside in "Intérieur"), and they are
  shorter when a note comes soon after on the same or a neighbour string.
  The reward goes to the series: each hit is small, and a milestone of the
  series (10, 25, 50, 100, then each 100) gives a storm of light and bolts
  around the ring.
- In the radial modes the sheet has no columns: the accuracy of each
  section in the current run and the record of the lesson.
- In the radial modes the indicators are inside the ring (Donovan,
  2026-12-09): at the centre of the ring, the judgement, the next string
  with its hand and finger, the next notes and the series (section "Arrival
  of the notes"). The series counts the notes hit one after the other in the
  run; it is not a combo: no points, no multiplier.

## Decisions from Donovan (2026-12-09): bottom bar and focus mode

- The control "Arrivée des notes" hid the notes that come from the bottom
  of the ring. It moves to the bottom bar, on the left (section
  "Transport"). Since 2026-12-12 it is the eye button with a menu.
- The bottom bar has 3 zones; "Jouer" is larger and at the centre of the
  bar.
- The sections over the overview strip are chapters: each one covers the
  time of its section (section "Overview").
- A header button "Mode focus" shows the valiha alone (setting `focus`,
  section "Focus mode"). A second click (2026-12-10) gives "focus total":
  only the valiha and the play controls.
- The objects on the cabinet (notebook, record player, lamp) stand on its
  top at all sizes (section "Path: the cabinet").

## Decisions from Donovan (2026-12-10): Séance du jour et répertoire

Donovan chose the option D "Séance du jour et répertoire"
(`~/dev/valiha-docs/maquette/etageres/d-seance.html`, captures in
`captures/d-seance-*.png`). It replaces the shelf of discs of the mockup E.
The shelf was not practical: the vertical titles were cut at 22 characters,
there was no keyboard selection and no search, the record showed only on
hover, and nothing helped the practice.

- The cabinet shows the "Séance du jour": 3 sleeves at most, the lessons to
  play today (section "Path: the cabinet").
- The button "Tout le répertoire" (key /) opens the repertoire: all the
  lessons and Mes disques, with search, filters, keyboard and pages, never a
  scroll (section "Repertoire").
- Mes disques is a tab of the repertoire, no longer a level of a shelf
  (section "Mes disques").
- Library format 1.4 gives each lesson a group, the heading of the lesson in
  the repertoire (section "Lesson format").

## Files and owners

| File | Owner | Role |
|---|---|---|
| `package.json` | logic agent | `"type": "module"`, `"private": true`, scripts `test`, `lessons`, `sync` only |
| `app/vendor/Midi.js` | done | @tonejs/midi 2.0.28 (MIT). Browser global `Midi` (class). Node: `createRequire(import.meta.url)('../app/vendor/Midi.js').Midi` (`app/vendor/package.json` marks it CommonJS) |
| `app/tunings/valiha-16.json`, `valiha-16-sol.json` | library | The tuning table above ("Valiha en Do"), and the valiha in Sol (fa♯ 4 and fa♯ 5). Copy of `valiha-library/tunings/` |
| `app/lessons/index.json` | library | Ordered list of lesson ids (the path). Copy of `valiha-library/lessons/` |
| `app/lessons/<id>/lesson.json`, `song.mid` | library | 11 lessons. Copy of `valiha-library/lessons/` |
| `tools/make-lessons.mjs` | logic agent | Writes the lesson folders into `../valiha-library/lessons/` from a compact notation (`npm run lessons`) |
| `tools/sync-library.mjs` | logic agent | Copies `lessons/` and `tunings/` of `../valiha-library` into `app/` (`npm run sync`) |
| `app/src/tuning.js`, `lesson.js`, `score.js`, `progress.js` | logic agent | Pure logic, API below |
| `app/src/settings.js`, `tour.js`, `calibrate.js`, `app/settings.css` | logic agent | Settings dialog, guided tour, latency and microphone calibration, hand palettes. `medianOffset`, `audioTime` and the settings rules are pure |
| `app/src/instruments.js` | logic agent | Valihas of the learner: storage, check, migration, new valiha |
| `app/src/retune.js`, `pitch.js`, `mic.js`, `mic-worklet.js` | logic agent | Tuner screen "Accorder", pitch detection, shared microphone input and its AudioWorklet. `pitch.js` is pure |
| `app/src/hear.js` | logic agent | Strings of a real valiha heard on the microphone ("Jouer au micro"). Pure |
| `app/src/tap.js` | logic agent | "Taper le tempo": tempo of the taps, attacks heard on the microphone. Pure |
| `app/src/repertoire.js` | UI agent | "Séance du jour" and repertoire: slots of the session, search and filters. Pure |
| `app/src/disks.js` | UI agent | "Mes disques": share code of a disc, zip reading, received discs in storage. Pure |
| `app/src/keep.js` | UI agent | "Garder ce que je viens de jouer": microphone buffer, notes, sound window, draft. Pure |
| `app/src/recvideo.js` | UI agent | "Enregistrer", tab "Vidéo": video format, scene of a frame (`frameAt` pure), video in real time, share card |
| `app/src/record.js` | UI agent | "Enregistrer": clock text, title and file name of a take, trim bounds, notes of the trimmed part, cleaning of the sound of the microphone (`cleanSound`). Pure |
| `app/src/takes.js` | UI agent | Audio takes of the drafts in IndexedDB (`getTake`, `putTake`, `deleteTake`). Both pages |
| `test/*.test.js` | logic agent | `npm test` |
| `app/index.html`, `app/style.css` | UI agent | Page and styles, from the mockup |
| `app/src/ring.js`, `hands.js`, `lanes.js`, `radial.js`, `audio.js`, `input.js`, `app.js` | UI agent | Rendering, sound, input, state and game loop |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icon.svg` and its PNG sizes, `app/brand/` | UI agent | Offline, install and logo |
| `app/studio.html`, `app/studio.css`, `app/src/studio*.js` | studio | Teacher studio, contract in `docs/studio.md` |

## Lesson format

The spec is `valiha-library/FORMAT.md`. Summary below.

Where the lessons come from: the library is the source. `npm run lessons`
writes the 11 lessons into `../valiha-library/lessons/`.
`npm run sync` copies `lessons/` and `tunings/` of the library into `app/`.
The app reads `app/` (base `.`) and keeps this copy for the first offline
run. Do not edit `app/lessons/` or `app/tunings/` by hand.

A lesson is a folder `lessons/<id>/` with:

- `song.mid`: standard MIDI file. Notes of all tracks are used. Tempo from
  the file (default 120 if none). The first time signature gives the beats
  per bar (default 4 if none).
- `lesson.json`:

```json
{
  "id": "04-alternance",
  "title": "Alternance des mains",
  "instruction": "Montez la gamme de do. Les mains alternent à chaque note.",
  "tuning": "valiha-16",
  "bpm": 66,
  "group": "Premiers pas",
  "sections": [{ "name": "Montée", "startBeat": 0, "endBeat": 8 }],
  "author": "Valiha",
  "source": "Exercice original",
  "licence": "CC BY-SA 4.0"
}
```

`bpm` is the base tempo of the lesson. It must match the tempo in
`song.mid`. `tuning` is `valiha-16` (valiha in Do) or, since format 1.2,
`valiha-16-sol` (valiha in Sol). Sections are in beats (quarter notes). Format 1.1 adds the
optional field `comments` after `sections`: `[{ "startBeat": 8, "endBeat":
12, "text": "Main gauche plus légère ici." }]` (section "Comments").
Format 1.4 adds the optional field `group`: the heading of the lesson in the
repertoire (section "Repertoire"). The 11 lessons have one: "Premiers pas"
(01 to 05), "Tierces et accords" (06 to 08), "Premières chansons" (09, 10),
"Chansons malgaches" (11).
Format 1.5 adds the optional fields of the song card and the lyrics, after
`comments` and before `author`: `artist`, `origin` (1 to 80 characters),
`recording` (an `https://` URL), `lyrics` (`[{ startBeat, text,
translation? }]`, sorted by `startBeat`) and `lyricsSource` (required with
`lyrics`). The syntax of `text`: `-` cuts a word into syllables, `--` cuts
and shows a hyphen, `_` extends the syllable before it over one more note,
`[Do]` puts a chord on the syllable after it. Each syllable takes the next
onset of layer 1 from the start of its line (a chord of notes is one onset):
there is no time to type. Lessons 09 and 10 have the traditional French
lyrics with chords (Do, Sol, Fa); lesson 11 has `artist`, `origin` and
`recording`, no lyrics. The full rules are in `FORMAT.md`, section "Lyrics".

`lessons/index.json`: `{ "path": ["01-cordes", "02-main-droite", ...] }`.

## Storage keys

All data stays in `localStorage` on the device. Every read and write is in
`try`/`catch`: a blocked or full storage never stops the app.

| Key | Owner | Value |
|---|---|---|
| `valiha.progress.v1` | `progress.js` | Progress object (below) |
| `valiha.settings.v1` | `settings.js` | Settings object (below). Also read by an inline script in the `<head>` of `index.html` and `studio.html`, so that the theme and hand colours apply before the first paint |
| `valiha.tour.v2` | `tour.js` | `'done'` when the guided tour was shown. Was `valiha.tour.v1`: the content of the tour changed (touch screen stop), so each learner sees it once more |
| `valiha.preview.v1` | studio | `{ meta, midi }` of the studio preview (below) |
| `valiha.studio.v1` | studio | Drafts of the studio (`docs/studio.md`). The learner app reads it for "Mes disques". It writes it only to add a draft ("Keep what I just played"), through `loadStore` and `saveStore` of `studio-model.js`; `open` and `view` do not change |
| `valiha.disks.v1` | `disks.js` | Received discs of "Mes disques": `{ list: [{ id, meta, midi, added }] }` (section "Mes disques") |
| `valiha.comments.v1` | `lesson.js` | Comments of the learner: `{ [lessonId]: [{ start, end, text }] }`, seconds at the base tempo, sorted by start (section "Comments"). Not a setting: "Rétablir les réglages par défaut" keeps them. Never written by the studio preview |
| `valiha.versions.v1` | `lesson.js` | Versions of the learner: `{ [lessonId]: { all: n, '<section index>': n } }`, n from 1 to 3 (section "Versions and ghost notes"). Never written by the studio preview |
| `valiha.instruments.v1` | `instruments.js` | Valihas of the learner: `{ current: id, list: [instrument], way: 'follow' \| 'tune' }` (below). Not a setting: the settings reset keeps it |
| `valiha.tuning.v1` | `instruments.js` | Old tuning of the learner (until 2026-12-08): `{ base: 'valiha-16', pitches: [16 numbers], way }`. Read once by the migration, then removed |

IndexedDB (not `localStorage`: a sound is too large): database `valiha`,
object store `takes` (`takes.js`), key the draft uid, value `{ wav: Blob,
startBeat, bpm }`. The sound of a draft kept from free play (section "Keep
what I just played"). The studio reads it and deletes it with its draft.

## Module API (ES modules, no dependency except `Midi`)

`storage` arguments are optional. `null` or no argument means
`globalThis.localStorage`.

### `app/src/tuning.js`

- `SOLFEGE`: `['do','do♯','ré','ré♯','mi','fa','fa♯','sol','sol♯','la','la♯','si']`.
- `noteName(midi)` returns `{ name, octave }`, for example `noteName(55)`
  gives `{ name: 'sol', octave: 3 }` (octave = floor(midi / 12) - 1).
- `stringAngle(k, n)` returns the angle in degrees (rule above).
- `buildTuning(json)` returns
  `{ id, name, strings: [{ index, midi, name, octave, hand, angle }] }`.
  `index` is 0-based. `hand` is `'left'` or `'right'` (from the JSON).
- `stringForMidi(tuning, midi)` returns the string index, or `-1`.
  It uses `midi`, never `pitch`.
- `retune(tuning, pitches)` returns a new tuning (used by
  `buildInstrument`). Each string gets `pitch`
  (`pitches[i]`, or `midi` when the value is bad), `name` and `octave` from
  `noteName(Math.round(pitch))`, and
  `cents = Math.round((pitch - Math.round(pitch)) * 100)`. `index`, `midi`,
  `hand` and `angle` stay. A value is bad when it is not a finite number or
  is more than 12 semitones from `midi`. `pitches` must have one value per
  string, else all strings get `midi`. `null` or no `pitches` gives the
  reference tuning.
- `MIN_STRINGS = 8`, `MAX_STRINGS = 24`, `MIN_PITCH = 24`,
  `MAX_PITCH = 108` (room for a transposition of 2 octaves).
- `defaultStrings(n, key = 'do')` returns the n standard strings
  `[{ pitch, hand }]` (rule above). `defaultStrings(16)` is `valiha-16`.
  With `key` `'sol'`, each string with `pitch % 12 === 5` (fa) is one
  semitone up: `defaultStrings(16, 'sol')` is `valiha-16-sol`.
- `KEYS`: `[{ id: 'do', name: 'Do', tuning: 'valiha-16' }, { id: 'sol',
  name: 'Sol', tuning: 'valiha-16-sol' }]`. `tuning` is the id of the
  reference tuning and of the predefined valiha of the key.
- `keyOf(tuning)`: `'do'` or `'sol'`. The key of `KEYS` when `tuning.id` is a
  `KEYS` tuning (a predefined valiha keeps its key when tuned). Else `'sol'`
  when a string sounds fa♯ (`Math.round(pitch ?? midi) % 12 === 6`) and no
  string sounds fa, else `'do'`. It takes an instrument or a tuning.
- `buildInstrument(inst)` returns the tuning of an instrument, in the form
  of `retune`: `{ id, name, strings: [{ index, midi, pitch, name, octave,
  cents, hand, angle }] }`, with `midi = Math.round(pitch)` and
  `angle = stringAngle(index, n)`.
- `transposeOf(inst)` returns the transposition of an instrument in whole
  semitones: `Math.round` of the mean of `pitch - defaultStrings(n,
  keyOf(inst))[i].pitch`.
- `semitoneBetween(tuning, a, b)`: the note that the pair zone between the
  neighbour strings `a` and `b` (string objects) plays with "Valiha
  chromatique". The whole notes strictly between their `midi` that no
  string of the valiha has; the nearest to the middle, the lower one on a
  tie. Its pitch keeps the cents of the lower string (`pitch - midi`).
  `null` when there is none. Examples on `valiha-16`: do 4 and mi 4 give
  do♯ 4 (ré 4 is a string), mi 4 and sol 4 give fa♯ 4, si 5 and do 6 give
  `null`.
- `changedStrings(tuning)` returns the number of strings with a pitch
  (`pitch`, else `midi`) or a hand that is not the one of
  `defaultStrings(n, keyOf(tuning))`. It takes an instrument or a tuning.

### `app/src/lesson.js`

- `parseLesson(meta, bytes, tuning, MidiClass = globalThis.Midi)` returns

```js
{
  id, title, instruction, bpm,
  tuning,              // id of the reference tuning given (valiha-16 or valiha-16-sol)
  beat,                // seconds per beat at base tempo: 60 / bpm
  beatsPerBar,         // numerator of the first time signature of song.mid, 4 if none
  duration,            // seconds at base tempo, last note end + 1 s
  notes: [{ id, time, beat, midi, string, hand, duration, layer }], // sorted by time, then string; layer 1 to 3
  sections: [{ name, start, end }],   // seconds at base tempo
  comments: [{ start, end, text }],   // seconds at base tempo, sorted by start (readComments)
  artist, origin,      // format 1.5: trimmed strings of 1 to 80 characters (CREDIT_MAX), else null
  recording,           // format 1.5: an https:// URL, else null
  lyricsSource,        // format 1.5: trimmed string, else null
  source, licence,     // trimmed strings, else null (the song card)
  lyrics,              // format 1.5: alignLyrics of lesson.json lyrics on the notes, [] if none (lyrics.js)
  unplayable: [midi]   // MIDI notes with no string, removed from notes
}
```

  `time` is in seconds at the base tempo. `id` is the position in `notes`.
  `bpm` is rounded to 3 decimals (the file stores microseconds per beat).
  The lessons 01 to 10 have no time signature, so `beatsPerBar` is 4. Lesson 11
  has 2/4: its beat is a dotted quarter (6/8), an eighth is a third of a beat.
- `readComments(list, beatTime, duration)`: the `comments` of `lesson.json`
  in seconds (`beatTime(beat)`), sorted by start. It skips an entry with no
  text, a text over `COMMENT_MAX` (200) characters after trim, a start not
  before the end, a negative start or an end after `duration`. Never throws.
  `draftToLesson` of the studio uses it too.
- `commentAt(list, t)`: the comment that holds `t` (`start <= t < end`) with
  the latest start, or `null`.
- `loadComments(storage)`, `saveComments(all, storage)`: the comments of the
  learner (`COMMENTS_KEY`, `valiha.comments.v1`). `loadComments` never
  throws and drops bad entries; `saveComments` returns `false` when the
  storage refuses the write.
- `fitNotes(notes, tuning)` places the notes of a lesson (from
  `parseLesson` with its reference tuning) on the tuning of a valiha
  (`buildInstrument`), with the rule of "Valihas of the learner". Returns
  `{ notes, moved, removed }`: `notes` are new objects with `string` and
  `hand` of the valiha, sorted by time then string, `id` again from 0.
  `midi` stays the note of the lesson. `moved`: notes on another string.
  `removed`: notes with no string.
- Versions (format 1.3, section "Versions and ghost notes"): `layersOf(notes)`
  gives the sorted layers (`[1]` for no note); `versionNames(count)` gives
  `[]`, `['Simple', 'Complète']` or `['Simple', 'Enrichie', 'Complète']`;
  `splitVersion(notes, version)` gives `{ played, ghosts }` (the same
  objects, in the same order); `loadVersions(storage)`,
  `saveVersions(all, storage)` and `versionFor(all, lessonId, sel)` read and
  write `VERSIONS_KEY` (`valiha.versions.v1`).
- `loadPath(base)` fetches `${base}/lessons/index.json`, returns the array
  of ids.
- `loadTuning(base, id)` fetches `${base}/tunings/${id}.json`, returns
  `buildTuning(json)`.
- `loadLesson(base, id, tuning)` fetches `lesson.json` and `song.mid`,
  returns `parseLesson(...)`. `tuning` is the reference tuning, or a function
  that gives it from the field `tuning` of `lesson.json` (the app gives
  `refOf`). It throws on an HTTP error.
- `roman(n)`: `n` (1 to 399) in roman numerals, the number of a lesson on
  its sleeve and in the repertoire. `roman(0)` is `''`.

### `app/src/lyrics.js`

Pure module, no DOM. The lyrics of format 1.5 (`FORMAT.md`, section
"Lyrics"). `LYRIC_MAX` (300): characters of a line text or a translation.
`CHORD_MAX` (12): characters of a chord.

- `parseLine(text)` returns `[{ text, chord, space, extend }]`, one entry
  per syllable or `_`. `text`: the shown text (`''` for `_`; `--` gives a
  hyphen at the end). `chord`: the chord of `[X]` before the syllable, or
  `null`. `space`: `true` when a space comes before the syllable on screen
  (`false` for the first syllable of the line and inside a word). `extend`:
  `true` for `_`. A word with only punctuation (the French "?" after a space)
  joins the syllable before it; an opening mark ("«", "(") joins the
  syllable after it. A `[X]` over `CHORD_MAX` characters is text.
- `alignLyrics(lines, notes, beatTime, duration)`: `lines` is `lyrics` of
  `lesson.json`, `notes` the notes of the lesson (`time`, `layer`),
  `beatTime(beat)` gives seconds, `duration` in seconds. Returns
  `[{ start, end, text, translation, syllables: [{ text, chord, space,
  start, end }] }]` sorted by start, in seconds at the base tempo. The
  onsets: the start times of the notes of layer 1; the notes within `CHORD`
  (`score.js`, 0.03 s) of the first one are one onset. A line ends at the
  start of the next line, or at `duration`. Each syllable takes the next
  onset of its line; `_` takes one onset for the syllable before it and
  is not returned. A syllable ends at the next onset of its line, or at the
  line end. A syllable with no onset left has `start` and `end` null.
  Line `text`: the shown text of its syllables. `translation`: the trimmed
  translation, or `null`. Skipped, never throws: a line with a `startBeat`
  that is not finite, negative, not before the end of the song or equal to
  the one of a line before it, a text out of 1 to `LYRIC_MAX` characters or
  with no syllable.
- `lyricAt(aligned, t)` returns `{ line, syllable }`: the index of the line
  that holds `t` (`start <= t < end`) and the index of its syllable that
  holds `t`, else `-1`. A syllable with no time never holds `t`.
- `bandAt(aligned, t)` returns `{ first, line, syllable }`: `line` and
  `syllable` of `lyricAt`, and `first`, the first line of the band over the
  ring: the line that holds `t`, else the next line to come, else `-1`. The
  band shows `first` and `first + 1`. The video of a take uses it.
- `syllableNotes(aligned, notes)`: for each line, for each syllable, the
  notes of layer 1 of its onset (from its start to `CHORD` after it), `[]`
  for a syllable with no time. `notes`: the notes on the valiha of the
  learner (after `fitNotes`).
- `syllableGrade(onset, grade)`: `'hit'` when `grade(note)` gives
  `'perfect'`, `'good'` or `'passed'` for all the notes of the onset,
  `'miss'` when one is `'miss'`, else `null` (still to play, or no note).

### `app/src/score.js`

Times are song seconds (base tempo).

- `WINDOWS = { perfect: 0.08, good: 0.18 }`: half widths, wide enough for
  a human player. A note not hit after
  `time + WINDOWS.good` is a miss (only when wait mode is off).
- Groups: `STRUM_GAP = 0.06`. A note that starts at most `STRUM_GAP` after
  the previous note is in the same group. Thus a chord and a tight strum
  are one group, and two sixteenth notes at 120 bpm (0.125 s) are two
  groups. `CHORD = 0.03`: a group that spans at most `CHORD` is a chord
  (played at once), a longer group is a strum.
- `firstGroup(notes)`: the first group of a list of notes sorted by time.
- Chord tolerance of wait mode: `TOLERANCES = ['none', 'mid', 'high']`
  (setting `chordTolerance`). `needed(size, tolerance)`: the notes of a
  group of `size` notes, played together, that let the clock go on: `none`
  all of them, `mid` `ceil(2 * size / 3)` (2 of 3, 2 of 2, 3 of 4), `high`
  1. A microphone often misses the softest string of a chord: the
  tolerance stops the wait on a string that the learner played but the app
  did not hear. `TOGETHER = 0.15`: real seconds; the notes of a group count
  together only when they are played at most `TOGETHER` plus the span of
  the group (a strum) apart. A note played alone long before is forgotten,
  so notes played one by one, far apart, never pass a chord.
- `createScorer(notes)` (notes sorted by time) returns an object:
  - `hit(string, t, held = [], tolerance = 'none', now = 0)`: finds the
    closest unjudged note on this string with `|note.time - t| <=
    WINDOWS.good`. Grades it `'perfect'` or `'good'`. Returns `{ note,
    grade, offset, chord, passed }` or `null` (wrong string or no note
    near). `offset = t - note.time` in seconds: negative is early, positive
    is late. `chord`: the notes graded by this press; `passed`: the notes
    that passed by this press. `held`: the notes that wait mode holds the
    clock for. A press on the string of an open note of `held` is a try at
    any `t` (`now`: real seconds of the press). When the tries of its group
    in the `TOGETHER` window reach `needed(group size, tolerance)`, these
    notes grade `'perfect'` with `offset: null` (the clock waits, so there
    is no timing error; no offset goes into `meanOffset`), and the other
    open notes of the group pass. Before that, the result has `grade:
    null`: the app lights the string and judges nothing. A passed note has
    no grade, is not in the accuracy and does not break the series. A
    chord adds all its notes to the series ("N d'affilée").
  - `wrong()`: counts one wrong press (a press with no note near). The app
    calls it when `hit` returns `null` during a run.
  - `expire(t)`: grades as `'miss'` every unjudged note with
    `note.time + WINDOWS.good < t`. Returns the array of missed notes.
  - `nextGroup(t = -Infinity)`: the unjudged notes of the group of the
    first unjudged note with time `>= t - WINDOWS.good`. Returns an array
    (empty at the end). Used by wait mode.
  - `expect(t, wait, ahead = 0)`: the strings that the microphone waits for,
    each once. `wait`: the strings of `nextGroup(t)`. Else the strings of
    the unjudged notes with `time <= t + ahead`; this includes the unjudged
    notes just before `t`, because the microphone hears a string late.
  - `reset(from = 0, to = Infinity)`: clears the grades and offsets of notes
    with `from <= time < to`, sets the wrong presses to 0.
  - `grade(noteId)`: `'perfect' | 'good' | 'miss' | null` (`null` for a
    passed note).
  - `isOpen(noteId)`: no grade and not passed. The guide uses it, so that
    a passed note leaves the guide at once.
  - `accuracyIn(from, to)`: the accuracy of the judged notes with
    `from <= time < to` (a section), `(perfect + 0.7 * good) / judged`, or
    `null` when no note of the range is judged. No wrong press in it (a
    wrong press has no section). Used by the advice of the run summary and
    the sheet of the radial lanes.
  - `stats()`: `{ perfect, good, miss, wrong, judged, total, accuracy,
    meanOffset }`.
    `accuracy = (perfect + 0.7 * good) / max(1, judged + wrong)`.
    `meanOffset` is the mean `offset` of the hit notes in seconds, `null`
    with no hit.

### `app/src/progress.js`

Progress object:

```js
{
  lessons: { [id]: { best, plays, last } }, // best: accuracy 0 to 1, last: 'YYYY-MM-DD'
  days: ['YYYY-MM-DD'],                           // days with practice
  time: { 'YYYY-MM-DD': seconds }                 // practice time per day
}
```

- `KEY = 'valiha.progress.v1'`.
- `loadProgress(storage)`: returns the saved object, or a new empty one.
  Never throws (bad JSON included). A missing or bad `time` gives `{}`. Old
  lesson entries with no `plays` or `last` stay as they are: read
  `plays ?? 0`. Objects saved before 2026-12-08 have an `xp` key and lesson
  `stars`: they load, the `xp` key is dropped, `stars` stays until the next
  `recordRun` of the lesson. The key does not change.
- `saveProgress(p, storage)`: never throws.
- `storageOK(storage)`: writes and removes `valiha.progress.v1.test`.
  Returns `true` or `false`, never throws.
- `recordRun(p, lessonId, stats, today, version = 1, count = 1)`: returns
  a new object. Keeps the best accuracy (`stats.accuracy`), adds 1 to
  `plays`, sets `last` to `today`, adds `today` to `days` once. The new
  entry is `{ best, plays, last }`. With `count` of 2 or more it also has
  `count` and `versions: { [version]: best of that version }`, and `best`
  changes only for the last version ("Complète").
- `recordOf(rec)`: the record on a label, `{ acc, version }` or `null`.
  `version` is `null` for `best`, else the name of the highest version with
  a record. `versionBest(rec, version, count)`: the record of one version
  (`best` with one layer).
- `practiceDay(p, today)`: returns a new object with `today` in `days` once
  (called on the first scored note of the day).
- `addPracticeTime(p, today, seconds)`: returns a new object with
  `time[today]` increased by `seconds`.
- `streak(days, today)`: number of consecutive days that end today, or end
  yesterday if today is not in `days`.
- `week(days, today)`: 7 entries Monday to Sunday of the week of `today`:
  `{ label, date, done, isToday }`, labels `L M M J V S D`.
- `firstToPlay(p, path)`: the lesson of the first slot of the "Séance du
  jour" in free play: the first lesson of `path` with no record of 90 % or
  more (`best < 0.9`), else the first lesson. All the lessons are open.
- `REPLAY_DAYS = 21`. `toReplay(rec, today)`: `true` when the entry
  `rec` (`p.lessons[id]`, or `undefined`) has `plays` of 1 or more and a
  `last` date `REPLAY_DAYS` days before `today` or earlier. It gives the
  tag "À rejouer" and the slot "À rejouer" of the "Séance du jour" (section
  "Path: the cabinet"). A reminder only: no points, no counter.

`today` is a local date string `YYYY-MM-DD`.

### `app/src/repertoire.js`

Pure, no DOM. The "Séance du jour" and the repertoire (section "Path: the
cabinet" and section "Repertoire").

- `norm(text)`: the text in lower case with no accents. The search and the
  typed letter of the list compare `norm` texts.
- `matches(item, query, chips)`: `true` when the item passes the search and
  the chips. The search looks in the title, the instruction, the source,
  the group and the artist. Chips: OR inside a family (status: "À rejouer", "À découvrir";
  key: "Do", "Sol"), AND between the families and with the search. No chip
  in a family: the family lets all the items pass.
- `session({ path, mine, progress, current, day })`: the slots of the
  "Séance du jour", `[{ id, kicker }]`, 3 at most, top to bottom (rules in
  section "Path: the cabinet").
- `keyName(tuning)`: "Do" for `valiha-16`, "Sol" for `valiha-16-sol`.
- `daysSince(last, day)`: the number of days from the date `last` to `day`.
- Tests: `test/repertoire.test.js` (the 4 slot rules, the chip families,
  the search with no accents).

### `app/src/settings.js`

- `SETTINGS_KEY = 'valiha.settings.v1'`.
- `DEFAULTS = { theme: 'system', labels: 'solfege', hands: 'default',
  volume: 0.8, metronomeVolume: 0.6, metronome: false, countIn: 1,
  effects: true, handGuide: true, handPictures: true, lyrics: true,
  latencyMs: 0, midiOctave: 0, trainer: false, micGain: 1,
  micLatencyMs: 0, fingering: 'courante', membraneGain: 1, arrival: 'in',
  focus: false, sound: 'standard', chordTolerance: 'mid', lang: 'auto',
  chromatic: false, recCount: false }`.

| Key | Valid values | Use |
|---|---|---|
| `theme` | `system`, `light`, `dark` | Colour theme |
| `labels` | `solfege`, `keys`, `hand`, `none` | Text on the falling notes: note name, computer key, hand (G or D), nothing |
| `hands` | `default`, `bleu-orange` | Hand colours: green and red, or blue and orange (colour-blind safe, AA contrast) |
| `volume` | number 0 to 1 | Volume of the valiha |
| `sound` | `standard`, `metal`, `bambou`, `doux` | "Son du valiha": the sound of the valiha (`SOUNDS` of `audio.js`). A bad value gives `standard` |
| `metronomeVolume` | number 0 to 1 | Volume of the metronome and count-in clicks |
| `metronome` | boolean | Metronome on or off (transport button, not in the dialog) |
| `countIn` | integer 0 to 2 | Bars of count-in before play: the least length of the lead-in, with clicks and beat numbers |
| `effects` | boolean | Hit effects |
| `handGuide` | boolean | Palms and finger markers on the ring ("Position des mains sur le cercle"), default true. Off: the class `no-hands` hides them; the sheet still names the finger |
| `handPictures` | boolean | Hand pictures in the bottom corners of the ring ("Illustration des mains"), default true. Off: the class `no-handpics` hides them |
| `lyrics` | boolean | "Paroles au-dessus de l'anneau" (2026-12-11), tab "Affichage", on one row with "Position des mains sur le cercle" (`.set-pair`, so that the tab keeps its height), and the check box of the tab "Paroles" of the sheet. Default true. On: the band of the lyrics over the ring, for a lesson with lyrics (section "Lyrics and song card") |
| `latencyMs` | integer -200 to 200 | Latency offset in ms |
| `midiOctave` | integer -2 to 2 | Octave shift of the MIDI keyboard |
| `trainer` | boolean | Tempo trainer: speed up after each good loop |
| `chordTolerance` | `none`, `mid`, `high` | "Accords en mode attente": "Toutes les notes", "2 notes sur 3" (default), "Une note suffit". The notes of a chord or strum, played together (`TOGETHER`), that let wait mode go on (`needed` of `score.js`). A bad value gives `mid` |
| `micGain` | number 0.5 to 4 | "Sensibilité" (50 % to 400 %): gain on the microphone samples before `hear.js` |
| `micLatencyMs` | integer -200 to 300 | "Décalage du micro": input latency of the microphone in ms, removed from the time of a string heard (wait mode off). Set by hand or by its "Calibrer" button |
| `fingering` | `courante`, `trois` | "Doigté": fingering method of the ring guide (`fingers.js`). "Méthode courante" or "Trois doigts" |
| `keyboard` | `valiha`, `strings` | "Clavier" (2026-12-12), tab Valiha, under "Doigté". Its explanation is the tooltip of the fieldset (no help line: the tab stays short, no scroll at 360 x 740). `valiha` ("Doigté valiha", default): one computer key per finger (section "Keyboard"). `strings` ("Toutes les cordes"): one key per string, the map of before. A change applies at once: keys, help and key letters on the hand pictures. A bad value gives `valiha` |
| `chromatic` | boolean | "Valiha chromatique" (2026-12-11), tab Valiha, under "Doigté", default false. Its tooltip: "Entre deux cordes voisines : la note qui manque, au lieu des deux cordes." (no help line: the tab stays short). On: a press in a pair zone of the ring plays the note between its two strings that the valiha has not (`semitoneBetween`), or nothing (a slide from the inside outwards still plays the two strings); the pair zones show also with a mouse, each with the name of its note. `applySettings` sets the root `data-chromatic` |
| `arrival` | `fall`, `out`, `in` | "Arrivée des notes", the eye button of the bottom bar and its menu (not in the dialog): the notes come on the ring from the centre or from outside, or fall on the sheet. Default `in` (since 2026-12-12, before `fall`). A bad value gives `in` |
| `focus` | `false`, `true`, `'full'` | "Mode focus", the header button (not in the dialog): `true` the valiha alone, `'full'` "focus total" (the valiha and the play controls only), default false. A saved `true` stays valid. A bad value gives `false` |
| `video` | object | The choices of the learner for the video of a take (dialog of the take, tabs "Contenu" and "Textes", 2026-12-11): only the keys that the learner set, each one valid: `names`, `centre`, `membrane`, `lights`, `guide`, `pics`, `duration`, `lyrics` (boolean), `arrival` (`out`, `in`, `none`), `theme` (`light`, `dark`), `format` (`square`, `vertical`), `place` (`under`, `top`, `bottom`), `lang` (`fr`, `en`), `by` (text, 60 characters at most). Default `{}`: each option follows the screen (`videoOptions`). Title and subtitle are not kept |
| `recCount` | boolean | "Décompte avant l'enregistrement" (2026-12-11), tab "Son et jeu", group "Jeu", next to "Accélérer à chaque boucle réussie" (two check boxes on one row, so that the tab keeps its height), default false. On: 3, 2, 1 before a take (section "Record what I play") |
| `membraneGain` | number 0.5 to 4 | "Sensibilité de la membrane" (50 % to 400 %): the app multiplies the strength of each bump by it (at most 1), and the weak level of `hear.js` is `WEAK / membraneGain` |

- `loadSettings(storage)`: a copy of `DEFAULTS` plus the saved keys that
  are valid. Numbers are clamped to their range, integers rounded. A bad
  value or an unknown key is ignored. Never throws.
- `saveSettings(s, storage)`: never throws.
- `applySettings(s, root = document.documentElement)`: `theme: 'system'`
  removes `data-theme`, else sets `data-theme="light|dark"`.
  `hands: 'default'` removes `data-hands`, else sets
  `data-hands="bleu-orange"`. `settings.css` maps `data-hands` to `--left`
  and `--right`. `arrival: 'fall'` removes `data-arrival`, else sets
  `data-arrival="out|in"`; `style.css` lays out the sheet and the ring of the
  radial lanes from it. `focus: true` sets `data-focus` (empty value),
  `focus: 'full'` sets `data-focus="full"`, `false` removes it. The inline script of `index.html` sets `data-arrival` and
  `data-focus` before the first paint.
- `openSettings(s, onChange = () => {}, sound = null, tuneWith = null, listenMic = null)`: opens the modal
  dialog "Réglages". Each change applies at once, is saved, then calls
  `onChange(next, key)`. `next` is a new object: the app keeps it.
  `sound` is the app audio object, used by "Calibrer". Keys stay inside the
  dialog (Space on a radio button does not start the lesson). No scroll in
  the dialog: the controls are in 4 tabs under the title (`role="tablist"`,
  roving `tabindex`, Left and Right in a loop, Home, End). All panels take
  the same grid cell (an inactive panel is `hidden` with `visibility:
  hidden`), so the dialog has the height of the tallest tab and does not
  jump. Width `min(560px, 100vw - 24px)`, one column, height at most
  `100dvh - 24px`. The last tab is saved in `valiha.settings.tab.v1`.
  - "Affichage": Langue (a select on the first line: "Langue du navigateur",
    "Français", "English"; a change saves the setting `lang` and reloads the
    page; "Rétablir les réglages par défaut" and its undo keep the language),
    Thème, Texte sur les notes, Position des mains sur le
    cercle and Paroles au-dessus de l'anneau (one row), Illustration des
    mains, Effets à l'impact, Sensibilité de la membrane with the help
    "Plus haut : la membrane monte pour des cordes plus douces.".
  - "Valiha": group "Mains" (Couleurs des mains, Doigté with the help
    "Courante : pouces en haut, un doigt par corde en bas. Trois doigts :
    pouce, index, majeur."), group "Accordage" (see `tuneWith`).
  - "Son et jeu": group "Son" ("Son du valiha": one choice per sound of
    `SOUNDS`, "Standard", "Cordes métal", "Cordes de bambou", "Doux", and the
    button "Écouter" on the line of the label, which plays do 4, mi 4,
    sol 4, do 5 with the chosen sound, also when the valiha sound is off;
    Volume de la valiha, Volume du métronome), group "Jeu" (Décompte avant
    de jouer and Accords en mode attente on one row, `.set-pair`, so that
    the tab fits at 360 x 740; Accélérer à chaque boucle réussie).
  - "Micro et MIDI": group "Toucher et clavier" (Décalage de latence with
    "Calibrer"; it moved here from "Jeu" on 2026-12-09 so that the tab
    "Son et jeu" keeps its height with no scroll), group "Micro"
    (Sensibilité, Décalage du micro with
    "Calibrer" and the help "Calibrez ou avancez si vos notes au micro sont
    notées en retard."), group
    "Clavier MIDI" (Décaler les notes du clavier).
  Footer: "Visite guidée" and "Raccourcis" (short labels on one row, so that
  the dialog does not scroll at 360 x 740; their tooltips "Revoir la visite
  guidée" and "Raccourcis clavier"), "Rétablir les réglages par défaut" (asks to confirm, then "Réglages par défaut
  rétablis." and "Annuler" for 6 s, on a bar that lies over the footer
  buttons: the footer keeps its size; the focus goes to "Annuler", then
  back to the reset button). The line of the group "Accordage" is one line:
  a long name is cut, the tooltip gives the full text.
- Fourth argument `tuneWith = null`: `{ tuning, open() }`. With it, the
  group "Accordage" shows "Standard" or "Personnalisé : n cordes changées"
  and the button "Accorder" (closes Réglages, then calls `open()` in the
  same click, so that the microphone starts in the user gesture). Without
  it, the group is hidden.
- Fifth argument `listenMic = null`: the `listen` function of
  `runCalibration`. The "Calibrer" button of "Décalage du micro" calls
  `runCalibration(sound, listenMic)` in its click (the microphone starts in
  the user gesture), and "Appliquer" sets `micLatencyMs` (clamped to -200
  to 300). Without it, this button is hidden.

### `app/src/fingers.js`

Pure, no DOM. Fingers: 1 pouce (P), 2 index (I), 3 majeur (M), 4
annulaire (A), 5 auriculaire (Au).

- `FINGERINGS = ['courante', 'trois']`, `FINGER_NAMES` (French names),
  `FINGER_LETTERS` (`P`, `I`, `M`, `A`, `Au`; English `T`, `I`, `M`, `R`,
  `Li`, through `t()`), index = finger - 1.
- Wanted finger of a string, from the strings of its hand from the top of
  the ring down (`|angle|`, then the index), whatever their pitch. The same
  rule holds for every valiha: other tunings, 8 to 24 strings, a
  transposition (2026-12-11; before, the zones came from the pitch, si 4).
  - `courante`: top half of the ring (`|angle| < 90`) the thumb. Bottom
    half (`|angle| >= 90`): index, majeur, annulaire, auriculaire from the
    equator down, then auriculaire for all the rest. On `valiha-16` the
    bottom half starts at si 4 (string 8, 90 degrees).
  - `trois`: index on the last 2 strings of the hand (the thumb cannot
    reach them), the thumb on all others.
- `ownFingers(tuning, method = 'courante')`: the wanted finger of each
  string alone, a `Map` string index to finger, both hands. With
  `courante` on `valiha-16`, each thumb owns the strings of the top half
  (4 on the left hand, 3 on the right hand); the right auriculaire owns 2.
  The finger keys use it (`stringsForFinger`).
- `fingersFor(strings, tuning, method = 'courante')`: `strings` are the
  string indices of one group, both hands mixed. Returns a `Map` string
  index to finger, computed per hand. One string gets its wanted finger.
  The strings of one hand together get strictly increasing fingers from the
  top down: forward `f[k] = max(want[k], f[k-1] + 1)`; when the last one is
  over the highest finger (5, or 3 for `trois`), it becomes the highest
  finger and a backward pass gives `f[k] = min(f[k], f[k+1] - 1)`. Strings
  over the number of fingers keep the highest finger. Examples on
  `valiha-16`: ré 4 + fa 4 gives P + I; la 5 + do 6 gives A + Au; with
  `trois`, the last 2 strings of a hand give I + M.

### `app/src/tour.js`

- `TOUR_KEY = 'valiha.tour.v2'` (value `'done'`). `v1` is not read: the
  tour changed, so each learner sees it once more.
- `setTourDemo(fn)`: `app.js` calls it once. The tour calls `fn` (the
  hand demo, `ring.demo()`) on the touch screen stop "Jouer au toucher".
- `tourSeen(storage)`: `true` when `'done'` is saved or the tour already
  ended in this page. With blocked storage it is `false` at each load.
- `startTour({ phone = false } = {}, storage)`: returns
  `Promise<boolean>`: `true` on "Terminer", `false` on "Passer", "Passer la
  visite" or Escape. It saves `'done'` in all cases and gives the focus back.
  A second call during the tour returns the same promise.
- Welcome dialog "Bienvenue" with "Commencer" and "Passer". Then one card
  per step, "1 sur 6", "Précédent", "Suivant" or "Terminer". Steps: the
  ring ("Les cordes"), the sheet of the lectern ("Les notes tombent sur la
  feuille du pupitre"), the eye button of the bottom bar
  ("Arrivée des notes", `#view`), wait mode ("Mode attente"), play ("Jouer"), the
  cabinet with the path ("Votre parcours", on a phone the "Parcours"
  button). On a touch screen (`(pointer: coarse)`) the first stop is
  "Jouer au toucher": "Touchez un point pour jouer sa corde. Touchez la
  zone claire entre deux points, ou glissez vers l'extérieur entre eux,
  pour jouer les deux cordes. Plusieurs doigts font un accord, un glissé
  le long du cercle gratte." The ring shows the hand demo (`ring.demo()`).
  A hidden target is skipped (the cabinet in focus mode on a computer). Step 2 follows the arrival of the
  notes (root `data-arrival`): in the radial modes it shows the ring, "Les
  notes arrivent sur le cercle", "Chaque note avance vers sa corde. Un
  cercle se referme sur la corde : jouez quand il la touche. Le centre du
  cercle montre la note à jouer, les suivantes, le jugement et la série."

### `app/src/tap.js`

"Taper le tempo". Pure, no DOM.

- `tapBpm(times)`: `times` in ms, increasing. The last 8 taps; the
  intervals from 250 to 2000 ms; `60000 / median interval`. `null` with
  fewer than 2 taps or no interval kept.
- `createTapDetector({ sampleRate })` returns `{ push(samples, firstIndex) }`:
  the sample indexes of the attacks (claps, plucks, any short sound) in a
  block of any size. Frames of 256 samples of the first difference of the
  samples (a simple high-pass: an attack has more high frequencies than the
  hum and the ringing strings). An attack: frame RMS over 6 times the noise
  floor (lowest frame RMS of the last second, at least 1e-4), over 0.002,
  over 2 times the frame two frames before; at most one attack in 150 ms.
  The low-cost microphone recording gives 15 attacks for 16 plucks.

### `app/src/calibrate.js`

- `medianOffset(clickTimes, pressTimes)`: pure. Each press goes to the
  nearest click. A press more than 300 ms from every click is ignored.
  Fewer than 6 presses give `null`. Else the median of `press - click`, in
  ms, rounded to 10.
- `audioTime(audioNow, perfNow, perfMs)`: pure. The time of a past event
  (`performance.now()` ms) on the audio clock, in seconds. A future event
  counts as now.
- `runCalibration(audio, listen = null)`: opens the modal dialog "Calibrer
  la latence". 4 lead clicks, then 8 measured clicks at 90 bpm on the
  audio clock. The learner taps the "Toucher" area or presses Space on each
  click. Result: "Décalage mesuré : +60 ms" with "Appliquer",
  "Recommencer", "Annuler". Too few presses: "Pas assez de frappes.
  Recommencez.". Returns `Promise<number | null>`: the offset in ms on
  "Appliquer", else `null`.
- With `listen` (microphone calibration): title "Calibrer le micro", text
  "Pincez une corde du valiha à chaque clic.", no "Toucher" area, Space
  does not count. `listen(onAttack)` starts the microphone and returns a
  promise of a stop function. The status shows "Démarrage du micro." and
  the clicks start when the promise resolves (the browser can ask for the
  microphone first). `onAttack(perfMs)` gets the `performance.now()` of the
  attack of each string heard; `audioTime` puts it on the audio clock. The
  result is the same median: it includes the input latency of the
  microphone. A rejection shows its message, with "Annuler". The dialog
  calls the stop function when it closes.

### `app/src/pitch.js`

Pure. Pitch detection for the microphone of the tuner screen.

- `freqToPitch(f)` returns `69 + 12 * log2(f / 440)`.
- `detectPitch(samples, sampleRate)`: YIN on one window (any length; the
  tuner gives the 4096 samples of `mic.read`). Cumulative mean normalized
  difference, threshold 0.15, parabolic interpolation, range 150 to
  1400 Hz. Returns `{ freq, clarity }` (clarity 0 to 1), or `null` for
  silence (RMS under 0.003) or no clear period.
- `nearestOctave(p, ref)`: the pitch `p`, `p - 12` or `p + 12` that is
  nearest to `ref`. The microphone often hears an octave too high or too low.
- `createStable(ms = 200, tol = 0.1)` returns `{ push(pitch, time) }`.
  `push` returns the mean pitch when all pitches stay within `tol`
  semitones of the first one for `ms` milliseconds, else `null`.
  `push(null)` starts again.

### `app/src/instruments.js`

- `INSTRUMENTS_KEY = 'valiha.instruments.v1'`, `OLD_KEY =
  'valiha.tuning.v1'`, `NAME_MAX = 40`.
- `loadInstruments(storage)` returns `{ current, list, way }`. Never throws.
  Strict check: an instrument with a bad id, name, number of strings, pitch
  or hand is dropped, and so is a second instrument with the same id. A
  missing predefined valiha (`presets()`) is added at the end of the list,
  so an empty list gives "Valiha en Do" then "Valiha en Sol". A valiha
  `valiha-16` named "Valiha 16 cordes" (the old default name) becomes
  "Valiha en Do". A `current` that is not in the list gives the first one.
  A bad `way` gives `'follow'`. No storage or bad JSON give the predefined
  valihas.
- `presets()`: the predefined valihas, `[{ id: 'valiha-16', name: 'Valiha
  en Do', strings: defaultStrings(16) }, { id: 'valiha-16-sol', name:
  'Valiha en Sol', strings: defaultStrings(16, 'sol') }]` (from `KEYS`).
  `isPreset(id)`: `true` for these two ids. `standardInstrument()`:
  `presets()[0]`.
- Migration: when `INSTRUMENTS_KEY` is missing and `OLD_KEY` exists, the
  old pitches become "Mon valiha" (16 strings, hands of `valiha-16`, a bad
  pitch or a pitch more than 12 semitones from the standard one gives the
  standard one) and `way` stays, then the predefined valihas. An old value
  with no 16 pitches gives the predefined valihas. The app writes the new key and removes the old one.
- `saveInstruments(state, storage)`: never throws.
- `makeInstrument(name, n, from = null)`: a new instrument with a new id,
  the name trimmed, `defaultStrings(n)`, or the first n strings of `from`
  completed with `defaultStrings(n)`.
- `copyName(name)`: `"<name> (copie)"`, 40 characters at most.
- `newId()`, `standardInstrument()`, `cleanInstrument(x)` (a valid copy or
  `null`).

### `app/src/retune.js`

The tuner screen. The app owns and saves the valihas.

- `openTuner(instrument, way, sound, hooks)`: fills the tuner panel with
  the strings of `instrument` and starts the microphone. Call it in a user
  gesture. `sound` is the app audio object. `hooks`: `change(instrument)`
  (the instrument with its new strings, after each change), `way(w)` (the
  learner chose a way), `mark(i)` (current string on the ring, `-1` for
  none), `light(i)` (string `i` plays), `close()` (the learner leaves).
  Pitches are rounded to whole cents.
- `setTunerInstrument(instrument)`: the open tuner shows another valiha
  (strings, pills, the first string in pitch order current, none set). Does
  nothing when the tuner is closed.
- `pickString(i)`: a string played on the ring, a computer key or MIDI
  while the tuner is open. It becomes the current string and plays.
- `closeTuner()`: stops the microphone (`close()` of `mic.js`), then calls
  `hooks.mark(-1)` and `hooks.close()`.
- `hooks.micPlay()`: "Essayer au micro" closes the tuner, then calls it in the
  same click, so that "Jouer au micro" starts in the user gesture.
- `shiftWhy(instrument, d)`: why all the strings of `instrument` cannot
  move by `d` semitones (the limit text of the first string out of 24 to
  108), or `''` when they can. The strings move together, so there is no
  limit from the standard pitch. Used by "Tout décaler" and by "Transposer"
  and "Octave" of the header menu.
- `expectedPitch(i, ref, heard)` (pure): the pitch that the microphone should
  hear for string `i` in the `follow` way, and the tolerance:
  `{ pitch, tol }`. `ref`: the reference pitch of each string. `heard`: a
  `Map` string -> pitch of the strings set with the microphone in this
  tuning session (a new valiha or a new screen starts empty). With no other
  string in `heard` (string `i` itself is left out): `{ pitch: ref[i], tol: 6 }`.
  Else the median of `heard pitch - ref` over the other strings is the
  offset of the valiha: `{ pitch: ref[i] + median, tol: 0.8 }`.

### `app/src/mic.js`

Shared microphone input (tuner screen and "Jouer au micro").

- `openMic({ onSamples } = {})` returns a promise of `{ ctx, analyser,
  sampleRate, read(buf), close() }`. Call it in a user gesture: the
  `AudioContext` starts before `getUserMedia`, in the gesture. Constraints:
  `echoCancellation`, `noiseSuppression` and `autoGainControl` are `false`.
  A high-pass filter at 80 Hz comes first: the hum of a low-cost microphone
  hides the period of the string from the tuner (10 to 18 notes of 32 found
  in the test recording). `analyser.fftSize` is 4096. `read(buf)` fills a `Float32Array` of 4096
  samples (`getFloatTimeDomainData`). `close()` stops the tracks and closes
  the context.
- `onSamples(block, first)` (optional): the continuous stream. The
  AudioWorklet `mic-worklet.js` (processor `mic-blocks`, no output, one
  channel: a stereo microphone is mixed down) collects the render quanta of
  128 samples into `Float32Array` blocks of 1024 samples, with no gap and no
  overlap, and posts each block (transferred) with `first`, the index of
  its first sample in the stream of the context (`currentFrame`). So
  `first / sampleRate` is a time on the audio clock of `ctx`. The block
  belongs to the caller. Reason: `getFloatTimeDomainData` gives windows
  that overlap or leave gaps, and `hear.js` needs each sample once.
- On failure the promise rejects with an `Error` whose `message` is a
  short French text: access refused (`NotAllowedError`, `SecurityError`),
  no microphone (`NotFoundError`), page not secure (no
  `navigator.mediaDevices`: "Le micro demande une adresse https ou
  localhost."), no AudioWorklet with `onSamples` ("Ce navigateur ne permet
  pas de jouer au micro. Utilisez un navigateur récent."), or any other
  error.
- `micProblem(samples = false)`: the message above for a page that is not
  secure, or (with `samples`) a browser with no `AudioWorkletNode`, else
  `''`. The app uses it to make "Jouer au micro" inactive.
- `micPerf(index, sampleRate, clock)` (pure): `performance.now()` in ms of
  sample `index` of the stream. `clock: { audio, perf }` is a time of the
  audio clock of the microphone (s) and the `performance.now()` of the same
  instant: `clock.perf + (index / sampleRate - clock.audio) * 1000`.
- `attackSongTime(index, sampleRate, clock, frame, rate, latencyMs)`
  (pure): the song time of an attack. `frame: { perf, song }` is the song
  time of the last frame and its `performance.now()`. `rate` is song
  seconds per second (`bpm / base bpm`, 0 when paused). Result:
  `frame.song + (micPerf(...) - latencyMs - frame.perf) / 1000 * rate`.
- `encodeWav(samples, sampleRate)` (pure): an `ArrayBuffer` with a mono
  16-bit PCM WAV file (44-byte header). Samples are clipped to -1..1 and
  scaled by 32767. An `Int16Array` goes in as it is.

### `app/src/hear.js`

Pure: no browser API, no training. It hears the strings of a real valiha in
the microphone stream.

```js
import { createHearing } from './hear.js';
const h = createHearing({ sampleRate, pitches, window = 4096, hop = 512, weak = WEAK });
h.push(samples)   // Float32Array of any size -> [{ string, time, strength }]
h.expect(strings) // indices of the strings that the app waits for, [] for none
h.reset()
```

- `pitches[i]`: the pitch of string `i` (MIDI with a fraction,
  `tuning.strings.map((s) => s.pitch)`). The app makes a new hearing when
  the valiha or its tuning changes.
- `time`: seconds from the first sample pushed, the instant of the attack
  (error at most half a hop, 6 ms). `strength`: `min(1, level / LOUD)`.
- Weak events (`weak: true`): a string heard under the level of its kind,
  with a salience of `weak` (default `WEAK`, 50, exported) times the noise
  floor or more. The app passes `WEAK / membraneGain` and makes a new
  hearing when `membraneGain` changes. Under NOISE (20) times the noise floor
  no string is heard, so a `weak` under 20 acts as 20. The app shows
  them on the membrane only; the score never takes them. 2 in 13 s of
  handling noise of the test recording; synthetic plucks 4 dB over the
  noise: 5 of 6.
- Latency: an event comes about 140 ms after the attack (half window, RISE,
  HOLD, hop grid). `time` stays the attack.
- `expect(strings)`: these strings need less level (EXPECTED instead of
  UNEXPECTED), less evidence over a lower string (SMOOTH_EXPECTED) and
  their peaks can be farther from the pitch (TOLERANCE_EXPECTED, but at
  most NEIGHBOUR times the interval to the nearest other string: else ré 4
  + fa 4 is taken for mi 4): a real string is sharp at the attack, then
  drifts. In a chord, an expected string needs only RELATIVE_EXPECTED of
  the largest salience: one string is often much softer.
- Free play (no string expected): a string is also reported under
  UNEXPECTED when its salience is CLEAR times the noise floor. This is the
  normalization for a low-cost microphone: the noise floor, not a fixed
  level, sets the threshold.
- `reset()`: forgets the onsets in progress, the events not yet given and
  the flux history. The samples stay (a sound that still rings is not a new
  onset). The time goes on.
- `window` must be a power of 2 and a multiple of `hop`.
- Method: onsets by positive spectral flux of log amplitudes in a short
  window (1024 samples) over a moving median plus a margin; at each onset,
  the rise of the amplitude at harmonics 1 to 4 of each string between a
  frame 17 ms before and a frame 17 ms after the attack; from the lowest
  string up, a heard string explains a part of all its harmonics in the band
  (octave guard); at a harmonic of a lower heard string, a string that is not
  expected keeps at most `SMOOTH` times its own part at its harmonics m - 2
  to m + 2 (twelfth guard: one very strong harmonic 3 of mi 4 is not a si 5);
  a string found at two onsets less than 60 ms apart is kept once.
- Main constants (each one is commented in the file): `TOLERANCE` 30 cents,
  `TOLERANCE_EXPECTED` 60 cents, `NEIGHBOUR` 0.45 (45 cents next to a
  semitone), `RELATIVE_EXPECTED` 0.2, `CLEAR` 300,
  `FLUX_MARGIN` 0.15, `MIN_GAP` 0.04 s, `HOLD` 0.06 s, `RISE` 0.017 s,
  `SPREAD` 0.2, `SMOOTH` 3, `SMOOTH_EXPECTED` 0.3, `RELATIVE` 0.35,
  `EXPECTED` 0.002 (-54 dB), `UNEXPECTED` 0.02 (-34 dB), `NOISE` 20,
  `LOUD` 0.1 (-20 dB).
- Real recording (`test/fixtures/valiha-scale-lowcost-mic.wav`, strings 1
  to 16 through a low-cost microphone, plucks at -45 to -25 dB, noise at
  -45 dB): wait mode 16 of 16 with the app tuning from 20 cents flat to 20
  cents sharp, free play 16 of 16 with no string too many. Chords mixed
  from its plucks (strings i - 1 and i + 1): both strings in 12 of 14 when
  expected; string i expected is never reported.
- Limits (tests of lots E1 and G, three synthetic sounds only):
  - A chord of an octave or a twelfth that is not expected (sol 3 + sol 4,
    mi 4 + si 5) loses the high string (octave 0/80, twelfth 0/90).
    Expected, it is found (octave 72/80, twelfth 90/90).
  - Free play with the app tuning 25 cents or more from the valiha gives
    wrong strings: tune the app first (screen "Accorder").
  - A chord that is not expected (free play) loses its softer string in
    half of the real chords: a chord lesson must expect its chords.
  - `reset()` does not remove an attack that comes after the call: the app
    also ignores the strings heard just after its own sounds.
  - Not yet checked on a real valiha (inharmonicity, tube resonance, finger
    attack). `?debug` records the microphone for a real test.

### `app/src/audio.js`

`createAudio()` returns:

- `on`: `false` mutes the valiha. The metronome still clicks.
- `volume`: 0 to 1, default 0.8, clamped. Gain of the master node.
- `metronomeVolume`: 0 to 1, default 0.6.
- `sound`: the id of the sound of the valiha, an id of `SOUNDS`, default
  `'standard'`. An unknown id gives `'standard'`. A new sound clears the
  buffers (they build again at the next pluck) and sets the body filter.
  `app.js` sets it from the setting `sound` in `useSettings`.
- `unlock(pitches = [])`: call on a user gesture. Creates
  `AudioContext({ latencyHint: 'interactive' })`, the master gain and the
  body filter of the tube (`sound.body`; "Standard": peaking, 800 Hz, Q 1,
  +4 dB), then builds one Karplus-Strong buffer per whole MIDI note
  (`Math.round(pitch)`), `sound.seconds` long.
- `SOUNDS` (exported): the 4 sounds, all synthesized (no recorded sample):
  `{ id, name, colour, loss, seconds, fade, body: { type, frequency, Q,
  gain } }`.

  | id | name | colour | loss | seconds | fade | body |
  |---|---|---|---|---|---|---|
  | `standard` | Standard | 0.6 | 0.4975 | 1.8 | 0 | peaking 800 Hz, Q 1, +4 dB |
  | `metal` | Cordes métal | 0.15 | 0.4991 | 3 | 0.8 | peaking 3200 Hz, Q 0.9, +5 dB |
  | `bambou` | Cordes de bambou | 0.75 | 0.4935 | 1 | 0.2 | peaking 380 Hz, Q 1.6, +9 dB |
  | `doux` | Doux | 0.88 | 0.4965 | 1.8 | 0.4 | lowpass 1600 Hz, Q 0.6 |

  "Cordes métal": the modern valiha with brake cable strings, a bright
  attack and a long ring. "Cordes de bambou": the traditional strings cut
  from the skin of the tube, darker, short, with a strong low body.
  "Doux": soft and round, for the night. `soundOf(id)`: the sound, or
  `SOUNDS[0]` for an unknown id.
- `pluckSamples(midi, sampleRate, length, random = Math.random, options)`
  (exported, pure): the Karplus-Strong samples of one whole MIDI note.
  `options`: `{ colour = 0.6, loss = 0.4975, fade = 0 }` (a sound of
  `SOUNDS`). `colour`: the one-pole filter of the noise burst, 0 bright,
  near 1 dark; the burst keeps the level of "Standard" for every colour.
  `loss`: the gain of the loop per period (0.5 keeps all). `fade`: seconds
  of half a cosine to silence at the end of the buffer, so that it ends
  with no click. No options is "Standard", byte for byte the sound of
  before. The test sounds of `hear.js` use it.
- `pluck(pitch, velocity = 100, when = 0)`: `pitch` is a MIDI number, a
  fraction gives the cents. `when`: audio time, 0 is now. The buffer of `Math.round(pitch)` plays at
  `playbackRate(pitch, sampleRate)`. Gain `0.15 + 0.55 * velocity / 127`.
  Touch and computer keys use 100. The app plays `tuning.strings[i].pitch`
  for each string (press, listen mode, step, preview).

The module also exports `playbackRate(pitch, sampleRate)` (pure). The loop
of a Karplus-Strong buffer has `N = Math.round(sampleRate / f)` samples plus
half a sample of the averaging filter, so its real frequency is
`sampleRate / (N + 0.5)`. The rate is `f_target / f_real`: the error is
under 1 cent for all pitches. Before, do 6 sounded 15 to 24 cents low.
- `sampleRate`: the sample rate of the context, 0 before `unlock`.
- `capture(onBlock)`: call after `unlock`. Sends the sound of the valiha (the
  output of the body filter, not the metronome) to `onBlock(block, first)`
  in `Float32Array` blocks of 1024 samples with no gap (the processor
  `mic-blocks` of `mic-worklet.js`; a silent `ConstantSourceNode` keeps its
  input alive when no string sounds). `first / sampleRate` is a time of
  `now`. Resolves with `stop()`; rejects with no AudioWorklet.
- `click(accent = false, when = 0)`: one metronome click, 1400 Hz (accent)
  or 1000 Hz, 50 ms. `when` is an audio time, 0 is now. It does not go
  through the valiha volume. Returns the `OscillatorNode` (call
  `disconnect()` to cancel a planned click), or `null` with no audio context
  or a metronome volume of 0.
- `now`: audio clock in seconds, 0 before `unlock`.
- `latency`: output latency of the audio device in seconds
  (`outputLatency`, else `baseLatency`, else 0).

### `app/src/input.js`

- `keyMap(tuning)`, `printedKeys(codes)`, `isTextField(el)`: computer keys
  (Screen, below). `keyMap` gives a key to the 8 lowest strings of each
  hand at most; the other strings have no key.
- `FINGER_KEYS`, `fingerKeys()`, `stringsForFinger(h, f, targets, map,
  tuning, method, last)` (pure): the keys of the setting `keyboard:
  'valiha'` (section "Keyboard"). `FINGER_KEYS` is `{ left, right }`, the
  codes of fingers 1 to 5. `fingerKeys()` gives a `Map` code to `{ hand,
  finger }`. `stringsForFinger` gives the strings that the key of finger
  `f` of hand `h` plays: the targets of hand `h` whose finger in `map`
  (`guideFingers`) is `f`; else, of the strings of hand `h` whose finger
  alone (`ownFingers` of `fingers.js`) is `f`, the nearest one (by
  `|angle|`) to `last`, or the top one when `last` is not a string of hand
  `h`; else `[]`.
- `zoneAt(tuning, x, y, pairs)`: pure. The zone at point (x, y) in viewBox
  units: a string index, a pair `[i, j]` or `null`. r is the distance to
  the centre (300, 300); out of 178 to 300 it is `null`. i is the nearest
  string by angle, j its neighbour on the circle on the other side of the
  point (the last and the first strings are neighbours too). f = angle to i
  / angle from i to j. f <= 0.3: string i, on the whole radius range. Else,
  with `pairs` and r >= 228: `[i, j]`. Else `null` (the gap between two
  strings).
- `entered(prev, zone)`: pure. The strings to play when a pressed pointer
  moves from zone `prev` into a new zone: a string always; a pair only when
  `prev` is `null`. So a slide along the outside of the ring (a strum)
  plays the strings it crosses and the pair zones stay silent.
- `bindPointer(svg, tuning, onString, { pairs, onPair })`: touch and mouse on the
  ring. `tuning` is a getter. The client point goes to viewBox units with
  `svg.getScreenCTM().inverse()`, then `zoneAt` gives the zone.
  `pairs` is `true` on a touch screen (`(pointer: coarse)`) or with the
  setting `chromatic`, out of the tuner screen. `pointerdown` plays the
  zone at once: a string, or the two strings of a pair together (a chord).
  With `onPair(i, j)` a press right in a pair zone (`pointerdown`) calls
  it in place of the two strings: the app plays the two strings, or with
  `chromatic` the note of `semitoneBetween` (sound only: no string
  lights, no score). A slide that enters a pair zone always plays its two
  strings, also with `chromatic` (a strum from the inside outwards). A pressed pointer that slides plays
  `entered(prev, zone)` at each zone change: a slide from inside the ring
  to the outside plays the string it passes over, or both strings when it
  passes between them. No repeat while the pointer stays in a zone, a
  zone that it leaves and enters again plays again. Each pointer has its own state (a `Map` by `pointerId`), so
  several fingers play a chord. `pointerup`, `pointercancel` and
  `lostpointercapture` end the gesture. The ring has `touch-action: none`
  (no scroll, no pinch zoom that cancels a second finger) and no context
  menu on a long press.
- `bindKeys(codes, onString, onSpace)`: string keys and Space. Keys are
  ignored in a text field, with Ctrl, Meta or Alt, and when a modal dialog
  is open. Each key down plays its string, so several keys down together
  play a chord. The key repeat (`event.repeat`) does not play.
- `createMidi(tuning, onString, onState, { octave = () => 0, onOff = () => {} } = {})`:
  Web MIDI. Access is asked only on `connect()`.
  - A note-off (`0x80`, or `0x90` with velocity 0) of a key with a string
    gives `onOff(i)`. The learner app does not use it; the studio sets the
    length of a note of a take with it (`docs/studio.md`, "MIDI keyboard").
  - A note-on with velocity > 0 maps note `n + 12 * octave()` to
    `stringForMidi`. `octave` is read at each note, so a settings change
    applies at once.
  - `onString(i, velocity)`, velocity 1 to 127.
  - `onState(state, names)`: `'unsupported' | 'idle' | 'denied' | 'none' |
    'connected'`. `names` lists the connected devices.
  - Each note-on plays its string, so a chord on the MIDI keyboard plays
    all its strings.
  - `onState('outside')` is an event, not a state: 5 notes in a row with no
    string. The device stays connected and the count starts again.

### `app/src/ring.js` and `app/src/lanes.js`

- Both take a tuning of 8 to 24 strings. The app makes them again when the
  valiha changes. `lanes.js` keeps one size watcher per canvas.
- `createRing(svg, tuning, sheet, lang = lang of i18n.js, now =
  performance.now)` (`lang`: the language of the note names on the ring, for
  the video of a take; `now`: the clock in ms that groups the strings struck
  together, the video of a take gives the time of the take) returns `{ guide(group, targets, strum, method),
  light(i, grade), wrong(i), mark(i) }`. `sheet: { name: [element], hand:
  [element] }` are the HTML elements of the next string: on the sheet
  (`#nextname`, `#nexthand`) and at the centre of the ring (`#hudname`,
  `#hudhand`). `guide` writes the same content in each. A name is a `span`
  per string with `--c`, the colour of its note: a dot, the name, the
  octave. `strum: true` when the group is a strum. `guide` returns false
  when the group, the targets, the strum and the method did not change.
  `method`: the fingering method (`settings.fingering`, default
  `'courante'`). The guide calls `fingersFor` on the targets of both hands.
  `mark(i)`: string `i` is the current string of the tuner screen (class
  `cur`, a still ring; `-1` for none).
  `demo()`: the hand demo of the guided tour on a touch screen. A drawn
  hand (an SVG path, Web Animations, no library) loops: a tap on a string
  point, a tap on a pair zone, a slide from the centre outwards between two
  strings. The strings it plays light, with no sound. With
  `prefers-reduced-motion` the hand stands still on a pair zone.
  `grade: 'perfect'` gives a larger glow in the bamboo colour.
  `light` and `wrong` also flash the finger of the string on its hand
  picture, and `guide` shows the fingers to play on the hand pictures
  (`hands.js`): only the fingers of the group to play now, so a hand whose
  next note comes later shows no finger. `pulse(i, h)`: the note name of
  string i inside the ring grows (up to 1.6 times), moves 9 units at most
  towards its string and takes the colour of its note, then comes back in
  0.5 s (Web Animations); `h` is the membrane height (`lift`), so the pulse
  follows the volume. The app calls it with the membrane (`bump`), never
  with reduced motion or with effects off. `finger(i)` flashes only the
  finger: the app calls it for a weak string on the microphone (shown on
  the membrane, not scored), so the finger and the membrane always go
  together. With no `method`, `guide` keeps the last method (the tuner
  screen calls `guide([], { left: [], right: [] })`).
- Canvas colours `C`: `surface`, `surface-2`, `line`, `fg`, `muted`, `bamboo`,
  `left`, `right`, `tube`, `glow`, `blade` and `note-do` to `note-fa`. The
  learner app reads them on the sheet (paper tokens, the same in both
  themes), the studio on the root. Notes, their glow ripples, grains and the
  flash at the bridge take the colour of their note (`noteToken`,
  `membrane.js`); the hit glow is `glow`, a string is `blade`, a column has
  a light tint of its hand colour.
- `createLanes(canvas, tuning, C, reduce)` returns `{ light(i, bad),
  spark(i, grade, noteId), draw(t, notes, gradeOf, now, opts) }`. `opts` is
  optional: `{ grid: { beat, perBar }, waiting: Set(noteId), labels,
  keyOf(i), effects }`. The studio calls `draw` with 4 arguments.
- Ghost notes (lanes, overview and radial lanes): a note with `ghost: true`
  (set by the caller, `GHOST = 0.3` exported). It has the colour of its
  note at alpha 0.3, no link, no outline, no effect, no "miss" look, and
  `gradeOf` is not called for it. At its time it stays on the bridge and
  fades in 0.15 song seconds, as a hit note (it goes at once with reduced
  motion or effects off). The studio uses the same contract.
- `createOverview(canvas, tuning, C)` returns `{ draw(t, lesson, range,
  gradeOf), timeAt(clientX, duration) }`. A ghost note of `lesson.notes`
  is at alpha 0.15.
- `FALL = 2.6`: the song seconds from the top of the lanes to the bridge.
  The radial lanes use the same lead time.

### `app/src/radial.js`

The radial lanes of the arrival modes "De l'extérieur" and "De
l'intérieur".

- `createRadial(canvas, svg, tuning, C, reduce, size = 0)` returns `{ draw(t, notes,
  gradeOf, now, opts), milestone(n, now) }`. `canvas` is `#radial`, `svg` is the ring. With
  `size` (px) the canvas gets this fixed size and no size watcher (the video
  of a take).
  `C`: the tokens of the ring (`lane`, `fg`, `note-do` to `note-fa`), read
  on `.tube`, so light or dark with the theme. `reduce`: reduced motion.
- `opts`: `{ mode: 'out' | 'in', waiting: Set(noteId), beat, effects, gradeAt }`.
  `gradeAt(noteId)`: the time (`now` clock) of the grade of a note, for the
  start of its effect; without it, the first frame that shows the grade.
- One size watcher per canvas. The canvas is centred on the ring, 700
  viewBox units wide (the lanes go out to 340), at the scale of the svg
  (`preserveAspectRatio` meet), with no pointer events. The watcher also
  writes the centre of the ring and the size of one unit on `.tube`
  (`--cx`, `--cy`, `--u`) for the count-in and the indicators at the
  centre (`.ringcount`, `.ringhud`).
- Geometry in viewBox units: string points at radius 216 (radius 8, 12
  on a touch screen; the ring of `mark` and the pulse 9, 13 on a touch
  screen). Pair zones (touch screen only, not in the tuner screen): radius
  228 to 288. Lane
  `out`: from 224 (the edge of the point) to 340. Lane `in`: from 94 (the
  edge of the centre disc) to 208. A lane is a line of about 0.8 px in
  `--lane`, with a radial fade to the far end.
- A note: a line 14 units long and 6 wide, round ends, in the colour of its
  note. Its head is at the edge of the string point at `dt = 0` and
  `FALL` song seconds away at the far end, a linear move as in the lanes.
  A waited note has an outline in `--fg`. A hit note stays on the point and
  fades in 0.15 s (not with reduced motion or effects off: it goes at
  once). A note that is not hit waits on the point and fades in 0.35 song
  seconds; a missed note is at 25 %. In the mode `in` a note is lighter
  (down to 45 %) while it crosses the note names (radius 156).
- The lanes of a hand with no unjudged note in the next 2 beats are at
  30 %; the change eases in about 0.2 s (at once with reduced motion).
  Ghost notes do not count.
- Live and queued notes: `liveNotes(notes, t, gradeOf, S)` (pure) gives
  the ids of the live notes. Per hand (`S[note.string].hand`): the first
  note that is not a ghost and not graded, at most 0.35 song seconds late,
  and the notes of the same hand at most `CHORD` (`score.js`, 0.03 s) after
  it. A waited note is always live. A live note has its trail, its target
  circle and its approach circle. The other notes that are not graded are
  queued: 0.7 times the size, 0.45 times the alpha, no trail, no circle.
  The change eases over 0.15 s of the frame clock (at once with reduced
  motion).
- Target circle: a thin circle (line 1.2 units, alpha 0.55, colour of the
  note) of radius `TARGET` (14 units) on the string point of each live
  note. The approach circle closes from 34 units to `TARGET` at `dt = 0`
  in one beat (at most `FALL`). A late or waited note keeps its circle
  closed on the target; it fades in 0.35 song seconds.
- Trail: 0.4 to 0.7 times `FALL` long, and at most 0.7 times the time gap
  to the next note (not a ghost) on the same string. Two notes on one lane
  are two comets with a clear gap.
- Hit effect (effects on): a flash, a shock wave, the approach circle that
  stays closed on the target and fades, and small electric bolts. Perfect:
  0.45 s, flash 2.5, 5 bolts. Good: 0.3 s, flash 2, 3 bolts. The bolts go
  away from the lanes: to the centre in `out`, to the outside in `in`. Short
  form when a note (not a ghost, not in the chord of the hit note) comes
  less than 0.45 song seconds after it on the same string or a neighbour
  string (the strings just before and after in angle order): half the
  time, half the flash, half the bolts (rounded up). A miss breaks the
  circle in 6 arcs and gives grey smoke that goes away from the lanes too.
- `milestone(n, now)`: a milestone of the series, `n` is 10, 25, 50, 100,
  then each 100, `now` the frame clock. `draw` shows a storm of 0.9 s: a
  ring of light grows from the string points to the outside of the ring,
  and small electric bolts jump between neighbour string points all around
  the ring, in the colours of the strings. More bolts and a wider ring for
  a larger `n`. Nothing with reduced motion or with the effects off.
  `app.js` calls it from `judge()` when the series crosses a milestone.
- `isMilestone(before, after)` (pure): the milestone that the series
  crosses from `before` to `after` (10, 25, 50, 100, 200, ...), else 0.
- A ghost note (`ghost: true`, see `lanes.js`): an orb at alpha 0.3 with
  no glow, no trail, no approach circle and no hit or miss effect. It
  fades on the string point as a hit note.
- `bolt(ctx, u, x, y, dir, ra, rb, segs, seed, colour)`: one small electric
  bolt from (x, y) px in direction `dir` (radians, 0 is up, clockwise), from
  `ra` to `rb` units of `u` px, in `segs` segments, with a glow of 6 units in
  its colour. The sparks of a hit on a string point use it.
- The hit animation of a syllable of the lyrics (the band over the ring and
  the video of a take, section "Lyrics and song card"):
  - `zapAt(age, seed)`: pure. `age`: seconds since the start of the
    animation. Returns `{ scale, glow, jolt, spark }`. `scale`: 1 up to
    `ZAP_TOP` (1.35) in `ZAP_PEAK` (0.08 s), then back to `ZAP_REST` (1)
    at `ZAP` (0.48 s), then `ZAP_REST`. `glow`: 0 to 1 at the peak, then 0
    at `ZAP`. `jolt`: `[dx, dy]`, each -1, 0 or 1, new 16 times per second
    during `SPARK` (0.25 s), then `[0, 0]`; the same for the same age and
    seed. `spark`: 0 to 1 during `SPARK`, then -1.
  - `sparks(ctx, x, y, w, h, colour, q, seed, dark)`: 3 to 5 bolts (`seed`)
    jump out of the box of the syllable (centre x, y, size w x h px) and
    fade, `q` = `spark`. Each bolt: a line in the colour of the note (a
    `#rrggbb`) with a white core over it. `dark`: the bolts add their
    light. The seed of a syllable is `line * 101 + syllable`, on the screen
    and in the video.

### `app/src/hands.js`

Two hand pictures in the bottom corners of the ring: the left hand on the
left, the right hand on the right. They replace the old text legend.

- `guideFingers(targets, tuning, method = 'courante')` (pure): `targets`
  as in `ring.guide`. Returns `{ map, left, right }`: `map` is
  `fingersFor` of the targets of both hands (string index to finger, the
  same fingers as the ring markers), `left` and `right` are the fingers to
  play of each hand, in the order of the targets. A hand with no target
  has no finger to play (its ring markers stay, its picture shows none).
  A hand with more than 3 targets shows all their fingers (the ring shows
  3 markers).
- `strike(groups, i, hand, t)` (pure): the strings of one hand struck
  together. `groups` is `{ left, right }`, the last group `{ t, list }` of
  each hand (`t`: time of its first string, in seconds). String `i` joins
  the group of its hand when `t` is at most `CHORD` (`score.js`, 0.03 s)
  after the first string, else it starts a new group. The two hands never
  group. Returns the new groups.
- `playedFingers(group, map, tuning, method = 'courante')` (pure): the
  fingers that play the strings of one group: `map.get(i)` when the string
  is a target, else its finger in `fingersFor(group, tuning, method)`. So
  two strings of the thumb zone struck together are thumb and index, three
  are thumb, index and majeur, from the top of the ring down (valiha in Do,
  left hand: la 4, do 5, mi 5 give P, I, M), also in free play or out of
  the guide. `ring.js` calls both for each string that sounds (`finger(i)`)
  and flashes all the fingers of the group again: a new string can change
  the finger of a string already lit (fa 4 then ré 4: ré 4 is the thumb,
  fa 4 becomes the index).
- `drawHands(svg)`: appends the two pictures at the end of the ring svg
  (on top of the membrane, the palms and the strings), class `handpic left`
  and `handpic right`, no pointer events. Each picture is a left hand seen
  from the back, fingers up, thumb on the side of the ring; the right hand
  is its mirror. Palm, 4 fingers of 3 segments and a thumb of 2 segments,
  joints and nails as thin lines, real proportions. The thumb grows out of
  the side of the palm under the index, at 50 degrees, wide at its base,
  with the round base of the thumb (thenar) down to the wrist. Each finger is a
  `g.finger` with `data-finger` 1 (pouce) to 5 (auriculaire). The drawing
  is `aria-hidden`; the caption under it ("Main gauche", "Main droite",
  `g.handcap`: a typed paper label, a `rect` and a `text` in the ink of the
  hand) is the only text for a screen reader.
  Returns:
  - `keys(map)`: `map` is `{ left, right }`, each a `Map` finger to key
    letter. Each letter shows past the tip of its finger (`g.handkey`,
    `aria-hidden`, 12 units, typed font, fill `--hand`), computed out of the
    mirrored group, so that the right hand reads too. Empty maps hide the
    letters. The app gives the letters in mode `keyboard: 'valiha'` with a
    fine pointer, else empty maps. style.css hides them on a phone (960 px
    wide or less, or a coarse pointer). The ring returns it as `ring.keys`.
  - `show(hand, fingers)`: class `on` on these fingers, off on the others.
  - `play(hand, finger, colour)`: class `hit` and `--note: colour` on the
    finger, removed after 0.2 s.
- Place: viewBox units of the ring, left hand `translate(-6,440)
  scale(1.05)`, 120 units high, caption at y 594 (text 14 units, label 100
  by 20 units, so that it is 10 px or more at 1024 x 768). All its points are 285
  units or more from the centre (finger markers end at 263, palm arcs at
  271), so a picture never covers the ring, the strings or the markers,
  at any size. The pair zones of a touch screen end at 288: a picture
  can cover their outer edge. A tall membrane bump (up to 291 for
  a short time) can pass under a fingertip. The pictures scale with the
  ring: about 114 px high at 1440 x 900, 93 px at 1280 x 720, 71 px at
  390 x 844, 62 px at 360 x 740. No layout change of the ring or the lanes.
- Styles (`style.css`, `.handpic`): skin `--hand-skin` (the hollow colour
  in light; a warm brown in dark, so that the hands do not look black),
  lines `--hand-line` (a bamboo brown, light and dark). `on`: fill 45 %
  hand colour with the skin colour, stroke in the hand colour. `hit`: fill in the colour of
  the note (`noteColor`, the colour of the membrane), then a 0.45 s fade.
  `prefers-reduced-motion`: no fade, the colour shows 0.2 s then goes.
  Setting `effects` off (`no-fx`): no flash, the fingers to play stay.
  Setting `handGuide` off (`no-hands`) hides only the ring markers and
  palms, not the pictures. On a phone (960 px wide or less) the captions
  are hidden, the pictures stay.

### `app/src/membrane.js`

An elastic layer around the ring. A string that sounds pushes it out at
the angle of the string, in the colour of its note. Then the bump falls
while the sound dies.

- `noteColor(name)` (pure): `var(--note-xx)` for a name of `SOLFEGE`. A
  sharp takes the colour of its letter name (`do♯` is do). The seven
  colours are the rainbow along the circle of fifths: do red, sol orange,
  ré yellow, la green, mi blue, si indigo, fa violet. A fifth gives
  neighbour colours, a third gives far colours. Tokens `--note-do`,
  `--note-sol`, `--note-re`, `--note-la`, `--note-mi`, `--note-si`,
  `--note-fa` in each theme block of `style.css`.
- `bell(d, n)` (pure): bump profile at `d` degrees from the string, for `n`
  strings. `(1 - x^1.3)^2.2` (a petal or a flame: a narrow base, a peak
  with a tip a little round), 1 at the string, 0 from
  `reach(n) = 1.25 * 360 / n` degrees, just past the neighbour string.
- `lift(s)` (pure): height of a bump for a strength `s` (0 to 1). Log
  scale, at least 0.5 for any string: a low-cost microphone gives
  strengths of 0.01 to 0.6, which a linear scale shows as almost flat.
- `attack(t)`, `tapLevel(t)` (pure): the attack rises to 1.4 in 40 ms, then
  settles to 1 in about 0.3 s (a strong elastic overshoot: the start is
  easy to see). A tap then falls as `exp(-t / 0.45)`:
  under 5 % after 1.5 s, close to the sound of the app.
- `goertzel(samples, f, sampleRate)` (pure): amplitude of the frequency
  `f`, Goertzel at the exact frequency, rectangular window.
- `createMembrane(svg, tuning, clock = null)`: puts a `g.membrane` (`aria-hidden`, no
  pointer events) in the ring, before the first `g.rot` (under the hands
  and the strings). `createRing` clears the svg, so the app makes the
  membrane again after each `createRing`. Rest radius 222, a bump of
  strength 1 rises 44. A thin base line (`--tube-deep`, opacity 0.4) is
  the rest circle plus all bumps. Each sounding string adds a lobe
  between the rest circle and its bump, fill at opacity 0.45. The lobes of
  a chord blend. A sounding bump vibrates at 6 to 9 Hz while it is loud:
  its height ripples (12 %, with a small wave along the lobe) and its tip
  sways sideways (up to 0.15 string spacing). The `requestAnimationFrame` loop runs only
  while a bump is up. With `clock` (a function that gives seconds) there is
  no loop: `draw()` draws one frame at the time of the clock (the video of a
  take). Returns:
  - `pluck(i, strength, follow = false)`: string `i` sounds, strength 0
    to 1. A new pluck of a sounding string starts from its current height.
    `follow: false` (tap): the bump falls by itself (`tapLevel`).
    `follow: true` (heard on the microphone): the height follows
    `samples()`.
  - `samples(block, sampleRate)`: one microphone block after its gain.
    The module keeps the last 4096 samples. For each bump that follows, it
    measures the amplitude at harmonics 1 and 2 of `tuning.strings[i].pitch`.
    The level is this amplitude over the top amplitude since the pluck,
    smoothed (20 ms up, 150 ms down). With no block for 250 ms, the level
    falls to 0. A bump goes when its level is under 0.04.

Wiring in `app.js` (`bump(i, strength, follow)`). `bump` gives the membrane
`min(1, strength * membraneGain)` (setting "Sensibilité de la membrane"):

- `press` with no microphone time (touch, computer key, MIDI, wrong note):
  `velocity / 127`.
- Listen mode and step: strength `100 / 127` when the ring lights the note.
- `heard`: the strength of `hear.js`, `follow: true`, after the check of
  the app sounds. An app sound that the microphone ignores shows as a tap.
- `onSamples` gives each block to `samples()` before the strings heard.
- No membrane with `prefers-reduced-motion: reduce`. No new bump with
  effects off; `.no-fx` and the tuner screen hide the layer.

## The 11 lessons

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
| `10-ah-vous-dirai-je` | Ah ! vous dirai-je, maman | Traditional, in C. 3 layers: the melody, then the octave of the 1st note, then of the 3rd beat of each bar | 80 |
| `11-afindrafindrao` | Afindrafindrao | Air of Mme Razafindriantsoa, in C, 18 bars of 6/8 (2/4 in MIDI, an eighth is 1/3 beat). Draft transcription of a Wikimedia Commons recording (Kaluvau, CC BY-SA 3.0), to check by ear. 3 layers: the melody, then the bass on beat 1, then on beat 2 (G3, C4, D4, F4) | 80 (dotted quarter) |

Each lesson has 2 to 4 sections with French names, a one-sentence
instruction, `author: "Valiha"`, `source: "Exercice original"` or
`"Mélodie traditionnelle"` (lesson 11: the air, its author and the recording), `licence: "CC BY-SA 4.0"`. The lesson starts at
beat 2 (two empty beats before the first note).

## Screen

Same visual identity as the mockup.

### Scale on a computer

- Wider than 960 px, `1rem = min(100vw / 128, 100dvh / 90)`: 10 px at
  1440 x 900, 8 px at 1024 x 768 and 1280 x 720. The room has the full
  height of the window: header 5.6 rem, floor 16 rem, the room between.
- In the room the ring keeps its size (57 rem), at the middle of the room
  height: the lanes of the mode "Extérieur" (340 units of 300) stay in
  the room, above the floor. The cabinet (32 rem) and the
  lectern (44 rem) get narrower down to 27 rem and 36 rem on a narrow
  window; at 3:2 or narrower the gaps of the room are 1.2 rem. In a room
  taller than 68.4 rem (a 4:3 or 5:4 window) the cabinet and the lectern grow
  taller (74 and 75 rem at most): no empty band of wall at the top.
- Text is 10 px or more at 1024 x 768 (`max(10px, ...)` on the notebook,
  the typed tags of the sleeves, the chips, the kickers). On a narrow cabinet
  the lines of the notebook wrap and the notebook gets taller (section
  "Path: the cabinet"). Exceptions: the octave numbers in the ring (0.65 of the note name) and
  the number on the record player (an illustration).
- On the tuner screen of a narrow window the sheet uses the width of the
  lectern; under 780 px high the tuner panel is 82 % of its size.

### Header

- Left: the logo mark (`#i-mark` of the sprite, `currentColor`, 1.2 em)
  and "Valiha", then the name of the current valiha in italics with a
  chevron (`#instbtn`, label "Valiha : <name>, n cordes. Changer de valiha
  ou accorder"): it opens the menu of the valihas (below). In the studio
  preview: the tag "Aperçu du studio" and the link "Retour au studio".
- "Hors ligne" when the browser is offline (`#offline`): a small badge under
  the middle of the header, out of the flow, so it moves nothing and adds no
  line on a phone. The header is above the ring and the sheet (z-index 8).
- Right: "Précision" and its value (`#acc`, "-" before the first judged
  note or wrong press, also out of a run), then icon buttons with a tooltip: MIDI keyboard, "Jouer au
  micro", "Entrée" (phone only, below), "Accorder" (tuner screen), "Plein
  écran", "Mode focus" (section "Focus mode"), "Studio enseignant" (link to
  `studio.html`), "Réglages", the lamp, "Aide".
- The lamp (`#theme`, lamp icon) sets the `theme` setting to `dark` or
  `light` and saves it. Label and tooltip: "Allumer la lampe (mode sombre)"
  or "Éteindre la lampe (mode clair)".
- "Aide" (`#helpbtn`) opens the help "Jouer les cordes" (`#keyhelp`, below).
- The header has no lesson title (it is on the sheet), no tempo (it is in
  the transport), no Combo and no XP.
- MIDI button (`#midi`, keyboard icon, the state text in `#miditxt` for the
  menu "Entrée"): a click asks for Web MIDI access. States and texts:
  "Connecter un clavier MIDI"; "Clavier MIDI" with a dot and the device
  names in the tooltip, toast "Clavier connecté : names."; "Aucun clavier
  MIDI" with a toast ("Clavier MIDI débranché." when a device was
  connected); "Accès MIDI refusé" with a toast; "MIDI non disponible"
  (inactive, the tooltip says to use Chrome or Edge). After 5 notes with no
  string, one toast per page: "Ces touches ne correspondent à aucune corde.
  Changez l'octave dans les réglages."
- "Jouer au micro" (`#micbtn`): an icon button with the microphone icon,
  `aria-pressed`. A click starts or stops the
  microphone play (section "Play on the microphone"). Label "Jouer au
  micro", then "Micro actif" while the microphone is open, with a dot in
  `--left` whose opacity follows the input level. With
  `prefers-reduced-motion` the dot stays still. The errors of `openMic` show
  in a toast for 5 s. When `micProblem(true)` is not empty, the button is
  inactive and its tooltip gives the reason.
- "Entrée" (`#inputbtn`, phone only): the phone header has room for 6
  buttons, so the MIDI button and "Jouer au micro" are one icon button
  with the microphone icon and a menu (`#inputmenu`, the look of the menus
  of the valihas): "Jouer au micro" or "Arrêter le micro", then the MIDI
  item with the text of the MIDI button (inactive with its reason when MIDI
  is not available). A dot shows when the microphone is on or a MIDI
  keyboard is connected; its label says which ("Entrée : micro actif").
- Menu of the valihas: a popover under the name of the valiha, the look of
  the studio menus:
  one line per valiha (a check on the current one, "n cordes" in small),
  then the rows "Transposer" and "Octave" (below), then "Accorder…" (opens the tuner screen; inactive when it is open, with
  the reason), "Nouveau valiha…" and "Supprimer « <name> »…" (2026-12-11:
  the current valiha, the same action and dialog as "Supprimer…" of the
  tuner; inactive for the predefined valihas, with the same tooltip).
  Arrow keys move in the menu, Escape closes it.
- Transposer and Octave (2026-12-11): two rows of the menu of the
  valihas, "Transposer" (semitones) and "Octave". Each row has the label, a
  "−" button, its value ("0", "+2", "−1") and a "+" button. "−" and "+"
  move all the strings of the current valiha by one semitone or by one
  octave, as "Tout décaler" of the tuner. Example: "Octave +" two times
  moves do 4 to do 6. `shiftWhy` gives the limits (24 to 108): a button
  that would go too far is inactive, its tooltip says why. A click on a
  value sets it back to 0 ("Revenir à la hauteur standard", "Revenir à
  l'octave standard"; inactive at 0, tooltip "Hauteur standard", "Octave
  standard"). The menu stays open for the next steps. The change is saved
  in the valiha. The lesson pauses, the lessons keep their strings: only
  the sound and the names of the notes change.
  - The transposition is `transposeOf(valiha)`: the mean offset of the
    strings from `defaultStrings(n, keyOf(valiha))`, rounded to whole
    semitones, so a string tuned a few cents off gives 0. The app splits
    it into octaves and semitones (`parts` in `app.js`): the octave part
    that the learner chose last for this valiha in this page, while the
    semitones stay in −11 to +11 (+2 semitones then "Octave −" shows −1
    octave and +2). Else the two parts have the same sign (+14 is +1
    octave and +2, −10 is 0 octave and −10). The chosen octave part is not
    saved: after a reload the second rule applies.
  - When the transposition is not 0, the header shows it after the name of
    the valiha (`#insttr`: "+2", "+1 oct", "−1 oct +2"), and the label of
    `#instbtn` ends with "Transposé de +1 octave et +2 demi-tons". In the
    open tuner the valiha shows again (`setTunerInstrument`). Help, tab
    "Valiha": the paragraph of the valiha in Sol.
- Change of valiha: the lesson pauses (and the count-in stops), the notes go
  on the new strings with `fitNotes`, and the ring, the lanes, the overview,
  the computer keys and the keyboard help are made again, with no page
  load. The range and the playhead stay. When notes move or go, a toast
  says it once for each load of a lesson or change of valiha: "3 notes
  changées d'octave pour votre valiha de 12 cordes", "2 notes retirées :
  votre valiha n'a pas ces cordes" (both joined by a full stop). On the
  tuner screen the toast waits for the end of the screen.
- Dialog "Nouveau valiha" (modal, short, no scroll): "Nom" (required,
  40 characters at most, spaces only refused), "Nombre de cordes" (8 to 24,
  default 16), "Départ": "Accordage standard" or "Copie du valiha actuel"
  (the first n strings of the current valiha, then the standard strings).
  "Annuler", "Créer". The new valiha becomes current and the tuner screen
  opens on it, so that the learner tunes it at once with the microphone.

### Path: the cabinet

- A bamboo cabinet on the left of the room (two poles, a woven back, raffia
  lashings). On top: the kraft notebook, the record player and the oil lamp
  (its flame shows at night; app.js places the night light on the flame,
  `--lx` and `--ly`). The 3 objects stand on the top of the cabinet at all
  sizes, their bottoms on one line, never past its edges: the record player
  and the lamp keep their size on the right, the notebook takes the rest of
  the width. The drawing of the record player ends at its feet (viewBox
  80 x 67).
- Notebook, a typed label, one line each: "Série N jour" or
  "Série N jours"; "aujourd'hui N min" ("aujourd'hui moins d'1 min" under
  one minute). On a narrow cabinet (1024 x 768, 1356 x 884) a line wraps
  and the notebook gets taller; the week row L M M J V S D, small, a dot filled on a day of
  practice, today in bold (tooltip per day, for example "Mardi 1 déc. :
  8 min").
- In the cabinet (`#lessons`, `renderPath` in app.js): the "Séance du
  jour", from the mockup D. A small typed tag "Séance du jour" (`.shelftag`),
  then 3 levels at most, one sleeve per level, then the button "Tout le
  répertoire".
- At start the app loads the `lesson.json` of each lesson of the path and
  keeps the whole object (title, instruction, source, tuning, bpm, group)
  for the session and the repertoire. A file that does not load gives only
  the title "Leçon N".
- A sleeve faces the learner: board, kraft or paper (`m0` to `m2`) and one
  of 7 colours (`data-c`, the index in the path modulo 7). A disc of Mes
  disques: kraft for a draft, grey board for a received disc. A round hole
  in the sleeve shows the label of the disc with the roman number (no
  number for a disc of Mes disques).
- Against the sleeve, a paper card: the kicker as a typed tag, the full
  title in the text font (it wraps, never cut), and a typed status line.
- Slots (`session` of `repertoire.js`). The app takes the candidates in this
  order and shows the first 3 distinct ones, top to bottom:
  1. The current lesson or disc (in free play: the lesson of `firstToPlay`,
     with no bookmark). Kicker "Reprendre" when it was played once
     or more (`rec.plays >= 1`), else "Commencer". Status: the record
     (`recordText`) or "À découvrir".
  2. A lesson or disc to play again: `toReplay` true, not the current one,
     the oldest `rec.last` (same date: path order, then Mes disques). Kicker
     "À rejouer". Status: "il y a N jours, record <record>".
  3. The first lesson of the path after the current one (path order, back
     to the start after the last) with no record (`recordOf` null), not
     already shown. When every lesson has a record: the next lesson of the
     path. When the current one is a disc of Mes disques, the search starts
     at the first lesson of the path. Kicker "Suivante". Status: "À
     découvrir" or the record.
  4. The next lesson after the "Suivante" one, by the same rule. Kicker
     "Ensuite". Only when there is no lesson to play again (slot 2 empty).
- Each sleeve is one `button` (one tab stop each). A click closes the phone
  drawer and opens the lesson (`openLesson`). All the lessons are open: no
  lock, no star.
- The sleeve of the current lesson has a silk bookmark (`.rib`) and
  `aria-current="step"`.
- `aria-label`: "<kicker> : Leçon N, title, record N % (Simple), à
  rejouer", for example "Reprendre : Leçon 10, Ah ! vous dirai-je, maman,
  record 88 % (Simple), à rejouer". A disc of Mes disques: "<kicker> :
  title, brouillon" or "reçu", then the record. The record is the text of
  `recordText` ("92 % (Simple)" for a lower version).
- Under the levels: the button "Tout le répertoire" with a list icon and the
  key "/" (`kbd`). It opens the repertoire (section "Repertoire").
- Studio preview (`?preview`): one sleeve only, kicker "Aperçu". No button
  "Tout le répertoire", no key /.
- The sleeves are materials: under the light layer, as the cabinet (at
  night the lamp lights them). The instruction of the current lesson is on
  the sheet.
- Record player: it holds the disc of the current lesson. Its label has the
  roman number of the lesson (drawn in the perspective of the platter, too
  small to read: an illustration) and the colour of its sleeve. The platter
  turns slowly (3.6 s a turn) while the lesson plays, listens or counts in,
  and stops at the pause. No rotation with `prefers-reduced-motion`.
- No Niveau, no XP bar, no run progress bar (the playhead of the overview
  shows the place in the lesson).

### Repertoire

The dialog "Tout le répertoire": all the lessons of the path and Mes disques.
From the mockup D.

- A native `<dialog>` (`showModal()`) in index.html: a large sheet of
  Antemoro paper that hangs from a bamboo rod. Title "Répertoire" (`h2`), a
  close button (icon x, `aria-label` and `title` "Fermer").
- It opens with the button "Tout le répertoire" or the key /. Key /: in the
  keydown handler of app.js, not in a text field, not with a modal dialog
  open, not on the tuner screen, not in the studio preview. The focus goes
  to the search field.
- Escape clears the search when it has text, else it closes the dialog.
  The focus goes back to the element that opened it.
- While the dialog is open the string keys and Space do not play (the modal
  dialog blocks the keys of the room).
- Tabs "Parcours" and "Mes disques", each with its count: the same tab
  component as the settings and the help (`set-tabs`, `role="tablist"`,
  arrows, Home, End).
- Search field with an icon, placeholder "Chercher une leçon". It looks in
  the title, the instruction, the source, the group and the artist (format
  1.5), with no accents and no case (`norm`, `matches`).
- Filter chips (`aria-pressed`): "À rejouer", "À découvrir", "Do", "Sol".
  OR inside a family (status: "À rejouer", "À découvrir"; key: "Do",
  "Sol"), AND between the families and with the search.
- The list: `role="listbox"`, one tab stop, `aria-activedescendant`, a
  visible focus ring on the active line. Keys:
  - up and down arrows: the line above or below; down on the last line of a
    page goes to the next page;
  - left and right arrows: the line at the same height in the column before
    or after, then the page before or after;
  - Home, End: the first or last line; PageUp, PageDown: the first line of
    the page before or after;
  - Enter or Space: opens the line;
  - a letter: the next title that starts with it (no accents, no case).
- A line (`role="option"`): the roman number (typed font); the full title
  (text font, 2 lines at most, never cut); under the title the key and the
  tempo in typed text ("Do, 66 bpm", `keyName`); on the right the record
  (`recordText`) or "À découvrir", and the tag "À rejouer" when `toReplay`
  is true. The current lesson has the silk bookmark at the left of its line
  and a light highlight, and `aria-current`. Only the active line has
  `aria-selected`.
- Group headings: a small typed heading with the `group` of the lesson,
  before the first line of a run of neighbour lessons with the same group.
  A lesson with no group has no heading.
- Columns: 3 on a wide screen, 2 on a medium one, 1 on a phone. The lines
  fill a column from top to bottom, then the next column, then a new page.
- The dialog has a fixed size: a filter that changes the number of lines
  does not change it. On a phone (the size of the path drawer) it takes the
  full screen, with one column.
- No scroll in the dialog: pages. Under the list: "1 / 2" and two icon
  buttons "Page précédente" and "Page suivante" (`aria-label` = `title`).
  A page button with no page to go to is `aria-disabled` and its title
  says why: "Page suivante : vous êtes sur la dernière page", "Page
  précédente : vous êtes sur la première page".
- No result: "Aucune leçon ne correspond." and the button "Effacer" (it
  clears the search and the chips), at a fixed place.
- Tab "Mes disques": the same lines, with the tag "Brouillon" or "Reçu" in
  place of the roman number, and the button "Ouvrir un disque" (section
  "Mes disques").
- Open a line (click, Enter or Space): the dialog closes, the phone drawer
  closes, `openLesson(id)` (no new load when it is the current lesson). The
  "Séance du jour" renders again.
- Help, tab "Touches": the line "/" "Tout le répertoire".

### Ring and lanes

- Ring view: the 8 to 24 strings of the valiha at the angles of the
  tuning. The touch targets come from `zoneAt` (`input.js`): a string zone
  on 30 % of the angle on each side of a string, radius 178 to 300. On a
  touch screen, the string points are bigger and light semi-transparent
  pair zones are outside the ring, one between each two neighbour strings
  (the last and the first too): radius 228 to 288, the middle 40 % of the
  angle between the two strings. A press in a pair zone plays the two
  strings together. No pair zone with a mouse, nor in the tuner screen.
  Setting "Valiha chromatique" (root `data-chromatic`): the pair zones
  show and play also with a mouse, each with the name of its note
  (`.pairnote`, radius 258, the size of the string names, octave
  subscript; no name when the valiha has all the notes between the two
  strings). A press right in the zone plays that note, or nothing. A slide
  from the inside outwards between the two strings still plays the two
  strings. On `valiha-16` the zones
  give do♯, ré♯, fa♯, sol♯ and la♯ of each octave, and la 3 and la♯ 3
  next to string 1.
  The names are 14 units high up to 22 strings, 13 above. Labels inside the
  tube, solfège name plus octave subscript. Each string is a button with an
  invisible circle of radius 24 (the area of the mouse cursor only) and a label such as "Corde 5,
  fa 4, main gauche". The centre of the ring is empty. Each hand shows one
  finger marker on each of its next strings, 3 at most, with no letter:
  the strings of the hand in the group, or else its next note and the notes
  of its chord. Each marker has a `title` with its finger and its hand
  ("Index, main droite", `fingers.js`). The first marker is filled with the
  hand colour, the others are outlined, the palm arc is between them. A hand with no next
  string keeps its markers. At the start each hand is on its lowest string.
  Left hand palm and fingers use angles in 202.5 to 360
  (string 1 is 360), right hand in 22.5 to 180, so that the rotation
  transitions never cross 0.
- Ring colours: pigment tones of the room (`--tube`, `--tube-deep`,
  `--hollow`, `--left`, `--right`, `--note-*`), light and dark.
- Hand pictures (`hands.js`) in the bottom corners of the ring, with the
  captions "Main gauche" and "Main droite" on typed paper labels. The fingers to play are in the
  hand colour. When a string sounds (touch, key, MIDI, microphone, listen
  mode, step, wrong press), its finger flashes in the colour of its note.
- The sheet (`.sheet`, Antemoro paper on the lectern), top to bottom: the
  typed kicker "Leçon N" ("Aperçu" in the studio preview), the title, the
  instruction in italics, the lanes, then the next string. The comment at the
  playhead lies over the top of the lanes (section "Comments"). On the tuner
  screen the tuner panel takes the place of all of it.
- Next string (`#nextname`, `#nexthand`, written by `ring.guide`): the
  typed label "Prochaine corde", then the name and octave of the string
  with a dot in the colour of its note. For a group of 2 notes or more
  (`firstGroup`): all the names for a chord; the first and last strings with
  an arrow between them for a strum. Under it, in italics: "Main droite,
  auriculaire" for one note (hand and finger, `fingers.js`), "Ensemble,
  main gauche" for a chord, "Grattez, deux mains" for a strum (the hand is
  "main gauche", "main droite" or "deux mains"). Each of the two lines stays
  one line (2026-12-09): a long chord is cut, it never pushes the lanes.
- Lanes view: on the sheet, one column per string, in pitch order. The names under the
  bridges show on one column in two when the widest name does not fit. The
  bridges get narrower when the columns do. Beat lines and bar lines, bar numbers
  from 1 (`lesson.beat`, `lesson.beatsPerBar`). Notes in the ink of their
  note colour, with the text of the `labels` setting. A column has a light
  tint of its hand colour; the names under the bridges are in the ink of
  their hand. A thin line in the muted colour
  joins the falling notes of a group of 2 notes or more (`STRUM_GAP`). For
  a strum the line is oblique, in time order, with a small arrow head at
  the last note. The studio preview shows the same lines. While wait mode holds the clock,
  the waited notes have an outline and their bridges fill with the hand
  colour. A hit note fades on the bridge. Judgement text: "Parfait",
  "Bien", "Raté".
- Wrong press (a string with no note near during a run): the string flashes
  in the muted colour on the ring and in its column. It counts in the
  accuracy. With the radial lanes only the ring flashes.
- Hit effects, in the column of the note: the string (a thin blade,
  `--blade`) vibrates, a warm lamp glow (`--glow`), a ripple in the colour
  of the note (two ripples for "Parfait"), ink grains in the colour of the
  note (bamboo fibres for "Parfait"), the flash at the bridge; a larger
  bamboo glow on the ring for "Parfait". Durations as in `lanes.js` (glow
  0.35 s, ripples and grains 0.45 s, string 0.6 s). The `effects` setting or
  `prefers-reduced-motion` stops them.

### Arrival of the notes

- In the bottom bar (section "Transport"), the eye button (`#view`, icon
  `i-eye`, `aria-label` and tooltip "Arrivée des notes", `aria-haspopup="menu"`)
  opens the menu `#viewmenu` (`bindMenu`, `menuItem`, as the version menu).
  Until 2026-12-12 it was a typed paper label with 3 radio buttons
  (`#arrival`); before 2026-12-09 it was under the valiha and hid the notes
  that come from the bottom of the ring. The menu has 3 checked items, in
  this order: "Intérieur", "Extérieur", "Tombent". The current mode is
  checked and takes the focus when the menu opens; Up and Down move the
  focus, the keys do not reach the lesson. Each item has a tooltip: "Les
  notes arrivent du centre du cercle, jusqu'à leur corde.", "Les notes
  arrivent de l'extérieur du cercle, jusqu'à leur corde.", "Les notes
  tombent dans les colonnes de la feuille, jusqu'aux chevalets.". The
  choice is the setting `arrival` (default `in`), saved at once. It changes
  only the view: the lesson, the time and the run go on. The button keeps
  its place but does not show on the tuner screen (`visibility: hidden`).
- "Tombent" (`fall`): the lanes view on the sheet, with its hit effects.
- "Extérieur" (`out`) and "Intérieur" (`in`): the radial lanes of
  `radial.js` on the ring. The canvas of the lanes is not drawn. A hit
  shows on the ring as with the other modes: the string sounds, the
  membrane rises, the finger flashes on its hand picture, a wrong press
  flashes the string. The notes have no text (`labels` acts on the lanes
  only).
- The sheet in the radial modes: "Leçon N", the title, the instruction,
  then in the middle of the free height "Précision par passage" with
  one row per section of the lesson (name, a bar, the accuracy of the
  current run with `scorer.accuracyIn`, "-" while no note of the section is
  judged, and in listen mode), then "Record de la leçon" with the record or
  "À découvrir" (hidden in the preview; `recordOf`, "92 % (Simple)" for a
  lower version). A long section name ends with an
  ellipsis, with the full name in a tooltip. The run summary, the states
  and the tuner panel keep their place on the sheet; under a state panel
  the figures are hidden.
- The toast stays on the sheet, over the ledger. When a modal dialog is open,
  `toast()` moves `#toast` into it (top right of the dialog), else the toast
  would stay under the backdrop of the top layer; the next toast with no
  modal dialog puts it back on the sheet. The count-in shows at the
  centre of the ring (`.ringcount`, the size follows the ring).
- The indicators at the centre of the ring (`.ringhud`, `aria-hidden`, no
  pointer events), top to bottom, centred: the judgement ("Parfait", "Bien"
  or "Raté", in the colours of `.judge`, 0.7 s as on the sheet; "Bien" adds
  "en avance" or "en retard" in small type, from the sign of the `offset` of
  `scorer.hit`); the next string (the content of `#nextname` in large type,
  each name in the colour of its note with no dot; smaller for a chord or a
  strum), then the hand and the finger; "puis" and the names of the next 3
  notes after the group, from the same pending notes as the guide, each in
  the colour of its note, a wider space between two groups; "N d'affilée", from
  3 notes hit one after the other. A miss sets the series to 0, a wrong
  string does not. Each seek (play from the start, a new section, a loop, a
  move of the playhead) starts it at 0. Every 10 it gives a short pulse.
- Sizes follow the ring (`calc(var(--u) * N)`, at least 10 px): a block 160
  units wide, the text in a radius of about 80 units, inside the centre disc
  (94) where the notes of the mode "in" start. A container query hides the
  hand line and the "puis" line when the block is less than 110 px wide.
  The block is hidden on the tuner screen and under a state panel, and
  during the count-in (the count-in takes the centre).
- On the sheet, the next string and the judgement stay for screen readers
  only (the rules of `.sr`): the next string keeps its text, the judgement
  stays as before (no live region).

### Lyrics and song card

Format 1.5 (section "Lesson format", `lyrics.js`). Since 2026-12-11.

- Tabs of the sheet (`#sheettabs`, under the head of the sheet): the tab
  component of the settings (`set-tabs`, `role="tablist"`, roving
  `tabindex`, Left and Right in a loop, Home, End; `bindTabs` of app.js
  skips a hidden tab). "Notes": the content of before (the comment, the
  lanes or the ledger, the next string). "Paroles": only for a lesson with
  lyrics. "Chanson": for a lesson with `artist`, `origin`, `recording` or
  lyrics. A lesson with none of them has no tabs: its sheet does not change.
  Each new lesson opens on "Notes" (`renderSong`, from `showLesson`). The
  lesson, the clock and the keys go on in all the tabs.
- In "Paroles" and "Chanson" (root not in focus mode, `.sheet[data-tab]`)
  the panel takes the place of the comment, the lanes, the next string and
  the ledger. The box of the lanes stays under the tabs with no height, for
  the toast. The count-in shows at the centre of the ring, also in the mode
  "Tombent". In focus mode the tabs are hidden and the sheet shows the
  notes.
- Tab "Chanson" (the song card): a list of typed labels and values,
  "Artiste", "Origine", "Source", "Licence" (only the fields that the lesson
  has; `source` and `licence` come from the lesson object: `parseLesson`,
  or `draftToLesson` in the studio preview), then "Paroles : {source}" in italics when
  `lyricsSource` is set, then the button link "Écouter l'original"
  (`target="_blank"`, `rel="noopener"`) when `recording` is set. No title:
  the head of the sheet shows it just over the tabs.
- Tab "Paroles": all the lines. Over each syllable its chord (typed font,
  10 px at least), the translation in italics under its line. The current
  line has a light wash, the current syllable is underlined. The list
  scrolls (its own scroll, in the sheet): when the current line changes, it
  comes into view (`scrollIntoView`, `block: 'nearest'`, no smooth scroll
  with reduced motion). A screen reader reads the text of each line (`.sr`),
  not the syllables. Under the list the check box "Paroles au-dessus de
  l'anneau" (setting `lyrics`).
- The band over the ring (`#lyrband`, `aria-hidden`), with the setting
  `lyrics` and a lesson with lyrics: the current line with its chords, and
  under it the next line, smaller and muted, with no chords. Before a line,
  the line to come. One line each, a long line ends with an ellipsis. It
  does not move or shrink the ring:
  - computer: out of the flow, over the top of the tube, in the free place
    over the ring (5.7 rem in a room of 68.4 rem; the band is about 5.4 rem
    high, over the radial lanes);
    in focus mode with the radial lanes (ring of 88 %) it goes down 1.4 rem
    on the free edge of the ring svg;
  - phone in portrait: in the flow over the ring, the sheet gives it its
    height (the ring keeps its size, except in the radial modes where the
    ring fills the rest of the height);
  - focus total (section "Focus mode"): at the top of the room, centred,
    with the next line;
  - hidden in phone landscape, in focus mode with the miniature valiha and
    on the tuner screen.
  - A long line is cut on the sides only (`overflow-x: clip`, with the
    ellipsis): the chords over it and the hit animation are never cut at
    the top.
- The syllables live (`showLyrics`, each frame, at the drawn song time):
  - the current syllable (`lyricAt`) is underlined;
  - in a run of the learner, a syllable whose layer 1 notes of its onset
    (`syllableNotes`) are all hit (perfect, good, or passed by the chord
    tolerance of wait mode) takes the colour of its note: `noteColor` of the
    highest string of the onset on the valiha of the learner. A missed
    syllable is muted (`syllableGrade`). The state comes from the scorer of
    the run: a new run (play from the start, a section, a loop, a seek)
    starts with no state;
  - in listen mode the syllables before the play time take the colour of
    their note, with no judgement, so that the learner can sing;
  - the colour changes in 0.25 s; reduced motion: no transition.
  - Hit animation, in the band only (`zapBand`), with the setting "Effets
    à l'impact" and no reduced motion (else only the colour changes): when a
    syllable of the band becomes hit (its notes hit in a run, its start in
    listen mode), its text grows to 1.35 in 0.08 s, then goes back to 1 in
    0.4 s, so the space to the next word stays (`zapAt` of `radial.js`, `scale` and `translate`
    on the span of its text, so the line and the chord do not move). It
    glows in the colour of its note (`text-shadow`), it shakes by 1 px, 16
    times per second, for 0.25 s, and 3 to 5 small bolts jump out of it for
    0.25 s (`sparks`, on the canvas `#lyrfx` over the band, no pointer
    events, drawn only during an animation, at the place of the span from
    `getBoundingClientRect`). Once per change to hit: a syllable new in the
    band, or a jump of the song time (a seek, a new run, a rewind, more than
    0.5 s), starts no animation and stops the running ones.
- The lyrics stay on the times of layer 1 at the base tempo: the version,
  the tempo and `fitNotes` change no time (`fitNotes` only removes the notes
  that the valiha has not: a syllable with no note left never takes a
  colour).
- Help, tab "Lecture": one paragraph on the tabs "Paroles" and "Chanson",
  the band and the colour of a syllable.

### Transport

- The bottom bar, under the overview, is a grid `1fr auto 1fr` on 2 rows
  (2026-12-12, computer and phone portrait). The side columns have the same
  width, so "Jouer" is at the centre of the screen. Row 1: the tempo alone,
  centred over "Jouer" (3.6 rem high on a computer, a compact row).
  Row 2: 4 round buttons on each side of "Jouer": the eye ("Arrivée des
  notes", against the centre), "Enregistrer", wait mode, "Reprendre au
  début"; then "Jouer"; then loop, "Écouter la leçon", "Métronome",
  "Taper le tempo" (against the centre). On a computer the same row has
  "Son de la valiha" at the far left and the version at the far right.
  "Jouer" is a cream disc of 7 rem; the other buttons are 4.2 rem. The
  floor of a computer is 19.5 rem high (16 rem before the tempo row): the
  room gives 3.5 rem (31 px at 1440 x 810, 28 px at 1280 x 720). The ring,
  the cabinet and the lectern still fit.
- On the floor, round buttons; "Jouer" and the pressed toggles are cream
  discs. Buttons: "Reprendre au début", "Jouer" or "Pause" (also Space), loop on
  the selected range, wait mode (on by default, inactive while listening),
  "Écouter la leçon" (one click: the app plays the lesson with its sound,
  no scoring, the ring, the lanes, the fingers and the membrane follow at
  the time the learner hears; each note shows as a perfect hit played by
  touch: the big flash of the string, the finger, the membrane, the hit
  effect of the lanes, with no judgement and no series; a second click
  stops it), "Métronome", "Son de la
  valiha", tempo. With no lesson loaded (free play), the buttons are inactive with the
  tooltip "Choisissez une leçon dans le répertoire.". "Enregistrer", the
  sound, the eye button and "Accorder" stay active.
- Tempo: "Ralentir" and "Accélérer" by 4 bpm, from 50 % to 150 % of the base
  bpm. Hold the button: one step, then one step every 120 ms after 400 ms.
  A click on the value opens a number field: Enter sets the value (clamped),
  Escape or a click outside cancels. Tooltip: "N bpm, P % du tempo de base.
  Cliquez pour saisir."
- "Taper le tempo" (`#tap`, icon button with a hand, tooltip "Taper le
  tempo (T)"): right of the play buttons, face to face with the eye on
  their left (under 380 px the floor buttons are 3.2 rem so that all fit).
  Phone landscape: right of the tempo. The first tap (click or key T) starts a
  session: the lesson pauses, the count-in and listen stop, the button is
  pressed, the value reads "Tapez" (no unit) until the second tap, then the
  measured tempo (`tapBpm`). A tap: the key T, Space (it does not start the
  lesson during a session), a click on `#tap`, or an attack heard on the
  microphone (`createTapDetector`): the microphone of "Jouer au micro" when
  it is on, else a microphone for the session only, closed at its end. A
  tap less than 250 ms from a kept tap is the same tap (the key and its
  sound on the microphone). During a session a string heard plays,
  scores and keeps nothing. End: 2 s with no tap, 16 s after the start, or
  Escape (cancel). With 4 taps or more the tempo becomes the measure
  (`setBpm`, 50 % to 150 % of the base); out of range, the toast "Tempo
  tapé : N bpm. Limité à M bpm (50 à 150 % du tempo de base)." With fewer
  taps: "Tempo inchangé : tapez au moins 4 temps." and the tempo of before.
  A new lesson or the tuner screen cancels the session. When the
  microphone does not open: "Micro indisponible : tapez T, espace ou le
  bouton." once per page, and the session goes on with the keys and the
  button.
- Metronome: one click per beat, accent on the first beat of the bar. The
  state is the `metronome` setting. While wait mode holds the clock, there
  is no click.
- Lead-in (since 2026-12-10, in place of a count-in with a stopped clock):
  the start of a range (`rewind`: load, section, selection, "Reprendre au
  début", Home, loop, "Rejouer", the end of the summary) puts the song
  clock whole bars before `range.start`, so that the first notes come from
  the far end of the lanes or of the ring and never wait on their strings,
  also when the teacher gave no space before the first note. Length
  (`leadIn` of `lesson.js`): the fewest whole bars that hold `FALL` song
  seconds before the first note of the range, and at least `countIn` bars
  (count-in on, not in listen mode). Play from pause at the start of the
  range or in its lead-in starts the lead-in again. During the lead-in the
  clock and the overview show `range.start`, the clock runs at the tempo of
  the learner, the notes move, nothing waits (wait mode holds at the first
  note), and a press is scored as at any time.
- Count-in (`countIn` bars, in all modes but listen): during the lead-in, a
  click on each beat (accent on 1, frame clock like the metronome) and the
  beat number over the lanes, or at the centre of the ring with the radial
  lanes (the 1 in the bamboo colour), counted from the start of the
  lead-in. With "Aucun" the lead-in is silent and has no numbers (the
  metronome, when on, clicks it). Pause or Escape stops it like the song.
- Tempo trainer (`trainer` setting): at the end of a loop with accuracy
  >= 90 % below the base tempo, the tempo goes up 4 bpm, toast "Tempo : N
  bpm".

### Overview

- On the floor, a strip of Antemoro paper (`.ribbon`): notes in the ink of
  their note, sections as bands, the selected range darker, playhead. Time
  "m:ss / m:ss" on the left of the strip, under "Tout".
- The track is a grid of 2 rows: "Tout" (and "Sélection" with a free
  range), then the row of the sections; the time, then the strip.
- Chips: typed kraft tags with square corners, all 2.6 rem high, one style
  (the pressed one is dark kraft). The sections are chapters above the
  strip (`#seclab`, group "Passages"): one chip per section, `left` and
  `width` in % of the lesson duration, so each chip covers the time of its
  section on the strip (the row has the time axis of the canvas: the
  padding of the strip plus the 8 px margins of the canvas). 1 px of floor
  between two chapters. The name is at the centre; a longer name ends with
  an ellipsis. The tooltip has the full name. The name of each section is
  written once. Each chip is a button with `aria-pressed`. A chip selects
  the range and moves the playhead to its start. Keys 0 to 9 select them
  as before.
- A click moves the playhead. A click outside the selected range returns to
  "Tout".
- Comments (section "Comments"): a mark at the start of each comment over
  the chapters, and the button "Commenter" right of "Tout" and "Sélection".
- Free loop: a drag of 4 px or more selects a range snapped to whole beats.
  The chip "Sélection" shows with a button "Effacer la sélection". A
  double-click returns to "Tout" and keeps the playhead.

### Comments

A comment is a short text on a time range of the lesson: a section or any
range, never one note. UI word: "commentaire". There are two kinds:

- Comments of the teacher: `lesson.comments` (`comments` of `lesson.json`,
  format 1.1, written in the studio). Label "Commentaire".
- Comments of the learner: key `valiha.comments.v1`, `{ [lessonId]: [{ start,
  end, text }] }`, seconds at the base tempo, by lesson id (also for a draft or
  a received disc of Mes disques). Label "Mon commentaire". They stay on the
  device. They are not settings: "Rétablir les réglages par défaut" keeps
  them.

Display:

- While the time (the playhead, or the time heard in listen mode) is inside a
  comment, the sheet shows it: during play, after a seek, while wait mode
  holds the clock. When several comments hold the time, the one with the
  latest start shows; on a tie, the comment of the learner.
- The note (`#remark`, `.remark`): a small typed paper note, the typed label
  "Commentaire" or "Mon commentaire", then the text. Teacher: light label
  paper (`--label`); learner: kraft (`--kraft`). It sits under the
  instruction (under the title when the instruction is hidden), over the
  top of the lanes, where the notes are far ahead. Decision: it never takes
  layout space, so the lanes and the next string never move or leave the
  sheet when a comment starts or ends. It shows 5 lines at most on a
  computer (200 characters fit at 1024 x 768), 3 lines on a phone (960 px
  wide or less) and 2 lines over the short ledger of the radial modes on a
  phone. A tap or a click shows the whole text of a cut note, until the
  comment changes. The tooltip has the whole text. Hidden on the tuner
  screen and in focus mode with the radial lanes.
- Overview: a mark at the start of each comment (`#remarks`, a small typed
  tag with a comment icon, 2 rem), over the chapters and the top edge of the
  strip, on the time axis of the chapters. Tooltip and label "Commentaire :
  text" or "Mon commentaire : text". A click on a mark of the teacher moves
  the playhead to its start (out of the selected range: back to "Tout"). A
  click on a mark of the learner opens the editor.

Editor (`#notepop`, popover `.notepop` of `style.css`, the same component as
in the studio, no scroll):

- The button "Commenter" (`#commentbtn`, comment icon, tooltip "Commenter ce
  passage") is on the chapter row, right of "Tout" and "Sélection". It is
  active with a section or a custom range selected, else inactive with
  "Choisissez un passage ou faites une sélection pour le commenter.". In the
  preview it is inactive with "Les commentaires ne sont pas enregistrés dans
  l'aperçu.". It opens the comment of the learner on this exact range, else
  a new one.
- Content: the label "Mon commentaire" and the count "n / 200", the range
  ("Passage « name »" or "Sélection de m:ss à m:ss"), a textarea of 3 lines
  (`maxlength` 200), a trash button "Supprimer" (only for a comment that
  exists), "Annuler", "Enregistrer" (inactive with an empty text: "Écrivez
  un commentaire."). It opens next to its button or mark (above it in the
  lower half of the window). The keys stay in the editor (no shortcut of the
  lesson); Escape or a click outside closes it with no change.
- "Enregistrer" writes the trimmed text. "Supprimer" removes it, then the
  toast "Commentaire supprimé." with "Annuler" puts it back. A refused write
  gives the toast "Le commentaire n'a pas pu être enregistré : le navigateur
  bloque le stockage.".

### Runs and run summary

- A run goes from the play position to the end of the range. Each run has a
  new scorer. A move of the playhead ends the run.
- `recordRun` only for a complete run of the whole lesson (range "Tout",
  started at or before the first note). Other runs save their practice time
  only.
- End of the range with loop off: the run summary over the lanes.
  - Title: "Leçon terminée", "Passage terminé : name" or "Sélection
    terminée".
  - "Nouveau record" when a complete run beats an earlier record.
  - Précision, Parfait, Bien, Raté, "Fausses notes" (only when > 0),
    "Notes tolérées" (passed notes of the chord tolerance, only when > 0),
    on one row. No stars, no combo, no XP.
  - "Record : N %", or "Ancien record : N %" with a new record. It is the
    record of the version played (`versionBest`); a lesson with 2 layers or
    more names it: "Record (Simple) : 92 %".
  - One advice line, the first rule that applies: the weakest section under
    85 % ("À revoir : name", button "Travailler ce passage": loop on this
    section, tempo minus 8 bpm, play); wait mode off and a mean offset over
    40 ms ("Vous jouez en avance de N ms en moyenne." or "en retard");
    the next version (section "Versions and ghost notes"); the whole lesson with an accuracy of 95 % or more below the base tempo
    ("Essayez au tempo de base (N bpm).", button "Tempo de base").
  - Buttons "Rejouer" and "Leçon suivante" (always active; hidden at the
    last lesson, in the preview and for a disc of "Mes disques"). "Leçon suivante" has the focus when it
    shows. It opens the next lesson and plays it at once, as a click on
    "Jouer" (count-in first). A cross "Fermer" in the top right corner (`#sumx`) and Escape close
    the summary (`closeSummary`): the playhead goes to the start of the
    range, the lesson does not play and the focus goes to "Jouer". The
    learner can then play freely on the ring; "Jouer" plays the lesson
    again.

### Versions and ghost notes

- A lesson has 1 to 3 layers (`note.layer`, format 1.3). With 2 layers or
  more the learner chooses a version: "Simple", "Enrichie", "Complète"
  (`versionNames`; 2 layers: "Simple", "Complète"). A version plays the
  notes of its layer and of the layers below. The word "niveau" never shows.
- Memory: `valiha.versions.v1`, one version per lesson for "Tout" and the
  free range (key `all`) and one per section (its index). A section with no
  version of its own takes the version of `all`, else "Simple"
  (`versionFor`). The studio preview reads it and writes nothing.
- `selectRange` splits the notes of the range with `splitVersion`. The
  played notes are the score, the guide, wait mode, the microphone, "puis"
  and the hands, as before. The other notes are ghost notes: copies with
  `ghost: true`, made once per `selectRange`. The lanes and the radial
  lanes get the played notes and the ghost notes sorted by time; the
  overview gets the lesson with the ghost notes of the range.
- Sound of a ghost note: when the time passes it, the app plucks it at
  velocity 70 (100 for a note of the learner), lights its string on the
  ring and gives a small bump of the membrane. In wait mode a ghost note at
  the time of the waited group sounds after the group is hit. Not in listen
  mode (it plays all the notes already). Not with the microphone on: the
  microphone would hear it as a wrong string, so it is drawn only.
- Selector: at the far right of the bottom bar, the icon of layers and the
  name of the version, `aria-label` and tooltip "Version : Simple". On a
  phone (960 px or less) there is no room near the tempo: an icon button
  next to "Tout" and the comment button opens the same menu. With one
  layer, no lesson or on the tuner screen the button keeps its place but
  does not show (`visibility: hidden`, attribute `data-off`). The menu: one
  `menuitemradio` per version, the current one checked, with the number of
  notes that the learner plays in the range ("42 notes"). A choice saves
  the version (key of the range), starts the run again at the playhead
  (`selectRange`) and gives the toast "Version Enrichie : 12 notes de
  plus." ("de moins" for a lower version, "aucune note" for no change).
- Records: a complete run of the whole lesson goes to `recordRun` with the
  version of `all` and the number of layers. The labels of the discs use
  `recordOf`: "Record N %" for the record of the lesson ("Complète"), else
  "Record N % (Simple)" with the highest version played.
- Next version. Rule: a version below the last one, a tempo at the base
  tempo or more (the tempo first, then the notes), an accuracy of 90 % or
  more and one judged note or more. Nothing changes by itself: the learner
  clicks.
  - Run summary (loop off): the advice "Passage maîtrisé. Ajoutez les notes
    de la version Enrichie." ("Leçon maîtrisée." for the whole lesson,
    "Sélection maîtrisée." for a free range), button "Version Enrichie":
    the next version, from the start of the range, and play. It comes after
    "À revoir" and the mean offset, before "Essayez au tempo de base".
  - Loop: 2 good loops in a row give the toast "Passage maîtrisé : 2
    boucles réussies." for 6 s with the button "Version Enrichie" (the loop
    goes on with the new version). A loop that is not good, a new range, a
    new version or a new tempo sets the count to 0. One offer per range and
    version while the page is open.
- `toast(text, ms, action, label = 'Annuler')`: `label` is the text of the
  button of the toast.
- Key V: the next version (after the last one, "Simple"), with 2 layers or
  more.

### Keyboard

- Setting `keyboard: 'valiha'` ("Doigté valiha", default, 2026-12-12): one
  key per finger, so that the practice on the keyboard goes to the real
  valiha. The keys follow a curve, as the lengths of the fingers. Left hand:
  auriculaire `KeyA`, annulaire `KeyW`, majeur `KeyE`, index `KeyF`, pouce
  `KeyC` (AZERTY: Q Z E F C). Right hand: pouce `KeyM`, index `KeyJ`,
  majeur `KeyI`, annulaire `KeyO`, auriculaire `Semicolon` (AZERTY: , J I O
  M). One rule for every finger and both fingering methods: the key plays
  the next strings of its hand in the guide whose finger is its finger
  (`targets` and `guideFingers` of the last `updateGuide`; two strings
  when the guide gives the finger two strings). Else it plays one string of
  its finger alone (`ownFingers`): the nearest one to the last string of
  this key, the first time the top one. With `trois`, majeur, annulaire and
  auriculaire own no string: they play only a string of the guide. With no
  lesson or on the tuner screen there is no guide. Each string goes through
  `press`, as a touch: scoring, light, sound and take stay the same, and a
  wrong finger plays a wrong string. M is the right thumb: the metronome is
  Shift+M then ("Maj" shows before M in the help). The label of a string
  (falling notes with "Touche du clavier") is the key of its finger. The
  help, tab "Touches", gives one sentence ("Une touche par doigt, comme sur
  le vrai valiha. [...]") and one line per finger key: the key, the finger
  name and its strings. With a fine pointer (`(pointer: fine)`), the hand
  pictures show the printed key past the tip of each finger
  (`drawHands().keys`). A phone never shows them: style.css hides
  `.handkey` at 960 px wide or less and with a coarse pointer
  (`(pointer: coarse)`), also when a mouse or a pen reports a fine pointer.
- Setting `keyboard: 'strings'` ("Toutes les cordes"): one key per string.
- Strings (by `event.code`, layout independent): left hand strings in pitch
  order G3 D4 F4 A4 C5 E5 G5 B5 on `KeyA KeyS KeyD KeyF KeyQ KeyW KeyE
  KeyR`; right hand strings C4 E4 G4 B4 D5 F5 A5 C6 on `KeyJ KeyK KeyL
  Semicolon KeyU KeyI KeyO KeyP`. The help shows the printed key
  (`navigator.keyboard.getLayoutMap()` when available, else the letter of
  the code). With more than 8 strings in one hand, the strings above the
  8th of that hand have no key, and the help says which: "Les cordes 16 à
  23 n'ont pas de touche." MIDI keyboard: a note plays the string with the
  same `midi` (`Math.round(pitch)`).
- Shortcuts (group "Lecture" of the help): Space play or pause; Escape
  closes the drawer, stops the count-in or the song, closes the summary;
  left and right arrows go to the previous or next group of notes (played
  and lit, no scoring); Shift with left and right arrows select the
  previous or next section; up and down arrows change the tempo by 4 bpm;
  Home goes to the start of the range; digits 0 to 9 select a section (0 is
  "Tout"); B loop; M metronome; V the next version (2 layers or more);
  T "Taper le tempo" (Space taps too during a session, Escape cancels it);
  Shift+R ("Maj+R") starts or stops a take, also with no lesson (section
  "Record what I play"); ? opens the help; / opens the repertoire (section
  "Repertoire"). No string key uses /. With Shift, a letter plays no
  string: R alone is the 8th string of the left hand. A string or finger
  key wins over a shortcut with no Shift: Shift+M is the metronome in mode
  `valiha`.
- Keys do nothing in a text field, with Ctrl, Meta or Alt, or when a modal
  dialog is open.

### Input, sound, clock

- MIDI input: see `createMidi`. Velocity sets the gain of the pluck.
- Sound: Karplus-Strong from the mockup, created on the first user gesture.
  Four sounds in "Réglages", tab "Son et jeu" (`SOUNDS` of `audio.js`).
- Clock: song time advances by `dt * bpm / baseBpm` while playing. Wait
  mode: when song time reaches the time of the next group, it stops there
  until all notes of the group are hit. While it stops, a press on the
  string of an open note of the group hits it, also when the note is more
  than `WINDOWS.good` after the stop (the end of a strum). Wait mode off:
  each note of a strum has its own window, and `expire` runs each
  frame.
- Latency offset: with wait mode off, the app subtracts `latencyMs`
  (converted to song seconds) from the press time before `hit`. Wait mode
  holds the clock on the note, so no offset there.

### Progress

- `practiceDay` on the first scored note of the day, `recordRun` at the end
  of a complete run, saved with `saveProgress`. On `pagehide` only the
  practice time is saved; the run goes on if the page comes back.
- Practice time counts while the song plays (also while wait mode holds the
  clock), not while listening. It goes to `addPracticeTime` in whole
  seconds at pause, at the end of a run and on `pagehide`.
- When `storageOK()` is false, a toast says for 5 s: "Votre progrès ne
  peut pas être enregistré sur cet appareil. Le navigateur bloque le
  stockage." The page still works.

### First view, states and help

- First view: free play (`freePlay` in app.js, root `.app[data-free]`). No
  lesson opens by itself: the learner chooses one in the "Séance du jour" or
  in the repertoire. The sheet shows the kicker "Jeu libre", the title
  "Jouez librement" and the instruction "Touchez les cordes. Pour suivre une
  leçon, choisissez-la dans le répertoire.". The strings play (touch, keys,
  MIDI, microphone) with their sound, light and membrane. No guide (no
  finger lit, no next string), no notes in the lanes or on the overview, no
  "Précision par passage", no record, no centre of the ring. The play
  controls are inactive (see "Transport"). The first slot of the session is
  the lesson of `firstToPlay`, with no bookmark. No simulated data. On the
  first run the guided tour then starts (not in the preview). The preview
  opens its lesson at once.
- "Fermer la leçon" (`#closebtn`, icon cross, on the right of the head of
  the sheet; the button of a disc goes on its left): shown while a lesson or
  a disc is open, not in the preview. It stops the play, the listen mode
  and the taps (the run is not recorded), then goes to free play. A take
  goes on; its video shows no notes from then on.
- States over the lanes: "Chargement de la leçon" (only after 200 ms);
  "Leçon indisponible" with "Réessayer" (free play behind it); "Valiha n'a pas pu démarrer" with
  "Réessayer" (reloads the page).
- Full screen: "Plein écran" or "Quitter le plein écran", only where the
  browser allows it (`document.fullscreenEnabled`, not iOS Safari).

### Play on the microphone

The learner plays a real valiha and the app hears it ("Jouer au micro"). No
other valiha and no teacher are needed: the instrument of the learner and
its tuning (tuner screen) are the only setting. Tune first.

- Stream: `openMic({ onSamples })`. Each block: gain `micGain`, input
  level for the dot, clock, then `hear.push`. A new hearing
  (`createHearing({ sampleRate, pitches, weak })`) starts at the next block after
  a change of valiha, tuning or `membraneGain`; its times count from the first sample of
  that block (`hearBase`).
- Clock: at each block, `now - (first + 1024) / sampleRate * 1000` is the
  `performance.now()` of audio time 0 seen through this block. The app
  keeps the smallest value (the block with the shortest delay to the main
  thread); the kept value may rise by 0.01 ms per block, so that a drift of
  the two clocks shows.
- Each string heard goes to `press(i, velocity, at)`, the path of the touch
  and the keys, with `at` (a song time) and `velocity = 40 + 87 *
  strength`. With `at` there is no app sound (the real valiha sounds
  already, so no headphones are needed), and no `latencyMs`.
  - Wait mode: `hearing.expect(scorer.expect(t, true))` at each frame (the
    group that wait mode holds or goes to). `at` is the song time now: the
    score takes the held group at any time.
  - Wait mode off: `expect` gets the strings of the unjudged notes up to
    0.4 s (`EXPECT_AHEAD`, in song seconds at the current tempo) ahead.
    `at = attackSongTime(index, sampleRate, clock, frame, bpm / base bpm,
    micLatencyMs)`: sample index of the attack, audio clock of the
    microphone, `performance.now()`, then song time from the last frame,
    minus the input latency `micLatencyMs`. A note is a miss later, at
    `t - (0.25 s + max(0, micLatencyMs))` in song seconds (`HEAR_DELAY`),
    because the event comes about 0.2 s after the attack.
  - Out of a run (pause, no lesson): the string lights on the
    ring and in its column, with no score ("essai libre"). The learner
    checks that the app hears each string.
- App sounds: all go through `audio.pluck` or `audio.click` (touch, keys,
  MIDI, listen mode, step, count-in, metronome, calibration). The app wraps
  the two functions. A pluck (when the valiha sound is on): the strings
  heard with an attack in the 0.5 s (`APP_SOUND`) after its start are
  ignored, and `hearing.reset()` runs. A click (1000 or 1400 Hz, possibly
  planned ahead on the audio clock): only the strings with a harmonic 1 to 4
  within 50 cents of the click frequency are ignored in the 0.5 s after it,
  and there is no reset, so that a string played on the beat still counts.
  The attack time of a string heard comes from `micPerf` (with no
  `micLatencyMs`).
- Listen mode, while it plays: the strings heard are ignored.
- Tuner screen: it opens its own microphone, so the play on the microphone
  stops when it opens and starts again when it closes ("Terminer", Escape
  or the header button are user gestures). "Essayer au micro" starts it.
- Settings: tab "Micro et MIDI", group "Micro" ("Sensibilité", "Décalage du micro" with "Calibrer").
- Microphone calibration: `listenMic(onAttack)` (the fifth argument of
  `openSettings`) starts the play on the microphone when it is off
  (`startMicPlay(true)`: no toast, the reason goes to the dialog, for
  example the `MIC_OFF` text). During the calibration `heard()` keeps the
  filter of the app sounds (a string that looks like a click during a click
  is ignored), then sends `micPerf(index, sampleRate, clock)` of each string
  that is not weak to `onAttack`, and does nothing else (no score, no bump,
  no `press`). The stop function stops the microphone only when
  `listenMic` started it.
- Help "Jouer les cordes" (`#keyhelp`, head: the emblem
  `brand/emblem.svg` at 48 px and decorative, then the title over "Créé
  par", 48 px high at all widths). 7 tabs (2026-12-12; before 6), the same
  tab component as the settings, so that it never scrolls, also at
  360 x 740. On a screen of 480 px wide or less the tabs are on 2 rows of
  4 and the key lists of "Touches" are tighter. The text of each tab is in
  `app/index.html` (French) and `app/src/en-app.js` (English):
  - "Jouer": the string points and the pair zones, "Écouter la leçon",
    "Jouer au micro", "Taper le tempo".
  - "Lecture": the arrival of the notes, the versions, the sound of the
    valiha, the focus mode.
  - "Repères": the hand marks on the ring and the fingering, the hand
    pictures, the comments.
  - "Valiha": the valiha in Sol with "Transposer" and "Octave", "Valiha
    chromatique" ("un appui sur la zone claire entre deux points joue la
    note écrite dedans [...] Un glissé de l'intérieur vers l'extérieur joue
    toujours les deux cordes."), the membrane.
  - "Touches": the keys of each hand and the playback keys (no intro
    sentence; `#keysnote`: in mode `valiha` the sentence on the finger
    keys, in mode `strings` the strings with no key).
  - "Mes disques": section "Mes disques".
  - "Signaler": the report form of `feedback.js` (`mountFeedback`, the
    same form in the studio). See "Reports" below.

### Reports

A user sends a problem or an idea to the author from the tab "Signaler" of
the help. No account. `feedback.js`:

- Form: "Un problème" or "Une idée", "Votre message" (10 to 4000
  characters, counter "{n} / 4000"), "Votre courriel (facultatif, pour une
  réponse)", "Joindre les infos techniques" (checked), a honeypot field
  `site` off screen, "Envoyer" (inactive under 10 characters, its tooltip
  says why).
- The report goes to `POST api/feedback` (same origin, JSON, 8000 bytes at
  most: over it, `context.settings` goes, then `context.errors`). Body:
  `id`, `kind` (`bug`, `idea`), `text`, `email`, `page` (`app`, `studio`),
  `lang`, `context` (null when the box is unchecked, else the cache name
  `valiha-*`, the path and query of the URL with no hash, the lesson or
  disc id, the user agent, the screen, the settings, the last 5 errors of
  the page), `hp` (the honeypot), `ms` (time from the first display of the
  form to "Envoyer").
- 204: "Message envoyé.", the text clears. 400, 403, 413: "Message
  refusé.", the report goes. 429, 404, 5xx or no network: "Pas de
  connexion : le message partira plus tard.", the report waits in
  `valiha.feedback.v1` (5 reports at most, the oldest goes). The queue
  leaves at each load and at each `online` event, in order, with no
  message.

### Keep what I just played

Players forget the music they knew. While the microphone is on, the app keeps
the last 3 minutes of free play in memory; one button turns them into a
studio draft with the real sound. The draft shows in "Mes disques" and opens
in the studio. Not in the studio preview.

- Buffer (`createKeep` of `keep.js`, made when the microphone opens, removed
  when it stops; nothing goes on the disk before the learner keeps it):
  - the sound: each block after the gain `micGain`, downsampled to 16 kHz
    (`RATE`) mono Int16 (`createDownsampler`: each output sample is the
    average of the input samples in its time span, and the spans go on across
    the blocks, so there is no drift at 44.1 kHz). A ring of 180 s
    (`KEEP_S`), 5.8 MB.
  - the strings heard that `heard()` shows as played: not weak, not an app
    sound, not during the calibration, the tuner screen, listen mode or
    "Écouter la prise", and only while no lesson plays (`!playing`) and no
    count-in runs. Each one is `{ string, ms }`: the string of the reference
    tuning in the key of the valiha (`valiha-16`, or `valiha-16-sol` for a
    valiha in Sol)
    (`refString`: the same index when the valiha of the learner has 16
    strings, else the nearest string by pitch, `nearestString`) and the time
    of its attack in ms on the microphone clock (sample index / sample
    rate). The sound and the notes then use one clock. Notes older than the
    ring go.
- Button "Garder ce que je viens de jouer" (`.keepbtn`, disc icon, the same
  text in `aria-label` and tooltip). It shows from 4 notes (`MIN_NOTES`).
  Two buttons for one action, as "Plein écran": in the header just before the
  MIDI and microphone buttons (a computer, a phone in landscape), and on the
  floor in row 3, left of the play buttons, face to face with "Taper le
  tempo" on their right (a phone in portrait: the header has no room there). It never covers the lanes or the ring. When it hides
  with the focus on it, the focus goes to "Jouer". Hidden, the header button
  keeps its place (`visibility: hidden`): the other buttons and "Précision"
  do not move when it shows.
- Keep (`keepPlay`): a new draft goes at the end of `valiha.studio.v1`
  (`loadStore`, `saveStore`; `open` does not change):
  - `freeDraft`: title "Jeu libre du 9 déc. à 21 h 30" (local date and time,
    short French month, `keepTitle`), id and instruction empty, `bpm` 60,
    `beatsPerBar` 4, tuning `valiha-16` (`valiha-16-sol` when the valiha of
    the learner is in Sol), author of the most recent draft (else
    empty), source "Jeu libre", licence "CC BY-SA 4.0", no section.
  - notes (`keepNotes`): the first note at beat 2, then `beat = 2 + (ms -
    ms0) / 1000` (one beat per second at 60 bpm), rounded to one tick
    (`TICK`). Length 1/2 beat, shorter when the same string sounds again
    before its end, 1/16 beat at least. One string twice at one beat is one
    note.
  - the sound (`clip`, `trimWindow`): from 1 s before the first note to 2 s
    after the last note, inside the ring, as a WAV (`encodeWav`, 16 kHz) in
    the IndexedDB store `takes` (`putTake`): `{ wav, startBeat, bpm: 60 }`,
    where `startBeat` is the beat of the first sample (1 when the full second
    exists).
  - the notes of the buffer are cleared, the tab "Mes disques" of the
    repertoire and the "Séance du jour" update at once, toast "Gardé dans
    Mes disques.". When IndexedDB fails, the draft stays without sound:
    "Gardé dans Mes disques, sans le son : ce navigateur n'a pas pu
    l'enregistrer.". When `localStorage` refuses the write,
    nothing is kept and the buffer stays: "Le jeu n'a pas pu être gardé :
    l'espace de stockage est plein ou bloqué.".
- A draft disc with a take: its menu "Options du disque" starts with "Écouter
  la prise" (an audio element with the WAV; "Arrêter la prise" while it
  plays). The take is read when the disc opens; another disc stops it. While
  it plays, the microphone ignores the strings heard.
- Help, tab "Mes disques": "Micro actif et sans leçon, l'appli retient vos
  3 dernières minutes. Le bouton « Garder ce que je viens de jouer » (le
  disque) en fait un brouillon de Mes disques, avec le son, que « Écouter la
  prise » fait entendre."

### Record what I play

The learner records what they play, to listen to it, share it or keep it.
One button of the floor, a clock, then the dialog of the take.

- Button "Enregistrer" (`#rec`, `.ibtn` of the floor, in `.recbox`): the
  first of the play buttons (`.transport`). The play buttons are in balance,
  3 on each side of "Jouer": "Enregistrer", "Mode attente", "Reprendre au
  début", then "Jouer", then "Boucle", "Écouter la leçon", "Métronome". The
  same order in all layouts; "Jouer" stays at the centre of the bar. Under
  720 px wide in phone landscape the arrival of the notes goes on its own
  row.
  - `aria-label` and tooltip: "Enregistrer (Maj+R)" at rest, "Arrêter
    l'enregistrement (Maj+R)" during the count-in and the take.
    `aria-pressed` follows. Icon: a ring in the colour of the other icons around a full disc in `--rec` at rest (a token,
    light and dark, 3:1 at least on `--floor`), a square on the pressed disc
    during the take.
  - Clock (`#recclock`, `aria-live="off"`): under the button, in the free
    height of the row, mono font. It shows only during the count-in ("3",
    "2", "1") and the take ("0:42", `clockText`). During the take a dot in
    `--rec` before the time pulses (opacity, 1.6 s); reduced motion stops it.
    It never moves the other buttons.
  - Tuner screen: inactive ("Inactif pendant l'accordage"), as the play
    buttons. The floor hides on a phone.
- Start (click, Shift+R): the source is fixed at the start.
  - Microphone on (`micState !== 'off'`): the blocks of the microphone after
    the gain `micGain` (`onSamples`), at `mic.sampleRate`.
  - Else the sound of the app: `audio.capture` (the output of the body filter,
    so the metronome and the count-in clicks are not in the take), at the
    sample rate of the audio context. When the sound of the valiha is off
    (`#sound`), the start turns it on (the same click) with the toast "Son de
    la valiha activé pour l'enregistrement.". No AudioWorklet: toast "Ce
    navigateur ne permet pas d'enregistrer. Utilisez un navigateur récent.".
  - Setting `recCount`: 3, 2, 1, one second apart, a metronome click on each
    (accent on 1), the number at the place of the count-in of the lessons
    (`showCount`) and in the clock. A click on the button cancels it. Nothing
    is captured.
  - The source follows the microphone. The microphone turns on during a take
    of the sound of the app: in the count-in the take only changes its source;
    else what the app captured goes and the take starts again on the
    microphone, with the toast "L'enregistrement recommence au micro.". The
    microphone turns off during a take of the microphone: the take stops.
- During the take:
  - the sound goes in `Int16Array` blocks (half the memory of `Float32`),
    joined at the stop. A take of the microphone then goes through
    `cleanSound` (`record.js`): spectral noise reduction, make-up gain, a
    limiter and normalisation to -1 dBFS. The sound of "Garder ce que je
    viens de jouer" goes through it too; a take of the sound of the app does
    not.
  - each string of `press()` (touch, keys, MIDI, microphone; not the count-in)
    is `{ string, ms, velocity, by: 'player' }`: the string of the valiha of
    the learner, ms from the first sample. Each note that listen mode plays is
    `{ string, ms, velocity: 100, by: 'app' }`, at the time of its sound in
    the take: the time of the pluck with the sound of the app, the pluck plus
    `audio.latency` with the microphone (the speakers give it). "Garder"
    keeps both kinds: both are in the sound of the take. Microphone: `real` of a string heard is the time of
    its attack sample, on the same clock as the first sample (exact to the
    sample). Sound of the app: the audio time `now` of the pluck minus the
    audio time of the first sample (the clock of the captured samples).
  - a lesson that plays (also in listen mode) gives the take its title
    (`rec.lesson`: `{ id, title, artist }`).
    `scored`: it played out of listen mode; at the stop, its accuracy when
    notes were judged (`scorer.stats()`). `listened`: it played in listen
    mode.
  - the journal of the screen (`recView`), for the video:
    `[time, kind, args]`. Kinds: the calls of the ring (`light`, `wrong`,
    `guide`, `finger`, `mark`; a wrapper on the ring object, `journaled`;
    `guide` returns false when nothing changed, then no entry), `bump`
    (`[i, strength, follow]`, the membrane and the pulse of the note name,
    also with effects off or reduced motion), `notes` (`[drawn, beat]`, a
    reference to the notes of the lesson, when they change), `waiting` (the
    held note ids, when they change), `grade` (`[note id, grade]`, when the
    grade of a note that the radial lanes can draw changes; a grade of
    before the take gets a time 10 s earlier), `lyrics` (`[lesson.lyrics,
    lesson.notes]`, the aligned lyrics and the notes of the lesson, when the
    lesson object changes; `[]` for a lesson with no lyrics; `rec.song`
    holds the last one). Each frame adds its song time
    drawn (`frames`: time, song time). At the start the guide on the screen
    is the first entry. The time is the time of the sound in the take: the
    attack of a string heard on the microphone (`viewAt`), else now; in
    listen mode with the sound of the app, now minus `audio.latency` (the
    screen shows a note when the speakers give it, the take has it at the
    pluck). Times are `performance.now()` during the take; at the stop they
    become ms from the first sample (`perf0`: the `performance.now()` time
    of the first sample).
- Stop: the button, Shift+R, 10 minutes (`MAX_S`, toast "Enregistrement
  arrêté : 10 minutes au plus."), the microphone that turns on or off (a new
  source; not the step from "wait" to "on"), the tuner screen, a hidden page.
  The dialog of the take opens (a hidden page: when it comes back). A take
  under 0.5 s opens nothing: toast "Prise trop courte.". A lesson that plays
  pauses when the dialog opens.
- Dialog of the take (`#recdlg`, the component of `#diskdlg` and `#instdlg`,
  480 px wide at most, no scroll at 360 x 740 and 390 x 844). Four tabs in
  the header (`#rectabs`, `.set-tabs`, `bindTabs`): "Son" (`#recaudio`,
  points 3 to 5), "Vidéo" (`#recvideo`, point 8), "Contenu" (`#reccontent`,
  point 9) and "Textes" (`#rectexts`, point 2 and point 10). The panels take
  the same cell: the dialog keeps its size from one tab to the other (the
  tallest is "Contenu"). The dialog opens on "Son".
  1. Title "Prise du 11 déc. à 21 h 30" (`takeTitle`, the format of
     `keepTitle`), and the cross "Fermer".
  2. Field "Titre" (tab "Textes"): the title of the lesson that played, in
     listen mode too, and its artist after a comma when the lesson has one
     ("Frère Jacques, Traditionnel"), else "Jeu libre du 11 déc. à 21 h 30". It names the
     files, the kept draft and the video.
  3. The lesson that played: "<title> : précision 92 %" when notes were
     judged, else "<title> : écoute de la leçon" after listen mode. No line
     otherwise: the field "Titre" already has the title. The `source` of the
     kept draft is the same line.
  4. The waveform (canvas: peaks in `--fg`, a veil of `--surface-2` out of
     the trim, the playhead in `--bamboo`, colours read at each draw, again
     on a change of the system theme). Two trim handles over it: two
     `<input type="range">` (step 0.05 s, "Début de la prise", "Fin de la
     prise", `aria-valuetext` "0:42"). Start: `trimBounds` (first to last
     sample over 0.02, plus 0.3 s). The take keeps 0.1 s at least.
  5. "Écouter" / "Pause": an audio element with the WAV of the trimmed part.
     It stops "Écouter la prise" of a disc; the microphone ignores the strings
     heard while it plays. The length of the trimmed part ("0:42").
  6. Actions (icon and verb). "Partager" and "Télécharger" act on the file of
     the active tab (`renderRecActions`): the WAV on "Son", the video or the
     card on "Vidéo", "Contenu" and "Textes" (point 8).
     - "Partager": `navigator.share({ files: [WAV], title })` when
       `navigator.canShare({ files })` is true; else inactive with the
       tooltip "Ce navigateur ne sait pas partager un fichier. Utilisez
       Télécharger.". `AbortError` is ignored; another error: toast "Le
       fichier n'a pas pu être partagé. Utilisez Télécharger.".
     - "Télécharger": a link with `download`,
       `valiha-<slug>-YYYY-MM-DD-HHhMM.wav` (`fileName`: lower case, no
       accents, hyphens, 40 characters at most; no title: no slug).
     - "Garder" (tooltip "Garder dans Mes disques"): as `keepPlay`. The
       strings go on the reference tuning of the key of the valiha
       (`refString`), `takeNotes` keeps those of the trimmed part
       (`keepNotes`, `startBeat` as `trimWindow`), `freeDraft` with the
       title of the field and, after a lesson with judged notes, `source` =
       the line of point 3. Same toasts and same errors as `keepPlay`; the dialog closes.
       Inactive with no note in the trimmed part ("Aucune note jouée dans
       cette prise.") and in the studio preview ("Les prises ne sont pas
       gardées dans l'aperçu.").
     - "Supprimer" (trash icon), the cross and Escape (`closeTake`): the
       dialog of the app asks first (`ask`): "Supprimer la prise ?", "Elle
       n'est pas gardée dans Mes disques. Ce que vous n'avez ni téléchargé
       ni partagé sera perdu.", buttons "Annuler" and "Supprimer". On
       "Supprimer" the dialog closes, the take goes, toast "Prise
       supprimée.". After "Garder" the dialog closes with no question.
  7. The WAV is the trimmed part, mono 16 bits, at the sample rate of the
     source (`encodeWav` takes the `Int16Array` as it is).
  8. Tab "Vidéo" (`recvideo.js`): a video of the screen during the take, to
     share on a messaging app.
     - Format: `videoFormat()`, the first of `video/mp4;codecs=avc1.42E01E,
       mp4a.40.2`, `video/mp4`, `video/webm;codecs=vp9,opus`,
       `video/webm;codecs=vp8,opus`, `video/webm` that `MediaRecorder`
       accepts, with `HTMLCanvasElement.captureStream`. File:
       `fileName(title, date, 'mp4' | 'webm')`.
     - Scene: the real ring of the screen, with the same drawings: `ring.js`
       (tube, rosette, strings and their names, pair zones, hand markers,
       hand pictures, guide of the fingers, flash of the strings),
       `membrane.js` and the radial lanes of `radial.js` (trails, approach
       circles, hit effects). Hidden copies of them replay the journal of the
       trim (`sliceJournal`) at the time of the sound. A bump of a string
       heard on the microphone follows the samples of the take. Then the note
       played at the centre (it grows with its level, `frameAt`), and the
       text.
     - Render of a frame: the copies live in a hidden iframe (out of the
       window, not `display: none`) with the style sheets of the page and
       `data-theme` of the chosen theme, `data-hands` and `data-chromatic` of
       the page. Each CSS animation and transition of the iframe (flash, pulse
       of the next string, finger, rotation of the hand markers, pulse of the
       note name) is paused and set to the time of the frame. The svg goes to
       an image with the computed style of each element in a `style`
       attribute (an svg in an image sees no style sheet). Its text is drawn
       on the canvas with the fonts of the page (an svg in an image has no web
       font). Only the texts that CSS shows are drawn: the notes of the pair
       zones only on a touch screen or with "Valiha chromatique", as on the
       screen, in `--muted`. The part that never changes (tube, rosette,
       centre disc, pair zones) is drawn once. The svg text and the texts of
       each top node of the rest are kept, and made again only for a node that
       changed since the frame before (a `MutationObserver` on the svg, or an
       animation in it, running or just ended); with no change the image of
       the frame before serves again. Over it: the svg of the frame (membrane, hands,
       strings), the names, the canvas of the radial lanes (`createRadial`
       with a fixed `size`), the note at the centre, the text. The radial
       effects start at the time of the grade (`gradeAt`), and the membrane
       runs on the clock of the take (`createMembrane(svg, tuning, clock)`,
       `draw()`).
     - Options of the render (`videoOptions(settings, { dark, acc,
       listened })`, at the stop of the take): the choices of the learner
       (setting `video`), else as the screen: `names` (true), `centre`
       (true), `membrane` and `lights` (setting `effects`; `lights` false
       hides the flash of the strings and the radial effects), `guide`
       (setting `handGuide`: palms and finger markers), `pics` (setting
       `handPictures`: hand pictures and their captions), `arrival` (`fall` and `out` give
       `'out'`, `in` gives `'in'`, `'none'`: no radial lanes), `theme` (the
       theme of the screen; `system` follows the system), `format`
       (`'square'` 1080 x 1080, `'vertical'` 1080 x 1920), `by` ("Joué par
       <name>", empty: no line), `duration` (true), `lyrics` (true: the band
       of the lyrics for a take of a lesson with lyrics), `lang` (`'fr'` | `'en'`,
       the interface language). Never kept: `title` (the field "Titre") and
       `subtitle` (null: the default subtitle of `videoWords` in the language
       of the video, "Précision 92 %" when notes were judged, else "Écoute de
       la leçon" after listen mode, else none; "": no line).
     - Language: the note names of the ring, of the pair zones and of the
       centre, "do ré mi" or "C D E" (`createRing(svg, tuning, sheet, lang)`,
       `noteName`), and the fixed words "Précision", "Écoute de la leçon" and
       "Joué par" (`videoWords`, `t(key, vars, lang)`). The title and a
       subtitle of the learner are never translated.
     - Layout (`layout`): the box of the ring with its radial lanes (700
       units of `ring.js`) takes 80 % of the width in the square format, 20 px
       from the top, the text under it, the line of the length and the
       signature at the bottom. Vertical: 92 % of the width, bigger text, the
       ring and the text in the middle of the height above the bottom line.
       The radial lanes are never cut. With lyrics (`layout(format, true)`,
       option `lyrics` and a `lyrics` entry with lines in the trim) the band
       (`BAND` = 3.1 times its font size, 36 px square, 56 px vertical) goes
       over the box of the scene: in the square format the scene is smaller
       by its height and the text under it stays at its place; in the
       vertical format the band joins the block in the middle. The band
       never covers the ring or the title.
     - Band of the lyrics (`band`, as `.lyrband` on the screen): at the song
       time of the frame (`songTime` of `frames`, the time at base tempo of
       the lesson), `bandAt` gives the lines. The line with its chords
       (`--font-mono`, `--muted`) over the syllables, the syllable of that
       time underlined, then the next line in `--fg` at 60 % (as `.lyrband .nx`) with no chord. The
       syllables that started take the colour of their note (the
       `--note-*` token of the highest string of their onset, `syllableNotes`),
       as in listen mode: no grade in a video. The others are in `--fg`. A
       line too wide gets a smaller font, never an ellipsis. With the
       option `lights` ("Lumières"), each syllable plays the hit animation
       of the screen at its start (`zapAt`, `sparks`): it grows from its
       centre, glows (`shadowBlur`), shakes (1 px at a 20 px font) and its
       bolts jump out; then it goes back to its size. The age of the animation is on
       the clock of the video: `reachedAt(frames, ms, start, within)` gives
       the ms of the trim when the song time came to the start of the
       syllable (as `songTime`; `-Infinity` before the first frame, after a
       jump of the song time of more than 0.5 s, or more than `within` ms
       ago), so each render gives the same image. The chords do not move. The lyrics are
       never translated. A take with lessons one after the other shows the
       lyrics of the lesson of each frame. An old take (no `lyrics` entry)
       or a lesson with no lyrics: no band, the same layout as before.
     - Text at the bottom: the title on one line (ellipsis), the subtitle,
       "Joué par <name>", the length "0:42" when `duration`, and always the
       signature: the emblem and "valiha.mg".
     - Debug: `localStorage.setItem('valiha.debug', 'video')` logs the mean
       time of a frame in the console, for the poster and for the video.
     - Panel: the preview (`#recposter`, square or vertical as the format,
       scaled by CSS into the height that "Contenu" leaves), "Créer la vidéo", then during the making a
       `<progress>`, "0:12 / 0:42" and "Arrêter" (an `AbortController`).
       Text under it: "Gardez la page ouverte pendant la création.". The
       making runs in real time, with no sound out of the speakers
       (`MediaStreamAudioDestinationNode`). At the end a `<video controls
       playsinline>` of the file takes the place of the preview, and
       "Recréer" makes it again.
     - The preview comes on "Vidéo", "Contenu" and "Textes" (on "Contenu"
       and "Textes" it makes the card for "Partager" with no video format).
     - Input (`takeScene`): the WAV of the trimmed part, its events and its
       journal in ms from the start of the trim (strings of the valiha of the
       learner), its samples, the options with the field "Titre", the length
       of the trimmed part. A new trim or title drops the video (back to
       "Créer la vidéo"). The preview comes 0.15 s after the last change. Closing the dialog stops a making and
       frees the object URLs.
     - Error other than `AbortError`: toast "La vidéo n'a pas pu être
       créée. Partagez le son.".
     - "Partager" and "Télécharger": the video file. Inactive with no video,
       tooltip "Créez d'abord la vidéo.". `canShare` is tested with the real
       file.
     - No video format: the tab is "Image" and shows the share card
       (`makePoster`: the scene at the top of the strongest note, PNG), made
       when the tab shows. "Partager" sends the WAV and the PNG together when
       `canShare` takes them, else the PNG alone, else inactive.
       "Télécharger" gives the PNG. Inactive until the card is made: "L'image
       est en cours de création.".
  9. Tab "Contenu": check boxes "Noms des notes sur les cordes", "Note jouée
     au centre", "Membrane", "Lumières (traînées, éclairs, explosions)",
     "Position des mains sur le cercle" (palms and finger markers), "Illustration
     des mains" (hand pictures and their captions), as the two settings of the
     same names; choices (`.set-choices`) "Arrivée des notes"
     (Extérieur, Intérieur, Aucune), "Thème" (Clair, Sombre) and "Format"
     (Carré, Vertical) side by side (`.set-pair`), "Langue" ("Français (do,
     ré, mi)", "English (C, D, E)"). Each control is named `rv-<key>` of the
     options.
  10. Tab "Textes": "Titre" (point 2), "Sous-titre" (the default subtitle of
      the video until the learner writes in it; a new language changes it
      while it is the default), "Joué par" (60 characters at most), the
      radio group "Position des textes" (`place`, `layout` of recvideo.js):
      "Sous l'anneau" (`under`, the default: under the scene, from the left
      margin), "En haut, centrés" (`top`: the title, the subtitle and "Joué
      par" centred at the top, the scene under them), "En bas, centrés"
      (`bottom`: centred just above the foot line); the foot line (duration,
      signature) does not move. Then check
      boxes "Durée" and "Paroles" side by side (`.set-pair.set-checks`, so
      that the tab keeps its height; "Paroles", `#reclyrics`, shows only
      for a take with a `lyrics` entry with lines), and the fixed line "Signature", the emblem and "valiha.mg".
  A change in "Contenu" or "Textes" goes to the options of the take, to the
  setting `video` (not the subtitle), drops the video and draws the preview
  again (after 0.15 s).
- Help, tab "Mes disques": "Le rond rouge (Maj+R) enregistre votre jeu.
  Ensuite : écouter, rogner, partager, télécharger, garder ou faire une
  vidéo.". Tab "Touches": "Maj R Enregistrer". The tab "Mes disques" is the
  longest of the help: at 360 x 740 in French it fills the help with 0 px to
  spare, so a new text there needs a shorter text elsewhere.

### Tuner screen "Accorder"

A mode of the main screen, as in a guitar tuner app. The root `.app` has
`data-mode="tune"`. The ring stays. The tuner panel `#tuner` takes the
place of the content of the sheet (on a computer on the right, on a phone on
top). The lesson pauses: the count-in stops, the transport buttons are
inactive with the tooltip "Inactif pendant l'accordage", the floor track
(chips, overview, time) is `inert`, the
shortcuts do nothing, and the ring shows no guide. Escape or "Terminer"
ends the mode, and the ring goes back to its normal role.

- Ways in: the header button "Accorder" (tuning fork icon, next to the MIDI
  button, also on a phone; `aria-pressed`, a second click ends the mode),
  "Accorder…" in the menu of the valihas, a new valiha, the button
  "Accorder" of the group "Accordage" of "Réglages" (it shows "<name>, n
  cordes : accordage standard" or "... : 3 cordes changées"). The click is the user gesture: the microphone
  starts at once.
- Two ways, in a segmented control at the top, saved as `way`:
  - "L'appli suit mon valiha" (`follow`, default): a pitch that stays
    within 10 cents for 200 ms (`createStable`) becomes the pitch of the
    current string. The status shows "Corde 3 réglée : ré 4 −18 cents".
    After 700 ms the next string is current. A pitch within half a tone of
    the string just recorded is that string, still ringing: it is ignored.
    A wrong string is not taken (`expectedPitch`): the first string set in
    the session may be up to 6 semitones from its reference; each next one
    must be within 0.8 semitone of its reference plus the median offset of
    the strings already set. Else the panel shows "Est-ce bien la corde 5 ?
    On attend environ ré 4" and nothing is saved. A string tuned more than
    0.8 semitone away from the others (another mode) is set by hand.
  - "J'accorde mon valiha" (`tune`): a classic tuner. The target is the
    pitch of the string in the app. The needle is green
    (`--pal-default-left`) within ±5 cents, and the gauge shows this zone.
    After 1 s in tune, the next string is current. Nothing is saved.
  - The next string is the next one in pitch order that is not set yet.
    When all are set: "Accordage terminé : n cordes réglées", the button
    "Essayer au micro" (`#tun-try`, next to "Terminer") shows, and the
    detection stops until the learner chooses a string. "Essayer au micro"
    closes the screen and starts "Jouer au micro" (free try on the ring).
- Top of the panel: "Valiha" with a list of the valihas (a choice changes
  the valiha at once, the microphone stays on) and the menu button
  "Gérer": "Nouveau valiha…", "Renommer…" (the same dialog with the name
  only, "Renommer"), "Dupliquer" ("<name> (copie)", it becomes current),
  "Supprimer…" (the dialog of the app asks to confirm: "Supprimer le valiha
  « <name> » ?", "Son accordage est perdu. Les leçons et la progression
  restent.", "Annuler", "Supprimer"; inactive for the predefined valihas "Valiha
  en Do" and "Valiha en Sol", with the tooltip "Valiha prédéfini :
  impossible de le supprimer. Dupliquez-le pour en faire un autre.").
  Each action acts on the current valiha.
- Panel, top to bottom, with no scroll: the instruction "Pincez la corde 3
  de votre valiha" and the name of the string in the app with the hand dot
  ("ré 4", plus the cents and "réf. ré 4" when the pitch is not the
  standard one), and the segmented control "Main : gauche / droite" that
  sets the hand of the current string (it goes under the name when the line
  is short); the
  heard note and its cents ("ré 4 −18 cents"), "Aucune note" in silence,
  "Est-ce bien la corde 5 ? On attend environ ré 4" out of the tolerance
  (`follow`), "Trop loin de ré 4 : vérifiez la corde" more than 6 semitones
  from the string (`tune`); the gauge from −50 to +50 cents with a centre line and a needle;
  the status line; one numbered button per string (set, current, to do),
  in pitch order, in one row up to 12 strings, else in two rows; a click
  chooses the string; "Écouter la note de l'appli" ("Écouter" on a
  phone), "−1/2 ton", "+1/2 ton" and "Réglage fin" (−50 to +50 cents, with
  its value) for the current string; "Tout décaler" with "−1/2 ton" and
  "+1/2 ton"; "Rétablir l'accordage standard" (pitch and hand of
  `defaultStrings(n, keyOf(valiha))`, the standard strings in the key of the
  valiha; asks to confirm, then "Annuler" in its place for 6 s, in the same
  cell, so nothing moves; inactive when the tuning is standard);
  "Terminer"; the help line "Les leçons gardent les mêmes cordes. Seul le
  son change.". A pitch stays within 12 semitones of the standard pitch of
  its string plus the transposition of the valiha (`transposeOf`), and in
  24 to 108 ("Tout décaler": 24 to 108 only): a button that would go further is inactive,
  its tooltip says why.
- The heard pitch goes to `nearestOctave` of the expected pitch of the
  string (`expectedPitch`, `follow`) or of the target pitch (`tune`).
- Debug: with `?debug` in the URL, the button "Enregistrer 20 s (WAV)"
  (`#tun-rec`) shows in the panel. The tuner then opens the microphone with
  `onSamples`. A click records 20 s of the raw input (no gain), then
  downloads `valiha-micro.wav` (`encodeWav`, mono, 16 bits). The text is
  "Enregistrement en cours" meanwhile. Use: a real recording of a valiha
  becomes a test of `hear.js`.
- Ring: the current string has a still bamboo ring (class `cur`,
  `ring.mark(i)`). A touch on a string, a computer key or a MIDI note
  chooses the string and plays its note in the app. No score, no lesson.
- App sound: the tuner never mutes the app. Its own plucks play also when
  the valiha sound is off. After each sound of the app (Écouter, a half
  tone, the fine slider, a string of the ring), the detection ignores the
  microphone for 1.2 s and starts again from zero (`createStable` reset).
  "Écouter la note de l'appli" lights the string on the ring.
- Microphone errors: the message lies over the heard note and the gauge,
  which keep their place, with "Réessayer" on its right (not on a page that
  is not secure). Two lines at most, the full text in the tooltip. The
  tuning by hand stays possible.
- Nothing moves (2026-12-09): the heard note, the status line and the name
  of the string are one line of fixed height, cut with an ellipsis, the
  full text in the tooltip. "Essayer au micro" keeps its place when it is
  hidden. The hand control goes under the name only from the width of the
  panel, never from the length of the name.
- Reference: "réf." and the limits of 12 semitones use
  `defaultStrings(n, keyOf(valiha))`.

### Focus mode

- Header button "Mode focus" (`#focus`, icon of a viewfinder, next to
  "Plein écran", also on a phone). Two levels. A click goes from off to
  focus, then to focus total, then to off. Each click saves the setting
  `focus` (`false`, `true`, `'full'`) at once; `applySettings` sets the
  root `data-focus` (empty value, or `"full"`). `aria-pressed` is true at
  the two levels. Label and tooltip give the action of the next click:

  | Level | Label and tooltip |
  |---|---|
  | Off | "Mode focus : le valiha seul" |
  | Focus | "Focus total : le valiha et les commandes seuls" |
  | Focus total | "Quitter le mode focus" |

- Focus: the header and the floor stay. No effect on the tuner screen
  (the tuner panel needs the sheet).
- Radial modes: no cabinet, no lectern. The ring is at the centre of the
  room, as large as the room allows with no scroll: on a computer
  `min((100dvh - 25.1rem) * 0.88, 100vw - 4.8rem)` (0.88: the lanes go out
  to 340 units of 300 and stay in the room; 25.1 rem: the header and the
  floor). The
  indicators stay at the centre of the ring. The sheet stays as a clear
  layer over the room with no paper, no title and no ledger, so that the
  states, the run summary and the toast still show.
- "Tombent": no cabinet. The sheet with the lanes is the main view: the
  lectern is up to 100 rem wide and 1 rem lower than the room. The valiha
  is a miniature of 22.8 rem (40 %) on its left, about at the level of the
  bridges, still playable (touch, keys, MIDI, microphone). No hand
  captions on the miniature.
- Phone portrait: radial modes, the ring takes all the room; "Tombent",
  the sheet keeps the lanes and the next string (no title, no ledge), the
  ring under it is 40 % of its normal size. Phone landscape: radial modes,
  the ring takes all the room; "Tombent", the ring on the left is 40 % of
  the room height, at the bottom, next to the sheet. The "Parcours" button
  still opens the path drawer.
- On a computer the night light no longer follows the lamp (the cabinet
  is hidden): it is at its default place.
- Focus total (root `data-focus="full"`, never on the tuner screen), all
  arrival modes, computer and phone:
  - The band of the lyrics (section "Lyrics and song card") at the top of
    the room, centred, with the next line. The tube gives it its height
    (`--lyrh`, a padding at its top): the ring and its radial lanes (their
    size comes from the container units of the content box) stay under it.
    Computer: 4.8 rem from each side, clear of the focus button. Phone
    portrait: under the focus button, the width of the room. Phone
    landscape: hidden (no free place over the ring).
  - Shown: the ring section (ring, hand pictures, membrane, radial lanes,
    centre HUD), the bottom bar of the floor (the tempo row, the eye, the
    play controls, the sound, "Taper le tempo", the version: 4 buttons on
    each side of "Jouer" on a phone too), and the `#focus` button at the
    top right to leave. The focus button is at half opacity, so that it
    does not take the eye; full opacity on hover and keyboard focus.
  - Hidden: the other content of the header, the cabinet and its phone
    drawer button, the room motes, the offline badge, the lectern and the
    sheet content, the track row of the floor (sections, comments, clock,
    overview strip).
  - The sheet stays as a clear layer that lets clicks through, so that the
    state panel, the run summary and the toast still show.
  - "Tombent" too: the next string and the count-in show at the centre of
    the ring (`.ringhud`, `.ringcount`).
  - The ring is as large as the room allows, at the centre, with no page
    scroll. "Jouer" (`#play`) is at the horizontal centre of the screen.
- Phone portrait (2026-12-11): in focus in the radial modes and in focus
  total, the ring is at the bottom of the room, near the thumbs, with the
  same size. A margin of 6 % of the ring box under it keeps the radial
  lanes in the room. In the radial modes the ring of focus total has the
  rule of focus (`min(100cqw, 100cqh * .94)`, not 88 % of the room): 366 px
  at 390 x 844 in both levels, also with the band of the lyrics.
- Focus total on a portrait screen, any width (2026-12-12): the band over
  the ring (`#fband`, app.js "Focus total on a portrait screen", style.css
  after the focus rules). Landscape: no band, nothing changes. Hidden with
  no lesson (the attribute `hidden` until the first lesson), under a state
  panel and on the tuner screen. The band starts 0.4 rem under the focus
  button (`--fbt`: 4.6 rem into the tube on a phone, where the button is
  4.4 rem high; 3.8 rem over 960 px wide, where it is 3.6 rem). The tube
  gives it a fixed height (padding `--fbh`: `--fbt` plus 14 rem, the rows
  and the place of "Calibrer"): the ring and its radial lanes keep the
  rest. Nothing moves when the notes change. The three rows have the same
  side margins (1.2 rem, the padding of the room): their centres are at the
  centre of the screen (195 px at 390 x 844, measured). Top to bottom:
  - Song map ("Carte du morceau", `role="group"`): a bar of 0.8 rem in a
    row of 4.4 rem, the width of the band. One button per section of
    `lesson.sections`, 24 px high, at
    its place on the lesson time (as the section chips). Accessible name
    and tooltip: the section name. The bar of a section is tinted with
    `--bamboo` by its accuracy in the current run (`scorer.accuracyIn`,
    `--p`); with no judged note (or in listen mode) it is empty, with a
    `--muted` edge. The current section (`sel`) is outlined
    (`aria-pressed`). A playhead mark (`#smhead`) follows the song time.
    A tap on a section selects it (`selectRange(k)`) and turns the loop on
    (`setLoop(true)`). A tap on the selected section goes back to the
    whole lesson (`selectRange(-1)`) with no loop. A lesson with no
    section keeps the place of the map, empty.
  - Note thread (`#thread`, `aria-hidden`): the current group (first,
    larger and bold), then up to 7 next groups (`firstGroup`). Each note
    shows its name with the octave in `<sub>`, in the colour of its note
    (`noteColor`), and the letter of its finger under it (`fingersFor`
    with `settings.fingering`, `FINGER_LETTERS`). One column of 3 em per
    note. The gap of two groups (`threadX`, score.js) is 4 em per beat, at
    most 2 beats, at least the width of the group before: the names never
    overlap. A group that does not fit is hidden. The visible groups are
    centred: all groups move by half of the free room (the width of the
    thread less the right edge of the last visible group). Made again from
    `updateGuide` only when the groups, the valiha, the fingering method
    or the width change. A group keeps its element and slides to its new
    place (transition of `translate`, none with reduced motion). While
    the thread shows, `#hudnext` ("puis ...") is hidden at the centre of
    the ring (its place is kept).
  - Early or late bar (`aria-hidden`): "tôt" on the left, "tard" on the
    right (the same width, 4 em), a centre mark (perfect) at the centre of
    the screen. Each hit with an offset (`onHit`; none
    in wait mode, none in listen mode) leaves a tick at its offset: the
    half width is `WINDOWS.good`, a later offset stays at the end. Tick
    colour: `--bamboo` for "Parfait", `--fg` for "Bien". A tick fades in
    3 s; with reduced motion no fade and the last 12 stay. The app keeps
    the last 20 offsets; a new lesson clears them. `timing` (score.js)
    gives the place of the tick and the mean of the last 12 offsets in
    real ms (`lesson.bpm / bpm`). When that mean is more than 40 ms
    (`DRIFT`) early or late, the button "Calibrer" (tooltip "Calibrer la
    latence") shows under the right end of the bar, out of the flow
    (`position: absolute`, 0.4 rem under the bar): it never takes width
    from the bar. Its place is kept (`visibility: hidden`). It pauses
    the lesson, clears the offsets and opens the settings on the tab
    "Micro et MIDI", with the latency offset and its "Calibrer" button.
- With the band of the lyrics in focus total on a portrait screen, the
  band of the lyrics keeps its place at the top. Only the early or late
  bar shows, right under it (at `--lyrh`; the padding of the tube is
  `--lyrh` plus 5.6 rem, the bar and "Calibrer"). On a phone the band of
  the lyrics starts at `--fbt`, 0.4 rem under the focus button. No song map, no note thread, and `#hudnext`
  stays at the centre of the ring.

### Reduced motion

`prefers-reduced-motion`: no particles, ripples, vibration, fade or pulse,
no toast or count-in animation. In the room: the flame of the lamp, its
glow and the dust stop (no dust at all), the platter of the record player
does not turn, the bookmark does not move, a disc turns to face the learner
with no transition. Notes still move (they are the content), also on the
radial lanes; there a hit note goes at once and the dimmed lanes change at
once. The judgement at the centre of the ring shows with no motion; the
series does not pulse. A hit syllable of the band of the lyrics only takes
its colour: no growth, glow, shake or bolts. The note thread of focus total does not
slide, and the ticks of the early or late bar do not fade: the last 12 stay.

### Phone layout (960 px wide or less)

- One screen, no page scroll, no horizontal scroll (`100dvh`), as the
  capture `e-pupitre-disques-light-out-390.png`. Checked at 390 x 844 and
  390 x 700.
- Portrait, top to bottom: header on two rows ("Valiha", the valiha,
  "Précision"; then "Parcours", "Entrée", "Accorder", "Mode focus",
  "Réglages", the lamp, "Aide", 44 px targets), the sheet with the lanes on
  its bamboo ledge, the ring (`min(88vw, 33dvh - 3rem)`), the floor (19.1
  rem): "Tout", the comment button and the version button (an icon, its
  place kept with one layer), then the chapters of the sections; the time and the overview
  strip; the bottom bar on 2 rows, with "Jouer" (60 px) at the centre of
  the floor.
- Bottom bar in portrait (2026-12-12). Row 1: the tempo alone, centred
  over "Jouer"; "Garder ce que je viens de jouer" on the left when it
  shows. Row 2: 4 buttons on each side of "Jouer": the eye, "Enregistrer",
  wait mode, "Reprendre au début"; "Jouer"; loop, "Écouter la leçon",
  "Métronome", "Taper le tempo". "Jouer" is at the centre of the screen:
  the side columns have the same width, the eye and "Taper le tempo" too.
  Widths in px of row 2: at 390, 288 at the centre and 36 in side columns
  of 37; under 380 px the buttons are 32 px (264 at the centre, 32 in 34).
  Row 1 at 390: the tempo 134 at the centre. Checked at 390 and 360: no
  overflow, no wrap.
- Radial modes in portrait: the sheet takes the height of its content and
  the ring the rest of the room (at least `24dvh`). The
  next string is at the centre of the ring; on the sheet "Précision par
  passage", then the
  sections on a line that wraps (name, a 30 px bar, value), then "Record de
  la leçon". With 2 sections the ring is larger than in "Tombent": about
  347 px for 248 at 390 x 844, 245 for 173 at 390 x 700 (computed from the
  sizes before 2026-12-09: the control under the ring gave back 3.6 rem,
  the floor took 2.1 rem more). The ledger scrolls inside only when the
  sheet is too short for it.
- Hidden on a phone: the header buttons "Studio enseignant", "Plein écran",
  MIDI and "Jouer au micro" (the button "Entrée" has both), the hand
  captions (the hand pictures stay), the sound button, the lectern legs,
  the dust. Under 390 px the "bpm" unit is hidden (the tooltip keeps it).
  Under 760 px high the instruction is hidden and the ring is
  `min(84vw, 29dvh - 3rem)` (lanes about 107 px high at 390 x 700).
- Path drawer: the "Parcours" button opens the cabinet (notebook, lamp,
  record player, the "Séance du jour" and the button "Tout le répertoire")
  plus "Studio enseignant" and "Plein écran". The drawer has the height of
  the screen: at 360 x 740 and 390 x 844 it does not scroll. It scrolls
  inside only when the screen is lower than the cabinet (phone landscape;
  one scroll bar, no page scroll). The focus goes to the current lesson
  (`[aria-current]` in `#lessons`), else to the first button. Escape, the
  backdrop or a choice of lesson closes it. The repertoire opens over it,
  full screen (section "Repertoire").
- Phone landscape (500 px high or less): header on one row, the ring on the
  left (as high as the room), the sheet on the right with no instruction,
  the floor at the bottom (13.7 rem): the track, then the bottom bar on one
  row ("Jouer" 60 px at the centre, no sound button): the eye, the play
  buttons, then the tempo and "Taper le tempo". No tempo row: it costs
  40 px of a room of 209 px at 844 x 390 (the ring goes from 205 to 165
  px). One row at 667 x 375 too.
- Tuner screen on a phone: no floor. Portrait: header, the sheet with the
  tuner panel (it scrolls on a short phone), then the ring in the rest of
  the height (at least 22 % of it). Landscape: a small ring on the left,
  the panel on the right in two columns. Touch targets are 44 px high.
- Tuner screen on a computer: the sheet grows to the top of the room and
  over the ledge; under 820 px high the panel is 88 % of its size.

## Mes disques

A learner keeps the pieces of the studio and the discs that other people
send, on the same device. No account, no server.

### Discs

- Drafts: each draft of `valiha.studio.v1` (same device, same storage,
  read with `loadStore` of `studio-model.js`) with one note or more and
  a tuning that the app has loaded (`valiha-16` or `valiha-16-sol`). Lesson:
  `draftToLesson(draft, refs.get(draft.tuning))`, id
  `brouillon-<uid>`, title the draft title or "Sans titre", sections with
  `start < end` only. Tag "Brouillon".
- Received discs: each entry of `valiha.disks.v1` that `parseLesson`
  reads with one note or more. Id `recu-<hash>`. Tag "Reçu". An invalid
  entry is left out; the app never stops on it.
- Newest first (draft `updated`, received `added`). The list follows the
  storage of another tab (event `storage`): the studio saves a draft, the
  tab "Mes disques" of the repertoire shows it.

### Tab "Mes disques" of the repertoire

- The discs are in the tab "Mes disques" of the dialog "Tout le répertoire"
  (section "Repertoire"), with its count. They are not on a level of the
  cabinet: no pile, no menu "+N".
- A disc is a line of the list: the dark typed tag "Brouillon" or "Reçu" in
  place of the roman number, the title, the key and the tempo, the record
  or "À découvrir", and "À rejouer" when `toReplay` is true. The search and
  the chips work as in the tab "Parcours".
- The button "Ouvrir un disque" (folder icon) is in the tab. It opens the
  file picker (`#diskfile`, section "Import").
- Empty tab: "Vos morceaux du studio et les disques reçus se rangent ici."
  with the link "Ouvrir le studio".
- A disc can also be a slot of the "Séance du jour": the current disc, or a
  disc to play again (section "Path: the cabinet").
- Not in the studio preview (`?preview`): no repertoire, no link, no import.
- Help, tab "Mes disques": Mes disques is a tab of "Tout le répertoire",
  "Ouvrir un disque" is in that tab; where the discs come from, how to
  receive one (a link, or "Ouvrir un disque" and a file), the button
  "Options du disque", "À rejouer" (3 weeks or more), and "Garder ce que je
  viens de jouer". The guided tour step "Votre parcours" says: "Votre séance
  du jour : reprenez la leçon en cours, rejouez une leçon ancienne ou passez
  à la suivante. « Tout le répertoire » (touche /) montre toutes les leçons
  et Mes disques. Votre progrès reste sur cet appareil."

### Play

- A click on its line or its sleeve opens the disc as a lesson: all modes,
  scoring, sections. The kicker of the sheet is "Mes disques". Progress goes to
  `progress.lessons[id]` with `recordRun`. A disc never changes the path,
  `firstToPlay` or "Leçon suivante" (hidden for a disc).
- Head of the sheet, on the right: the button "Options du disque" (only
  for a disc of Mes disques). Its menu: "Écouter la prise" for a draft with
  a take (section "Keep what I just played"); "Partager le lien"; then "Ouvrir
  dans le studio" for a draft (`studio.html?draft=<uid>`, same tab), or
  "Retirer de Mes disques…" for a received disc (dialog "Retirer ce disque
  ?", "« title » quitte Mes disques. Son record reste sur cet appareil.",
  "Annuler" or "Retirer"; then the toast "Disque retiré de Mes disques.").
  Removing the current disc goes to free play.
- "Partager le lien": `navigator.share({ title, url })` when it exists,
  else the clipboard and the toast "Lien copié.". A draft gives its files
  as the studio preview does (`lessonMeta`, `draftToMidi`, id "brouillon"
  and title "Sans titre" when empty, sections with `startBeat < endBeat`).

### Share link

- `<page URL without hash>#disque=<code>`.
- Code: the bytes `[1 (format)][length of the meta, 4 bytes big endian]
  [meta JSON, UTF-8][song.mid]`, compressed with
  `CompressionStream('deflate-raw')`, then base64url with no padding.
- Limits: a code of 100 000 characters at most, 262 144 bytes at most once
  decoded (the decoder stops as soon as it gets more).
- On start (and on `hashchange`), when the hash has `disque=`: the hash
  goes at once (`history.replaceState`), the code is decoded, the meta
  must have a title and a known tuning (`valiha-16` or `valiha-16-sol`), and `parseLesson`
  must give one note or more. Then the dialog with no inner scroll: the
  title, "Auteur" (when given), "Notes", "Durée", the buttons "Annuler"
  and "Ajouter à Mes disques" (focused). "Ajouter": the entry goes to
  `valiha.disks.v1` (`added` today), the disc opens. A disc already stored
  (same id) opens with the toast "Ce disque est déjà dans Mes disques.".
  A bad link: the toast "Ce lien de disque est abîmé ou incomplet."; an
  unknown tuning: "Ce disque demande un accord que l'appli ne connaît
  pas."; the app starts normally. The dialog comes before the guided
  tour.
- Id of a received disc: `recu-` and the 8 hex characters of the `crc32`
  (`studio-midi.js`) of its share code.

### Import

- "Ouvrir un disque" opens a file input (`.zip`, `.json`, `.mid`,
  `.midi`, several files). A `.zip` exported by the studio goes through
  `readZip`; else `lesson.json` and `song.mid` are read together. A file
  of more than 4 MB is refused. Then the same checks, dialog and add as a
  link (the id comes from the share code of the files). A bad file: the
  toast "Ce fichier n'est pas un disque lisible. Choisissez le .zip
  exporté par le studio, ou lesson.json et song.mid ensemble.".

### `app/src/disks.js`

Pure, no DOM. Imports `crc32` and `toBase64` from `studio-midi.js`.

- `DISKS_KEY = 'valiha.disks.v1'`. `TUNINGS = ['valiha-16', 'valiha-16-sol']`.
  `BAD_LINK`, `BAD_FILE`: the messages above.
- `encodeDisk(meta, midiBytes)`: async, the share code.
- `decodeDisk(code)`: async, `{ meta, midi }` (`midi` a `Uint8Array`).
  Throws `Error(BAD_LINK)` on any bad code (characters, length, base64,
  deflate, size, format byte, meta length, JSON, meta not an object, no
  MIDI byte).
- `shareUrl(meta, midiBytes, base = location)`: async, the share link.
  The studio calls it.
- `diskId(code)`: `'recu-' + 8 hex characters`.
- `metaProblem(meta, bad)`: `''`, `bad` (no object or no string title) or
  the message of an unknown tuning.
- `readZip(bytes)`: async, `{ meta, midi }`. Reads the end of central
  directory, the central headers (sizes, method, offset), then each local
  header. Methods 0 (store) and 8 (deflate, `DecompressionStream`), 262 144
  bytes at most per file. `lesson.json` and `song.mid` at the root or in
  the same folder of one level. Throws `Error(BAD_FILE)`.
- `fromBase64(s)`: `Uint8Array`.
- `loadDisks(storage)`: the valid entries of `{ list }` (id
  `recu-` and 8 hex characters, `meta` an object, `midi` and `added`
  strings). Never throws. `saveDisks(list, storage)`: `true`, or `false`
  when the storage refuses the write.

## Studio preview

The studio button "Essayer dans l'appli élève" writes `valiha.preview.v1`
and opens `index.html?preview` in a new tab.

- Value: `{ meta, midi }`. `meta` is the `lesson.json` object of the draft
  (`id` "apercu" and `title` "Sans titre" when empty, invalid sections
  removed). `midi` is the base64 string of the `song.mid` bytes.
- The app reads the key, decodes `midi`, calls `parseLesson(meta, bytes,
  reference)` and then `fitNotes` on the current valiha. The lesson plays
  and is scored like a normal lesson.
- The tag "Aperçu du studio" with the link "Retour au studio" shows in the
  header, and the sheet says "Aperçu" in place of "Leçon N". The "Séance
  du jour" shows only this lesson (kicker "Aperçu"). No repertoire, no
  key /.
- No progress is saved: no `practiceDay`, `recordRun`, `addPracticeTime`,
  no version (`saveVersions`), no record and no "Leçon suivante" in the summary. No guided tour, no
  storage toast.
- The comments of the draft show as comments of the teacher. The learner
  cannot write a comment there ("Commenter" is inactive) and the comments of
  the learner do not show.
- No key or a bad value: "Aucun aperçu à afficher. Ouvrez l'aperçu depuis
  le studio." with the link "Retour au studio".

## Offline

- `sw.js` precaches the app shell (`index.html`, `boot.js`, `style.css`,
  `settings.css`, manifest, icon, `brand/emblem.svg`, `vendor/Midi.js`, every module of
  `src/`), the studio files (`studio.html`, `studio.css`, `src/studio*.js`),
  `tunings/valiha-16.json`, `tunings/valiha-16-sol.json`,
  `lessons/index.json` and every lesson in
  `index.json`.
- Cache name `valiha-<VERSION>`. The deploy workflow sets `VERSION` to the
  short commit id at each deploy; the new worker deletes the old caches.
- Network first for pages (navigations and `index.html`) and for
  `lessons/index.json`, with the cached copy as fallback: a new lesson of the
  path shows at the next load, also when `VERSION` does not change (local
  server). Cache first for the rest. Google Fonts responses go to
  the cache on first load.
- `cache.addAll` fails when one file of the list is missing: add each new
  file of `app/` to `SHELL`.
