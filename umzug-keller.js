/* =========================================================
 * Umzugsfilm in den Keller, gestartet von moveToCellar (script.js) und vom
 * Admin Panel ("Keller-Umzug abspielen", ändert den Spielstand nicht).
 *
 *  1. Straße:  Kamera fährt am Bürohaus herunter, das eigene Rack rollt heran
 *  2. Treppe:  Stufe für Stufe hinunter, mit Kunden dran
 *  3. Strom:   der Spieler legt den Starkstromhebel selbst um (sonst nach einer Weile)
 *  4. Titel:   Röhren flackern an, dann deckungsgleich ins Spiel
 *
 * Nutzt Leinwand, Zeitachse und Landung aus umzug.js (openFilm, filmAnim,
 * filmAt, landFilm). Der Spielstand ist schon vor dem Film gespeichert.
 * ========================================================= */
const CELLAR_TITLE = ['DER KELLER', 'Tiefer geht es nicht. Vorerst.'];
const CELLAR_RACK_W = 250;      // Breite des Racks auf der Sackkarre (Bühne 1600 x 900)
const CELLAR_STAIRS_AT = 7300;  // ms ab Filmbeginn
const CELLAR_HOP = 470;         // ms je Stufe
const CELLAR_STEPS = { n: 6, x: 130, y: 372, w: 205, h: 60 };
const CELLAR_LEVER_AT = CELLAR_STAIRS_AT + 5000;
const CELLAR_LEVER_WAIT = 7000; // ms ohne Eingabe, dann legt er sich von allein um

/* ---------- Bilder ---------- */
// Das eigene Rack auf der Sackkarre; Nullpunkt = Mitte der Ladekante am Boden
function buildCellarCart() {
  const cart = document.createElement('div');
  cart.className = 'keller-cart';
  const rack = rackEl.cloneNode(true);
  rack.hidden = false;
  rack.querySelectorAll('.rack-main-tag, .garage-gain').forEach((node) => node.remove());
  rack.style.width = `${CELLAR_RACK_W}px`;
  rack.style.setProperty('--rack-k', ((CELLAR_RACK_W * 0.936) / RACKY_DESIGN_W).toFixed(5)); // ohne die Schienen (2 x 3,2 %)
  cart.innerHTML = `<svg class="keller-cart-back" viewBox="-150 -380 300 400" width="300" height="400"><g fill="none" stroke="#e0395a" stroke-width="11" stroke-linecap="round"><path d="M-84 0V-330Q-84-366-46-366H46Q84-366 84-330V0"/><path d="M-84-120H84M-84-240H84"/></g><path d="M-40-366H40" stroke="#15181c" stroke-width="15" stroke-linecap="round"/></svg>
    <div class="keller-cart-load"></div>
    <svg class="keller-cart-front" viewBox="-150 -40 300 60" width="300" height="60"><path d="M-132-9H132" stroke="#b32743" stroke-width="10" stroke-linecap="round"/><path d="M-127-150H127" stroke="#f2b23a" stroke-width="7"/>
      ${[-104, 104].map((x) => `<g class="keller-wheel" style="transform-origin:${x}px -2px"><circle cx="${x}" cy="-2" r="20" fill="#14171b"/><circle cx="${x}" cy="-2" r="10" fill="#aab4be"/><path d="M${x}-12V8M${x - 10}-2H${x + 10}" stroke="#4a545e" stroke-width="4"/></g>`).join('')}</svg>`;
  cart.querySelector('.keller-cart-load').append(rack);
  return cart;
}

// Bürohaus: oben das teure Stockwerk, unten Eingang und Kellerabgang
function cellarTower() {
  const rnd = filmRandom(41);
  let panes = '';
  for (let y = -1180; y < 500; y += 104) {
    for (let x = 410; x < 1180; x += 86) {
      const r = rnd();
      panes += `<rect x="${x}" y="${y}" width="66" height="70" fill="${r > 0.8 ? '#ffd689' : r > 0.7 ? '#8fb7d8' : '#16233a'}" opacity="${r > 0.7 ? 0.85 : 1}"/>`;
      if (r > 0.94) panes += `<path d="M${x + 25} ${y + 70}v-22q0-9 8-9t8 9v22z" fill="#2b2233"/><circle cx="${x + 33}" cy="${y + 31}" r="7" fill="#2b2233"/>`;
    }
  }
  return `<svg width="1600" height="900" viewBox="0 0 1600 900"><defs>
      <linearGradient id="kf-tower" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#33435f"/><stop offset="0.5" stop-color="#26334b"/><stop offset="1" stop-color="#1a2438"/></linearGradient>
      <linearGradient id="kf-lobby" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9b8"/><stop offset="1" stop-color="#d99a44"/></linearGradient>
      <radialGradient id="kf-glow"><stop offset="0" stop-color="rgba(255,214,137,0.5)"/><stop offset="1" stop-color="rgba(255,214,137,0)"/></radialGradient></defs>
    <path d="M0 742V180h150v-60h120v622zM1330 742V60h110V-40h160V742z" fill="#111a2c"/>
    <path d="M380 742V-1400H1210V742z" fill="url(#kf-tower)"/><path d="M380-1400H1210" stroke="#5b7096" stroke-width="14"/><path d="M780-1400v-120M760-1480h40" stroke="#5b7096" stroke-width="7"/><circle cx="780" cy="-1524" r="9" fill="#ff4d5e"/>
    <rect x="410" y="-1350" width="770" height="130" fill="url(#kf-lobby)"/><path d="M602-1350v130M795-1350v130M988-1350v130" stroke="#26334b" stroke-width="8"/>
    <g fill="#3a2a30"><path d="M470-1220v-54q0-14 13-14t13 14v54z"/><circle cx="483" cy="-1300" r="11"/><path d="M660-1220v-30h80v30zM870-1220v-58q0-14 13-14t13 14v58z"/><circle cx="883" cy="-1304" r="11"/><path d="M1050-1250h90v8h-38v22h-14v-22h-38z"/><path d="M1095-1250c-26-4-30-40-22-58 18 8 26 32 22 58zM1096-1250c0-30 14-48 32-50 2 26-10 46-32 50z" fill="#3f7a4d"/></g>
    ${panes}
    <rect x="380" y="520" width="830" height="26" fill="#465a7d"/>
    <rect x="450" y="572" width="300" height="170" fill="url(#kf-lobby)"/><path d="M600 572v170M450 606h300" stroke="#26334b" stroke-width="9"/><circle cx="600" cy="680" r="240" fill="url(#kf-glow)"/>
    <text x="600" y="541" text-anchor="middle" class="keller-sign" font-size="21" letter-spacing="9" fill="#dfe9f7">BÜROHAUS</text>
    <rect x="900" y="552" width="260" height="230" fill="#05080e"/><path d="M900 742V552H1160V742" fill="none" stroke="#6c7f9c" stroke-width="10"/>
    <rect x="930" y="446" width="200" height="62" rx="8" fill="#e8b73a"/><rect x="937" y="453" width="186" height="48" rx="5" fill="none" stroke="#1d1605" stroke-width="3"/>
    <text x="1012" y="489" text-anchor="middle" class="keller-sign" font-size="31" fill="#1d1605">KELLER</text><path d="M1096 463v26M1085 479l11 12 11-12" stroke="#1d1605" stroke-width="5" fill="none"/></svg>`;
}

const CELLAR_PAVEMENT = '<svg width="1600" height="900" viewBox="0 0 1600 900"><path d="M-400 742H900V770H1160V742H2000V1500H-400z" fill="#1c2230"/><path d="M-400 744H900M1160 744H2000" stroke="#4d5a72" stroke-width="5"/><path d="M-400 800H2000M140 744l-60 56M420 744l-40 56M700 744l-18 56M1300 744l30 56M1520 744l50 56" stroke="#0f1420" stroke-width="4"/><path d="M1184 742V654H1330M1184 690H1330M1330 742V640" stroke="#8090aa" stroke-width="8" fill="none" stroke-linecap="round"/></svg>';

function cellarStairs() {
  const { n, x, y, w, h } = CELLAR_STEPS;
  let line = `M-600 ${y}H${x + w}`;
  for (let i = 1; i < n; i++) line += `V${y + i * h}H${x + (i + 1) * w}`;
  line += `V${y + n * h}H2400`;
  return `<svg width="1600" height="900" viewBox="0 0 1600 900"><defs>
      <pattern id="kf-brick" width="120" height="60" patternUnits="userSpaceOnUse"><rect width="120" height="60" fill="#1b2833"/><path d="M0 29H120M0 59H120M30 0V29M90 30V59" stroke="#0e171f" stroke-width="4"/></pattern>
      <linearGradient id="kf-day" x1="0" y1="0" x2="1" y2="0.5"><stop offset="0" stop-color="rgba(255,222,160,0.5)"/><stop offset="0.5" stop-color="rgba(255,222,160,0)"/></linearGradient></defs>
    <path d="M-600-400H2400V1400H-600z" fill="url(#kf-brick)"/>
    <path d="M-600 90 100 90 1500 500H2400" stroke="#3a5063" stroke-width="26" fill="none"/><path d="M-600 82 102 82 1502 492H2400" stroke="#7694a8" stroke-width="4" fill="none" opacity="0.6"/>
    <path d="${line}V1400H-600z" fill="#0f1820"/><path d="${line}" fill="none" stroke="#5b7385" stroke-width="7"/><path d="${line}" fill="none" stroke="#e8b73a" stroke-width="7" stroke-dasharray="26 26" opacity="0.35"/>
    <path d="M-600-400H2400V1400H-600z" fill="url(#kf-day)"/>
    <g transform="translate(1360 250)"><path d="M0 0h150v96H0z" fill="#e7edf2"/><text x="75" y="40" text-anchor="middle" class="keller-sign" font-size="22" fill="#23303b">KEIN</text><text x="75" y="70" text-anchor="middle" class="keller-sign" font-size="22" fill="#23303b">FAHRSTUHL</text></g></svg>`;
}

// Starkstromkasten; Hebel: Drehpunkt (260, 420), beweglich sind Arm und Griff
const CELLAR_POWER = `<svg width="520" height="680" viewBox="0 0 520 680"><defs>
    <linearGradient id="kf-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d8f9d"/><stop offset="0.5" stop-color="#566774"/><stop offset="1" stop-color="#36444f"/></linearGradient>
    <linearGradient id="kf-arm" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d9ba6"/><stop offset="0.5" stop-color="#e5edf3"/><stop offset="1" stop-color="#71808b"/></linearGradient></defs>
  <path d="M120 0V-400M260 0V-400M400 0V-400" stroke="#0a1016" stroke-width="30"/><path d="M112 0V-400M252 0V-400M392 0V-400" stroke="#e0651f" stroke-width="5" opacity="0.8"/>
  <rect width="520" height="680" rx="22" fill="url(#kf-steel)" stroke="#202b34" stroke-width="8"/><path d="M24 14H496" stroke="#c3d0da" stroke-width="5" opacity="0.6"/>
  <g fill="#2b3842"><circle cx="30" cy="32" r="9"/><circle cx="490" cy="32" r="9"/><circle cx="30" cy="648" r="9"/><circle cx="490" cy="648" r="9"/></g>
  <path d="M100 44 168 162H32z" fill="#fbbf24" stroke="#16110a" stroke-width="8" stroke-linejoin="round"/><path d="M106 72 78 116h20l-9 32 33-46h-20l10-30z" fill="#16110a"/>
  <text x="196" y="98" class="keller-sign" font-size="52" fill="#141c23">400 VOLT</text><text x="198" y="140" class="keller-sign" font-size="23" fill="#26323c">Nicht anlecken.</text>
  <g class="keller-leds">${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${110 + i * 60}" cy="208" r="13"/>`).join('')}</g>
  <rect x="170" y="246" width="180" height="348" rx="16" fill="#151d24" stroke="#26333d" stroke-width="5"/><path d="M260 270V570" stroke="#05080b" stroke-width="24" stroke-linecap="round"/>
  <text x="420" y="300" text-anchor="middle" class="keller-sign" font-size="32" fill="#16301f">EIN</text><text x="420" y="562" text-anchor="middle" class="keller-sign" font-size="32" fill="#3b1218">AUS</text>
  <g class="keller-arm"><rect x="244" y="290" width="32" height="130" rx="6" fill="url(#kf-arm)"/></g><circle cx="260" cy="420" r="30" fill="#8b9aa6" stroke="#222d36" stroke-width="6"/>
  <g class="keller-grip"><rect x="186" y="266" width="148" height="46" rx="23" fill="#d21f3c"/><path d="M206 280H314" stroke="#ff8a9b" stroke-width="7" stroke-linecap="round"/></g></svg>`;

/* ---------- Ablauf ---------- */
function playCellarFilm(hooks) {
  const cover = openFilm('Umzug in den Keller', hooks);
  const { el } = film;
  el.classList.add('is-cellar');
  if (reduceMotion.matches) {
    playFilmTitleCard(cover, ...CELLAR_TITLE);
    return;
  }
  el.innerHTML = `
    <div class="film-scene" data-scene="street"><div class="film-fill keller-night film-hide"></div>
      <div class="film-world keller-street film-hide"><div class="keller-pan">${cellarTower()}<div class="keller-slot"></div><div class="keller-pave">${CELLAR_PAVEMENT}</div></div></div>
      <div class="film-stage"><p class="film-line keller-line film-hide" data-line="top">20. Stock, Panoramablick<b>4.000.000 Rubys</b></p>
        <p class="film-line keller-line film-hide" data-line="low">Keller, Blick auf ein Rohr<b>${formatRubies(CELLAR_PRICE)}</b></p></div></div>
    <div class="film-scene is-off" data-scene="stairs"><div class="film-world keller-stairs">${cellarStairs()}<div class="keller-slot"></div></div><div class="film-vignette"></div>
      <div class="film-stage"><p class="film-line keller-careful film-hide">Vorsichtig. Da hängen Kunden dran.</p></div></div>
    <div class="film-scene keller-dark is-off" data-scene="power"><div class="film-stage"><div class="keller-power">${CELLAR_POWER}</div></div>
      <p class="film-prompt film-hide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l7-7 7 7M5 19l7-7 7 7"/></svg>Leg den Hebel um</p></div>
    <div class="film-scene film-outside is-off" data-scene="cellar"><div class="film-set is-inside"><div class="film-hole film-inside"></div></div>${filmTitleHtml(...CELLAR_TITLE)}</div>
    ${FILM_FRAME}`;
  const q = (selector) => el.querySelector(selector);
  const next = (from, to) => {
    q(`[data-scene="${from}"]`).remove();
    q(`[data-scene="${to}"]`).classList.remove('is-off');
  };
  startFilmFrame(q);
  const cart = buildCellarCart();
  q('.keller-street .keller-slot').append(cart);
  q('.keller-stairs .keller-slot').append(cart.cloneNode(true));
  playCellarStreet(q);
  filmAt(1500, cover);
  filmAt(CELLAR_STAIRS_AT, () => next('street', 'stairs'));
  playCellarStairs(q);
  filmAt(CELLAR_LEVER_AT, () => {
    next('stairs', 'power');
    askForLever(q, () => {
      next('power', 'cellar');
      playCellarArrival(q);
    });
  });
}

/* ---------- 1. Straße (0 bis 7,3 s) ---------- */
function playCellarStreet(q) {
  ['.keller-night', '.keller-street'].forEach((name) => filmFade(q(name), 0, 1, 0, 1000, 'ease-in-out'));
  filmAnim(q('.keller-pan'), [{ transform: 'translateY(1560px)' }, { transform: 'none' }], 1900, 2700, 'cubic-bezier(0.7, 0, 0.2, 1)');
  ['top', 'low'].forEach((name, i) => filmAnim(q(`[data-line="${name}"]`), [
    { opacity: 0, transform: 'translateY(18px)', easing: FILM_OUT }, { opacity: 1, transform: 'none', offset: 0.25 },
    { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'translateY(-14px)' },
  ], i ? 4300 : 600, i ? 2700 : 1900, 'linear'));
  // Sackkarre rollt heran und kippt im Kellerabgang Stufe für Stufe weg
  const cart = q('.keller-street .keller-cart');
  const at = (x, y, r) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg)` });
  filmAnim(cart, [
    { ...at(-260, 742, -7), easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' }, { ...at(1030, 742, -7), offset: 0.6, easing: 'ease-out' }, { ...at(1030, 742, 0), offset: 0.68 },
    { ...at(1030, 742, 0), offset: 0.74, easing: 'ease-in' }, { ...at(1032, 822, 4), offset: 0.79 }, { ...at(1032, 818, 1), offset: 0.82, easing: 'ease-in' },
    { ...at(1030, 912, -4), offset: 0.87 }, { ...at(1030, 908, -1), offset: 0.9, easing: 'ease-in' }, at(1030, 1140, 0),
  ], 3400, 3900, 'linear');
  q('.keller-street').querySelectorAll('.keller-wheel').forEach((wheel) => filmAnim(wheel, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(1500deg)' }], 3400, 2340, 'cubic-bezier(0.2, 0.6, 0.4, 1)'));
  filmAnim(q('.film-flash'), [{ opacity: 0, background: '#000' }, { opacity: 1, background: '#000', offset: 0.5 }, { opacity: 0, background: '#000' }], CELLAR_STAIRS_AT - 350, 700, 'linear');
}

/* ---------- 2. Treppe (7,3 bis 12,3 s) ---------- */
function playCellarStairs(q) {
  const { n, x, y, w, h } = CELLAR_STEPS;
  const start = CELLAR_STAIRS_AT;
  const roll = 900; // bis zur ersten Kante
  const total = CELLAR_LEVER_AT - start;
  const cart = q('.keller-stairs .keller-cart');
  const frames = [{ t: 0, x: -300, y, r: -6 }, { t: roll, x: x + w * 0.42, y, r: -6 }];
  for (let i = 1; i <= n; i++) {
    const t = roll + i * CELLAR_HOP;
    const cx = x + w * (i + 0.42);
    const cy = y + i * h;
    frames.push({ t: t - CELLAR_HOP * 0.55, x: cx - w * 0.8, y: cy - h, r: -3 }, { t: t - CELLAR_HOP * 0.3, x: cx - w * 0.32, y: cy - h - 14, r: 5 }, { t, x: cx, y: cy, r: i % 2 ? -7 : 6 }, { t: t + CELLAR_HOP * 0.14, x: cx + 2, y: cy - 9, r: i % 2 ? 2 : -2 });
    shakeFilm(q('.keller-stairs .keller-slot').parentNode.parentNode, start + t, 7 + i);
    cellarKlonk(q, cx, cy, start + t, i === n ? 'Autsch.' : 'Klonk.');
  }
  frames.push({ t: total - 750, x: x + w * (n + 0.42) + 6, y: y + n * h, r: -6 }, { t: total, x: 2100, y: y + n * h, r: -7 });
  filmAnim(cart, frames.map((f) => ({ transform: `translate(${f.x.toFixed(0)}px, ${f.y.toFixed(0)}px) rotate(${f.r}deg)`, offset: f.t / total })), start, total, 'linear');
  const careful = q('.keller-careful');
  filmAnim(careful, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], start + 500, 700, FILM_OUT);
  filmFade(careful, 1, 0, start + total - 900, 400);
}

// Geräusch als Wort und etwas Staub an der Stufe
function cellarKlonk(q, x, y, at, text) {
  const slot = q('.keller-stairs .keller-slot');
  const word = document.createElement('span');
  word.className = 'keller-klonk film-hide';
  word.textContent = text;
  word.style.cssText = `left:${x - 190}px;top:${y - 345}px`;
  slot.append(word);
  filmAnim(word, [{ opacity: 0, transform: 'scale(0.4) rotate(-12deg)' }, { opacity: 1, transform: 'scale(1.15) rotate(-6deg)', offset: 0.2 }, { opacity: 1, transform: 'scale(1) rotate(-6deg)', offset: 0.6 }, { opacity: 0, transform: 'translateY(-30px) rotate(-6deg)' }], at, 620);
  const rnd = filmRandom(x + 3);
  for (let i = 0; i < 9; i++) {
    const dust = document.createElement('span');
    dust.className = 'keller-dust film-hide';
    dust.style.cssText = `left:${x - 110 + rnd() * 220}px;top:${y - 8}px`;
    slot.append(dust);
    filmAnim(dust, [{ opacity: 0.8, transform: 'none' }, { opacity: 0, transform: `translate(${(rnd() * 120 - 60).toFixed(0)}px, ${(-20 - rnd() * 50).toFixed(0)}px) scale(2.2)` }], at, 450 + rnd() * 350, 'ease-out', { fill: 'none' });
  }
}

/* ---------- 3. Starkstromhebel ---------- */
function askForLever(q, onDone) {
  const box = q('.keller-power');
  const arm = q('.keller-arm');
  const grip = q('.keller-grip');
  const prompt = q('.film-prompt');
  const reach = 260; // Weg des Griffs von AUS nach EIN (Bühnenpixel)
  const view = { p: 0, from: 0, startY: 0, held: false, moved: 0, on: false, raf: 0 };
  // 0 = unten, 1 = oben; dazwischen kommt der Griff auf den Betrachter zu
  const set = (p) => {
    view.p = p;
    const turn = -Math.cos(Math.PI * p);
    arm.setAttribute('transform', `translate(0 420) scale(1 ${(Math.abs(turn) < 0.02 ? 0.02 : turn).toFixed(3)}) translate(0 -420)`);
    grip.setAttribute('transform', `translate(260 ${(420 - 131 * turn).toFixed(1)}) scale(${(1 + 0.34 * Math.sin(Math.PI * p)).toFixed(3)}) translate(-260 -289)`);
  };
  const slide = (to, ms, done) => {
    cancelAnimationFrame(view.raf);
    const from = view.p;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      set(from + (to - from) * t * t);
      if (t < 1) view.raf = requestAnimationFrame(step);
      else if (done) done();
    };
    view.raf = requestAnimationFrame(step);
  };
  const wait = () => {
    clearTimeout(film.doorTimer);
    film.doorTimer = setTimeout(pull, CELLAR_LEVER_WAIT);
  };
  function pull() {
    if (view.on || !film.openDoor) return;
    view.on = true;
    film.openDoor = null;
    clearTimeout(film.doorTimer);
    box.classList.remove('is-held');
    film.el.classList.remove('is-asking');
    filmFade(prompt, 1, 0, 0, 200);
    slide(1, 120 + (1 - view.p) * 260, () => {
      shakeFilm(q('[data-scene="power"]'), 0, 13);
      box.classList.add('is-on');
      cellarSparks(box);
      const flash = q('.film-flash');
      flash.style.background = 'radial-gradient(circle, #fff, #d9f3ff 45%, #5cc4e8)';
      filmAnim(flash, [{ opacity: 0.85 }, { opacity: 0 }], 0, 350, 'ease-out');
      filmAnim(flash, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], 1250, 800, 'linear');
      filmAt(1600, onDone);
    });
  }
  box.addEventListener('pointerdown', (event) => {
    if (view.on || event.button) return;
    cancelAnimationFrame(view.raf);
    Object.assign(view, { held: true, startY: event.clientY, from: view.p, moved: 0 });
    box.setPointerCapture(event.pointerId);
    box.classList.add('is-held');
    clearTimeout(film.doorTimer);
  });
  box.addEventListener('pointermove', (event) => {
    if (!view.held || view.on) return;
    const dy = (view.startY - event.clientY) / Number(film.el.style.getPropertyValue('--k'));
    view.moved = Math.max(view.moved, Math.abs(dy));
    set(Math.min(0.95, Math.max(0, view.from + dy / reach)));
    if (view.p > 0.72) { // hier schnappt er von selbst ein
      view.held = false;
      pull();
    }
  });
  const release = () => {
    if (!view.held) return;
    view.held = false;
    box.classList.remove('is-held');
    if (view.on) return;
    if (view.moved < 6) {
      pull();
      return;
    }
    slide(0, 160 + view.p * 200); // zu früh losgelassen: er fällt zurück
    wait();
  };
  box.addEventListener('pointerup', release);
  box.addEventListener('pointercancel', release);
  set(0);
  filmFade(box, 0, 1, 250, 700);
  filmFade(prompt, 0, 1, 800, 500);
  film.openDoor = pull;
  film.el.classList.add('is-asking');
  wait();
}

function cellarSparks(box) {
  for (let i = 0; i < 34; i++) {
    const spark = document.createElement('span');
    spark.className = 'keller-spark';
    box.append(spark);
    const angle = Math.random() * Math.PI * 2;
    const reach = 90 + Math.random() * 260;
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach;
    spark.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x}px, ${y}px)`, opacity: 1, offset: 0.4, easing: 'ease-in' }, { transform: `translate(${x * 1.3}px, ${y + 240}px) scale(0.3)`, opacity: 0 }],
      { duration: 600 + Math.random() * 700, easing: 'ease-out', fill: 'both' }).onfinish = () => spark.remove();
  }
}

/* ---------- 4. Licht an, Titel, zurück ins Spiel ---------- */
function playCellarArrival(q) {
  film.set = q('.film-set');
  placeFilmSet();
  const { rect } = film;
  const cellar = buildFilmGarage('cellar');
  q('.film-inside').append(cellar);
  if (getShownSite() !== 'cellar') { // Vorschau aus der Garage: Rack ist dort anders breit
    const rack = cellar.querySelector('#rack');
    rack.hidden = false;
    rack.style.setProperty('--rack-k', ((Math.max(rect.w * 0.184, 148) * 0.936) / RACKY_DESIGN_W).toFixed(5));
  }
  const fill = Math.max(window.innerWidth / rect.w, window.innerHeight / rect.h) * 1.08;
  film.set.style.transform = filmCamera(fill);
  filmAnim(film.set, [{ transform: filmCamera(fill * 1.14) }, { transform: filmCamera(fill) }], 0, 2600, 'ease-out');
  filmAt(250, () => {
    cellar.classList.remove('is-opening');
    cellar.classList.add('is-light-on'); // Röhren flackern an
  });
  filmAt(1700, () => cellar.classList.remove('is-light-on'));
  landFilm(q, fill, 2700);
}
