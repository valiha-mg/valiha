# Teacher studio: contract

The studio is the page `app/studio.html` of the same PWA. A teacher writes a
lesson on the 16 strings, listens to it, sees it as the learner sees it, and
exports the lesson folder for the library (`valiha-library/FORMAT.md`,
format version 1.1). The studio needs no account and no server.

## Files

| File | Role |
|---|---|
| `app/studio.html` | Page: header, drafts panel, overview, toolbar, roll, status line, right column (learner preview, lesson panel with its tabs), dialogs, menus. |
| `app/studio.css` | Studio rules only. Tokens, fonts, `.btn`, `.ibtn`, `.pill`, `.label`, `.popover` and the ring rules (`.str`, `.rot`, `.handpic`, `.radial`, `.ringhud`) come from `style.css`. Hand palette from `settings.css`. |
| `app/src/studio.js` | Page logic: drafts, autosave, overview, form, sections tab, comments tab and editor, transport, learner preview, right column, import, export, menus, drop zone. |
| `app/src/studio-roll.js` | Piano roll on one canvas (`createRoll`), the valiha laid flat, and the pure `vibration`. Imports `rgb`, `rgba`, `hash`, `soft` from `radial.js`. |
| `app/src/studio-model.js` | Pure: draft, commands, undo history, snap, clipboard, `cleanTake`, validation, `draftToLesson`, `fmtRange`, storage. |
| `app/src/studio-capture.js` | Pure: entry by the valiha (`takeGroups`, `attackBeat`, `hearingPitches`, `addSound`, `ignored`, `clickStrings`). |
| `app/src/takes.js` | Audio takes of the drafts in IndexedDB (`getTake`, `putTake`, `deleteTake`), shared with the learner app. See "Prise audio". |
| `app/src/studio-midi.js` | Pure: `readMidi`, `bestShift`, `nearestString`, `mapNotes`, `draftToMidi`, `lessonMeta`, `lessonJson`, `lessonToDraft`, `crc32`, `zipStore`, `toBase64`, `pitchLabel`. |
| `test/studio-model.test.js`, `test/studio-midi.test.js`, `test/studio-capture.test.js`, `test/studio-roll.test.js` | `npm test`. |

Read only reuse: `tuning.js`, `lesson.js` (`loadTuning`, `loadPath`, `COMMENT_MAX`, `readComments`),
`audio.js` (`createAudio`, `unlock`, `pluck`, `click`; the metronome button
hides when `click` is missing),
`lanes.js` (`createOverview`), `ring.js` (`createRing`), `radial.js`
(`createRadial`), `score.js` (`firstGroup`, `CHORD`), `input.js` (`isTextField`),
`settings.js` (`loadSettings`, `applySettings`, loaded by dynamic `import()`;
when it fails, the system theme stays), `mic.js` (`openMic`, `micProblem`,
`micPerf`, `attackSongTime`), `hear.js` (`createHearing`), `instruments.js`
(`loadInstruments`), `disks.js` (`shareUrl`), `vendor/Midi.js`.

## Draft

Beats (quarter notes), not ticks or seconds. Strings (0-based index in the
tuning), not MIDI numbers.

```js
{
  uid: 'd-1733580000000',          // draft key, never shown
  id: 'mon-exercice', title: '', instruction: '', bpm: 72, beatsPerBar: 4,
  tuning: 'valiha-16', author: '', source: 'Exercice original', licence: 'CC BY-SA 4.0',
  sections: [{ name: 'Montée', startBeat: 0, endBeat: 8 }],
  comments: [{ startBeat: 8, endBeat: 12, text: 'Main gauche plus légère ici.' }],
  notes: [{ id: 1, string: 4, beat: 2, length: 0.5 }],
  updated: '2026-12-07T21:30:00.000Z'
}
```

Minimum note length: 1/16 beat. The id follows the title (`slugify`) until
the teacher changes it. `beatsPerBar` is 2, 3, 4 or 6 ("Temps par mesure").
It is not in `lesson.json`: it goes into the time signature of `song.mid`.

A new draft (`newDraft`) has an empty id, title and instruction, `bpm` 72,
`beatsPerBar` 4, no section, no comment and no note. The studio fills the
author from the most recent draft. A draft saved before the comments (no
`comments` field, or not an array) reads as `comments: []` (`loadStore`).

`comments` (format 1.1): the comments of the teacher on time ranges, in
beats, sorted by `startBeat`. Two comments can overlap. A comment is never on
one note. UI word: "commentaire" (a "note" is a musical note).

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
| `quantize(ids, grid)` | aligner ... The start goes to the nearest grid step. The length goes to the nearest grid step, one step at least. |
| `strum(ids, direction, spreadBeats, tuning)` | gratter ... See "Strum". |
| `setMeta(key, value)` | modifier le titre, l'identifiant, ... |
| `setSections(list)` | modifier les passages (sorted by start) |
| `setComments(list)` | modifier les commentaires (sorted by start, beats cleaned). One save or one delete of the editor is one command. |
| `paste(clip, atBeat)`, `duplicate(ids)` | coller ..., dupliquer ... |
| `cleanNotes(ids, grid, tuning)` | nettoyer ... `cleanTake` on the chosen notes. See "Entry by the valiha". |
| `addNotes(notes, label)` of a take | enregistrer une note / enregistrer n notes |

`snap(beat, grid)` rounds to the nearest grid step. Grid 0 (snap off) rounds
to one tick (`TICK`, 1/480 beat, the resolution of `song.mid`), so that free
placement gives no float noise.

### Strum

`strum` sorts the chosen notes by start. A note joins the current group when
it starts less than 0.25 beat (`STRUM_GAP`) after the previous note of the
group. In each group of 2 notes or more, the notes go in pitch order
(`pitchOrder`): from the lowest string for `'up'` ("vers l'aigu"), from the
highest string for `'down'` ("vers le grave"). The k-th note starts at
group start + k × `spreadBeats`, rounded to one tick. The group start is the
smallest start, so a strum on a strummed group gives a clean strum again. The
end of each note does not move: the length gets shorter, 1/16 beat at least
(the start moves back when necessary). A single note does not change. The UI
converts the spread from ms with the bpm of the draft:
`ms / 1000 * bpm / 60`.

`validate(draft, tuning)` returns `{ errors, warnings }`. Errors block the
export: empty title, bad id (`^[a-z0-9]+(-[a-z0-9]+)*$`, 40 characters),
bpm not an integer in 30 to 240, instruction over 160 characters, empty
author or source, no note, section with no name, start not before end, end
after the lesson end (last note end plus 1 second), overlap; comment with no
text ("Écrivez le texte du commentaire k."), text over 200 characters after
trim ("Le commentaire k dépasse 200 caractères."), start not before end ("La
fin du commentaire k doit venir après son début."), end after the lesson end
("Le commentaire k finit après la fin du morceau."). The field of a comment
error is `comment-<k>`. Warnings do not
block: more than 2 notes of one hand at one beat, first note before beat 1,
two notes that overlap on one string. Each warning has `ids` and `beat`.

`draftToLesson(draft, tuning)` returns the shape of `parseLesson`, so that
`createLanes` draws the draft as the learner app does. Its `comments` come
from `readComments` of `lesson.js`: in seconds, invalid ones skipped.

`fmtRange(startBeat, endBeat, beatsPerBar)`: a range in bars and beats, both
from 1, for the comments tab and the editor. Example with 4 beats per bar,
8 to 13.5: "Mesure 3, temps 1 à mesure 4, temps 2,5".

## Storage keys

| Key | Value |
|---|---|
| `valiha.studio.v1` | `{ drafts: [draft], open: uid or null, view: { tool, grid, snap, strumMs, preview, panel, arrival } }`. `view` keeps the options of the page: `tool` is `select`, `pencil` or `strum`; `grid` is one of `GRIDS`; `snap` is a boolean; `strumMs` is 20, 40, 60 or 90; `preview` and `panel` are booleans, the learner preview and the lesson panel open in the right column from 1280 px (see "Layout"); `arrival` is `fall`, `out`, `in` or null (the arrival of the learner settings), the switch of the learner preview. `readView` replaces each invalid value by its default (`select`, 0.5, true, 40, true, true, null). A view change writes the store at once, with no "saved" message. Autosave 500 ms after the last change, and on `pagehide`. When the write fails, a toast says so; the studio still works in memory. |
| `valiha.preview.v1` | `{ meta, midi }`: `meta` is the `lesson.json` object of the draft (`id` "apercu" and `title` "Sans titre" when empty, sections with start not before end removed), `midi` is the base64 string of the `song.mid` bytes. Written by "Essayer dans l'appli élève" (inactive with no note), which then opens `index.html?preview` in a new tab. The learner app plays and scores the lesson and saves no progress (`docs/learner-app.md`, "Studio preview"). |
| `valiha.settings.v1` | Read only: theme and hand palette of the learner app, `micGain` and `micLatencyMs` for the entry by the valiha, `arrival`, `effects`, `handGuide`, `handPictures` and `fingering` for the learner preview. |
| `valiha.instruments.v1` | Read only: the valiha of the learner (`loadInstruments`). The entry by the valiha hears its pitches. |

No new key: the entry by the valiha keeps nothing on the device except the notes of the draft.

The learner app also adds drafts to `valiha.studio.v1` ("Garder ce que je
viens de jouer", `docs/learner-app.md`). A `storage` event of this key adds
the drafts that the studio does not have to its list, so that its next save
keeps them.

IndexedDB, database `valiha`, object store `takes`: the sound of a draft
kept in the learner app, key the draft uid, value `{ wav: Blob, startBeat,
bpm }` (see "Prise audio"). Deleting a draft deletes its take ("Annuler"
puts both back). Duplicating a draft does not copy the take.

URL parameter `?draft=<uid>`: the studio opens this draft when it exists (the
learner app links to it). An unknown uid gives the normal start (the open
draft, else the most recent one).

## Export

- `lessonJson(draft)`: keys in the order of FORMAT.md (`id, title,
  instruction, tuning, bpm, sections, comments, author, source, licence`),
  2-space indent, final newline. Text fields are trimmed. `comments` is there
  only when the draft has one or more (a lesson with no comment stays a
  version 1 file).
- `draftToMidi(draft, tuning)`: one tempo (`bpm`), time signature
  `[beatsPerBar, 4]` at tick 0, one track, `ticks = round(beat * 480)`,
  velocity 0.8.
- `zipStore(files)`: zip, store method (no compression), CRC-32, UTF-8
  names. The export dialog downloads `<id>.zip` with `<id>/lesson.json` and
  `<id>/song.mid`, or each file alone. Errors from `validate` block the
  export; each error moves to its field or note.
- "Lien de partage" (button with a link icon and the tooltip "Copier le lien de partage", left of the dialog footer):
  the share link of the learner app (`docs/learner-app.md`, "Share link")
  with the same files as the preview (`lessonMeta`, id "apercu" and title
  "Sans titre" when empty, sections with start before end, `draftToMidi`),
  through `shareUrl` of `disks.js` with the URL of `index.html` next to
  `studio.html`. The link is made when the dialog opens (`navigator.share`
  needs the click). `navigator.share` when it exists, else the clipboard and
  the toast "Lien copié.". Active with one note or more ("Ajoutez au moins
  une note pour partager la leçon."), also when errors block the export.

## Import

- MIDI file (dialog or drop on the page): `readMidi` reads the tempo
  (rounded, 30 to 240), the beats per bar (`numerator * 4 / denominator`
  when it gives 2, 3, 4 or 6, else 4), the tracks and the notes. Dialog:
  tracks (drum channel unchecked),
  transposition -24 to +24 semitones (preselected `bestShift`), grid
  alignment, notes with no string (drop or replace by the nearest string),
  tempo change and merge warnings. Creates a new draft.
- Lesson folder: select `lesson.json` and `song.mid` together, or drop them.
  `lessonToDraft` builds a draft, comments included (sorted by start; a
  version 1 file gives no comment). The test suite checks that the 10 starter
  lessons go from folder to draft to folder with the same notes, sections and
  tempo, and that a folder with comments gives the same `lesson.json` again.
- Lesson of the path ("Partir d'une leçon du parcours"): copies a starter
  lesson into a new draft. The draft keeps the id of the lesson, so that a
  fixed lesson exports to the same folder. The lesson of the path does not
  change.

## Roll

The roll is the valiha laid flat. Each row is one string, in pitch order,
high at the top. Row height fills the canvas (no vertical scroll). Time: 64
px per beat by default, zoom 16 to 256.

- Strings: a thin line in `--bamboo` over a fine shade line in `--on-accent`
  (light by day, dark by night), no row bands. Low strings are a little
  thicker. When the roll has the focus, the keyboard row gets a light band in
  hand colour.
- Header column (the bridge): each string ends on a small bridge mark, with
  its note name and octave in hand colour and its string number. A pluck
  (`light(i)`) gives a short warm glow (`--glow`) on the bridge.
- Notes: capsules on their string, in hand colour, the note name inside
  when the note is 24 px wide or more. Selected: outline in `--fg`. Warning:
  dashed outline in `--bamboo`. The notes before "Nettoyer": dashed capsules.
- Ruler (bar numbers, ticks, playhead triangle), section band (a thin
  bracket and a name tag per passage; drag to create, drag edges, click to
  loop, comment pins), vertical grid lines only (grid steps dotted, beats,
  bars), step entry cursor (one dashed column at the playhead), loop range
  and comment range (light washes). The playhead is a thin `--fg` line.
- Playback (`playing()` true): the part of each note before the playhead is
  lighter. When the playhead crosses the start of a note in the view, its
  string vibrates (a damped standing wave between the bridge and the right
  edge, 600 ms, 2.5 px at most, `vibration(age)`) and the note gets the
  electric flash of the radial notes (warm light, shock wave, arcs with a
  white core, short bolts; 350 ms). 8 flashes at most at a time: the oldest
  stops. Dark theme: the flashes add their light. The roll uses `rgb`,
  `rgba`, `hash` and `soft` from `radial.js`.
- A string that sounds out of playback also vibrates: a click on a bridge or
  on a note, a move across the rows, a string heard on the microphone
  (`roll.light(i)`; the studio `pluck` calls it).
- `prefers-reduced-motion` (read by the roll): no vibration and no flash.
  The played part stays lighter.
- Colours: the tokens in `o.C`, read at each frame, so a theme change shows
  on the next frame.

Grid ("Grille"): 1, 1/2, 1/4, 1/8 or 1/16 beat, and the triplets
("Triolets") 1/3, 1/6 or 1/12 beat. The grid lines show each step that is
12 px apart or more. Snap ("Aimanter à la grille", magnet button, key G): on
by default. When snap is off, move, resize, create and playhead go to the
pointer, rounded to one tick. Alt during a drag inverts the snap state. The
minimum note length stays 1/16 beat.

Tools (button group, keys 1, 2, 3; ruler, section band and header column
work the same with each tool):

- "Sélection": click selects and plucks, Shift+click toggles, drag moves
  (4 px threshold), right 6 px resizes, drag on empty space selects by
  rectangle, double click or double tap adds a note, right click opens the
  menu. Cursor: default, `grab` on a note.
- "Crayon": a click on empty space adds a note at the grid step under the
  pointer (or at the pointer when snap is off), with the last length used
  (else one grid step). A horizontal drag sets its length. A click on a note
  selects and plucks it; drag moves or resizes as with "Sélection". Right
  click on a note removes it. Cursor: `crosshair`.
- "Grattage": press on a row, then drag up or down across the rows. Each
  row crossed gets one note, in the order of the gesture (rows skipped by a
  fast drag are added), the k-th one k × strum spread later. Length: one
  grid step (1/2 beat when snap is off). Start: the grid step under the
  first press (the pointer when snap is off). Each string sounds when the
  pointer crosses it. The roll shows a preview; the release adds the notes
  as one command ("gratter n notes"). Cursor: `ns-resize`.

A gesture is one command. The strum button ("Gratter : sens et écart")
opens a menu: "Gratter vers l'aigu", "Gratter vers le grave" (active with 2
notes or more selected) and the spread between two strings: 20, 40, 60 or
90 ms (default 40). The roll menu also has "Aligner sur la grille" and the
two strum commands. The clock is right of the overview strip (section
"Layout"). Below 900 px of toolbar width the "Grille" label hides, below
860 px the toolbar buttons are 28 px, below 760 px they are 26 px and the
separators hide.

Ctrl+wheel zooms, wheel scrolls, two fingers scroll and zoom. Keys (roll
focused): Enter adds a note at the playhead, arrows move by one grid step or
one string (playhead and keyboard row when nothing is selected), Shift+arrows
change the length, Delete, Ctrl+A, C, X, V, D, Z, Y, Ctrl+Shift+Z, Escape,
Space, Home, 1, 2, 3 (tool, by key position, so AZERTY needs no Shift), G
(snap), Q (align the selection to the grid), S (strum up), Shift+S (strum
down), N ("Nettoyer"). The keyboard help ("Raccourcis du studio") lists them,
with the keys of the entry by the valiha.

## Comments

A comment is a short text of the teacher on a time range: a section or any
range, never one note. The learner app shows it on the sheet while the time
is in the range (`docs/learner-app.md`, "Comments").

- Roll: each comment is a pin on the section band, a small speech box of
  12 px just right of its start (`--fg`, 65 % opacity). Hover or the open
  editor shows the pin in full ink and its range lightly: a 6 % `--fg` band
  over the rows and a line at the bottom of the section band. Hint on a pin:
  "Cliquez pour modifier le commentaire.". A click on a pin opens the editor
  (on the `click` event, after the browser closes the open popovers). A pin
  wins over the section under it; the start edge of a section at the same beat
  stays draggable from its left side.
- Roll menu (right click): "Commenter le passage" (the section under the
  right click in the band, else the section that loops; inactive with
  "Faites un clic droit sur un passage de la bande pour le commenter.") and
  "Commenter la sélection" (from the first start to the last end of the
  selected notes; inactive with "Sélectionnez des notes."). A range that has a
  comment opens it; else the editor makes a new one.
- Toolbar button "Commenter" (`#commentbtn`, speech box icon): the range of
  the selected notes ("Commenter la sélection"), else the section that loops
  ("Commenter le passage"); inactive with "Sélectionnez des notes ou
  choisissez un passage.". Same editor rules as the roll menu.
- Editor (`#notepop`, popover `.notepop` of `style.css`, the same component
  as in the learner app, no scroll): the label "Commentaire" and the count
  "n / 200", the range (`fmtRange`), a textarea of 3 lines (`maxlength`
  200), a trash button "Supprimer" (only for a comment that exists), "Annuler"
  and "Enregistrer" (inactive with an empty text: "Écrivez un commentaire.").
  It opens under the pin, the roll scrolls to the pin first. "Enregistrer":
  the trimmed text, one command `setComments`. "Supprimer": one command, then
  the toast "Commentaire supprimé" with "Annuler" (one command that puts the
  list back). Escape or a click outside closes it with no change. Opening
  another draft closes it.
- Tab "Commentaires" (third tab of the form, after "Leçon" and "Passages",
  same panel rules as "Passages"): one row per comment, the text on one line
  (the full text in the tooltip) and under it the range in bars and beats
  (`fmtRange`). A row with an error has an alert icon, and the tooltip gives the
  error. A click moves the playhead to the start, scrolls the roll to the pin
  and opens the editor. Empty: "Aucun commentaire. Faites un clic droit sur un
  passage de la bande ou sur des notes sélectionnées, puis choisissez
  « Commenter »." Up, Down, Left and Right move between the 3 tabs.
- Export: an error of a comment in the export dialog opens the tab and the
  editor of this comment.
- The preview and the share link carry the comments (`lessonMeta`).

## Entry by the valiha

The teacher plays the real valiha on the microphone and the studio writes the
notes. The mouse only corrects. The engine is `hear.js` of the learner app.

- Toolbar button "Saisie au valiha" (microphone icon, `#capturebtn`), with a
  menu: "Pas à pas", "En temps réel", "Arrêter le micro" (Échap). The button
  is pressed while the entry is on. A dot shows the input level, as "Jouer au
  micro" in the learner app: it stays still under reduced motion, and the
  label says the state ("Saisie au valiha : pas à pas, micro actif"). The
  button is inactive with the `micProblem(true)` text when the browser cannot
  hear the microphone. An `openMic` error goes to a toast. A click on the
  button during a take stops the take.
- Microphone: `openMic({ onSamples })` in the click of the menu. Each block:
  gain `micGain`, level, clock (as `app.js`), then `hear.push`. Settings come
  from `valiha.settings.v1` (`loadSettings`). Weak events are ignored.
- Pitches (`hearingPitches`): the strings of the current valiha of the learner
  (`valiha.instruments.v1`) when it has as many strings as the draft tuning,
  else the pitches of the draft tuning.
- Studio sounds: `audio.pluck` and `audio.click` are wrapped as in `app.js`.
  A pluck: the strings heard in the next 0.5 s (`APP_SOUND`) are ignored and
  `hearing.reset()` runs. A click: only the strings with a harmonic 1 to 4
  within 50 cents of 1000 or 1400 Hz (`clickStrings`) are ignored, in the next
  80 ms only (`CLICK_SOUND`): a click is short, and with 0.5 s these strings
  were lost for 60 % of a take at 72 bpm.
- "Pas à pas" (step entry): the playhead is the cursor. The roll draws a ghost
  box at the playhead on every row, one entry length wide. Entry length: the
  grid step, or 1/2 beat when snap is off. The strings heard less than 50 ms
  (`ONSET_GROUP`) after the first one are one group (`takeGroups`; a group is
  complete 0.25 s, `HEAR_WAIT`, after its end, because `hear.js` gives a string
  about 0.2 s after its attack). Each group is one command `addNotes` at the
  playhead beat, then the playhead moves on by one entry length. The tempo
  does not matter. The studio plays nothing: the real valiha sounds. Keys:
  Space adds a rest (the playhead moves on by one entry length), Backspace
  removes the last group entered and moves the playhead back to it (one
  command `removeNotes`), Escape stops the entry and the microphone.
- "En temps réel" (take): after the microphone starts, one bar of count-in
  (`beatsPerBar` clicks of the draft, accent on the first one), then the
  playhead runs from its position at the bpm of the draft. The metronome
  clicks on each beat (accent on the bar), with or without the metronome
  button. The notes of the draft do not sound. The clicks are planned on the
  audio clock 0.15 s ahead. Each string heard becomes a note at its attack
  (`attackBeat`: the sample time through `attackSongTime` with the rate
  `bpm / 60`, minus `micLatencyMs`, rounded to one tick), one grid step long
  (1/2 beat when snap is off). A string heard more than 1/2 beat (`EARLY`)
  before the start is ignored. The roll shows the notes of the take while it
  runs. Space, Escape, the menu or the button stop the take: all its notes go
  in as one command ("enregistrer n notes") and stay selected. The play button
  is inactive during the entry ("Arrêtez la saisie au valiha pour écouter.").
- Hint line: "Le micro démarre. Autorisez-le si le navigateur le demande.",
  "Pas à pas : jouez une corde ou un accord. Espace ajoute un silence, Retour
  arrière reprend la dernière saisie, Échap arrête.", "Décompte d'une mesure,
  puis jouez au tempo. Espace ou Échap arrête la prise.", "Prise en cours :
  jouez au tempo. Espace ou Échap arrête la prise."
- Opening another draft stops the entry (a take goes in first).

### Prise audio

A draft kept from free play in the learner app ("Garder ce que je viens de
jouer") has a take: the real sound, in IndexedDB (`takes.js`). The studio
reads it when the draft opens.

- Toolbar toggle "Prise audio" (`#takebtn`, wave icon, after the metronome,
  `aria-pressed`, tooltip "Prise audio : écouter le son enregistré avec les
  notes"). Hidden when the draft has no take; on when a draft opens.
- While it is on, "Écouter" (and the loop, the sections) also plays the take
  in an audio element: `playbackRate = draft bpm / take bpm`,
  `preservesPitch = true`, time in the take `(playhead - startBeat) * 60 /
  take bpm`. At each frame (`syncTake`) pause, stop, seek and loop follow the
  transport: a gap of more than 0.15 s moves the sound to the playhead.
  Before `startBeat` or after the end of the take there is no sound. The
  first play starts in the click (a browser needs a user gesture).
- During the entry by the valiha the take does not play.

### Nettoyer

Toolbar button "Nettoyer" (wand icon, key N, also in the roll menu). It acts
on the selection, else on the notes of the last take that still exist. It is
inactive with neither ("Sélectionnez des notes ou enregistrez une prise en
temps réel."). Command `cleanNotes` ("nettoyer n notes") with the pure
`cleanTake(notes, grid, tuning)`:

1. A note is removed when the same string has another note of the set that
   starts less than 1/8 beat (`DOUBLE_GAP`) before it (double detection).
2. Strum groups: 2 notes or more on different strings, each one less than
   `STRUM_GAP` after the previous one, in pitch order up or down. A group
   keeps its inner spread: only its start goes to the grid.
3. The other notes start on the nearest grid step.
4. Lengths go to the nearest grid step, one step at least.

Grid: the grid step, or 1/4 beat (`CLEAN_GRID`) when snap is off. After
"Nettoyer", the roll draws the notes before the command as dashed outlines
until the next command or for 4 seconds.

Limit: a fast run of single notes in pitch order, less than `STRUM_GAP` apart,
is taken as a strum group and keeps its spread. Use "Aligner sur la grille"
(Q) for it.

## Layout

Direction A of the redesign ("Le valiha à plat",
`valiha-docs/maquette/directions/studio-a-valiha-a-plat.html`). No page
scroll. Grid: header 52 px; drafts on the left; in the centre the overview,
the toolbar, the roll and the status line; on the right the learner preview
(top) and the lesson panel (below).

| Part | Size |
|---|---|
| Drafts column | 232 px, 196 px up to 1380 px of window |
| Right column | 340 px, 300 px up to 1380 px of window |
| Overview, toolbar, status line | 66, 46 and 28 px high; 60, 44 and 26 px up to 820 px of window height |

- Header: title of the draft, save state (hidden below 1280 px), "points à
  vérifier" (below 1100 px only the icon and the count, the text stays for
  screen readers), "Importer" (icon only below 1100 px), "Essayer dans
  l'appli élève", "Exporter", the toggles "Aperçu élève" (`#previewbtn`) and
  "Réglages de la leçon" (`#panelbtn`) with `aria-pressed`, back to the
  learner app. The toggles are inactive with no draft. No theme button: the
  studio follows the theme of the learner settings.
- Drafts: "Nouvelle leçon", the search (more than 8 drafts), one row per
  draft: a picture of its notes (40 x 28 px SVG, one line per note, high
  strings at the top, hand colour), the title on two lines at most, "24 notes,
  9 déc." on one line (ellipsis), the full text in the tooltip. "Dupliquer le
  brouillon" and "Supprimer le brouillon" show on hover and on focus, always
  on a touch screen.
- Overview: the whole lesson with `createOverview` of `lanes.js` on a strip
  of paper (paper tokens in both themes, as in the learner app), the playhead
  and the chosen passage. Above the strip, the passages as typed chapters
  (buttons, `aria-pressed`, a click loops the passage or stops the loop).
  Under the notes, one bamboo mark per comment. A frame shows the visible part
  of the roll (`roll.span`). A click on the strip moves the playhead (snapped
  as the ruler) and centres the roll on it; a drag centres the roll on the
  pointer and keeps the playhead (`roll.scrollTo`). Right of the strip: the
  clock "0:06 / 0:20" (`#clock`).
- Toolbar, in this order: undo, redo; tools, strum menu; "Saisie au valiha",
  "Nettoyer"; grid, snap; zoom out, zoom in, "Tout afficher"; "Commenter"
  (`#commentbtn`: the range of the selection, else the passage that loops;
  inactive with "Sélectionnez des notes ou choisissez un passage."); then on
  the right "Tête de lecture au début" (`#home`), "Écouter" (round), loop,
  metronome, "Prise audio"; keyboard help.
- Status line: the hint (`#hint`) on the left; on the right (`#pos`) the
  string and the time under the pointer ("Corde 4 (ré 4), mesure 3, temps 2",
  time on the grid step, 1/16 beat when snap is off, through `roll.at`), else
  the count of selected notes.
- Learner preview: a switch under its header ("Tombent", "Extérieur",
  "Intérieur", a radio group, arrows move) sets the arrival of the notes,
  kept in `view.arrival`; with no choice yet, the arrival of the learner
  settings. "Tombent": the lanes of the learner sheet (`createLanes`), with
  the bar lines and the labels setting. "Extérieur" and "Intérieur": the ring
  of the learner app (`createRing`) with the radial notes (`createRadial`).
  The ring takes 86 % of the
  smaller side of its box, so that the notes of "out" fit. The centre names
  the next string and its hand (`.ringhud`, as in the app), the guide
  follows the fingering method, the effects, hand guide and hand pictures
  settings apply. It follows the studio playhead. While the studio plays, a
  string that sounds flashes on the ring and the notes that the playhead
  passes show as hits (as the listen mode of the app). No pointer input.
- Lesson panel: the tabs "Leçon", "Passages", "Commentaires" (a segmented
  control) and the fields in two columns (title, id, instruction full width).
  The form keeps its height when another tab shows; the passages and the
  comments lie over it and only their list scrolls. A tab that opens
  (`selectTab`: new lesson, export error) opens the panel first.
- Each part of the right column closes (its x button or its header toggle);
  with both closed the roll takes the width. From 1280 px their state is
  `view.preview` and `view.panel`. From 900 to 1279 px the column opens over
  the right of the roll, under the overview and the toolbar, `min(340px,
  75%)` wide; it is closed at each load and its state is not kept.
- Below 900 px: a message says that the studio needs a computer or a
  landscape tablet; the drafts open read only and the export works.
