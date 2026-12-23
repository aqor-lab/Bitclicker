/* =========================================================
 * Racks im Keller: freie Platzwahl, Umbauen und Server
 * (geladen vor script.js, daher greifen nur Funktionen auf dessen Werte zu)
 *
 *  - Stellplätze: rack.places nennt die Plätze, auf denen ein Rack steht
 *    (0 = Mitte, 1 = links). Garage: nur die Mitte, Keller: Links und Mitte.
 *    In der Dschungelhalle: drei hohe Racks zu 12 HE (Plätze 1+4, 0+5, 2+6), jedes
 *    aus zwei Plätzen übereinander (HALL_COLUMNS, Ansicht in halle.js). Im Shop
 *    heißt das "Hochrack 12 HE" (RACK6_PRODUCT.hall in script.js).
 *  - Inventar: rack.store zählt Gekauftes, das noch keinen Platz hat.
 *  - Platzwahl (placing): Freie Plätze leuchten im Bild, ein Klick baut ein.
 *    Derselbe Weg gilt fürs Umbauen (from = bisheriger Platz).
 *  - Server: rack.servers = [{ at, tier, cpu, ram, ssd }], at = oberste HE. Sie
 *    belegen SERVER_HE Plätze in rack.units, die dort leer (null) bleiben.
 *  - Leitung: Jeder Switch liefert aktive Ports / LINE_PORTS (V1 voll = 1,
 *    V2 voll = 2), jeder Server braucht SERVER_LINE. Fehlt Leitung, laufen alle
 *    Server anteilig langsamer (getServerThrottle). Verloren geht nie etwas.
 *  - Ein Server bringt einen Anteil der Switch-Produktion (getServerShare). Mit
 *    vier vollen sind es +200 %, samt Rack-Bonus so viel wie früher 18 Switches.
 * ========================================================= */
const PLACE_NAMES = ['Mitte', 'Links', 'Rechts'];
const PLACE_ORDER = [1, 0]; // von links nach rechts: im Keller zwei Racks (Links, Mitte), in der Garage nur die Mitte
// Dschungelhalle: drei hohe Racks von links nach rechts, je [unten, oben] (halle.js).
// Unten stehen die zwei Racks aus dem Keller (Plätze 1, 0) und Platz 2, oben kommt die zweite Hälfte dazu.
const HALL_COLUMNS = [[1, 4], [0, 5], [2, 6]]; // drei Hochracks
// Plätze Spalte für Spalte, oben vor unten (so zählen die HE von 1 bis 12)
const HALL_ORDER = HALL_COLUMNS.flatMap(([base, top]) => [top, base]);
const getHallColumn = (place) => HALL_COLUMNS.findIndex((col) => col.includes(place));
const isHallTop = (place) => HALL_COLUMNS.some(([, top]) => top === place);
// Ist dieser Platz die untere Hälfte eines hohen Racks? (dann HE 7 bis 12)
const isHallLowerHalf = (place, rack = state.rack) => getSite() === 'jungle' && !isHallTop(place) && getHallColumn(place) >= 0 && hasPlace(HALL_COLUMNS[getHallColumn(place)][1], rack);
const getPlaceOrder = () => (getSite() === 'jungle' ? HALL_ORDER : PLACE_ORDER);
// Im Keller "Mitte", "Links", "Rechts", in der Halle durchgezählt: R1 bis R4 (hohe Racks: oben/unten)
function getPlaceName(place) {
  if (getSite() !== 'jungle') return PLACE_NAMES[place];
  const [base, top] = HALL_COLUMNS[getHallColumn(place)];
  return `R${getHallColumn(place) + 1}${hasPlace(base) && hasPlace(top) ? (place === top ? ' oben' : ' unten') : ''}`;
}
const SERVER_HE = 3;
const SERVER_W = 2500;         // Watt je Server
const SERVER_LINE = 3;         // so viel Leitung braucht ein Server
const LINE_PORTS = 12;         // aktive Ports für 1 Leitung
const SERVER_BASE = 0.2;       // Anteil der Switch-Produktion ohne Ausbau
const SERVER_HEAT = 1.2;       // heizt wie so viele Switches
const SERVER_LEVELS = 15;
const SERVER_OLD_LEVELS = 5;   // so viele Stufen kannten Spielstände ohne server.lv
const SERVER_BREAK = 5;        // jede 5. Stufe ist ein Durchbruch: kostet Blue Rubys statt Bits
const SERVER_TIERS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]; // Aufschlag auf den Ausbau je Server nach Kaufreihenfolge
const SERVER_PART_GROWTH = 1.375;
// Ausbauten eines Servers: amount je Stufe, cost = Bits der ersten Stufe.
// Voll ausgebaut wirken sie wie früher die 5 Stufen (CPU +30 %, RAM +50 %, SSD +25 %).
const SERVER_PARTS = [
  { id: 'cpu', name: 'CPU', amount: 0.3 / SERVER_LEVELS, cost: 3e14, effect: 'Produktion' },
  { id: 'ram', name: 'RAM', amount: 0.5 / SERVER_LEVELS, cost: 1.5e14, effect: 'Bits pro Klick' },
  { id: 'ssd', name: 'SSD', amount: 0.25 / SERVER_LEVELS, cost: 1.5e14, effect: 'Rubys seiner Kunden' },
];
const SERVER_PRICES = [300000, 400000, 550000, 700000, 1000000, 1400000, 1900000, 2500000]; // Rubys, im Keller passen 2 (cellarCap), der Rest in der Halle

const SERVER_PRODUCT = {
  id: 'server',
  site: 'cellar',
  name: 'Pablo Server 3 HE',
  description: '19" rack server, 3U.',
  serverItem: true,
  kicker: 'Server · 19"',
  rubyCost: SERVER_PRICES[0],
  prices: SERVER_PRICES,
  cellarCap: 2,
  offer: {
    specs: [
      'Bringt <b>+20 % Produktion</b>, voll ausgebaut +50 %',
      'Ausbaubar mit <b>CPU, RAM und SSD</b>',
      'Braucht 3 Leitung: ein voller Racky V1 liefert 1, ein voller V2 liefert 2',
      'Versorgt auch Kunden am Patchpanel',
    ],
    warn: 'Belegt 3 Höheneinheiten übereinander und wird warm',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht.',
  shop: {
    slug: 'pablo-server',
    tagline: 'Frisst Platz, Strom und Leitung. Dafür rechnet er.',
    long: [
      'Dein Switch schiebt Daten nur weiter. Dieser Server macht etwas daraus: Er verarbeitet, was deine Switches liefern, und holt mehr Bits heraus.',
      'Er braucht drei Höheneinheiten und ordentlich Leitung. Bekommt er zu wenig, rechnet er langsamer und schaut dich dabei vorwurfsvoll an.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 3 HE'],
      ['Bedarf', '3 Leitung, 2.500 W'],
      ['Ausbau', 'CPU, RAM, SSD, je 15 Stufen'],
      ['Aufstellort', 'Dein Keller'],
    ],
  },
};

/* ----- Stellplätze, HE und Inventar ----- */
const getRackName = (place) => (getSite() === 'jungle' ? `Rack ${getHallColumn(place) + 1}` : `Rack ${PLACE_NAMES[place]}`);
// Hohe Racks in der Halle (beide Hälften stehen)
const getHallTallCount = (rack = state.rack) => HALL_COLUMNS.filter(([, top]) => hasPlace(top, rack)).length;
const hasPlace = (place, rack = state.rack) => Boolean(rack) && rack.places.includes(place);
const getPlaces = () => getPlaceOrder().filter((place) => hasPlace(place));
const createRackStore = () => ({ rack6: 0, patch12: 0, racky1: 0, racky2: 0, racky3: 0, server: 0, fan: 0, nas: 0, ups: 0 });
// Alle vorhandenen HE von links nach rechts (kleines Rack: nur seine drei)
const getRackCells = () => (state.rack ? getPlaces().flatMap((place) => state.rack.units.map((_, i) => i).filter((i) => getRackOf(i) === place)) : []);
const getServers = () => (state.rack && isChapter2() ? state.rack.servers : []);
const getServerAt = (index, rack = state.rack) => (rack ? rack.servers.find((server) => index >= server.at && index < server.at + SERVER_HE) : undefined);
const isSlotFree = (index, rack = state.rack) => hasPlace(getRackOf(index), rack) && !rack.units[index] && !getServerAt(index, rack) && !getDeviceAt(index, rack);
const getServerCells = (at) => Array.from({ length: SERVER_HE }, (_, k) => at + k);
// Passt der Block in ein Rack (ragt nicht unten heraus)?
const isServerStart = (at) => (at % RACK_HE) + SERVER_HE <= RACK_HE;
const getServerStarts = () => getRackCells().filter((at) => isServerStart(at) && getServerCells(at).every((i) => isSlotFree(i)));

// So viele davon hat man: eingebaut und im Inventar
function getOwnedCount(item) {
  const { rack } = state;
  if (!rack) return 0;
  const stored = rack.store[item.id] || 0;
  if (item.rack) return getRackSwitchCount(item.id) + stored;
  if (item.serverItem) return rack.servers.length + stored;
  if (item.deviceItem) return (rack.devices || []).filter((device) => device.type === item.id).length + stored;
  if (item === RACK6_PRODUCT && getSite() === 'jungle') return getHallTallCount() + stored; // Hochracks
  if (item === RACK6_PRODUCT) return (rack.units.length >= RACK_HE ? rack.places.length : 0) + stored;
  if (item.panelItem) return (rack.patch ? rack.patch.panels.filter((panel) => panel.model === item.id).length : 0) + stored;
  return 0;
}
const getOwnedSwitches = () => RACKY_MODELS.reduce((sum, id) => sum + getOwnedCount(SWITCH_MODELS[id]), 0);

// Warum ist das im Keller gerade nicht kaufbar? [kurz für die Kachel, lang] oder null
function getCellarLock(item) {
  if (!isInCellar() || !state.rack || item.cableItem) return null;
  if (state.rack.store[item.id]) return ['Im Inventar', 'Davon liegt noch eins in deinem Inventar. Bau es zuerst ein (Fenster „Basis“, Abschnitt Inventar).'];
  if (item === RACK6_PRODUCT) {
    if (getRackTotal() >= getPlaceOrder().length) return ['Kein Platz', getSite() === 'jungle' ? 'Alle drei Racks der Halle sind schon Hochracks.' : 'Mehr Racks passen nicht in den Keller.'];
    if (getRackTotal() === 1) return getFreeRackSlot() >= 0 ? ['Erst Rack füllen', `Erst kaufbar, wenn dein Rack voll ist (${getFreeRackSlotCount()} HE frei).`] : null;
    return getServerStarts().length ? ['Noch Platz', 'In deinen Racks ist noch Platz für einen Server. Füll erst den.'] : null;
  }
  if (item === PANEL12_PRODUCT && getOwnedCount(item)) {
    return getOwnedCount(item) >= getRackTotal() ? ['Rack fehlt', 'Jedes Rack trägt ein Patchpanel. Für noch eins brauchst du ein weiteres Rack.'] : null;
  }
  if (item.serverItem) {
    if (getRackTotal() < 2) return ['2. Rack fehlt', 'Server gibt es, sobald du ein zweites Rack im Keller stehen hast.'];
    return getServerStarts().length ? null : ['Kein Platz', 'Ein Server braucht 3 freie HE übereinander. Bau um (Knopf „Bearbeiten“ in der Raumansicht) oder stell ein weiteres Rack auf.'];
  }
  if (item.deviceItem) {
    const { he } = DEVICE_TYPES[item.id];
    if (getDeviceStarts(item.id).length) return null;
    const { perRack } = DEVICE_TYPES[item.id];
    if (perRack && getRackCells().some((at) => countDevicesInRack(item.id, at) >= perRack)) return [`${perRack} pro Rack`, `Höchstens ${perRack} pro Rack, und in den anderen ist keine HE frei. Bau um (Knopf „Bearbeiten“ in der Raumansicht) oder verkauf etwas.`];
    return ['Kein Platz', `Braucht ${he > 1 ? `${he} freie HE übereinander` : 'eine freie HE'}. Bau um (Knopf „Bearbeiten“ in der Raumansicht) oder verkauf etwas.`];
  }
  if (item.rack) {
    if (getOwnedSwitches() >= getSwitchMax()) return [`${getSwitchMax()} von ${getSwitchMax()}`, `Mehr als ${getSwitchMax()} Switches gehen ${getSite() === 'jungle' ? 'auch in der Halle' : 'im Keller'} nicht. Ab hier helfen Server weiter.`];
    if (getFreeRackSlot() < 0) return ['Racks voll', 'In deinen Racks ist keine HE mehr frei.'];
  }
  return null;
}

/* ----- Laden ----- */

// Früher gab es in der Halle eine zweite Reihe (Plätze 4 bis 7). Heute sind das
// die oberen Hälften der hohen Racks. Steht so ein Rack ohne untere Hälfte,
// rutscht es samt Inhalt (Switches, Server, Patchpanel) nach unten.
function settleHallColumns(rack) {
  HALL_COLUMNS.forEach(([base, top]) => {
    if (!rack.places.includes(top) || rack.places.includes(base)) return;
    const shift = (top - base) * RACK_HE;
    for (let k = 0; k < RACK_HE; k++) {
      rack.units[base * RACK_HE + k] = rack.units[top * RACK_HE + k];
      rack.units[top * RACK_HE + k] = null;
    }
    rack.servers.forEach((server) => { if (getRackOf(server.at) === top) server.at -= shift; });
    (rack.devices || []).forEach((device) => { if (getRackOf(device.at) === top) device.at -= shift; });
    if (rack.main !== null && getRackOf(rack.main) === top) rack.main -= shift;
    if (rack.patch) rack.patch.panels.forEach((panel) => { if (panel.place === top) panel.place = base; });
    rack.places = rack.places.map((place) => (place === top ? base : place));
  });
}
const toCount = (value, max) => (Number.isInteger(value) && value > 0 ? Math.min(value, max) : 0);

// Stellplätze, Server und Inventar prüfen. Alte Spielstände kennen nichts davon:
// Dort standen die Racks in der Reihenfolge Mitte, links, rechts.
function loadRackParts(rack, saved) {
  if (Array.isArray(saved.places)) {
    // Alle früheren Plätze (bis 7) erst behalten, shrinkOldRacks räumt nach dem Laden auf
    const places = OLD_PLACES.filter((place) => saved.places.includes(place) && (!place || (place + 1) * RACK_HE <= rack.units.length));
    if (places.includes(0)) rack.places = places;
  }
  (Array.isArray(saved.servers) ? saved.servers : []).forEach((raw) => {
    if (!raw || !Number.isInteger(raw.at) || raw.at < 0 || !isServerStart(raw.at) || rack.servers.length >= SERVER_PRICES.length) return;
    if (!getServerCells(raw.at).every((i) => i < rack.units.length && isSlotFree(i, rack))) return;
    const server = { at: raw.at, tier: toCount(raw.tier, SERVER_TIERS.length - 1), lv: SERVER_LEVELS };
    // Stufen von früher (5 je Teil) umrechnen: gleiche Wirkung, nichts geht verloren
    const scale = SERVER_LEVELS / (Number.isInteger(raw.lv) && raw.lv > 0 ? raw.lv : SERVER_OLD_LEVELS);
    SERVER_PARTS.forEach(({ id }) => { server[id] = toCount(Math.round(raw[id] * scale), SERVER_LEVELS); });
    if (raw.bytero === true) server.bytero = true; // von Bytero bezahlt (baron.js)
    rack.servers.push(server);
  });
  loadRackDevices(rack, saved);
  Object.keys(rack.store).forEach((id) => { rack.store[id] = toCount(saved.store && saved.store[id], HALL_SWITCH_MAX); });
  // USV gekauft, als der Zwischenspeicher beim Kauf sie noch nicht kannte (2026-12-23): Einbau ging nicht,
  // gespeichert als null. Die Rubys gibt es zurück (nach dem Laden der Rubys, loadGame), dann neu kaufen.
  if (saved.store && saved.store.ups === null) upsRefundDue = UPS_PRICES[0];
  settleHallColumns(rack);
  if (!rack.patch) return;
  const used = [];
  rack.patch.panels = rack.patch.panels.filter((panel) => {
    if (!rack.places.includes(panel.place) || used.includes(panel.place)) panel.place = rack.places.find((place) => !used.includes(place));
    used.push(panel.place);
    return panel.place !== undefined;
  });
}

/* Spielstände von früher mit bis zu 18 Switches: Die sechs stärksten bleiben und
 * ziehen ins mittlere Rack. Für die anderen gibt es den Kaufpreis und alle
 * Bits ihrer Upgrades zurück. */
let racksNote = null;
function trimOldSwitches() {
  const { rack } = state;
  if (!rack || getRackSwitchCount() <= getSwitchMax()) return;
  saveMainIntoUnit();
  const main = rack.units[rack.main];
  const all = rack.units.filter(Boolean);
  const keep = all.slice().sort((a, b) => (b === main) - (a === main) || b.rate - a.rate).slice(0, getSwitchMax());
  let rubies = 0;
  all.forEach((unit) => {
    if (keep.includes(unit)) return;
    const model = SWITCH_MODELS[unit.model];
    // getCostAtLevel rechnet mit dem Aufschlag des Haupt-Switches, hier zählt der eigene
    const own = model.priceFactors[unit.tier] / (model === getSwitchModel() ? getRackPriceFactor() : 1);
    UPGRADES.forEach((upgrade) => {
      for (let level = 0; level < unit.owned[upgrade.id]; level++) state.bits += getCostAtLevel(upgrade, level, model) * own;
    });
    rubies += getUnitRefund(unit.model);
    (rack.recycled[unit.model] = rack.recycled[unit.model] || []).push(unit.rubyCredited);
    rack.units[rack.units.indexOf(unit)] = null;
  });
  state.rubies += rubies;
  const left = rack.units.filter(Boolean);
  rack.units = rack.units.map((_, i) => left[i] || null);
  rack.main = rack.units.indexOf(main);
  RACKY_MODELS.forEach((id) => left.filter((unit) => unit.model === id).sort((a, b) => a.tier - b.tier).forEach((unit, i) => { unit.tier = i; }));
  racksNote = { count: all.length - left.length, rubies };
}

/* Seit 2026-12-22 hat der Keller 2 Stellplätze (Links, Mitte) und die Halle
 * 3 Hochracks. Ältere Spielstände mit mehr Racks: Ein Rack auf einem
 * weggefallenen Platz zieht samt Inhalt auf einen freien Platz. Gibt es keinen,
 * wandern seine Switches in freie HE. Was nicht passt (Switches, Server,
 * Patchpanel, das Rack selbst), wird zum vollen Preis erstattet. */
const OLD_PLACES = [0, 1, 2, 3, 4, 5, 6, 7];
const OLD_RACK_REFUND = { cellar: 500000, jungle: 4900000 }; // Preis des 3. Keller-Racks bzw. 4. Hochracks
let shrinkNote = null;

// Rack samt Switches, Servern und Patchpanel auf einen anderen Platz setzen
function moveRackPlace(rack, from, to) {
  const shift = (to - from) * RACK_HE;
  while (rack.units.length < (Math.max(from, to) + 1) * RACK_HE) rack.units.push(null);
  for (let k = 0; k < RACK_HE; k++) {
    rack.units[to * RACK_HE + k] = rack.units[from * RACK_HE + k];
    rack.units[from * RACK_HE + k] = null;
  }
  rack.servers.forEach((server) => { if (getRackOf(server.at) === from) server.at += shift; });
  if (rack.main !== null && getRackOf(rack.main) === from) rack.main += shift;
  if (rack.patch) rack.patch.panels.forEach((panel) => { if (panel.place === from) panel.place = to; });
  rack.places = rack.places.map((place) => (place === from ? to : place));
}

function shrinkOldRacks() {
  const { rack } = state;
  if (!rack || !isChapter2()) return;
  const allowed = getPlaceOrder();
  if (rack.places.every((place) => allowed.includes(place))) return;
  saveMainIntoUnit();
  const hall = getSite() === 'jungle';
  if (hall) { // die alte vierte Spalte (3 unten, 7 oben) auf eine leere
    const free = HALL_COLUMNS.find(([base, top]) => !rack.places.includes(base) && !rack.places.includes(top));
    if (free) {
      if (rack.places.includes(3)) moveRackPlace(rack, 3, free[0]);
      if (rack.places.includes(7)) moveRackPlace(rack, 7, free[1]);
      settleHallColumns(rack);
    }
  } else {
    rack.places.filter((place) => !allowed.includes(place)).forEach((from) => {
      const to = allowed.find((place) => !rack.places.includes(place));
      if (to !== undefined) moveRackPlace(rack, from, to);
    });
  }
  const gone = rack.places.filter((place) => !allowed.includes(place));
  if (!gone.length) return;
  rack.places = rack.places.filter((place) => allowed.includes(place));
  let rubies = 0;
  let sold = 0;
  let mainSold = false;
  gone.forEach((place) => {
    for (let k = 0; k < RACK_HE; k++) {
      const i = place * RACK_HE + k;
      const unit = rack.units[i];
      if (!unit) continue;
      rack.units[i] = null;
      const free = getRackCells().find((cell) => isSlotFree(cell));
      if (free !== undefined) {
        rack.units[free] = unit;
        if (rack.main === i) rack.main = free;
      } else {
        rubies += getUnitRefund(unit.model);
        (rack.recycled[unit.model] = rack.recycled[unit.model] || []).push(unit.rubyCredited);
        sold++;
        if (rack.main === i) mainSold = true;
      }
    }
    rack.servers.filter((server) => getRackOf(server.at) === place).forEach((server) => {
      rubies += getServerRefund();
      rack.servers.splice(rack.servers.indexOf(server), 1);
    });
    const panel = rack.patch && rack.patch.panels.find((item) => item.place === place);
    if (panel) {
      const to = rack.places.find((spot) => !rack.patch.panels.some((item) => item.place === spot));
      if (to !== undefined) {
        panel.place = to;
      } else {
        panel.plugs.forEach((plug) => { if (plug) rack.patch.stock[plug] = (rack.patch.stock[plug] || 0) + 1; });
        rubies += getPanelPrice(panel);
        rack.patch.panels.splice(rack.patch.panels.indexOf(panel), 1);
      }
    }
    // Ein Rack (Halle: eine Spalte aus 3 und 7) wird einmal erstattet
    if (!hall || place === 3 || (place === 7 && !gone.includes(3))) rubies += OLD_RACK_REFUND[hall ? 'jungle' : 'cellar'];
  });
  state.rubies += rubies;
  if (mainSold) loadUnitIntoMain(rack.units.findIndex(Boolean));
  shrinkNote = { rubies, sold, hall };
}

/* ----- Leitung und Wirkung der Server ----- */
// (mainPorts: auch für "was wäre mit einem Port mehr")
function getLineSupply(mainPorts = getPortCount()) {
  if (!state.rack) return 0;
  return state.rack.units.reduce((sum, unit, i) => (unit ? sum + (i === state.rack.main ? mainPorts : getUnitPortCount(unit)) : sum), 0) / LINE_PORTS;
}
const getLineDemand = () => getServers().length * SERVER_LINE;
const getServerThrottle = (mainPorts) => (getServers().length ? Math.min(1, getLineSupply(mainPorts) / getLineDemand()) : 1);
const getPart = (id) => SERVER_PARTS.find((part) => part.id === id);
const getPartSum = (id) => getServers().reduce((sum, server) => sum + server[id], 0) * getPart(id).amount;
// Produktion aller Server als Anteil der Switch-Produktion (1 = noch einmal so viel)
const getServerShare = (mainPorts) => (getServers().length ? (getServers().length * SERVER_BASE + getPartSum('cpu')) * getServerThrottle(mainPorts) : 0);
const getServerRate = () => (getServers().length ? (getMainBitsPerSecond() + getParkedRate()) * getServerShare() : 0);
const getServerClickBonus = () => getPartSum('ram');
function getServerRubyBonus(index) {
  const server = getServerAt(index);
  return server ? server.ssd * getPart('ssd').amount : 0;
}
const getServerHeat = (mainPorts) => getServers().length * getServerThrottle(mainPorts) * SERVER_HEAT;
// Läuft in der HE dieses Anschlusses etwas, das Kunden versorgen kann?
function isJackLive(jack, panel = getPanel()) {
  const index = getJackUnit(jack, panel);
  return getServerAt(index) ? getLineSupply() > 0 : getRackUnitPorts(index) > 0;
}

/* Preis der nächsten Stufe: Bits, bei einem Durchbruch (Stufe 5, 10, 15)
 * stattdessen 1, 2 bzw. 3 Blue Rubys. Rechnen hier, Anzeige in der Serveransicht. */
const isPartBreak = (server, part) => (server[part.id] + 1) % SERVER_BREAK === 0;
const getPartCost = (server, part) => Math.ceil(part.cost * SERVER_TIERS[server.tier] * SERVER_PART_GROWTH ** server[part.id]);
const getPartBlueCost = (server, part) => (isPartBreak(server, part) ? (server[part.id] + 1) / SERVER_BREAK : 0);
function canUpgradePart(server, part) {
  if (server[part.id] >= SERVER_LEVELS) return false;
  return isPartBreak(server, part) ? state.blueRubies >= getPartBlueCost(server, part) : state.bits >= getPartCost(server, part);
}

// true = gekauft
function upgradeServer(at, partId) {
  const server = getServers().find((item) => item.at === at);
  const part = getPart(partId);
  if (!server || !part || !canUpgradePart(server, part)) return false;
  if (isPartBreak(server, part)) {
    playSound('breakthrough');
    state.blueRubies -= getPartBlueCost(server, part);
  } else {
    playSound('upgrade');
    state.bits -= getPartCost(server, part);
  }
  server[partId]++;
  saveGame();
  updateUI();
  return true;
}

/* ----- Server im Rack ----- */
// Front als Zeichnung, 720 breit wie ein Racky: Laufwerke zeigen die SSD-Stufe,
// die Balken CPU und RAM. Maße: 3 HE samt der zwei Abstände dazwischen.
// Die LEDs blinken umso schneller, je höher die CPU-Stufe (--blink, CSS)
function serverFaceHtml(server) {
  const drives = 2 + Math.round((server.ssd / SERVER_LEVELS) * 10);
  const bays = Array.from({ length: 12 }, (_, i) => {
    const x = 34 + (i % 4) * 98;
    const y = 24 + Math.floor(i / 4) * 86;
    const on = i < drives;
    return `<g transform="translate(${x} ${y})"><rect width="90" height="78" rx="5" fill="${on ? '#2b3743' : '#12181f'}" stroke="#05080b" stroke-width="3"/>${on
      ? `<path d="M14 18H62M14 30H62M14 42H62" stroke="#0d1319" stroke-width="5"/><rect x="12" y="56" width="52" height="11" rx="3" fill="#4b5c6b"/><circle class="server-led" style="--d: ${(i * 137) % 900}ms" cx="77" cy="61" r="5.5" fill="#34d399"/>`
      : '<path d="M12 39H78" stroke="#1d262f" stroke-width="4"/>'}</g>`;
  }).join('');
  const step = 178 / SERVER_LEVELS;
  const bars = (level, y, color, name) => `<text x="452" y="${y + 17}" class="server-label">${name}</text>${Array.from({ length: SERVER_LEVELS }, (_, i) => `<rect x="${(514 + i * step).toFixed(1)}" y="${y}" width="${(step - 2.5).toFixed(1)}" height="22" rx="2.5" fill="${i < level ? ((i + 1) % SERVER_BREAK ? color : '#60a5fa') : '#1a232c'}"/>`).join('')}`;
  return `<svg class="server-face" style="--blink: ${Math.round(1700 - (server.cpu / SERVER_LEVELS) * 1350)}ms" viewBox="0 0 720 300" preserveAspectRatio="none" aria-hidden="true">
    <rect x="2" y="2" width="716" height="296" rx="9" fill="#1c252e" stroke="#4c5c69" stroke-width="3"/><path d="M8 5H712" stroke="#9db2c2" stroke-width="3" opacity="0.6"/>
    <rect x="22" y="14" width="406" height="272" rx="7" fill="#0a0f14"/>${bays}
    <rect x="442" y="18" width="256" height="112" rx="8" fill="#0b141b"/>${bars(server.cpu, 34, '#38bdf8', 'CPU')}${bars(server.ram, 84, '#a78bfa', 'RAM')}
    <path d="M452 152H690M452 168H690M452 184H690M452 200H690M452 216H690M452 232H690" stroke="#070b0f" stroke-width="8"/>
    <circle cx="462" cy="264" r="10" fill="none" stroke="#7dd3fc" stroke-width="4"/><path d="M462 254v9" stroke="#7dd3fc" stroke-width="4"/><text x="690" y="273" text-anchor="end" class="server-brand">PABLO</text></svg>`;
}

const getServerText = (at) => `${getRackTotal() > 1 ? `${getRackName(getRackOf(at))} · ` : ''}HE ${getHeOf(at)} bis ${getHeOf(at) + SERVER_HE - 1}`;

// Über renderRack, nur bei Änderungen
function renderRackServers() {
  document.querySelectorAll('.rack-server').forEach((el) => el.remove());
  rackView.slots.forEach(({ el }, i) => {
    const server = getServerAt(i);
    const top = Boolean(server) && server.at === i;
    el.classList.toggle('has-server', top);
    el.classList.toggle('is-covered', Boolean(server));
    if (!top) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rack-server';
    button.dataset.server = i;
    button.setAttribute('aria-label', `Server in ${getServerText(i)}: Ausbau öffnen`);
    button.innerHTML = serverFaceHtml(server);
    el.appendChild(button);
  });
}

function playServerInsert(at) {
  const el = document.querySelector(`.rack-server[data-server="${at}"]`);
  if (!el || reduceMotion.matches || typeof el.animate !== 'function') return;
  rackFx.busy = true;
  playSound('slideIn');
  const anim = el.animate([
    { transform: 'translateX(70%)', opacity: 0 },
    { transform: 'translateX(-2%)', opacity: 1, offset: 0.8 },
    { transform: 'translateX(0)' },
  ], { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  anim.onfinish = anim.oncancel = () => { rackFx.busy = false; };
  getRackEl(at).animate([{ translate: '0 0' }, { translate: '3px 0' }, { translate: '-2px 0' }, { translate: '0 0' }], { duration: 260, delay: 660 });
}

/* ----- Platz wählen: Einbauen und Umbauen -----
 * placing = { kind: 'rack' | 'panel' | 'switch' | 'server', id, from }. from fehlt
 * bei Neuem aus dem Inventar, sonst ist es die bisherige HE bzw. der Stellplatz. */
let placing = null;
const PLACING_TEXT = { rack: ['dem', 'das', 'Rack'], panel: ['dem', 'das', 'Patchpanel'], switch: ['dem', 'der', 'Switch'], server: ['dem', 'der', 'Server'], fan: ['dem', 'der', 'Lüftereinschub'], nas: ['dem', 'das', 'NAS'], ups: ['der', 'die', 'USV'] };
const getPlacingKind = (id) => ({ rack6: 'rack', patch12: 'panel', server: 'server', ...Object.fromEntries(DEVICE_IDS.map((type) => [type, 'device'])) }[id] || 'switch');

// Erlaubte Ziele. Beim Umbauen dürfen Switches und Panels auch Plätze tauschen.
function getPlaceTargets({ kind, id, from }) {
  const { rack } = state;
  const isNew = from === undefined;
  // Halle: ein Hochrack kommt auf eine Spalte ohne obere Hälfte (leer: ganz neu, sonst ersetzt es das 6-HE-Rack)
  if (kind === 'rack' && getSite() === 'jungle') return HALL_COLUMNS.filter(([, top]) => !hasPlace(top)).map(([, top]) => top);
  if (kind === 'rack') return getPlaceOrder().filter((place) => !hasPlace(place));
  if (kind === 'panel') return getPlaces().filter((place) => (isNew ? !getPanelAt(place) : place !== from));
  if (kind === 'switch') return getRackCells().filter((i) => isSlotFree(i) || (!isNew && i !== from && rack.units[i]));
  if (kind === 'device') return getDeviceStarts(id, isNew ? null : getDeviceAt(from)).filter((at) => at !== from);
  if (isNew) return getServerStarts();
  const own = getServerAt(from);
  // Switches im Weg ziehen dorthin, wo der Server vorher war
  return getRackCells().filter((at) => at !== from && isServerStart(at)
    && getServerCells(at).every((i) => !getDeviceAt(i) && (!getServerAt(i) || getServerAt(i) === own)));
}

function placeFromStore(id) {
  return Boolean(state.rack.store[id]) && startPlacing({ kind: getPlacingKind(id), id });
}

function startPlacing(next) {
  stopPlacing();
  if (!isChapter2() || !state.rack || garageCam.busy || rackFx.busy || garageMove.running) return false;
  const targets = getPlaceTargets(next);
  if (!targets.length) return false;
  if (openDockWindow) setDockWindow(null);
  showRackOverview();
  if (next.from === undefined && targets.length === 1) { // nichts zu wählen
    finishPlacing(next, targets[0]);
    return true;
  }
  placing = next;
  garageEl.classList.add('is-placing');
  const [withText, article, name] = PLACING_TEXT[next.kind === 'device' ? next.id : next.kind];
  const bar = document.getElementById('place-bar');
  bar.hidden = false;
  bar.querySelector('span').innerHTML = `<b>Wohin ${next.from === undefined ? `mit ${withText}` : `soll ${article}`} ${name}?</b> Klick auf einen leuchtenden Platz.`;
  bar.querySelector('button').textContent = next.from === undefined ? 'Später' : 'Abbrechen';
  renderPlaceTargets(targets);
  return true;
}

function stopPlacing() {
  if (!placing) return;
  placing = null;
  garageEl.classList.remove('is-placing');
  document.getElementById('place-bar').hidden = true;
  document.querySelectorAll('.place-target, .place-ghost').forEach((el) => el.remove());
}

function addPlaceTarget(parent, target, className, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `place-target ${className}`;
  button.dataset.target = target;
  button.setAttribute('aria-label', label);
  parent.appendChild(button);
}

function renderPlaceTargets(targets) {
  const { kind } = placing;
  const { units } = state.rack;
  if (kind === 'rack') {
    targets.forEach((place) => {
      const hall = getSite() === 'jungle';
      const empty = hall && !hasPlace(HALL_COLUMNS[getHallColumn(place)][0]);
      // Halle: Ziel über die ganze Spalte (leer) bzw. über das alte 6-HE-Rack, das ersetzt wird
      const where = hall ? `is-hall-col${getHallColumn(place)}${empty ? ' is-empty' : ''}` : `is-place-${place}`;
      addPlaceTarget(getHallRowEl() || garageSceneEl, place, `is-rack ${where}`, hall ? `Hochrack als ${getRackName(place)} aufstellen` : `${getRackName(place)} aufstellen`);
    });
  } else if (kind === 'panel') {
    targets.forEach((place) => addPlaceTarget(rackEls[place].el, place, `is-panel${getPanelAt(place) ? ' is-swap' : ''}`, `Patchpanel auf ${getRackName(place)} setzen`));
  } else if (kind === 'switch') {
    targets.forEach((i) => addPlaceTarget(rackView.slots[i].el, i, units[i] ? 'is-swap' : '', `${getHeText(i)}${units[i] ? ', tauschen' : ''}`));
  } else {
    // Jede HE führt zum nächstgelegenen Block, der sie enthält
    getRackCells().forEach((i) => {
      const size = kind === 'device' ? DEVICE_TYPES[placing.id].he : SERVER_HE;
      const [at] = targets.filter((start) => i >= start && i < start + size).sort((a, b) => Math.abs(i - (size >> 1) - a) - Math.abs(i - (size >> 1) - b));
      if (at !== undefined) addPlaceTarget(rackView.slots[i].el, at, units[i] ? 'is-swap' : '', kind === 'device' ? getDeviceText(at) : getServerText(at));
    });
  }
}

// Vorschau: So viel Platz nimmt der Server an dieser Stelle ein
function showPlaceGhost(target) {
  document.querySelectorAll('.place-ghost').forEach((el) => el.remove());
  if (!placing || placing.kind !== 'server') return;
  const ghost = document.createElement('span');
  ghost.className = 'place-ghost';
  rackView.slots[target].el.appendChild(ghost);
}

function finishPlacing(item, target) {
  const { kind, id, from } = item;
  stopPlacing();
  if (!getPlaceTargets(item).includes(target)) return;
  if (from === undefined) {
    if (!state.rack.store[id]) return;
    state.rack.store[id]--;
    if (kind === 'rack') installRackAt(target);
    else if (kind === 'panel') installExtraPanel(target);
    else if (kind === 'switch') installRackSwitch(id, target);
    else if (kind === 'device') installDevice(id, target);
    else installServer(target);
    markByteroItem(kind, id, target); // von Bytero bezahlt? (baron.js)
    updateUI();
    return;
  }
  if (kind === 'panel') movePanel(from, target);
  else if (kind === 'device') moveDevice(from, target);
  else moveInRack(kind, from, target);
  updateUI();
  if (!isEditing()) setDockWindow('base');
}

function installRackAt(place) {
  const { rack } = state;
  // Hochrack auf einer leeren Spalte: untere Hälfte gleich mit
  const base = getSite() === 'jungle' && isHallTop(place) ? HALL_COLUMNS[getHallColumn(place)][0] : null;
  // Steht unten schon ein 6-HE-Rack, ersetzt das Hochrack es: Tausch wie in der Garage (playRackSwap)
  let shot = null;
  if (base !== null && hasPlace(base)) {
    showRackOverview();
    updateRack();
    shot = captureRackSwap(rackEls[base].el);
  }
  if (base !== null && !hasPlace(base)) rack.places.push(base);
  rack.places.push(place);
  while (rack.units.length < (Math.max(...rack.places) + 1) * RACK_HE) rack.units.push(null);
  saveGame();
  showRackOverview();
  if (shot) {
    updateRack();
    playRackSwap(shot, [rackEls[place].el]);
    return;
  }
  playRackArrive(rackEls[place].el);
}

function installServer(at) {
  const { servers } = state.rack;
  const tier = SERVER_TIERS.findIndex((_, i) => !servers.some((server) => server.tier === i));
  servers.push({ at, tier: Math.max(0, tier), lv: SERVER_LEVELS, cpu: 0, ram: 0, ssd: 0 });
  saveGame();
  showRackOverview();
  playServerInsert(at);
}

// Switch oder Server versetzen. Was am Ziel steckt, wechselt auf die frei werdenden HE.
function moveInRack(kind, from, target) {
  const { rack } = state;
  const { units, main } = rack;
  if (kind === 'switch') {
    [units[from], units[target]] = [units[target], units[from]];
    if (main === from) rack.main = target;
    else if (main === target) rack.main = from;
  } else {
    const old = getServerCells(from);
    const next = getServerCells(target);
    const enter = next.filter((i) => !old.includes(i));
    const leave = old.filter((i) => !next.includes(i));
    enter.forEach((i, k) => {
      units[leave[k]] = units[i];
      units[i] = null;
      if (main === i) rack.main = leave[k];
    });
    rack.servers.find((server) => server.at === from).at = target;
  }
  saveGame();
  rackView.key = null;
  showRackOverview();
  if (kind === 'switch') playUnitInsert(target);
  else playServerInsert(target);
}

// Kunden, Sterne und Kabel bleiben am Panel
function movePanel(from, target) {
  const panel = getPanelAt(from);
  const other = getPanelAt(target);
  panel.place = target;
  if (other) other.place = from;
  customersView.active = target;
  saveGame();
  showRackOverview();
  updateCustomersUi();
  playPanelArrive(rackPanels[target].el);
}

const getServerRefund = () => SERVER_PRICES[Math.max(1, getOwnedCount(SERVER_PRODUCT)) - 1];

// Server verkaufen (Bearbeitungsmodus): Anteil des Kaufpreises nach Zustand (share)
function removeServer(at, share = 1) {
  const { servers } = state.rack;
  const index = servers.findIndex((server) => server.at === at);
  if (index < 0 || rackFx.busy || garageCam.busy || garageMove.running) return false;
  stopPlacing();
  const refund = Math.floor(getServerRefund() * share);
  playSound('slideOut');
  servers.splice(index, 1);
  state.rubies += refund;
  saveGame();
  showRackOverview();
  updateUI();
  if (!garageEl.hidden) floatGarageGain(getRackEl(at), `+${formatRubies(refund)}`, 'is-ruby');
  return refund;
}

/* ----- Fenster "Basis" ----- */
const formatLine = (value) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });

// Alles, wovon die Texte hier abhängen (für renderBase)
function getRacksKey() {
  const { rack } = state;
  return JSON.stringify([rack.places, rack.servers, rack.store, rack.patch && rack.patch.panels.map((panel) => panel.place), getLineSupply()]);
}

function getStoreHtml() {
  const items = Object.entries(state.rack.store).filter(([, count]) => count);
  if (!items.length) return '';
  return `
      <section class="rack-bonus rack-list" aria-label="Inventar">
        <div class="rack-bonus-head"><b>Inventar</b></div>
        <p>Gekauft, aber noch nicht eingebaut. Bringt so genau nichts.</p>
        <ul>${items.map(([id, count]) => `<li><span>${count} × ${getShopItem(id).name}</span>
          <button type="button" class="base-btn is-primary" data-base="place" data-item="${id}">Einbauen</button></li>`).join('')}</ul>
      </section>`;
}

// Server von links nach rechts, im Rack von oben nach unten
const getSortedServers = () => getPlaceOrder().flatMap((place) => getServers().filter((server) => getRackOf(server.at) === place).sort((a, b) => a.at - b.at));
const getServerTab = (at) => `${getPlaceName(getRackOf(at))} · HE ${getHeOf(at)}–${getHeOf(at) + SERVER_HE - 1}`;
const getPartLevelSum = (server) => SERVER_PARTS.reduce((sum, part) => sum + server[part.id], 0);

// Leitung: Balken und Hinweis (Basis und Serveransicht)
function getServerLineHtml() {
  const supply = getLineSupply();
  const demand = getLineDemand();
  const short = supply < demand;
  const speed = `Zu wenig Leitung: Deine Server laufen nur mit ${Math.round(getServerThrottle() * 100)} %.`;
  const hint = !short ? 'Alle Server bekommen genug Leitung.'
    : getRackSwitchCount('racky1') ? `${speed} Tausch einen Racky V1 gegen einen V2 oder bau Ports aus.`
    : `${speed} Mehr aktive Ports helfen.`;
  return `<div class="server-line${short ? ' is-short' : ''}"><span>Leitung</span><b>${formatLine(supply)} / ${demand}</b><i style="--p: ${Math.round(Math.min(1, supply / demand) * 100)}%"></i></div>
        <p class="server-line-hint">${hint}</p>`;
}

// Knöpfe dieser Abschnitte (aus initBase). true = erledigt
function onRacksAction(action, button) {
  if (action === 'place') placeFromStore(button.dataset.item);
  else if (action === 'server-view') {
    openServerView(Number(button.dataset.server));
    return true;
  } else return false;
  renderBase();
  return true;
}

/* ----- Serveransicht -----
 * Klick auf einen Server im Rack zoomt heran wie beim Switch und beim Patchpanel
 * (garageCam.view = 'server', CSS body.server-view). Geklickt wird hier nichts:
 * In der Mitte steht der Server groß, darunter eine Infozeile wie beim Switch.
 * Ausgebaut wird im Fenster "Ausbau" rechts (Knopf im Aktionsmenü), das nach
 * der Kamerafahrt von selbst aufgeht. Zu einem anderen Server geht es über die
 * Garage oder das Fenster "Basis", nicht direkt von hier. */
const serverView = { at: null, key: null };
const getServerWrapper = () => document.getElementById('server-wrapper');
const getViewServer = () => getServers().find((server) => server.at === serverView.at);
const isServerView = () => document.body.classList.contains('server-view');

function openServerView(at) {
  if (openDockWindow) setDockWindow(null);
  zoomToServer(at);
}

function zoomToServer(at) {
  if (placing || !getServers().some((server) => server.at === at) || !isGarageOverview() || garageCam.busy || rackFx.busy || garageMove.running) return false;
  if (rackFocus.index !== null && rackFocus.index !== getRackOf(at)) { // Nachbar-Rack am Bildrand: erst hinüber
    requestRackFocus(getRackOf(at));
    return false;
  }
  revealHallPlace(getRackOf(at));
  serverView.at = at;
  renderServerView(true);
  garageCam.busy = true; // ab hier keine weiteren Klicks
  const wrap = getServerWrapper();
  const motion = uiReady && !reduceMotion.matches && typeof wrap.animate === 'function' && !garageEl.hidden;
  if (!motion) {
    resetGaragePan();
    showSwitchView('server');
    setDockWindow('server');
    garageCam.busy = false;
    return true;
  }
  setCamLock(true);
  releaseGaragePan(50);
  setTimeout(() => playGarageZoomIn('server'), 120);
  return true;
}

// Prozent mit höchstens einer Nachkommastelle: 0,02 -> "2", 0,0167 -> "1,7"
const formatPartPercent = (value) => (value * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const blueIconHtml = '<svg class="ruby-icon is-blue" viewBox="0 0 24 24" aria-hidden="true"><path class="ruby-facet-a" d="M7 3h10l5 6-10 12L2 9z"/><path class="ruby-facet-b" d="M2 9h20L12 21z"/><path class="ruby-facet-c" d="M7 3l2 6h6l2-6M9 9l3 12 3-12"/></svg>';
const SERVER_DOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="17" height="7" rx="1.5"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/></svg>';

// Eine Zeile im Fenster "Ausbau": Stufen, Wirkung jetzt -> danach, Kaufknopf
function getPartRowHtml(server, part) {
  const level = server[part.id];
  const full = level >= SERVER_LEVELS;
  const brk = !full && isPartBreak(server, part);
  const now = `+${formatPartPercent(level * part.amount)} %`;
  const next = `+${formatPartPercent((level + 1) * part.amount)} %`;
  const pips = Array.from({ length: SERVER_LEVELS }, (_, i) => `<i class="${[i < level ? 'is-on' : '', (i + 1) % SERVER_BREAK ? '' : 'is-break', i === level && !full ? 'is-next' : ''].filter(Boolean).join(' ')}"></i>`).join('');
  const blue = getPartBlueCost(server, part);
  const missing = blue - state.blueRubies;
  const price = full ? ''
    : brk ? `<span class="sv-price is-blue">${blueIconHtml}${blue}<span class="visually-hidden"> Blue Ruby${blue > 1 ? 's' : ''}</span></span>`
    : `<span class="sv-price">${formatBits(getPartCost(server, part))}</span>`;
  const toBreak = SERVER_BREAK - ((level + 1) % SERVER_BREAK);
  const note = full ? 'Mehr geht nicht. Er hat es versucht.'
    : brk ? (missing <= 0 ? `Durchbruch: kostet ${blue > 1 ? `${blue} Blue Rubys` : '1 Blue Ruby'} statt Bits.` : `Durchbruch: Dir ${missing > 1 ? `fehlen noch ${missing} Blue Rubys` : 'fehlt noch 1 Blue Ruby'}.`)
    : `Noch ${toBreak} Stufe${toBreak > 1 ? 'n' : ''} bis zum nächsten Durchbruch.`;
  return `<article class="sv-part is-${part.id}${brk ? ' is-break' : ''}${full ? ' is-full' : ''}" data-part-card="${part.id}">
        <header><b>${part.name}</b><span>${part.effect}</span><em>${level} / ${SERVER_LEVELS}</em></header>
        <div class="sv-pips" aria-hidden="true">${pips}</div>
        <div class="sv-row">
          <p class="sv-effect">${full ? `<b>${now}</b>` : `${now} <span aria-hidden="true">→</span><span class="visually-hidden">danach</span> <b>${next}</b>`}</p>
          <button type="button" class="sv-buy" data-sv="up" data-part="${part.id}"${canUpgradePart(server, part) ? '' : ' disabled'}>
            <span>${full ? 'Voll' : brk ? 'Durchbruch' : 'Ausbauen'}</span>${price}</button>
        </div>
        <small>${note}</small>
      </article>`;
}

// Mitte: Front groß und Infozeile. Fenster: Kopf und je eine Zeile für CPU, RAM, SSD.
// Nur bei Änderungen neu zeichnen (Kaufbarkeit, Stufen, Leitung, Fenster offen)
function renderServerView(force = false) {
  const wrap = getServerWrapper();
  const server = getViewServer();
  const body = document.getElementById('server-body');
  if (!wrap || !server) return;
  const open = !dockWindows.server.hidden;
  const key = JSON.stringify([serverView.at, server, state.blueRubies, getLineSupply(), open,
    SERVER_PARTS.map((part) => canUpgradePart(server, part))]);
  if (!force && key === serverView.key) return;
  serverView.key = key;
  const share = (SERVER_BASE + server.cpu * getPart('cpu').amount) * getServerThrottle();
  const supply = getLineSupply();
  const demand = getLineDemand();
  wrap.querySelector('.server-big').innerHTML = serverFaceHtml(server);
  wrap.querySelector('.server-stats').innerHTML = `
        <div class="info-item"><span class="rate-label">Produktion</span><span class="rate-value">+${formatPartPercent(share)} %</span></div>
        <div class="info-item${supply < demand ? ' is-short' : ''}"><span class="rate-label">Leitung</span><span class="rate-value">${formatLine(supply)} / ${demand}</span></div>
        <div class="info-item"><span class="rate-label">Ausbau</span><span class="rate-value">${getPartLevelSum(server)} / ${SERVER_PARTS.length * SERVER_LEVELS}</span></div>`;
  wrap.querySelector('.server-line-hint').textContent = supply < demand
    ? `Zu wenig Leitung: Deine Server laufen nur mit ${Math.round(getServerThrottle() * 100)} %.` : '';
  if (!open) return;
  body.innerHTML = `
      <header class="base-hero">
        <span class="base-hero-icon">${SERVER_DOCK_ICON}</span>
        <span class="base-kicker">${SERVER_PRODUCT.name} · ${getServerTab(server.at)}</span>
        <h2 class="base-title">Ausbau</h2>
        <p class="base-text">Bits für jede Stufe, Blue Rubys für jeden Durchbruch. Ausbauen geht nur, zurückbauen nicht.</p>
      </header>
      ${SERVER_PARTS.map((part) => getPartRowHtml(server, part)).join('')}`;
}

// Rückmeldung nach dem Kauf: Zeile leuchtet auf, beim Durchbruch auch der Server
function playPartBought(partId, brk) {
  const card = document.querySelector(`#server-body [data-part-card="${partId}"]`);
  if (!card || reduceMotion.matches || typeof card.animate !== 'function') return;
  const glow = brk ? 'rgba(96, 165, 250, 0.9)' : 'rgba(56, 189, 248, 0.55)';
  card.animate([{ boxShadow: `0 0 0 2px ${glow}, 0 0 ${brk ? 30 : 14}px ${glow}` }, { boxShadow: '0 0 0 2px transparent' }], { duration: brk ? 1400 : 700, easing: 'ease-out' });
  const pip = card.querySelectorAll('.sv-pips i.is-on');
  const last = pip[pip.length - 1];
  if (last) last.animate([{ transform: `${last.classList.contains('is-break') ? 'rotate(45deg) ' : ''}scale(1.8)`, filter: 'brightness(2)' }, { filter: 'none' }], { duration: 500, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
  if (brk) {
    const face = getServerWrapper().querySelector('.server-big');
    face.animate([{ filter: 'brightness(1.5)' }, { filter: 'drop-shadow(0 0 22px #60a5fa) brightness(1.15)', offset: 0.3 }, { filter: 'none' }], { duration: 1200, easing: 'ease-out' });
  }
}

// Knopf "Ausbau" im Aktionsmenü: nur in der Serveransicht (aus updateBase)
function updateServerDock(on) {
  const button = document.getElementById('dock-server');
  if (button.hidden === on) {
    button.hidden = !on;
    if (!on && openDockWindow === 'server') setDockWindow(null);
  }
}

function initServerView() {
  document.getElementById('server-body').addEventListener('click', (event) => {
    const button = event.target.closest('[data-sv="up"]');
    const server = getViewServer();
    const part = button && getPart(button.dataset.part);
    if (!part || !server || garageCam.busy) return;
    const brk = isPartBreak(server, part);
    if (upgradeServer(server.at, part.id)) {
      renderServerView(true);
      playPartBought(part.id, brk);
      const again = document.querySelector(`#server-body [data-part="${part.id}"]`);
      if (again && !again.disabled) again.focus(); // Tastatur: gleich noch eine Stufe
    }
  });
}
function initRacks() {
  garageSceneEl.addEventListener('click', (event) => {
    const target = event.target.closest('.place-target');
    if (target && placing) {
      finishPlacing(placing, Number(target.dataset.target));
      return;
    }
    const server = event.target.closest('.rack-server');
    if (!server || placing || garageCam.busy || rackFx.busy) return;
    const at = Number(server.dataset.server);
    // Nachbar-Rack am Bildrand: erst hinüber, wie bei den Switches
    if (rackFocus.index !== null && rackFocus.index !== getRackOf(at)) requestRackFocus(getRackOf(at));
    else zoomToServer(at);
  });
  initServerView();
  initEditMode(); // bearbeiten.js
  ['pointerover', 'focusin'].forEach((type) => garageSceneEl.addEventListener(type, (event) => {
    const target = event.target.closest('.place-target');
    if (target) showPlaceGhost(Number(target.dataset.target));
  }));
  document.querySelector('#place-bar button').addEventListener('click', stopPlacing);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && placing && !openModalEl) stopPlacing();
  });
  if (shrinkNote && shrinkNote.rubies) {
    const { rubies, sold, hall } = shrinkNote;
    setTimeout(() => showAchievementToast({
      icon: 'bolt', kicker: hall ? 'Die Halle wurde umgebaut' : 'Der Keller wurde umgebaut', dock: 'base',
      name: hall ? 'Platz für drei Hochracks' : 'Platz für zwei Racks',
      rewardText: `Was keinen Platz mehr hatte, ist erstattet: ${formatRubies(rubies)}${sold ? ` (darunter ${sold === 1 ? '1 Switch' : `${sold} Switches`})` : ''}.`,
    }), 3200);
  }
  if (racksNote) {
    const { count, rubies } = racksNote;
    setTimeout(() => showAchievementToast({
      icon: 'bolt', kicker: 'Der Keller wurde umgebaut', dock: 'base',
      name: `${count} Switches zurückgegeben`, rewardText: `${formatRubies(rubies)} und alle Upgrade-Bits zurück. Platz für Server!`,
    }), 2500);
  }
}
