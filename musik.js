/* =========================================================
 * Hintergrundmusik (geladen nach ton.js, vor script.js)
 *
 *  - MUSIC_TRACKS: alle Titel aus Sounds/Musik, dazu eigene Musik je Standort
 *    (Feld site, Ordner MUSIC_SITE_DIRS, z. B. Keller). Dort läuft nur diese,
 *    beim Standortwechsel wird übergeblendet. Der Browser kann den Ordner
 *    nicht selbst durchsuchen, neue Dateien brauchen hier eine Zeile.
 *  - Zufällige Reihenfolge: Kein Titel kommt doppelt, bevor alle anderen
 *    einmal liefen (music.bag). Ausgeschlossene Titel überspringt sie.
 *  - Zwei Abspieler (decks) blenden über MUSIC_CROSS_S weich ineinander.
 *  - Große Animationen (Umzugsfilme, Stromausfall, Geschenk am Start) blenden
 *    die Musik aus und danach wieder ein (isMusicHeld, wird laufend geprüft).
 *  - Lautstärke: Regler "Musik" in Menü → Ton & Musik (soundSettings.music).
 *    Gespeichert (je Browser): Pause und ausgeschlossene Titel.
 * ========================================================= */
const MUSIC_DIR = 'Sounds/Musik/';
const MUSIC_SITE_DIRS = { cellar: 'Sounds/Keller/' }; // eigene Musik je Standort (Titel mit site)
const MUSIC_TRACKS = [
  { file: 'danyvin-inspiring-chill-travel-or-vlog-652961.mp3', title: 'Inspiring Chill Travel', artist: 'DanyVin' },
  { file: 'prettyjohn1-synthwave-646010.mp3', title: 'Synthwave', artist: 'prettyjohn1' },
  { file: 'sosin-background-music-650340.mp3', title: 'Background Music', artist: 'Sosin' },
  { file: 'sub_clair-background-638456.mp3', title: 'Background', artist: 'Sub Clair' },
  { file: 'sub_clair-chill-beats-641056.mp3', title: 'Chill Beats', artist: 'Sub Clair' },
  { file: 'sub_clair-chill-beats-instrumental-628039.mp3', title: 'Chill Beats Instrumental', artist: 'Sub Clair' },
  { file: 'sub_clair-chill-out-648898.mp3', title: 'Chill Out', artist: 'Sub Clair' },
  { file: 'sub_clair-chill-rampb-639134.mp3', title: 'Chill R&B', artist: 'Sub Clair' },
  { file: 'sub_clair-lofi-beats-instrumental-648333.mp3', title: 'Lofi Beats Instrumental', artist: 'Sub Clair' },
  { file: 'sub_clair-technology-641484.mp3', title: 'Technology', artist: 'Sub Clair' },
  { file: 'sub_clair-technology-646745.mp3', title: 'Technology II', artist: 'Sub Clair' },
  { file: 'the_mountain-80s-music-646810.mp3', title: '80s Music', artist: 'The Mountain' },
  { file: 'the_mountain-restaurant-645972.mp3', title: 'Restaurant', artist: 'The Mountain' },
  { file: 'the_mountain-space-discovery-179468.mp3', title: 'Space Discovery', artist: 'The Mountain' },
  { file: 'blesksound-urban-vlogs-637677.mp3', title: 'Urban Vlogs', artist: 'Blesksound' },
  { file: 'echoes_of_lumen-soul-591196.mp3', title: 'Soul', artist: 'Echoes of Lumen' },
  { file: 'studiokolomna-neosoul-632669.mp3', title: 'Neosoul', artist: 'StudioKolomna' },
  { file: 'sub_clair-rampb-623543.mp3', title: 'R&B', artist: 'Sub Clair' },
  { file: 'sub_clair-vlog-646934.mp3', title: 'Vlog', artist: 'Sub Clair' },
  { file: 'the_mountain-neo-soul-628399.mp3', title: 'Neo Soul', artist: 'The Mountain' },
  { file: 'alex-morgan-autumn-autumn-517098.mp3', title: 'Autumn', artist: 'Alex Morgan' },
  { file: 'alex-morgan-downtempo-chill-electronic-528322.mp3', title: 'Downtempo Chill Electronic', artist: 'Alex Morgan' },
  { file: 'alex-morgan-idm-glitch-experiment-537444.mp3', title: 'IDM Glitch Experiment', artist: 'Alex Morgan' },
  { file: 'atlasaudio-rnb-589994.mp3', title: 'RnB', artist: 'AtlasAudio' },
  { file: 'aurec-positive-affirmations-616476.mp3', title: 'Positive Affirmations', artist: 'Aurec' },
  { file: 'hitslab-technology-technology-music-634362.mp3', title: 'Technology Music', artist: 'HitsLab' },
  { file: 'the_mountain-fashion-562619.mp3', title: 'Fashion', artist: 'The Mountain' },
  { file: 'the_mountain-instrumental-522466.mp3', title: 'Instrumental', artist: 'The Mountain' },
  { file: 'the_mountain-rap-instrumental-593061.mp3', title: 'Rap Instrumental', artist: 'The Mountain' },
  { file: 'viacheslavstarostin-abstract-technology-642005.mp3', title: 'Abstract Technology', artist: 'Viacheslav Starostin' },
  // Keller: eigene Musik (Ordner Sounds/Keller). Dort läuft nur diese, sonst nur die obere.
  // vol: gleicht die Lautheit an (gemessen RMS, Ziel um -13 dB wie die allgemeine Musik, höchstens ×2)
  { site: 'cellar', file: 'alexis_gaming_cam-sneaky-wanted-334602.mp3', title: 'Sneaky Wanted', artist: 'Alexis Gaming Cam', vol: 2 },
  { site: 'cellar', file: 'avisionfx-mountains-509188.mp3', title: 'Mountains', artist: 'AvisionFX', vol: 2 },
  { site: 'cellar', file: 'deepchurch-deep-church-dark-follows-345895.mp3', title: 'Dark Follows', artist: 'Deep Church', vol: 1.17 },
  { site: 'cellar', file: 'deltax-music-maui-rain-488844.mp3', title: 'Maui Rain', artist: 'DeltaX Music', vol: 0.97 },
  { site: 'cellar', file: 'giorgiovitte-lofi-soulful-chill-trap-476605.mp3', title: 'Lofi Soulful Chill Trap', artist: 'Giorgio Vitte', vol: 0.58 },
  { site: 'cellar', file: 'kulishov-sneaky-quirky-music-652145.mp3', title: 'Sneaky Quirky Music', artist: 'Kulishov', vol: 1.3 },
  { site: 'cellar', file: 'melodigne-quizz-lofi-185356.mp3', title: 'Quizz Lofi', artist: 'Melodigne', vol: 2 },
  { site: 'cellar', file: 'openmindaudio-relaxing-lo-fi-ambient-trap-intro-lowlight-echo-sub-tension-456781.mp3', title: 'Lowlight Echo', artist: 'OpenMindAudio', vol: 1.27 },
  { site: 'cellar', file: 'slimeyfox-midnight-high-score-487270.mp3', title: 'Midnight High Score', artist: 'SlimeyFox', vol: 1.23 },
  { site: 'cellar', file: 'tunetank-vlog-beat-background-349853.mp3', title: 'Vlog Beat Background', artist: 'Tunetank', vol: 0.56 },
  { site: 'cellar', file: 'watermello-abstract-abstract-music-488387.mp3', title: 'Abstract Music', artist: 'Watermello', vol: 0.66 },
];
const MUSIC_KEY = 'bitclicker-music-v1';
const MUSIC_CROSS_S = 3;   // Überblenden zwischen zwei Titeln
const MUSIC_HOLD_S = 1;    // Aus- und Einblenden bei großen Animationen
const MUSIC_TICK_MS = 50;

const music = {
  decks: [],         // [{ audio, level, target, speed }]
  current: null,     // Deck, das gerade führt
  index: -1,         // laufender Titel (MUSIC_TRACKS)
  bag: [],           // noch nicht gespielte Titel dieser Runde
  history: [],       // für "Zurück"
  paused: false,     // vom Spieler angehalten (gespeichert)
  off: [],           // ausgeschlossene Titel (Dateinamen, gespeichert)
  hold: 1,           // 1 = voll, 0 = für eine große Animation ausgeblendet
  started: false,    // erst nach der ersten Eingabe (Browser-Regel)
  failed: {},        // Dateien, die nicht laden
  timer: 0,
  listKey: null,
  site: '',          // Standort, dessen Musik gerade läuft (getMusicSite)
};
let blackoutRunning = false; // Stromausfall in der Garage (script.js playBlackout)

const isMusicHeld = () => (typeof garageMove !== 'undefined' && garageMove.running)
  || (typeof introRunning !== 'undefined' && introRunning) || blackoutRunning
  || (typeof startupOpen !== 'undefined' && startupOpen); // Startbildschirm (startbild.js) hat eigene Musik
const isMusicAudible = () => soundSettings.on && soundSettings.music > 0 && !music.paused && !document.hidden;
// Standort mit eigener Musik (z. B. Keller): dann nur dessen Titel, sonst nur die allgemeinen
const getMusicSite = () => {
  const site = typeof getSite === 'function' ? getSite() : '';
  return MUSIC_SITE_DIRS[site] ? site : '';
};
const isTrackHere = (i) => (MUSIC_TRACKS[i].site || '') === getMusicSite();
const getTrackSrc = (track) => (track.site ? MUSIC_SITE_DIRS[track.site] : MUSIC_DIR) + track.file;
const getPlayable = () => MUSIC_TRACKS.map((_, i) => i).filter((i) => isTrackHere(i) && !music.off.includes(MUSIC_TRACKS[i].file) && !music.failed[i]);

function loadMusicSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(MUSIC_KEY) || 'null') || {};
    music.paused = saved.paused === true;
    if (Array.isArray(saved.off)) music.off = saved.off.filter((file) => MUSIC_TRACKS.some((track) => track.file === file));
  } catch (error) {
    // Kaputte Einstellung: alles an
  }
}

function saveMusicSettings() {
  try {
    localStorage.setItem(MUSIC_KEY, JSON.stringify({ paused: music.paused, off: music.off }));
  } catch (error) {
    // gilt dann nur bis zum Neuladen
  }
}

function createDeck() {
  const audio = new Audio();
  audio.preload = 'auto';
  const deck = { audio, level: 0, target: 0, speed: 1 };
  audio.addEventListener('error', () => {
    if (deck !== music.current || music.index < 0) return;
    music.failed[music.index] = true; // fehlende Datei: still weiter zum nächsten Titel
    nextTrack(false);
  });
  // Zu Ende ohne Überblenden (z. B. Tab lag im Hintergrund): einfach weiter
  audio.addEventListener('ended', () => {
    if (deck === music.current) nextTrack(false);
  });
  return deck;
}

// Nächster Titel aus dem Beutel (neu gemischt, wenn er leer ist)
function drawTrack() {
  const playable = getPlayable();
  if (!playable.length) return -1;
  music.bag = music.bag.filter((i) => playable.includes(i));
  if (!music.bag.length) {
    music.bag = playable.slice();
    for (let i = music.bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [music.bag[i], music.bag[j]] = [music.bag[j], music.bag[i]];
    }
    // nicht derselbe Titel direkt noch einmal
    if (music.bag.length > 1 && music.bag[0] === music.index) music.bag.push(music.bag.shift());
  }
  return music.bag.shift();
}

// Titel starten: Der alte blendet aus, der neue ein (fade: false = sofort)
function playTrack(index, fade = true) {
  if (index < 0) return;
  if (music.index >= 0 && music.index !== index) music.history.push(music.index);
  if (music.history.length > 30) music.history.shift();
  music.bag = music.bag.filter((i) => i !== index);
  music.index = index;
  const old = music.current;
  const deck = music.decks.find((item) => item !== old);
  const secs = fade && old && old.level > 0 ? MUSIC_CROSS_S : 0.4;
  if (old) Object.assign(old, { target: 0, speed: 1 / secs });
  deck.audio.src = getTrackSrc(MUSIC_TRACKS[index]);
  deck.audio.currentTime = 0;
  Object.assign(deck, { level: 0, target: 1, speed: 1 / secs, vol: MUSIC_TRACKS[index].vol ?? 1 });
  music.current = deck;
  deck.audio.volume = 0; // nicht mit der alten Lautstärke anspielen, tickMusic blendet ein
  if (isMusicAudible() && music.hold > 0) deck.audio.play().catch(() => {});
  renderMusicPlayer(true);
}

function nextTrack(fade = true) {
  playTrack(drawTrack(), fade);
}

function prevTrack() {
  const playable = getPlayable();
  // nach ein paar Sekunden: denselben Titel von vorn, wie bei jedem Player
  if (music.current && music.current.audio.currentTime > 4) {
    music.current.audio.currentTime = 0;
    return;
  }
  let index = music.history.pop();
  while (index !== undefined && !playable.includes(index)) index = music.history.pop();
  if (index === undefined) return;
  const keep = music.index;
  playTrack(index);
  music.history.pop(); // playTrack hat den bisherigen Titel gemerkt: der gehört wieder nach vorn
  if (keep >= 0) music.bag.unshift(keep);
}

// Lautstärke je Deck: Regler × Überblenden × Ausblenden bei Animationen
function tickMusic() {
  const dt = MUSIC_TICK_MS / 1000;
  // Standort gewechselt (Umzug, Admin-Szene): weich zur Musik des neuen Orts
  if (music.started && music.site !== getMusicSite()) {
    music.site = getMusicSite();
    music.bag = [];
    music.history = [];
    const index = drawTrack();
    if (index >= 0) playTrack(index);
    else if (music.current) { music.current.target = 0; music.index = -1; renderMusicPlayer(true); } // hier alles ausgeschlossen: still
  }
  // Kapitelabschluss offen (kapitel.js): Musik tritt zurück, der Klangteppich übernimmt
  // WinkeKatze offen (ton.js): eigene Musik, die Spielmusik tritt ganz zurück
  const holdTarget = isMusicHeld() || isCatMusicOn() ? 0 : document.body.classList.contains('moment-on') ? 0.3 : 1;
  music.hold += Math.sign(holdTarget - music.hold) * Math.min(Math.abs(holdTarget - music.hold), dt / MUSIC_HOLD_S);
  const base = toGain(soundSettings.music);
  // ganz ausgeblendet (Hauptmenü, WinkeKatze, Kapitel): anhalten statt stumm weiterlaufen
  const audible = isMusicAudible() && !(holdTarget === 0 && music.hold <= 0);
  music.decks.forEach((deck) => {
    deck.level += Math.sign(deck.target - deck.level) * Math.min(Math.abs(deck.target - deck.level), dt * deck.speed);
    deck.audio.volume = Math.max(0, Math.min(1, base * deck.level * music.hold * (deck.vol ?? 1)));
    const playing = !deck.audio.paused;
    if (deck.level <= 0 && deck.target === 0 && playing) deck.audio.pause();
    else if (deck === music.current && audible && !playing && deck.audio.src) deck.audio.play().catch(() => {});
    else if (!audible && playing) deck.audio.pause();
  });
  // Kurz vor dem Ende: rechtzeitig zum nächsten Titel überblenden
  const cur = music.current;
  if (cur && audible && cur.audio.duration && cur.audio.duration - cur.audio.currentTime <= MUSIC_CROSS_S && cur.target === 1) nextTrack();
  renderMusicProgress();
}

// Mit der ersten Eingabe (aus startSound): Decks anlegen, ersten Titel ziehen
function startMusic() {
  if (music.started) return;
  music.started = true;
  music.decks = [createDeck(), createDeck()];
  music.site = getMusicSite();
  music.timer = setInterval(tickMusic, MUSIC_TICK_MS);
  nextTrack(false);
}

/* ----- Player im Fenster "Ton & Musik" ----- */
const formatMusicTime = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

function renderMusicProgress() {
  const fill = document.getElementById('music-fill');
  if (!fill || document.getElementById('sound-modal').inert) return;
  const audio = music.current && music.current.audio;
  const time = audio ? audio.currentTime : 0;
  const dur = audio && audio.duration ? audio.duration : 0;
  fill.style.transform = `scaleX(${dur ? Math.min(1, time / dur) : 0})`;
  document.getElementById('music-time').textContent = `${formatMusicTime(time)} / ${formatMusicTime(dur)}`;
}

function renderMusicPlayer(force = false) {
  const track = MUSIC_TRACKS[music.index];
  const key = JSON.stringify([music.index, music.paused, music.off, soundSettings.on, music.started, getMusicSite()]);
  if (!force && key === music.listKey) return;
  music.listKey = key;
  document.getElementById('music-title').textContent = track ? track.title : 'Noch still';
  document.getElementById('music-artist').textContent = track ? track.artist : (music.started ? 'Alle Titel sind ausgeschlossen.' : 'Startet mit deinem ersten Klick.');
  const play = document.getElementById('music-play');
  play.classList.toggle('is-paused', music.paused);
  play.setAttribute('aria-label', music.paused ? 'Abspielen' : 'Pause');
  document.getElementById('music-player').classList.toggle('is-off', !soundSettings.on);
  document.getElementById('music-list').innerHTML = MUSIC_TRACKS.map((item, i) => {
    if (!isTrackHere(i)) return ''; // nur die Titel dieses Standorts
    const off = music.off.includes(item.file);
    return `<li class="${[i === music.index ? 'is-current' : '', off ? 'is-off' : ''].filter(Boolean).join(' ')}">
        <button type="button" class="music-pick" data-music="${i}" aria-label="${item.title} abspielen"${i === music.index ? ' aria-current="true"' : ''}>
          <span class="music-eq" aria-hidden="true"><i></i><i></i><i></i></span><b>${item.title}</b><small>${item.artist}</small></button>
        <input class="admin-switch" type="checkbox" role="switch" data-music-on="${i}"${off ? '' : ' checked'} aria-label="${item.title} in der Zufallswiedergabe">
      </li>`;
  }).join('');
  renderMusicProgress();
}

function setMusicPaused(paused) {
  music.paused = paused;
  saveMusicSettings();
  if (!paused && music.index < 0 && music.started) nextTrack(false);
  renderMusicPlayer(true);
}

function initMusic() {
  loadMusicSettings();
  renderMusicPlayer(true);
  document.getElementById('music-play').addEventListener('click', () => setMusicPaused(!music.paused));
  document.getElementById('music-next').addEventListener('click', () => {
    if (music.started) nextTrack();
  });
  document.getElementById('music-prev').addEventListener('click', () => {
    if (music.started) prevTrack();
  });
  document.getElementById('music-list').addEventListener('click', (event) => {
    const pick = event.target.closest('[data-music]');
    if (!pick || !music.started) return;
    const index = Number(pick.dataset.music);
    if (music.off.includes(MUSIC_TRACKS[index].file)) return; // ausgeschlossen: erst einschalten
    if (music.paused) music.paused = false;
    saveMusicSettings();
    if (index !== music.index) playTrack(index);
    renderMusicPlayer(true);
  });
  document.getElementById('music-list').addEventListener('change', (event) => {
    const box = event.target.closest('[data-music-on]');
    if (!box) return;
    const { file } = MUSIC_TRACKS[Number(box.dataset.musicOn)];
    music.off = box.checked ? music.off.filter((item) => item !== file) : [...music.off, file];
    saveMusicSettings();
    // Der laufende Titel wurde ausgeschlossen: weich zum nächsten
    if (!box.checked && MUSIC_TRACKS[music.index] && MUSIC_TRACKS[music.index].file === file && music.started) nextTrack();
    else if (box.checked && music.index < 0 && music.started) nextTrack(false);
    renderMusicPlayer(true);
  });
  // Fortschritt springen: Klick auf die Leiste
  document.getElementById('music-bar').addEventListener('click', (event) => {
    const audio = music.current && music.current.audio;
    if (!audio || !audio.duration) return;
    const r = event.currentTarget.getBoundingClientRect();
    audio.currentTime = Math.max(0, Math.min(audio.duration - MUSIC_CROSS_S - 0.5, ((event.clientX - r.left) / r.width) * audio.duration));
    renderMusicProgress();
  });
}
