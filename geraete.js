/* =========================================================
 * Neue Hardware im Rack (ab der Halle): Geräte mit eigener Ansicht und einer
 * kleinen Aufgabe, die einen Bonus bringt.
 * (geladen nach racks.js und vor bearbeiten.js und script.js, daher greifen nur
 *  Funktionen auf deren Werte zu)
 *
 *  - rack.devices = [{ type, at, ... }], at = oberste HE. Ein Gerät belegt
 *    DEVICE_TYPES[type].he Plätze in rack.units, die dort leer (null) bleiben,
 *    genau wie die Server (isSlotFree in racks.js).
 *  - Kaufen, Platz wählen, Umbauen und Verkaufen laufen über dieselben Wege wie
 *    bei den Servern (racks.js placing, bearbeiten.js). Zustand beim Verkauf:
 *    DEVICE_TYPES[type].progress liefert [done, max] fürs einheitliche getWear.
 *  - Jedes Gerät hat eine eigene Ansicht (garageCam.view = 'device', CSS
 *    body.device-view): Ein Klick im Rack zoomt heran wie beim Server.
 *
 *  USV (ups, 4 HE): steht in usv.js.
 *
 *  Lüftereinschub (fan, 1 HE):
 *  - Bringt FAN_BONUS Produktion für alle Switches (getDeviceFactor).
 *  - Staub setzt sich mit der Zeit auf den Filter (cleanAt, FAN_DUST_MS) und
 *    frisst den Bonus langsam auf, nie unter null. Läuft auch offline weiter.
 *  - Aufgabe: In der Ansicht den Staub mit gedrückter Maustaste wegwischen.
 *    Teilweise wischen hilft teilweise, ganz sauber gibt den vollen Bonus.
 *  - Zustand beim Verkauf: hat keine Ausbauten, gilt also immer als "wie neu".
 * ========================================================= */
const FAN_PRICES = [250000, 320000, 410000, 520000, 660000, 840000]; // Rubys, vorläufig (Balancing kommt gesammelt)
const FAN_BONUS = 0.04;               // +4 % Produktion je sauberem Lüfter
const FAN_DUST_MS = 40 * 60 * 1000;   // so lange, bis der Filter ganz zu ist
const FAN_CLEAN_LEFT = 0.06;          // so viel Staub darf bleiben, dann gilt er als sauber
const DEVICE_PER_RACK = 2;            // höchstens so viele einer Bauart in einem Rack (Halle: je Hochrack)

/*  NAS (nas, 2 HE, eins pro Rack): alles Weitere steht in nas.js (Platten,
 *  Ausfälle, Ansicht, Register „Festplatten“). Hier nur Grundwerte und Produkt. */
const NAS_PRICES = [400000, 650000, 1000000]; // Rubys, vorläufig
const NAS_BONUS = 0.08;                     // +8 % Rubys aller Kunden
const NAS_DEGRADED = 0.25;                  // so viel Bonus bleibt mit kaputter Platte
const NAS_BAYS = 8;
const NAS_REBUILD_MS = 8000;

/*  USV (ups, 4 HE, eine pro Rack): alles Weitere steht in usv.js (Akku, Ansicht,
 *  Tauschen). Hier nur Grundwerte und Produkt. */
const UPS_PRICES = [900000, 1400000, 2000000]; // Rubys, vorläufig
const UPS_BOOST = 0.5;                       // Übertaktung ×1,5 für alle Switches im Rack (Grenze wächst mit)
const UPS_BATTERY_MS = 300 * 60 * 1000;      // so lange hält ein Akku (Spielzeit, ±10 %)
const UPS_BATTERY_PRICE = 15000;             // Ersatzakku, Rubys
// so lange war das Spiel zu (loadGame in script.js): Platten und Akkus altern dann nicht
let loadAwayMs = 0;


const DEVICE_TYPES = {
  fan: { he: 1, name: 'Lüftereinschub', short: 'Lüfter', perRack: DEVICE_PER_RACK, progress: () => [0, 1] },
  nas: { he: 2, name: 'NAS', short: 'NAS', perRack: 1, progress: () => [0, 1] },
  ups: { he: 4, name: 'USV', short: 'USV', perRack: 1, progress: () => [0, 1] },
};
// Neues Gerät frisch aus dem Karton
function createDevice(type, at) {
  if (type === 'nas') return createNasDevice(type, at); // nas.js
  if (type === 'ups') return createUpsDevice(type, at); // usv.js
  return { type, at, cleanAt: Date.now() };
}
const DEVICE_IDS = Object.keys(DEVICE_TYPES);

const FAN_PRODUCT = {
  id: 'fan',
  site: 'jungle',
  name: 'Pablo Lüftereinschub 1 HE',
  description: '19" fan unit, 1U.',
  deviceItem: true,
  kicker: 'Kühlung · 19"',
  rubyCost: FAN_PRICES[0],
  prices: FAN_PRICES,
  offer: {
    specs: [
      `<b>+${Math.round(FAN_BONUS * 100)} % Produktion</b> für alle Switches, solange der Filter sauber ist`,
      'Staub sammelt sich mit der Zeit: in der Ansicht einfach <b>wegwischen</b>',
      'Belegt 1 Höheneinheit, höchstens <b>2 pro Rack</b>, braucht keine Leitung',
    ],
    warn: 'Der Dschungel ist staubig. Und voller Blätter.',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Danach wählst du die HE.',
  shop: {
    slug: 'pablo-luefter',
    tagline: 'Pustet. Mehr nicht. Aber das richtig.',
    long: [
      'Vier Lüfter in einer Höheneinheit. Sie drücken kühle Luft durchs Rack, die Switches danken es mit ein paar Prozent mehr Takt.',
      'Der Filter davor hält Staub und Blätter ab. Irgendwann ist er zu. Dann wischt man ihn sauber, oder man hört ihm beim Leiden zu.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 1 HE'],
      ['Wirkung', `+${Math.round(FAN_BONUS * 100)} % Produktion, sinkt mit Staub`],
      ['Pflege', 'Filter wischen'],
      ['Aufstellort', 'Deine Halle'],
    ],
  },
};
const NAS_PRODUCT = {
  id: 'nas',
  site: 'jungle',
  name: 'Pablo NAS 2 HE',
  description: '19" network storage, 2U, 8 bays.',
  deviceItem: true,
  kicker: 'Speicher · 19"',
  rubyCost: NAS_PRICES[0],
  prices: NAS_PRICES,
  offer: {
    specs: [
      `<b>+${Math.round(NAS_BONUS * 100)} % Rubys</b> von allen Kunden: Es bewahrt ihre Backups auf`,
      'Ab und zu stirbt eine Platte: <b>rausziehen, neue reinschieben</b>',
      'Belegt 2 Höheneinheiten, höchstens <b>1 pro Rack</b>',
    ],
    warn: 'Acht Platten. Eine davon hat immer schlechte Laune.',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Danach wählst du die HE.',
  shop: {
    slug: 'pablo-nas',
    tagline: 'Merkt sich alles. Außer, welche Platte als Nächstes geht.',
    long: [
      'Acht Festplatten hinter einer Klappe. Deine Kunden legen ihre Backups darauf ab und zahlen dafür gern ein bisschen mehr.',
      'Die Platten laufen im RAID: Stirbt eine, geht nichts verloren. Aber das NAS jammert, bis du sie tauschst. Ersatz liegt bei, wie praktisch.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 2 HE, 8 Schächte'],
      ['Wirkung', `+${Math.round(NAS_BONUS * 100)} % Rubys, mit kaputter Platte ${Math.round(NAS_BONUS * NAS_DEGRADED * 100)} %`],
      ['Pflege', 'Kaputte Platte tauschen'],
      ['Aufstellort', 'Deine Halle'],
    ],
  },
};
const UPS_PRODUCT = {
  id: 'ups',
  site: 'jungle',
  name: 'Pablo USV 4 HE',
  description: '19" UPS, 4U, hot-swap battery.',
  deviceItem: true,
  kicker: 'Strom · 19"',
  rubyCost: UPS_PRICES[0],
  prices: UPS_PRICES,
  offer: {
    specs: [
      `<b>Übertaktung ×${(1 + UPS_BOOST).toLocaleString('de-DE')}</b> für alle Switches in ihrem Rack, die Grenze wächst mit`,
      'Der Akku altert, solange du spielst: ist er leer, <b>Akku tauschen</b>',
      'Belegt 4 Höheneinheiten, höchstens <b>1 pro Rack</b>',
    ],
    warn: 'Brummt. Leise, aber selbstbewusst.',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Danach wählst du die HE.',
  shop: {
    slug: 'pablo-usv',
    tagline: 'Sauberer Strom. Mehr Takt.',
    long: [
      'Eine unterbrechungsfreie Stromversorgung glättet jede Schwankung. Mit so sauberem Strom trauen sich deine Switches, deutlich höher zu takten.',
      'Der Akku hält eine Weile und wird dabei langsam müde. Ist er leer, ziehst du ihn heraus und schiebst einen neuen hinein. Ersatz gibt es unter „Zubehör“.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 4 HE'],
      ['Wirkung', `Übertaktung ×${(1 + UPS_BOOST).toLocaleString('de-DE')} im eigenen Rack`],
      ['Pflege', 'Akku tauschen, wenn er leer ist'],
      ['Aufstellort', 'Deine Halle'],
    ],
  },
};
const DEVICE_PRODUCTS = [FAN_PRODUCT, NAS_PRODUCT, UPS_PRODUCT];

/* ----- Wo steckt was? ----- */
const getDevices = () => (state.rack && isChapter2() && state.rack.devices ? state.rack.devices : []);
const getDeviceAt = (index, rack = state.rack) => (rack && rack.devices
  ? rack.devices.find((device) => index >= device.at && index < device.at + DEVICE_TYPES[device.type].he) : undefined);
const getDeviceCells = (at, he) => Array.from({ length: he }, (_, k) => at + k);
const fitsInRackAt = (at, he) => (at % RACK_HE) + he <= RACK_HE;
// Zu welchem Rack gehört die HE? In der Halle zählt ein Hochrack (unten + oben) als eins
const getDeviceRack = (at) => (getSite() === 'jungle' ? `col${getHallColumn(getRackOf(at))}` : `place${getRackOf(at)}`);
// So viele dieser Bauart stecken schon im Rack von at (own zählt beim Umbauen nicht mit)
const countDevicesInRack = (type, at, own = null) => getDevices()
  .filter((device) => device !== own && device.type === type && getDeviceRack(device.at) === getDeviceRack(at)).length;
// Freie Anfänge für ein Gerät dieser Bauart (own: das Gerät selbst darf im Weg stehen, beim Umbauen).
// Ein Rack ist voll, wenn darin schon perRack dieser Bauart stecken.
function getDeviceStarts(type, own = null) {
  const { he, perRack = Infinity } = DEVICE_TYPES[type];
  return getRackCells().filter((at) => fitsInRackAt(at, he)
    && getDeviceCells(at, he).every((i) => isSlotFree(i) || (own && getDeviceAt(i) === own))
    && countDevicesInRack(type, at, own) < perRack);
}
const getDeviceText = (at) => `${getRackTotal() > 1 ? `${getRackName(getRackOf(at))} · ` : ''}HE ${getHeOf(at)}`;
const countDevices = (type) => getDevices().filter((device) => device.type === type).length;
// Verkaufspreis-Grundlage: der zuletzt gezahlte Preis dieser Bauart
function getDevicePrice(type) {
  const { prices } = DEVICE_PRODUCTS.find((item) => item.id === type);
  return prices[Math.min(Math.max(1, countDevices(type)), prices.length) - 1];
}

/* ----- Lüfter: Staub und Wirkung ----- */
const getDust = (device, now = Date.now()) => Math.min(1, Math.max(0, (now - device.cleanAt) / FAN_DUST_MS));
const getFanPower = (device) => 1 - getDust(device);
// Faktor für alle Switches (getSharedRateFactor in script.js)
function getDeviceFactor() {
  return 1 + getDevices().reduce((sum, device) => sum + (device.type === 'fan' ? FAN_BONUS * getFanPower(device) : 0), 0) + getNasBitBonus(); // NAS: nas.js
}
const formatDevicePercent = (value) => (value * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 });

/* ----- Bild: Front des Lüftereinschubs -----
 * 720 breit wie ein Racky. Vier Lüfter drehen sich (CSS --spin), darüber eine
 * Staubschicht (--dust). big: die große Fassung für die Ansicht. */
function fanFaceHtml(big = false) {
  const fans = [120, 280, 440, 600].map((x) => `<g transform="translate(${x} 46)">
      <circle r="38" fill="#070b0f" stroke="#3a4651" stroke-width="3"/>
      <g class="fan-rotor"><circle r="9" fill="#2a3540"/>${[0, 72, 144, 216, 288].map((a) => `<path d="M0 -8C14 -12 24 -26 14 -34C6 -30 2 -18 0 -8Z" fill="#46535f" transform="rotate(${a})"/>`).join('')}</g>
      <circle r="38" fill="none" stroke="#1a222a" stroke-width="2"/>
      <path d="M-38 0H38M0 -38V38M-27 -27L27 27M27 -27L-27 27" stroke="#111820" stroke-width="2" opacity="0.8"/>
    </g>`).join('');
  return `<svg class="fan-face${big ? ' is-big' : ''}" viewBox="0 0 720 92" preserveAspectRatio="none" aria-hidden="true">
    <rect x="2" y="2" width="716" height="88" rx="6" fill="#1c252e" stroke="#4c5c69" stroke-width="3"/><path d="M8 5H712" stroke="#9db2c2" stroke-width="2" opacity="0.5"/>
    ${fans}
    <g class="fan-dust"><rect x="70" y="6" width="590" height="80" rx="6" fill="#6b5f4a"/>
      <path d="M150 30q16-10 26 4q-14 8-26-4z M392 60q18-6 24 8q-16 4-24-8z M520 22q14-2 18 10q-12 2-18-10z" fill="#4d6b2f"/></g>
    <circle class="fan-led" cx="40" cy="46" r="6"/><text x="40" y="76" text-anchor="middle" class="fan-label">FAN</text>
    <text x="704" y="82" text-anchor="end" class="server-brand">PABLO</text></svg>`;
}

function getDeviceFaceHtml(device, big = false) {
  if (device.type === 'fan') return fanFaceHtml(big);
  if (device.type === 'nas') return nasFaceHtml(device, big);
  if (device.type === 'ups') return upsFaceHtml(device, big);
  return '';
}

// Staub und Drehzahl als CSS-Werte (ohne neu zu zeichnen). NAS: neu zeichnen,
// wenn sich sein Zustand ändert (im Rack ohne Prozent, das wäre zu oft)
function setDeviceLook(el, device) {
  if (!el || !device) return;
  if (device.type === 'nas') {
    const look = getNasLookKey(device);
    if (el.dataset.look !== look) {
      el.dataset.look = look;
      el.innerHTML = nasFaceHtml(device);
    }
    return;
  }
  if (device.type === 'ups') {
    const look = getUpsLookKey(device);
    if (el.dataset.look !== look) {
      el.dataset.look = look;
      el.innerHTML = upsFaceHtml(device);
    }
    return;
  }
  const dust = getDust(device);
  el.style.setProperty('--dust', dust.toFixed(3));
  el.style.setProperty('--spin', `${(0.35 + dust * 2.4).toFixed(2)}s`);
  el.classList.toggle('is-dusty', dust > 0.5);
}

/* ----- Im Rack ----- */
// Nach renderRackServers (renderRack in script.js), nur bei Änderungen
function renderRackDevices() {
  document.querySelectorAll('.rack-device').forEach((el) => el.remove());
  rackView.slots.forEach(({ el }, i) => {
    const device = getDeviceAt(i);
    const top = Boolean(device) && device.at === i;
    el.classList.toggle('has-device', top);
    if (device) el.classList.add('is-covered');
    if (!top) return;
    const spec = DEVICE_TYPES[device.type];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `rack-device is-${device.type}`;
    button.dataset.device = i;
    button.style.setProperty('--he', spec.he);
    button.setAttribute('aria-label', `${spec.name} in ${getDeviceText(i)}: ansehen`);
    button.innerHTML = getDeviceFaceHtml(device);
    setDeviceLook(button, device);
    el.appendChild(button);
  });
}

// Im Spieltakt (updateBase), höchstens einmal je Sekunde: Staub nachziehen
let deviceLookAt = 0;
function updateDeviceLooks() {
  const now = Date.now();
  if (now - deviceLookAt < 1000) return;
  deviceLookAt = now;
  checkNasFailures(); // nas.js
  document.querySelectorAll('.rack-device').forEach((el) => setDeviceLook(el, getDevices().find((device) => device.at === Number(el.dataset.device))));
  if (isDeviceView()) renderDeviceView();
}

function playDeviceInsert(at) {
  const el = document.querySelector(`.rack-device[data-device="${at}"]`);
  if (!el || reduceMotion.matches || typeof el.animate !== 'function') return;
  rackFx.busy = true;
  playSound('slideIn');
  const anim = el.animate([
    { transform: 'translateX(70%)', opacity: 0 },
    { transform: 'translateX(-2%)', opacity: 1, offset: 0.8 },
    { transform: 'translateX(0)' },
  ], { duration: 800, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  anim.onfinish = anim.oncancel = () => { rackFx.busy = false; };
}

/* ----- Einbauen, Umbauen, Verkaufen ----- */
function installDevice(type, at) {
  state.rack.devices.push(createDevice(type, at));
  saveGame();
  rackView.key = null;
  showRackOverview();
  playDeviceInsert(at);
}

function moveDevice(from, target) {
  const device = getDevices().find((item) => item.at === from);
  if (!device) return;
  device.at = target;
  saveGame();
  rackView.key = null;
  showRackOverview();
  playDeviceInsert(target);
}

// Verkaufen (bearbeiten.js): Anteil des aktuellen Preises nach Zustand
function removeDevice(at, share = 1) {
  const { devices } = state.rack;
  const index = devices.findIndex((device) => device.at === at);
  if (index < 0 || rackFx.busy || garageCam.busy || garageMove.running) return false;
  stopPlacing();
  const refund = Math.floor(getDevicePrice(devices[index].type) * share);
  playSound('slideOut');
  if (devices[index].type === 'nas') returnNasDisks(devices[index]); // gute Platten ins Inventar
  if (devices[index].type === 'ups') returnUpsBattery(devices[index]); // usv.js: voller Akku ins Fach
  devices.splice(index, 1);
  state.rubies += refund;
  saveGame();
  rackView.key = null;
  showRackOverview();
  updateUI();
  if (!garageEl.hidden) floatGarageGain(getRackEl(at), `+${formatRubies(refund)}`, 'is-ruby');
  return refund;
}

// Laden (aus loadRackParts in racks.js): nur Geräte, die wirklich hineinpassen
function loadRackDevices(rack, saved) {
  rack.devices = [];
  loadDiskStock(rack, saved); // nas.js
  loadBatteryStock(rack, saved); // usv.js
  (Array.isArray(saved.devices) ? saved.devices : []).forEach((raw) => {
    const spec = raw && DEVICE_TYPES[raw.type];
    if (!spec || !Number.isInteger(raw.at) || raw.at < 0 || !fitsInRackAt(raw.at, spec.he)) return;
    if (!getDeviceCells(raw.at, spec.he).every((i) => i < rack.units.length && isSlotFree(i, rack))) return;
    const device = createDevice(raw.type, raw.at);
    if (raw.type === 'fan' && Number.isFinite(raw.cleanAt)) device.cleanAt = Math.min(raw.cleanAt, Date.now());
    if (raw.type === 'nas') loadNasDevice(device, raw); // nas.js
    if (raw.type === 'ups') loadUpsDevice(device, raw); // usv.js
    if (raw.bytero === true) device.bytero = true; // von Bytero bezahlt (baron.js)
    rack.devices.push(device);
  });
}

/* ----- Ansicht eines Geräts -----
 * Wie die Serveransicht: Kamera zoomt heran (garageCam.view = 'device'),
 * groß in der Mitte, darunter eine Infozeile. Beim Lüfter ist die Aufgabe
 * direkt im Bild: Staub wegwischen (Leinwand über der Front). */
const deviceView = { at: null, key: null, wipe: null, bay: null }; // bay: ausgewählter NAS-Schacht (nas.js)
const getDeviceWrapper = () => document.getElementById('device-wrapper');
const getViewDevice = () => getDevices().find((device) => device.at === deviceView.at);
const isDeviceView = () => document.body.classList.contains('device-view');
const getDeviceLabel = () => { const device = getViewDevice(); return device ? DEVICE_TYPES[device.type].short : 'Gerät'; };
const getDeviceName = () => { const device = getViewDevice(); return device ? DEVICE_PRODUCTS.find((item) => item.id === device.type).name : ''; };

function zoomToDevice(at) {
  if (placing || !getDevices().some((device) => device.at === at) || !isGarageOverview() || garageCam.busy || rackFx.busy || garageMove.running) return false;
  if (rackFocus.index !== null && rackFocus.index !== getRackOf(at)) { // Nachbar-Rack am Bildrand: erst hinüber
    requestRackFocus(getRackOf(at));
    return false;
  }
  if (openDockWindow) setDockWindow(null);
  deviceView.at = at;
  deviceView.bay = null;
  renderDeviceView(true);
  garageCam.busy = true;
  const wrap = getDeviceWrapper();
  const motion = uiReady && !reduceMotion.matches && typeof wrap.animate === 'function' && !garageEl.hidden;
  if (!motion) {
    resetGaragePan();
    showSwitchView('device');
    openViewWindow('device'); // NAS: "Platten" (script.js)
    garageCam.busy = false;
    return true;
  }
  setCamLock(true);
  releaseGaragePan(50);
  setTimeout(() => playGarageZoomIn('device'), 120);
  return true;
}

// Mitte: Front groß, Wisch-Leinwand, Infozeile. Nur bei Änderungen neu.
function renderDeviceView(force = false) {
  const wrap = getDeviceWrapper();
  const device = getViewDevice();
  if (!wrap || !device) return;
  const big = wrap.querySelector('.device-big');
  big.dataset.type = device.type; // Seitenverhältnis (CSS)
  if (device.type === 'nas') {
    renderNasView(wrap, big, device, force);
    return;
  }
  if (device.type === 'ups') {
    renderUpsView(wrap, big, device, force); // usv.js
    return;
  }
  wrap.querySelector('.device-tray').innerHTML = '';
  if (force || deviceView.key !== `${device.type}:${device.at}`) {
    deviceView.key = `${device.type}:${device.at}`;
    big.innerHTML = `${getDeviceFaceHtml(device, true)}<canvas class="fan-wipe" aria-hidden="true"></canvas>`;
    deviceView.wipe = null;
  }
  setDeviceLook(big, device);
  const dust = getDust(device);
  const clean = Math.round((1 - dust) * 100);
  wrap.querySelector('.device-stats').innerHTML = `
        <div class="info-item"><span class="rate-label">Produktion</span><span class="rate-value">+${formatDevicePercent(FAN_BONUS * getFanPower(device))} %</span></div>
        <div class="info-item${dust > 0.5 ? ' is-short' : ''}"><span class="rate-label">Filter</span><span class="rate-value">${clean} % frei</span></div>`;
  wrap.querySelector('.device-hint').textContent = dust > FAN_CLEAN_LEFT
    ? 'Wisch den Staub mit gedrückter Maustaste weg.'
    : 'Sauber. Der Dschungel arbeitet schon am nächsten Staub.';
  drawFanDust(device);
}

/* Staub auf der Leinwand: feste Flecken (gleiches Muster bei jedem Öffnen),
 * so dicht wie der Staub gerade ist. Gewischt wird mit destination-out. */
function drawFanDust(device) {
  const canvas = getDeviceWrapper().querySelector('.fan-wipe');
  if (!canvas || deviceView.wipe) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.offsetWidth * scale);
  canvas.height = Math.round(canvas.offsetHeight * scale);
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const dust = getDust(device);
  ctx.clearRect(0, 0, w, h);
  deviceView.wipe = { ctx, w, h, start: dust, drawing: false };
  if (dust <= FAN_CLEAN_LEFT) return;
  let seed = 7;
  const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  ctx.globalAlpha = Math.min(1, 0.35 + dust * 0.75);
  for (let i = 0; i < 260; i++) {
    const x = (0.08 + rand() * 0.86) * w;
    const y = (0.06 + rand() * 0.88) * h;
    const r = (0.02 + rand() * 0.05) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = 90 + Math.round(rand() * 40);
    g.addColorStop(0, `rgba(${tone + 20}, ${tone + 8}, ${tone - 18}, 0.9)`);
    g.addColorStop(1, `rgba(${tone}, ${tone - 6}, ${tone - 30}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (dust > 0.4) { // ein paar Blätter, der Dschungel lässt grüßen
    for (let i = 0; i < 7; i++) {
      const x = (0.12 + rand() * 0.78) * w;
      const y = (0.2 + rand() * 0.6) * h;
      const s = (0.025 + rand() * 0.02) * w;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI * 2);
      ctx.fillStyle = `rgba(${60 + Math.round(rand() * 30)}, ${110 + Math.round(rand() * 40)}, 40, 0.95)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

/* Wischen wie mit einem Tuch: weiche Tupfer entlang der Mausbahn (innen
 * kräftig, am Rand auslaufend). So bleibt kein harter, abgeschnittener Rand
 * stehen, und mehrmals über dieselbe Stelle wischt sie nach und nach sauber. */
function wipeStamp(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  g.addColorStop(0.5, 'rgba(0, 0, 0, 0.35)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function wipeAt(event) {
  const wipe = deviceView.wipe;
  if (!wipe) return;
  const { ctx } = wipe;
  const rect = ctx.canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * wipe.w;
  const y = ((event.clientY - rect.top) / rect.height) * wipe.h;
  const r = wipe.h * 0.42; // gut ein Drittel der Höhe: ein Tuch, kein Radiergummi
  const from = wipe.last || { x, y };
  const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (r * 0.25)));
  ctx.globalCompositeOperation = 'destination-out';
  for (let k = wipe.last ? 1 : 0; k <= steps; k++) {
    wipeStamp(ctx, from.x + ((x - from.x) * k) / steps, from.y + ((y - from.y) * k) / steps, r);
  }
  ctx.globalCompositeOperation = 'source-over';
  wipe.last = { x, y };
}

// Wie viel Staub liegt noch? (mittlere Deckkraft, grob gerastert: halb gewischt zählt halb)
function measureDustLeft() {
  const { ctx, w, h } = deviceView.wipe;
  const data = ctx.getImageData(0, 0, w, h).data;
  let covered = 0;
  let total = 0;
  for (let y = 0; y < h; y += 6) {
    for (let x = 0; x < w; x += 6) {
      total++;
      covered += data[(y * w + x) * 4 + 3] / 255;
    }
  }
  return total ? covered / total : 0;
}

// Maustaste los: Staub neu berechnen, ganz sauber gibt den vollen Bonus
function finishWipe() {
  const wipe = deviceView.wipe;
  const device = getViewDevice();
  if (!wipe || !wipe.drawing || !device) return;
  wipe.drawing = false;
  wipe.last = null;
  if (wipe.start <= FAN_CLEAN_LEFT) return;
  // Bedeckung am Anfang entspricht dem Staub beim Öffnen: anteilig umrechnen
  if (wipe.base === undefined) wipe.base = Math.max(0.2, wipe.coverStart);
  const left = Math.min(1, measureDustLeft() / wipe.base);
  const before = getDust(device);
  let dust = Math.min(before, wipe.start * left);
  const done = dust <= FAN_CLEAN_LEFT || left <= 0.12; // ein Hauch am Rand zählt nicht
  if (done) dust = 0;
  device.cleanAt = Date.now() - dust * FAN_DUST_MS;
  saveGame();
  if (done) {
    wipe.start = 0;
    const canvas = wipe.ctx.canvas; // der letzte Hauch verblasst sanft statt schlagartig
    const clear = () => { wipe.ctx.clearRect(0, 0, wipe.w, wipe.h); canvas.style.opacity = ''; };
    if (!reduceMotion.matches && typeof canvas.animate === 'function') {
      canvas.style.opacity = '0';
      canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-out' }).onfinish = clear;
    } else clear();
    playSound('reward');
    const big = getDeviceWrapper().querySelector('.device-big');
    if (!reduceMotion.matches && typeof big.animate === 'function') {
      big.animate([{ filter: 'brightness(1.5) drop-shadow(0 0 18px #67e8f9)' }, { filter: 'none' }], { duration: 900, easing: 'ease-out' });
    }
    floatGarageGain(getDeviceWrapper().querySelector('.device-below'), `+${formatDevicePercent(FAN_BONUS)} % Produktion`, 'is-device');
  }
  renderDeviceView();
  updateUI();
}


function initDevices() {
  initNasView(getDeviceWrapper());
  initUpsView(getDeviceWrapper()); // usv.js
  // Klick im Rack: heranzoomen (im Bearbeitungsmodus fängt bearbeiten.js vorher ab)
  garageSceneEl.addEventListener('click', (event) => {
    const el = event.target.closest('.rack-device');
    if (!el || placing || garageCam.busy || rackFx.busy) return;
    zoomToDevice(Number(el.dataset.device));
  });
  const wrap = getDeviceWrapper();
  wrap.addEventListener('pointerdown', (event) => {
    const wipe = deviceView.wipe;
    if (!event.target.closest('.fan-wipe') || !wipe || wipe.start <= FAN_CLEAN_LEFT) return;
    event.preventDefault();
    if (wipe.coverStart === undefined) wipe.coverStart = measureDustLeft();
    wipe.drawing = true;
    wipe.last = null;
    try { event.target.setPointerCapture(event.pointerId); } catch (error) { /* ohne Zeiger-Fang geht es auch */ }
    wipeAt(event);
  });
  wrap.addEventListener('pointermove', (event) => {
    if (deviceView.wipe && deviceView.wipe.drawing) wipeAt(event);
  });
  ['pointerup', 'pointercancel'].forEach((type) => wrap.addEventListener(type, finishWipe));
}
