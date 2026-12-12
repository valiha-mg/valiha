# Teacher studio: contract

The studio is the page `app/studio.html` of the same PWA. A teacher writes a
lesson on the 16 strings, listens to it, sees it as the learner sees it, and
exports the lesson folder for the library (`valiha-library/FORMAT.md`,
format version 1.3: the field `tuning` gives the key, Do or Sol; the tracks
"Palier 2" and "Palier 3" of `song.mid` give the layers; format 1.5 adds the song card and the lyrics). The studio
needs no account and no server.

## Files

| File | Role |
|---|---|
| `app/studio.html` | Page: header, quick access (left column), overview, toolbar, roll, status line, right column (learner preview, lesson panel with its tabs), explorer, dialogs, menus. |
| `app/studio.css` | Studio rules only. Tokens, fonts, `.btn`, `.ibtn`, `.pill`, `.label`, `.popover` and the ring rules (`.str`, `.rot`, `.handpic`, `.radial`, `.ringhud`) come from `style.css`. Hand palette from `settings.css`. |
| `app/src/studio.js` | Page logic: drafts, autosave, theme, overview, form, sections tab, comments tab and editor, lyrics tab and editor, quick access, explorer, motifs tab, motif edit mode, block bar, arpeggio panel, transport, learner preview and big preview, right column, import, export, menus, drop zone. |
| `app/src/studio-roll.js` | Piano roll on one canvas (`createRoll`), the valiha laid flat, with blocks and the motif edit mode. Pure helpers: `vibration`, `chain`, `what`, `selText`, `repeatSpan`, `movedIndex`, `copyClip`, `pasteClip`, `withLayer`, `lyricMarks`. Imports `rgb`, `rgba`, `hash`, `soft` from `radial.js`. |
| `app/src/studio-model.js` | Pure: draft, commands, undo history, snap, clipboard, `cleanTake`, motifs and blocks (`expand`), passages, arpeggios, validation, `draftToLesson`, `fmtRange`, storage, templates, favourites and recent items. |
| `app/src/studio-capture.js` | Pure: entry by the valiha (`takeGroups`, `attackBeat`, `hearingPitches`, `addSound`, `ignored`, `clickStrings`) and by the MIDI keyboard (`keyBeat`, `keyLength`). |
| `app/src/takes.js` | Audio takes of the drafts in IndexedDB (`getTake`, `putTake`, `deleteTake`), shared with the learner app. See "Prise audio". |
| `app/src/studio-midi.js` | Pure: `readMidi`, `fitCount`, `bestShift`, `bestKey`, `nearestString`, `mapNotes`, `draftToMidi`, `lessonMeta`, `lessonJson`, `lessonToDraft`, `crc32`, `zipStore`, `toBase64`, `pitchLabel`. |
| `test/studio-model.test.js`, `test/studio-midi.test.js`, `test/studio-capture.test.js`, `test/studio-roll.test.js` | `npm test`. |

Read only reuse: `tuning.js` (`KEYS`), `lesson.js` (`loadTuning`, `loadPath`, `COMMENT_MAX`, `CREDIT_MAX`, `readComments`),
`lyrics.js` (`alignLyrics`, `LYRIC_MAX`),
`audio.js` (`createAudio`, `unlock`, `pluck`, `click`, `sound`, `SOUNDS`, `soundOf`; the metronome button
hides when `click` is missing),
`lanes.js` (`createOverview`), `ring.js` (`createRing`), `radial.js`
(`createRadial`), `score.js` (`firstGroup`, `CHORD`), `input.js` (`isTextField`, `createMidi`),
`settings.js` (`loadSettings`, `applySettings`, `saveSettings` for the lamp
button, the sound and the octave of the MIDI keyboard, loaded by dynamic `import()`; when it fails, the system theme
stays and a change lasts for the page only), `mic.js` (`openMic`, `micProblem`,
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
  artist: 'Traditionnel', origin: 'France', recording: '', lyricsSource: 'Paroles traditionnelles, domaine public',
  lyrics: [{ startBeat: 0, text: '[Do]Frè-re Jac-ques,', translation: '' }],
  notes: [{ id: 1, string: 4, beat: 2, length: 0.5 }, { id: 2, string: 11, beat: 2.5, length: 0.5, layer: 2 }],
  motifs: [{ id: 'm-1', name: 'Appel', length: 4, notes: [{ id: 1, string: 4, beat: 0, length: 0.5 }] }],
  blocks: [{ id: 1, motif: 'm-1', beat: 8, shift: 0 }],
  updated: '2026-12-07T21:30:00.000Z'
}
```

Minimum note length: 1/16 beat. The id follows the title (`slugify`) until
the teacher changes it. `tuning` is the key of the lesson: `valiha-16`
(Do) or `valiha-16-sol` (Sol, the fa strings one semitone up). A draft with
no `tuning` or an unknown one reads as `valiha-16` (`loadStore`). See "Key of
the lesson". `beatsPerBar` is 2, 3, 4 or 6 ("Temps par mesure").
It is not in `lesson.json`: it goes into the time signature of `song.mid`.

A new draft (`newDraft`) has an empty id, title and instruction, `bpm` 72,
`beatsPerBar` 4, no section, no comment and no note. The studio fills the
author from the most recent draft. A draft saved before the comments (no
`comments` field, or not an array) reads as `comments: []` (`loadStore`).
In the same way, a draft with no `motifs`, `blocks` or `lyrics` array reads as `[]`, and a draft with no `artist`,
`origin`, `recording` or `lyricsSource` reads as `''` (the values of `newDraft`).

`notes` are the free notes. `motifs` and `blocks` hold the repeated figures:
see "Motifs and blocks". `layer` (format 1.3) is 2 or 3; a note of layer 1
has no `layer` key. Free notes and motif notes both have it. See "Layers".

`comments` (format 1.1): the comments of the teacher on time ranges, in
beats, sorted by `startBeat`. Two comments can overlap. A comment is never on
one note. UI word: "commentaire" (a "note" is a musical note).

`artist`, `origin`, `recording`, `lyricsSource` and `lyrics` (format 1.5): the
song card and the lyrics. Strings, `''` when empty. `lyrics` is the lines of the
lyrics, `{ startBeat, text, translation }` (`translation` `''` when there is
none), sorted by `startBeat`, in beats. See "Lyrics and song card".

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
| `setMeta(key, value)` | modifier le titre, l'identifiant, ... `setMeta('tuning', id)`: modifier l'accord. |
| `setSections(list)` | modifier les passages (sorted by start) |
| `setComments(list)` | modifier les commentaires (sorted by start, beats cleaned). One save or one delete of the editor is one command. |
| `setLyrics(list)` | modifier les paroles (sorted by start, beats cleaned). One save or one delete of the line editor is one command. |
| `paste(clip, atBeat)`, `duplicate(ids)` | coller ..., dupliquer ... |
| `cleanNotes(ids, grid, tuning)` | nettoyer ... `cleanTake` on the chosen notes. See "Entry by the valiha". |
| `addNotes(notes, label)` of a take | enregistrer une note / enregistrer n notes |
| `repeatNotes(ids, count, span)` | répéter une note / répéter n notes |
| `repeatBlocks(blockIds, count)` | répéter le bloc / répéter n blocs |
| `shiftBlocks(blockIds, dRow, tuning)` | décaler le bloc d'une corde / décaler n blocs d'une corde (`de n cordes` when \|dRow\| > 1) |
| `moveBlocks(blockIds, dBeat, dRow, tuning)` | déplacer le bloc / déplacer n blocs |
| `removeBlocks(blockIds)` | supprimer le bloc / supprimer n blocs |
| `makeMotif(ids, name, start, span)` | créer le motif « name » |
| `placeMotif(motifId, beat, shift = 0)` | poser le motif « name » |
| `motifFromTemplate(template, beat)` | poser le modèle « name » |
| `detachBlock(blockId, tuning)` | détacher le bloc |
| `renameMotif(id, name)`, `removeMotif(id)` | renommer le motif, supprimer le motif « name » |
| `inMotif(cmd, blockId, tuning)` | the label of `cmd` |
| `repriseSection(k)` | reprendre le passage « name » |
| `moveSection(k, to)` | déplacer le passage « name » |
| `addArpeggio(opts, beat, tuning)` | ajouter un arpège |
| `chordsToArpeggio(ids, figure, step, tuning)` | arpéger un accord / arpéger n accords |
| `setLayer(ids, layer)` | palier k pour une note / palier k pour n notes (n: the notes that change) |
| `applyLayers(ids, tuning)` | proposer les paliers (no id: all the free notes) |

A label that names a motif or a section of the draft ("poser le motif",
"supprimer le motif", "reprendre le passage", "déplacer le passage",
"arpéger") is set when the command applies: the command does not know the
draft before. `createHistory` reads the label after `apply`.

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
error is `comment-<k>`. Song card and lyrics: artist or origin over 80
characters after trim (fields `artist`, `origin`), a recording that is not an
`https://` URL ("L'adresse de l'enregistrement commence par https://.", field
`recording`), lyrics with no source ("Indiquez la source des paroles et leur
licence.", field `lyricsSource`). A line of the lyrics (field `lyric-<k>`):
no text, text or translation over 300 characters after trim, the same start
as a line before it, a start after the lesson end, no syllable, or a syllable
with no onset of layer 1 left in its line ("Ligne k des paroles : trop de
syllabes pour les notes de cette ligne.", from `draftToLesson`). Warnings do not
block: more than 2 notes of one hand at one beat, first note before beat 1,
two notes that overlap on one string. Each warning has `ids` and `beat`.
For motifs and blocks, see "Motifs and blocks".

`draftToLesson(draft, tuning)` reads `expand(draft, tuning)` and returns the shape of `parseLesson`, so that
`createLanes` draws the draft as the learner app does. Its `comments` come
from `readComments` of `lesson.js`: in seconds, invalid ones skipped. Its
`artist`, `origin`, `recording`, `lyricsSource` and `lyrics` follow
`parseLesson`: trimmed strings or null (a recording that is not `https://`
gives null), `lyrics` from `alignLyrics` of `lyrics.js` on the notes of
layer 1, in seconds.

`fmtRange(startBeat, endBeat, beatsPerBar)`: a range in bars and beats, both
from 1, for the comments tab and the editor. Example with 4 beats per bar,
8 to 13.5: "Mesure 3, temps 1 à mesure 4, temps 2,5". `fmtAt(beat,
beatsPerBar)`: one beat, "Mesure 3, temps 2,5", for the lyrics tab and editor.

## Motifs and blocks

A teacher writes a call, an arpeggio or a pattern once, and places it many
times. A change to the motif shows in every place.

### Data

- `motifs: [{ id: 'm-1', name, length, notes }]`. The note beats start at 0
  (the start of the motif). `length` (beats, over 0) is the span of the
  motif: `repeatBlocks` puts the copies `length` beats apart. Note ids are
  unique in the motif, from 1 to 999 (`MOTIF_MAX`).
- `blocks: [{ id, motif, beat, shift }]`. A block places all the notes of its
  motif at `beat`, moved by `shift` rows in pitch order (positive: higher).
  Because the strings follow a scale, a shift keeps the figure in the scale.
  Block ids are unique integers in the draft.
- Templates (`valiha.studio.v1`, `templates`): motif models shared by all
  drafts, `{ id: 't-1', name, length, notes }`. `addTemplate(store, motif)`,
  `removeTemplate(store, id)` and `renameTemplate(store, id, name)` return a
  new store.

### Expansion

`expand(draft, tuning)` gives the draft as plain notes: `notes` is the free
notes and the notes of each block, with `motifs: []` and `blocks: []`. Every
reader of the notes of the lesson goes through it: `validate`,
`draftToLesson`, `draftToMidi` (so the preview, the share link and the
export).

A block note:

- `string`: `order[rank[string] + shift]` (`pitchOrder`). A note out of the
  strings is dropped.
- `beat`: `block.beat + note.beat` (cleaned). `length`: as in the motif.
- `id`: `1000000 + block id * 1000 + note id`. It does not change from one
  expansion to the next, so a selection or a warning keeps it. This is the
  reason for the limit of 999 notes per motif.
- `from: { block, note }`: the block id and the motif note id. The UI maps a
  block note to its block with it.

`blockSpan(draft, block)` gives `{ start, end }`: `end` is the later of
`beat + length` and the end of the last note of the block. `songEnd(draft)`
counts this end for each block. `blocksIn(draft, start, end)` gives the
blocks whose span overlaps `[start, end)`.

### Validation

Errors, in addition to the list of "Commands and history":

- a motif with an empty name: "Donnez un nom au motif k.", field
  `motif-<motif id>`;
- a motif with more than 999 notes, or a note id out of 1 to 999: "Le motif
  « name » a plus de 999 notes.", field `motif-<motif id>`;
- a block with an unknown motif: "Le bloc du temps b pose un motif qui
  n'existe pas.", field `block-<block id>`.

The other checks read `expand(draft)`: a warning on a block note has its
expanded id. A block whose shift drops notes gives the warning "Notes de
bloc hors des cordes au temps b : le décalage retire n notes du motif
« name ».", with `ids` (the expanded ids of the notes that stay), `beat` (the
block beat) and `block` (the block id).

### Repeat and shift

- `repeatNotes(ids, count, span)`: `count` occurrences in all (2 is one copy).
  Copy k starts `span * k` beats later. New ids from `nextId`.
- `repeatBlocks(blockIds, count)`: linked copies. Copy k of a block starts
  `motif length * k` beats later, with the same motif and shift.
- Shift of free notes by one string: `moveNotes(ids, 0, ±1, tuning)`.
- `shiftBlocks(blockIds, dRow, tuning)`: `shift += dRow`. No change when the
  new shift takes every note of one block out of the strings.
- `moveBlocks(blockIds, dBeat, dRow, tuning)`: the blocks move as one group,
  at beat 0 or later. The shift follows the rule of `shiftBlocks`; the beat
  moves anyway.

### Motif commands

- `makeMotif(ids, name, start, span)`: the free notes `ids` go out of
  `notes` into a new motif (id `m-<n>`, note ids 1 to n, beats from `start`,
  `length` = `span`) with one block at `start` (shift 0). `start` is the first
  note start at most.
- `placeMotif(motifId, beat, shift = 0)`: adds a block.
- `motifFromTemplate(template, beat)`: a copy of the template as a new motif
  (new id; when the name exists, " 2", " 3", ... is added) and one block.
- `removeBlocks(blockIds)`. The motif stays.
- `detachBlock(blockId, tuning)`: the block becomes free notes with new ids
  (its expanded notes; the notes out of the strings are lost).
- `renameMotif(id, name)`, `removeMotif(id)` (its blocks go too).
- `inMotif(cmd, blockId, tuning)`: runs a notes command (`addNotes`,
  `removeNotes`, `moveNotes`, `resizeNotes`, `quantize`, `strum`,
  `cleanNotes`, `paste`, `duplicate`, `repeatNotes`, `chordsToArpeggio`) on
  the motif of the block, seen at the place of the block:
  1. A temporary draft has the motif notes at `block.beat` and with the block
     shift, with the motif note ids. The notes that this block puts out of
     the strings are not in it and do not change.
  2. `cmd` applies to it. No change: the same draft.
  3. Back to the motif: beat minus `block.beat` (0 at least), row minus the
     shift (the nearest string when out of the strings). A new note gets the
     smallest free id of the motif. The motif `length` grows to the end of its
     last note when necessary.

  Every block of the motif shows the change. The label is the label of
  `cmd`.

### Passages

- `repriseSection(k)`: a linked repeat of section k right after it. L is the
  section length.
  1. The free notes that start in the section become one motif named as the
     section ("Passage k" when the name is empty; " 2" is added when the
     name exists), with `start` = the section start and `span` = L (the rule
     of `makeMotif`).
  2. Every free note, block, section, comment and line of the lyrics that
     starts at the section end or later moves L beats later.
  3. Each block that starts in the section gets a copy L beats later (same
     motif, same shift), and a new section "<name> (reprise)" covers
     `[end, end + L]`.
- `moveSection(k, to)`: the passage order. The sections by start make
  segments: segment i is `[start i, start i+1)`, the last one ends at the
  later of its end and `songEnd`. Segment k goes to place `to`, then the
  segments follow one another from the first start, with their content:
  free notes, blocks, comments and lines of the lyrics by their start. A section keeps its
  length and its offset in its segment. The content before the first start
  stays. `k` and `to` are indexes in start order (the order of
  `draft.sections`). Out of range or `k === to`: no change.

### Arpeggios

- `arpeggioNotes({ root, size, figure, step, beats }, tuning)`: motif notes
  (ids 1 to n, beats from 0). The chord: the strings at rows r, r+2, r+4 in
  pitch order (size 3), and r+7 (size 4, the octave), r the row of `root`.
  A tone out of the strings is dropped. `figure` (`FIGURES`):
  - `up`: c0 c1 c2, again;
  - `down`: c2 c1 c0, again;
  - `updown`: c0 c1 c2 c1, again (c0 to cn, then back to c1);
  - `alberti`: c0 c2 c1 c2 (4 tones: c0 c3 c1 c3 c2 c3).

  `step`: 1/2, 1/3 or 1/4 beat. Each note is one step long. The notes fill
  `beats` beats (`round(beats / step)` notes, one at least).
- `addArpeggio(opts, beat, tuning)`: a new motif "Arpège <note> <octave>" of
  the root string ("Arpège do 4"; " 2" is added when the name exists),
  `length` = `beats`, and one block at `beat`.
- `chordsToArpeggio(ids, figure, step, tuning)`: the chosen free notes by
  start. A note joins a group when it starts less than 1/16 beat after the
  group start. Each group of 2 notes or more becomes the figure over its
  strings (low to high), from the group start to the next group start, or
  to the group start plus its longest note for the last group. The result is
  free notes with new ids. Single notes stay.

## Storage keys

| Key | Value |
|---|---|
| `valiha.studio.v1` | `{ drafts: [draft], open: uid or null, view: { tool, layer, grid, snap, strumMs, preview, panel, zoom, lyrics, arrival, chip, sort, arp }, templates: [template], favs: [key], recents: [key] }`. `favs` and `recents`: see "Quick access and explorer"; a store with no such arrays reads with `[]`. `templates`: the motif models shared by all drafts, `{ id: 't-1', name, length, notes }` (see "Motifs and blocks"); `loadStore` drops a template with no string `id` or `name`, no `length` over 0 or no `notes` array. `view` keeps the options of the page: `tool` is `select`, `pencil` or `strum`; `layer` is 1, 2 or 3, the active layer; `grid` is one of `GRIDS`; `snap` is a boolean; `strumMs` is 20, 40, 60 or 90; `preview` and `panel` are booleans, the learner preview and the lesson panel open in the right column from 1280 px (see "Layout"); `zoom` is a boolean, the big preview; `lyrics` is a boolean, the lyrics band of the roll ("Paroles sur la grille"); `chip` is `lessons`, `motifs`, `templates` or `favs` and `sort` is `recent` or `name`, the explorer; `arrival` is `fall`, `out`, `in` or null (the arrival of the learner settings), the switch of the learner preview. `arp` is `{ size, figure, step, bars }`, the last choices of the arpeggio panel: `size` 3 or 4, `figure` one of `FIGURES`, `step` one of `ARP_STEPS` (1/2, 1/3, 1/4), `bars` one of `ARP_BARS` (1, 2, 4). `readView` replaces each invalid value by its default (`select`, 1, 0.5, true, 40, true, true, false, true, null, `lessons`, `recent`, and for `arp` 3, `up`, 1/2, 1). A view change writes the store at once, with no "saved" message. Autosave 500 ms after the last change, and on `pagehide`. When the write fails, a toast says so; the studio still works in memory. |
| `valiha.preview.v1` | `{ meta, midi }`: `meta` is the `lesson.json` object of the draft (`id` "apercu" and `title` "Sans titre" when empty, sections with start not before end removed), `midi` is the base64 string of the `song.mid` bytes. Written by "Essayer dans l'appli élève" (inactive with no note), which then opens `index.html?preview` in a new tab. The learner app plays and scores the lesson and saves no progress (`docs/learner-app.md`, "Studio preview"). |
| `valiha.settings.v1` | The lamp button writes `theme` (see "Layout"), "Son du valiha" writes `sound`, "Octave du clavier" writes `midiOctave` (the learner app uses the same settings). Read only: hand palette of the learner app, `micGain` and `micLatencyMs` for the entry by the valiha, `arrival`, `effects`, `handGuide`, `handPictures` and `fingering` for the learner preview. |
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
  instruction, tuning, bpm, sections, comments, artist, origin, recording,
  lyrics, lyricsSource, author, source, licence`;
  `tuning` is the key of the draft, also in the preview, the share link and
  Mes disques),
  2-space indent, final newline. Text fields are trimmed. `comments` is there
  only when the draft has one or more (a lesson with no comment stays a
  version 1 file). `artist`, `origin`, `recording`, `lyrics` and
  `lyricsSource` only when not empty after trim. A line of `lyrics` is
  `{ startBeat, text }`, plus `translation` only when it is not empty.
- `draftToMidi(draft, tuning)` (the tuning of the key of the draft, so a fa
  string in Sol writes fa♯): one tempo (`bpm`), time signature
  `[beatsPerBar, 4]` at tick 0, `ticks = round(beat * 480)`, velocity 0.8.
  With notes of layer 1 only: one track with no name (the same bytes as
  before the layers). Else one track per layer, named "Palier 1",
  "Palier 2", "Palier 3" (empty layers have no track). It writes the notes of `expand(draft, tuning)`: the blocks
  become plain notes. The lesson format does not change, and the preview and
  the share link carry the same notes. `lessonToDraft` gives plain notes, no
  motif.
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
  tracks (drum channel unchecked), the key ("Accord", `#midikey`: "Do" or
  "Sol", radios, arrows move; preselected `bestKey`), transposition -24 to
  +24 semitones (preselected `bestShift` for the key), grid
  alignment, notes with no string (drop or replace by the nearest string),
  tempo change and merge warnings. Creates a new draft in the chosen key.
  `bestKey(midis, tunings)`: for each key, the notes that find a string with
  its best transposition (`fitCount`); the most notes win, then the smaller
  transposition, then Do. A tune in sol major (fa♯, no fa) gives Sol with no
  transposition (in Do it needs 5 semitones). The key follows the tracks
  until the teacher chooses one; a new key forgets the choices of "Notes hors
  de l'accord".
- Lesson folder: select `lesson.json` and `song.mid` together, or drop them.
  `lessonToDraft(meta, bytes, tuning)` builds a draft with the tuning of
  `meta.tuning` (Do when unknown); the draft takes the id of this tuning, comments included (sorted by start; a
  version 1 file gives no comment), the song card and the lyrics (lines sorted
  by start, no translation gives `''`). The test suite checks that the starter
  lessons go from folder to draft to folder with the same `lesson.json`, notes, sections and
  tempo, and that a folder with comments or lyrics gives the same `lesson.json` again.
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
  when the note is 24 px wide or more. A note of layer 2 or 3 has its layer
  number at its start (14 px wide or more; then the name needs 34 px). A
  note above the active layer is drawn at 35 % and stays editable (see
  "Layers"). Selected: outline in `--fg`. Warning:
  dashed outline in `--bamboo`. The notes before "Nettoyer": dashed capsules.
- Blocks: see "Motifs in the studio". The roll draws the notes of
  `expand(draft)`: free notes and block notes look the same; a block also has
  its frame and its name tag.
- Preview of a result (`o.phantom()`: the arpeggio of the panel, a motif
  dragged over the roll): capsules in hand colour at 35 % with a dashed
  `--fg` outline.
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
- Lyrics band: see "Lyrics and song card". When it shows, it takes 30 px at
  the bottom of the canvas and the rows share the rest.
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
"Layout"). Toolbar width (container query, the width inside its padding), so
that no control is cut. Each step comes from the sum of the controls: from
1408 px the motif buttons "Répéter", "Créer un motif" and "Arpège" show their
text (else icon only, the text in the tooltip); below 1500 px the "Grille"
label hides and the separators get narrower; below 1190 px the toolbar
buttons are 28 px; below 1056 px they are 25 px wide, the separators hide and
the layer group becomes one button (`#layerbtn`, see "Layers"); below 803 px
the buttons are 24 px wide with 1 px between them.
From 900 to 999 px of window the toolbar takes two rows (68 px high).

Ctrl+wheel zooms, wheel scrolls, two fingers scroll and zoom. Keys (roll
focused): Enter adds a note at the playhead, arrows move the selected notes
and blocks by one grid step or one string (playhead and keyboard row when
nothing is selected), Shift+arrows change the length of the notes, Alt+Up and
Alt+Down shift by one string ("Décaler"), Shift+1, Shift+2, Shift+3 (the layer of the
selected notes, else the active layer; by key position), Delete, Ctrl+A (notes and blocks),
C, X, V, D, Z, Y, Ctrl+Shift+Z, Escape (empties the selection, then ends the
motif edit mode),
Space, Home, 1, 2, 3 (tool, by key position, so AZERTY needs no Shift), G
(snap), Q (align the selection to the grid), S (strum up), Shift+S (strum
down), N ("Nettoyer").

Keys of the page, also when the roll has the focus, not in a text field, a
dialog or a popover (the arpeggio panel aside): E opens or closes the
explorer, "/" goes to its search, P makes the learner preview big or small,
Escape closes the explorer, then makes the big preview small.

The help ("Aide du studio", `#keyhelp`, header button "Aide") has three
tabs, so that it never scrolls (the panes share one cell, the popover keeps
the height of the tallest one): "Grille des notes" (the keys of the roll),
"Studio, saisie et motifs" ("Partout dans le studio": E, /, the arrows and
Enter of the explorer, P, Escape; the keys of the entry by the valiha and the
MIDI keyboard; a short help "Motifs et blocs", 5 lines: create, place, edit
once for all, repeat and shift, models) and "Signaler" (the report form of
`feedback.js`, page `studio`, no lesson id; see `docs/learner-app.md`,
"Reports"). Arrows move between the tabs.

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
  « Commenter »." Up, Down, Left and Right move between the 4 tabs.
- Export: an error of a comment in the export dialog opens the tab and the
  editor of this comment.
- The preview and the share link carry the comments (`lessonMeta`).

## Lyrics and song card

The song card (`artist`, `origin`, `recording`, `lyricsSource`) and the lines
of the lyrics (`lyrics`), format 1.5 of `FORMAT.md`. The learner app shows
them in the tabs "Chanson" and "Paroles" of the lectern and in the karaoke
band (`docs/learner-app.md`). A line has a start in beats and a text in the
syntax of `lyrics.js`: each syllable takes the next onset of layer 1 from the
start of its line. The teacher types no time for a syllable.

- Tab "Paroles" (fourth tab of the form, after "Commentaires", same panel
  rules): on top the fields "Artiste" and "Origine" (80 characters each, side
  by side), "Enregistrement d'origine" (`type="url"`, an `https://` URL) and
  "Source des paroles", each on a full row with its message line ("80
  caractères au plus.", "Commence par https://.", "Source requise."). A
  change is one command `setMeta`. Under them one row per line, as the
  comments: the text on one line (the full text in the tooltip) and its start
  under it (`fmtAt`). A row with an error has an alert icon, and the tooltip
  gives the error. A click moves the playhead to the start and opens the
  editor. Empty: "Aucune ligne. Placez la tête de lecture sur la première
  note de la ligne, puis choisissez « Ajouter une ligne au curseur »." At
  the bottom: "Ajouter une ligne au curseur" (the editor of a new line at the
  playhead, on a whole beat; a line that starts there opens instead) and the
  toggle "Paroles sur la grille" (`#lyricsbtn`, `aria-pressed`, kept in
  `view.lyrics`). Up, Down, Left and Right move between the 4 tabs. In a
  300 px column the tab text is 12 px, so that no tab is cut.
- Editor (`#lyricpop`, the `.notepop` component of the comment editor, no
  scroll): the label "Ligne des paroles" and the count "n / 300", "Texte" (3
  lines, `maxlength` 300) with the syntax help under it ("- coupe les
  syllabes, -- garde un trait d'union, _ prolonge, [Do] pose un accord"),
  "Traduction, facultative" (300), "Début, en temps" (a number, the step of
  the grid, and the start in bars and beats next to it), a trash button
  "Supprimer" (only for a line that exists), "Annuler" and "Enregistrer".
  "Enregistrer" is inactive with an empty text ("Écrivez le texte de la
  ligne."), a start that is not a number of beats from 0, or the start of
  another line ("Une autre ligne commence à ce temps."). It opens under the
  section band at the line start; the roll scrolls there first. "Enregistrer":
  the trimmed texts, one command `setLyrics`. "Supprimer": one command, then
  the toast "Ligne supprimée" with "Annuler". Escape or a click outside
  closes it with no change.
- Roll: with "Paroles sur la grille" on and one line or more, a band of 30 px
  under the rows ("Paroles" in the bridge column) shows each syllable under
  its onset, and its chord above it in small mono type (`--muted`). A
  syllable stops before the next one. A syllable with no onset does not show;
  its line has the error. `lyricMarks(draftToLesson(draft))` gives the
  syllables in beats (pure, tested). A click or a drag in the band moves the
  playhead, as in the ruler.
- Export: an error of a line opens the tab "Paroles" and the editor of this
  line; an error of a song card field opens the tab and the field.
- The preview and the share link carry the song card and the lyrics
  (`lessonMeta`).

## Motifs in the studio

Rule: every motif action is a visible button with a tooltip. Keys are extra.
One gesture is one command (`chain` of `studio-roll.js` runs several commands
as one; its label joins the labels of the commands that change the draft).

### Toolbar group "Motifs"

After "Nettoyer", in this order:

- "Répéter" (`#repeatbtn`, menu `#repeatmenu`: "×2", "×4", "×8", "Jusqu'à la
  fin du passage"). Target: the selected free notes (`repeatNotes`, span
  `repeatSpan(first start, last end, grid)`: rounded up to the grid step, one
  step at least) and the selected blocks (`repeatBlocks`, linked copies). With
  nothing selected: the passage that loops, its free notes (`repeatNotes`,
  span = the passage length) and a linked block (`placeMotif`) for each of its
  blocks, L beats apart; label "répéter le passage « name »". "Jusqu'à la fin
  du passage": as many copies as fit up to the end of the passage that holds
  the first selected item (else the passage that loops); per block with its
  motif length. Inactive items say why ("Sélectionnez des notes ou des blocs,
  ou choisissez un passage.", "Sélectionnez des notes ou des blocs dans un
  passage.", "Le passage n'a pas la place pour une copie de plus."). The new
  copies join the selection.
- "Décaler vers l'aigu" (`#shiftup`) and "Décaler vers le grave"
  (`#shiftdown`), Alt+Up and Alt+Down: the selected free notes (`moveNotes`
  with dRow ±1, label "décaler n notes d'une corde") and blocks
  (`shiftBlocks`), one command. Inactive with "Sélectionnez des notes ou des
  blocs.".
- "Créer un motif" (`#motifbtn`): the selected free notes become a motif and
  one block (`makeMotif`). Start: the first start, down to the grid step.
  Span: `repeatSpan(start, last end, grid)`. The name popover (`#namepop`, the
  `.notepop` component) asks the name, prefilled "Motif n"; Enter saves,
  Escape cancels. The new block is selected. Inactive in the motif edit mode
  and with no free note selected.
- "Arpège" (`#arpbtn`, `aria-expanded`): opens or closes the arpeggio panel.

### Tab "Motifs" of the left column

The second tab of the quick access (see "Quick access and explorer"): the
motifs of the open draft. The list scrolls alone. With no draft: "Ouvrez ou
créez une leçon pour voir ses motifs."

- Header: two text buttons, always visible: "Créer un motif" (`#mcreate`, as
  the toolbar button, inactive with its reason) and "Arpège" (`#marp`, opens
  or closes the arpeggio panel). With more than 8 motifs, a search
  (`#motifsearch`, "Rechercher un motif"; "Aucun motif ne correspond."). A
  search box (`.st-search`) has one frame: the input inside has no border and
  no background.
- One row per motif (`draggable`). Line 1: the name (ellipsis, full name in
  the tooltip), "n blocs" or "Aucun bloc", and on the right 3 icon buttons
  with tooltips: "Enregistrer comme modèle" (`addTemplate`, toast "Modèle
  enregistré." with "Annuler"), "Renommer" (name popover, `renameMotif`),
  "Supprimer" (`removeMotif`; toast "Motif supprimé avec ses n blocs." with
  "Annuler", a command that puts the motif and its blocks back). Line 2: a
  picture of its notes (as the drafts) and two small text buttons: "Poser"
  (`placeMotif` at the playhead, snapped) and "Modifier" (motif edit mode on
  its first block; with no block, one is placed at the playhead first). A
  motif with an error has an alert icon before its count and the error in its
  tooltip. The row of the motif in edit mode is highlighted.
- Drag a row onto the roll: the roll shows the motif at the beat under the
  pointer (snapped); the drop places a block there.
- Empty text: "Choisissez des notes, puis « Créer un motif ». Ou ajoutez un
  arpège."
- The templates are in the explorer (chip "Modèles") and in the quick access
  when they are favourites or recent items.

A command from the column, the quick access, the explorer or a drop ends the
motif edit mode first. An error of a motif in the export dialog opens this tab
and the name popover of the motif.

### Blocks in the roll

- Frame: a light `--bamboo` area (9 %) over the rows and the span of its notes
  (`blockSpan`), with a thin `--bamboo` outline; name tag on the top line of
  the frame (`--surface-2`): a dot in the colour of the motif (the note
  colours, by the place of the motif in the draft: linked blocks share it),
  the motif name and the shift ("+2", "-1"). A name that does not fit ends
  with an ellipsis; the block bar shows it in full.
- Selection: blocks have their own selection (`roll.blocks`), next to the
  free notes (`roll.selection`). A click on a block note or its frame (or its
  tag) selects the block, Shift+click toggles it, a rectangle takes both. A
  drag moves the selected notes and blocks as one group (beat snapped on the
  grabbed item, vertical drag = rows: `moveNotes` and `moveBlocks`, one
  command). Double click on a block: motif edit mode. Delete, cut, copy,
  paste, duplicate work on both. Duplicate of a block = `repeatBlocks(ids,
  2)`. The clipboard (`copyClip`) keeps the draft uid: in the same draft a
  block pastes as a linked block (`pasteClip`), elsewhere (or when its motif
  is gone) as free notes. Right click on a block selects it; with the pencil
  it opens the menu (it does not remove the block).
- Selected block: outline in `--fg`, and the floating bar (`#blockbar`, DOM
  over the roll, above the frame, below it when there is no room) with, first,
  the full motif name and "n blocs liés" ("1 bloc" when it is alone; with
  blocks of several motifs: "n blocs" and "n motifs"), then
  "Modifier le motif" (one block only), "Répéter" (the repeat menu), "Aigu",
  "Grave", "Détacher" (`detachBlock`, one command for all the selected
  blocks; the new free notes are selected), "Supprimer". Hidden during a drag,
  in the motif edit mode and when the block is out of view.
- Selected notes: with 2 free notes or more selected, no block selected and
  no drag, the same kind of bar (`#notebar`, `roll.noteBox()`, same placement)
  shows "Créer un motif", "Répéter" (the repeat menu), "Aigu", "Grave" and,
  only when the selection has a chord, "Arpéger les accords" (opens the
  arpeggio panel with the focus on "Arpéger les accords choisis"). It also
  shows in the motif edit mode, where "Créer un motif" is inactive with its
  reason. So the motif actions keep a visible text when the toolbar shows
  icons only.
- Roll menu: "Créer un motif", "Modifier le motif" (one block selected) and
  "Reprendre le passage" (the passage under the right click in the band, else
  the passage that loops).
- Hints: "Cliquez pour choisir le bloc, glissez pour le déplacer,
  double-cliquez pour modifier son motif." (hover), "Bloc choisi : glissez
  pour le déplacer, double-cliquez pour modifier son motif. Alt+↑ ou Alt+↓ le
  décale d'une corde." (one block selected), else the count ("2 notes et 1
  bloc sélectionnés", `selText`).

### Motif edit mode

- Starts with a double click on a block, "Modifier le motif" (bar, menu) or
  "Modifier" (column). The entry by the valiha stops.
- The roll edits `cur()`: the motif notes seen at the place of the open block,
  with the motif note ids (`from.note`). Each command of the roll goes through
  `inMotif(cmd, blockId, tuning)`: all tools and keys work, and the other
  blocks of the motif follow at once. Selection ids are motif note ids.
- Drawing: the open block frame in `--fg`; the free notes and the other
  blocks dimmed (22 %, the blocks of the same motif 50 %), not editable.
- Banner over the section band (`#motifbanner`): "Motif « name » : vos
  changements s'appliquent à ses n blocs." and "Terminer". Escape empties
  the selection, then ends the mode. Undo that removes the block ends it.
- Hint: "Motif « name » : double-cliquez pour ajouter une note, tous ses
  blocs suivent. Échap pour terminer."
- "Créer un motif" is inactive. "Ajouter" of the arpeggio panel adds the
  arpeggio notes into the motif.

### Passages

- Tab "Passages": under each row, "Reprendre" (`repriseSection`), "Monter" and
  "Descendre" (`moveSection` with the neighbour), small buttons with an icon
  and a text, on one line (no wrap in the 300 px column). Tooltips: "Reprendre : ses notes deviennent un motif, et une
  copie liée se pose juste après. La suite du morceau se décale de L temps.",
  "Monter : le passage et ses notes passent avant « name ».", "Descendre :
  ... après « name »." Inactive for the first or last row and for a passage
  with no length, with the reason.
- Overview: a chapter dragged 4 px or more follows the pointer; a line
  (`#chapdrop`) shows the passage edge where it goes; the drop is one
  `moveSection`. A click with no drag still loops the passage.
- The loop follows its passage (`movedIndex`).

### Arpeggio panel

`#arppop`, a manual popover of the `.notepop` component, 340 px wide, at the
left of the window over the left column, top at the roll top: the roll shows
the result at the playhead. Opening it scrolls the roll so that the playhead
is clear of the panel. No inner scroll.

- "Accord sur": a select of the strings in pitch order ("do 4, corde 2").
  Default: the lowest selected note, else the last choice, else do 4.
- "Notes" ("3 notes", "4 notes avec l'octave"), "Figure" ("Montée",
  "Descente", "Aller-retour", "Basse alternée": `up`, `down`, `updown`,
  `alberti`), "Rythme" ("Croches" 1/2, "Triolets" 1/3, "Doubles" 1/4),
  "Longueur" ("1 mesure", "2 mesures", "4 mesures", `beatsPerBar` of the
  draft): segmented radio groups, arrows move. Kept in `view.arp`.
- Live preview: the arpeggio at the playhead (snapped) as preview notes in the
  roll. Hint: "Aperçu de l'arpège à la tête de lecture. Cliquez sur la règle
  pour le placer ailleurs, puis « Ajouter »."
- "Écouter": plays it once at the bpm of the draft. "Ajouter": `addArpeggio`
  at the playhead, the new block is selected, the panel closes.
- "Arpéger les accords choisis": `chordsToArpeggio` on the selected free
  notes with the figure and rhythm of the panel. Inactive with the reason
  when the selection has no chord.
- The x button, Escape, the "Arpège" button, the entry by the valiha and
  opening another draft close it.

## Entry by the valiha

The teacher plays the real valiha on the microphone, or a MIDI keyboard, and
the studio writes the notes. The mouse only corrects. The engine of the
microphone is `hear.js` of the learner app. The MIDI keyboard goes through the
same flow (see "MIDI keyboard").

- Toolbar button "Saisie au valiha" (microphone icon, `#capturebtn`), with a
  menu (`#capturemenu`), always the same items (an inactive item says why in
  its tooltip): "Pas à pas", "En temps réel" (inactive when the browser
  cannot hear the microphone and no keyboard is connected); "Source":
  "Micro", "Clavier MIDI" (radios); "Brancher un clavier MIDI"; "Octave du
  clavier" with "-" and "+"; "Arrêter la saisie" (Échap). The button
  is pressed while the entry is on. A dot shows the input level of the
  microphone, as "Jouer au
  micro" in the learner app: it stays still under reduced motion, and the
  label says the state ("Saisie au valiha : pas à pas, micro actif", "...
  : en temps réel, clavier MIDI"). The
  button is inactive with the `micProblem(true)` text only when the browser
  can hear neither the microphone nor a MIDI keyboard. An `openMic` error goes
  to a toast. A click on the button during a take stops the take.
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

### MIDI keyboard

`createMidi` of `input.js`, made at load with the tuning of the open draft
(its strings follow the key), the octave `settings.midiOctave` and `onOff`
for the key-off.

- Access: at load when `navigator.permissions.query({ name: 'midi' })` says
  `granted` (no prompt); else the item "Brancher un clavier MIDI" of the
  menu of the entry (inactive with "Clavier MIDI branché : names." when a
  keyboard is connected, or with the reason when the browser has no Web MIDI).
  Toasts: "Clavier connecté : names.", "Clavier MIDI débranché.", "Accès MIDI
  refusé. ...", "Aucun clavier MIDI détecté. ..." (only after the item).
- Indicator (`#midiind`, keyboard icon, after "Saisie au valiha"): shows
  while a keyboard is connected, tooltip and name "Clavier MIDI : names".
  Hidden, it keeps its place: the toolbar does not move.
- Play: each key plays its string with its velocity (`audio.pluck` with the
  pitch of the string), the string vibrates in the roll and flashes in the
  preview, as a click on its bridge. At any time, also during playback. A
  MIDI message is not a user gesture: the sound starts after the first click
  or key of the page.
- Source of the entry: "Clavier MIDI" when a keyboard is connected, unless
  the teacher chose "Micro"; else "Micro". With "Clavier MIDI" the
  microphone stays closed. With "Micro" the keys still write notes (MIDI and
  microphone). A change of source during the entry starts it again with the
  new source. A keyboard that goes away stops an entry that had the keyboard
  only.
- "Pas à pas": the keys within 50 ms of the first one (`ONSET_GROUP`) are one
  chord: `takeGroups(keys, now, 0)` (no wait, a key has no detection delay).
  The chord goes in at the playhead with the entry length, then the playhead
  moves on, as a group heard on the microphone. Space, Backspace and Escape
  work the same.
- "En temps réel": the same count-in, clicks and `EARLY` rule. A key is a note
  at `keyBeat(at, start, bpm)`: its `performance.now()` time in beats from the
  start of the take, one tick, no latency removed. Its key-off sets its length
  (`keyLength(on, off, grid)`: the nearest grid step, one step at least; snap
  off: one tick, 1/16 beat at least). With no key-off the note keeps the entry
  length. A take with no key: toast "Aucune touche jouée pendant la prise.".
- "Octave du clavier": the setting `midiOctave` of the learner app (-2 to 2,
  "-" and "+" inactive at the limits), saved at once; the menu stays open.
  After 5 keys in a row with no string (`'outside'`), the hint line says once
  per page: "Touches sans corde : changez l'octave du clavier dans le menu
  « Saisie au valiha »." for 5 seconds.
- Hints with the keyboard as source: "Pas à pas : jouez une touche ou un
  accord au clavier MIDI. ...", "Décompte d'une mesure, puis jouez au tempo au
  clavier MIDI. ...", "Prise en cours : jouez au tempo au clavier MIDI. ...".
  The hint line has its full text in its tooltip.
- Aide du studio, "Saisie au valiha": "Clavier MIDI : joue les cordes.
  Pendant la saisie, écrit les notes."

## Key of the lesson

A lesson is for a valiha in Do (`valiha-16`) or in Sol (`valiha-16-sol`, each
fa string one semitone up: fa♯). The studio loads both tunings (`KEYS`) at
start. `tuning` in `studio.js` is the tuning of the open draft: the roll
labels, the preview, the sound, the arpeggio strings ("Accord sur"),
`validate`, `draftToLesson`, `draftToMidi`, the MIDI keyboard and the pitches
of the microphone use it. The roll, the overview and the preview keep the
tuning object, so `useTuning` copies the strings of the key into it (the two
keys have the same strings, hands and pitch order) and makes the ring again.

- Lesson panel, tab "Leçon", last row: "Accord" with the switch "Do" | "Sol"
  (`#f-key`, radios, arrows move; tooltip of "Sol": "Valiha en Sol : les
  cordes fa montent d'un demi-ton (fa♯)"). A change is one command
  (`setMeta('tuning', id)`, "modifier l'accord"). The notes stay on their
  strings: the fa notes become fa♯ notes, and back. The roll, the preview and
  the sound change at once; undo goes back.
- Export, share link, "Essayer dans l'appli élève" and Mes disques carry the
  key in `tuning`. The learner app reads each lesson with this tuning.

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

## Layers

A note has a layer: 1 (no `layer` key), 2 or 3. The learner chooses a
version ("Simple", "Enrichie", "Complète"); the notes above it are ghost
notes that the app plays (`docs/learner-app.md`). UI word in the studio:
"palier". The word "niveau" is not in the UI.

- Active layer (`view.layer`, 1 by default): the toolbar group "Palier",
  after the strum menu. Three buttons "1", "2", "3" (`data-layer`,
  `aria-pressed`, the `.st-group` of the tools), tooltips "Palier 1 : notes
  de base, version Simple", "Palier 2 : notes ajoutées, version Enrichie",
  "Palier 3 : notes ajoutées, version Complète". `readView` does not keep it:
  each load starts at 1.
- New notes get the active layer (`withLayer` of `studio-roll.js`): pencil,
  double click, Enter, the strum tool, the entry by the valiha and the MIDI
  keyboard (step and take), "Ajouter" of the arpeggio panel (the notes of the
  new motif, or the notes added to the open motif). Copy and paste,
  duplicate, repeat, move and the blocks keep the layer of each note.
  "Arpéger les accords" gives each figure the lowest layer of its chord.
- Roll: a note above the active layer is at 35 % and stays editable. A note
  of layer 2 or 3 has its number at its start. Active layer 3: nothing is
  dimmed. The same holds for the block notes and in the motif edit mode.
- Note bar (`#notebar`, 2 notes or more selected): "Palier" and three
  buttons (`data-setlayer`). The common layer of the selected notes is
  pressed, none when they differ. A click runs `setLayer(ids, k)` (through
  `inMotif` in the motif edit mode), then the toast "Palier 2 pour 4 notes."
  with "Annuler". No change: no command, no toast.
- Keys (roll focused): Shift+1, Shift+2, Shift+3 (key position, so AZERTY works).
  With selected notes: `setLayer`, as the note bar. Else: the active layer.
- "Proposer les paliers" (`#layerprop`, layers icon, after the group): runs
  `applyLayers(ids, tuning)` on the selected free notes, else on all the free
  notes; in the motif edit mode on the notes of the motif. Toast "Paliers
  proposés : 12 au palier 2, 5 au palier 3." with "Annuler" (counts of the
  target notes after the command). No change: the toast "Rien à changer : les
  paliers proposés sont déjà en place." and no history entry. Inactive with no free
  note ("Aucune note libre. Ajoutez des notes ou modifiez un motif.").
  Rules of `proposeLayers(notes, beatsPerBar, tuning)`. A group is the notes
  that start less than 1/16 beat after the first note of the group (as
  `chordsToArpeggio`). The lead note of a group is its note nearest in
  pitch to the melody: the median pitch of the notes alone in their group
  (the higher note on a tie). With no note alone, the lead note is the
  highest note. So an octave over the melody is not taken for the melody.
  1. Layer 1: the lead note of each group on a beat (whole beat).
  2. A bar with notes and no layer 1 note: the lead note of its first group
     goes to layer 1.
  3. Layer 2: the lead note of each group on a half beat, and the other notes
     of the groups on the first beat of a bar.
  4. Layer 3: all the other notes.
- Narrow toolbar (below 1056 px, see "Roll"): the group and "Proposer les
  paliers" become one button (`#layerbtn`) that shows the active layer
  number. Its menu (`#layermenu`) has the three layers (radios) and
  "Proposer les paliers".
- Warning of `validate`: "Le palier 1 est vide : la version Simple n'a pas de
  note." (`ids: []`, beat 0). "Points à vérifier" goes to beat 0 and selects
  nothing.
- Learner preview: the version of the active layer. The notes above it go to
  `lanes.draw`, `radial.draw` and `overview.draw` with `ghost: true` (new
  objects, the memo of `draftToLesson` does not change). They give no hit and
  no guide. The sound of the studio plays all the notes.
- Export, share link and "Essayer dans l'appli élève": `draftToMidi`, one
  track per layer ("Palier k"), see "Export".

## Layout

Direction A of the redesign ("Le valiha à plat",
`valiha-docs/maquette/directions/studio-a-valiha-a-plat.html`). No page
scroll. Grid: header 52 px; drafts on the left; in the centre the overview,
the toolbar, the roll and the status line; on the right the learner preview
(top) and the lesson panel (below).

| Part | Size |
|---|---|
| Left column (quick access) | 232 px, 196 px up to 1380 px of window |
| Right column | 340 px, 300 px up to 1380 px of window |
| Overview, toolbar, status line | 66, 46 and 28 px high; 60, 44 and 26 px up to 820 px of window height; toolbar 68 px from 900 to 999 px of window (two rows) |

- Header: title of the draft, save state (hidden below 1280 px), "points à
  vérifier" (below 1100 px only the icon and the count, the text stays for
  screen readers; with nothing to check the pill keeps its place, hidden),
  "Importer" (icon only below 1100 px), "Essayer dans l'appli élève",
  "Exporter", the toggles "Aperçu élève" (`#previewbtn`) and "Réglages de la
  leçon" (`#panelbtn`) with `aria-pressed`, "Son du valiha" (`#soundbtn`),
  the lamp (`#theme`), back to the
  learner app. The toggles are inactive with no draft.
- "Son du valiha" (`#soundbtn`, speaker icon, tooltip "Son du valiha :
  Standard"): a menu (`#soundmenu`) with the 4 sounds of `SOUNDS` (radios:
  "Standard", "Cordes métal", "Cordes de bambou", "Doux") and "Écouter" (do 4,
  mi 4, sol 4, do 5). It stays open, so that the teacher compares. A choice
  sets `audio.sound`, saves the setting `sound` of the learner app and plays
  the 4 notes. `applyTheme` sets `audio.sound` from the settings at load and on
  a `storage` event, so a choice in the learner app applies too.
- Lamp (`#theme`, the lamp icon of the learner app): "Allumer la lampe (mode
  sombre)" or "Éteindre la lampe (mode clair)", the label names the theme
  that it gives and follows the system theme too. A click saves the other
  theme than the one on the screen in `valiha.settings.v1` (`saveSettings`),
  then `applyTheme` applies it and reads the canvas colours again. The learner
  app uses the same setting.
- Left column: the quick access (see "Quick access and explorer"). The
  pictures of the notes: 40 x 28 px SVG, one line per note, high strings at
  the top, hand colour.
- Overview: the whole lesson with `createOverview` of `lanes.js` on a strip
  of paper (paper tokens in both themes, as in the learner app), the playhead
  and the chosen passage. Above the strip, the passages as typed chapters
  (buttons, `aria-pressed`, a click loops the passage or stops the loop, a
  drag moves the passage).
  Under the notes, one bamboo mark per comment. A frame shows the visible part
  of the roll (`roll.span`). A click on the strip moves the playhead (snapped
  as the ruler) and centres the roll on it; a drag centres the roll on the
  pointer and keeps the playhead (`roll.scrollTo`). Right of the strip: the
  clock "0:06 / 0:20" (`#clock`, fixed width: the strip does not move when
  the time gets longer).
- Toolbar, in this order: undo, redo; tools, strum menu; the layer group and
  "Proposer les paliers" (see "Layers"); "Saisie au valiha",
  the MIDI keyboard indicator (`#midiind`, its place stays), "Nettoyer"; "Répéter", "Décaler vers l'aigu", "Décaler vers le grave",
  "Créer un motif", "Arpège" (see "Motifs in the studio"); grid, snap; zoom out, zoom in, "Tout afficher"; "Commenter"
  (`#commentbtn`: the range of the selection, else the passage that loops;
  inactive with "Sélectionnez des notes ou choisissez un passage."); then on
  the right "Tête de lecture au début" (`#home`), "Écouter" (round), loop,
  metronome, "Prise audio" (with no take its place stays empty, so that the
  transport does not move); keyboard help.
- Status line: the hint (`#hint`, one line, ellipsis) on the left; on the
  right (`#pos`, fixed width, right aligned) the string and the time under the pointer ("Corde 4 (ré 4), mesure 3, temps 2",
  time on the grid step, 1/16 beat when snap is off, through `roll.at`), else
  the count of selected notes and blocks.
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
  The preview shows the version of the active layer: see "Layers".
- Big preview (`#pvzoom` in the preview header, before the x button,
  `aria-pressed`, "Agrandir l'aperçu" or "Réduire l'aperçu", key P,
  `view.zoom`): the ring box (ring, radial notes or lanes) takes the place of
  the roll and the status line, under the overview and the toolbar, which stay
  usable: the teacher plays the lesson and watches it big. In the column the
  preview keeps only its header (with `#pvzoom`) and the arrival switch, and
  the lesson panel takes the freed height. The left column, the overview and
  the toolbar do not change size.
  Below 1280 px the box stops at the left edge of the column over the roll.
  The canvases follow their box (`ResizeObserver` in `radial.js` and
  `lanes.js`; the ring is an SVG with a viewBox). The same button, P or
  Escape makes it small again; closing the preview ends it. The key P opens
  the preview first when it is closed. The roll gives its focus to the button.
- Lesson panel: the tabs "Leçon", "Passages", "Commentaires", "Paroles" (a segmented
  control) and the fields in two columns (title, id, instruction full width).
  Each field has a message line of fixed height under it: one line, a short
  text that fits a half column ("Titre requis.", "Minuscules, chiffres et
  tirets.", "Entier de 30 à 240.", "160 caractères au plus.", "Auteur
  requis.", "Source requise."), the full text of `validate` in its tooltip. A
  message never moves the form. The same rule holds for the message line of
  the "Passages" tab ("Début et fin : 0 temps ou plus.", "La fin doit suivre
  le début.", "Les passages se chevauchent.") and of the dialogs (MIDI import,
  lessons of the path). The dialogs open near the top of the window
  (`margin-top: 7dvh`), so that a dialog that grows does not move.
  The form keeps its height when another tab shows; the passages, the
  comments and the lyrics lie over it and only their list scrolls. A tab that opens
  (`selectTab`: new lesson, export error) opens the panel first.
- Each part of the right column closes (its x button or its header toggle);
  with both closed the roll takes the width. From 1280 px their state is
  `view.preview` and `view.panel`. From 900 to 1279 px the column opens over
  the right of the roll, under the overview and the toolbar, `min(340px,
  75%)` wide; it is closed at each load and its state is not kept.
- Below 900 px: a message says that the studio needs a computer or a
  landscape tablet. The explorer takes the place of the quick access, with the
  lessons only (no chip, sort, create button or detail pane): a click on a
  card opens the draft read only, and the export works.

## Quick access and explorer

A teacher gets many lessons, motifs and templates. The left column holds the
quick access; the explorer holds all of them.

### Data

`studio-model.js`, pure, each returns a new store:

- `itemKey(kind, id, uid)`: `lesson:<draft uid>`, `template:<template id>`,
  `motif:<draft uid>:<motif id>` (a motif belongs to its lesson).
  `readKey(key)` gives `{ kind, id, uid }`; `findItem(store, key)` the
  draft, template or motif, or null.
- `toggleFav(store, key)`: adds the key first in `favs`, or removes it.
- `pushRecent(store, key)`: the key first in `recents`, once, 6 at most
  (`RECENT_MAX`).
- `pruneKeys(store)`: drops the keys whose item no longer exists.
  `loadStore` runs it, not each save, so that "Annuler" after a delete finds
  the star again. Limit: a new motif can get the id of a deleted one, and with
  it its star.

The studio pushes a recent item when a lesson opens (`openDraft`) and when a
motif or a template is placed ("Poser", a drop on the roll). A favourite or a
recent motif shows only while its lesson is open.

### Quick access (left column)

- Top: "Nouvelle leçon" (`#newbtn`, the menu "Leçon vide", "Partir d'une
  leçon du parcours", "Importer un fichier MIDI") and "Explorateur"
  (`#explorebtn`, grid icon, `aria-pressed`, key E).
- Two tabs (`.st-tabs`, arrows move): "Rapide" (`#tab-quick`) and "Motifs"
  (`#tab-motifs`, see "Tab Motifs of the left column").
- "Rapide": "Favoris" (`#favlist`, 8 at most, its own scroll when needed, 60 %
  of the tab at most; with more, "Tout voir (n)" `#favall` opens the explorer
  on the chip "Favoris"; empty: "Cliquez sur l'étoile d'une leçon, d'un motif
  ou d'un modèle."), then "Récents" (`#recentlist`; empty: "Les leçons
  ouvertes et les motifs posés viennent ici.").
- A row: the picture of its notes and the name (2 lines at most, no cut for a
  normal name); under the name a small kind icon (lesson: form, motif: motif,
  template: bookmark), one text button and the star. The kind is in the
  `aria-label` of the row ("Leçon : name", "Leçon ouverte : name", "Motif :
  name", "Modèle : name") and in its tooltip with the facts. The open lesson
  is highlighted. "Ouvrir"
  a lesson (inactive for the open one: "Cette leçon est déjà ouverte."),
  "Poser" a motif or a template at the playhead (`placeMotif`,
  `motifFromTemplate`; inactive with no draft). The star (`.st-star`,
  `aria-pressed`, "Ajouter aux favoris" or "Retirer des favoris") is filled
  in `--bamboo` for a favourite.

### Explorer

`#explorer`, over the main area and the right column, under the header. The
left column stays. "Explorateur", E, the x button (`#xclose`) or Escape opens
or closes it; the editor is as before. It closes when a lesson opens or is
created, when a motif or a template is placed, and on an error of the export.

- Bar (`.st-xbar`, one line from 960 px of window, compact chips; below 960
  px it may wrap): the chips "Leçons", "Motifs
  de la leçon", "Modèles", "Favoris" (`#xchips`, radios, arrows move,
  `view.chip`); the search `#xsearch` ("Rechercher partout", key "/"; it
  looks in the three kinds and each card then shows its kind; Escape clears
  it first); the sort `#xsort` ("Récents": recent items first, then
  the lessons by date, then the newest items; "Par nom"; `view.sort`); the create
  button `#xcreate` (fixed width; below 1100 px its icon only, its
  `aria-label` and tooltip start with its text): "Nouvelle leçon" (the menu of
  `#newbtn`), "Créer un motif" (the selected notes of the roll; inactive with
  the reason of the toolbar button), "Nouveau modèle" (goes to the chip
  "Motifs de la leçon" with its first motif chosen and the focus on
  "Enregistrer comme modèle"; inactive with no motif).
- Cards (`#xgrid`, the only scroll), all of the same height: the picture,
  the name on 2 lines (reserved), two lines of facts (reserved): "8 mesures,
  24 notes" then "9 déc." (a lesson, "Aucune note" when empty), "1 mesure, 6
  notes" then "liés : 3 blocs" or "aucun bloc" (a motif), "1 mesure, 6
  notes" (a template). The kind starts the second line when the list mixes
  the kinds (search, "Favoris"): "Leçon, 9 déc.". The star is on the top
  right corner of the picture, the tag "Ouverte" of the open lesson on the top
  left corner. A click chooses the card (`aria-pressed`); a double click or Enter
  does the main action ("Ouvrir", "Poser") and closes the explorer. Arrows
  move between the cards (Up and Down by one row), Home and End go to the
  first and the last one. Empty: "Aucun résultat." or a text for the chip.
- Detail (`#xdetail`, 280 px, no scroll): the picture, the name, the kind,
  the facts, then the actions as buttons with a text. A lesson: "Ouvrir",
  "Dupliquer" (the copy opens and is chosen; toast "Brouillon dupliqué" with
  "Annuler"), "Renommer" (name popover; the open lesson: `setMeta('title')`,
  one command of its history; another lesson: a toast "Leçon renommée." with
  "Annuler"), "Exporter" (opens the lesson, then the export dialog),
  "Supprimer" (the dialog "Supprimer le brouillon ?", then a toast with
  "Annuler"). A motif: "Poser", "Modifier", "Renommer", "Enregistrer comme
  modèle", "Supprimer". A template: "Poser", "Renommer" (toast "Modèle
  renommé." with "Annuler"), "Supprimer". Last: "Ajouter aux favoris" or
  "Retirer des favoris".
