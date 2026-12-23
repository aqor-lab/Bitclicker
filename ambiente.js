/* =========================================================
 * Ambiente (geladen nach musik.js, vor script.js)
 *
 *  - Eigene Tonspuren neben der Musik, je Standort (AMBIENT_SITES).
 *    Keller: ein Grundrauschen in Dauerschleife und ab und zu, zufällig,
 *    tropfendes Wasser.
 *  - Lautstärke: Regler "Ambiente" in Menü → Ton & Musik (soundSettings.ambient,
 *    ton.js). Bewusst leise (AMBIENT_GAIN), die Musik bleibt vorn.
 *  - Schleife ohne Lücke: zwei Abspieler blenden kurz vor dem Ende
 *    ineinander (AMBIENT_CROSS_S), wie bei der Musik.
 *  - Große Animationen und die WinkeKatze blenden auch das Ambiente aus
 *    (music.hold aus musik.js). Im Hintergrund-Tab ruht es.
 *  - Leistung: ein leichter Takt alle 100 ms, sonst nichts. Ohne Ton, im
 *    falschen Standort oder bei 0 % sind die Abspieler angehalten.
 * ========================================================= */
const AMBIENT_DIR = 'Sounds/Keller/';
const AMBIENT_SITES = {
  cellar: {
    loop: 'Keller_hintergrund_generelle_ambiente.mp3',
    extra: 'Keller_hintergrund_wasser_ambiente.mp3',
    extraEvery: [45, 120], // Sekunden Pause zwischen zwei Wasser-Momenten (zufällig)
  },
};
// Im Verhältnis zum Regler, gemessen (RMS): Grundrauschen -20 dB, Wasser -30 dB, Musik um -13 dB.
// So liegen beide rund 12 dB unter der Musik (bei Standard-Reglern), das Wasser angeglichen.
const AMBIENT_GAIN = { loop: 0.38, extra: 1.1 };
const AMBIENT_CROSS_S = 2.5;
const AMBIENT_FADE_S = 2;   // Ein- und Ausblenden (Standortwechsel, Wasser kommt und geht)
const AMBIENT_TICK_MS = 100;

const ambient = {
  site: '',       // Standort, dessen Spuren geladen sind
  decks: [],      // Grundrauschen: [{ audio, level, target }]
  current: null,
  extra: null,    // Wasser: { audio, level, target }
  extraAt: 0,     // wann das Wasser das nächste Mal kommt (performance.now)
  timer: 0,
};

const createAmbientDeck = () => {
  const audio = new Audio();
  audio.preload = 'auto';
  return { audio, level: 0, target: 0 };
};

const ambientPause = ([min, max]) => min + Math.random() * (max - min);

// Hört man das Ambiente gerade? (Ton an, Regler > 0, Tab sichtbar, passender Standort)
function getAmbientSite() {
  if (!soundSettings.on || !soundSettings.ambient || document.hidden) return '';
  const site = typeof getSite === 'function' ? getSite() : '';
  return AMBIENT_SITES[site] ? site : '';
}

// Standort gewechselt: Dateien der neuen Spuren setzen (Abspieler bleiben dieselben)
function loadAmbientSite(site) {
  ambient.site = site;
  const info = AMBIENT_SITES[site];
  ambient.decks.forEach((deck) => { deck.audio.pause(); deck.level = 0; deck.target = 0; deck.audio.removeAttribute('src'); });
  ambient.extra.audio.pause();
  ambient.extra.level = 0;
  ambient.extra.target = 0;
  ambient.extra.audio.removeAttribute('src');
  ambient.current = null;
  if (!info) return;
  ambient.decks.forEach((deck) => { deck.audio.src = AMBIENT_DIR + info.loop; });
  if (info.extra) ambient.extra.audio.src = AMBIENT_DIR + info.extra;
  ambient.current = ambient.decks[0];
  ambient.current.target = 1;
  ambient.extraAt = performance.now() + ambientPause([15, 40]) * 1000; // das erste Mal etwas früher
}

// Lautstärke eines Abspielers nachführen und ihn bei Stille anhalten
function stepAmbientDeck(deck, gain, dt, audible) {
  deck.level += Math.sign(deck.target - deck.level) * Math.min(Math.abs(deck.target - deck.level), dt / AMBIENT_FADE_S);
  deck.audio.volume = Math.max(0, Math.min(1, gain * deck.level));
  const playing = !deck.audio.paused;
  if ((!audible || (deck.level <= 0 && deck.target === 0)) && playing) deck.audio.pause();
  else if (audible && deck.target > 0 && !playing && deck.audio.src) deck.audio.play().catch(() => {});
}

function tickAmbient() {
  const dt = AMBIENT_TICK_MS / 1000;
  const site = getAmbientSite();
  if (site && site !== ambient.site) loadAmbientSite(site);
  const info = AMBIENT_SITES[ambient.site];
  const hold = typeof music !== 'undefined' ? music.hold : 1; // große Animationen, WinkeKatze
  const audible = Boolean(site) && hold > 0;
  const base = toGain(soundSettings.ambient) * hold;
  if (!info) return;

  // Grundrauschen: kurz vor dem Ende in den anderen Abspieler überblenden
  const cur = ambient.current;
  if (audible && cur && cur.audio.duration && cur.audio.duration - cur.audio.currentTime <= AMBIENT_CROSS_S) {
    const next = ambient.decks.find((deck) => deck !== cur);
    cur.target = 0;
    next.audio.currentTime = 0;
    next.target = 1;
    ambient.current = next;
  }
  ambient.decks.forEach((deck) => stepAmbientDeck(deck, base * AMBIENT_GAIN.loop, dt, audible));

  // Wasser: kommt zufällig, spielt einmal durch und blendet am Ende aus
  const extra = ambient.extra;
  if (info.extra && extra.audio.src) {
    const now = performance.now();
    if (audible && extra.target === 0 && extra.level <= 0 && now >= ambient.extraAt && extra.audio.readyState >= 1) {
      extra.audio.currentTime = 0;
      extra.target = 1;
    }
    const left = extra.audio.duration ? extra.audio.duration - extra.audio.currentTime : Infinity;
    if (extra.target === 1 && (left <= AMBIENT_FADE_S || extra.audio.ended)) {
      extra.target = 0;
      ambient.extraAt = now + ambientPause(info.extraEvery) * 1000;
    }
    stepAmbientDeck(extra, base * AMBIENT_GAIN.extra, dt, audible);
  }
}

// Mit der ersten Eingabe (aus startSound in ton.js)
function startAmbient() {
  if (ambient.timer) return;
  ambient.decks = [createAmbientDeck(), createAmbientDeck()];
  ambient.extra = createAmbientDeck();
  ambient.timer = setInterval(tickAmbient, AMBIENT_TICK_MS);
}
