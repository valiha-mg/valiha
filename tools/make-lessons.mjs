// Writes lessons/<id>/lesson.json + song.mid and lessons/index.json into the
// library (../valiha-library, next to this repository). The library is the source.
// Run: npm run lessons, then npm run sync to copy the library into app/.
//
// Notation of a part: tokens separated by spaces, '|' is ignored (bar line).
// A token is 'C4' (one note), 'C4+E4' (notes together), with an optional
// duration in beats after ':' ('G4:2', 'A4:0.5', 'A4:1/3' for an eighth of a 6/8 bar). The default duration is 1.
// '@2' or '@3' after a note puts it in layer 2 or 3 ('C4+C5@2', 'G4+G5@3:2'). With no '@', layer 1.
// A lesson with layer 2 or 3 notes gets one track per layer, named 'Palier 1', 'Palier 2', 'Palier 3' (FORMAT.md 1.3).
// The parts of a lesson follow each other from beat 2. Each part is a section.
// Optional: 'group' (FORMAT.md 1.4), 'beatsPerBar' (MIDI time signature, beats/4; none gives 4),
// 'artist', 'origin', 'recording', 'lyrics', 'lyricsSource' (FORMAT.md 1.5). A lyrics line is [startBeat, text]:
// one syllable per onset of layer 1 (test/library.test.js checks it).
import fs from 'node:fs';
import assert from 'node:assert/strict';

import { createRequire } from 'node:module';

// app/vendor/package.json marks the UMD file as CommonJS.
const { Midi } = createRequire(import.meta.url)('../app/vendor/Midi.js');
const LIBRARY = new URL('../../valiha-library/', import.meta.url);
if (!fs.existsSync(LIBRARY)) throw new Error(`Library not found: ${LIBRARY.pathname}. Clone valiha-library next to valiha.`);
const OUT = new URL('lessons/', LIBRARY);
const PPQ = 480;
const START_BEAT = 2;
const OWN = { author: 'Valiha', source: 'Exercice original', licence: 'CC BY-SA 4.0' };
const TRAD = { ...OWN, source: 'Mélodie traditionnelle' };
const FRENCH = { artist: 'Traditionnel', origin: 'France', lyricsSource: 'Paroles traditionnelles, domaine public' };
const STEPS = 'Premiers pas', CHORDS = 'Tierces et accords', SONGS = 'Premières chansons', MALAGASY = 'Chansons malgaches';

const LESSONS = [
  {
    id: '01-cordes', title: 'Découvrir les cordes', bpm: 60, group: STEPS, ...OWN,
    instruction: 'Jouez les 16 cordes une par une, de la plus grave à la plus aiguë.',
    parts: [
      ['Cordes 1 à 8', 'G3 C4 D4 E4 F4 G4 A4 B4'],
      ['Cordes 9 à 16', 'C5 D5 E5 F5 G5 A5 B5 C6'],
    ],
  },
  {
    id: '02-main-droite', title: 'Main droite seule', bpm: 66, group: STEPS, ...OWN,
    instruction: 'Jouez les cordes de la main droite, en montant puis en descendant.',
    parts: [
      ['Montée', 'C4 E4 G4 B4 D5 F5 A5 C6'],
      ['Descente', 'A5 F5 D5 B4 G4 E4 C4:2'],
    ],
  },
  {
    id: '03-main-gauche', title: 'Main gauche seule', bpm: 66, group: STEPS, ...OWN,
    instruction: 'Jouez les cordes de la main gauche, en montant puis en descendant.',
    parts: [
      ['Montée', 'G3 D4 F4 A4 C5 E5 G5 B5'],
      ['Descente', 'G5 E5 C5 A4 F4 D4 G3:2'],
    ],
  },
  {
    id: '04-alternance', title: 'Alternance des mains', bpm: 66, group: STEPS, ...OWN,
    instruction: 'Montez la gamme de do en alternant les mains à chaque note.',
    parts: [
      ['Première octave', 'C4 D4 E4 F4 G4 A4 B4 C5'],
      ['Deuxième octave', 'D5 E5 F5 G5 A5 B5 C6:2'],
    ],
  },
  {
    id: '05-descente', title: 'Gamme descendante', bpm: 66, group: STEPS, ...OWN,
    instruction: 'Descendez la gamme de do en alternant les mains à chaque note.',
    parts: [
      ['Octave aiguë', 'C6 B5 A5 G5 F5 E5 D5 C5'],
      ['Octave grave', 'B4 A4 G4 F4 E4 D4 C4:2'],
    ],
  },
  {
    id: '06-tierces', title: 'Tierces brisées', bpm: 72, group: CHORDS, ...OWN,
    instruction: 'Jouez chaque tierce en deux notes rapides, puis montez d\'une corde.',
    parts: [
      ['Première octave', 'C4:.5 E4:.5 D4:.5 F4:.5 E4:.5 G4:.5 F4:.5 A4:.5 G4:.5 B4:.5 A4:.5 C5:.5 B4:.5 D5:.5'],
      ['Deuxième octave', 'C5:.5 E5:.5 D5:.5 F5:.5 E5:.5 G5:.5 F5:.5 A5:.5 G5:.5 B5:.5 A5:.5 C6:1.5'],
    ],
  },
  {
    id: '07-arpeges', title: 'Arpèges', bpm: 72, group: CHORDS, ...OWN,
    instruction: 'Jouez les accords de do, de sol et de fa note par note, en montant puis en descendant.',
    parts: [
      ['Accord de do', 'C4 E4 G4 C5 E5 G5 C6 G5 E5 C5 G4 E4 C4:2'],
      ['Accord de sol', 'G4 B4 D5 G5 D5 B4 G4:2'],
      ['Accord de fa', 'F4 A4 C5 F5 C5 A4 F4:2'],
    ],
  },
  {
    id: '08-deux-cordes', title: 'Deux cordes ensemble', bpm: 60, group: CHORDS, ...OWN,
    instruction: 'Pincez les deux cordes de chaque tierce en même temps.',
    parts: [
      ['Première octave', 'C4+E4 D4+F4 E4+G4 F4+A4 G4+B4 A4+C5 B4+D5'],
      ['Deuxième octave', 'C5+E5 D5+F5 E5+G5 F5+A5 G5+B5 A5+C6:2'],
    ],
  },
  {
    id: '09-frere-jacques', title: 'Frère Jacques', bpm: 80, group: SONGS, ...TRAD, ...FRENCH,
    instruction: 'Jouez la mélodie de Frère Jacques, qui utilise aussi le sol grave de la corde 1.',
    parts: [
      ['Frère Jacques', 'C4 D4 E4 C4 | C4 D4 E4 C4'],
      ['Dormez-vous', 'E4 F4 G4:2 | E4 F4 G4:2'],
      ['Sonnez les matines', 'G4:.5 A4:.5 G4:.5 F4:.5 E4 C4 | G4:.5 A4:.5 G4:.5 F4:.5 E4 C4'],
      ['Ding, dang, dong', 'C4 G3 C4:2 | C4 G3 C4:2'],
    ],
    lyrics: [
      [0, '[Do]Frè-re Jac-ques, [Do]frè-re Jac-ques,'],
      [10, '[Do]Dor-mez--vous ? [Do]Dor-mez--vous ?'],
      [18, '[Do]Son-nez les ma-ti-nes, [Do]son-nez les ma-ti-nes.'],
      [26, '[Do]Ding, [Sol]dang, [Do]dong. [Do]Ding, [Sol]dang, [Do]dong.'],
    ],
  },
  {
    id: '10-ah-vous-dirai-je', title: 'Ah ! vous dirai-je, maman', bpm: 80, group: SONGS, ...TRAD, ...FRENCH,
    instruction: 'Jouez la mélodie, puis choisissez la version Enrichie ou Complète pour ajouter l\'octave.',
    parts: [
      ['Partie A', 'C4+C5@2 C4 G4+G5@3 G4 | A4+A5@2 A4 G4+G5@3:2 | F4+F5@2 F4 E4+E5@3 E4 | D4+D5@2 D4 C4+C5@3:2'],
      ['Partie B', 'G4+G5@2 G4 F4+F5@3 F4 | E4+E5@2 E4 D4+D5@3:2 | G4+G5@2 G4 F4+F5@3 F4 | E4+E5@2 E4 D4+D5@3:2'],
      ['Reprise de A', 'C4+C5@2 C4 G4+G5@3 G4 | A4+A5@2 A4 G4+G5@3:2 | F4+F5@2 F4 E4+E5@3 E4 | D4+D5@2 D4 C4+C5@3:2'],
    ],
    // One line per two bars. "Comme", "raisonne", "personne": the last e is not sung, one syllable.
    lyrics: [
      [0, '[Do]Ah ! vous di-rai--[Fa]je, ma-[Do]man,'],
      [10, '[Fa]Ce qui [Do]cau-se [Sol]mon tour-[Do]ment ?'],
      [18, '[Do]Pa-pa [Sol]veut que [Do]je rai-[Sol]sonne'],
      [26, '[Do]Comme u-[Sol]ne gran-[Do]de per-[Sol]sonne.'],
      [34, '[Do]Moi je dis que [Fa]les bon-[Do]bons'],
      [42, '[Fa]Va-lent [Do]mieux que [Sol]la rai-[Do]son.'],
    ],
  },
  {
    id: '11-afindrafindrao', title: 'Afindrafindrao', bpm: 80, beatsPerBar: 2, group: MALAGASY, ...OWN,
    artist: 'Mme Razafindriantsoa', origin: 'Madagascar, Hautes Terres',
    recording: 'https://commons.wikimedia.org/wiki/File:RazafindriantsoaAfindrafindraoPiano.ogg',
    source: "Air de Mme Razafindriantsoa (règne de Ranavalona III), transcrit d'après l'enregistrement de Kaluvau, Wikimedia Commons, CC BY-SA 3.0",
    instruction: 'Jouez le thème de cette danse à deux temps de trois croches, puis choisissez la version Enrichie ou Complète pour ajouter la basse.',
    // Draft transcription of RazafindriantsoaAfindrafindraoPiano.ogg (Commons), theme A in Do, 18 bars of 6/8.
    // A beat is a dotted quarter: an eighth is 1/3. Layer 2: bass on beat 1, layer 3: bass on beat 2.
    parts: [
      ['Ouverture', 'C5+C4@2:1/3 D5:1/3 E5:1/3 E5+G3@3:1/3 C5:1/3 D5:1/3 | D5+D4@2:1/3 A4:1/3 C5:1/3 C5+G3@3:1/3 G4:1/3 B4:1/3'],
      ['Première phrase', 'B4+F4@2:1/3 F4:1/3 A4:1/3 A4+F4@3:1/3 G4:1/3 A4:1/3 | G4+F4@2:1/3 A4:1/3 G4:1/3 D5+F4@3:1/3 G5:1/3 C5:1/3 | D5+F4@2:1/3 B4:1/3 A4:1/3 C5+F4@3:1/3 G4:1/3 A4:1/3 | G4+F4@2:1/3 A4:1/3 G4:1/3 F5+F4@3:1/3 E5:1/3 D5:1/3 | C5+G3@2:1/3 B4:1/3 A4:1/3 A4+G3@3:1/3 A4:1/3 B4:1/3 | B4+G3@2:1/3 C5:1/3 G4:1/3 G4+G3@3:1/3 G4:1/3 A4:1/3 | B4+G3@2:1/3 G4:1/3 G4:1/3 G4+G3@3:1/3 A4:1/3 B4:1/3 | G4+G3@2:1/3 F4:1/3 G4:1/3 G4+G3@3:1/3 G4:1/3 D5:1/3'],
      ['Deuxième phrase', 'C5+F4@2:1/3 A4:1/3 F4:1/3 G4+F4@3:1/3 G4:1/3 A4:1/3 | G4+F4@2:1/3 A4:1/3 G4:1/3 D5+F4@3:1/3 C5:1/3 B4:1/3 | D5+F4@2:1/3 C5:1/3 F4:1/3 F4:1/3 G4:1/3 A4:1/3 | G4+F4@2:1/3 A4:1/3 G4:1/3 E5+F4@3:1/3 D5:1/3 C5:1/3 | B4+G3@2:1/3 A4:1/3 G4:1/3 G4+G3@3:1/3 A4:1/3 B4:1/3 | C5+G3@2:1/3 A4:1/3 E5:1/3 G5+G3@3:1/3 G5:1/3 D5:1/3 | D5+G3@2:1/3 A4:1/3 C5:1/3 C5+C4@3:1/3 G4:1/3 D5:1/3 | D5+G3@2:1/3 F4:1/3 C5:1/3 C5+C4@3:1/3 G4:1/3 C5:1/3 | C5+C4@2:2'],
    ],
  },
];

const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const toMidi = (name) => {
  const m = /^([A-G])(\d)$/.exec(name);
  if (!m) throw new Error(`Bad note: ${name}`);
  return 12 * (Number(m[2]) + 1) + PITCH[m[1]];
};

// Duration in beats: '2', '.5' or a fraction '1/3'.
const beats = (d) => d.split('/').map(Number).reduce((a, b) => a / b);

function build(lesson) {
  const midi = new Midi();
  midi.header.setTempo(lesson.bpm);
  if (lesson.beatsPerBar) midi.header.timeSignatures.push({ ticks: 0, timeSignature: [lesson.beatsPerBar, 4] });
  midi.header.update();
  const notes = [], sections = [];
  let ticks = START_BEAT * PPQ; // Whole ticks: thirds of a beat add up with no rounding error.
  for (const [name, text] of lesson.parts) {
    const startBeat = sections.length ? ticks / PPQ : 0; // The first section keeps the two empty beats.
    for (const token of text.split(/\s+/).filter((t) => t && t !== '|')) {
      const [chord, dur = '1'] = token.split(':');
      const durationTicks = Math.round(beats(dur) * PPQ);
      for (const n of chord.split('+')) {
        const [note, layer = '1'] = n.split('@');
        if (!/^[123]$/.test(layer)) throw new Error(`Bad layer: ${n}`);
        notes.push({ layer: Number(layer), midi: toMidi(note), ticks, durationTicks });
      }
      ticks += durationTicks;
    }
    sections.push({ name, startBeat, endBeat: ticks / PPQ });
  }
  const layers = [...new Set(notes.map((n) => n.layer))].sort((a, b) => a - b);
  for (const layer of layers) {
    const track = midi.addTrack();
    if (layers.some((l) => l > 1)) track.name = `Palier ${layer}`;
    for (const { midi: m, ticks: t, durationTicks } of notes.filter((n) => n.layer === layer)) track.addNote({ midi: m, ticks: t, durationTicks });
  }
  const { id, title, instruction, bpm, group, artist, origin, recording, lyricsSource, author, source, licence } = lesson;
  const lyrics = lesson.lyrics?.map(([startBeat, text]) => ({ startBeat, text }));
  return {
    meta: { id, title, instruction, tuning: 'valiha-16', bpm, group, sections, artist, origin, recording, lyrics, lyricsSource, author, source, licence },
    bytes: Buffer.from(midi.toArray()),
  };
}

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

for (const lesson of LESSONS) {
  const { meta, bytes } = build(lesson);
  assert.equal(Math.round(new Midi(bytes).header.tempos[0].bpm), lesson.bpm, `${lesson.id}: tempo not in song.mid`);
  const dir = new URL(`${lesson.id}/`, OUT);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(new URL('lesson.json', dir), json(meta));
  fs.writeFileSync(new URL('song.mid', dir), bytes);
}
fs.writeFileSync(new URL('index.json', OUT), json({ path: LESSONS.map((l) => l.id) }));
console.log(`${LESSONS.length} lessons written to ${OUT.pathname}`);
