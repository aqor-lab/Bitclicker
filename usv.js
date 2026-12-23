/* =========================================================
 * USV (Gerät aus geraete.js, 4 HE, eine pro Rack)
 * (geladen nach nas.js und vor bearbeiten.js und script.js)
 *
 *  - Wirkung: Solange ihr Akku lebt, takten alle Switches in ihrem Rack höher.
 *    Ihr Übertaktungs-Bonus und seine Grenze wachsen um UPS_BOOST
 *    (getUpsOcFactor; script.js rechnet damit in getRawMainRate und
 *    getParkedRawRate). Der Boost bleibt voll, bis der Akku leer ist.
 *  - device.battery = { born, life } oder null (Fach leer). Der Akku altert nur,
 *    solange das Spiel läuft (loadAwayMs schiebt beim Laden alles nach vorn).
 *    Ist er leer, ist der Boost weg, kaputt geht nichts.
 *  - Ersatzakkus kauft man im Shop (Seite „Zubehör“, UPS_BATTERY_PRODUCT), sie
 *    liegen im Fach unter der USV (state.rack.batteries).
 *  - In der Ansicht: leeren Akku anklicken = herausziehen; Akku aus dem Fach auf
 *    den Schacht ziehen = einsetzen. Ein noch lebender alter Akku wird dabei nach
 *    Zustand verkauft (wie die Platten). Danach lädt die USV sichtbar hoch.
 * ========================================================= */
const UPS_WARN_SHARE = 0.2;   // darunter leuchtet der Akku gelb
const UPS_CHARGE_MS = 1800;   // Hochladen nach dem Einsetzen (nur Show)
const UPS_INSERT_MS = 340;
const UPS_CELLS = 5;
let upsRefundDue = 0; // Rubys für eine USV, die beim Kauf verloren ging (racks.js, init in script.js)

const UPS_BATTERY_PRODUCT = {
  id: 'ups-battery',
  batteryItem: true,
  site: 'jungle',
  name: 'Pablo USV-Akku',
  description: 'Hot-swap battery pack for the Pablo UPS.',
  kicker: 'Akku · USV',
  rubyCost: UPS_BATTERY_PRICE,
  offer: {
    specs: [
      `Hält etwa ${Math.round(UPS_BATTERY_MS / 3600000)} Stunden Spielzeit, dann ist er leer`,
      'Altert nur, solange du spielst',
      'Landet im Fach unter deiner USV. Dort auf den Schacht ziehen.',
    ],
    warn: 'Schwer. Sehr schwer. Mit den Beinen heben.',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Der Akku landet im Fach unter deiner USV.',
  shop: {
    slug: 'usv-akku',
    tagline: 'Frischer Saft für die USV.',
    long: [
      'Ein Bleiakku im Einschub mit Griff. Rein, klack, fertig.',
      'Zieh ihn in der Ansicht deiner USV auf den Schacht. Ein alter, noch lebender Akku wird dabei nach Zustand verkauft.',
    ],
    specs: [
      ['Haltbarkeit', `etwa ${Math.round(UPS_BATTERY_MS / 3600000)} Stunden Spielzeit`],
      ['Passt in', 'Pablo USV 4 HE'],
    ],
  },
};

/* ----- Akku und Wirkung ----- */
const newBattery = (now = Date.now()) => ({ born: now, life: Math.round(UPS_BATTERY_MS * (0.9 + Math.random() * 0.2)) });
const getBatteryHealth = (battery, now = Date.now()) => (battery ? Math.min(1, Math.max(0, (battery.born + battery.life - now) / battery.life)) : 0);
const isUpsOn = (device) => getBatteryHealth(device.battery) > 0;
function getBatteryWear(battery) {
  const used = 1 - getBatteryHealth(battery);
  return WEAR[used < 1 / 3 ? 0 : used < 2 / 3 ? 1 : 2]; // bearbeiten.js
}

function createUpsDevice(type, at) {
  return { type, at, battery: newBattery(), chargeAt: 0 };
}

// 'ok' | 'low' (gelb) | 'dead' (leer) | 'out' (Schacht leer) | 'charge' (lädt gerade hoch)
function getUpsState(device, now = Date.now()) {
  if (!device.battery) return 'out';
  if (device.chargeAt > now) return 'charge';
  const health = getBatteryHealth(device.battery, now);
  if (health <= 0) return 'dead';
  return health < UPS_WARN_SHARE ? 'low' : 'ok';
}

// Faktor auf den Übertaktungs-Bonus eines Switches an Stelle index (Einschub)
function getUpsOcFactor(index) {
  if (index === null || index === undefined || !state.rack || !isChapter2()) return 1;
  const devices = getDevices();
  if (!devices.length) return 1;
  const rack = getDeviceRack(index);
  return devices.some((device) => device.type === 'ups' && isUpsOn(device) && getDeviceRack(device.at) === rack) ? 1 + UPS_BOOST : 1;
}
const getMainUpsFactor = () => (state.rack ? getUpsOcFactor(state.rack.main) : 1);
const hasUps = () => getDevices().some((device) => device.type === 'ups');
// Switches, die diese USV gerade stärkt
const countUpsSwitches = (device) => state.rack.units.filter((unit, i) => unit && getDeviceRack(i) === getDeviceRack(device.at)).length;

// Zustand fürs Rack-Bild: neu zeichnen nur in 5-%-Schritten
const getUpsLookKey = (device) => `${getUpsState(device)}:${Math.ceil(getBatteryHealth(device.battery) * 20)}`;

// Laden (aus loadRackDevices)
function loadUpsDevice(device, raw) {
  const now = Date.now();
  if (raw.battery === null) device.battery = null;
  else if (raw.battery && Number.isFinite(raw.battery.born) && Number.isFinite(raw.battery.life) && raw.battery.life > 0) {
    device.battery = { born: Math.min(raw.battery.born + loadAwayMs, now), life: raw.battery.life };
  }
}

/* ----- Fach (state.rack.batteries) ----- */
function loadBatteryStock(rack, saved) {
  const count = saved.batteries;
  rack.batteries = Number.isInteger(count) && count > 0 ? Math.min(count, 99) : 0;
}
const getBatteryStock = () => (state.rack && state.rack.batteries) || 0;
function addBatteries(count) {
  state.rack.batteries = Math.min(99, getBatteryStock() + count);
}
// USV verkauft: ein noch lebender Akku kommt ins Fach
function returnUpsBattery(device) {
  if (isUpsOn(device)) addBatteries(1);
}

/* ----- Bild: Front der USV, 720 × 392 (4 HE) -----
 * Links der Akkuschacht (data-ups-bay) mit dem Akku, rechts Display, Lastanzeige
 * und Lampen. big: große Fassung (leerer Schacht gestrichelt). */
function batterySvg(health, mode) {
  const lit = Math.ceil(health * UPS_CELLS);
  const color = mode === 'dead' ? '#f43f5e' : health < UPS_WARN_SHARE ? '#fbbf24' : '#34d399';
  const cells = Array.from({ length: UPS_CELLS }, (_, k) => {
    const on = UPS_CELLS - k <= lit; // von unten nach oben
    return `<rect class="ups-cell${on ? ' is-on' : ''}" style="--k:${UPS_CELLS - 1 - k}" x="150" y="${70 + k * 34}" width="44" height="26" rx="3" fill="${on ? color : '#151d26'}"/>`;
  }).join('');
  return `<rect width="216" height="336" rx="10" fill="#26303b" stroke="#05080b" stroke-width="3"/>
      <rect x="10" y="10" width="196" height="40" rx="6" fill="#151c24"/><path d="M70 30H146" stroke="#3a4754" stroke-width="10" stroke-linecap="round"/>
      <rect x="18" y="66" width="118" height="168" rx="6" fill="#f5c518"/><path d="M18 120H136M18 132H136" stroke="#111" stroke-width="7"/>
      <path d="M66 82 52 112H74L62 144 92 104H70L82 82Z" fill="#111"/>
      <text x="77" y="172" text-anchor="middle" class="ups-label is-dark">12V</text><text x="77" y="198" text-anchor="middle" class="ups-label is-dark">9 Ah</text>
      <rect x="146" y="64" width="52" height="174" rx="5" fill="#0b1117"/>${cells}
      <rect x="18" y="254" width="180" height="62" rx="8" fill="#1a222b"/><rect x="48" y="272" width="120" height="26" rx="13" fill="#0b1117" stroke="#3a4754" stroke-width="3"/>`;
}

function upsFaceHtml(device, big = false) {
  const mode = getUpsState(device);
  const health = getBatteryHealth(device.battery);
  const on = mode === 'ok' || mode === 'low' || mode === 'charge';
  const bay = device.battery
    ? `<g class="ups-bay is-battery is-${mode}" data-ups-bay="1" transform="translate(24 28)">${batterySvg(mode === 'charge' ? 1 : health, mode)}</g>`
    : `<g class="ups-bay is-empty" data-ups-bay="1" transform="translate(24 28)"><rect width="216" height="336" rx="10" fill="#05080b" stroke="${big ? '#67e8f9' : '#1d262f'}" stroke-width="3" stroke-dasharray="${big ? '10 8' : '0'}"/>
        <path d="M60 300H156" stroke="#1d262f" stroke-width="6" stroke-linecap="round"/></g>`;
  const pct = Math.round(health * 100);
  const lcdTop = { ok: `BOOST ×${(1 + UPS_BOOST).toLocaleString('de-DE')}`, low: `BOOST ×${(1 + UPS_BOOST).toLocaleString('de-DE')}`, charge: 'LÄDT …', dead: 'AKKU LEER', out: 'KEIN AKKU' }[mode];
  const lcdBottom = mode === 'out' ? 'BITTE EINSETZEN' : mode === 'charge' ? 'AKKU 100 %' : `AKKU ${pct} %`;
  const load = Array.from({ length: 10 }, (_, k) => `<rect class="ups-load" style="--k:${k}" x="${300 + k * 38}" y="206" width="30" height="22" rx="3"/>`).join('');
  const lamp = (x, label, lit, cls) => `<circle class="ups-lamp${lit ? ` ${cls}` : ''}" cx="${x}" cy="282" r="9"/><text x="${x}" y="314" text-anchor="middle" class="ups-label">${label}</text>`;
  return `<svg class="ups-face${big ? ' is-big' : ''} is-${mode}" viewBox="0 0 720 392" preserveAspectRatio="none" aria-hidden="true">
    <rect x="2" y="2" width="716" height="388" rx="10" fill="#1c252e" stroke="#4c5c69" stroke-width="3"/><path d="M10 5H710" stroke="#9db2c2" stroke-width="2" opacity="0.5"/>
    ${bay}
    <rect x="292" y="28" width="404" height="150" rx="10" fill="#071016" stroke="#26343f" stroke-width="3"/>
    <text x="494" y="96" text-anchor="middle" class="ups-lcd is-top">${lcdTop}</text>
    <text x="494" y="148" text-anchor="middle" class="ups-lcd">${lcdBottom}</text>
    <g class="ups-meter${on ? ' is-on' : ''}">${load}</g>
    ${lamp(330, 'NETZ', true, 'is-green')}${lamp(430, 'AKKU', Boolean(device.battery), mode === 'dead' ? 'is-red' : mode === 'low' ? 'is-yellow' : 'is-green')}${lamp(530, 'BOOST', on, 'is-cyan')}
    <circle class="ups-power${on ? ' is-on' : ''}" cx="640" cy="282" r="22"/><path d="M640 268V282M630 274A14 14 0 1 0 650 274" fill="none" stroke="#0b1117" stroke-width="4" stroke-linecap="round"/>
    <text x="704" y="378" text-anchor="end" class="server-brand">PABLO</text><text x="300" y="378" class="fan-label">UPS 3000</text></svg>`;
}

// Kleiner Akku als Bild (Fach, Shop, Ziehen)
const batteryIconHtml = () => `<svg class="battery-icon" viewBox="0 0 216 336" aria-hidden="true">${batterySvg(1, 'ok')}</svg>`;

/* ----- Ansicht ----- */
const UPS_HINTS = {
  ok: 'Sauberer Strom, die Switches in diesem Rack takten höher. Der Akku altert, solange du spielst.',
  low: 'Der Akku wird schwach. Zieh rechtzeitig einen neuen aus dem Fach auf den Schacht.',
  dead: 'Der Akku ist leer, der Boost ist weg. Klick ihn an, um ihn herauszuziehen, oder zieh gleich einen neuen drauf.',
  out: 'Der Schacht ist leer. Zieh einen Akku aus dem Fach hinein.',
  charge: 'Die USV lädt hoch …',
};

function renderUpsView(wrap, big, device, force) {
  const mode = getUpsState(device);
  const key = `ups:${device.at}:${getUpsLookKey(device)}`;
  if ((force || deviceView.key !== key) && !deviceView.drag && !deviceView.inserting && !deviceView.pulling) {
    deviceView.key = key;
    big.innerHTML = upsFaceHtml(device, true);
    deviceView.wipe = null;
  }
  const health = getBatteryHealth(device.battery);
  const left = device.battery ? Math.max(0, device.battery.born + device.battery.life - Date.now()) : 0;
  wrap.querySelector('.device-stats').innerHTML = `
        <div class="info-item"><span class="rate-label">Übertaktung</span><span class="rate-value">${isUpsOn(device) ? `×${(1 + UPS_BOOST).toLocaleString('de-DE')}` : 'aus'}</span></div>
        <div class="info-item"><span class="rate-label">Switches</span><span class="rate-value">${countUpsSwitches(device)}</span></div>
        <div class="info-item${mode === 'ok' || mode === 'charge' ? '' : ' is-short'}"><span class="rate-label">Akku</span><span class="rate-value">${device.battery ? `${Math.round(health * 100)} %` : 'fehlt'}</span></div>
        <div class="info-item"><span class="rate-label">Hält noch</span><span class="rate-value">${left > 0 ? formatMinutes(left) : '–'}</span></div>`;
  wrap.querySelector('.device-hint').textContent = UPS_HINTS[mode] + (getBatteryStock() || mode === 'ok' || mode === 'charge' ? '' : ' Ersatzakkus gibt es im Shop unter „Zubehör“.');
  renderBatteryTray(wrap);
}

function renderBatteryTray(wrap) {
  const tray = wrap.querySelector('.device-tray');
  const count = getBatteryStock();
  const key = `ups${count}`;
  if (deviceView.drag || tray.dataset.key === key) return;
  tray.dataset.key = key;
  tray.innerHTML = count ? `<div class="disk-tray" role="list" aria-label="Fach mit Akkus">
      <button type="button" class="disk-chip battery-chip" role="listitem" aria-label="USV-Akku, ${count} im Fach: auf den Schacht ziehen (Enter setzt ihn ein)">
      ${batteryIconHtml()}<span><b>USV-Akku</b><small>× ${count}</small></span></button></div>` : '';
}

// Leeren Akku anklicken: Er fährt nach unten heraus, der Schacht ist leer
function pullUpsBattery(bayEl) {
  const device = getViewDevice();
  if (!device || !device.battery || isUpsOn(device) || deviceView.pulling) return;
  deviceView.pulling = true;
  playSound('slideOut');
  const done = () => {
    deviceView.pulling = false;
    device.battery = null;
    saveGame();
    renderDeviceView(true);
  };
  if (!motionOk(bayEl)) { done(); return; }
  bayEl.animate([
    { translate: '0 0', opacity: 1 },
    { translate: '0 24px', opacity: 1, offset: 0.35 },
    { translate: '0 420px', opacity: 0 },
  ], { duration: 700, easing: 'cubic-bezier(0.4, 0, 0.7, 0.2)', fill: 'forwards' }).onfinish = done;
}

// Neuen Akku einsetzen. Ein noch lebender alter wird nach Zustand verkauft.
function putUpsBattery(silent = false) {
  const device = getViewDevice();
  if (!device || device.type !== 'ups' || !getBatteryStock()) return false;
  let refund = null;
  if (isUpsOn(device)) {
    const value = Math.floor(UPS_BATTERY_PRICE * getBatteryWear(device.battery).share);
    state.rubies += value;
    if (value) refund = `+${formatRubies(value)}`;
  }
  state.rack.batteries--;
  device.battery = newBattery();
  device.chargeAt = Date.now() + UPS_CHARGE_MS;
  if (!silent) playSound('diskIn');
  saveGame();
  renderDeviceView(true);
  updateUI();
  if (refund) floatGarageGain(getDeviceWrapper().querySelector('.device-below'), refund, 'is-ruby');
  playUpsCharge(device);
  return true;
}

/* Nach dem Einsetzen: Nachfedern, dann füllen sich die Zellen von unten nach
 * oben mit steigenden Tönen, die Lastanzeige läuft an, zum Schluss ein Ping,
 * ein Leuchten und die Wirkung als Zahl. */
function playUpsCharge(device) {
  const big = getDeviceWrapper().querySelector('.device-big');
  const bay = big && big.querySelector('.ups-bay');
  const face = big && big.querySelector('.ups-face');
  if (face) face.classList.add('is-charging');
  if (motionOk(bay)) {
    bay.animate([{ translate: '0 -8px' }, { translate: '0 3px', offset: 0.45 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
    big.animate([{ translate: '0 0' }, { translate: '0 3px', offset: 0.3 }, { translate: '0 0' }], { duration: 190, easing: 'ease-out' });
  }
  playSound('upsCharge'); // ton.js: fünf steigende Töne, dann ein Ping
  setTimeout(() => {
    if (getViewDevice() !== device) return;
    renderDeviceView(true);
    const glow = getDeviceWrapper().querySelector('.device-big');
    if (motionOk(glow)) glow.animate([{ filter: 'brightness(1.35) drop-shadow(0 0 22px #67e8f9)' }, { filter: 'none' }], { duration: 1000, easing: 'ease-out' });
    floatGarageGain(getDeviceWrapper().querySelector('.device-below'), `Übertaktung ×${(1 + UPS_BOOST).toLocaleString('de-DE')}`, 'is-device');
    updateUI();
  }, UPS_CHARGE_MS);
}

/* Ziehen: wie bei den Platten (nas.js). Eine Kopie des Akkus folgt der Maus;
 * über dem Schacht rastet sie seitlich ein, losgelassen gleitet sie hinein. */
const getUpsBayEl = () => getDeviceWrapper().querySelector('.device-big .ups-bay');
function isOverUpsBay(event) {
  const el = getUpsBayEl();
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return event.clientX > r.left - r.width * 0.3 && event.clientX < r.right + r.width * 0.3
    && event.clientY > r.top - r.height * 0.3 && event.clientY < r.bottom + r.height * 0.5;
}

function startBatteryDrag(event, chip) {
  const ghost = document.createElement('div');
  ghost.className = 'nas-drag';
  ghost.innerHTML = batteryIconHtml();
  const bay = getUpsBayEl();
  const size = bay.getBoundingClientRect();
  ghost.style.width = `${size.width}px`;
  ghost.style.height = `${size.height}px`;
  document.body.appendChild(ghost);
  chip.classList.add('is-dragging');
  deviceView.drag = { ghost, chip, ups: true, w: size.width, h: size.height };
  moveBatteryDrag(event);
}

function moveBatteryDrag(event) {
  const { drag } = deviceView;
  if (!drag || !drag.ups) return;
  const over = isOverUpsBay(event);
  const r = getUpsBayEl().getBoundingClientRect();
  const x = over ? r.left : event.clientX - drag.w / 2;
  const now = performance.now();
  if (Boolean(drag.over) !== over) {
    drag.glideUntil = now + 90;
    if (over) playSound('tap');
  }
  drag.over = over;
  drag.ghost.style.transition = now < (drag.glideUntil || 0) ? 'transform 0.09s ease-out' : 'none';
  drag.ghost.style.transform = `translate(${x}px, ${event.clientY - drag.h / 2}px)`;
  getUpsBayEl().classList.toggle('is-target', over);
}

function endBatteryDrag(event) {
  const { drag } = deviceView;
  if (!drag || !drag.ups) return;
  deviceView.drag = null;
  const bay = getUpsBayEl();
  const finish = () => {
    drag.ghost.remove();
    drag.chip.classList.remove('is-dragging');
  };
  bay.classList.remove('is-target');
  if (isOverUpsBay(event)) {
    insertBatteryAnimated(drag, bay);
    return;
  }
  const home = drag.chip.getBoundingClientRect();
  if (!motionOk(drag.ghost)) { finish(); return; }
  drag.ghost.animate([
    { transform: drag.ghost.style.transform },
    { transform: `translate(${home.left + home.width / 2 - drag.w / 2}px, ${home.top + home.height / 2 - drag.h / 2}px)`, opacity: 0.3 },
  ], { duration: 300, easing: 'ease-in', fill: 'forwards' }).onfinish = finish;
}

// Der Akku gleitet unter den Schacht, schiebt sich hinein und rastet ein.
// Ein alter Akku fährt vorher nach unten heraus.
function insertBatteryAnimated(drag, bayEl) {
  const device = getViewDevice();
  const finish = () => {
    drag.ghost.remove();
    drag.chip.classList.remove('is-dragging');
  };
  if (!device || !motionOk(drag.ghost)) {
    putUpsBattery();
    finish();
    return;
  }
  const r = bayEl.getBoundingClientRect();
  const at = (y) => `translate(${r.left}px, ${y}px)`;
  deviceView.inserting = true;
  drag.ghost.style.transition = 'none';
  drag.ghost.style.width = `${r.width}px`;
  drag.ghost.style.height = `${r.height}px`;
  if (device.battery) bayEl.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 60px', opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
  playSound('diskIn');
  drag.ghost.animate([
    { transform: drag.ghost.style.transform, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    { transform: at(r.top + r.height * 0.2), offset: 0.42, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' },
    { transform: at(r.top) },
  ], { duration: UPS_INSERT_MS, fill: 'forwards' }).onfinish = () => {
    deviceView.inserting = false;
    putUpsBattery(true);
    finish();
  };
}

function initUpsView(wrap) {
  wrap.addEventListener('click', (event) => {
    const device = getViewDevice();
    if (!device || device.type !== 'ups') return;
    const bay = event.target.closest('.device-big .ups-bay');
    if (bay) {
      if (device.battery && !isUpsOn(device)) pullUpsBattery(bay);
      return;
    }
    // Tastatur: Enter auf dem Akku im Fach setzt ihn ein
    if (event.target.closest('.battery-chip') && event.detail === 0) putUpsBattery();
  });
  wrap.addEventListener('pointerdown', (event) => {
    const chip = event.target.closest('.battery-chip');
    if (!chip || deviceView.drag || deviceView.inserting) return;
    event.preventDefault();
    startBatteryDrag(event, chip);
  });
  window.addEventListener('pointermove', moveBatteryDrag);
  window.addEventListener('pointerup', endBatteryDrag);
  window.addEventListener('pointercancel', endBatteryDrag);
}
