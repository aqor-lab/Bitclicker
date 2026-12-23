/* =========================================================
 * Ton (geladen vor script.js)
 *
 *  - playSound('name') spielt einen Ton aus SOUNDS. Sie entstehen im Browser
 *    aus Schwingungen und Rauschen, es braucht also keine Tondateien.
 *  - SOUND_FILES: Dateien, die der Ordner "Sounds" enthalten darf. Liegt eine
 *    dort, ersetzt sie den erzeugten Ton gleichen Namens. Fehlt eine, ist das
 *    kein Fehler. Hintergrundmusik: musik.js (Ordner Sounds/Musik).
 *  - Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck,
 *    vorher bleibt alles still (startSound).
 *  - Einstellungen: Menü → Ton & Musik (initSoundSettings), je Browser gespeichert.
 *    Regler: Geräusche, Musik (musik.js), Ambiente (ambiente.js).
 * ========================================================= */
const SOUND_FILES = {
  shopOpen: 'Sounds/shop.mp3', // Wusch, am lautesten bei 0,7 s = Shop-Portal geht auf
  achievement: 'Sounds/achievement.mp3',
  achievementSecret: 'Sounds/versteckes_achievement.mp3', // geheime Errungenschaft
  error: 'Sounds/error.mp3',
  tutorial: 'Sounds/tutorial_popup.mp3', // Tutorial-Schritt oder Tipp erscheint
  catMeow: 'Sounds/cat.mp3',            // Garagenkatze streicheln, WinkeKatze starten
};
// Lautstärke einzelner Dateien (1 = wie der Regler): gleicht laute und leise Aufnahmen an
const SOUND_FILE_VOL = { shopOpen: 0.75, achievement: 0.8, achievementSecret: 0.85, error: 1.3, tutorial: 1.5 };
const SOUND_KEY = 'bitclicker-sound-v1';
const SOUND_DEFAULTS = { on: true, fx: 60, music: 40, ambient: 50 };
const soundSettings = { ...SOUND_DEFAULTS };
const soundFiles = {};    // Name -> Audio-Element, sobald die Datei wirklich spielbar ist
const soundLast = {};     // Name -> letzter Start (ms)
let soundAnyAt = -Infinity; // letzter Ton überhaupt, für das leise Tippen der Knöpfe
let soundCtx = null;
let soundOut = null;
let soundNoise = null;

/* ----- Bausteine ----- */
// Ein Klang: f = Tonhöhe in Hz, to = Zielhöhe, at = Start in s, dur = Dauer, vol = Lautstärke
function tone({ f, to = f, at = 0, dur = 0.15, vol = 0.2, type = 'sine', attack = 0.004 }) {
  const start = soundCtx.currentTime + at;
  const osc = soundCtx.createOscillator();
  const gain = soundCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (to !== f) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(soundOut);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

// Rauschen durch einen Filter: Klacken, Wischen, Rumpeln
function noise({ f, to = f, at = 0, dur = 0.05, vol = 0.2, q = 1, type = 'bandpass', attack = 0.002 }) {
  const start = soundCtx.currentTime + at;
  const source = soundCtx.createBufferSource();
  const filter = soundCtx.createBiquadFilter();
  const gain = soundCtx.createGain();
  source.buffer = soundNoise;
  source.loop = true;
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(f, start);
  if (to !== f) filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  source.connect(filter).connect(gain).connect(soundOut);
  source.start(start, Math.random() * 0.8);
  source.stop(start + dur + 0.02);
}

// Glöckchen: Grundton mit leisem, schneller verklingendem Oberton
function bell(f, at = 0, vol = 0.14, dur = 0.5) {
  tone({ f, at, vol, dur });
  tone({ f: f * 3.01, at, vol: vol * 0.25, dur: dur * 0.4 });
}

const thud = (at, vol = 0.5) => {
  tone({ f: 130, to: 42, at, dur: 0.28, vol });
  noise({ f: 420, at, dur: 0.09, vol: vol * 0.7, type: 'lowpass' });
};

// Längerer Klang mit eigenem Lautstärkeverlauf (für die Filme):
// env = [[Anteil der Dauer, Lautstärke], ...], pan = [von, bis] (-1 links, 1 rechts),
// cut = Tiefpass für Oszillatoren, noise: true = Rauschen statt Ton
function swell({ f, to = f, at = 0, dur, env, type = 'sine', noise: isNoise = false, filter = 'bandpass', q = 0.8, cut = 0, pan = null }) {
  const start = soundCtx.currentTime + at;
  const gain = soundCtx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  env.forEach(([pos, vol]) => gain.gain.linearRampToValueAtTime(Math.max(0.0001, vol), start + pos * dur));
  let source;
  let head;
  if (isNoise) {
    source = soundCtx.createBufferSource();
    source.buffer = soundNoise;
    source.loop = true;
    head = soundCtx.createBiquadFilter();
    head.type = filter;
    head.Q.value = q;
    head.frequency.setValueAtTime(f, start);
    head.frequency.exponentialRampToValueAtTime(to, start + dur);
    source.connect(head);
  } else {
    source = soundCtx.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(f, start);
    source.frequency.exponentialRampToValueAtTime(to, start + dur);
    head = source;
    if (cut) {
      head = soundCtx.createBiquadFilter();
      head.type = 'lowpass';
      head.frequency.value = cut;
      source.connect(head);
    }
  }
  let out = head.connect(gain);
  if (pan && soundCtx.createStereoPanner) {
    const panner = soundCtx.createStereoPanner();
    panner.pan.setValueAtTime(pan[0], start);
    panner.pan.linearRampToValueAtTime(pan[1], start + dur);
    out = out.connect(panner);
  }
  out.connect(soundOut);
  source.start(start, isNoise ? Math.random() * 0.8 : undefined);
  source.stop(start + dur + 0.05);
}

// Wusch: gefiltertes Rauschen, das an- und abschwillt
const whoosh = (f, to, dur, vol, at = 0, peak = 0.55) => swell({ f, to, at, dur, noise: true, env: [[peak, vol], [1, 0]] });

/* ----- Die Töne -----
 * gap = Mindestabstand in ms. soft = nur, wenn gerade
 * nichts anderes klingt. amount: beim Klick die Kombi (1 = keine). */
const SOUNDS = {
  // Taste einer Tastatur: kurzes Klacken mit etwas Körper, jedes Mal leicht anders
  click: { gap: 35, play(amount = 1) {
    const vary = (0.94 + Math.random() * 0.12) * (1 + Math.min(0.35, (amount - 1) * 0.04));
    noise({ f: 2600 * vary, dur: 0.022, vol: 0.16, q: 1.2 });
    tone({ f: 310 * vary, to: 150 * vary, dur: 0.055, vol: 0.12, type: 'triangle', attack: 0.002 });
  } },
  tap: { gap: 40, soft: true, play() { tone({ f: 620, to: 480, dur: 0.045, vol: 0.07, type: 'triangle' }); } },
  // Bytero tobt im Nebenraum: gedämpft durch die Wand (tiefe Stimme hinter einem
  // Tiefpass), Silben mit wütend steigender Tonhöhe. Nur wenn man die Halle sieht (halle.js)
  bossYell: { gap: 3000, play() {
    const start = soundCtx.currentTime;
    const wall = soundCtx.createBiquadFilter();
    wall.type = 'lowpass';
    wall.frequency.value = 420;
    wall.Q.value = 0.9;
    wall.connect(soundOut);
    // [Beginn s, Länge s, Grundton Hz, Lautstärke]: zwei Ausbrüche, der zweite lauter
    [[0, 0.22, 150, 0.05], [0.26, 0.18, 165, 0.055], [0.48, 0.42, 190, 0.07],
      [1.25, 0.16, 160, 0.05], [1.44, 0.16, 175, 0.06], [1.63, 0.2, 185, 0.065], [1.9, 0.6, 215, 0.08],
      [2.75, 0.3, 170, 0.05]].forEach(([at, dur, f, vol]) => {
      const osc = soundCtx.createOscillator();
      const gain = soundCtx.createGain();
      const t = start + at;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.9, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.15, t + dur * 0.4);
      osc.frequency.exponentialRampToValueAtTime(f * 0.8, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.03);
      gain.gain.setValueAtTime(vol, t + dur * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(wall);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  } },
  // Altes Telefon klingelt: zwei Triller aus schnell wechselnden Tönen
  phoneRing: { gap: 1500, play() {
    [0, 0.75].forEach((start) => {
      for (let i = 0; i < 14; i++) tone({ f: i % 2 ? 1180 : 1480, at: start + i * 0.04, dur: 0.045, vol: 0.045, type: 'triangle', attack: 0.003 });
    });
  } },
  open: { gap: 80, soft: true, play() {
    noise({ f: 500, to: 1900, dur: 0.16, vol: 0.08, q: 0.8, attack: 0.05 });
    tone({ f: 392, to: 587, dur: 0.14, vol: 0.06 });
  } },
  close: { gap: 80, soft: true, play() {
    noise({ f: 1700, to: 450, dur: 0.14, vol: 0.07, q: 0.8, attack: 0.02 });
    tone({ f: 523, to: 349, dur: 0.12, vol: 0.05 });
  } },
  // Shop öffnet sich. Mit Datei (layer): nur der helle Schliff über dem tiefen Wusch,
  // Glitzern beim Aufgehen des Portals (0,43 bis 0,8 s), zwei Glöckchen, wenn es offen ist
  shopOpen: { gap: 300, layer: true, play(amount, withFile) {
    if (withFile) {
      swell({ f: 4500, to: 9500, at: 0.35, dur: 0.7, noise: true, q: 1.4, env: [[0.55, 0.045], [1, 0]] });
      bell(1175, 0.74, 0.06, 0.7);
      bell(1568, 0.82, 0.06, 0.9);
      bell(2349, 0.9, 0.025, 0.8);
      return;
    }
    noise({ f: 300, to: 3200, dur: 0.45, vol: 0.1, q: 0.7, attack: 0.2 });
    bell(784, 0.2, 0.09, 0.6);
    bell(1047, 0.32, 0.09, 0.8);
  } },
  upgrade: { gap: 50, play() {
    tone({ f: 440, dur: 0.09, vol: 0.12, type: 'triangle' });
    tone({ f: 659, at: 0.06, dur: 0.16, vol: 0.13, type: 'triangle' });
  } },
  // Blue Ruby gefunden: helles Funkeln, drei Glöckchen nach oben
  blueRuby: { gap: 300, play() {
    noise({ f: 5000, to: 9000, dur: 0.25, vol: 0.05, q: 2, attack: 0.05 });
    bell(1319, 0, 0.08, 0.6);
    bell(1760, 0.08, 0.08, 0.7);
    bell(2637, 0.17, 0.07, 1.1);
  } },
  // Durchbruch am Server: tiefer Schub, dann ein heller Akkord
  breakthrough: { gap: 300, play() {
    noise({ f: 200, to: 2400, dur: 0.35, vol: 0.09, q: 0.8, attack: 0.1 });
    tone({ f: 110, to: 220, dur: 0.35, vol: 0.12, type: 'triangle', attack: 0.02 });
    bell(659, 0.28, 0.09, 0.6);
    bell(988, 0.34, 0.08, 0.7);
    bell(1319, 0.4, 0.08, 0.9);
  } },
  // Neuer Port: Stecker rastet ein, dann meldet sich die Leitung
  port: { gap: 60, play() {
    noise({ f: 1500, dur: 0.03, vol: 0.3, q: 1.5 });
    bell(523, 0.07, 0.1, 0.3);
    bell(784, 0.15, 0.11, 0.45);
  } },
  ruby: { gap: 150, play() {
    bell(1319, 0.16, 0.06, 0.35);
    bell(1760, 0.22, 0.06, 0.45);
  } },
  // Gekauft: Kasse
  purchase: { gap: 120, play() {
    noise({ f: 900, dur: 0.05, vol: 0.28, q: 1 });
    noise({ f: 3800, at: 0.07, dur: 0.06, vol: 0.12, q: 2 });
    bell(1175, 0.1, 0.13, 0.6);
    bell(1568, 0.17, 0.13, 0.8);
  } },
  unlock: { gap: 200, play() { [587, 740, 880].forEach((f, i) => bell(f, i * 0.08, 0.08, 0.4)); } },
  reward: { gap: 120, play() { [659, 784, 1047].forEach((f, i) => bell(f, i * 0.06, 0.1, 0.4)); } },
  levelUp: { gap: 400, play() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ f, at: i * 0.09, dur: 0.26, vol: 0.11, type: 'triangle' }));
    bell(1568, 0.38, 0.1, 0.9);
  } },
  achievement: { gap: 400, play() {
    [[392, 0], [523, 0.12], [659, 0.24], [784, 0.36]].forEach(([f, at]) => tone({ f, at, dur: 0.3, vol: 0.12, type: 'triangle' }));
    [523, 659, 784, 1047].forEach((f) => tone({ f, at: 0.5, dur: 1.3, vol: 0.07, attack: 0.03 }));
    bell(2093, 0.55, 0.05, 1);
  } },
  // Geheime Errungenschaft: ohne Datei wie eine normale, nur tiefer und geheimnisvoller
  achievementSecret: { gap: 400, play() {
    [[330, 0], [415, 0.14], [494, 0.28], [622, 0.42]].forEach(([f, at]) => tone({ f, at, dur: 0.34, vol: 0.11, type: 'triangle' }));
    [415, 494, 622].forEach((f) => tone({ f, at: 0.58, dur: 1.4, vol: 0.06, attack: 0.04 }));
  } },
  // Tutorial-Fenster: leises Glöckchen
  tutorial: { gap: 300, play() { bell(988, 0, 0.06, 0.4); bell(1319, 0.07, 0.05, 0.5); } },
  // Miau (ohne Datei): Ton, der hochgeht und wieder fällt
  catMeow: { gap: 500, play() {
    tone({ f: 520, to: 820, dur: 0.18, vol: 0.06, type: 'triangle', attack: 0.03 });
    tone({ f: 820, to: 460, at: 0.17, dur: 0.3, vol: 0.06, type: 'triangle' });
  } },
  error: { gap: 150, play() {
    tone({ f: 196, dur: 0.11, vol: 0.12, type: 'square' });
    tone({ f: 147, at: 0.12, dur: 0.18, vol: 0.12, type: 'square' });
  } },
  plug: { gap: 60, play() {
    noise({ f: 1100, dur: 0.025, vol: 0.3, q: 1.4 });
    noise({ f: 2700, at: 0.05, dur: 0.03, vol: 0.32, q: 2 });
  } },
  unplug: { gap: 60, play() {
    noise({ f: 2300, dur: 0.025, vol: 0.25, q: 2 });
    tone({ f: 260, to: 520, at: 0.02, dur: 0.06, vol: 0.1 });
  } },
  // Kunde geht online
  online: { gap: 120, play() {
    bell(880, 0.12, 0.09, 0.25);
    bell(1175, 0.24, 0.1, 0.5);
  } },
  // Rack oder Patchpanel landet (passend zur Animation nach einer halben Sekunde)
  land: { gap: 200, play() {
    noise({ f: 900, to: 250, dur: 0.5, vol: 0.06, q: 0.7, attack: 0.3 });
    thud(0.53);
  } },
  // Einschub gleitet in die Schienen und rastet ein, beim Ausbau umgekehrt
  slideIn: { gap: 200, play() {
    noise({ f: 700, to: 1700, dur: 0.5, vol: 0.09, q: 0.9, attack: 0.1 });
    thud(0.52, 0.3);
  } },
  // NAS-Platte: kurz in den Schacht gleiten, nach 0,3 s rastet der Hebel hörbar ein (nas.js)
  diskIn: { gap: 120, play() {
    noise({ f: 900, to: 2200, at: 0.12, dur: 0.17, vol: 0.06, q: 0.9, attack: 0.06 });
    noise({ f: 2600, at: 0.3, dur: 0.02, vol: 0.34, q: 2.2 });
    thud(0.3, 0.2);
    noise({ f: 4300, at: 0.34, dur: 0.015, vol: 0.16, q: 3 });
  } },
  // USV lädt nach dem Akkutausch hoch (usv.js): Summen steigt, fünf Zellen, Ping
  upsCharge: { gap: 400, play() {
    tone({ f: 70, to: 140, at: 0.25, dur: 1.4, vol: 0.05, type: 'sawtooth', attack: 0.3 });
    [0, 1, 2, 3, 4].forEach((k) => tone({ f: 440 * Math.pow(1.19, k), at: 0.35 + k * 0.27, dur: 0.12, vol: 0.07, type: 'triangle' }));
    bell(1318, 1.8, 0.11, 0.6);
    bell(1760, 1.9, 0.08, 0.7);
  } },
  slideOut: { gap: 200, play() {
    noise({ f: 3000, dur: 0.03, vol: 0.2, q: 2 });
    noise({ f: 1700, to: 500, at: 0.15, dur: 0.5, vol: 0.1, q: 0.9, attack: 0.08 });
  } },
  // Sicherung fliegt, danach läuft alles hörbar aus
  blackout: { gap: 800, play() {
    noise({ f: 2000, dur: 0.08, vol: 0.5, q: 0.6 });
    thud(0, 0.5);
    tone({ f: 220, to: 28, at: 0.05, dur: 1.5, vol: 0.16, type: 'sawtooth' });
  } },

  /* --- Kapitelabschluss (kapitel.js) --- */
  // Der V3 läuft am Limit: zwei tiefe, weiche Warntöne
  limitWarn: { gap: 2000, play() {
    tone({ f: 330, to: 311, dur: 0.32, vol: 0.08, type: 'triangle', attack: 0.03 });
    tone({ f: 247, to: 233, at: 0.38, dur: 0.5, vol: 0.08, type: 'triangle', attack: 0.03 });
  } },
  // Ring voll, der Entschluss steht: tiefer Schlag, Atem, heller Akkord
  momentGo: { gap: 1000, play() {
    thud(0, 0.6);
    tone({ f: 55, to: 41, dur: 1.4, vol: 0.2 });
    whoosh(2400, 300, 1.1, 0.08, 0, 0.15);
    [440, 554, 659, 880].forEach((f, i) => tone({ f, at: 0.04 + i * 0.03, dur: 1.6, vol: 0.04, attack: 0.02 }));
  } },

  /* --- Filme (umzug.js): erzeugte Teile; Aufnahmen kommen aus Sounds/Film --- */
  // Scheinwerfer: schwerer Schalter, das Licht flackert zweimal nach
  filmSpot: { gap: 300, play() {
    noise({ f: 1800, dur: 0.03, vol: 0.32, q: 1.2 });
    noise({ f: 320, dur: 0.12, vol: 0.25, type: 'lowpass' });
    tone({ f: 95, to: 55, dur: 0.22, vol: 0.14 });
    noise({ f: 2600, at: 0.11, dur: 0.02, vol: 0.12, q: 2 });
    noise({ f: 2400, at: 0.19, dur: 0.02, vol: 0.1, q: 2 });
  } },
  // Eine Zahl erscheint
  filmStat: { gap: 200, play() {
    tone({ f: 660, dur: 0.12, vol: 0.06, type: 'triangle' });
    bell(1320, 0.03, 0.04, 0.35);
  } },
  // Ports gehen einzeln aus: amount = Zahl der Ports, je 46 ms
  filmPorts: { gap: 500, play(amount = 24) {
    for (let i = 0; i < amount; i++) tone({ f: 1500 * 0.985 ** i, to: 1100 * 0.985 ** i, at: i * 0.046, dur: 0.05, vol: 0.035, type: 'triangle' });
  } },
  // Anzeige flackert, die Power-LED geht aus: alles fährt hörbar herunter
  filmPowerOff: { gap: 500, play() {
    [0, 0.14, 0.23].forEach((at) => noise({ f: 3200, at, dur: 0.02, vol: 0.09, q: 2 }));
    tone({ f: 520, to: 55, at: 0.45, dur: 1, vol: 0.07, type: 'sawtooth' });
    tone({ f: 130, to: 40, at: 0.5, dur: 0.7, vol: 0.13 });
  } },
  filmWhooshUp: { gap: 300, play() { whoosh(250, 1400, 0.7, 0.13); } },
  filmWhooshDown: { gap: 300, play() { whoosh(1600, 220, 0.85, 0.11, 0, 0.3); } },
  // Kartondeckel klappt zu
  filmFlap: { gap: 60, play() {
    whoosh(1100, 450, 0.14, 0.08);
    noise({ f: 280, at: 0.12, dur: 0.07, vol: 0.18, type: 'lowpass' });
  } },
  // Stempel "VERKAUFT": Schnappen, Schlag, Rumpeln
  filmStamp: { gap: 300, play() {
    noise({ f: 2600, dur: 0.02, vol: 0.25, q: 1.4 });
    thud(0.01, 0.7);
    tone({ f: 72, to: 34, dur: 0.6, vol: 0.24 });
    noise({ f: 220, dur: 0.5, vol: 0.18, type: 'lowpass', attack: 0.01 });
  } },
  // Rubys schießen aus dem Karton
  filmGems: { gap: 300, play() {
    tone({ f: 300, to: 900, dur: 0.12, vol: 0.1 });
    swell({ f: 4000, to: 9000, dur: 0.9, noise: true, q: 1.5, env: [[0.1, 0.1], [1, 0]] });
    for (let i = 0; i < 14; i++) bell(1500 + Math.random() * 2000, Math.random() * 0.7, 0.03, 0.25);
  } },
  // ... und rasten am Schlüssel ein
  filmGemClicks: { gap: 300, play() {
    for (let i = 0; i < 18; i++) {
      const at = Math.random() * 0.3;
      noise({ f: 4500 + Math.random() * 2000, at, dur: 0.012, vol: 0.06, q: 3 });
      if (i % 3 === 0) bell(2093, at, 0.02, 0.2);
    }
  } },
  // Der Schlüssel leuchtet auf
  filmKey: { gap: 500, play() {
    [784, 988, 1175, 1568].forEach((f, i) => bell(f, i * 0.04, 0.07, 1.4));
    tone({ f: 392, dur: 1.5, vol: 0.05, attack: 0.05 });
    swell({ f: 6000, to: 10000, dur: 1.2, noise: true, q: 2, env: [[0.2, 0.03], [1, 0]] });
  } },
  // Schlüssel fliegt in die Kamera, dann der weiße Blitz (nach 0,4 s)
  filmFlash: { gap: 500, play() {
    whoosh(300, 3000, 0.45, 0.17, 0, 0.9);
    noise({ f: 1200, at: 0.4, dur: 0.5, vol: 0.28, type: 'lowpass' });
    tone({ f: 62, to: 30, at: 0.4, dur: 0.8, vol: 0.24 });
    bell(2637, 0.42, 0.05, 1);
  } },
  // Pick-up fährt von links nach rechts vorbei (7,6 s)
  filmDrive: { gap: 1000, play() {
    const env = [[0.15, 0.05], [0.45, 0.16], [0.62, 0.16], [0.9, 0.04], [1, 0]];
    swell({ f: 140, to: 120, dur: 7.6, noise: true, filter: 'lowpass', q: 0.7, env, pan: [-0.8, 0.8] });
    swell({ f: 58, to: 44, dur: 7.6, type: 'sawtooth', cut: 220, env: env.map(([pos, vol]) => [pos, vol * 0.5]), pan: [-0.8, 0.8] });
  } },
  // Motor läuft kurz im Stand, stottert und geht aus (bei 1,4 s)
  filmEngineOff: { gap: 1000, play() {
    swell({ f: 52, to: 50, dur: 1.4, type: 'sawtooth', cut: 260, env: [[0.3, 0.07], [1, 0.07]] });
    swell({ f: 50, to: 22, at: 1.4, dur: 1, type: 'sawtooth', cut: 260, env: [[0, 0.08], [0.6, 0.05], [1, 0]] });
    [1.4, 1.62, 1.9].forEach((at, i) => tone({ f: 85 - i * 12, to: 45, at, dur: 0.16, vol: 0.09 - i * 0.02 }));
    noise({ f: 900, at: 2.45, dur: 0.04, vol: 0.1, q: 1.4 });
  } },
  // Elektrisches Flackern (Scheinwerfer, Lampe)
  filmFlicker: { gap: 150, play() {
    [0, 0.09, 0.16].forEach((at) => noise({ f: 4000, at, dur: 0.015, vol: 0.1, q: 2 }));
    tone({ f: 120, dur: 0.12, vol: 0.03, type: 'sawtooth' });
  } },
  // Kellerfilm: "20. Stock, 4.000.000 Rubys" – edler Glanz
  kellerRich: { gap: 1000, play() {
    [1047, 1319, 1568, 1976, 2637].forEach((f, i) => bell(f, i * 0.07, 0.05, 1.4));
    swell({ f: 5000, to: 9000, dur: 1.2, noise: true, q: 1.5, env: [[0.2, 0.025], [1, 0]] });
  } },
  // Kellerfilm: Hand greift den Starkstromhebel (Metall knackt)
  kellerGrab: { gap: 300, play() {
    noise({ f: 1800, dur: 0.03, vol: 0.12, q: 3 });
    noise({ f: 900, at: 0.04, dur: 0.05, vol: 0.08, q: 2 });
  } },
  // Kellerfilm: eine Lampe am Starkstromkasten geht an (amount = Nummer 0 bis 5)
  kellerLed: { gap: 40, play(amount = 0) {
    tone({ f: 880 * 2 ** (amount / 12 * 2), dur: 0.09, vol: 0.05, type: 'square', attack: 0.002 });
  } },
  // Kamera fährt in die Garage
  filmWhooshIn: { gap: 1000, play() {
    swell({ f: 200, to: 900, dur: 2.6, noise: true, q: 0.6, env: [[0.6, 0.09], [1, 0]] });
    swell({ f: 55, to: 82, dur: 2.6, env: [[0.6, 0.06], [1, 0]] });
  } },
  // Ein Buchstabe des Titels schlägt ein
  filmLetter: { gap: 30, play() {
    tone({ f: 140, to: 70, dur: 0.16, vol: 0.14 });
    noise({ f: 1500, dur: 0.05, vol: 0.1, type: 'lowpass' });
  } },
  // Der Titel steht: tiefer Schlag mit Akkord
  filmBoom: { gap: 500, play() {
    thud(0, 0.6);
    tone({ f: 49, to: 36, dur: 1.6, vol: 0.24 });
    swell({ f: 600, to: 100, dur: 1.2, noise: true, filter: 'lowpass', env: [[0.02, 0.17], [1, 0]] });
    [523, 659, 784].forEach((f) => tone({ f, at: 0.05, dur: 1.8, vol: 0.045, attack: 0.03 }));
  } },
  // Linie und Untertitel erscheinen
  filmShimmer: { gap: 500, play() {
    swell({ f: 5000, to: 9000, dur: 0.9, noise: true, q: 1.5, env: [[0.3, 0.05], [1, 0]] });
    bell(1568, 0.05, 0.05, 1);
  } },
  // Kamera setzt sich aufs Spiel (1,9 s)
  filmLand: { gap: 1000, play() {
    whoosh(1200, 300, 1.6, 0.06, 0, 0.5);
    tone({ f: 392, dur: 1.8, vol: 0.05, attack: 0.3 });
    tone({ f: 523, at: 0.2, dur: 1.6, vol: 0.04, attack: 0.4 });
    thud(1.85, 0.22);
  } },
  // Dschungelfilm (umzug-dschungel.js)
  // Rotor: 0,9 s dumpfe Schläge (etwa 11 pro Sekunde), amount = Nähe (0 bis 1)
  filmRotor: { gap: 300, play(amount = 1) {
    for (let i = 0; i < 10; i++) {
      noise({ f: 150, at: i * 0.09, dur: 0.075, vol: 0.16 * amount, q: 0.6, type: 'lowpass', attack: 0.004 });
      noise({ f: 900, at: i * 0.09 + 0.005, dur: 0.04, vol: 0.035 * amount, q: 0.9 });
    }
  } },
  // Kette strafft sich, ein Rack hebt ab (amount: lauter)
  filmChain: { gap: 150, play(amount = 1) {
    [0, 0.045, 0.085, 0.14, 0.2].forEach((at, i) => {
      bell(2300 + (i % 3) * 470, at, 0.035 * amount, 0.18);
      noise({ f: 5200, at, dur: 0.03, vol: 0.05 * amount, q: 3 });
    });
    tone({ f: 160, to: 110, dur: 0.2, vol: 0.06 * amount, type: 'triangle' });
  } },
  // Rack streift die Baumkrone
  filmLeaves: { gap: 500, play() {
    noise({ f: 3800, to: 2200, dur: 0.9, vol: 0.14, q: 0.6, type: 'highpass', attack: 0.03 });
    noise({ f: 700, dur: 0.3, vol: 0.12, q: 1.2, attack: 0.01 });
    tone({ f: 120, to: 70, dur: 0.25, vol: 0.12, type: 'triangle' });
  } },
  // Papagei kreischt (amount: lauter, höher)
  filmParrot: { gap: 200, play(amount = 1) {
    const f = 1500 * (0.9 + amount * 0.1);
    tone({ f, to: f * 1.7, dur: 0.12, vol: 0.06 * amount, type: 'sawtooth', attack: 0.01 });
    tone({ f: f * 1.6, to: f * 1.1, at: 0.11, dur: 0.16, vol: 0.05 * amount, type: 'sawtooth', attack: 0.01 });
    noise({ f: 2600, dur: 0.26, vol: 0.05 * amount, q: 2, attack: 0.02 });
  } },
  // Funk: kurzes Knacken und Rauschen vor jedem Funkspruch
  filmRadio: { gap: 400, play() {
    noise({ f: 1800, dur: 0.05, vol: 0.12, q: 1.5, attack: 0.002 });
    noise({ f: 2600, at: 0.06, dur: 0.22, vol: 0.05, q: 0.8, attack: 0.01 });
    tone({ f: 1250, at: 0.05, dur: 0.05, vol: 0.025, type: 'square', attack: 0.002 });
  } },
  // Haken schnappt in den Ring: metallisches Klonk
  filmHook: { gap: 300, play() {
    bell(1180, 0, 0.09, 0.45);
    bell(1730, 0.005, 0.05, 0.3);
    noise({ f: 3200, dur: 0.04, vol: 0.12, q: 2 });
    tone({ f: 180, to: 90, dur: 0.16, vol: 0.1, type: 'triangle' });
  } },
  // WinkeKatze: Walze bleibt auf einem Stein stehen (leises, dumpfes Tock)
  slotStone: { gap: 60, play() {
    tone({ f: 190, to: 120, dur: 0.09, vol: 0.07, type: 'triangle', attack: 0.003 });
    noise({ f: 500, dur: 0.035, vol: 0.05, q: 1.2, type: 'lowpass' });
  } },
  // Lichtschalter (Nachbar, Hubschrauberlichter)
  filmSwitch: { gap: 120, play() {
    noise({ f: 2400, dur: 0.02, vol: 0.18, q: 2.5 });
    tone({ f: 1400, to: 900, dur: 0.03, vol: 0.04, type: 'square', attack: 0.002 });
  } },
  // Streifenwagen fährt unten vorbei: Martinshorn mit Doppler, von links nach rechts
  filmSiren: { gap: 2000, play() {
    const dur = 3;
    for (let i = 0; i < 4; i++) {
      const bend = i < 2 ? 1.04 : 0.94; // vorbeifahren: erst höher, dann tiefer
      const vol = [0.025, 0.05, 0.045, 0.02][i];
      swell({ f: 440 * bend, to: 440 * bend, at: i * 0.75, dur: 0.37, type: 'triangle', cut: 2200, env: [[0.08, vol], [0.9, vol], [1, 0]], pan: [-0.8 + i * 0.4, -0.6 + i * 0.4] });
      swell({ f: 587 * bend, to: 587 * bend, at: i * 0.75 + 0.37, dur: 0.37, type: 'triangle', cut: 2200, env: [[0.08, vol], [0.9, vol], [1, 0]], pan: [-0.6 + i * 0.4, -0.4 + i * 0.4] });
    }
    swell({ f: 300, to: 160, dur, noise: true, filter: 'lowpass', env: [[0.5, 0.05], [1, 0]], pan: [-0.8, 0.8] });
  } },
};

/* ----- Lange Klänge für den Kapitelabschluss (kapitel.js) -----
 * Laufen, bis stop(Sekunden) sie ausblendet. Ohne freigegebenen Ton: null. */
function startLongSound(build) {
  if (!soundCtx || !soundSettings.on || !soundSettings.fx) return null;
  const now = soundCtx.currentTime;
  const out = soundCtx.createGain();
  out.connect(soundOut);
  const sources = build(out, now);
  sources.forEach((source) => source.start(now));
  return {
    stop(secs = 0.8) {
      const t = soundCtx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0001, t + secs);
      sources.forEach((source) => source.stop(t + secs + 0.05));
    },
  };
}

// Klangteppich: tiefer, leicht schwebender Ton, atmet langsam, dazu Lüfterrauschen
const DRONE_VOL = 0.35; // Lautstärke des Klangteppichs (1 = ursprünglich, war zu laut)
function startDrone() {
  return startLongSound((out, now) => {
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(DRONE_VOL, now + 2.5);
    const filter = soundCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.7;
    filter.connect(out);
    const sources = [[55, 0.1, 'sine'], [55.35, 0.08, 'sine'], [82.4, 0.04, 'triangle'], [110.2, 0.025, 'sawtooth']].map(([f, vol, type]) => {
      const osc = soundCtx.createOscillator();
      const gain = soundCtx.createGain();
      osc.type = type;
      osc.frequency.value = f;
      gain.gain.value = vol;
      osc.connect(gain).connect(filter);
      return osc;
    });
    const lfo = soundCtx.createOscillator(); // langsames Atmen des Filters
    const depth = soundCtx.createGain();
    lfo.frequency.value = 0.11;
    depth.gain.value = 160;
    lfo.connect(depth).connect(filter.frequency);
    const air = soundCtx.createBufferSource();
    air.buffer = soundNoise;
    air.loop = true;
    const band = soundCtx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.5;
    const airGain = soundCtx.createGain();
    airGain.gain.value = 0.012;
    air.connect(band).connect(airGain).connect(out);
    return [...sources, lfo, air];
  });
}

// Beim Gedrückthalten: ein Ton steigt in secs von tief nach hoch, der Filter öffnet sich
function startRise(secs) {
  return startLongSound((out, now) => {
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(0.085, now + secs);
    const filter = soundCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(250, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + secs);
    filter.connect(out);
    return [[110, 440], [164.8, 659]].map(([f, to]) => {
      const osc = soundCtx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + secs);
      osc.connect(filter);
      return osc;
    });
  });
}

/* ----- Abspielen ----- */
const toGain = (percent) => (percent / 100) ** 2; // das Ohr hört nicht linear

/* ----- WinkeKatze (Slot-Pop-up, script.js) -----
 * Eigene Musik, solange das Pop-up offen ist (Regler "Musik", Schleife); die
 * normale Spielmusik tritt so lange zurück (musik.js, isCatMusicOn).
 * Pfoten-Treffer werden größer: Treffer 1–2 pfote_1, 3–4 pfote_2, 5 pfote_3,
 * jeder etwas höher, nach CAT_PAW_LEN Sekunden ausgeblendet. Steine: slotStone.
 * Jackpot: win_2 als Knall, kurz danach win als Fanfare (statt pfote_3).
 * Bei jedem Treffer wird die Musik kurz leiser (duck). Die Dateien laden
 * erst beim ersten Öffnen des Pop-ups. */
const CAT_SOUND_FILES = {
  music: 'Sounds/winkekatze_hintergrundmusik.mp3',
  paw1: 'Sounds/Winkekatze_pfote_1.mp3',
  paw2: 'Sounds/Winkekatze_pfote_2.mp3',
  paw3: 'Sounds/Winkekatze_pfote_3.mp3',
  win: 'Sounds/Winkekatze_777_win.mp3',
  winHit: 'Sounds/Winkekatze_777_win_2.mp3',
};
const CAT_PAW_LEN = 1.2;      // s, dann klingt ein Pfoten-Treffer aus (0,3 s)
const CAT_MUSIC_FADE = 0.5;   // s Ein- und Ausblenden der Musik
const catSound = { music: null, level: 0, duck: 1, duckUntil: 0, duckTo: 1, timer: 0, loaded: false, shots: [] };

const isCatMusicOn = () => catSound.level > 0.01;
const catSoundAllowed = () => soundCtx && soundSettings.on && !document.hidden;

function loadCatSounds() {
  if (catSound.loaded) return;
  catSound.loaded = true;
  catSound.music = new Audio(CAT_SOUND_FILES.music);
  catSound.music.loop = true;
  catSound.music.preload = 'auto';
  catSound.music.volume = 0;
  // Treffer-Dateien vorladen (der Browser behält sie im Cache)
  ['paw1', 'paw2', 'paw3', 'win', 'winHit'].forEach((key) => { new Audio(CAT_SOUND_FILES[key]).preload = 'auto'; });
}

// Lautstärke der Musik: offen = 1, zu = 0, dazu kurzes Leiserwerden bei Treffern
function tickCatSound() {
  const open = typeof openModalEl !== 'undefined' && typeof slotModalEl !== 'undefined' && openModalEl === slotModalEl;
  const dt = 0.03;
  const target = open && catSoundAllowed() && soundSettings.music > 0 ? 1 : 0;
  catSound.level += Math.sign(target - catSound.level) * Math.min(Math.abs(target - catSound.level), dt / CAT_MUSIC_FADE);
  const duckTo = performance.now() < catSound.duckUntil ? catSound.duckTo : 1;
  catSound.duck += Math.sign(duckTo - catSound.duck) * Math.min(Math.abs(duckTo - catSound.duck), dt / 0.15);
  const music = catSound.music;
  music.volume = Math.max(0, Math.min(1, toGain(soundSettings.music) * 0.8 * catSound.level * catSound.duck));
  if (catSound.level > 0 && music.paused) music.play().catch(() => {});
  // Pfoten-Treffer ausblenden
  const now = performance.now();
  catSound.shots = catSound.shots.filter((shot) => {
    if (shot.audio.ended || shot.audio.error) return false;
    if (now < shot.fadeAt) return true;
    shot.audio.volume = Math.max(0, shot.audio.volume - shot.vol * (dt / 0.3));
    if (shot.audio.volume > 0) return true;
    shot.audio.pause();
    return false;
  });
  if (catSound.level <= 0 && !open && !catSound.shots.length) {
    music.pause();
    clearInterval(catSound.timer);
    catSound.timer = 0;
  }
}

function startCatTick() {
  if (!catSound.timer) catSound.timer = setInterval(tickCatSound, 30);
}

// Pop-up geht auf: Musik blendet ein
function onCatSlotOpen() {
  loadCatSounds();
  if (catSound.level <= 0.01) catSound.music.currentTime = 0; // jedes Öffnen beginnt die Musik von vorn
  startCatTick();
}

function playCatFile(key, { vol = 1, rate = 1, fadeAt = Infinity } = {}) {
  if (!catSoundAllowed() || !soundSettings.fx) return;
  const audio = new Audio(CAT_SOUND_FILES[key]);
  audio.preservesPitch = false;
  audio.playbackRate = rate;
  const volume = Math.min(1, toGain(soundSettings.fx) * vol);
  audio.volume = volume;
  audio.play().catch(() => {});
  catSound.shots.push({ audio, vol: volume, fadeAt: performance.now() + fadeAt * 1000 });
  startCatTick();
}

function duckCatMusic(to, ms) {
  catSound.duckTo = to;
  catSound.duckUntil = performance.now() + ms;
}

// Eine Walze steht: hit = Pfote, n = wievielter Treffer (1–5), jackpot = alle fünf Pfoten
function onCatReelStop(hit, n, jackpot) {
  if (!hit) {
    playSound('slotStone');
    return;
  }
  if (jackpot && n === 5) {
    duckCatMusic(0.1, 3200);
    playCatFile('winHit', { vol: 1 });
    setTimeout(() => playCatFile('win', { vol: 1 }), 300);
    return;
  }
  duckCatMusic(0.4, 900);
  const key = n <= 2 ? 'paw1' : n <= 4 ? 'paw2' : 'paw3';
  playCatFile(key, { vol: 0.9, rate: 1 + (n - 1) * 0.04, fadeAt: CAT_PAW_LEN });
}
const SOUND_BOOST = 2.5; // hebt die erzeugten Töne auf die Lautstärke üblicher Dateien

function playSound(name, amount) {
  const now = performance.now();
  const sound = SOUNDS[name];
  if (!soundCtx || !sound || !soundSettings.on || !soundSettings.fx || document.hidden) return;
  if (now - (soundLast[name] ?? -Infinity) < sound.gap) return;
  if (sound.soft && now - soundAnyAt < 60) return;
  soundLast[name] = now;
  soundAnyAt = now;
  const file = soundFiles[name];
  if (file) {
    file.currentTime = 0;
    file.play().catch(() => {});
  }
  if (!file || sound.layer) sound.play(amount, Boolean(file)); // layer: Datei und erzeugter Schliff zusammen
}

// Mit der ersten Eingabe: Tonausgabe öffnen und nach eigenen Dateien schauen
function startSound() {
  if (soundCtx) {
    if (soundCtx.state === 'suspended') soundCtx.resume().catch(() => {});
    return;
  }
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  soundCtx = new Context();
  connectSound();
  applySoundSettings();
  startMusic(); // musik.js
  startAmbient(); // ambiente.js
  Object.entries(SOUND_FILES).forEach(([name, src]) => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('loadedmetadata', () => {
      soundFiles[name] = audio;
      applySoundSettings();
    }, { once: true });
    audio.src = src;
  });
}

// Ausgang mit Begrenzer, damit viele Töne gleichzeitig nicht kratzen
function connectSound() {
  soundOut = soundCtx.createGain();
  const limiter = soundCtx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.002;
  soundOut.connect(limiter).connect(soundCtx.destination);
  soundNoise = soundCtx.createBuffer(1, soundCtx.sampleRate, soundCtx.sampleRate);
  const data = soundNoise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

/* ----- Einstellungen (Menü → Ton & Musik) ----- */
function loadSoundSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SOUND_KEY) || 'null') || {};
    if (typeof saved.on === 'boolean') soundSettings.on = saved.on;
    ['fx', 'music', 'ambient'].forEach((key) => {
      if (Number.isFinite(saved[key])) soundSettings[key] = Math.min(100, Math.max(0, Math.round(saved[key])));
    });
  } catch (error) {
    // Kaputte Einstellung: Standardwerte behalten
  }
}

// Lautstärken übernehmen und Regler anzeigen. Die Musik liest ihre Lautstärke
// laufend selbst (musik.js tickMusic)
function applySoundSettings() {
  const { on, fx } = soundSettings;
  if (soundOut) soundOut.gain.value = on ? toGain(fx) * SOUND_BOOST : 0;
  Object.entries(soundFiles).forEach(([name, audio]) => { audio.volume = Math.min(1, toGain(fx) * (SOUND_FILE_VOL[name] ?? 1)); });
  if (typeof renderMusicPlayer === 'function') renderMusicPlayer();

  document.getElementById('sound-toggle').checked = on;
  document.getElementById('sound-control').classList.toggle('is-off', !on);
  document.getElementById('sound-sub').textContent = on ? 'An' : 'Aus';
  ['fx', 'music', 'ambient'].forEach((key) => {
    const slider = document.getElementById(`sound-${key}-slider`);
    slider.value = String(soundSettings[key]);
    slider.disabled = !on;
    slider.style.setProperty('--fill', `${soundSettings[key]}%`);
    slider.setAttribute('aria-valuetext', `${soundSettings[key]} Prozent`);
    document.getElementById(`sound-${key}-value`).textContent = `${soundSettings[key]} %`;
  });
}

function changeSoundSettings(change) {
  Object.assign(soundSettings, change);
  applySoundSettings();
  try {
    localStorage.setItem(SOUND_KEY, JSON.stringify(soundSettings));
  } catch (error) {
    // Speicher voll/gesperrt: gilt dann nur bis zum Neuladen
  }
}

function initSoundSettings() {
  loadSoundSettings();
  initMusic(); // musik.js: Player im selben Fenster
  applySoundSettings();
  ['pointerdown', 'keydown'].forEach((type) => document.addEventListener(type, startSound, true));
  document.addEventListener('visibilitychange', applySoundSettings); // Musik ruht im Hintergrund
  // Knöpfe ohne eigenen Ton tippen leise
  document.addEventListener('click', (event) => {
    if (event.target.closest('button:not(#switch), [role="tab"], a[href]')) setTimeout(playSound, 0, 'tap');
  }, true);

  document.getElementById('sound-toggle').addEventListener('change', (event) => {
    changeSoundSettings({ on: event.target.checked });
    playSound('upgrade');
  });
  ['fx', 'music', 'ambient'].forEach((key) => {
    document.getElementById(`sound-${key}-slider`).addEventListener('input', (event) => changeSoundSettings({ [key]: Number(event.target.value) }));
  });
  // Beim Loslassen kurz hören, wie laut es jetzt ist
  document.getElementById('sound-fx-slider').addEventListener('change', () => playSound('upgrade'));
  document.getElementById('sound-reset').addEventListener('click', () => {
    changeSoundSettings(SOUND_DEFAULTS);
    playSound('upgrade');
  });
}
