/* =========================================================
 * Dschungelhalle: eine Reihe mit drei hohen Racks (Bauschritt 6, Umbau)
 * (geladen vor script.js, daher greifen nur Funktionen auf dessen Werte zu)
 *
 *  - Jedes hohe Rack (12 HE) besteht aus zwei 6-HE-Plätzen übereinander:
 *    HALL_COLUMNS in racks.js, [unten, oben]. Unten stehen die zwei Racks aus
 *    dem Keller (Plätze 1, 0) und Platz 2, oben die Plätze 4 bis 6.
 *  - Ansicht: alle drei nebeneinander. Die obere Hälfte sitzt direkt auf der
 *    unteren (stackHallRacks misst die untere und setzt die obere darauf).
 *  - Leere Spalten zeigen einen gestrichelten Umriss in voller Höhe.
 *  - Oben auf jedem Rack ein Statuslicht (hall-state-*):
 *    grün = läuft, Platz frei; gelb = voll; rot blinkend = Server bekommen zu
 *    wenig Leitung.
 * ========================================================= */
const hallUi = { row: 0, rows: [], busy: false, stackKey: '', stateKey: '' };

const isHall = () => getSite() === 'jungle';
// Hülle der Halle (vor initHall: null)
const getHallRowEl = () => hallUi.rows[0] || null;

// Dieters Ecke: Campingstuhl, Kochplatte, Radio, Schild. Stand in Reihe 2, die es
// nicht mehr gibt. Vorerst nicht im Bild, bis sie einen neuen Platz hat
const HALL_DIETER_CORNER = `<svg class="hall-corner" viewBox="0 0 220 150" aria-hidden="true">
  <ellipse cx="110" cy="142" rx="104" ry="7" fill="rgba(0,0,0,0.45)"/>
  <rect x="8" y="4" width="92" height="40" rx="3" fill="#e7dcc0" transform="rotate(-4 54 24)"/>
  <text x="54" y="20" transform="rotate(-4 54 24)" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#7f1d1d">PRIVAT</text>
  <text x="54" y="35" transform="rotate(-4 54 24)" text-anchor="middle" font-family="ui-monospace, monospace" font-size="8.5" fill="#3f2a14">DIETER · SEIT 1998</text>
  <path d="M18 2l8 6M90 0l-6 8" stroke="#9ca3af" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
  <path d="M30 96h56l-6 46M36 96l8 46M30 96l-6-40h44l18 40" fill="none" stroke="#9ca3af" stroke-width="3"/>
  <path d="M28 94q30 10 60 0l-4-36H32z" fill="#15803d"/><path d="M32 58h52" stroke="#166534" stroke-width="3"/>
  <rect x="104" y="112" width="46" height="30" rx="3" fill="#57534e"/><circle cx="117" cy="112" r="9" fill="#292524" stroke="#ef4444" stroke-width="2" opacity="0.9"/><circle cx="139" cy="112" r="9" fill="#292524"/>
  <path d="M110 103q-4-10 3-16M123 101q4-10-2-18" stroke="#d6d3d1" stroke-width="2" fill="none" opacity="0.5" class="hall-steam"/>
  <rect x="160" y="96" width="50" height="34" rx="5" fill="#b45309"/><rect x="166" y="102" width="22" height="22" rx="11" fill="#78350f"/><path d="M194 104h10M194 110h10M194 116h10" stroke="#fde68a" stroke-width="2"/>
  <path d="M206 96l8-30" stroke="#9ca3af" stroke-width="2"/><rect x="160" y="130" width="50" height="12" fill="#57534e"/>
</svg>`;


function initHall() {
  const row = document.createElement('div');
  row.className = 'hall-row is-row1';
  hallUi.rows = [row];
  rackEls[0].el.before(row);
  HALL_COLUMNS.forEach(([base, top], col) => {
    const spot = document.createElement('div');
    spot.className = `hall-spot is-place-${base}`;
    spot.setAttribute('aria-hidden', 'true');
    spot.innerHTML = `<span>Platz für Rack ${col + 1}</span>`;
    row.appendChild(spot);
    [base, top].forEach((place) => {
      if (!rackEls[place]) return;
      rackEls[place].el.classList.add(`is-place-${place}`, place === top ? 'is-hall-top' : 'is-hall-base');
      row.appendChild(rackEls[place].el);
    });
  });
}

// Früher gab es zwei Reihen; jetzt ist alles in einer zu sehen
function revealHallPlace() {}

// Oberstes Element einer Spalte (obere Hälfte, sonst die untere) oder null
function getHallColumnTop([base, top]) {
  const shown = (place) => rackEls[place] && !rackEls[place].el.hidden && rackEls[place].el.offsetHeight ? rackEls[place].el : null;
  return shown(top) || shown(base);
}

// Obere Hälfte auf die untere setzen (Höhe hängt von der Breite ab, daher gemessen)
function stackHallRacks() {
  const row = hallUi.rows[0];
  if (!row || !isHall() || !row.offsetHeight) return;
  const h = row.offsetHeight;
  const tops = HALL_COLUMNS.map(([base]) => {
    const el = rackEls[base] && rackEls[base].el;
    return el && !el.hidden && el.offsetHeight ? el.offsetTop : -1;
  });
  const heights = HALL_COLUMNS.map((col) => (getHallColumnTop(col) || {}).offsetHeight || 0);
  const key = `${h}|${tops.join()}|${heights.join()}`;
  if (key === hallUi.stackKey) return;
  hallUi.stackKey = key;
  HALL_COLUMNS.forEach(([, top], col) => {
    const el = rackEls[top] && rackEls[top].el;
    if (!el) return;
    el.style.bottom = tops[col] < 0 ? '' : `${((h - tops[col]) / h * 100).toFixed(3)}%`;
  });
}

// Zustand einer Spalte fürs Statuslicht: 'warn', 'full' oder 'ok'
function getHallColumnState(col) {
  const places = col.filter((place) => hasPlace(place));
  const cells = getRackCells().filter((i) => places.includes(getRackOf(i)));
  if (getServerThrottle() < 1 && getServers().some((server) => places.includes(getRackOf(server.at)))) return 'warn';
  return cells.some((i) => isSlotFree(i)) ? 'ok' : 'full';
}

// Statuslichter oben auf den Racks
function renderHallStatus() {
  if (!hallUi.rows.length) return;
  const show = isHall() && Boolean(state.rack) && isChapter2();
  const states = show ? HALL_COLUMNS.map((col) => (getHallColumnTop(col) ? getHallColumnState(col) : '')) : [];
  const key = `${states.join()}|${HALL_COLUMNS.map((col) => { const el = getHallColumnTop(col); return el ? el.id : ''; }).join()}`;
  if (key === hallUi.stateKey) return;
  hallUi.stateKey = key;
  rackEls.forEach(({ el }) => el.classList.remove('hall-state-ok', 'hall-state-full', 'hall-state-warn'));
  HALL_COLUMNS.forEach((col, i) => {
    const el = getHallColumnTop(col);
    if (el && states[i]) el.classList.add(`hall-state-${states[i]}`);
  });
}

// Im Spieltakt: freie Spalten zeigen, obere Hälften aufsetzen, Status
function updateHall() {
  if (!hallUi.rows.length) return;
  HALL_COLUMNS.forEach(([base]) => {
    const spot = hallUi.rows[0].querySelector(`.hall-spot.is-place-${base}`);
    const free = isHall() && Boolean(state.rack) && !hasPlace(base);
    if (spot.classList.contains('is-free') !== free) spot.classList.toggle('is-free', free);
  });
  stackHallRacks();
  renderHallStatus();
  updateSideRoom();
  updateDieter(); // dieter.js
}

/* ---------- Nebenraum (links in der Halle) ----------
 * Hinter Milchglas legt ein Schatten geheime Päckchen in Kartons und stapelt
 * sie (nur Deko, nicht anklickbar, Bewegung in dschungel.css). Das Licht geht
 * erst nach Anruf 5 an (baron.js: „nix klopfen, nix fragen, nix Fenster
 * gucken“). Momente nur, wenn man die Halle sieht:
 *  - Stapel voll (SIDE_STACK_MAX): der Abholer trägt ihn weg
 *  - alle SIDE_BOSS_GAP_MS: Bytero kommt durch die Tür und tobt (gedämpft hörbar),
 *    auf seiner Schulter der Papagei, der alles nachschreit
 *  - sonst ab und zu: er schaut zum Fenster (Licht aus) oder telefoniert */
const SIDE_ROOM_GAP_MS = [70000, 150000];  // Abstand der kleinen Momente
const SIDE_BOSS_GAP_MS = [300000, 600000]; // Bytero alle 5 bis 10 Minuten
const SIDE_STACK_MAX = 5;
const sideRoomUi = { el: null, next: 0, bossNext: 0, timers: [], last: '', busy: false, stack: 0, pickup: false };

// Licht an: nach Anruf 5 (auch alte Spielstände, in denen er still vorbei war)
const isSideRoomLit = () => isHall() && Boolean(state.baron) && (state.baron.call >= 6 || (state.baron.call === 5 && state.baron.phase === 'done')); // spätere Anrufe: bleibt an

const SIDE_ROOM_CLASSES = ['is-watch', 'is-dark', 'is-phone', 'is-call', 'is-pickup', 'is-loaded', 'is-leave', 'is-door', 'is-boss', 'is-gather', 'is-yell', 'is-point'];
// Jeder Moment: Folge von [Klassen, Dauer in ms, was dabei passiert]
const SIDE_ROOM_MOMENTS = {
  // hält inne, schaut zum Fenster, Licht aus … und wieder an, als wäre nichts gewesen
  watch: [['is-watch', 1800], ['is-watch is-dark', 3800], ['', 0]],
  // das Telefon klingelt, er hebt ab und nickt nur
  phone: [['is-phone', 1300], ['is-call', 3700], ['', 0]],
  // der Abholer holt den vollen Stapel
  pickup: [['is-pickup', 2200], ['is-pickup is-loaded', 900, () => setSideStack(0)], ['is-pickup is-loaded is-leave', 2000], ['', 0]],
  // Bytero: Tür auf, herein, alle her, toben, auf den Tisch zeigen, raus
  boss: [
    ['is-door', 600],
    ['is-door is-boss', 1400],
    ['is-door is-boss is-gather', 1300],
    ['is-door is-boss is-gather is-yell', 3400, () => { playSound('bossYell'); squawkSideParrot(); }],
    ['is-door is-boss is-point', 1400],
    ['is-door', 1300],
    ['', 0],
  ],
};

function setSideStack(count) {
  const el = sideRoomUi.el;
  sideRoomUi.stack = Math.max(0, Math.min(SIDE_STACK_MAX, count));
  if (!el) return;
  el.dataset.stack = sideRoomUi.stack;
  // Der nächste Karton landet oben auf dem Stapel (Höhe für die Bewegung, dschungel.css)
  el.style.setProperty('--py', `${-8 * Math.min(sideRoomUi.stack, SIDE_STACK_MAX - 1)}px`);
  if (sideRoomUi.stack >= SIDE_STACK_MAX) sideRoomUi.pickup = true;
}

function playSideRoomMoment(name) {
  const el = sideRoomUi.el;
  const steps = SIDE_ROOM_MOMENTS[name];
  if (!el || !steps) return;
  sideRoomUi.timers.forEach(clearTimeout);
  sideRoomUi.timers = [];
  sideRoomUi.last = name;
  sideRoomUi.busy = true;
  if (name === 'pickup') sideRoomUi.pickup = false;
  let at = 0;
  steps.forEach(([classes, ms, action], i) => {
    sideRoomUi.timers.push(setTimeout(() => {
      el.classList.remove(...SIDE_ROOM_CLASSES);
      if (classes) el.classList.add(...classes.split(' '));
      if (action) action();
      if (i === steps.length - 1) sideRoomUi.busy = false;
    }, at));
    at += ms;
  });
}

function initSideRoom() {
  const el = document.querySelector('.side-room');
  if (!el) return;
  sideRoomUi.el = el;
  setSideStack(Math.floor(Math.random() * 3)); // ein paar Kartons stehen schon da
  // Ende eines Durchgangs (bei 92 %, .side-tick): Karton liegt auf dem Stapel
  el.querySelector('.side-tick').addEventListener('animationiteration', () => setSideStack(sideRoomUi.stack + 1));
}

// Im Spieltakt (updateHall)
function updateSideRoom(now = Date.now()) {
  if (!sideRoomUi.el) initSideRoom();
  const el = sideRoomUi.el;
  if (!el) return;
  const lit = isSideRoomLit();
  if (el.classList.contains('is-off') === lit) el.classList.toggle('is-off', !lit);
  if (!lit || sideRoomUi.busy || document.hidden || garageMove.running || !isGarageOverview()) return;
  if (!sideRoomUi.next) sideRoomUi.next = now + 20000; // erster kleiner Moment bald nach dem Einschalten
  if (!sideRoomUi.bossNext) sideRoomUi.bossNext = now + 180000; // Bytero zum ersten Mal nach 3 Minuten
  const gap = ([min, max]) => min + Math.random() * (max - min);
  if (sideRoomUi.pickup) {
    playSideRoomMoment('pickup');
  } else if (now >= sideRoomUi.bossNext) {
    sideRoomUi.bossNext = now + gap(SIDE_BOSS_GAP_MS);
    sideRoomUi.next = Math.max(sideRoomUi.next, now + 30000);
    playSideRoomMoment('boss');
  } else if (now >= sideRoomUi.next) {
    sideRoomUi.next = now + gap(SIDE_ROOM_GAP_MS);
    playSideRoomMoment(sideRoomUi.last === 'watch' ? 'phone' : 'watch');
  }
}

// Byteros Papagei schreit hinterher: dreimal, leiser als im Film (gedämpft hinter Glas)
function squawkSideParrot() {
  [400, 1300, 2400].forEach((ms) => sideRoomUi.timers.push(setTimeout(() => playSound('filmParrot', 0.55), ms)));
}
