# Vocabulary

One term for one notion. Code uses the English term. The interface uses the
French term. No Malagasy words in the UI for now (Donovan, 2026-12-02).

| English (code) | French (UI) | Meaning |
|---|---|---|
| valiha | valiha | The bamboo tube zither. Strings are strips of its own skin, or metal strings. |
| string | corde | One string. It has a note and a hand. |
| tuning | accord | The list of strings of one valiha: count, note, hand and angle of each string. See `docs/learner-app.md`. |
| hand | main | `left` or `right`. Neighbour notes alternate between the hands. |
| bridge | chevalet | The small piece under a string. The hit line of the falling notes. |
| ring view | vue cercle (section du tube) | The cross-section of the tube with one point per string. |
| lanes view | cordes déroulées | The tube opened flat, one column per string, notes fall to the bridges. |
| lesson | leçon | A song or exercise with its sections, tempo and short instruction. |
| section | passage | A part of a lesson that the learner can loop. The teacher sets it in the studio ("Passages" tab). |
| path | parcours | An ordered list of lessons. |
| learner | élève | A person who learns. |
| teacher | enseignant | A person who writes lessons and follows a class. |
| class | classe | A group of learners that a teacher follows. Paid service. |
| assignment | devoir | A lesson that a teacher gives to a class, with a due date. |
| library | bibliothèque | The open content repository `valiha-library`. |
| streak | série | Consecutive days of practice. UI: "12 jours". |
| wait mode | mode attente | The song stops until the learner plays the right string. |
| learner app | appli élève | The page `index.html`, where a learner plays the lessons. |
| teacher studio | studio enseignant | The page `studio.html`, where a teacher writes a lesson on the device. |
| draft | brouillon | A lesson in progress in the studio, saved on the device. |
| piano roll | grille des notes | The studio editor: one row per string, time in beats. |
| grid | grille | The step that notes snap to in the studio: 1, 1/2, 1/4 or 1/8 beat. |
| playhead | tête de lecture | The current time in the overview, the studio roll and the lanes. |
| export | exporter | Download the lesson folder (`lesson.json` and `song.mid`, or a zip of both). |
| lesson folder | dossier de leçon | `lessons/<id>/` with `lesson.json` and `song.mid`, as in `FORMAT.md`. |
| preview | aperçu | The draft played in the learner app (`index.html?preview`). Saves no progress. In the studio: "Aperçu élève" panel and "Essayer dans l'appli élève". |
| path drawer | tiroir du parcours | On a phone, the panel that the "Parcours" button opens. |
| free range | sélection | A loop range that the learner drags on the overview. Chip "Sélection". |
| loop | boucle | The range plays again at its end. |
| listen mode | écouter | The app plays the lesson itself, with no scoring. Button "Écouter la leçon". |
| base tempo | tempo de base | The `bpm` of the lesson. The learner sets 50 % to 150 % of it. |
| metronome | métronome | One click per beat, accent on the first beat of the bar. |
| count-in | décompte | Bars of clicks before play, with the beat numbers over the lanes. |
| tempo trainer | accélérer à chaque boucle réussie | After a good loop, the tempo goes up 4 bpm, up to the base tempo. |
| accuracy | précision | `(perfect + 0.7 * good) / max(1, judged + wrong)`. |
| grade | Parfait, Bien, Raté | `perfect`, `good`, `miss`: the result of one note. |
| wrong press | fausse note | A press on a string with no note near. It lowers the accuracy and ends the combo. |
| run summary | bilan | The panel at the end of a range: "Leçon terminée", stars, figures, record, advice. |
| record | record | The best accuracy of a lesson (`best`). |
| hit effects | effets à l'impact | Glow, ripple, particles and string vibration on a good hit. |
| settings | réglages | The learner options, saved on the device (`valiha.settings.v1`). |
| guided tour | visite guidée | Five cards on the first run that show the main controls. |
| latency offset | décalage de latence | Time in ms between a press and the sound, removed from each press when wait mode is off. |
| latency calibration | calibration de la latence | The learner taps on clicks; the median delay gives the latency offset. Button "Calibrer". |
