/* =========================================================
 * Umzugsfilm (Kapitel 1 -> 2), gestartet von sellV3ForGarage (script.js) und
 * vom Admin Panel ("Umzug abspielen", ändert den Spielstand nicht).
 *
 *  1. Abschied: V3 im Scheinwerfer, die eigenen Zahlen, Ports gehen aus
 *  2. Verkauf:  Karton, Stempel, Rubys fliegen zum Garagenschlüssel zusammen
 *  3. Fahrt:    Pick-up fährt aus der nächtlichen Stadt in den Morgen
 *  4. Ankunft:  Scheinwerfer streifen über das Tor der alten Garage
 *  5. Tor:      der Spieler zieht es selbst hoch (sonst öffnet es nach einer Weile)
 *  6. Titel:    Kamera fährt hinein, "Kapitel 2", dann deckungsgleich ins Spiel
 *
 * Alle Bewegungen liegen auf einer Zeitachse: filmAnim(Element, Keyframes,
 * Start, Dauer, Kurve) und filmAt(Zeit, Funktion), Zeiten in ms. Bis zur
 * Ankunft zählen sie ab Filmbeginn, danach ab dem jeweiligen Abschnitt.
 * Hinter dem Tor liegt eine Kopie der echten Garage an derselben Stelle.
 * Der Spielstand ist schon vor dem Film gespeichert.
 * Ton: erzeugte Töne (filmTone) und Aufnahmen aus Sounds/Film (filmFile),
 * siehe Abschnitt "Ton". Die Hintergrundmusik ruht währenddessen (musik.js).
 * ========================================================= */
const FILM_DOOR_WAIT = 7000;   // ms ohne Eingabe, dann geht das Tor von allein auf
const FILM_DOOR_HOLD = 0.42;   // so weit offen, dass es beim Loslassen von selbst weiterläuft
const FILM_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';
const FILM_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const film = { el: null, anims: [], finish: null };

function filmAnim(el, frames, at, dur, easing = 'ease', extra = {}) {
  const anim = el.animate(frames, { delay: at, duration: dur, easing, fill: 'forwards', ...extra });
  film.anims.push(anim);
  return anim;
}

function filmAt(ms, run) {
  const anim = film.el.animate([], { duration: ms });
  anim.onfinish = run;
  film.anims.push(anim);
}

// Der ganze Film hält an (z. B. für eine Aufgabe mitten im Film) und läuft
// danach an derselben Stelle weiter: alle geplanten Animationen und Töne
// (filmAt) warten. Laufende Musik pausiert, Geräusche laufen weiter, ihr
// geplantes Ende rückt um die Pause nach hinten.
function pauseFilm() {
  film.pausedAt = performance.now();
  film.paused = film.anims.filter((anim) => anim.playState === 'running');
  film.paused.forEach((anim) => anim.pause());
  filmAudio.list.forEach((sound) => { if (!sound.done && sound.bus === 'music') sound.audio.pause(); });
}
function resumeFilm() {
  if (!film.paused) return;
  const gap = performance.now() - film.pausedAt;
  film.paused.forEach((anim) => anim.play());
  film.paused = null;
  filmAudio.list.forEach((sound) => {
    if (sound.done) return;
    sound.endAt += gap;
    if (sound.bus === 'music') sound.audio.play().catch(() => {});
  });
}

const filmFade = (el, from, to, at, dur, easing) => filmAnim(el, [{ opacity: from }, { opacity: to }], at, dur, easing);

/* ---------- Ton ----------
 * Erzeugte Töne: SOUNDS in ton.js (Namen film...), über filmTone im Takt
 * des Films. Aufnahmen: Dateien in Sounds/Film, FILM_CUTS sagt, welcher
 * Ausschnitt einer Datei wofür dient: [Datei, ab Sekunde, Länge, Schleife].
 * Lautstärke = Regler "Geräusche" × vol (vol über 1 hebt leise Aufnahmen an),
 * bei bus: 'music' der Regler "Musik" (Filmmusik).
 * Das Filmende blendet alles aus (stopFilmSounds). */
const FILM_FILES = {
  voegel: 'Sounds/Film/voegel.mp3',
  stadt: 'Sounds/Film/stadt-nacht.mp3',
  neon: 'Sounds/Film/neonlicht.mp3',
  tor: 'Sounds/Film/garagentor.mp3',
  torAuf: 'Sounds/Film/garagentor-auf.mp3',
  klebeband: 'Sounds/Film/klebeband.mp3',
  karton: 'Sounds/Film/karton.mp3',
  musikGarage: 'Sounds/Film/filmmusik-garage.mp3',
  rollt: 'Sounds/Film/sackkarre-rollt.mp3',
  schlag1: 'Sounds/Film/rack-schlag-1.mp3',
  schlag2: 'Sounds/Film/rack-schlag-2.mp3',
  schlag3: 'Sounds/Film/rack-schlag-3.mp3',
  hebel: 'Sounds/Film/hebel.mp3',
  funken: 'Sounds/Film/funken.mp3',
  tropfen: 'Sounds/Film/keller-tropfen.mp3',
  musikKeller: 'Sounds/Film/filmmusik-keller.mp3',
  musikDschungel: 'Sounds/Film/filmmusik-dschungel.mp3',
};
const FILM_CUTS = {
  voegel: ['voegel', 0, 32, true],       // Morgen, läuft bis in die Garage
  stadt: ['stadt', 9.2, 9],              // Stadt bei Nacht, ein Auto fährt vorbei
  neon: ['neon', 0, 8.7, true],          // Summen von Scheinwerfer und Lampe
  karton: ['karton', 0, 0.85],           // Aufprall bei 0,2 s
  klebeband: ['klebeband', 0.2, 0.55],
  torKlemmt: ['tor', 1.35, 1.6],         // Schlag bei 0,2 s
  torRollt: ['tor', 8.1, 4],             // Rollen beim Ziehen
  torAnschlag: ['tor', 19.9, 1.7],       // oben angekommen, Schlag bei 0,4 s
  torKnall: ['tor', 26.6, 2.1],          // fällt wieder zu, Schlag bei 0,2 s
  torAuf: ['torAuf', 1, 4.6],            // rollt von allein hoch
  musikGarage: ['musikGarage', 0, 24.4], // Filmmusik bis zum Tor (das Stück ist länger)
  // Kellerfilm
  rollt: ['rollt', 0.5, 5.8],            // Sackkarre rollt (gleichmäßig ab 0,5 s)
  schlagGross: ['schlag1', 0, 2.5],      // Schlag sofort, langes Nachscheppern
  schlagA: ['schlag2', 0.04, 0.95],      // Schlag sofort
  schlagB: ['schlag3', 0.08, 1.5],       // Schlag bei 0,05 s
  hebel: ['hebel', 0.15, 0.56],          // Schlag bei 0,05 s
  funken: ['funken', 0, 2.2],
  tropfen: ['tropfen', 0, 32.9, true],   // Keller: Tropfen und Raumklang
  musikKeller: ['musikKeller', 0, 24.3], // Straße und Treppe, am Hebel blendet sie aus
  musikKellerEnde: ['musikKeller', 13, 11.3], // geht nach dem Hebel weiter, mit eigenem Ausklang
  // Dschungelfilm
  musikDschungel: ['musikDschungel', 0, 44], // ganzer Film bis zur Landung im Spiel (das Stück ist länger)
};
const filmAudio = { list: [], timer: 0, keyed: {} };

// Startet einen Ausschnitt sofort; gibt den Griff zum Ausblenden zurück
// to = erste Ziellautstärke (0 bis 1), bus: 'music' = Regler "Musik"
function playFilmFile(cut, { vol = 1, fadeIn = 0.02, fadeOut = 0.12, rate = 1, dur, to = 1, bus = 'fx' } = {}) {
  if (!soundCtx || !FILM_CUTS[cut]) return null; // Ton noch nie freigegeben: still
  const [file, from, len, loop] = FILM_CUTS[cut];
  const audio = new Audio(FILM_FILES[file]);
  audio.preload = 'auto';
  audio.loop = Boolean(loop);
  audio.preservesPitch = false;
  audio.playbackRate = rate;
  audio.volume = 0;
  audio.currentTime = from;
  const length = dur ?? len / rate; // in echten Sekunden
  const sound = { audio, vol, bus, level: 0, target: to, speed: to / Math.max(0.01, fadeIn), fadeOut, endAt: performance.now() + length * 1000, done: false };
  audio.play().catch(() => {});
  filmAudio.list.push(sound);
  if (!filmAudio.timer) filmAudio.timer = setInterval(tickFilmAudio, 30);
  return sound;
}

function fadeFilmFile(sound, to, secs) {
  if (!sound || sound.done) return;
  sound.target = to;
  sound.speed = 1 / Math.max(0.01, secs);
}

function tickFilmAudio() {
  const on = soundCtx && soundSettings.on && !document.hidden;
  const now = performance.now();
  filmAudio.list.forEach((sound) => {
    const gain = on ? toGain(sound.bus === 'music' ? soundSettings.music : soundSettings.fx) : 0;
    if (!sound.ending && now >= sound.endAt - sound.fadeOut * 1000) {
      sound.ending = true;
      fadeFilmFile(sound, 0, sound.fadeOut);
    }
    sound.level += Math.sign(sound.target - sound.level) * Math.min(Math.abs(sound.target - sound.level), 0.03 * sound.speed);
    sound.audio.volume = Math.max(0, Math.min(1, gain * sound.vol * sound.level));
    if (sound.target === 0 && sound.level <= 0 && (sound.ending || now >= sound.endAt || sound.stopped)) {
      sound.done = true;
      sound.audio.pause();
      sound.audio.removeAttribute('src');
    }
  });
  filmAudio.list = filmAudio.list.filter((sound) => !sound.done);
  if (!filmAudio.list.length) {
    clearInterval(filmAudio.timer);
    filmAudio.timer = 0;
  }
}

// Im Takt des Films: Aufnahme (key: später per filmFileFade erreichbar) ...
function filmFile(at, cut, options, key) {
  filmAt(at, () => {
    const sound = playFilmFile(cut, options);
    if (key) filmAudio.keyed[key] = sound;
  });
}
function filmFileFade(at, key, to, secs) {
  filmAt(at, () => fadeFilmFile(filmAudio.keyed[key], to, secs));
}
// ... oder erzeugter Ton aus ton.js
function filmTone(at, name, amount) {
  filmAt(at, () => playSound(name, amount));
}

function stopFilmSounds(secs) {
  if (film.drone) film.drone.stop(secs); // Brummen beim Kellerhebel
  film.drone = null;
  filmAudio.list.forEach((sound) => {
    sound.stopped = true;
    fadeFilmFile(sound, 0, secs);
  });
  filmAudio.keyed = {};
}

// Fester Zufall: der Film sieht jedes Mal gleich aus
function filmRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/* ---------- Bilder ---------- */
const FILM_GEM = '<svg viewBox="0 0 48 44"><path fill="#ff5a72" d="M2 16 12 3l3 13z"/><path fill="#ff9aa9" d="M12 3h12l-9 13z"/><path fill="#ff2f50" d="M24 3l9 13H15z"/><path fill="#f0123c" d="M24 3h12l-3 13z"/><path fill="#b8002c" d="M36 3l10 13H33z"/><path fill="#e00a35" d="M2 16h13l9 26z"/><path fill="#ff1f45" d="M15 16h18l-9 26z"/><path fill="#8f0022" d="M33 16h13L24 42z"/></svg>';

// Schlüssel: Griff als kleines Haus mit Rubin
const FILM_KEY = `<svg viewBox="0 0 560 260"><defs><linearGradient id="film-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset="0.4" stop-color="#f6c453"/><stop offset="0.62" stop-color="#c07f16"/><stop offset="1" stop-color="#f3b33c"/></linearGradient></defs>
  <g fill="url(#film-gold)" stroke="#7a4a08" stroke-width="3" stroke-linejoin="round">
    <path d="M232 112H496q16 0 16 18t-16 18H486v46q0 6-6 6h-22q-6 0-6-6v-24h-18v40q0 6-6 6h-24q-6 0-6-6V148H232z"/>
    <path d="M232 98h22v64h-22z"/>
    <path fill-rule="evenodd" d="M118 14q8-6 16 0l92 74q8 7 8 17v115q0 18-18 18H36q-18 0-18-18V105q0-10 8-17zM126 54 52 114v92h148v-92z"/>
  </g>
  <path d="M254 122H496" stroke="#fff6d6" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
  <path d="M34 104 126 30l70 56" fill="none" stroke="#fff6d6" stroke-width="5" stroke-linecap="round" opacity="0.7"/>
  <svg x="76" y="112" width="100" height="90" viewBox="0 0 48 44">${FILM_GEM.replace(/<\/?svg[^>]*>/g, '')}</svg></svg>`;

const FILM_BOX_BACK = '<svg viewBox="0 0 900 330"><path d="M0 0 46-46H854L900 0V60H0z" fill="#4c331c"/><path d="M46-46H854V20H46z" fill="#3a2614"/></svg>';
const FILM_BOX = `<svg viewBox="0 0 900 330"><defs><linearGradient id="film-carton" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c69660"/><stop offset="1" stop-color="#936536"/></linearGradient></defs>
  <g class="film-lid-l"><path d="M0 0 46-46H452V0z" fill="#d8ab74"/></g><g class="film-lid-r"><path d="M900 0 854-46H448V0z" fill="#cf9f67"/></g>
  <rect width="900" height="330" rx="4" fill="url(#film-carton)"/><path d="M0 2H900" stroke="#e7c08b" stroke-width="4"/>
  <g stroke="#5d3a18" stroke-width="5" fill="none" opacity="0.65" stroke-linecap="round" stroke-linejoin="round"><path d="M70 262v-40M58 234l12-12 12 12M112 262v-40M100 234l12-12 12 12M56 276h70"/></g>
  <text x="846" y="276" text-anchor="end" font-family="Consolas, monospace" font-weight="700" font-size="25" fill="#5d3a18" opacity="0.7">SCULPTNET V3</text>
  <g class="film-tape"><path d="M404-46h92l4 46v118H400V0z" fill="#e9d9b4" opacity="0.92"/><path d="M400 0h100" stroke="rgba(120,90,50,0.4)" stroke-width="2"/></g>
  <g class="film-stamp"><rect x="222" y="126" width="456" height="112" rx="12" fill="none" stroke="#b3121f" stroke-width="10"/><text x="450" y="208" text-anchor="middle" font-family="system-ui, 'Segoe UI', sans-serif" font-weight="900" font-size="72" letter-spacing="4" fill="#b3121f">VERKAUFT</text></g></svg>`;

const FILM_WHEEL = (left) => `<svg class="film-wheel" style="left:${left}px" viewBox="0 0 84 84"><circle cx="42" cy="42" r="42" fill="#121216"/><circle cx="42" cy="42" r="24" fill="#c9ced6"/><path d="M42 20v44M20 42h44M27 27l30 30M57 27 27 57" stroke="#6b7280" stroke-width="5"/><circle cx="42" cy="42" r="8" fill="#3a3f48"/></svg>`;
const FILM_TRUCK = `<svg class="film-truck-shadow" style="position:absolute" width="600" height="280" viewBox="0 0 600 280"><ellipse cx="300" cy="272" rx="290" ry="12" fill="rgba(0,0,0,0.5)"/></svg>
  <svg class="film-truck-body" style="position:absolute" width="600" height="280" viewBox="0 0 600 280"><defs>
    <linearGradient id="film-paint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6b13f"/><stop offset="0.55" stop-color="#d97a16"/><stop offset="1" stop-color="#8f4508"/></linearGradient>
    <linearGradient id="film-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fc3e6"/><stop offset="1" stop-color="#2b3a5c"/></linearGradient></defs>
  <g><rect x="44" y="60" width="104" height="88" rx="4" fill="#b98552"/><path d="M44 84h104M86 60h20v88H86z" fill="#e3cfa4" stroke="#8d6238" stroke-width="2"/>
    <rect x="156" y="84" width="84" height="64" rx="4" fill="#a37143"/><path d="M190 84h16v64h-16z" fill="#e3cfa4"/>
    <rect x="62" y="16" width="74" height="46" rx="4" fill="#cf9d66"/><path d="M92 16h14v46H92z" fill="#ead9b2"/>
    <path d="M250 148V72M250 72l34-22" stroke="#cfd6de" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M274 34l34 18-18 20-22-12z" fill="#2fb489"/>
    <path d="M174 84c-4-26-24-34-38-32 4 20 16 32 38 32zM176 84c0-30 12-46 30-52 6 24-6 46-30 52zM178 84c12-20 30-22 44-16-8 14-22 20-44 16z" fill="#4e9a5a"/><path d="M160 80h34l-4 22h-26z" fill="#b4552c"/></g>
  <path d="M20 142h280v84H20q-8 0-8-8v-68q0-8 8-8z" fill="url(#film-paint)"/><path d="M14 146h286" stroke="#ffd894" stroke-width="6"/><path d="M24 176h262" stroke="rgba(90,40,0,0.35)" stroke-width="4"/>
  <path d="M296 226V86q0-16 16-16h86q14 0 22 12l38 56 104 12q22 4 24 24l2 44q0 8-8 8z" fill="url(#film-paint)"/>
  <path d="M318 92h66q8 0 13 8l28 42H318z" fill="url(#film-glass)"/><path d="M366 92v50" stroke="#b4630f" stroke-width="7"/><path d="M328 132l26-34" stroke="#fff" stroke-width="5" opacity="0.45" stroke-linecap="round"/>
  <path d="M330 168h26" stroke="#6b3205" stroke-width="6" stroke-linecap="round"/><path d="M458 144l100 12" stroke="#ffd894" stroke-width="5" stroke-linecap="round"/>
  <path d="M566 164q18 2 20 20l-18 2z" fill="#fff6d0"/><rect x="10" y="160" width="10" height="30" rx="4" fill="#ff3d3d"/>
  <rect x="4" y="218" width="590" height="14" rx="7" fill="#39353b"/>
  <path d="M74 232a54 54 0 0 1 108 0zM432 232a54 54 0 0 1 108 0z" fill="#1a1216"/></svg>${FILM_WHEEL(86)}${FILM_WHEEL(444)}`;

// Häuserzeile, auf Wunsch mit erleuchteten Fenstern; ab "edge" läuft die Stadt aus
function filmSkyline(width, minH, maxH, color, windows, seed, edge) {
  const rnd = filmRandom(seed);
  let roofs = `M0 ${maxH}`;
  let lit = '';
  for (let x = 0; x < width;) {
    const w = 60 + rnd() * 90;
    const top = maxH - (minH + rnd() * (maxH - minH)) * Math.min(1, Math.max(0.22, 1 - (x - edge) / 1000));
    roofs += `V${top.toFixed(0)}h${(w * 0.3).toFixed(0)}`;
    if (rnd() > 0.6) roofs += 'v-26h5v26';
    roofs += `H${(x + w).toFixed(0)}`;
    if (windows) {
      for (let wy = top + 16; wy < maxH - 20; wy += 24) {
        for (let wx = x + 12; wx < x + w - 16; wx += 19) if (rnd() > 0.62) lit += `M${wx.toFixed(0)} ${wy.toFixed(0)}h8v12h-8z`;
      }
    }
    x += w;
  }
  return `<svg width="${width}" height="${maxH}" viewBox="0 0 ${width} ${maxH}"><path d="${roofs}V${maxH}z" fill="${color}"/>${lit ? `<path d="${lit}" fill="${windows}"/>` : ''}</svg>`;
}

// Vordergrund der Fahrt: erst Laternen der Stadt, dann Bäume und kleine Häuser
function filmRoadside(width, seed) {
  const rnd = filmRandom(seed);
  let html = '';
  for (let x = 120; x < 2400; x += 520) {
    html += `<circle cx="${x + 58}" cy="112" r="90" fill="url(#film-lampglow)"/><path d="M${x} 400V120q0-20 20-20h30" fill="none" stroke="#0a0c18" stroke-width="9"/><path d="M${x + 42} 98h34l6 12h-46z" fill="#ffe7a8"/>`;
  }
  for (let x = 2500; x < width; x += 110 + rnd() * 190) {
    const s = 0.7 + rnd() * 0.75;
    html += rnd() > 0.74
      ? `<g transform="translate(${x.toFixed(0)} 400)"><path d="M0 0V-84L70-136 140-84V0z" fill="#141022"/><path d="M28-62h26v28H28zM86-62h26v28H86z" fill="#ffc46b"/></g>`
      : `<g transform="translate(${x.toFixed(0)} 400) scale(${s.toFixed(2)})" fill="#100d1c"><path d="M-6 0V-90h12V0z"/><circle cy="-130" r="54"/><circle cx="-34" cy="-104" r="36"/><circle cx="36" cy="-100" r="38"/></g>`;
  }
  return `<svg width="${width}" height="400" viewBox="0 0 ${width} 400"><defs><radialGradient id="film-lampglow"><stop offset="0" stop-color="rgba(255,226,150,0.5)"/><stop offset="1" stop-color="rgba(255,226,150,0)"/></radialGradient></defs>${html}<path d="M0 396H${width}V400H0z" fill="#0b0a14"/></svg>`;
}

// Vorderseite der Garage; das Tor ist ein Loch von 1000 x 500 ab (0, 0)
const FILM_FRONT = `<svg viewBox="-2000 -1200 5000 3200" preserveAspectRatio="none"><defs>
    <pattern id="film-brick" width="80" height="44" patternUnits="userSpaceOnUse"><rect width="80" height="44" fill="#4a3942"/><path d="M0 21H80M0 43H80M20 0V21M60 22V43" stroke="#2c2230" stroke-width="3"/><rect x="22" y="2" width="56" height="17" fill="#553f46"/></pattern>
    <pattern id="film-tiles" width="70" height="46" patternUnits="userSpaceOnUse"><rect width="70" height="46" fill="#2c2536"/><path d="M0 44q17-16 35 0 18-16 35 0" fill="none" stroke="#1a1524" stroke-width="5"/></pattern>
    <linearGradient id="film-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2531"/><stop offset="0.5" stop-color="#110f18"/></linearGradient>
    <linearGradient id="film-drive" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a5058"/><stop offset="0.5" stop-color="#25212b"/></linearGradient>
    <linearGradient id="film-eave" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(0,0,0,0.6)"/><stop offset="1" stop-color="rgba(0,0,0,0)"/></linearGradient></defs>
  <path fill="#231d33" d="M-2000 500V180q120-90 240-20t250-60 240 50 220-70 260 90V500zM3000 500V150q-130-90-260 10t-260-60-240 70-260-80-280 100V500z"/>
  <path d="M-1240 500V-330M-1330-260h180M-1300-200h120" stroke="#17131f" stroke-width="18" fill="none"/><path d="M-1320-266Q-900-120-470-300M-1180-266Q-800-90-470-280" stroke="#17131f" stroke-width="5" fill="none"/>
  <path d="M-2000 495H3000V2000H-2000z" fill="url(#film-ground)"/>
  <path d="M-50 496H1050L1900 2000H-900z" fill="url(#film-drive)"/><path d="M160 500 40 740l70 60-110 200M860 500l60 190-50 80 120 260M-260 820h430M900 900h500" fill="none" stroke="rgba(12,10,16,0.5)" stroke-width="5"/>
  <path fill-rule="evenodd" fill="url(#film-brick)" d="M-460 500V-280L500-810 1460-280V500H1000V22Q1000 0 978 0H22Q0 0 0 22V500z"/>
  <path d="M-590-250 500-850 1590-250 1545-190 500-760-545-190z" fill="url(#film-tiles)"/><path d="M-590-250 500-850 1590-250" fill="none" stroke="#5d5068" stroke-width="12" stroke-linejoin="round"/>
  <path d="M-34 500V-34H1034V500H1000V22Q1000 0 978 0H22Q0 0 0 22V500z" fill="#82736c"/><path d="M-34-34H1034" stroke="#a99588" stroke-width="7"/><path d="M0 22Q0 2 22 2H978Q1000 2 1000 22" fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="8"/>
  <text x="519" y="-92" text-anchor="middle" font-family="system-ui, 'Segoe UI', sans-serif" font-weight="900" font-size="112" letter-spacing="38" fill="#d9c7a4" opacity="0.55">GARAGE</text>
  <circle cx="500" cy="-420" r="72" fill="#1a1524" stroke="#82736c" stroke-width="16"/><path d="M500-492v144M428-420h144" stroke="#82736c" stroke-width="10"/>
  <g transform="translate(1180 60)"><rect width="110" height="110" rx="14" fill="#234a78" stroke="#dfe7f0" stroke-width="7"/><text x="55" y="84" text-anchor="middle" font-family="system-ui, 'Segoe UI', sans-serif" font-weight="800" font-size="80" fill="#fff">2</text></g>
  <g transform="translate(-340 70)"><rect width="200" height="170" fill="#15111d" stroke="#82736c" stroke-width="12"/><path d="M-16 40 216 10v42L-16 82zM-16 120l232-22v42l-232 22z" fill="#6e5440"/></g>
  <path d="M1392-210V480q0 26 40 26" stroke="#6b6270" stroke-width="22" fill="none"/>
  <g transform="translate(1130 330)"><rect y="20" width="130" height="180" rx="10" fill="#32493f"/><rect x="-10" width="150" height="28" rx="8" fill="#41604f"/><path d="M32 50v130M65 50v130M98 50v130" stroke="#22352d" stroke-width="7"/></g>
  <g fill="none" stroke="#17151b" stroke-width="30"><ellipse cx="-260" cy="476" rx="92" ry="24"/><ellipse cx="-260" cy="432" rx="92" ry="24"/><ellipse cx="-248" cy="388" rx="92" ry="24"/></g>
  <path d="M-70 506q-10-40-34-56M-70 506q0-50 8-74M-70 506q12-36 34-46M1086 506q-10-40-34-56M1086 506q0-50 8-74M1086 506q12-36 34-46M-430 506q-12-50-40-60M-430 506q4-54 18-76M1340 506q0-50 14-70" stroke="#3f5a41" stroke-width="8" stroke-linecap="round" fill="none"/></svg>`;

/* ---------- Vorbereitung ---------- */
// V3 nachbauen wie die Kopien im Rack (buildRackMini), voll bestückt
function buildFilmSwitch() {
  const model = SWITCH_MODELS.v3;
  const el = document.createElement('div');
  el.className = 'switch-wrapper';
  el.dataset.model = model.id;
  el.innerHTML = `<span class="switch" data-model="${model.id}">${switchEl.innerHTML}</span>`;
  el.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  el.querySelectorAll('.switch-heat-tint, .switch-shine, .rack-screws').forEach((node) => node.remove());
  el.querySelectorAll('.just-added').forEach((node) => node.classList.remove('just-added'));
  el.querySelector('.port-row').style.setProperty('--port-cols', String(model.ports));
  const slots = el.querySelectorAll('.port-slot');
  slots.forEach((slot, i) => {
    slot.hidden = i >= model.ports;
    slot.classList.add('active');
  });
  el.querySelector('.sfp-row').hidden = false;
  el.querySelectorAll('.sfp-slot').forEach((slot) => slot.classList.add('active'));
  if (!isV3Complete()) { // Vorschau aus dem Admin Panel
    el.querySelector('.switch-name').textContent = model.name;
    el.querySelector('.switch-model').textContent = model.description;
    el.querySelector('.switch-sticker').textContent = model.sticker;
    slots.forEach((slot, i) => {
      const caption = slot.querySelector('.port-name');
      if (caption) caption.textContent = String(i + 1);
    });
    const perPort = getPortSpeed() * (1 + getAutoBonus(model.ports));
    const values = [`${model.ports} / ${model.ports}`, formatRate(perPort), formatRate(perPort * model.ports)];
    el.querySelectorAll('.display-value').forEach((value, i) => { value.textContent = values[i]; });
  }
  return el;
}

// Vor dem Verkauf aufrufen: danach sind Ports und Switch weg
function prepareMoveFilm() {
  const rect = wrapperEl.getBoundingClientRect();
  return {
    switchEl: buildFilmSwitch(),
    from: getSwitchModel() === SWITCH_MODELS.v3 && rect.width ? rect : null,
    stats: [
      [formatBits(state.stats.totalEarned), 'verdient'],
      [state.stats.clicks.toLocaleString('de-DE'), state.stats.clicks === 1 ? 'Klick' : 'Klicks'],
      [formatFilmTime(state.stats.playTime), 'gemeinsame Zeit'],
    ],
  };
}

function formatFilmTime(seconds) {
  const minutes = Math.max(1, Math.floor(seconds / 60));
  const h = Math.floor(minutes / 60);
  return h ? `${h.toLocaleString('de-DE')} h ${minutes % 60} min` : `${minutes} min`;
}

// Platz der echten Garage auf der Seite (in der Vorschau notfalls berechnet)
function getFilmGarageRect() {
  const rect = garageEl.querySelector('.garage-frame').getBoundingClientRect();
  if (rect.width > 100) return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
  const w = Math.max(300, Math.min(1240, window.innerWidth - 120, (window.innerHeight - 280) * 2));
  return { x: (window.innerWidth - w) / 2, y: (window.innerHeight - w / 2) / 2, w, h: w / 2 };
}

// Kopie der Garage (ohne Rack) oder des Kellers (mit Rack); Verläufe bekommen
// eigene Namen, damit sie auch gezeichnet werden, wenn die echte Szene gerade
// ausgeblendet ist
function buildFilmGarage(site = 'garage') {
  const el = document.createElement('div');
  el.className = 'garage is-opening';
  const frame = garageEl.querySelector('.garage-frame').cloneNode(true);
  frame.querySelectorAll(`${site === 'garage' ? '#rack, ' : ''}.garage-cat-track, .garage-gain`).forEach((node) => node.remove());
  el.innerHTML = frame.outerHTML.replace(/id="g-/g, 'id="film-g-').replace(/url\((&quot;|"|')?#g-/g, 'url($1#film-g-');
  if (site !== 'garage') el.classList.add('has-rack');
  dressSite(el, site);
  return el;
}

function updateFilmScale() {
  if (!film.el) return;
  const x = window.innerWidth / 1600;
  const y = window.innerHeight / 900;
  film.el.style.setProperty('--k', Math.min(x, y).toFixed(4));
  film.el.style.setProperty('--c', Math.min(Math.max(x, y), y * 1.2).toFixed(4)); // sehr flache Fenster: sonst fehlt unten die Straße
  if (film.set) placeFilmSet();
}

function placeFilmSet() {
  const rect = getFilmGarageRect();
  film.rect = rect;
  Object.assign(film.set.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
}

// Kamera vor der Garage: Tor in der Bildmitte, scale 1 = Größe im Spiel
function filmCamera(scale, lift = 0) {
  const { x, y, w, h } = film.rect;
  return `translate(${(window.innerWidth / 2 - x - w / 2).toFixed(1)}px, ${(window.innerHeight * (0.5 + lift) - y - h / 2).toFixed(1)}px) scale(${scale.toFixed(4)})`;
}

/* ---------- Ablauf ----------
 * Leinwand für einen Film aufspannen (auch umzug-keller.js). Gibt cover zurück:
 * aufrufen, sobald das Bild verdeckt ist.
 * onCovered: Bild ist verdeckt, das Spiel dahinter darf den Standort wechseln
 * done:      Film vorbei. Überspringen gibt es nicht: Umzüge sind große Momente */
function openFilm(label, { onCovered, done }) {
  const el = document.createElement('div');
  el.className = 'film';
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', label);
  document.body.append(el);
  let covered = false;
  const cover = () => {
    if (covered) return;
    covered = true;
    wrapperEl.style.visibility = '';
    el.style.backgroundColor = '#000'; // beim Wackeln der Kamera scheint das Spiel nicht durch
    onCovered();
  };
  const keys = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Tab' || /^F\d/.test(event.key)) return;
    const isGo = event.key === 'Enter' || event.key === ' ';
    event.preventDefault();
    event.stopImmediatePropagation();
    if (isGo && film.openDoor) film.openDoor(); // Tor öffnen; sonst schluckt der Film alle Tasten
  };
  window.addEventListener('keydown', keys, true);
  window.addEventListener('resize', updateFilmScale);
  Object.assign(film, {
    el,
    anims: [],
    set: null,
    openDoor: null,
    finish(fadeMs) {
      film.finish = () => {}; // nur einmal
      film.openDoor = null;
      clearTimeout(film.doorTimer);
      clearInterval(film.loop); // z. B. Rotor, solange der Dschungelfilm aufs Einhängen wartet
      film.anims.forEach((anim) => { anim.onfinish = null; });
      stopFilmSounds(Math.max(0.15, fadeMs / 1000));
      cover();
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('resize', updateFilmScale);
      el.style.pointerEvents = 'none';
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fadeMs, easing: 'ease', fill: 'forwards' });
      setTimeout(() => {
        el.remove();
        if (film.el === el) Object.assign(film, { el: null, anims: [], set: null });
      }, fadeMs);
      done();
    },
  });
  el.focus({ preventScroll: true });
  updateFilmScale();
  return cover;
}

// Titel am Ende: Buchstaben fallen einzeln herein
const filmTitleHtml = (title, sub) => `<div class="film-veil film-hide"></div>
      <div class="film-title"><h2 class="film-title-main" aria-label="${title}">${[...title].map((c) => `<i class="film-hide" aria-hidden="true">${c}</i>`).join('')}</h2><span class="film-title-line film-hide"></span><p class="film-title-sub film-hide">${sub}</p></div>`;

// Kinobalken kommen herein
function startFilmFrame(q) {
  filmAnim(q('.film-bar.is-top'), [{ transform: 'translateY(-100%)' }, { transform: 'none' }], 300, 1100, FILM_OUT);
  filmAnim(q('.film-bar.is-bottom'), [{ transform: 'translateY(100%)' }, { transform: 'none' }], 300, 1100, FILM_OUT);
}
const FILM_FRAME = `<div class="film-flash film-hide"></div>
    <span class="film-bar is-top"></span><span class="film-bar is-bottom"></span>
`;

function playMoveFilm(shot, hooks) {
  const cover = openFilm('Umzug in deine erste Garage', hooks);
  const { el } = film;
  if (reduceMotion.matches) {
    playFilmTitleCard(cover);
    return;
  }
  el.innerHTML = `
    <div class="film-scene" data-scene="room"><div class="film-fill film-room film-hide"></div><div class="film-stage">
      <span class="film-floor film-hide"></span><span class="film-cone film-hide"></span><span class="film-pool film-hide"></span><span class="film-shadow film-hide"></span>
      <p class="film-line film-thanks film-hide">Danke, <b>${SWITCH_MODELS.v3.name}</b>.</p>
      <div class="film-box-back">${FILM_BOX_BACK}</div>
      <div class="film-switch"><span class="film-aura film-hide"></span><span class="film-dark film-hide"></span></div>
      <div class="film-box">${FILM_BOX}</div>
      ${shot.stats.map(([value, label]) => `<p class="film-line film-stat film-hide"><b>${value}</b><span>${label}</span></p>`).join('')}
      <span class="film-rays film-hide"></span><div class="film-key film-hide">${FILM_KEY}</div>
      <p class="film-line film-owner film-hide"><b>Alte Garage</b>Der Schlüssel gehört jetzt dir.</p>
    </div></div>
    <div class="film-scene is-off" data-scene="drive"><div class="film-fill film-night"></div><div class="film-fill film-dawn film-hide"></div><div class="film-world">
      <svg class="film-stars" width="1600" height="500" viewBox="0 0 1600 500"></svg>
      <span class="film-sun film-hide"></span>
      <div class="film-far" style="left:-600px;top:500px">${filmSkyline(3200, 60, 250, '#262a55', '', 11, 1500)}</div>
      <div class="film-mid" style="left:-600px;top:400px">${filmSkyline(3600, 90, 350, '#12152e', '#ffd689', 29, 1500)}</div>
      <div class="film-near" style="left:-600px;top:350px">${filmRoadside(7600, 5)}</div>
      <span class="film-road"></span><span class="film-dashes"></span>
      <div class="film-truck"><span class="film-beam"></span>${FILM_TRUCK}</div>
      <p class="film-line film-motto film-hide">Zeit für etwas Eigenes.</p>
    </div></div>
    <div class="film-scene film-outside is-off" data-scene="garage"><div class="film-fill film-morning"></div>
      <div class="film-set"><div class="film-hole film-inside"></div><div class="film-hole film-door-hole"><div class="film-door"><span class="film-handle"></span></div></div>
        <div class="film-front">${FILM_FRONT}</div><span class="film-gap film-hide"></span><span class="film-spill film-hide"></span><span class="film-lights film-hide"></span></div>
      <div class="film-vignette"></div>
      <p class="film-prompt film-hide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l7-7 7 7M5 19l7-7 7 7"/></svg>Zieh das Tor hoch</p>
      ${filmTitleHtml('KAPITEL 2', 'Deine erste Basis')}
    </div>
    ${FILM_FRAME}`;

  const q = (selector) => el.querySelector(selector);
  const scene = (name) => q(`[data-scene="${name}"]`);
  q('.film-switch').insertBefore(shot.switchEl, q('.film-dark'));
  startFilmFrame(q);
  playFilmFarewell(q, shot);
  playFilmSale(q);
  // Filmmusik: beginnt leise, wird bis zur Ankunft immer lauter, blendet vor dem Tor aus
  filmFile(0, 'musikGarage', { bus: 'music', vol: 2, to: 0.3, fadeIn: 1.5, fadeOut: 3 }, 'musik');
  filmFileFade(1500, 'musik', 1, 26); // von 30 % auf voll in etwa 18 s
  filmAt(2000, cover);
  filmAt(13350, () => {
    scene('room').remove();
    scene('drive').classList.remove('is-off');
  });
  playFilmDrive(q);
  filmAt(20900, () => {
    scene('drive').remove();
    scene('garage').classList.remove('is-off');
    film.set = q('.film-set');
    placeFilmSet();
    q('.film-inside').append(buildFilmGarage());
    startFilmArrival(q);
  });
}

// "Bewegung reduzieren": nur der Titel, weich ein- und ausgeblendet
function playFilmTitleCard(cover, title = 'KAPITEL 2', sub = 'Deine erste Basis') {
  film.el.innerHTML = `<div class="film-scene film-room"></div><div class="film-title"><h2 class="film-title-main"><i>${title}</i></h2><span class="film-title-line"></span><p class="film-title-sub">${sub}</p></div>`;
  filmFade(film.el, 0, 1, 0, 400);
  filmTone(300, 'filmBoom');
  filmAt(450, cover);
  filmAt(3200, () => film.finish(500));
}

/* ---------- 1. Abschied (0 bis 7 s) ---------- */
function playFilmFarewell(q, shot) {
  const k = Number(film.el.style.getPropertyValue('--k'));
  ['.film-room', '.film-floor'].forEach((name) => filmFade(q(name), 0, 1, 0, 1100, 'ease-in-out'));
  // Der V3 startet genau dort, wo er im Spiel stand, und vertritt den echten
  if (shot.from) wrapperEl.style.visibility = 'hidden';
  const wrap = q('.film-switch');
  const rest = 'translate(-36px, -14px) scale(1.1)';
  const from = shot.from
    ? `translate(${((shot.from.left - window.innerWidth / 2) / k + 800 - 440).toFixed(1)}px, ${((shot.from.top - window.innerHeight / 2) / k + 450 - 290).toFixed(1)}px) scale(${(shot.from.width / 720 / k).toFixed(4)})`
    : 'translate(-36px, 40px) scale(1.1)';
  wrap.style.transform = from;
  filmAnim(wrap, [{ transform: from }, { transform: rest }], 150, 1900, FILM_EASE);
  ['.film-cone', '.film-pool', '.film-shadow'].forEach((name) => {
    filmAnim(q(name), [{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0.2, offset: 0.2 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], 1000, 900, 'linear');
  });
  filmFade(q('.film-aura'), 0, 1, 900, 1200);
  filmTone(1000, 'filmSpot');
  filmFile(1000, 'neon', { vol: 2.5, fadeIn: 0.05, dur: 12.2, fadeOut: 0.3 }); // Summen des Scheinwerfers
  shot.stats.forEach((_, i) => filmTone(2400 + i * 1350, 'filmStat'));
  const thanks = q('.film-thanks');
  filmAnim(thanks, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 1700, 900, FILM_OUT);
  filmFade(thanks, 1, 0, 6300, 500);
  film.el.querySelectorAll('.film-stat').forEach((el, i) => {
    filmAnim(el, [
      { opacity: 0, transform: 'translateY(34px) scale(0.94)', easing: FILM_OUT },
      { opacity: 1, transform: 'none', offset: 0.3 },
      { opacity: 1, transform: 'none', offset: 0.78 },
      { opacity: 0, transform: 'translateY(-22px)' },
    ], 2300 + i * 1350, 1450, 'linear');
  });
  // Lichter gehen Port für Port aus, zuletzt Anzeige und Power-LED
  const slots = [...wrap.querySelectorAll('.port-slot:not([hidden]), .sfp-slot')];
  filmTone(5000, 'filmPorts', slots.length);
  filmTone(6250, 'filmPowerOff');
  slots.forEach((slot, i) => {
    const at = 5000 + i * 46;
    slot.querySelectorAll('[class*="led"]:not(.led-caption)').forEach((led) => filmFade(led, 1, 0.06, at, 190));
    filmAnim(slot, [{ filter: 'brightness(1.6)' }, { filter: 'brightness(0.5)' }], at, 260);
  });
  filmAnim(wrap.querySelector('.switch-display'), [{ opacity: 1 }, { opacity: 0.2, offset: 0.3 }, { opacity: 0.8, offset: 0.5 }, { opacity: 0.05 }], 6250, 450, 'linear');
  filmFade(q('.film-aura'), 1, 0, 6100, 600);
  filmFade(q('.film-dark'), 0, 1, 6250, 600);
  filmFade(wrap.querySelector('.status-led'), 1, 0, 6750, 250);
  // Staub im Scheinwerfer
  const rnd = filmRandom(77);
  for (let i = 0; i < 26; i++) {
    const dust = document.createElement('span');
    dust.className = 'film-dust film-hide';
    dust.style.left = `${480 + rnd() * 640}px`;
    dust.style.top = `${80 + rnd() * 480}px`;
    q('.film-cone').after(dust);
    const drift = `translate(${(rnd() * 120 - 60).toFixed(0)}px, ${(40 + rnd() * 110).toFixed(0)}px)`;
    filmAnim(dust, [{ opacity: 0, transform: 'none' }, { opacity: 0.2 + rnd() * 0.7, offset: 0.3 }, { opacity: 0, transform: drift }], 1300 + rnd() * 3500, 4200 + rnd() * 2600, 'linear');
  }
}

/* ---------- 2. Verkauf (7 bis 13,4 s) ---------- */
function playFilmSale(q) {
  const boxes = [q('.film-box-back'), q('.film-box')];
  boxes.forEach((box) => filmAnim(box, [
    { transform: 'translateY(620px)', easing: FILM_OUT }, { transform: 'none', offset: 0.45 }, { transform: 'none', offset: 0.83, easing: 'ease-out' },
    { transform: 'translateY(14px)', offset: 0.9, easing: 'ease-in-out' }, { transform: 'none' },
  ], 7000, 1850, 'linear'));
  filmTone(7000, 'filmWhooshUp');
  filmFile(7640, 'karton', { vol: 0.5 });            // Karton setzt auf
  filmFile(8360, 'karton', { vol: 1, rate: 0.85 });  // der V3 plumpst hinein
  filmAnim(q('.film-switch'), [
    { transform: 'translate(-36px, -14px) scale(1.1)', easing: 'ease-out' },
    { transform: 'translate(0px, -70px) scale(1)', offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
    { transform: 'translate(0px, 190px) scale(1)' },
  ], 7150, 1400, 'linear');
  [q('.film-lid-l'), q('.film-lid-r')].forEach((lid, i) => {
    lid.style.transformOrigin = i ? '900px 0' : '0 0';
    lid.style.transform = 'scaleX(0)';
    filmAnim(lid, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 8700 + i * 130, 330, 'cubic-bezier(0.5, 0, 0.6, 1)');
    filmTone(8780 + i * 130, 'filmFlap');
  });
  const tape = q('.film-tape');
  tape.style.transformOrigin = '450px -46px';
  tape.style.transform = 'scaleY(0)';
  filmAnim(tape, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], 9230, 300, FILM_OUT);
  filmFile(9150, 'klebeband', { vol: 1.2 });
  const stamp = q('.film-stamp');
  stamp.style.transformOrigin = '450px 182px';
  stamp.style.opacity = 0;
  filmAnim(stamp, [{ opacity: 0, transform: 'rotate(-16deg) scale(3.4)' }, { opacity: 1, offset: 0.5 }, { opacity: 0.92, transform: 'rotate(-7deg) scale(1)' }], 9650, 210, 'cubic-bezier(0.7, 0, 1, 0.6)');
  // Der Schlag geht durch Karton und Kamera
  boxes.forEach((box) => filmAnim(box, [{ transform: 'none' }, { transform: 'translateY(16px) scale(1.012, 0.965)', offset: 0.2 }, { transform: 'translateY(-5px)', offset: 0.55 }, { transform: 'none' }], 9850, 380));
  shakeFilm(q('[data-scene="room"]'), 9850, 9);
  filmTone(9850, 'filmStamp');
  filmTone(10050, 'filmGems');
  filmTone(10450, 'filmWhooshDown');
  filmTone(11650, 'filmGemClicks');
  filmTone(11650, 'filmKey');
  filmTone(12750, 'filmFlash');
  [...boxes, q('.film-switch')].forEach((node, i) => filmAnim(node, i < 2
    ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(40px) scale(0.96)', opacity: 1, offset: 0.2 }, { transform: 'translateY(560px) scale(0.9)', opacity: 0 }]
    : [{ opacity: 0 }, { opacity: 0 }], 10450, 900, 'ease-in'));

  // Rubys schießen heraus und setzen sich zum Schlüssel zusammen
  const rnd = filmRandom(321);
  const key = q('.film-key');
  for (let i = 0; i < 64; i++) {
    const gem = document.createElement('div');
    gem.className = 'film-gem film-hide';
    gem.innerHTML = FILM_GEM;
    key.before(gem);
    const angle = -Math.PI * (0.04 + rnd() * 0.92);
    const reach = 230 + rnd() * 420;
    const x = Math.cos(angle) * reach * 1.25;
    const y = Math.sin(angle) * reach * 0.92 + 60;
    // Zielpunkte: Haus (Griff), Schaft und Bart des Schlüssels
    const t = rnd();
    let goal = [160 + (i % 2) * 48, -40 + t * 60];
    if (i < 34) goal = [[-250 + t * 95, -100 - t * 70], [-155 + t * 95, -170 + t * 70], [-250, -100 + t * 110], [-58, -100 + t * 110], [-250 + t * 190, 15]][i % 5];
    else if (i < 54) goal = [-45 + t * 270, -100];
    const spot = `translate(${goal[0].toFixed(0)}px, ${goal[1].toFixed(0)}px)`;
    filmAnim(gem, [
      { opacity: 0, transform: 'translate(0, 0) scale(0.2)', easing: FILM_OUT },
      { opacity: 1, offset: 0.06 },
      { opacity: 1, transform: `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) rotate(${(rnd() * 720 - 360).toFixed(0)}deg) scale(${(0.65 + rnd() * 0.8).toFixed(2)})`, offset: 0.52, easing: 'cubic-bezier(0.6, 0, 0.3, 1)' },
      { opacity: 1, transform: `${spot} rotate(0deg) scale(0.62)`, offset: 0.93 },
      { opacity: 0, transform: `${spot} rotate(0deg) scale(0.5)` },
    ], 10050 + rnd() * 260, 1750, 'linear');
  }
  filmAnim(key, [{ opacity: 0, transform: 'scale(0.86)', filter: 'brightness(4)' }, { opacity: 1, transform: 'scale(1.06)', filter: 'brightness(2)', offset: 0.35 }, { opacity: 1, transform: 'none', filter: 'brightness(1)' }], 11650, 700, 'ease-out');
  filmAnim(q('.film-rays'), [{ opacity: 0, transform: 'rotate(0deg) scale(0.7)' }, { opacity: 1, transform: 'rotate(12deg) scale(1)', offset: 0.3 }, { opacity: 1, transform: 'rotate(36deg) scale(1.1)' }], 11650, 1900, 'linear');
  const owner = q('.film-owner');
  filmAnim(owner, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], 11850, 700, FILM_OUT);
  // Der Schlüssel fliegt in die Kamera
  filmFade(owner, 1, 0, 12850, 250);
  filmAnim(key, [{ transform: 'none' }, { transform: 'scale(0.93) rotate(-5deg)', offset: 0.35, easing: 'cubic-bezier(0.7, 0, 1, 0.5)' }, { transform: 'scale(7) rotate(16deg)' }], 12750, 640, 'ease-out');
  filmAnim(q('.film-flash'), [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], 13150, 900, 'linear');
}

function shakeFilm(el, at, px) {
  filmAnim(el, [1, -0.8, 0.6, -0.4, 0.2, 0].map((f, i) => ({ transform: `translate(${(f * px * (i % 2 ? 1 : -0.6)).toFixed(1)}px, ${(f * px).toFixed(1)}px)` })), at, 380, 'linear');
}

/* ---------- 3. Fahrt (13,4 bis 20,9 s) ---------- */
function playFilmDrive(q) {
  const start = 13350;
  const dur = 7600;
  const rnd = filmRandom(9);
  q('.film-stars').innerHTML = Array.from({ length: 110 }, () => `<circle cx="${(rnd() * 1600).toFixed(0)}" cy="${(rnd() * 430).toFixed(0)}" r="${(0.6 + rnd() * 1.4).toFixed(1)}" fill="#fff" opacity="${(0.3 + rnd() * 0.7).toFixed(2)}"/>`).join('');
  const slide = (name, px) => filmAnim(q(name), [{ transform: 'none' }, { transform: `translateX(${-px}px)` }], start, dur, 'linear');
  // Ton: Stadt bei Nacht, der Pick-up zieht vorbei, mit dem Morgen kommen die Vögel
  filmTone(start, 'filmDrive');
  filmFile(start, 'stadt', { vol: 1.6, fadeIn: 0.8, fadeOut: 0.5 }, 'stadt');
  filmFileFade(start + 3800, 'stadt', 0, 3);
  filmFile(start + 2500, 'voegel', { vol: 2.5, fadeIn: 3, dur: 600 }, 'voegel');
  slide('.film-far', 260);
  slide('.film-mid', 1300);
  slide('.film-near', 5200);
  filmAnim(q('.film-dashes'), [{ transform: 'none' }, { transform: 'translateX(-200px)' }], start, 200, 'linear', { iterations: Math.ceil(dur / 200) });
  filmFade(q('.film-stars'), 1, 0, start + 1500, 2800);
  filmFade(q('.film-dawn'), 0, 1, start + 1300, 4800, 'ease-in-out');
  filmAnim(q('.film-sun'), [{ opacity: 0, transform: 'translateY(240px)' }, { opacity: 1, transform: 'translateY(0)' }], start + 2300, 5000, 'ease-out');
  film.el.querySelectorAll('.film-wheel').forEach((wheel) => filmAnim(wheel, [{ transform: 'none' }, { transform: 'rotate(360deg)' }], start, 420, 'linear', { iterations: Math.ceil(dur / 420) }));
  filmAnim(q('.film-truck'), [
    { transform: 'translateX(-1500px)', easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }, { transform: 'translateX(-40px)', offset: 0.36, easing: 'ease-in-out' },
    { transform: 'translateX(40px)', offset: 0.76, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' }, { transform: 'translateX(1700px)' },
  ], start, dur, 'linear');
  filmAnim(q('.film-truck-body'), [{ transform: 'none' }, { transform: 'translateY(-4px) rotate(-0.3deg)', offset: 0.3 }, { transform: 'translateY(1px)', offset: 0.6 }, { transform: 'none' }], start, 620, 'ease-in-out', { iterations: Math.ceil(dur / 620) });
  const motto = q('.film-motto');
  filmAnim(motto, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], start + 2100, 1100, FILM_OUT);
  filmFade(motto, 1, 0, start + 5600, 800);
  const black = (opacity, offset) => ({ opacity, offset, background: '#000' });
  filmAnim(q('.film-flash'), [black(0, 0), black(1, 0.48), black(1, 0.6), black(0, 1)], start + dur - 550, 1000, 'linear');
}

/* ---------- 4. Ankunft, 5. Tor ---------- */
function startFilmArrival(q) {
  const near = (window.innerHeight * 0.43) / film.rect.h;
  film.near = near;
  film.set.style.transform = filmCamera(near * 0.84, 0.04);
  filmAnim(film.set, [{ transform: filmCamera(near * 0.84, 0.04) }, { transform: filmCamera(near) }], 0, 4200, 'cubic-bezier(0.3, 0, 0.2, 1)');
  // Scheinwerfer schwenken von links aufs Tor, dann geht der Motor aus
  filmAnim(q('.film-lights'), [
    { opacity: 0, transform: 'translateX(-70%)', easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' }, { opacity: 1, transform: 'none', offset: 0.62 },
    { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0.35, transform: 'none', offset: 0.88 }, { opacity: 0.8, transform: 'none', offset: 0.91 }, { opacity: 0.45, transform: 'none' },
  ], 300, 3000, 'linear');
  filmTone(1450, 'filmEngineOff'); // stottert bei 2,85 s, wenn die Scheinwerfer flackern
  filmTone(2950, 'filmFlicker');
  filmAt(3500, () => askForDoor(q));
}

function askForDoor(q) {
  const door = q('.film-door');
  const prompt = q('.film-prompt');
  const gap = q('.film-gap');
  const spill = q('.film-spill');
  const view = { p: 0, from: 0, startY: 0, held: false, moved: 0, loose: false, open: false, roll: null, rollAt: 0, rollP: 0, rollTimer: 0 };
  const up = (p) => `translateY(${(-p * 101).toFixed(2)}%)`;
  const setDoor = (p) => {
    view.p = p;
    door.style.transform = up(p);
    gap.style.opacity = Math.min(1, p * 9) * (1 - p);
    gap.style.transform = `translateY(${(-p * 400).toFixed(0)}%)`;
    spill.style.opacity = Math.min(0.75, p * 1.2);
  };
  const wait = () => {
    clearTimeout(film.doorTimer);
    film.doorTimer = setTimeout(open, FILM_DOOR_WAIT);
  };
  // Beim Ziehen rollt das Tor hörbar, lauter je schneller; steht die Hand still, verstummt es
  const rollSound = () => {
    const now = performance.now();
    const speed = Math.abs(view.p - view.rollP) / Math.max(0.016, (now - view.rollAt) / 1000);
    view.rollP = view.p;
    view.rollAt = now;
    if (!view.roll || view.roll.done || view.roll.ending) view.roll = playFilmFile('torRollt', { vol: 0.9, fadeIn: 0.08, fadeOut: 0.2 });
    fadeFilmFile(view.roll, Math.min(1, 0.25 + speed * 0.9), 0.08);
    clearTimeout(view.rollTimer);
    view.rollTimer = setTimeout(() => fadeFilmFile(view.roll, 0, 0.15), 90);
  };
  const stopRoll = () => {
    clearTimeout(view.rollTimer);
    fadeFilmFile(view.roll, 0, 0.12);
  };
  const rattle = (px) => {
    shakeFilm(q('[data-scene="garage"]'), 0, px);
    dropFilmDust();
  };
  function open() {
    if (view.open || !film.openDoor) return;
    view.open = true;
    film.openDoor = null;
    clearTimeout(film.doorTimer);
    door.classList.remove('is-held');
    film.el.classList.remove('is-asking');
    filmFade(prompt, 1, 0, 0, 250);
    rattle(5);
    stopRoll();
    const p = view.p;
    // Ganz zu: erst klemmt es kurz, dann rollt es hoch
    const stuck = p < 0.1;
    const dur = stuck ? 2100 : 1250;
    if (stuck) playFilmFile('torKlemmt', { vol: 0.6 });
    filmFile(stuck ? 450 : 0, 'torAuf', { vol: 1.1, rate: 1.2, dur: (stuck ? dur - 450 : dur) / 1000, fadeOut: 0.25 });
    const roll = filmAnim(door, stuck
      ? [{ transform: up(p) }, { transform: up(0.07), offset: 0.14 }, { transform: up(0.045), offset: 0.26, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' }, { transform: up(1) }]
      : [{ transform: up(p), easing: 'cubic-bezier(0.3, 0.2, 0.2, 1)' }, { transform: up(1) }], 0, dur, 'linear');
    filmFade(gap, gap.style.opacity || 0, 0, 0, dur * 0.4);
    filmFade(spill, spill.style.opacity || 0, 1, dur * 0.25, dur * 0.6);
    filmFile(dur - 400, 'torAnschlag', { vol: 1 }); // Schlag bei 0,4 s = oben
    roll.onfinish = () => {
      rattle(7);
      playFilmFinale(q);
    };
  }
  door.addEventListener('pointerdown', (event) => {
    if (view.open || event.button) return;
    Object.assign(view, { held: true, startY: event.clientY, from: view.p, moved: 0 });
    door.setPointerCapture(event.pointerId);
    door.classList.add('is-held');
    clearTimeout(film.doorTimer);
  });
  door.addEventListener('pointermove', (event) => {
    if (!view.held || view.open) return;
    const dy = view.startY - event.clientY;
    view.moved = Math.max(view.moved, Math.abs(dy));
    const pull = view.from + dy / (film.rect.h * film.near);
    // Die ersten Zentimeter klemmt das Tor, dann gibt es ruckartig nach
    if (!view.loose && pull > 0.13) {
      view.loose = true;
      rattle(5);
      playFilmFile('torKlemmt', { vol: 0.45 });
    }
    setDoor(Math.min(0.98, Math.max(0, view.loose ? pull : pull * 0.3)));
    if (view.loose) rollSound();
  });
  const release = () => {
    if (!view.held) return;
    view.held = false;
    door.classList.remove('is-held');
    stopRoll();
    if (view.open) return;
    if (view.moved < 6 || view.p >= FILM_DOOR_HOLD) {
      open();
      return;
    }
    // zu früh losgelassen: es fällt wieder zu
    const from = view.p;
    setDoor(0);
    view.loose = false;
    if (from > 0.02) {
      const fallMs = 300 + from * 500;
      const fall = door.animate([{ transform: up(from), easing: 'ease-in' }, { transform: 'none', offset: 0.6, easing: 'ease-out' }, { transform: up(0.025), offset: 0.8, easing: 'ease-in' }, { transform: 'none' }], { duration: fallMs });
      // unten knallt es (Schlag der Aufnahme bei 0,2 s)
      setTimeout(() => { if (film.openDoor) playFilmFile('torKnall', { vol: 0.35 + from * 0.8 }); }, Math.max(0, fallMs * 0.6 - 200));
      fall.onfinish = () => { if (film.openDoor) rattle(4); };
    }
    wait();
  };
  door.addEventListener('pointerup', release);
  door.addEventListener('pointercancel', release);
  film.openDoor = open;
  film.el.classList.add('is-asking');
  filmFade(prompt, 0, 1, 0, 500);
  wait();
}

// Staub und Putz rieseln von der Torkante
function dropFilmDust() {
  for (let i = 0; i < 22; i++) {
    const crumb = document.createElement('span');
    crumb.className = 'film-crumb';
    crumb.style.left = `${Math.random() * 99}%`;
    film.set.append(crumb);
    const size = (0.4 + Math.random() * 1.1).toFixed(2);
    crumb.animate([
      { opacity: 0.9, transform: `scale(${size})` },
      { opacity: 0, transform: `translate(${(Math.random() * 60 - 30).toFixed(0)}px, ${(film.rect.h * (0.35 + Math.random() * 0.6)).toFixed(0)}px) scale(${size})` },
    ], { duration: 700 + Math.random() * 900, delay: Math.random() * 160, easing: 'cubic-bezier(0.4, 0, 0.9, 0.7)', fill: 'both' }).onfinish = () => crumb.remove();
  }
}

/* ---------- 6. Hinein, Titel, zurück ins Spiel (ab dem offenen Tor) ---------- */
function playFilmFinale(q) {
  const { rect, near } = film;
  const fill = Math.max(window.innerWidth / rect.w, window.innerHeight / rect.h) * 1.08;
  const garage = q('.film-inside .garage');
  garage.classList.remove('is-opening');
  garage.classList.add('is-light-on'); // Lampe flackert an
  filmTone(0, 'filmFlicker');
  filmTone(220, 'filmFlicker');
  filmFile(0, 'neon', { vol: 3, fadeIn: 0.1, dur: 3.4, fadeOut: 0.5 });
  filmFileFade(650, 'voegel', 0, 1.6);
  filmTone(650, 'filmWhooshIn');
  filmAnim(film.set, [{ transform: filmCamera(near) }, { transform: filmCamera(fill) }], 650, 2500, 'cubic-bezier(0.7, 0, 0.25, 1)');
  filmFade(q('.film-lights'), 0.45, 0, 700, 900);
  filmFade(q('.film-spill'), 1, 0, 1500, 900);
  filmAt(3250, () => { // Tor und Fassade sind aus dem Bild
    [q('.film-front'), q('.film-door-hole'), q('.film-spill'), q('.film-morning'), q('.film-vignette')].forEach((node) => node.remove());
    garage.classList.remove('is-light-on');
    film.set.classList.add('is-inside');
    film.el.style.backgroundColor = '';
  });
  landFilm(q, fill, 3150);
}

// Titel und Landung: Kamera setzt sich von "fill" genau auf die Szene im Spiel
function landFilm(q, fill, start) {
  const t = (ms) => start - 3150 + ms;
  filmFade(q('.film-veil'), 0, 1, t(2700), 700);
  film.el.querySelectorAll('.film-title-main i').forEach((letter, i) => {
    if (letter.textContent.trim()) filmTone(t(3440) + i * 75, 'filmLetter'); // landet nach etwa 290 ms
    filmAnim(letter, [{ opacity: 0, transform: 'scale(2.6)', filter: 'blur(14px)' }, { opacity: 1, transform: 'scale(0.97)', filter: 'blur(0px)', offset: 0.7 }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], t(3150) + i * 75, 480, 'cubic-bezier(0.6, 0, 0.3, 1)');
  });
  shakeFilm(q('.film-title'), t(3950), 6);
  filmTone(t(3950), 'filmBoom');
  filmTone(t(4100), 'filmShimmer');
  filmTone(t(6700), 'filmLand');
  filmAnim(q('.film-title-line'), [{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'none' }], t(4100), 900, FILM_OUT);
  filmAnim(q('.film-title-sub'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], t(4350), 900, FILM_OUT);
  filmAnim(q('.film-title'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.06)' }], t(6500), 800, 'ease-in');
  filmFade(q('.film-veil'), 1, 0, t(6600), 1000);
  // Kamera setzt sich genau auf die Garage im Spiel, der Rest wird durchsichtig
  filmAnim(film.set, [{ transform: filmCamera(fill) }, { transform: 'none' }], t(6700), 1900, FILM_EASE);
  filmAnim(q('.film-outside'), [{ backgroundColor: '#15131c' }, { backgroundColor: 'rgba(21, 19, 28, 0)' }], t(7000), 1400, 'ease-in-out');
  filmAnim(q('.film-bar.is-top'), [{ transform: 'none' }, { transform: 'translateY(-100%)' }], t(6900), 1000, FILM_EASE);
  filmAnim(q('.film-bar.is-bottom'), [{ transform: 'none' }, { transform: 'translateY(100%)' }], t(6900), 1000, FILM_EASE);
  filmAt(t(7500), () => q('.film-inside').classList.add('is-game'));
  filmAt(t(8650), () => film.finish(350));
}
