# Vocabulary

One term for one notion. Code uses the English term. The interface uses the
French term, and the English term in English (`app/src/i18n.js`). No Malagasy words in the UI for now (Donovan, 2026-12-02).

| English (code) | French (UI) | Meaning |
|---|---|---|
| valiha | valiha | The bamboo tube zither. Strings are strips of its own skin, or metal strings. |
| string | corde | One string. It has a note and a hand. |
| tuning | accord | The list of strings of one valiha: count, note, hand and angle of each string. See `docs/learner-app.md`. |
| instrument | valiha (de l'élève) | One valiha of the learner: a name, 8 to 24 strings, the pitch and the hand of each string. The learner has one or more and changes from one to the other. UI: "Nouveau valiha", "Gérer", "Mon valiha". Key `valiha.instruments.v1`. Do not say "instrument" in the UI. |
| learner tuning | accordage | The pitch of each string of an instrument (`pitch`, MIDI with cents). It changes only the sound and the name of a string, never the strings of a lesson. UI: "Accordage", "accordage standard". |
| chromatic valiha | valiha chromatique | Setting `chromatic`: a press in a pair zone of the ring plays the note between its two strings that the valiha has not (`semitoneBetween`), not the two strings. A slide from the inside outwards still plays the two strings. |
| transposition | transposition, « Transposer » | All the strings of a valiha moved by the same number of semitones (`transposeOf`). It changes only the sound and the names of the notes. UI: the rows "Transposer" (semitones) and "Octave" of the menu of the valihas, "+1 oct +2" after the name of the valiha. |
| standard strings | accordage standard | The strings of `defaultStrings(n)`: `valiha-16`, then the scale of do major up to ré 7 (string 24). |
| fit | placer les notes | `fitNotes`: the notes of a lesson go on the strings of the instrument. A note with no string moves to another octave ("notes changées d'octave") or goes ("notes retirées"). |
| tuner screen | écran Accorder | The mode of the main screen where the learner tunes: the tuner panel takes the place of the lanes, the ring stays, the lesson pauses. Header button "Accorder", root `data-mode="tune"`. |
| follow | l'appli suit mon valiha | Way of the tuner screen: the app takes the pitch heard on the microphone as the pitch of the string. Default. `way: 'follow'`. |
| tune | j'accorde mon valiha | Way of the tuner screen: a classic tuner, the learner tunes the valiha to the pitch of the string in the app. Nothing is saved. `way: 'tune'`. |
| reference note | note de référence (réf.) | The note of a string in the standard strings. The lessons are written for `valiha-16` and map to the strings by their string number. The tuner shows "réf." when the pitch of a string is not the standard one. |
| hand | main | `left` or `right`. Neighbour notes alternate between the hands. |
| neighbour strings | cordes voisines | Two strings of the same hand that follow in pitch order. Example in `valiha-16`: ré 4 and fa 4, left hand. |
| fingering | doigté | The finger of each string in the ring guide (`fingers.js`): pouce, index, majeur, annulaire, auriculaire. The sheet names it; the finger markers on the ring have no letter. |
| fingering method | méthode de doigté | The rule that gives the fingering. Setting `fingering`, "Doigté": `courante` ("Méthode courante", default) or `trois` ("Trois doigts": pouce, index, majeur; the index on the last 2 strings of each hand). |
| keyboard fingering | doigté valiha (clavier) | Setting `keyboard: 'valiha'`, "Doigté valiha" (default): one computer key per finger of each hand, in a curve. A key plays the next string of its finger in the guide, else a string of this finger. The other value, `strings` ("Toutes les cordes"), gives one key per string. |
| top zone | zone haute | The strings of the top half of the ring (`|angle| < 90`), on every valiha. On `valiha-16`: below si 4. The method `courante` plays them with the thumb. |
| bottom zone | zone basse | The strings of the bottom half of the ring (`|angle| >= 90`), on every valiha. On `valiha-16`: from si 4. The method `courante` gives index, majeur, annulaire, auriculaire from the equator down, then auriculaire. |
| bridge | chevalet | The small piece under a string. The hit line of the falling notes. |
| ring view | vue cercle (section du tube) | The cross-section of the tube with one point per string. |
| arrival of the notes | arrivée des notes | Where the notes come from, setting `arrival`, the eye button of the bottom bar and its menu: `in` "Intérieur" (default) and `out` "Extérieur" (the radial lanes), `fall` "Tombent" (the lanes view on the sheet). |
| focus mode | mode focus | Setting `focus`, header button: only the valiha (radial modes), or the sheet with the falling notes and a small valiha ("Tombent"). No cabinet. |
| focus total | focus total | Second level of `focus` (`'full'`), second click on the header button: only the ring and the play controls of the floor, the button at the top right to leave. |
| song map | carte du morceau | Focus total on a portrait screen: the thin bar of the sections of the lesson at the top, each tinted by its accuracy in the current run, with the playhead. A tap on a section plays it in a loop; a second tap goes back to the whole lesson. |
| note thread | fil des notes | Focus total on a portrait screen: the current group and the next notes on one line, spaced by their time gap, each name with its octave in the colour of its note and its finger under it. |
| early or late bar | barre tôt / tard | Focus total on a portrait screen: a bar with a centre mark (perfect); each hit leaves a short tick at its offset, early on the left, late on the right. "Calibrer" shows when the mean is more than 40 ms off. |
| radial lanes | couloirs | One thin lane per string on the ring, from the string point to the outside (`out`) or from the centre to the string point (`in`). A note moves along it and touches the string point when it is time to play it (`radial.js`). |
| lanes view | cordes déroulées | The tube opened flat, one column per string, notes fall to the bridges. On the sheet of the lectern. |
| room | pièce | The main screen of the learner app drawn as a room: a wall, the cabinet with the path, the valiha, the lectern, the floor with the transport. |
| lectern | pupitre | The bamboo stand on the right of the room. It holds the sheet. |
| sheet | feuille | The sheet of Antemoro paper on the lectern: lesson number, title, instruction, lanes, next string. With the radial lanes: next string, "Précision par passage", "Record de la leçon". The tuner screen takes its place. The paper stays light in both themes. |
| lamp | lampe | The oil lamp on the cabinet. The header button "Allumer la lampe (mode sombre)" or "Éteindre la lampe (mode clair)" sets the theme: at night the room falls into shadow around its flame. |
| cabinet | meuble | The bamboo cabinet on the left of the room. It holds the session and the button "Tout le répertoire"; on top the notebook (streak, time of today, week), the lamp and the record player. On a phone it is the path drawer. |
| session | Séance du jour | The 3 sleeves at most in the cabinet: the lessons to play today, each with a slot kicker, the full title and a status line. A click opens the lesson. `session` in `repertoire.js`. |
| slot kicker | Reprendre, Commencer, À rejouer, Suivante, Ensuite | The typed tag of a sleeve of the session: why the lesson is there. "Reprendre" or "Commencer" for the current lesson, "À rejouer" for a lesson to play again, "Suivante" and "Ensuite" for the next lessons with no record. "Aperçu" in the studio preview. |
| repertoire | Répertoire | The dialog that the button "Tout le répertoire" (key /) opens: all the lessons of the path and Mes disques, in 2 tabs, with search, filter chips, keyboard and pages. No scroll. |
| group | groupe | The heading of a lesson in the repertoire, for example "Premiers pas". Field `group` of `lesson.json` (format 1.4). Not the group of notes of a chord or a strum. |
| disc | disque | One lesson of the path or of Mes disques, a 78 rpm disc in its sleeve. A click on its sleeve or its line in the repertoire opens the lesson. |
| sleeve | pochette | The cover of a disc in the session: board, kraft or paper, one of 7 colours. A round hole shows the label of the disc with the number in roman numerals. The sleeve of the current lesson has a silk bookmark. |
| record player | tourne-disque | The small record player on the cabinet. It holds the disc of the current lesson; its platter turns while the lesson plays. |
| my discs | Mes disques | The tab "Mes disques" of the repertoire, with the button "Ouvrir un disque": the drafts of the studio with notes and the received discs, on the same device. They play like a lesson and keep a record, but never change the path. See `docs/learner-app.md`, section "Mes disques". |
| received disc | disque reçu | A lesson that a learner adds to Mes disques from a share link or from the files of the studio (`.zip`, or `lesson.json` and `song.mid`). Key `valiha.disks.v1`, id `recu-<hash>`. Tag "Reçu". UI: "Ajouter à Mes disques", "Retirer de Mes disques". |
| share link | lien de partage | A link to the learner app with the whole disc in it: `#disque=<code>` (`disks.js`). No server. UI: "Partager le lien", "Lien copié.". |
| to play again | À rejouer | Tag of a lesson or a disc played once or more, last played 21 days ago or more (`toReplay`, `REPLAY_DAYS`). A reminder only: no points, no counter. |
| lesson | leçon | A song or exercise with its sections, tempo and short instruction. |
| section | passage | A part of a lesson that the learner can loop. The teacher sets it in the studio ("Passages" tab). |
| lyrics | paroles | The words of a song, in `lesson.json` (`lyrics`, `FORMAT.md` 1.5): lines with a start in beats, cut into syllables, with chords. The app shows them in the tab "Paroles" of the lectern and in the karaoke band. `lyrics.js`. |
| syllable | syllabe | One part of a line of the lyrics. It takes the time of one onset of layer 1 (one note or one chord of notes). `_` extends it over one more note. A syllable with no note left has no time and never lights. |
| song card | fiche de la chanson | The tab "Chanson" of the lectern: "Artiste", "Origine", "Écouter l'original", "Source", "Licence", "Paroles : {source}". Fields `artist`, `origin`, `recording`, `source`, `licence`, `lyricsSource` of `lesson.json`. |
| karaoke band | bande des paroles | The current line of the lyrics over the ring, the syllable at the play time lit. Setting `lyrics` (default on), "Paroles au-dessus de l'anneau". |
| layer | palier | The layer of a note, 1 to 3. The notes of a track named "Palier 2" or "Palier 3" in `song.mid` are in that layer, all the others in layer 1 (`FORMAT.md` 1.3). Studio word only. |
| version | version | What the learner plays: "Simple", "Enrichie", "Complète" (2 layers: "Simple", "Complète"). A version has the notes of its layer and of the layers below. Learner word only: never "niveau" in the UI. Key `valiha.versions.v1`. |
| ghost note | note fantôme | A note above the version of the learner: pale, played by the app, with no score. Not played while the microphone is on. |
| layer proposal | proposer les paliers | Studio command (`applyLayers`, rules in `proposeLayers`): a layer for each chosen note. In short: the lead note of each chord (the note nearest to the melody) on a beat goes to layer 1, on a half beat to layer 2, the other notes to layer 3. |
| path | parcours | An ordered list of lessons. All the lessons are open: no lock. |
| report | signalement | A problem or an idea that a user sends to the author from the tab "Signaler" of the help (learner app and studio). `feedback.js`, `POST api/feedback`. A report not sent waits on the device (`valiha.feedback.v1`). |
| learner | élève | A person who learns. |
| teacher | enseignant | A person who writes lessons and follows a class. |
| class | classe | A group of learners that a teacher follows. Paid service. |
| assignment | devoir | A lesson that a teacher gives to a class, with a due date. |
| library | bibliothèque | The open content repository `valiha-library`. |
| streak | série | Consecutive days of practice. UI: "12 jours". |
| run series | d'affilée | Notes hit one after the other in the current run, at the centre of the ring in the radial modes. UI: "12 d'affilée". A miss sets it to 0. |
| wait mode | mode attente | The song stops until the learner plays the right string. |
| mic play | jouer au micro | The app hears the strings of the real valiha of the learner on the microphone (`hear.js`) and scores them like a touch, with no app sound. Header button "Jouer au micro", "Micro actif" while on. On a phone, in the menu of the button "Entrée". |
| free try | essai libre | Mic play out of a run (pause or no lesson): each string heard lights on the ring, with no score. The learner checks that the app hears each string. "Essayer au micro" at the end of the tuning starts it. |
| learner app | appli élève | The page `index.html`, where a learner plays the lessons. |
| teacher studio | studio enseignant | The page `studio.html`, where a teacher writes a lesson on the device. |
| draft | brouillon | A lesson in progress in the studio, saved on the device. |
| piano roll | grille des notes | The studio editor: one row per string, time in beats. |
| grid | grille | The step that notes snap to in the studio: 1, 1/2, 1/4, 1/8 or 1/16 beat, or a triplet step (1/3, 1/6, 1/12 beat). |
| snap | aimanter à la grille | When on, studio notes start and end on the grid. When off, they go to the nearest tick (1/480 beat). Alt inverts it during a drag. |
| quantize | aligner sur la grille | Studio command: start and length of the chosen notes go to the nearest grid step. |
| chord | accord plaqué | Notes played at the same time (start within 0.03 s). Not to be confused with "tuning" (accord). |
| chord tolerance | tolérance des accords | Setting "Accords en mode attente": how many notes of a chord or strum, played together (0.15 s apart at most, plus the span of a strum), wait mode needs before the clock goes on (all, 2 of 3, one). Notes played one by one, far apart, never count as a chord. The other notes pass: no grade, not in the accuracy, "Notes tolérées" in the run summary. |
| strum | grattage | Notes played one after the other in pitch order, a short time apart. Learner app: slide over the strings. Studio: "Grattage" tool and "Gratter vers l'aigu / vers le grave". |
| tool | outil | Studio roll mode: "Sélection", "Crayon" (pencil) or "Grattage". |
| playhead | tête de lecture | The current time in the overview, the studio roll and the lanes. |
| export | exporter | Download the lesson folder (`lesson.json` and `song.mid`, or a zip of both). |
| lesson folder | dossier de leçon | `lessons/<id>/` with `lesson.json` and `song.mid`, as in `FORMAT.md`. |
| preview | aperçu | The draft played in the learner app (`index.html?preview`). Saves no progress. In the studio: "Aperçu élève" panel and "Essayer dans l'appli élève". |
| path drawer | tiroir du parcours | On a phone, the panel that the "Parcours" button opens: the cabinet, with the session and the button "Tout le répertoire". |
| free range | sélection | A loop range that the learner drags on the overview. Chip "Sélection", left of the overview strip with "Tout". The section chips are above the strip. |
| loop | boucle | The range plays again at its end. |
| listen mode | écouter | The app plays the lesson itself, with no scoring. Button "Écouter la leçon". |
| lead-in | entrée | The bars before the start of a range: the song clock runs, the first notes come from the far end of the lanes, the count-in clicks and numbers its beats. At least the fall time of a note and the count-in, in whole bars. |
| tap tempo | taper le tempo | The learner taps (key T, Space, the button) or claps at least 4 beats; the median interval sets the tempo (`tap.js`). The microphone hears the claps. |
| base tempo | tempo de base | The `bpm` of the lesson. The learner sets 50 % to 150 % of it. |
| metronome | métronome | One click per beat, accent on the first beat of the bar. |
| count-in | décompte | Bars of clicks before play, with the beat numbers over the lanes. |
| tempo trainer | accélérer à chaque boucle réussie | After a good loop, the tempo goes up 4 bpm, up to the base tempo. |
| accuracy | précision | `(perfect + 0.7 * good) / max(1, judged + wrong)`. |
| grade | Parfait, Bien, Raté | `perfect`, `good`, `miss`: the result of one note. |
| wrong press | fausse note | A press on a string with no note near. It lowers the accuracy. |
| run summary | bilan | The panel at the end of a range: "Leçon terminée", figures (Précision, Parfait, Bien, Raté, Fausses notes), record, advice. |
| record | record | The best accuracy of a lesson (`best`). |
| hit effects | effets à l'impact | Glow, ripple, particles and string vibration on a good hit, in the column of the note on the sheet. |
| settings | réglages | The learner options, saved on the device (`valiha.settings.v1`). |
| guided tour | visite guidée | Five cards on the first run that show the main controls. |
| latency offset | décalage de latence | Time in ms between a press and the sound, removed from each press when wait mode is off. |
| latency calibration | calibration de la latence | The learner taps on clicks; the median delay gives the latency offset. Button "Calibrer". |
| membrane | membrane | The layer around the ring that each sounding string pushes out, in the colour of its note (`membrane.js`). Setting "Sensibilité de la membrane". |
| note colour | couleur de la note | One of 7 rainbow colours for each note name, placed along the circle of fifths (do red, sol orange, ré yellow, la green, mi blue, si indigo, fa violet). |
| hand pictures | illustration des mains | The two drawn hands in the bottom corners of the ring: the fingers to play, then the finger that plays (`hands.js`). |
| entry by the valiha | saisie au valiha | Studio: the teacher plays the real valiha on the microphone and the studio writes the notes (`hear.js`). Toolbar button "Saisie au valiha", modes "Pas à pas" and "En temps réel". |
| step entry | pas à pas | Mode of the entry by the valiha: each chord or string heard goes at the playhead, then the playhead moves on by one grid step. No tempo. |
| take | prise | Mode "En temps réel" of the entry by the valiha: after one bar of count-in, the notes heard go in at their time, at the bpm of the draft. One command "enregistrer n notes" at the end. |
| clean | nettoyer | Studio command on the selection or the last take: removes double detections, puts notes and strum groups on the grid, rounds the lengths (`cleanTake`). Key N. |
| keep | Garder ce que je viens de jouer | Learner app: while the microphone is on, the last 3 minutes of free play stay in memory; the button turns them into a studio draft with the real sound, shown in Mes disques (`keep.js`). |
| audio take | prise audio | The real sound of a kept draft, in IndexedDB (`takes.js`). Learner app: "Écouter la prise" in the menu of the disc. Studio: toggle "Prise audio", the sound plays with the notes. Not the "take" of the entry by the valiha (prise en temps réel). |
| comment | commentaire | A short text of the teacher on a time range of a lesson (a section or any range), never on one note. Field `comments` of `lesson.json` (format 1.1), studio tab "Commentaires". The sheet shows it while the time is in its range, label "Commentaire". Do not say "note" (a note is a musical note). |
| my comment | mon commentaire | A comment that the learner writes on a section or a selection, with the button "Commenter". It stays on the device (`valiha.comments.v1`). Label "Mon commentaire". |
| motif | motif | A figure of notes that the teacher writes once and places many times (`draft.motifs`). Its beats start at 0. See `docs/studio.md`, "Motifs and blocks". |
| block | bloc | One place of a motif in the draft: a beat and a shift (`draft.blocks`). All the blocks of a motif show a change to the motif. |
| template | modèle | A motif model kept for all the drafts of the device (`templates` in `valiha.studio.v1`). "Poser le modèle" copies it into the draft as a new motif. |
| reprise | reprise | A linked repeat of a passage right after it: its notes become a motif, the copy is a block, a new passage "<nom> (reprise)" covers it. |
| shift by one string | décaler d'une corde | Move notes or a block one row in pitch order. The strings follow a scale, so the figure stays in the scale. |
| arpeggio | arpège | The notes of a chord one after the other in a figure (`up`, `down`, `updown`, `alberti`). The studio makes one as a motif (`addArpeggio`) or from chosen chords (`chordsToArpeggio`). |
| motif edit mode | modifier le motif | The roll edits the motif of one block: the other notes are dimmed, a banner says "Motif « nom » : vos changements s'appliquent à ses n blocs." with "Terminer". Each change shows in all the blocks of the motif. |
| key | clé | The key of a valiha or a lesson (`KEYS` in `tuning.js`): `do` (tuning `valiha-16`) or `sol` (tuning `valiha-16-sol`). |
| valiha in Do | valiha en Do | The standard valiha, tuning `valiha-16`. A predefined instrument (id `valiha-16`), always in the list, never deleted. |
| valiha in Sol | valiha en Sol | The valiha in Do with each fa string one semitone higher (fa♯), tuning `valiha-16-sol`. A predefined instrument (id `valiha-16-sol`). A lesson in the other key shows the key hint on the sheet ("Passer au valiha en Sol"). |
| valiha sound | son du valiha | The synthesized sound of the strings, setting `sound` (`SOUNDS` in `audio.js`): "Standard", "Cordes métal", "Cordes de bambou", "Doux". No recorded sample. |
| quick access | accès rapide | The left column of the studio, tab "Rapide": the favourites and the recents, each with one direct action ("Ouvrir", "Poser"). |
| explorer | explorateur | The full view of the studio over the editor to find a lesson, a motif or a model: chips, search, sort, cards, detail with all actions. Button "Explorateur", key E. |
| favourite | favori | A lesson, a motif or a model that the teacher marks with the star. It shows in the quick access. |
| recent | récent | One of the last 6 lessons opened or motifs and models placed, in the quick access. |
| preview zoom | aperçu agrandi | The learner preview of the studio in the place of the roll. Button "Agrandir l'aperçu", key P. |
| figure | figure | The order of the notes of an arpeggio: "Montée" (`up`), "Descente" (`down`), "Aller-retour" (`updown`), "Basse alternée" (`alberti`). |
| interface language | langue | Setting `lang`, "Langue": `auto` ("Langue du navigateur", default), `fr`, `en`. A change reloads the page. |
| note name | nom de la note | Solfege in French (do, ré, mi, fa, sol, la, si, "do 4"), letters in English (C, D, E, F, G, A, B, "C4"). `noteName`, `noteLabel` of `tuning.js`. |
| landing page | page d'accueil | The page of `https://valiha.mg` (`site/`): the app, the studio and the library, with the question on online classes. |
