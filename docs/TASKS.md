# Tasks

| Task | Content | Time | Status |
|---|---|---|---|
| 0. Validation | Mockup online, interviews with 5 teachers or players | 2 weeks | open |
| 1. Learner app | Touch ring view, falling notes, sound, 10 lessons, offline. Contract: `docs/learner-app.md` | 5 to 6 weeks | done 2026-12-07: learner app at Orfeo level (gap list in `valiha-docs/rapports/orfeo-ecarts.md`), real valiha player review open |
| 2. Library and format | `FORMAT.md`, public library, first recordings | 2 weeks | `FORMAT.md` and library done 2026-12-07, first recordings open |
| 3a. Studio on the device | Piano roll, MIDI and lesson folder import, sections, drafts on the device, export, learner preview. Contract: `docs/studio.md` | part of the 5 to 6 weeks of task 3 | done 2026-12-07 |
| 3b. Classes, accounts, payment | Server, classes, assignments, student progress, payment through a merchant of record | rest of the 5 to 6 weeks of task 3 | open, needs a decision on hosting and payment provider |
| 4. Archive of the elders | Microphone input, recordings of players, grant file | depends on funding | later. Microphone tuner of the learner tuning done 2026-12-08 |

## Task 0 details

1. Put the mockup online. Done: `app/index.html`, a copy of
   `~/dev/valiha-docs/maquette/valiha-maquette.html`, at
   https://valiha-mg.github.io/valiha/. Open: the "notify me" form.
2. Show it to 5 teachers or players, and to 2 or 3 diaspora associations.
3. Ask: would you use it with your students? On which device? Would you pay
   to manage a class?
4. Share it in diaspora groups and count the sign-ups.

Go criterion: 200 sign-ups and 2 motivated teachers.

## Mockup details to adjust in task 1

Donovan, 2026-12-02:

1. No Malagasy words in the UI for now.
2. 16 strings evenly spaced, string 1 (G) at the top centre, then
   alternate right and left (C right, D left, E right ...), string 16 at the
   bottom. Details in `docs/learner-app.md`.

## Task 2 details

Done 2026-12-07:

1. `valiha-library/FORMAT.md`: format version 1 of the lessons, tunings and
   path, licence rules, how a musician contributes a lesson.
2. The library is the source: `lessons/` and `tunings/` live in
   `valiha-library`. `npm run lessons` writes the starter lessons there.
   `npm run sync` copies them into `app/`. `test/library.test.js` checks the
   copy and every lesson of the library path.

Open:

1. First recordings: each string of real valiha, one folder per instrument.

## Feedback of Donovan, 2026-12-08

Done:

1. Studio: snap toggle (G, Alt inverts), grids down to 1/16 beat and
   triplets, quantize (Q), strum command (S, Shift+S), tools Sélection,
   Crayon, Grattage (1, 2, 3). Contract: `docs/studio.md`.
2. Learner app: several fingers at once, strum by sliding over the ring,
   chord and strum groups in wait mode, group links in the lanes.
3. Learner tuning: own pitch of each string with cents, guided microphone
   tuner, lessons keep their strings. Contract: `docs/learner-app.md`.

## Feedback of Donovan, 2026-12-09

Done:

1. Tuner screen "Accorder" instead of the dialog: header button, two ways
   ("L'appli suit mon valiha", "J'accorde mon valiha"), needle, string
   chips, the app sound stays on with the microphone, a wrong string is
   rejected.
2. Several valihas of the learner, 8 to 24 strings, quick switch. Lessons
   fit to the strings of the valiha (`fitNotes`).
3. Play on the microphone (`hear.js`): wait mode and play in time, free
   try on the ring, settings "Sensibilité" and "Décalage du micro",
   diagnostic WAV with `?debug`. Lesson 1 played through a fake microphone
   in Chrome: 16 of 16, no wrong note.

Open:

1. Test on a real valiha (one instrument is enough): the tuner, then lesson
   1 and lesson 8 on the microphone. Send a WAV made with `?debug` when a
   string is missed or added: it becomes a test of `hear.js`.
2. Chords of an octave or a twelfth that the lesson does not expect: the
   high string is not reported (by design, to avoid false notes).
3. Play in time on the microphone: the timing is not measured on a real
   device. Tune "Décalage du micro" if the notes come late.

Low-cost microphone (recording of Donovan, 2026-12-08): plucks at -45 to
-25 dB, noise floor at -45 dB, a third of the energy under 100 Hz, strings
up to 30 cents from the standard tuning. Done: expected strings accept 60
cents, free play uses a threshold over the noise floor, 80 Hz high-pass
before the tuner and the engine. The recording is a test of `hear.js`.
Chords (Donovan, 2026-12-08: two strings around a string gave that
string): the tolerance of an expected string stops before the next string,
a soft string of an expected chord counts. Chords mixed from the
recording are tests.

Membrane and fingering (Donovan, 2026-12-08). Done: a membrane around the
ring that each sounding string pushes out in the colour of its note (7
rainbow colours along the circle of fifths), following the real sound on
the microphone; two fingering methods ("Méthode courante", "Trois doigts")
in the settings, with the finger letters on the ring.

## Pupitre redesign (Donovan, 2026-12-09)

Done: the learner app is in the room of the Pupitre mockup
(`valiha-docs/maquette/directions/e-pupitre-disques.html`), in the style of
the blog of Donovan. Shelf of 78 rpm records for the path, record player,
original valiha with the membrane and the hands, lectern sheet with the
lanes, arrival of the notes (fall, from outside, from inside). No locks,
stars, XP, levels or combo. The UI before the redesign is the tag
`ui-classique`. Contract: `docs/learner-app.md`.

Open:

1. Phone 390 x 700: the note names on the ring are about 7 px; at
   1024 x 768 the octave numbers are about 7 px.
2. The number on the record player is a picture only (about 1 px high).
3. Play on the microphone with the new screen: not yet tested on a real
   valiha.

## Compose and keep the music (Donovan, 2026-12-09)

Done:

1. Mes disques: studio drafts and received discs on the shelf, share link
   with the whole disc in it (no server), import of a studio zip, tag
   "À rejouer" after 21 days. Contract: `docs/learner-app.md`.
2. Entry by the valiha in the studio: "Pas à pas" and "En temps réel" on the
   microphone, command "Nettoyer". Contract: `docs/studio.md`. Checked with a
   fake microphone (lesson 1 recording): step entry 16 of 16.
3. "Garder ce que je viens de jouer": the last 3 minutes of free play on the
   microphone become a draft, with the sound in IndexedDB. The studio plays
   the sound with the notes ("Prise audio").
4. Comments on a time range: lesson format 1.1 (`comments`), studio editor
   and tab, display on the sheet, comments of the learner on the device.

Open:

1. Studio redesign: Donovan chose the direction A "Le valiha à plat"
   (`valiha-docs/maquette/directions/studio-a-valiha-a-plat.html`). Done:
   strings on bridges, capsule notes, vibration and flash on play, overview
   strip, ring preview, side panel. Contract: `docs/studio.md`.
2. Test on a real valiha: step entry, take timing with "Décalage du micro",
   keep.
3. During a take, a string played exactly on a metronome click is lost when
   one of its harmonics 1 to 4 is near the click frequencies (mi 4, fa 4,
   si 4, fa 5, si 5): the click filter ignores them for 80 ms. Headphones
   avoid it. The learner app has the same filter with 500 ms.
4. Later, when the use asks for it: loop overdub, foot pedal keys.

## Motifs, repeat and arpeggios (Donovan, 2026-12-09)

Done: "Répéter" and "Décaler d'une corde", linked motifs placed as blocks
(edit once for all, detach, shift per block, models shared by all drafts),
passage reprise and order (buttons and drag of the chapters), arpeggio panel
(figure, rhythm, length, chords to arpeggios). Every action has a visible
labelled button (selection bar, block bar, "Motifs" column). Contract:
`docs/studio.md`.

Open: the typical valiha calls as starter models, when Donovan sends 2 or 3
calls (recording or strings).

## Studio and app feedback (Donovan, 2026-12-09, evening)

Done:
- Studio theme lamp in the top bar.
- Electric arcs run along the whole note, also on long notes.
- MIDI keyboard in the studio: play, step and real-time entry, source
  "Micro" or "Clavier MIDI", octave of the keyboard.
- Valiha sounds: "Standard", "Cordes métal", "Cordes de bambou", "Doux"
  (synthesized). Choice in the app settings and in the studio top bar.
- Preview zoom in the studio ("Agrandir l'aperçu", key P).
- Field messages on a fixed line, header and forms that never move (studio
  and app).
- Valiha en Do and valiha en Sol predefined (tuning `valiha-16-sol`, format
  1.2): app presets, key hint on the sheet, key switch per lesson in the
  studio, key choice at MIDI import.
- Studio quick access (favourites, recents, motifs tab) and explorer of
  lessons, motifs and models.

Open:
- Recorded valiha samples: only if Donovan records his valiha (licence
  known). The 4 sounds are synthesized.
- A MIDI note before the first click on the page makes no sound (browser
  rule: a MIDI message is not a user gesture).

## Lessons in layers (Donovan, 2026-12-10)

Done (option C: layers, adaptive offer, layer proposal):
- Format 1.3: tracks "Palier 2" and "Palier 3" of `song.mid`. Lesson 10 in
  3 layers (octave on the first and third beats).
- Learner app: versions "Simple", "Enrichie", "Complète" per range, ghost
  notes played by the app (silent with the microphone), record per
  version, offer of the next version after a mastered run at the base
  tempo or 2 good loops. Key V.
- Studio: active layer for new notes, layer of the chosen notes
  (Shift+1 to 3), "Proposer les paliers" (lead note near the melody
  register), notes above the active layer dimmed, preview by layer.

Open:
- `proposeLayers` reads the bars of `song.mid`. A song that starts with a
  pickup (lesson 10: 2 beats) gets layers 2 and 3 swapped; the teacher
  corrects them.

## Session of today and repertoire (Donovan, 2026-12-10)

The shelf of discs was beautiful but not practical: titles cut and hard to
read, no keyboard selection, no search. Donovan chose option D of 5
mockups (`valiha-docs/maquette/etageres/`, captures of the app in
`captures/app/`).

Done:
- Cabinet: "Séance du jour", 3 discs facing the learner (Reprendre or
  Commencer, À rejouer, Suivante, Ensuite). Rules in `repertoire.js`
  (`session`), tests in `test/repertoire.test.js`.
- "Tout le répertoire" (key /): dialog of fixed size, tabs Parcours and
  Mes disques, search with no accents, chips À rejouer, À découvrir, Do,
  Sol, listbox with the keyboard, group headings, pages with no scroll.
  "Ouvrir un disque" is in the tab Mes disques.
- Library format 1.4: optional field `group` (3 groups for the 10
  lessons). The studio keeps it from an imported lesson.

Open:
- The studio has no field to set `group`: a teacher edits `lesson.json`.

## Test on a real valiha (Donovan, 2026-12-10)

Done:
- Chord tolerance of wait mode: setting "Accords en mode attente" ("Toutes
  les notes", "2 notes sur 3" by default, "Une note suffit"). The other
  notes of the chord pass: no grade, not in the accuracy, "Notes tolérées"
  in the run summary. Cause: in a chord of 3 strings, the microphone
  sometimes misses the softest one, and wait mode held the clock on it.
  The notes count only when played together (0.15 s apart at most, plus
  the span of a strum): notes played one by one, far apart, pass nothing,
  and no note is graded before the chord counts.
- Lead-in before each start of a range: whole bars, the first notes come
  from the far end of the lanes (no note waits on its string, also with
  no space before the first note in the studio); the count-in clicks and
  numbers these bars, also in wait mode, while the notes move.
- "Taper le tempo": button near the tempo (phone: right of the
  metronome), key T, Space, claps or strings on the microphone; 4 taps or
  more set the tempo (`tap.js`).

Open:
- Help dialog on a phone (360 x 740 and 390 x 844): the tabs "Jouer" and
  "Repères" are taller than the dialog and scroll (before this task:
  "Repères" 745 px for about 570 px). The help needs shorter texts or one
  more tab.
- "Taper le tempo" on a real microphone: claps and plucks checked only on
  the low-cost recording (15 attacks of 16) and a synthetic signal.

## Interface in French and English (Donovan, 2026-12-10)

Done:

1. The learner app and the studio in French and English (`i18n.js`, the
   English text in `en-app.js`, `en-modules.js`, `en-studio.js`). Setting
   "Langue" in Réglages, tab Affichage; the studio follows it. Note names
   in letters in English (C4), solfege in French (do 4).
2. The author in the help of the learner app and of the studio: "Créé par
   Donovan Ratefison", link to https://donovan-ratefison.mg/ (`/en/` in
   English).

Open:

1. Content of the lessons in English (title, instruction, section names,
   groups): needs a field of the lesson format in `valiha-library`.
2. Help popover of the learner app on a phone (390 x 844): the tab "Jouer"
   is taller than the screen and scrolls (about 60 px in French, 40 px in
   English). Was there before the i18n.

## Feedback of Donovan, 2026-12-10

Done:

1. Touch screen: bigger string points (radius 12, pulse ring 13).
2. Touch screen: light pair zones outside the ring, between each two
   neighbour strings (radius 228 to 288). A tap plays the two strings
   together. A slide from inside to outside plays the string it passes
   over, or both strings between two points. A strum along the outside
   leaves the pair zones silent. Not in the tuner screen, not with a mouse.
3. Geometric hit test: `zoneAt` and `entered` in `input.js` (pure, tested
   in `test/input.test.js`), `bindPointer(svg, tuning, onString, { pairs })`.
4. Guided tour `valiha.tour.v2`: on a touch screen the first stop is "Jouer
   au toucher", with a hand demo on the ring (`ring.demo()`).

## Feedback of Donovan, 2026-12-10 (focus total)

Done:

1. "Mode focus" has a second level, "focus total": off, focus, focus
   total, off. Setting `focus`: `false`, `true` or `'full'`; a saved
   `true` stays valid.
2. Focus total: only the ring section and the play controls of the floor
   (`.transport`, `.mixer`), plus `#focus` at the top right to leave. All
   arrival modes, computer and phone, never on the tuner screen. In
   "Tombent" the next string and the count-in show at the centre of the
   ring. "Jouer" at the horizontal centre of the screen.
3. Help, tab "Jouer": "Un second appui garde seulement le valiha et les
   commandes de lecture ; un troisième quitte le mode focus."

## Visual identity (Donovan, 2026-12-10)

Done:

1. Icon: the valiha player disc on a brown square (`app/icon.svg`,
   `icon-192.png`, `icon-512.png`, also maskable, `apple-touch-icon.png`).
   Manifest and `theme-color` in the logo colours.
2. Header mark: the logo mark (`#i-mark`, `currentColor`) before "Valiha"
   in the learner app and in the studio brand link.
3. Help emblem: `brand/emblem.svg` on the head line of "Jouer les cordes".
4. Share image: Open Graph and Twitter card on `index.html` with
   `brand/og.png` (1200 x 630).
5. README logo. The app name stays "Valiha"; "valiha.mg" is only in the
   logo.

Open:

1. Hand calligraphy of "valiha.mg": replace the group `wordmark` in
   `app/brand/emblem.svg`, `horizontal.svg` and `horizontal-dark.svg`, then
   render `app/brand/og.png` again. The generator scripts are in
   `~/dev/valiha-docs/identite/outils/`.

## Feedback of Donovan, 2026-12-11

Done:

1. Phone portrait, focus in the radial modes and focus total: the ring is
   at the bottom of the room, near the thumbs.
2. "Leçon suivante" plays the next lesson at once (count-in first).
3. Transposition: the row "Transposer" (−, value, +) in the menu of the
   valihas moves all the strings by one semitone per click. A click on the
   value goes back to 0. The header shows "+2" after the name of the
   valiha.
4. Octave: a second row "Octave" (−, value, +) in the same menu moves all
   the strings by one octave per click (do 4 to do 6 in two clicks). The
   pitch range of a string is now 24 to 108 (do 1 to do 8).

5. Delete a valiha: "Supprimer « <name> »…" in the header menu of the
   valihas too, with the dialog of the app to confirm (also from "Gérer").
6. String 24 of the standard strings is ré 7 (98), not fa 3: the strings
   always go up.
7. Fingering from the position on the ring, on every valiha: thumbs in the
   top half, the other fingers from the equator down.
8. Setting "Valiha chromatique" (tab Valiha, off by default): a pair zone
   plays the missing note between its two strings, or nothing.

9. Help "Jouer les cordes": 6 tabs (Jouer, Lecture, Repères, Valiha,
   Touches, Mes disques), 2 rows of 3 on a phone: no scroll at 360 x 740
   and 390 x 844 (it scrolled before).
10. Settings at 360 x 740: tighter rows on a screen of 760 px high or
    less, no scroll (it scrolled by 29 px before).
11. "Valiha chromatique": a press in a pair zone plays the missing note, a
    slide from the inside outwards still plays the two strings.
12. "Enregistrer" on the floor, left of "Mode attente" (Maj+R; R alone is a
    string): records the microphone, else the sound of the app, with a
    clock under the button, 10 minutes at most.
13. Dialog of the take: listen, trim (two handles over the waveform),
    share, download (WAV), keep in Mes disques with its notes, delete
    with "Annuler".
14. Setting "Décompte avant l'enregistrement" (tab "Son et jeu"): 3, 2, 1
    with a click before the take.
15. Dialog of the take, tab "Vidéo": a square video of the ring that moves
    with the take (MP4 or WebM, made in real time, to share on WhatsApp).
    With no video format the tab is "Image", a PNG card shared with the WAV.
    Toasts now show over an open modal dialog.
16. The video of a take is the screen itself: the real ring, membrane and
    radial lanes replay a journal of the take, with their CSS animations.
    Listen mode shows each note as a perfect hit played by touch, and its
    notes are in the take ("Garder" keeps them). The render takes options
    (content, arrival, theme, square or vertical, title, subtitle, "Joué
    par", duration); their interface comes in the next task.
17. Dialog of the take in 4 tabs: "Son", "Vidéo", "Contenu" (what the video
    shows, arrival, theme, square or vertical, language of the note names)
    and "Textes" (title, subtitle, "Joué par", length, signature). The
    choices stay on the device. Bigger ring in the video, no empty band, a
    lesson heard in listen mode names the take, the pair notes show only as
    on the screen, and each frame makes again only what changed.

## Feedback of Donovan, 2026-12-12 (play test)

1. Close notes stay readable in the radial modes: the trail stops before the
   next note on its string, one live note per hand (the others wait smaller
   and paler), a fixed target circle that the approach circle meets, the
   hit burst goes away from the lanes and is short in dense passages, a
   storm of bolts at 10, 25, 50 and 100 notes in a row. Done.
2. Keyboard mode "Doigté valiha" (setting "Clavier", default): one key per
   finger in a curve (AZERTY Q Z E F C and , J I O M), the key plays the
   next string of its finger, key letters on the hand pictures. Done.
3. Focus total on a portrait screen: band over the ring with the song map
   (a tap loops a passage), the note thread and the early or late bar with
   "Calibrer". With lyrics, only the early or late bar. Done.
4. The settings dialog no longer scrolls at 360 x 740: "Visite guidée" and
   "Raccourcis" share one row of the footer (full text in the tooltip).
   Done.
5. Reports: tab "Signaler" in the help of the learner app and of the studio.
   The report goes to `POST /api/feedback`, NPM forwards it to n8n, n8n
   creates an issue in the private repository `valiha-mg/retours`
   (`docs/DEPLOYMENT.md`, "Feedback endpoint"). Done 2026-12-12: VPS set
   up, end-to-end test with curl gave 204 and issue #1.
6. Open, found during item 5: at 360 x 740 the help popover of the learner
   app and of the studio scrolls on every tab (before item 5 too). The
   longest text tabs ("Lecture", the studio key lists) set the height.

## Landing page videos, 2026-12-13

1. Each promise of the landing page shows a vertical video (9:16, light and
   dark): computer, a phone on the sheet plays the clip of the active
   promise (hover, focus or click); phone layout, "Voir la vidéo" opens it
   in a dialog. Clips in `site/videos/`, made by
   `~/dev/sirh-playwright/valiha-promesses` (README there). Social versions
   (1080 x 1920, sound, subtitles) in
   `~/dev/valiha-docs/2026-12-13/videos-promesses/`. Done.
2. Not filmed: "Vos chansons", "Saisie au valiha" and "Entraînement sur
   mesure" need the studio, which refuses screens under 900 px.
3. Open, found during item 1: in the phone layout (390 x 844) the last line
   of the facts ("Installable") goes over the top of the radio (before
   item 1 too).
