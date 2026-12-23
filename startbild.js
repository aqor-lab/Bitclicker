/* =========================================================
 * Startbildschirm (geladen vor script.js, gestartet aus init)
 *
 * Erscheint bei jedem echten Laden der Seite, nicht nach einem Sprung im
 * Admin Panel. Hinter ihm liegt das echte Spiel, abgedunkelt und unscharf.
 * Oben das Logo, links ein Server-Rack, rechts die Knöpfe (sofort da):
 * "Weiterspielen" (darunter Standort, Bits/s, zuletzt gespielt), "Neues
 * Spiel" (Sicherheitsabfrage, löscht den Spielstand, dann das Geschenk) und
 * "Einstellungen" (Ton & Musik, Anzeige: die Fenster aus dem Menü). Ohne
 * Spielstand heißt der erste Knopf "Spiel starten".
 * Die erste Eingabe irgendwo gibt dem Browser die Erlaubnis für Ton: Das
 * Laufwerk fährt hoch (Sounds/startup_screen.mp3, leise, blendet nach
 * STARTUP_DRIVE_S aus), die Einschübe gehen von unten nach oben an, die Musik
 * setzt ein. Das Rack atmet, hüpft beim Klick wie Wackelpudding (Bits sprühen)
 * und neigt sich zu den Knöpfen, wenn die Maus darüber ist.
 * Musik: Sounds/Space/atlasaudio-space-613336.mp3 (Regler "Musik", Schleife).
 * Die Spielmusik wartet so lange (musik.js, isMusicHeld über startupOpen).
 * ========================================================= */
const STARTUP_MUSIC = 'Sounds/Space/atlasaudio-space-613336.mp3';
const STARTUP_DRIVE = 'Sounds/startup_screen.mp3';
const STARTUP_DRIVE_VOL = 0.35; // Laufwerk: bewusst leise
const STARTUP_DRIVE_S = 7;      // danach blendet das Laufwerk über 2,5 s aus
let startupOpen = false;
const startup = { el: null, music: null, drive: null, timer: 0, musicLevel: 0, driveLevel: 0, musicTarget: 0, driveTarget: 0, driveEnd: 0, onKey: null };

// Laut- und Leiserblenden von Musik und Laufwerk (beide als Audio-Element)
function tickStartupSound() {
  const dt = 0.03;
  const allowed = soundCtx && soundSettings.on && !document.hidden;
  if (startup.drive && performance.now() > startup.driveEnd) startup.driveTarget = 0;
  const step = (level, target, secs) => level + Math.sign(target - level) * Math.min(Math.abs(target - level), dt / secs);
  startup.musicLevel = step(startup.musicLevel, startup.musicTarget, startup.musicTarget ? 1.5 : 0.8);
  startup.driveLevel = step(startup.driveLevel, startup.driveTarget, startup.driveTarget ? 0.05 : 2.5);
  if (startup.music) startup.music.volume = allowed ? Math.min(1, toGain(soundSettings.music) * 0.85 * startup.musicLevel) : 0;
  if (startup.drive) startup.drive.volume = allowed ? Math.min(1, toGain(soundSettings.fx) * STARTUP_DRIVE_VOL * startup.driveLevel) : 0;
  if (!startupOpen && startup.musicLevel <= 0 && startup.driveLevel <= 0) {
    [startup.music, startup.drive].forEach((audio) => audio && audio.pause());
    clearInterval(startup.timer);
    startup.timer = 0;
  }
}

function startupAudio(src, loop) {
  const audio = new Audio(src);
  audio.loop = loop;
  audio.volume = 0;
  audio.play().catch(() => {});
  return audio;
}

// "Zuletzt gespielt vor …" aus dem Zeitstempel des Spielstands
function formatStartupAgo(at) {
  if (!at) return '';
  const min = Math.floor((Date.now() - at) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.floor(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'vor 1 Tag' : `vor ${d} Tagen`;
}

// Server-Rack (Bühne 320 x 460): Gehäuse mit Deckel und Seite, oben ein
// Switch mit Ports, darunter vier Server mit Laufwerksschächten. Licht kommt
// von links oben (Kante rechts kühl beleuchtet). LEDs: .startup-led, jede mit
// eigenem Takt (--d, --o), gehen bei is-on von unten nach oben an (--i).
function startupRackSvg() {
  const rnd = (n) => ((Math.sin(n * 91.7) * 43758.5) % 1 + 1) % 1; // fester Zufall
  const led = (x, y, r, i, k, cls = '') => `<circle class="startup-led ${cls}" cx="${x}" cy="${y}" r="${r}" style="--i:${i};--d:${(1.4 + rnd(k) * 2.6).toFixed(2)}s;--o:${(-rnd(k + 7) * 3).toFixed(2)}s"/>`;
  let ports = '';
  for (let p = 0; p < 12; p++) {
    const x = 70 + p * 14;
    ports += `<rect x="${x}" y="84" width="10" height="9" rx="1.5" fill="#05090f" stroke="#26344d"/>${led(x + 5, 78, 1.6, 4, p + 1, 'is-port')}`;
  }
  let units = '';
  for (let u = 0; u < 4; u++) {
    const y = 128 + u * 72;
    const i = 3 - u; // unten zuerst an
    let bays = '';
    for (let b = 0; b < 4; b++) {
      const x = 76 + b * 30;
      bays += `<rect x="${x}" y="${y + 10}" width="24" height="44" rx="2.5" fill="url(#sr-bay)" stroke="#0a111d"/><rect x="${x + 4}" y="${y + 16}" width="16" height="2" rx="1" fill="#33435f"/>
        <rect x="${x + 4}" y="${y + 21}" width="16" height="2" rx="1" fill="#2a3850"/>${led(x + 12, y + 46, 1.7, i, u * 10 + b + 20, 'is-act')}`;
    }
    units += `<g class="startup-unit" style="--i:${i}">
      <rect x="52" y="${y}" width="216" height="64" rx="4" fill="url(#sr-unit)"/>
      <path d="M53 ${y + 1}H267" stroke="rgba(255,255,255,0.09)"/><rect x="52" y="${y}" width="216" height="64" rx="4" fill="none" stroke="#070c16"/>
      <rect x="58" y="${y + 8}" width="7" height="48" rx="2" fill="#0b1220"/><rect x="60" y="${y + 14}" width="3" height="36" rx="1.5" fill="#24324a"/>
      ${bays}
      <rect x="206" y="${y + 12}" width="50" height="10" rx="2" fill="#0b1220"/><rect x="209" y="${y + 15}" width="${18 + u * 6}" height="4" rx="1" fill="#1f2d44"/>
      ${led(214, y + 40, 3.6, i, u + 50, 'is-power')}${led(228, y + 40, 2.2, i, u + 60, 'is-act')}${led(240, y + 40, 2.2, i, u + 70, 'is-act')}</g>`;
  }
  let vents = '';
  for (let v = 0; v < 9; v++) vents += `<path d="M${92 + v * 18} 29l-9 6" stroke="#121c2e" stroke-width="3" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 320 460" width="320" height="460" aria-hidden="true"><defs>
      <linearGradient id="sr-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#25344f"/><stop offset="1" stop-color="#121b2c"/></linearGradient>
      <linearGradient id="sr-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0e1626"/><stop offset="1" stop-color="#070c16"/></linearGradient>
      <linearGradient id="sr-top" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#34466a"/><stop offset="1" stop-color="#22314c"/></linearGradient>
      <linearGradient id="sr-unit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e2b44"/><stop offset="1" stop-color="#131d31"/></linearGradient>
      <linearGradient id="sr-bay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141e31"/><stop offset="1" stop-color="#0c1424"/></linearGradient>
      <linearGradient id="sr-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dd3fc" stop-opacity="0.55"/><stop offset="0.6" stop-color="#22d3ee" stop-opacity="0.15"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient>
      <linearGradient id="sr-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.07"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.015"/><stop offset="0.46" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path d="M34 44 60 18H302L276 44Z" fill="url(#sr-top)"/>${vents}
    <path d="M276 44 302 18V420L276 446Z" fill="url(#sr-side)"/>
    <rect x="34" y="44" width="242" height="402" rx="6" fill="url(#sr-body)"/>
    <rect x="35" y="45" width="240" height="400" rx="5" fill="none" stroke="rgba(255,255,255,0.07)"/>
    <rect x="46" y="58" width="218" height="376" rx="4" fill="#060a13"/>
    <g class="startup-unit" style="--i:4"><rect x="52" y="64" width="216" height="52" rx="4" fill="url(#sr-unit)"/><rect x="52" y="64" width="216" height="52" rx="4" fill="none" stroke="#070c16"/>${ports}
      <rect x="244" y="74" width="16" height="30" rx="2" fill="#0b1220"/>${led(252, 82, 2.6, 4, 90, 'is-power')}</g>
    ${units}
    <path d="M46 58H264V434H46Z" fill="url(#sr-glass)"/>
    <path d="M275.5 48V440" stroke="url(#sr-rim)" stroke-width="2"/><path d="M60 19H301" stroke="rgba(125,211,252,0.35)" stroke-width="1.5"/>
    <rect x="48" y="444" width="34" height="10" rx="2" fill="#070c16"/><rect x="228" y="444" width="34" height="10" rx="2" fill="#070c16"/></svg>`;
}

const STARTUP_ARROW = '<svg class="startup-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';

// info: { hasGame, site, rate, savedAt }; actions: { onContinue, onNewGame, onFirstStart }
function openStartup(info, actions) {
  startupOpen = true;
  document.body.classList.add('startup-on');
  const el = document.createElement('div');
  el.className = 'startup';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Hauptmenü');
  const ago = formatStartupAgo(info.savedAt);
  const button = (act, title, sub, extra = '') => `<button class="startup-btn ${extra}" type="button" data-act="${act}">
      <span class="startup-btn-text"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${STARTUP_ARROW}</button>`;
  el.innerHTML = `
    <div class="startup-bg" aria-hidden="true"><span class="startup-light is-a"></span><span class="startup-light is-b"></span><span class="startup-floor"></span><span class="startup-scan"></span><span class="startup-vignette"></span></div>
    <div class="startup-stage">
      <div class="startup-left">
        <span class="startup-pool" aria-hidden="true"></span>
        <div class="startup-lean"><div class="startup-rack" role="button" tabindex="-1" aria-label="Server hochfahren">${startupRackSvg()}</div></div>
        <div class="startup-mirror" aria-hidden="true">${startupRackSvg()}</div>
        <p class="startup-hint">Klick auf den Server, um ihn hochzufahren</p>
      </div>
      <div class="startup-right">
        <p class="startup-eyebrow"><span></span>Server · Bits · Imperium</p>
        <h1 class="startup-logo"><span>BIT</span>CLICKER</h1>
        <p class="startup-tagline">Vom ersten Switch zum eigenen Rechenzentrum.</p>
        <div class="startup-menu">
          ${button(info.hasGame ? 'continue' : 'first', info.hasGame ? 'Weiterspielen' : 'Spiel starten', info.hasGame ? `${info.site} · ${info.rate}` : 'Dein erster Switch wartet', 'is-main')}
          ${info.hasGame ? button('ask', 'Neues Spiel', 'Von vorn beginnen') : ''}
          ${button('settings', 'Einstellungen', 'Ton, Musik und Anzeige', 'is-settings')}
          <div class="startup-sub" hidden>
            <button class="startup-chip" type="button" data-act="sound">Ton &amp; Musik</button>
            <button class="startup-chip" type="button" data-act="display">Anzeige</button></div>
        </div>
        <div class="startup-confirm" hidden>
          <p><b>Wirklich neu anfangen?</b>Dein Spielstand wird endgültig gelöscht.</p>
          <div class="startup-confirm-row">
            <button class="startup-btn is-danger" type="button" data-act="new"><span class="startup-btn-text"><b>Löschen und neu starten</b></span></button>
            <button class="startup-btn" type="button" data-act="cancel"><span class="startup-btn-text"><b>Abbrechen</b></span></button></div>
        </div>
      </div>
    </div>
    <footer class="startup-foot"><span class="startup-studio"><img src="Images/pablos_technology_320.png" alt="" width="22" height="22">Pablos Technology</span>
      <span>${ago ? `Zuletzt gespielt ${ago}` : ''}</span><span class="startup-keys"><kbd>Enter</kbd> ${info.hasGame ? 'Weiterspielen' : 'Starten'}</span></footer>`;
  document.body.append(el);
  startup.el = el;
  const rack = el.querySelector('.startup-rack');
  const lean = el.querySelector('.startup-lean');
  const pool = el.querySelector('.startup-pool');
  const menu = el.querySelector('.startup-menu');
  const confirmBox = el.querySelector('.startup-confirm');
  el.querySelector('.startup-btn.is-main').focus({ preventScroll: true });
  const hintTimer = setTimeout(() => el.classList.add('show-hint'), 4000);

  // Erste Eingabe irgendwo: Ton frei, Laufwerk fährt hoch, Einschübe gehen an, Musik
  let booted = false;
  const boot = () => {
    if (booted) return;
    booted = true;
    clearTimeout(hintTimer);
    el.classList.remove('show-hint');
    if (typeof music !== "undefined") music.hold = 0; // Spielmusik bleibt ganz still
    startSound(); // ton.js: Ton freigeben (die Spielmusik wartet, solange startupOpen)
    el.classList.add('is-on');
    startup.drive = startupAudio(STARTUP_DRIVE, false);
    startup.music = startupAudio(STARTUP_MUSIC, true);
    Object.assign(startup, { driveTarget: 1, musicTarget: 1, driveEnd: performance.now() + STARTUP_DRIVE_S * 1000 });
    if (!startup.timer) startup.timer = setInterval(tickStartupSound, 30);
  };

  // Rack: federt wie Gummi, Bits steigen auf
  const bounce = (big) => {
    if (reduceMotion.matches) return;
    const h = big ? 46 : 28;
    const dur = big ? 820 : 640;
    rack.getAnimations().forEach((anim) => anim.cancel());
    rack.animate([
      { transform: 'none' },
      { transform: 'scale(1.08, 0.9)', offset: 0.14 },
      { transform: `translateY(${-h}px) scale(0.95, 1.07)`, offset: 0.42 },
      { transform: `translateY(${-h * 0.6}px)`, offset: 0.56 },
      { transform: 'scale(1.06, 0.93)', offset: 0.74 },
      { transform: 'scale(0.98, 1.02)', offset: 0.88 },
      { transform: 'none' },
    ], { duration: dur, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' });
    pool.animate([{ opacity: 1 }, { opacity: 1.6, scale: '1.08 1', offset: 0.14 }, { opacity: 0.5, scale: '0.75', offset: 0.42 }, { opacity: 1.4, scale: '1.05 1', offset: 0.74 }, { opacity: 1 }], { duration: dur, easing: 'ease-out' });
    const box = rack.getBoundingClientRect();
    for (let i = 0; i < (big ? 16 : 9); i++) {
      const bit = document.createElement('span');
      bit.className = 'startup-bit';
      bit.textContent = Math.random() < 0.5 ? '0' : '1';
      bit.style.left = `${box.left + box.width * (0.15 + Math.random() * 0.7)}px`;
      bit.style.top = `${box.top + box.height * (0.1 + Math.random() * 0.3)}px`;
      el.append(bit);
      const dx = (Math.random() - 0.5) * 140;
      const dy = -90 - Math.random() * 150;
      bit.animate([
        { transform: 'translate(0, 0) scale(0.7)', opacity: 0 },
        { opacity: 0.9, offset: 0.2 },
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 0 },
      ], { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' }).onfinish = () => bit.remove();
    }
  };
  el.addEventListener('pointerdown', (event) => {
    if (event.button > 0) return;
    const first = !booted;
    boot();
    if (event.target.closest('.startup-rack')) bounce(first);
    else if (first) bounce(true);
  });

  // Über einem Knopf neigt sich das Rack ein wenig hinüber
  const right = el.querySelector('.startup-right');
  right.addEventListener('pointerover', (event) => {
    if (event.target.closest('.startup-btn, .startup-chip')) lean.classList.add('is-leaning');
  });
  right.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget || !event.relatedTarget.closest || !event.relatedTarget.closest('.startup-btn, .startup-chip')) lean.classList.remove('is-leaning');
  });

  // Tasten: Tab, Enter und Leertaste bedienen die Knöpfe hier; das Spiel
  // dahinter bekommt keine Taste. Die erste Taste gibt auch den Ton frei.
  // Ist ein Einstellungsfenster offen, gehören die Tasten ihm.
  startup.onKey = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || /^F\d/.test(event.key)) return;
    if (typeof openModalEl !== 'undefined' && openModalEl) return;
    event.stopImmediatePropagation();
    boot();
    if (!['Tab', 'Enter', ' '].includes(event.key)) event.preventDefault();
  };
  window.addEventListener('keydown', startup.onKey, true);

  const close = (then) => {
    startupOpen = false;
    clearTimeout(hintTimer);
    document.body.classList.remove('startup-on');
    window.removeEventListener('keydown', startup.onKey, true);
    Object.assign(startup, { musicTarget: 0, driveTarget: 0 });
    el.classList.add('is-leaving');
    setTimeout(() => {
      el.remove();
      startup.el = null;
    }, 700);
    then();
  };
  const showConfirm = (on) => {
    menu.hidden = on;
    confirmBox.hidden = !on;
    el.querySelector(on ? '[data-act="cancel"]' : '.startup-btn.is-main').focus({ preventScroll: true });
  };
  right.addEventListener('click', (event) => {
    const act = event.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'continue') close(actions.onContinue);
    else if (name === 'first') close(actions.onFirstStart);
    else if (name === 'new') close(actions.onNewGame);
    else if (name === 'ask') showConfirm(true);
    else if (name === 'cancel') showConfirm(false);
    else if (name === 'settings') {
      const sub = el.querySelector('.startup-sub');
      sub.hidden = !sub.hidden;
      act.classList.toggle('is-open', !sub.hidden);
    } else if (name === 'sound' || name === 'display') {
      openModal(document.getElementById(`${name}-modal`)); // script.js; liegt über dem Startbildschirm
    }
  });
}
