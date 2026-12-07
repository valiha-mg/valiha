# Teacher studio: contract

The studio is the page `app/studio.html` of the same PWA. A teacher writes a
lesson on the 16 strings, listens to it, sees it as the learner sees it, and
exports the lesson folder for the library (`valiha-library/FORMAT.md`,
format version 1). The studio needs no account and no server.

## Files

| File | Role |
|---|---|
| `app/studio.html` | Page: header, drafts panel, toolbar, roll, form tabs, preview panel, dialogs, menus. |
| `app/studio.css` | Studio rules only. Tokens, fonts, `.btn`, `.ibtn`, `.pill`, `.label`, `.popover` come from `style.css`. Hand palette from `settings.css`. |
| `app/src/studio.js` | Page logic: drafts, autosave, form, sections tab, transport, preview, import, export, menus, drop zone. |
| `app/src/studio-roll.js` | Piano roll on one canvas (`createRoll`). |
| `app/src/studio-model.js` | Pure: draft, commands, undo history, snap, clipboard, validation, `draftToLesson`, storage. |
| `app/src/studio-midi.js` | Pure: `readMidi`, `bestShift`, `nearestString`, `mapNotes`, `draftToMidi`, `lessonMeta`, `lessonJson`, `lessonToDraft`, `crc32`, `zipStore`, `toBase64`, `pitchLabel`. |
| `test/studio-model.test.js`, `test/studio-midi.test.js` | `npm test`. |

Read only reuse: `tuning.js`, `lesson.js` (`loadTuning`, `loadPath`),
`audio.js` (`createAudio`, `unlock`, `pluck`, `click`; the metronome button
hides when `click` is missing),
`lanes.js` (`createLanes`, 4-argument `draw`), `input.js` (`isTextField`),
`settings.js` (`loadSettings`, `applySettings`, loaded by dynamic `import()`;
when it fails, the system theme stays), `vendor/Midi.js`.

## Draft

Beats (quarter notes), not ticks or seconds. Strings (0-based index in the
tuning), not MIDI numbers.

```js
{
  uid: 'd-1733580000000',          // draft key, never shown
  id: 'mon-exercice', title: '', instruction: '', bpm: 72, beatsPerBar: 4,
  tuning: 'valiha-16', author: '', source: 'Exercice original', licence: 'CC BY-SA 4.0',
  sections: [{ name: 'Montée', startBeat: 0, endBeat: 8 }],
  notes: [{ id: 1, string: 4, beat: 2, length: 0.5 }],
  updated: '2026-12-07T21:30:00.000Z'
}
```

Minimum note length: 1/16 beat. The id follows the title (`slugify`) until
the teacher changes it. `beatsPerBar` is 2, 3, 4 or 6 ("Temps par mesure").
It is not in `lesson.json`: it goes into the time signature of `song.mid`.

A new draft (`newDraft`) has an empty id, title and instruction, `bpm` 72,
`beatsPerBar` 4, no section and no note. The studio fills the author from
the most recent draft.

## Commands and history

A command is `{ label, apply(draft) }`. `apply` returns a new draft, or the
same draft when nothing changes (then the history does not keep it).
`createHistory(draft, max = 200)` keeps the drafts before each command, so
undo restores the previous state exactly. One gesture is one command.

| Command | Label (French, shown in the undo tooltip) |
|---|---|
| `addNotes(notes)` | ajouter une note / ajouter n notes |
| `removeNotes(ids)` | supprimer ... (`couper ...` for cut) |
| `moveNotes(ids, dBeat, dRow, tuning)` | déplacer ... The block stays in the rows and at beat 0 or later. |
| `resizeNotes(ids, dLength)` | changer la durée ... |
| `setMeta(key, value)` | modifier le titre, l'identifiant, ... |
| `setSections(list)` | modifier les passages (sorted by start) |
| `paste(clip, atBeat)`, `duplicate(ids)` | coller ..., dupliquer ... |

`validate(draft, tuning)` returns `{ errors, warnings }`. Errors block the
export: empty title, bad id (`^[a-z0-9]+(-[a-z0-9]+)*$`, 40 characters),
bpm not an integer in 30 to 240, instruction over 160 characters, empty
author or source, no note, section with no name, start not before end, end
after the lesson end (last note end plus 1 second), overlap. Warnings do not
block: more than 2 notes of one hand at one beat, first note before beat 1,
two notes that overlap on one string. Each warning has `ids` and `beat`.

`draftToLesson(draft, tuning)` returns the shape of `parseLesson`, so that
`createLanes` draws the draft as the learner app does.

## Storage keys

| Key | Value |
|---|---|
| `valiha.studio.v1` | `{ drafts: [draft], open: uid or null }`. Autosave 500 ms after the last change, and on `pagehide`. When the write fails, a toast says so; the studio still works in memory. |
| `valiha.preview.v1` | `{ meta, midi }`: `meta` is the `lesson.json` object of the draft (`id` "apercu" and `title` "Sans titre" when empty, sections with start not before end removed), `midi` is the base64 string of the `song.mid` bytes. Written by "Essayer dans l'appli élève" (inactive with no note), which then opens `index.html?preview` in a new tab. The learner app plays and scores the lesson and saves no progress (`docs/learner-app.md`, "Studio preview"). |
| `valiha.settings.v1` | Read only: theme and hand palette of the learner app. |

## Export

- `lessonJson(draft)`: keys in the order of FORMAT.md (`id, title,
  instruction, tuning, bpm, sections, author, source, licence`), 2-space
  indent, final newline. Text fields are trimmed.
- `draftToMidi(draft, tuning)`: one tempo (`bpm`), time signature
  `[beatsPerBar, 4]` at tick 0, one track, `ticks = round(beat * 480)`,
  velocity 0.8.
- `zipStore(files)`: zip, store method (no compression), CRC-32, UTF-8
  names. The export dialog downloads `<id>.zip` with `<id>/lesson.json` and
  `<id>/song.mid`, or each file alone. Errors from `validate` block the
  export; each error moves to its field or note.

## Import

- MIDI file (dialog or drop on the page): `readMidi` reads the tempo
  (rounded, 30 to 240), the beats per bar (`numerator * 4 / denominator`
  when it gives 2, 3, 4 or 6, else 4), the tracks and the notes. Dialog:
  tracks (drum channel unchecked),
  transposition -24 to +24 semitones (preselected `bestShift`), grid
  alignment, notes with no string (drop or replace by the nearest string),
  tempo change and merge warnings. Creates a new draft.
- Lesson folder: select `lesson.json` and `song.mid` together, or drop them.
  `lessonToDraft` builds a draft. The test suite checks that the 10 starter
  lessons go from folder to draft to folder with the same notes, sections and
  tempo.
- Lesson of the path ("Partir d'une leçon du parcours"): copies a starter
  lesson into a new draft. The draft keeps the id of the lesson, so that a
  fixed lesson exports to the same folder. The lesson of the path does not
  change.

## Roll

Rows: the strings in pitch order, high at the top, hand colour at 7 %, name
with octave and string number in the header column. Row height fills the
canvas (no vertical scroll). Time: 64 px per beat by default, zoom 16 to 256.
Ruler (bar numbers, playhead), section band (drag to create, drag edges, click
to loop), grid lines, notes in hand colour, selected outline in `--fg`,
warning outline dashed in `--bamboo`.

Pointer: click selects and plucks, Shift+click toggles, drag moves (4 px
threshold, grid snap, Alt for no snap), right 6 px resizes, drag on empty
space selects by rectangle, double click or double tap adds a note, right
click opens the menu, Ctrl+wheel zooms, wheel scrolls, two fingers scroll and
zoom. Keys (roll focused): Enter adds a note at the playhead, arrows move by
one grid step or one string (playhead and keyboard row when nothing is
selected), Shift+arrows change the length, Delete, Ctrl+A, C, X, V, D, Z, Y,
Ctrl+Shift+Z, Escape, Space, Home.

## Layout

No page scroll. Header 56 px, drafts 260 px, toolbar 44 px, form panel
188 px, learner preview 320 px (open by default from 1280 px; below 1180 px
it covers the right part of the roll, `min(300px, 45%)` wide). Below 900 px: a message says that the
studio needs a computer or a landscape tablet; the drafts open read only and
the export works.
