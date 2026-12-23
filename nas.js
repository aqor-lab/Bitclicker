/* =========================================================
 * NAS mit Festplatten (Gerät aus geraete.js, 2 HE, eins pro Rack)
 * (geladen nach geraete.js und vor bearbeiten.js und script.js)
 *
 *  - device.disks: acht Schächte, je { kind, born, life, dead } oder null (leer).
 *  - Jede Platte hat ihre eigene Lebenszeit (DISK_TYPES[kind].life, ±20 %).
 *    Ist sie abgelaufen, stirbt sie (dead). Bremse: Höchstens alle
 *    NAS_FAIL_GAP_MS stirbt eine (lastFailAt). Offline altert nichts
 *    (loadAwayMs schiebt beim Laden alles nach vorn). Im letzten
 *    Fünftel ihrer Zeit leuchtet ihre Lampe gelb (NAS_WARN_SHARE).
 *  - Wirkung: Jede lebende Platte trägt ihren Teil bei (rub / bit je Sorte,
 *    1 = Standard). Zusammen: +NAS_BONUS Rubys aller Kunden mal Summe rub / 8
 *    (getDeviceRubyFactor) und +NAS_BIT_BONUS Produktion mal Summe bit / 8
 *    (getNasBitBonus, steckt in getDeviceFactor). Ist eine Platte tot, ein
 *    Schacht leer oder läuft der Neuaufbau, bleibt nur NAS_DEGRADED davon.
 *  - Platten kauft man im Shop (Website, Seite "Zubehör", wie die Kabel), immer
 *    für Rubys (DISK_PRODUCTS). Sie liegen im Inventar (state.rack.disks) und in
 *    der NAS-Ansicht unten im Fach. Spar-Platten sind gratis und liegen immer bereit.
 *  - In der Ansicht: tote Platte anklicken = herausziehen; Platte aus dem Fach
 *    auf einen Schacht ziehen = einstecken (leer/tot) oder tauschen (die alte
 *    wird nach Zustand verkauft: 100 / 75 / 50 %, wie im Bearbeitungsmodus).
 *    Danach baut sich das RAID neu auf (NAS_REBUILD_MS).
 * ========================================================= */
const MINUTE_MS = 60 * 1000;
const NAS_FAIL_GAP_MS = 17 * MINUTE_MS;
const NAS_WARN_SHARE = 0.2;
const NAS_BIT_BONUS = 0.06; // +6 % Produktion, wenn alle acht Platten Standard-Tempo (bit 1) haben

// rub / bit: Wirkung auf Rubys / Bits (1 = Standard). stars: [Rubys, Bits, Haltbarkeit] von 5.
// Preise in Rubys, vorläufig (Balancing kommt gesammelt)
const DISK_TYPES = {
  spar: { name: 'Spar-Platte', rub: 0.6, bit: 0.3, life: 120 * MINUTE_MS, stars: [1, 1, 1], color: '#6b7280', free: true,
    text: 'Liegt dem NAS bei, so viele du willst. Langsam und kurzlebig, aber gratis.' },
  blue: { name: 'Pablo Blue', rub: 1, bit: 1, life: 360 * MINUTE_MS, stars: [2, 2, 2], color: '#3b82f6', price: 10000,
    tagline: 'Die solide Mitte.',
    warn: 'Klackert leise. Das ist normal, sagt der Hersteller.',
    text: 'Macht nichts falsch, begeistert aber auch niemanden. Etwas mehr Rubys, etwas mehr Bits.' },
  red: { name: 'Pablo Red NAS', rub: 1.5, bit: 0.5, life: 960 * MINUTE_MS, stars: [4, 1, 4], color: '#ef4444', price: 20000,
    tagline: 'Für Dauerbetrieb gebaut.',
    warn: 'Langweilig. Absichtlich.',
    text: 'Hält ewig und bewahrt die Backups deiner Kunden sicher auf. Die zahlen dafür gern mehr Rubys.' },
  black: { name: 'Pablo Black', rub: 0.5, bit: 1.7, life: 240 * MINUTE_MS, stars: [1, 4, 2], color: '#334155', price: 20000,
    tagline: 'Schnell und launisch.',
    warn: 'Wird warm. Und manchmal beleidigt.',
    text: 'Schiebt Daten so schnell, dass deine Switches mehr Bits schaffen. Wer Tempo will, tauscht eben öfter.' },
  ssd: { name: 'Pablo SSD', rub: 1.6, bit: 1.6, life: 600 * MINUTE_MS, stars: [5, 5, 3], color: '#a855f7', price: 40000,
    tagline: 'Keine Mechanik, kein Klackern.',
    warn: 'Teuer. Sehr teuer. Aber schnell.',
    text: 'Sehr schnell und ziemlich ausdauernd. Mehr Rubys und mehr Bits zugleich.' },
  // Spezialplatten: wenig Tempo, dafür eine Besonderheit (special). Die erste
  // ihrer Sorte wirkt voll, die zweite halb, danach zählt nur noch ihr Tempo
  // (DISK_SPECIAL_STEPS, über alle NAS zusammen; getDiskSpecial)
  archive: { name: 'Archiv-Platte', rub: 0.5, bit: 0.2, life: 1440 * MINUTE_MS, stars: [1, 1, 5], color: '#14b8a6', price: 15000,
    special: { value: 0.25, text: 'Stammkunden-Sterne kommen 25 % schneller' },
    tagline: 'Vergisst nie etwas.',
    warn: 'Langsam. Sehr langsam. Aber sie erinnert sich an jeden Kunden.',
    text: 'Bewahrt die Verlaufsdaten deiner Kunden auf. Die fühlen sich wiedererkannt und werden schneller Stammkunden.' },
  turbo: { name: 'Turbo-Cache', rub: 0.6, bit: 1.1, life: 240 * MINUTE_MS, stars: [1, 3, 2], color: '#f97316', price: 15000,
    special: { value: 0.1, text: '+10 % Bits pro Klick' },
    tagline: 'Jeder Klick zählt mehr.',
    warn: 'Puffert alles. Auch Dinge, die man lieber vergessen hätte.',
    text: 'Ein schneller Zwischenspeicher: Was du per Hand anschiebst, kommt schneller durch.' },
  cool: { name: 'Kühl-Platte', rub: 0.8, bit: 0.8, life: 480 * MINUTE_MS, stars: [2, 2, 3], color: '#67e8f9', price: 15000,
    special: { value: 0.2, text: 'Hitze-Bremse 20 % schwächer' },
    tagline: 'Läuft auf Sparflamme.',
    warn: 'Fühlt sich kalt an. Bitte nicht als Kühlpack benutzen.',
    text: 'Dreht langsam und hält die Luft im Rack kühler. Deine Switches verlieren weniger an die Hitze.' },
  luck: { name: 'Glücks-Platte', rub: 0.8, bit: 0.6, life: 240 * MINUTE_MS, stars: [2, 1, 2], color: '#22c55e', price: 25000,
    special: { value: 0.002, text: 'Kleine Chance auf einen Blue Ruby, wenn ein Kunde zahlt' },
    tagline: 'Mit Kleeblatt auf dem Etikett.',
    warn: 'Garantie gilt nur bei Vollmond. Ungefähr.',
    text: 'Niemand weiß genau warum, aber manchmal fällt beim Bezahlen ein Blue Ruby heraus. Höchstens einer pro Stunde.' },
  gold: { name: 'Goldene Platte', rub: 1.4, bit: 1.4, life: 1200 * MINUTE_MS, stars: [4, 4, 5], color: '#eab308', price: 100000,
    special: { value: 0, text: 'Glänzt golden. Sonst nichts. Prestige.' },
    tagline: 'Weil du es kannst.',
    warn: 'Echtes Gold? Frag lieber nicht.',
    text: 'Stark, langlebig und vor allem golden. Jeder, der an deinem Rack vorbeigeht, soll es sehen.' },
};
const DISK_IDS = Object.keys(DISK_TYPES);
const DISK_SHOP_IDS = DISK_IDS.filter((id) => !DISK_TYPES[id].free);

// Produkte im Shop (Seite "Zubehör"): Kauf legt die Platte ins Inventar (buyRackProduct in script.js)
const diskStarText = (count) => `${'★'.repeat(count)}${'☆'.repeat(5 - count)}`;
const DISK_PRODUCTS = DISK_SHOP_IDS.map((kind) => {
  const spec = DISK_TYPES[kind];
  return {
    id: `disk-${kind}`,
    diskKind: kind,
    diskItem: true,
    site: 'jungle',
    name: spec.name,
    description: '3.5" NAS drive.',
    kicker: 'Festplatte · 3,5"',
    rubyCost: spec.price,
    offer: {
      specs: [
        `Rubys ${diskStarText(spec.stars[0])} · Bits ${diskStarText(spec.stars[1])}`,
        `Hält etwa ${formatMinutesLong(spec.life)}, dann stirbt sie`,
        ...(spec.special ? [`Besonders: ${spec.special.text}`] : []),
        'Landet im Fach unter deinem NAS. Dort auf einen Schacht ziehen.',
      ],
      warn: spec.warn,
    },
    confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Die Platte landet im Fach unter deinem NAS.',
    shop: {
      slug: `platte-${kind}`,
      tagline: spec.tagline,
      long: [spec.text, 'Steck sie in der Ansicht deines NAS in einen Schacht. Die alte Platte wird dabei nach Zustand verkauft.'],
      specs: [
        ['Rubys', diskStarText(spec.stars[0])],
        ['Bits', diskStarText(spec.stars[1])],
        ['Haltbarkeit', `${diskStarText(spec.stars[2])}, etwa ${formatMinutesLong(spec.life)}`],
        ...(spec.special ? [['Besonders', spec.special.text]] : []),
        ['Passt in', 'Pablo NAS 2 HE'],
      ],
    },
  };
});
const getDiskProduct = (kind) => DISK_PRODUCTS.find((item) => item.diskKind === kind);

/* ----- Platten und Zustand ----- */
const newDisk = (kind, now = Date.now()) => ({ kind, born: now, life: Math.round(DISK_TYPES[kind].life * (0.8 + Math.random() * 0.4)), dead: false });
const getDiskLeft = (disk, now = Date.now()) => disk.born + disk.life - now;
const isDiskWarn = (disk, now = Date.now()) => !disk.dead && getDiskLeft(disk, now) < disk.life * NAS_WARN_SHARE;
// Verkauf beim Tauschen: nach verbrauchter Lebenszeit, wie überall (WEAR in bearbeiten.js)
function getDiskWear(disk) {
  const used = 1 - Math.max(0, getDiskLeft(disk)) / disk.life;
  return WEAR[used < 1 / 3 ? 0 : used < 2 / 3 ? 1 : 2];
}
const getDiskPrice = (kind) => DISK_TYPES[kind].price || 0;

// Neues NAS: acht Spar-Platten, unterschiedlich alt (sterben nicht alle zugleich)
function createNasDevice(type, at) {
  const now = Date.now();
  const disks = Array.from({ length: NAS_BAYS }, () => {
    const disk = newDisk('spar', now);
    disk.born = now - Math.round(Math.random() * disk.life * 0.6);
    return disk;
  });
  return { type, at, disks, lastFailAt: now, rebuildAt: 0 };
}

// 'ok' | 'bad' (tote Platte steckt) | 'out' (Schacht leer) | 'rebuild'
function getNasState(device, now = Date.now()) {
  if (device.disks.some((disk) => disk && disk.dead)) return 'bad';
  if (device.disks.some((disk) => !disk)) return 'out';
  return now < device.rebuildAt ? 'rebuild' : 'ok';
}
// Anteil (0 bis ~1,7) der lebenden Platten für 'rub' oder 'bit', mit Abschlag bei Störung
const getNasShare = (device, key) => device.disks.reduce((sum, disk) => sum + (disk && !disk.dead ? DISK_TYPES[disk.kind][key] : 0), 0) / NAS_BAYS
  * (getNasState(device) === 'ok' ? 1 : NAS_DEGRADED);
const getNasRubyBonus = (device) => NAS_BONUS * getNasShare(device, 'rub');
const getNasDeviceBitBonus = (device) => NAS_BIT_BONUS * getNasShare(device, 'bit');
const getRebuildShare = (device) => Math.min(1, Math.max(0, 1 - (device.rebuildAt - Date.now()) / NAS_REBUILD_MS));
// Faktor für die Rubys aller Kunden (getCustomerPay in script.js)
function getDeviceRubyFactor() {
  return 1 + getDevices().reduce((sum, device) => sum + (device.type === 'nas' ? getNasRubyBonus(device) : 0), 0);
}
// Zusatz zur Produktion (getDeviceFactor in geraete.js)
const getNasBitBonus = () => getDevices().reduce((sum, device) => sum + (device.type === 'nas' ? getNasDeviceBitBonus(device) : 0), 0);

/* ----- Spezialplatten: Besonderheit -----
 * Stärke 0 bis 1,5: erste lebende Platte der Sorte voll, zweite halb, weitere
 * nichts (über alle NAS). Läuft ihr RAID gestört, nur NAS_DEGRADED davon. */
const DISK_SPECIAL_STEPS = [1, 0.5];
function getDiskSpecial(kind) {
  let count = 0;
  let power = 0;
  getDevices().forEach((device) => {
    if (device.type !== 'nas') return;
    const factor = getNasState(device) === 'ok' ? 1 : NAS_DEGRADED;
    device.disks.forEach((disk) => {
      if (!disk || disk.dead || disk.kind !== kind) return;
      power += (DISK_SPECIAL_STEPS[count] || 0) * factor;
      count += 1;
    });
  });
  return power;
}
const getDiskSpecialValue = (kind) => DISK_TYPES[kind].special.value * getDiskSpecial(kind);
// Archiv: Stammkunden-Zeit läuft schneller (payCustomers in script.js)
const getStarSpeed = () => 1 + getDiskSpecialValue('archive');
// Turbo-Cache: Bits pro Klick (getBitsPerClick)
const getDiskClickBonus = () => getDiskSpecialValue('turbo');
// Kühl: Anteil, um den die Hitze-Bremse schwächer wird (getHeatLoss)
const getDiskCooling = () => Math.min(0.9, getDiskSpecialValue('cool'));

// Glück: Bei jeder Zahlung eine kleine Chance auf einen Blue Ruby, höchstens
// einer je DISK_LUCK_GAP_MS (state.blue.diskLuckAt). payments: Zahlungen dieses Takts
const DISK_LUCK_GAP_MS = 60 * MINUTE_MS;
function rollDiskLuck(payments) {
  const chance = getDiskSpecialValue('luck');
  if (!chance || !payments) return;
  const blue = state.blue;
  const now = Date.now();
  if (blue.diskLuckAt > now) blue.diskLuckAt = now; // Uhr zurückgestellt
  if (now - blue.diskLuckAt < DISK_LUCK_GAP_MS) return;
  if (Math.random() >= 1 - (1 - chance) ** payments) return;
  blue.diskLuckAt = now;
  addBlueRubies(1);
  playSound('blueRuby');
  showAchievementToast({
    icon: 'gem', kicker: 'Glücks-Platte', dock: 'base',
    name: 'Ein Blue Ruby!', rewardText: 'Beim Bezahlen ist er einem Kunden aus der Tasche gefallen. Deine Glücks-Platte hat ihn aufgefangen.',
  });
}

// Im Takt (updateDeviceLooks): Die am längsten abgelaufene Platte stirbt, aber
// höchstens eine je NAS_FAIL_GAP_MS. Nach langer Abwesenheit also nur nach und nach.
function checkNasFailures() {
  const now = Date.now();
  getDevices().forEach((device) => {
    if (device.type !== 'nas' || now - device.lastFailAt < NAS_FAIL_GAP_MS) return;
    const due = device.disks.filter((disk) => disk && !disk.dead && getDiskLeft(disk, now) <= 0)
      .sort((a, b) => getDiskLeft(a, now) - getDiskLeft(b, now));
    if (!due.length) return;
    due[0].dead = true;
    device.lastFailAt = now;
    saveGame();
    if (!garageEl.hidden) playSound('error');
  });
}

// Zustand fürs Rack-Bild: neu zeichnen nur, wenn sich etwas Sichtbares ändert
const getNasLookKey = (device) => `${getNasState(device)}:${device.disks.map((disk) => (disk ? `${disk.kind}${disk.dead ? 'x' : isDiskWarn(disk) ? 'w' : ''}` : '-')).join(',')}`;

// Laden (aus loadRackDevices): neue Spielstände mit disks, ältere mit bad/out
function loadNasDevice(device, raw) {
  const now = Date.now();
  if (Array.isArray(raw.disks) && raw.disks.length === NAS_BAYS) {
    device.disks = raw.disks.map((disk) => {
      if (!disk || !DISK_TYPES[disk.kind]) return null;
      const life = Number.isFinite(disk.life) && disk.life > 0 ? disk.life : DISK_TYPES[disk.kind].life;
      // offline altert nichts: die Zeit, in der das Spiel zu war, schiebt die Geburt nach vorn
      const born = Number.isFinite(disk.born) ? Math.min(disk.born + loadAwayMs, now) : now;
      return { kind: disk.kind, born, life, dead: disk.dead === true };
    });
  } else if (Number.isInteger(raw.bad) && raw.bad >= 0 && raw.bad < NAS_BAYS) {
    if (raw.out === true) device.disks[raw.bad] = null;
    else device.disks[raw.bad].dead = true;
  }
  if (Number.isFinite(raw.lastFailAt)) device.lastFailAt = Math.min(raw.lastFailAt + loadAwayMs, now);
  // ein Neuaufbau, der beim Speichern lief, ist beim Laden fertig
}

/* ----- Inventar (state.rack.disks) ----- */
function getDiskStock() {
  if (!state.rack.disks) state.rack.disks = {};
  return state.rack.disks;
}
function loadDiskStock(rack, saved) {
  rack.disks = {};
  DISK_SHOP_IDS.forEach((id) => {
    const count = saved.disks && saved.disks[id];
    if (Number.isInteger(count) && count > 0) rack.disks[id] = Math.min(count, 99);
  });
}
// NAS verkauft: gute Platten (nicht tot, keine Spar-Platten) kommen ins Inventar
function returnNasDisks(device) {
  const stock = getDiskStock();
  device.disks.forEach((disk) => {
    if (disk && !disk.dead && !DISK_TYPES[disk.kind].free) stock[disk.kind] = (stock[disk.kind] || 0) + 1;
  });
}
const hasNas = () => getDevices().some((device) => device.type === 'nas');

/* ----- Bild: Front des NAS, 720 × 196 (2 HE) -----
 * Acht Schächte (data-bay), jede Platte mit Farbstreifen ihrer Sorte, rechts ein
 * Display. big: große Fassung (leerer Schacht gestrichelt, Auswahl sichtbar). */
const diskSledSvg = (color) => `<rect width="62" height="164" rx="5" fill="#2b3743" stroke="#05080b" stroke-width="3"/>
      <path d="M10 18H52M10 30H52M10 42H52M10 54H52M10 66H52M10 78H52M10 90H52M10 102H52" stroke="#1a232c" stroke-width="4"/>
      <rect x="9" y="116" width="44" height="24" rx="4" fill="${color}"/><path d="M15 128H47" stroke="rgba(255,255,255,0.35)" stroke-width="3"/>`;

function nasFaceHtml(device, big = false) {
  const mode = getNasState(device);
  const now = Date.now();
  const bays = device.disks.map((disk, i) => {
    const pos = `transform="translate(${18 + i * 70} 16)"`;
    const picked = big && deviceView.bay === i ? ' is-selected' : '';
    if (!disk) {
      return `<g class="nas-bay is-empty${picked}" data-bay="${i}" ${pos}><rect width="62" height="164" rx="5" fill="#05080b" stroke="${big ? '#67e8f9' : '#1d262f'}" stroke-width="3" stroke-dasharray="${big ? '8 6' : '0'}"/><path d="M12 150H50" stroke="#1d262f" stroke-width="4"/></g>`;
    }
    const led = disk.dead ? 'is-bad' : mode === 'rebuild' && i === device.lastBay ? 'is-rebuild' : isDiskWarn(disk, now) ? 'is-warn' : 'is-ok';
    return `<g class="nas-bay${disk.dead ? ' is-broken' : ' is-disk'}${picked}" data-bay="${i}" ${pos}>
      ${diskSledSvg(DISK_TYPES[disk.kind].color)}
      <circle class="nas-led ${led}" style="--d: ${(i * 173) % 700}ms" cx="31" cy="156" r="6"/></g>`;
  }).join('');
  const dead = device.disks.findIndex((disk) => disk && disk.dead);
  const lcd = { ok: 'RAID OK', bad: `PLATTE ${dead + 1}`, out: 'SCHACHT LEER', rebuild: big ? `AUFBAU ${Math.floor(getRebuildShare(device) * 100)} %` : 'AUFBAU' }[mode];
  return `<svg class="nas-face${big ? ' is-big' : ''} is-${mode}" viewBox="0 0 720 196" preserveAspectRatio="none" aria-hidden="true">
    <rect x="2" y="2" width="716" height="192" rx="8" fill="#1c252e" stroke="#4c5c69" stroke-width="3"/><path d="M8 5H712" stroke="#9db2c2" stroke-width="2" opacity="0.5"/>
    ${bays}
    <rect x="586" y="20" width="118" height="52" rx="6" fill="#071016" stroke="#26343f" stroke-width="2"/>
    <text x="645" y="53" text-anchor="middle" class="nas-lcd">${lcd}</text>
    <text x="645" y="112" text-anchor="middle" class="fan-label">NAS</text>
    <circle class="nas-power" cx="645" cy="138" r="8"/>
    <text x="704" y="182" text-anchor="end" class="server-brand">PABLO</text></svg>`;
}

// Kleine Platte als Bild (Fach, Shop, Ziehen)
const diskIconHtml = (kind) => `<svg class="disk-icon" viewBox="0 0 62 164" aria-hidden="true"><g transform="translate(0 0)">${diskSledSvg(DISK_TYPES[kind].color)}<circle cx="31" cy="156" r="6" fill="#1a232c"/></g></svg>`;
const formatMinutes = (ms) => {
  const min = Math.max(1, Math.round(ms / MINUTE_MS));
  return min >= 90 ? `${(min / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Std.` : `${min} Min.`;
};
// für Shop-Texte: "40 Minuten", "1,5 Stunden" (Funktion, damit DISK_PRODUCTS sie schon oben nutzen kann)
function formatMinutesLong(ms) {
  const min = Math.round(ms / MINUTE_MS);
  return min >= 90 ? `${(min / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Stunden` : `${min} Minuten`;
}

/* ----- Ansicht -----
 * Groß die Front, darunter Infozeile, Hinweis und das Fach mit den Platten. */
const NAS_HINTS = {
  ok: 'Zieh eine Platte aus dem Fach auf einen Schacht, um zu tauschen. Neue Platten gibt es im Shop unter „Zubehör“.',
  bad: 'Eine Platte ist tot. Klick sie an, um sie herauszuziehen, oder zieh gleich eine neue drauf.',
  out: 'Ein Schacht ist leer. Zieh eine Platte aus dem Fach hinein.',
  rebuild: 'Das RAID baut sich neu auf. Die Daten wandern auf die neue Platte.',
};

function getBayInfo(device, i) {
  const disk = device.disks[i];
  if (!disk) return `Schacht ${i + 1} ist leer. Zieh eine Platte hinein.`;
  const spec = DISK_TYPES[disk.kind];
  if (disk.dead) return `Schacht ${i + 1}: ${spec.name} ist tot. Klick sie an, um sie herauszuziehen.`;
  const wear = getDiskWear(disk);
  return `Schacht ${i + 1}: ${spec.name} · hält noch etwa ${formatMinutes(getDiskLeft(disk))} · Zustand ${wear.name}`;
}

function renderNasView(wrap, big, device, force) {
  const mode = getNasState(device);
  const key = `nas:${device.at}:${getNasLookKey(device)}:${deviceView.bay}:${mode === 'rebuild' ? Math.floor(getRebuildShare(device) * 10) : ''}`;
  if ((force || deviceView.key !== key) && !deviceView.drag && !deviceView.pulling && !deviceView.inserting) {
    deviceView.key = key;
    big.innerHTML = nasFaceHtml(device, true);
    deviceView.wipe = null;
  }
  // Neuaufbau gerade fertig geworden: kleine Belohnung
  if (deviceView.rebuilding && mode === 'ok') playNasDone(device);
  deviceView.rebuilding = mode === 'rebuild';
  const raid = { ok: 'OK', bad: 'Gestört', out: 'Gestört', rebuild: `Aufbau ${Math.floor(getRebuildShare(device) * 100)} %` }[mode];
  const alive = device.disks.filter((disk) => disk && !disk.dead).length;
  wrap.querySelector('.device-stats').innerHTML = `
        <div class="info-item"><span class="rate-label">Rubys</span><span class="rate-value">+${formatDevicePercent(getNasRubyBonus(device))} %</span></div>
        <div class="info-item is-bits"><span class="rate-label">Bits</span><span class="rate-value">+${formatDevicePercent(getNasDeviceBitBonus(device))} %</span></div>
        <div class="info-item${mode === 'ok' ? '' : ' is-short'}"><span class="rate-label">RAID</span><span class="rate-value">${raid}</span></div>
        <div class="info-item"><span class="rate-label">Platten</span><span class="rate-value">${alive} / ${NAS_BAYS}</span></div>`;
  wrap.querySelector('.device-hint').textContent = deviceView.bay !== null && deviceView.bay !== undefined ? getBayInfo(device, deviceView.bay) : NAS_HINTS[mode];
  renderDiskTray(wrap);
}

// Fach: Spar-Platten (immer) und alles aus dem Inventar
function renderDiskTray(wrap) {
  const tray = wrap.querySelector('.device-tray');
  const stock = getDiskStock();
  const kinds = DISK_IDS.filter((kind) => DISK_TYPES[kind].free || stock[kind]);
  const key = kinds.map((kind) => `${kind}${stock[kind] || ''}`).join(',');
  if (tray.dataset.key === key && !deviceView.drag) return;
  if (deviceView.drag) return;
  tray.dataset.key = key;
  tray.innerHTML = `<div class="disk-tray" role="list" aria-label="Fach mit Platten">${kinds.map((kind) => {
    const spec = DISK_TYPES[kind];
    return `<button type="button" class="disk-chip" role="listitem" data-disk="${kind}" aria-label="${spec.name}${spec.free ? ', gratis' : `, ${stock[kind]} im Fach`}: auf einen Schacht ziehen (Enter steckt sie in den ersten freien)">
      ${diskIconHtml(kind)}<span><b>${spec.name}</b><small>${spec.free ? 'gratis' : `× ${stock[kind]}`}</small></span></button>`;
  }).join('')}</div>`;
}

function playNasDone(device) {
  playSound('reward');
  const big = getDeviceWrapper().querySelector('.device-big');
  if (!reduceMotion.matches && typeof big.animate === 'function') {
    big.animate([{ filter: 'brightness(1.4) drop-shadow(0 0 18px #67e8f9)' }, { filter: 'none' }], { duration: 900, easing: 'ease-out' });
  }
  floatGarageGain(getDeviceWrapper().querySelector('.device-below'), `+${formatDevicePercent(getNasRubyBonus(device))} % Rubys · +${formatDevicePercent(getNasDeviceBitBonus(device))} % Bits`, 'is-device');
}

// Tote Platte anklicken: Sie fährt heraus, der Schacht ist leer
function pullNasDisk(bayEl) {
  const device = getViewDevice();
  const i = Number(bayEl.dataset.bay);
  if (!device || !device.disks[i] || !device.disks[i].dead || deviceView.pulling) return;
  deviceView.pulling = true;
  playSound('slideOut');
  const done = () => {
    deviceView.pulling = false;
    device.disks[i] = null;
    deviceView.bay = null;
    saveGame();
    renderDeviceView(true);
  };
  if (reduceMotion.matches || typeof bayEl.animate !== 'function') { done(); return; }
  bayEl.animate([
    { translate: '0 0', opacity: 1 },
    { translate: '0 20px', opacity: 1, offset: 0.35 },
    { translate: '0 210px', opacity: 0 },
  ], { duration: 650, easing: 'cubic-bezier(0.4, 0, 0.7, 0.2)', fill: 'forwards' }).onfinish = done;
}

// Platte kind in Schacht i: leer oder tot = einstecken, sonst tauschen (alte verkauft).
// silent: Der Ton läuft schon (Einsetzen per Ziehen, insertDiskAnimated)
function putNasDisk(kind, i, silent = false) {
  const device = getViewDevice();
  const stock = getDiskStock();
  if (!device || i < 0 || i >= NAS_BAYS || !DISK_TYPES[kind] || (!DISK_TYPES[kind].free && !stock[kind])) return false;
  const old = device.disks[i];
  let refund = null;
  if (old && !old.dead) {
    const value = Math.floor(getDiskPrice(old.kind) * getDiskWear(old).share);
    state.rubies += value;
    if (value) refund = `+${formatRubies(value)}`;
  }
  if (!DISK_TYPES[kind].free) stock[kind]--;
  device.disks[i] = newDisk(kind);
  device.lastBay = i;
  device.rebuildAt = Date.now() + NAS_REBUILD_MS;
  deviceView.bay = null;
  if (!silent) playSound('diskIn');
  saveGame();
  renderDeviceView(true);
  updateUI();
  if (refund) floatGarageGain(getDeviceWrapper().querySelector('.device-below'), refund, 'is-ruby');
  return true;
}

/* ----- Einsetzen mit Gefühl -----
 * Die gezogene Platte gleitet unter den Schacht, schiebt sich hinein und rastet
 * ein (Ton diskIn, „Klack“ nach 0,3 s). Eine alte Platte fährt vorher heraus.
 * Danach: kurzes Nachfedern, Lichtring und Leuchten in der Farbe der Platte,
 * ein kleiner Ruck im Gehäuse. */
const DISK_INSERT_MS = 300;
const motionOk = (el) => !reduceMotion.matches && el && typeof el.animate === 'function';

function insertDiskAnimated(drag, bayEl) {
  const i = Number(bayEl.dataset.bay);
  const device = getViewDevice();
  const finishGhost = () => {
    drag.ghost.remove();
    drag.chip.classList.remove('is-dragging');
  };
  bayEl.classList.remove('is-target');
  if (!device || !motionOk(drag.ghost)) {
    const ok = putNasDisk(drag.kind, i);
    finishGhost();
    if (ok) playDiskSeat(i);
    return;
  }
  const r = bayEl.getBoundingClientRect();
  const at = (y) => `translate(${r.left}px, ${y}px)`;
  deviceView.inserting = true;
  drag.ghost.style.transition = 'none';
  drag.ghost.style.width = `${r.width}px`;
  drag.ghost.style.height = `${r.height}px`;
  if (device.disks[i]) { // alte Platte fährt heraus
    bayEl.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 46px', opacity: 0 }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
  }
  playSound('diskIn');
  drag.ghost.animate([
    { transform: drag.ghost.style.transform, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    { transform: at(r.top + r.height * 0.24), offset: 0.42, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' },
    { transform: at(r.top) },
  ], { duration: DISK_INSERT_MS, fill: 'forwards' }).onfinish = () => {
    deviceView.inserting = false;
    const ok = putNasDisk(drag.kind, i, true);
    finishGhost(); // erst jetzt: Die neue Platte steht schon an derselben Stelle
    if (ok) playDiskSeat(i);
  };
}

// Eingerastet: Nachfedern, Lichtring, Leuchten, Ruck. fromBelow: ohne Ziehen
// eingesetzt (Tastatur), dann gleitet sie zuerst von unten herein.
function playDiskSeat(i, fromBelow = false) {
  const big = getDeviceWrapper().querySelector('.device-big');
  const bay = big && big.querySelector(`.nas-bay[data-bay="${i}"]`);
  const device = getViewDevice();
  if (!motionOk(bay) || !device || !device.disks[i]) return;
  const color = DISK_TYPES[device.disks[i].kind].color;
  const delay = fromBelow ? DISK_INSERT_MS : 0;
  if (fromBelow) {
    bay.animate([
      { translate: '0 70px', opacity: 0, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' },
      { translate: '0 0', opacity: 1 },
    ], { duration: DISK_INSERT_MS, fill: 'backwards' });
  }
  bay.animate([{ translate: '0 -5px' }, { translate: '0 2px', offset: 0.45 }, { translate: '0 0' }], { duration: 230, delay, easing: 'ease-out' });
  bay.animate([
    { filter: 'brightness(1)' },
    { filter: `brightness(1.45) drop-shadow(0 0 10px ${color})`, offset: 0.2 },
    { filter: 'brightness(1)' },
  ], { duration: 700, delay, easing: 'ease-out' });
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  Object.entries({ x: -3, y: -3, width: 68, height: 170, rx: 8, fill: 'none', stroke: color, 'stroke-width': 4 })
    .forEach(([key, value]) => ring.setAttribute(key, value));
  ring.style.transformBox = 'fill-box';
  ring.style.transformOrigin = 'center';
  ring.style.opacity = '0';
  bay.appendChild(ring);
  ring.animate([{ opacity: 0.95, scale: '1' }, { opacity: 0, scale: '1.16' }], { duration: 520, delay, easing: 'ease-out' }).onfinish = () => ring.remove();
  big.animate([{ translate: '0 0' }, { translate: '0 2px', offset: 0.3 }, { translate: '0 0' }], { duration: 170, delay, easing: 'ease-out' });
}

/* Ziehen: eine Kopie der Platte folgt der Maus. Losgelassen über einem Schacht
 * steckt sie, sonst fliegt sie zurück ins Fach. */
function startDiskDrag(event, chip) {
  const ghost = document.createElement('div');
  ghost.className = 'nas-drag';
  ghost.innerHTML = diskIconHtml(chip.dataset.disk);
  const bay = getDeviceWrapper().querySelector('.device-big .nas-bay');
  const size = bay ? bay.getBoundingClientRect() : chip.getBoundingClientRect();
  ghost.style.width = `${size.width}px`;
  ghost.style.height = `${size.height}px`;
  document.body.appendChild(ghost);
  chip.classList.add('is-dragging');
  deviceView.drag = { ghost, chip, kind: chip.dataset.disk, w: size.width, h: size.height };
  moveDiskDrag(event);
}

// Schacht unter dem Zeiger (etwas großzügig: knapp daneben zählt auch)
function getBayAt(event) {
  let best = null;
  getDeviceWrapper().querySelectorAll('.device-big .nas-bay').forEach((el) => {
    const r = el.getBoundingClientRect();
    const padX = r.width * 0.15;
    const padY = r.height * 0.4;
    if (event.clientX < r.left - padX || event.clientX > r.right + padX || event.clientY < r.top - padY || event.clientY > r.bottom + padY) return;
    const d = Math.abs(event.clientX - (r.left + r.width / 2));
    if (!best || d < best.d) best = { el, d };
  });
  return best ? best.el : null;
}

function moveDiskDrag(event) {
  const { drag } = deviceView;
  if (!drag || drag.ups) return; // Akku ziehen: usv.js
  const over = getBayAt(event);
  // Über einem Schacht rastet die Platte seitlich genau darüber ein (wie auf einer
  // Schiene), die Höhe folgt weiter der Maus. Der Wechsel gleitet kurz.
  const r = over && over.getBoundingClientRect();
  const x = r ? r.left : event.clientX - drag.w / 2;
  const now = performance.now();
  if ((drag.over || null) !== (over || null)) {
    drag.glideUntil = now + 90;
    if (over) playSound('tap');
  }
  drag.ghost.style.transition = now < (drag.glideUntil || 0) ? 'transform 0.09s ease-out' : 'none';
  drag.over = over;
  drag.ghost.style.transform = `translate(${x}px, ${event.clientY - drag.h / 2}px)`;
  drag.ghost.classList.toggle('is-snapped', Boolean(over));
  getDeviceWrapper().querySelectorAll('.device-big .nas-bay').forEach((el) => el.classList.toggle('is-target', el === over));
}

function endDiskDrag(event) {
  const { drag } = deviceView;
  if (!drag || drag.ups) return;
  deviceView.drag = null;
  const over = getBayAt(event);
  const finish = () => {
    drag.ghost.remove();
    drag.chip.classList.remove('is-dragging');
  };
  if (over) {
    insertDiskAnimated(drag, over);
    return;
  }
  getDeviceWrapper().querySelectorAll('.nas-bay.is-target').forEach((el) => el.classList.remove('is-target'));
  const home = drag.chip.getBoundingClientRect();
  if (reduceMotion.matches || typeof drag.ghost.animate !== 'function') { finish(); return; }
  drag.ghost.animate([
    { transform: drag.ghost.style.transform },
    { transform: `translate(${home.left + home.width / 2 - drag.w / 2}px, ${home.top + home.height / 2 - drag.h / 2}px)`, opacity: 0.3 },
  ], { duration: 300, easing: 'ease-in', fill: 'forwards' }).onfinish = finish;
}

function initNasView(wrap) {
  wrap.addEventListener('click', (event) => {
    const device = getViewDevice();
    if (!device || device.type !== 'nas') return;
    const bay = event.target.closest('.device-big .nas-bay');
    if (bay) {
      const i = Number(bay.dataset.bay);
      if (device.disks[i] && device.disks[i].dead) pullNasDisk(bay);
      else {
        deviceView.bay = deviceView.bay === i ? null : i;
        playSound('open');
        renderDeviceView(true);
      }
      return;
    }
    // Tastatur: Enter auf einer Platte im Fach steckt sie in den ersten leeren
    // oder toten Schacht, sonst in den ausgewählten
    const chip = event.target.closest('.disk-chip');
    if (chip && event.detail === 0) {
      const free = device.disks.findIndex((disk) => !disk || disk.dead);
      const target = free >= 0 ? free : deviceView.bay;
      if (target !== null && target !== undefined && target >= 0 && putNasDisk(chip.dataset.disk, target)) playDiskSeat(target, true);
    }
  });
  wrap.addEventListener('pointerdown', (event) => {
    const chip = event.target.closest('.disk-chip:not(.battery-chip)');
    if (!chip || deviceView.drag) return;
    event.preventDefault();
    startDiskDrag(event, chip);
  });
  window.addEventListener('pointermove', moveDiskDrag);
  window.addEventListener('pointerup', endDiskDrag);
  window.addEventListener('pointercancel', endDiskDrag);
}

/* ----- Fenster "Platten" (Aktionsmenü, nur NAS-Ansicht) -----
 * Überblick: Was steckt gerade drin und was bringt es, Steckbrief jeder Sorte
 * (Rolle, Balken, echte Zahlen, Preis pro Stunde), Rezepte für Bestückungen und
 * die Spielregeln. Live: neu gezeichnet, sobald sich etwas Sichtbares ändert. */
const DISK_PROFILES = {
  spar: { role: 'Notnagel', icon: '🩹', good: 'Lücken stopfen, wenn gerade keine Rubys übrig sind.', bad: 'Bringt wenig und stirbt bald. Wer nur Spar-Platten fährt, tauscht ständig.', quote: 'Ich bin nicht kaputt. Ich bin nur … sparsam.' },
  blue: { role: 'Allrounder', icon: '⚖️', good: 'Ein bisschen Rubys, ein bisschen Bits. Der sichere Einstieg.', bad: 'Kann nichts richtig gut, aber auch nichts richtig schlecht.', quote: 'Ich bin die Platte, die deine Oma kaufen würde.' },
  red: { role: 'Rubys-Sammler', icon: '💎', good: 'Kunden zahlen mehr, weil ihre Backups sicher liegen. Hält ewig: kaum Pflege.', bad: 'Für Bits taugt sie wenig.', quote: 'Sechzehn Stunden Dauerlauf? Ich hab gerade erst angefangen.' },
  black: { role: 'Bits-Turbo', icon: '⚡', good: 'Deine Switches schaffen spürbar mehr Bits.', bad: 'Kurzlebig. Wer Black fährt, steht öfter am NAS.', quote: 'Schneller! Noch schneller! … Ist es hier warm?' },
  ssd: { role: 'Oberklasse', icon: '🚀', good: 'Viel Rubys und viele Bits zugleich, hält ordentlich lange.', bad: 'Kostet. Richtig.', quote: 'Klackern? Ich klackere nicht. Ich gleite.' },
  archive: { role: 'Gedächtnis', icon: '📚', good: 'Kunden werden schneller Stammkunden und zahlen früher den Aufschlag. Hält ewig.', bad: 'Fast kein Tempo: kaum Rubys, kaum Bits.', quote: 'Herr Meier, 14. März, 3 Uhr nachts. Ich weiß es noch genau.' },
  turbo: { role: 'Klick-Helfer', icon: '🖱️', good: 'Jeder Klick bringt mehr Bits. Ideal, wenn du viel selbst klickst.', bad: 'Stirbt schnell, für Rubys taugt er wenig.', quote: 'Schon da. Schon wieder da. Und schon wieder.' },
  cool: { role: 'Klimahelfer', icon: '❄️', good: 'Die Hitze bremst deine Switches weniger. Bringt nichts, solange es nicht warm ist.', bad: 'Mittelmaß bei Rubys und Bits.', quote: 'Ganz ruhig. Wir haben alle Zeit der Welt.' },
  luck: { role: 'Glückspilz', icon: '🍀', good: 'Ab und zu ein Blue Ruby, wenn Kunden zahlen. Höchstens einer pro Stunde.', bad: 'Kurzlebig und sonst eher schwach.', quote: 'Heute ist mein Tag. Wie gestern. Und morgen.' },
  gold: { role: 'Prestige', icon: '👑', good: 'Stark, hält lange und glänzt golden.', bad: 'Kostet ein kleines Vermögen. Die Besonderheit ist: Gold.', quote: 'Ich bin nicht teuer. Ich bin wertvoll.' },
};
const DISK_RECIPES = [
  { name: 'Ruhige Hand', mix: ['red', 'red', 'red', 'red', 'red', 'red', 'red', 'red'], text: 'Acht Red: viele Rubys, kaum Pflege. Für alle, die lieber klicken als schrauben.' },
  { name: 'Bit-Rausch', mix: ['black', 'black', 'black', 'black', 'black', 'black', 'black', 'black'], text: 'Acht Black: so viele Bits wie möglich. Dafür stirbt öfter mal eine. Kaffee bereitstellen.' },
  { name: 'Goldene Mitte', mix: ['red', 'red', 'red', 'red', 'black', 'black', 'black', 'black'], text: 'Halb Red, halb Black: beides ordentlich, Pflege im Rahmen.' },
  { name: 'Protzbude', mix: ['ssd', 'ssd', 'ssd', 'ssd', 'ssd', 'ssd', 'ssd', 'ssd'], text: 'Acht SSDs: Höchstwerte überall. Dein Rack wäre stolz. Dein Kontostand eher nicht.' },
  { name: 'Kundenliebe', mix: ['archive', 'archive', 'luck', 'red', 'red', 'red', 'red', 'red'], text: 'Zwei Archiv, eine Glücks-Platte, fünf Red: Stammkunden kommen schneller, ab und zu fällt ein Blue Ruby ab, Rubys stimmen trotzdem.' },
];

// Knopf "Platten" im Aktionsmenü: nur in der NAS-Ansicht (aus updateBase)
function updateDisksDock(on) {
  const button = document.getElementById('dock-disks');
  if (button.hidden === on) {
    button.hidden = !on;
    if (!on && openDockWindow === 'disks') setDockWindow(null);
  }
  if (on && openDockWindow === 'disks') renderDisksOverview();
}

const pct = (value) => `${formatDevicePercent(value)} %`;
// Wirkung einer einzelnen lebenden Platte dieser Sorte bei voll laufendem RAID
const getDiskRubyShare = (kind) => (NAS_BONUS * DISK_TYPES[kind].rub) / NAS_BAYS;
const getDiskBitShare = (kind) => (NAS_BIT_BONUS * DISK_TYPES[kind].bit) / NAS_BAYS;
const diskBar = (value, max, cls) => `<span class="dk-bar ${cls}"><i style="width: ${Math.round(Math.min(1, value / max) * 100)}%"></i></span>`;

// Welche Platte ist als Nächstes dran? [Schacht, ms bis tot] unter Beachtung der Bremse
function getNextDiskFailure(device) {
  const now = Date.now();
  let best = null;
  device.disks.forEach((disk, i) => {
    if (!disk || disk.dead) return;
    const left = getDiskLeft(disk, now);
    if (!best || left < best[1]) best = [i, left];
  });
  if (!best) return null;
  const gate = device.lastFailAt + NAS_FAIL_GAP_MS - now; // Bremse: frühestens dann
  return [best[0], Math.max(best[1], gate, 0)];
}

// Steckbrief: Was brächte die nächste Platte dieser Sorte?
function getDiskSpecialNote(have) {
  if (!have) return 'Die erste wirkt voll.';
  return DISK_SPECIAL_STEPS[have] ? `Du hast ${have}: Eine weitere wirkt halb.` : `Du hast ${have}: Eine weitere bringt nur noch Tempo.`;
}

let disksOverviewKey = '';
function renderDisksOverview(force = false) {
  const body = document.getElementById('disks-body');
  const device = getViewDevice();
  if (!body || !device || device.type !== 'nas') return;
  const stock = getDiskStock();
  const next = getNextDiskFailure(device);
  const counts = {};
  device.disks.forEach((disk) => { if (disk && !disk.dead) counts[disk.kind] = (counts[disk.kind] || 0) + 1; });
  const key = JSON.stringify([getNasLookKey(device), stock, next && [next[0], Math.ceil(next[1] / MINUTE_MS)]]);
  if (!force && key === disksOverviewKey) return;
  disksOverviewKey = key;
  const mode = getNasState(device);
  const bays = device.disks.map((disk, i) => {
    if (!disk) return '<i class="dk-bay is-empty" title="Leer"></i>';
    const spec = DISK_TYPES[disk.kind];
    const cls = disk.dead ? ' is-dead' : isDiskWarn(disk) ? ' is-warn' : '';
    return `<i class="dk-bay${cls}" style="--c: ${spec.color}" title="Schacht ${i + 1}: ${spec.name}${disk.dead ? ' (tot)' : ''}"></i>`;
  }).join('');
  const maxRub = Math.max(...DISK_IDS.map((kind) => getDiskRubyShare(kind)));
  const maxBit = Math.max(...DISK_IDS.map((kind) => getDiskBitShare(kind)));
  const maxLife = Math.max(...DISK_IDS.map((kind) => DISK_TYPES[kind].life));
  // Steckbriefe: eine schmale Zeile je Sorte (Zahlen mit Mini-Balken),
  // ein Klick klappt Stärken, Haken und Spruch auf. Offene bleiben beim Neuzeichnen offen.
  const open = new Set([...body.querySelectorAll('details[open]')].map((el) => el.dataset.open));
  const isOpen = (id) => (open.has(id) ? ' open' : '');
  const num = (value, max, cls, text) => `<span class="dk-num ${cls}">${text}${diskBar(value, max, cls)}</span>`;
  const cards = DISK_IDS.map((kind) => {
    const spec = DISK_TYPES[kind];
    const profile = DISK_PROFILES[kind];
    const perHour = spec.price ? Math.round(spec.price / (spec.life / (60 * MINUTE_MS))) : 0;
    const have = [counts[kind] ? `${counts[kind]} drin` : '', stock[kind] ? `${stock[kind]} Fach` : ''].filter(Boolean).join(' · ');
    return `<details class="dk-card" style="--c: ${spec.color}" data-open="${kind}"${isOpen(kind)}>
        <summary><span class="dk-swatch" aria-hidden="true">${diskIconHtml(kind)}</span>
          <span class="dk-name"><b>${spec.name}${spec.special ? ` <i class="dk-star" title="${spec.special.text}">${profile.icon}</i>` : ''}</b><em>${spec.free ? 'gratis' : formatRubies(spec.price)}${have ? ` · <i>${have}</i>` : ''}</em></span>
          ${num(getDiskRubyShare(kind), maxRub, 'is-ruby', `+${pct(getDiskRubyShare(kind))}`)}
          ${num(getDiskBitShare(kind), maxBit, 'is-bits', `+${pct(getDiskBitShare(kind))}`)}
          ${num(spec.life, maxLife, 'is-life', formatMinutes(spec.life))}</summary>
        <div class="dk-more">
          <p class="dk-role">${profile.icon} ${profile.role}</p>
          ${spec.special ? `<p class="dk-special"><b>Besonders:</b> ${spec.special.text}.${spec.special.value ? ` ${getDiskSpecialNote(counts[kind] || 0)}` : ''}</p>` : ''}
          <p class="dk-good"><b>Stark:</b> ${profile.good}</p>
          <p class="dk-bad"><b>Haken:</b> ${profile.bad}</p>
          <p class="dk-quote"><q>${profile.quote}</q>${perHour ? `<span>${formatRubies(perHour)}/Std.</span>` : ''}</p>
        </div>
      </details>`;
  }).join('');
  const recipes = DISK_RECIPES.map((recipe) => {
    const rub = recipe.mix.reduce((sum, kind) => sum + getDiskRubyShare(kind), 0);
    const bit = recipe.mix.reduce((sum, kind) => sum + getDiskBitShare(kind), 0);
    const cost = recipe.mix.reduce((sum, kind) => sum + (DISK_TYPES[kind].price || 0), 0);
    return `<li title="${recipe.text}"><span class="dk-mix" aria-hidden="true">${recipe.mix.map((kind) => `<i style="--c: ${DISK_TYPES[kind].color}"></i>`).join('')}</span>
        <b>${recipe.name}<em>${formatRubies(cost)}</em></b><small>+${pct(rub)} Rubys · +${pct(bit)} Bits</small></li>`;
  }).join('');
  const nextText = !next ? 'Gerade steckt keine lebende Platte.'
    : `Als Nächstes ist <b>Schacht ${next[0] + 1}</b> dran (${DISK_TYPES[device.disks[next[0]].kind].name}): noch etwa <b>${formatMinutes(next[1])}</b>`;
  body.innerHTML = `
      <header class="base-hero dk-hero">
        <span class="base-hero-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="7" height="18" rx="1.5"/><rect x="13" y="3" width="7" height="18" rx="1.5"/><path d="M6.5 16h2M15.5 16h2M6.5 7h2M15.5 7h2"/></svg></span>
        <span class="base-kicker">${NAS_PRODUCT.name} · Platten-Kompass</span>
        <h2 class="base-title">Platten</h2>
        <p class="base-text">Welche Platte kann was? Jede trägt ihren Teil zu Rubys und Bits bei, und jede stirbt irgendwann. Die Kunst ist die Mischung.</p>
      </header>
      <section class="dk-now">
        <h3>Dein NAS gerade</h3>
        <div class="dk-bays">${bays}</div>
        <div class="dk-totals">
          <div><span>Rubys</span><b class="is-ruby">+${pct(getNasRubyBonus(device))}</b></div>
          <div><span>Bits</span><b class="is-bits">+${pct(getNasDeviceBitBonus(device))}</b></div>
          <div><span>RAID</span><b class="${mode === 'ok' ? 'is-ok' : 'is-bad'}">${{ ok: 'OK', bad: 'Gestört', out: 'Gestört', rebuild: 'Aufbau' }[mode]}</b></div>
        </div>
        <p>${mode === 'ok' ? nextText : `Gestört: Bis alles wieder läuft, gibt es nur ${Math.round(NAS_DEGRADED * 100)} % der Wirkung. ${nextText}`}</p>
      </section>
      <h3 class="dk-head">Steckbriefe <span>Klick für Details</span></h3>
      <div class="dk-cols" aria-hidden="true"><span></span><span>Platte · Preis</span><span>Rubys</span><span>Bits</span><span>Hält</span></div>
      ${cards}
      <h3 class="dk-head">Rezepte</h3>
      <ul class="dk-recipes">${recipes}</ul>
      <details class="dk-rules-box" data-open="rules"${isOpen('rules')}><summary><h3 class="dk-head">So tickt dein NAS</h3></summary>
      <ul class="dk-rules">
        <li><b>Jede Platte zählt einzeln.</b> Acht gute bringen achtmal ihren Teil. Spar-Platten liegen immer gratis im Fach.</li>
        <li><b>Jede Platte hat ihre eigene Lebenszeit.</b> Im letzten Fünftel blinkt ihre Lampe gelb: Jetzt tauschen ist billiger als später.</li>
        <li><b>Höchstens alle ${Math.round(NAS_FAIL_GAP_MS / MINUTE_MS)} Minuten stirbt eine</b>, auch wenn du weg bist. Nach einer Nacht findest du also keinen Friedhof vor.</li>
        <li><b>Tot, leer oder im Aufbau:</b> Dann läuft das RAID gestört und bringt nur ${Math.round(NAS_DEGRADED * 100)} %. Der Aufbau dauert ${Math.round(NAS_REBUILD_MS / 1000)} Sekunden.</li>
        <li><b>Spezialplatten</b> haben wenig Tempo, dafür eine Besonderheit. Die erste ihrer Sorte wirkt voll, die zweite halb, ab der dritten zählt nur noch ihr Tempo.</li>
        <li><b>Tauschen verkauft die alte Platte</b> nach Zustand: wie neu 100 %, leicht benutzt 75 %, gebraucht 50 %. Neue Platten gibt es im Shop unter „Zubehör“.</li>
      </ul></details>`;
}
