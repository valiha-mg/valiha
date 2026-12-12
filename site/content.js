// Texts of the landing page valiha.mg and the body of the "Ça m'intéresse" report. No DOM: test/site.test.js imports it.
// A key of TEXTS is the data-i18n (text) or data-i18n-label (aria-label and title) of an element of index.html.
// light and dark: the label of the theme button, by the theme it gives.
const NB = '\u00a0';

export const TEXTS = {
  fr: {
    hook: `Jouez du valiha tranquillement, à votre aise${NB}: physique ou numérique.`,
    lang: 'Langue', light: 'Thème clair', dark: 'Thème sombre (lampe)',
    stations: 'Stations', app: 'Valiha', studio: 'Studio', lib: 'Bibliothèque',
    knob: 'Écouter une phrase de valiha',
    kick: 'Au programme sur',
    appSub: 'Jouer, apprendre, partager', openApp: 'Ouvrir Valiha',
    a1t: "Valiha à l'écran.", a1p: 'Pas encore de valiha chez vous ? Touchez les cordes à l\'écran, ou jouez au clavier, une touche par doigt.',
    a2t: 'Jeu au micro.', a2p: 'Jouez sur votre valiha : le micro entend chaque corde et les notes viennent à vous, comme dans un jeu de rythme. Sans câble ni manette.',
    a3t: 'Vidéo à partager.', a3p: "Enregistrez-vous, l'appli en fait une jolie vidéo animée à envoyer à vos proches.",
    a4t: 'Improvisation gardée.', a4p: 'Quand le micro est ouvert, vos 3 dernières minutes de jeu restent en mémoire. Un bouton suffit pour les garder, avec le vrai son.',
    a5t: 'Valiha personnalisé.', a5p: 'De 8 à 24 cordes, en Do ou en Sol, votre propre accordage, le mode chromatique, et le son de cordes de bambou ou de métal.',
    facts: `Gratuit${NB}· Sans${NB}compte${NB}· Hors${NB}ligne${NB}· Android,${NB}iPhone,${NB}ordinateur${NB}· Installable`,
    studioSub: "Composer, s'entraîner, transmettre", openStudio: 'Ouvrir le studio',
    s1t: 'Vos chansons.', s1p: 'Composez sur une grille de notes, avec des motifs et des arpèges.',
    s2t: 'Saisie au valiha.', s2p: 'Jouez sur votre valiha, le studio écrit les notes pour vous.',
    s3t: 'Entraînement sur mesure.', s3p: "Un clic, et votre chanson s'ouvre dans l'appli pour vous exercer, avec score et record.",
    s4t: 'Cours pour un proche.', s4p: "Trois paliers de difficulté, des passages à reprendre et vos commentaires. Vous l'envoyez par un simple lien.",
    s5t: 'Classes en ligne ?', s5p: 'Aimeriez-vous suivre vos élèves ici ? Dites-le-nous, cela nous aide à décider.',
    askBtn: "Ça m'intéresse", askLabel: 'Votre courriel (facultatif, pour vous prévenir)', askSend: 'Envoyer',
    askDone: "Merci, c'est noté.", askErr: "L'envoi n'a pas abouti. Réessayez dans un moment.",
    libText: 'Des chansons et des leçons libres, pour tous. Chacun peut en ajouter.', openLib: 'Parcourir',
    github: 'GitHub',
    watch: 'Voir la vidéo', close: 'Fermer', play: 'Lire la vidéo', pause: 'Mettre en pause',
  },
  en: {
    hook: 'Play the valiha at your own pace: a real one or on screen.',
    lang: 'Language', light: 'Light theme', dark: 'Dark theme (lamp)',
    stations: 'Stations', app: 'Valiha', studio: 'Studio', lib: 'Library',
    knob: 'Listen to a valiha phrase',
    kick: 'Coming up on',
    appSub: 'Play, learn, share', openApp: 'Open Valiha',
    a1t: 'Valiha on screen.', a1p: 'No valiha at home yet? Touch the strings on the screen, or play on the keyboard, one key per finger.',
    a2t: 'Play by microphone.', a2p: 'Play your valiha: the microphone hears each string and the notes come to you, like in a rhythm game. No cable, no controller.',
    a3t: 'Video to share.', a3p: 'Record yourself, the app turns it into a nice animated video to send to your family and friends.',
    a4t: 'Improvisation kept.', a4p: 'When the microphone is on, your last 3 minutes of play stay in memory. One button keeps them, with the real sound.',
    a5t: 'Your own valiha.', a5p: '8 to 24 strings, in C or in G, your own tuning, chromatic mode, and the sound of bamboo or metal strings.',
    facts: 'Free · No account · Offline · Android, iPhone, computer · Installable',
    studioSub: 'Compose, practise, pass it on', openStudio: 'Open the studio',
    s1t: 'Your songs.', s1p: 'Compose on a note grid, with motifs and arpeggios.',
    s2t: 'Entry by the valiha.', s2p: 'Play your valiha, the studio writes the notes for you.',
    s3t: 'Practice made to measure.', s3p: 'One click, and your song opens in the app so you can practise, with score and record.',
    s4t: 'A lesson for someone dear.', s4p: 'Three difficulty layers, sections to play again and your comments. You send it with a simple link.',
    s5t: 'Online classes?', s5p: 'Would you like to follow your students here? Tell us, it helps us decide.',
    askBtn: 'I am interested', askLabel: 'Your email (optional, so we can tell you)', askSend: 'Send',
    askDone: 'Thank you, it is noted.', askErr: 'The message did not go. Try again in a moment.',
    libText: 'Free songs and lessons, for everyone. Anyone can add one.', openLib: 'Browse',
    github: 'GitHub',
    watch: 'Watch the video', close: 'Close', play: 'Play the video', pause: 'Pause',
  },
};

const INTEREST = {
  fr: "Classes en ligne : ça m'intéresse (depuis valiha.mg).",
  en: 'Online classes: I am interested (from valiha.mg).',
};

// The body that api/feedback takes: the contract of makeReport() in app/src/feedback.js. ms: time since the page load
// (the server drops a report sent in less than 3 s). hp: the hidden field "site" (a bot fills it).
export const interestReport = ({ email = '', hp = '', ms, lang, id = crypto.randomUUID() }) => ({
  id, kind: 'idea', text: INTEREST[lang], email: email.trim(), page: 'studio', lang, context: null, hp, ms: Math.round(ms),
});
