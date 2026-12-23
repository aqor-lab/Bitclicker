/* =========================================================
 * Bearbeitungsmodus (ab der Garage)
 * (geladen nach racks.js und vor script.js, daher greifen nur Funktionen auf
 *  dessen Werte zu)
 *
 *  - Knopf "Bearbeiten" unten rechts in der Raumansicht. Eingeschaltet wird der
 *    Raum leicht abgedunkelt, jedes Teil leuchtet beim Darüberfahren auf und
 *    zeigt Zustand und Verkaufspreis. Ein Klick öffnet ein kleines Menü:
 *    Umbauen (kostenlos, racks.js startPlacing) oder Verkaufen.
 *  - Einheitlicher Zustand für jede Hardware (getWear): Jedes Teil meldet nur,
 *    wie weit es ausgebaut ist (done von max).
 *      nichts ausgebaut   -> "wie neu"         100 % zurück
 *      teilweise          -> "leicht benutzt"   75 % zurück
 *      voll ausgebaut     -> "gebraucht"        50 % zurück
 *    Grundlage ist der aktuelle Preis dieser Bauart (der zuletzt gezahlte).
 *    Switch: Ports · Server: Ausbaustufen · Patchpanel: Kunden · Rack: nur leer.
 *  - Das letzte Stück jeder Sorte bleibt drin (Switch, Patchpanel, Rack).
 *    Racks lassen sich nur im Keller verkaufen und nur leer.
 *  - Nach dem Verkauf gibt es ein paar Sekunden lang "Rückgängig" (Schnappschuss
 *    des Racks; die Rubys werden wieder abgezogen).
 *  - Einen Tausch (alter Switch in Zahlung) gibt es nicht mehr.
 * ========================================================= */
const WEAR = [
  { id: 'new', name: 'wie neu', share: 1 },
  { id: 'used', name: 'leicht benutzt', share: 0.75 },
  { id: 'worn', name: 'gebraucht', share: 0.5 },
];
// Von Bytero bezahlt (baron.js): bringt beim Verkauf nichts, die Schulden bleiben
const WEAR_BYTERO = { id: 'bytero', name: 'von Bytero bezahlt', share: 0 };
const EDIT_UNDO_MS = 6000;

const getWear = (done, max) => (done <= 0 ? WEAR[0] : done >= max ? WEAR[2] : WEAR[1]);
const getSalePrice = (price, wear) => Math.floor(price * wear.share);

const editMode = { on: false, item: null, undo: null, undoTimer: 0, tipKey: '' };
const isEditing = () => editMode.on;

const editEls = {};

/* ----- Was ist das für ein Teil? -----
 * Liefert { kind, key, name, wear, price, sale, why, loss, move } oder null.
 * why: Grund, warum es sich nicht verkaufen lässt (sonst leer). */
function getEditItem(kind, key) {
  const { rack } = state;
  if (!rack) return null;
  if (kind === 'switch') {
    const unit = rack.units[key];
    if (!unit) return null;
    const model = SWITCH_MODELS[unit.model];
    const ports = getRackUnitPorts(key);
    return finishEditItem({
      kind, key, name: model.name.replace('SculptNet ', ''), wear: getWear(ports, model.ports), price: getUnitRefund(unit.model),
      detail: `${getHeText(key)} · ${portsText(ports)}`,
      why: getRackSwitchCount() < 2 ? 'Der letzte Switch bleibt drin.' : '',
      loss: getLossText(key),
    });
  }
  if (kind === 'server') {
    const server = rack.servers.find((item) => item.at === key);
    if (!server) return null;
    const max = SERVER_PARTS.length * SERVER_LEVELS;
    return finishEditItem({
      kind, key, name: 'Server', wear: getWear(getPartLevelSum(server), max), price: getServerRefund(),
      detail: `${getServerText(key)} · Ausbau ${getPartLevelSum(server)} / ${max}`,
      loss: 'Sein Ausbau ist danach weg.',
    });
  }
  if (kind === 'device') { // neue Hardware (geraete.js): Zustand nach DEVICE_TYPES[type].progress
    const device = getDevices().find((item) => item.at === key);
    if (!device) return null;
    const spec = DEVICE_TYPES[device.type];
    const [done, max] = spec.progress(device);
    return finishEditItem({
      kind, key, type: device.type, name: spec.name, wear: getWear(done, max), price: getDevicePrice(device.type),
      detail: `${getDeviceText(key)} · ${spec.he} HE`,
      loss: device.type === 'fan' ? `Sein Bonus von bis zu +${formatDevicePercent(FAN_BONUS)} % Produktion ist danach weg.`
        : device.type === 'nas' ? `Die Backups ziehen aus, der Rubys-Bonus ist weg. Gute Platten kommen ins Fach.`
        : device.type === 'ups' ? `Der Übertaktungs-Boost in diesem Rack ist weg. Ein voller Akku kommt ins Fach.` : '',
    });
  }
  if (kind === 'panel') {
    const panel = getPanelAt(key);
    if (!panel) return null;
    const customers = panel.jacks.filter(Boolean).length;
    return finishEditItem({
      kind, key, name: panel.model === 'patch6' ? 'Patchpanel' : 'Patchpanel 12', wear: getWear(customers, panel.jacks.length), price: getPanelPrice(panel),
      detail: `${getRackTotal() > 1 ? `${getRackName(key)} · ` : ''}${customers} von ${panel.jacks.length} Kunden`,
      why: getPatch().panels.length < 2 ? 'Das letzte Patchpanel bleibt drin.' : '',
      loss: customers ? `${customers === 1 ? 'Sein Kunde kündigt' : `Seine ${customers} Kunden kündigen`}, die Kabel kommen ins Inventar.` : 'Gesteckte Kabel kommen ins Inventar.',
    });
  }
  if (kind === 'rack') {
    if (!hasPlace(key)) return null;
    return finishEditItem({
      kind, key, name: getSite() === 'cellar' ? getRackName(key) : 'Server-Rack', wear: WEAR[0], price: getRackPrice(),
      detail: `${RACK_HE} HE`,
      why: getRackSellBlock(key),
      loss: '',
      noMove: true,
    });
  }
  return null;
}

function finishEditItem(item) {
  const part = item.kind === 'switch' ? state.rack.units[item.key]
    : item.kind === 'server' ? state.rack.servers.find((server) => server.at === item.key)
    : item.kind === 'device' ? getDevices().find((device) => device.at === item.key) : null;
  if (part && part.bytero) {
    item.wear = WEAR_BYTERO;
    item.loss = `${item.loss ? `${item.loss} ` : ''}Gehört Bytero: Du bekommst nichts, die Schulden bleiben.`;
  }
  item.sale = getSalePrice(item.price, item.wear);
  item.why = item.why || '';
  item.move = !item.noMove && getPlaceTargets({ kind: item.kind, id: item.type, from: item.key }).length > 0;
  return item;
}

// Patchpanel: der Preis, den das letzte dieser Bauart gekostet hat
function getPanelPrice(panel) {
  if (panel.model === 'patch6') return PANEL_PRICE;
  const count = Math.max(1, getOwnedCount(PANEL12_PRODUCT));
  return PANEL12_PRICES[Math.min(count, PANEL12_PRICES.length) - 1];
}

// Rack (nur Keller): der Preis des zuletzt gekauften
const getRackPrice = () => RACK6_PRICES[Math.min(Math.max(1, getRackTotal()), RACK6_PRICES.length) - 1];

function getRackSellBlock(place) {
  if (getSite() !== 'cellar') return getSite() === 'jungle' ? 'Hochracks bleiben in der Halle stehen.' : 'Ohne Rack keine Garage. Das bleibt stehen.';
  if (getRackTotal() < 2) return 'Das letzte Rack bleibt stehen.';
  if (place === 0) return 'Das Rack in der Mitte bleibt stehen, dort fing alles an.';
  const cells = getRackCells().filter((i) => getRackOf(i) === place);
  if (cells.some((i) => state.rack.units[i] || getServerAt(i)) || getPanelAt(place)) return 'Erst ausräumen: Verkauft wird ein Rack nur leer.';
  return '';
}

/* ----- Verkaufen ----- */
function sellEditItem(item) {
  if (item.why || rackFx.busy || garageCam.busy || garageMove.running) return;
  syncRubies();
  saveMainIntoUnit(); // Schnappschuss mit den aktuellen Werten des Haupt-Switches
  const snapshot = structuredClone(state.rack);
  let refund = false;
  if (item.kind === 'switch') refund = removeRackUnit(item.key, item.wear.share);
  else if (item.kind === 'server') refund = removeServer(item.key, item.wear.share);
  else if (item.kind === 'device') refund = removeDevice(item.key, item.wear.share);
  else if (item.kind === 'panel') refund = sellPanel(item.key, item.wear.share);
  else if (item.kind === 'rack') refund = sellRack(item.key);
  if (refund === false) return;
  playSound('ruby');
  closeEditMenu();
  showEditUndo(`${item.name} verkauft (${item.wear.name})`, refund, snapshot);
}

// Patchpanel verkaufen: Kunden kündigen, gesteckte Kabel kommen ins Inventar
function sellPanel(place, share) {
  const patch = getPatch();
  const panel = getPanelAt(place);
  if (!panel || patch.panels.length < 2) return false;
  stopPlacing();
  const refund = Math.floor(getPanelPrice(panel) * share);
  panel.plugs.forEach((plug) => {
    if (plug) patch.stock[plug] = (patch.stock[plug] || 0) + 1;
  });
  patch.panels.splice(patch.panels.indexOf(panel), 1);
  if (customersView.active === place) customersView.active = patch.panels[0].place;
  state.rubies += refund;
  playSound('slideOut');
  saveGame();
  showRackOverview();
  updateCustomersUi();
  updateUI();
  if (!garageEl.hidden) floatGarageGain(rackEls[place].el, `+${formatRubies(refund)}`, 'is-ruby');
  return refund;
}

// Leeres Rack verkaufen (nur Keller)
function sellRack(place) {
  if (getRackSellBlock(place)) return false;
  stopPlacing();
  const refund = getRackPrice();
  if (rackFocus.index !== null) requestRackFocus(null);
  state.rack.places = state.rack.places.filter((p) => p !== place);
  state.rubies += refund;
  playSound('slideOut');
  saveGame();
  rackView.key = null;
  showRackOverview();
  updateUI();
  floatGarageGain(garageSceneEl, `+${formatRubies(refund)}`, 'is-ruby');
  return refund;
}

/* ----- Rückgängig ----- */
function showEditUndo(text, refund, snapshot) {
  clearTimeout(editMode.undoTimer);
  editMode.undo = { refund, snapshot };
  editEls.undoText.innerHTML = `<b>${text}</b> +${formatRubies(refund)}`;
  editEls.undo.hidden = false;
  editEls.undo.classList.remove('is-leaving');
  editMode.undoTimer = setTimeout(hideEditUndo, EDIT_UNDO_MS);
}

function hideEditUndo() {
  clearTimeout(editMode.undoTimer);
  editMode.undo = null;
  editEls.undo.hidden = true;
}

function undoEditSale() {
  const { undo } = editMode;
  if (!undo || garageMove.running) return;
  if (rackFx.busy || garageCam.busy) { // Ausbau-Animation läuft noch: gleich danach
    clearTimeout(editMode.undoTimer);
    editMode.undoTimer = setTimeout(undoEditSale, 150);
    return;
  }
  syncRubies();
  if (state.rubies < undo.refund) { // inzwischen ausgegeben
    editEls.undoText.innerHTML = '<b>Zu spät:</b> Die Rubys sind schon wieder ausgegeben.';
    editMode.undo = null;
    clearTimeout(editMode.undoTimer);
    editMode.undoTimer = setTimeout(hideEditUndo, 2500);
    return;
  }
  stopPlacing();
  state.rubies -= undo.refund;
  state.rack = undo.snapshot;
  const { main } = state.rack;
  if (main !== null && state.rack.units[main]) loadUnitIntoMain(main);
  if (!getPanelAt(customersView.active) && getPatch()) customersView.active = getPatch().panels[0].place;
  hideEditUndo();
  playSound('slideIn');
  saveGame();
  rackView.key = null;
  showRackOverview();
  updateCustomersUi();
  updateUI();
}

/* ----- Ein- und Ausschalten ----- */
function setEditMode(on) {
  if (editMode.on === on) return;
  editMode.on = on;
  closeEditMenu();
  hideEditTip();
  if (on) stopPlacing();
  garageEl.classList.toggle('is-editing', on);
  editEls.toggle.setAttribute('aria-pressed', String(on));
  editEls.toggle.querySelector('.edit-toggle-text').textContent = on ? 'Fertig' : 'Bearbeiten';
  editEls.bar.hidden = !on;
  playSound(on ? 'open' : 'close');
}

// Im Spieltakt (updateBase): Knopf nur in der Raumansicht
function updateEditToggle() {
  if (!editEls.toggle) return;
  const show = isChapter2() && Boolean(state.rack) && getRackSwitchCount() > 0 && isGarageOverview()
    && !garageMove.running && !garageEl.hidden;
  if (editEls.toggle.hidden === show) editEls.toggle.hidden = !show;
  if (!show && editMode.on) setEditMode(false);
  // Beim Umbauen übernimmt die Platz-Leiste oben
  const barHidden = !editMode.on || Boolean(placing);
  if (editEls.bar.hidden !== barHidden) editEls.bar.hidden = barHidden;
}

/* ----- Welches Teil liegt unter dem Zeiger? ----- */
function findEditTarget(el) {
  const unit = el.closest('.rack-unit');
  if (unit) return ['switch', Number(unit.dataset.unit), unit];
  const server = el.closest('.rack-server');
  if (server) return ['server', Number(server.dataset.server), server];
  const device = el.closest('.rack-device');
  if (device) return ['device', Number(device.dataset.device), device];
  const panelEl = el.closest('.rack-panel');
  if (panelEl) {
    const place = rackPanels.findIndex((item) => item.el === panelEl);
    if (place >= 0) return ['panel', place, panelEl];
  }
  if (el.closest('.rack-zoom')) return null; // Zoom bleibt Zoom
  const rackBox = el.closest('.rack');
  if (rackBox) {
    const place = rackEls.findIndex((item) => item.el === rackBox);
    if (place >= 0) return ['rack', place, rackBox];
  }
  return null;
}

/* ----- Kleines Menü am Teil ----- */
// Position relativ zum Rahmen (die Seite ist skaliert, skalierung.js)
function placeNear(box, anchor) {
  const frame = editEls.frame.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const scale = frame.width / editEls.frame.offsetWidth || 1;
  const width = box.offsetWidth;
  const height = box.offsetHeight;
  let left = (rect.right - frame.left) / scale + 12;
  if (left + width > editEls.frame.offsetWidth - 10) left = (rect.left - frame.left) / scale - width - 12;
  left = Math.max(10, left);
  const top = Math.min(Math.max(10, (rect.top + rect.height / 2 - frame.top) / scale - height / 2), editEls.frame.offsetHeight - height - 10);
  box.style.left = `${Math.round(left)}px`;
  box.style.top = `${Math.round(top)}px`;
}

function openEditMenu(kind, key, anchor) {
  const item = getEditItem(kind, key);
  if (!item) return;
  hideEditTip();
  editMode.item = { kind, key };
  document.querySelectorAll('.is-edit-picked').forEach((el) => el.classList.remove('is-edit-picked'));
  anchor.classList.add('is-edit-picked');
  const percent = Math.round(item.wear.share * 100);
  editEls.menu.innerHTML = `
    <div class="edit-menu-head">
      <b>${item.name}</b>
      <span class="edit-wear is-${item.wear.id}">${item.wear.name}</span>
    </div>
    <p class="edit-menu-detail">${item.detail}</p>
    <dl class="edit-menu-price">
      <div><dt>Aktueller Preis</dt><dd>${formatRubies(item.price)}</dd></div>
      <div class="is-total"><dt>Du bekommst ${percent} %</dt><dd>${formatRubies(item.sale)}</dd></div>
    </dl>
    ${item.why ? `<p class="edit-menu-why">${item.why}</p>` : item.loss ? `<p class="edit-menu-loss">${item.loss}</p>` : ''}
    <div class="edit-menu-actions">
      ${item.move ? '<button type="button" class="edit-btn" data-edit="move">Umbauen</button>' : ''}
      <button type="button" class="edit-btn is-sell" data-edit="sell"${item.why ? ' disabled' : ''}>Verkaufen</button>
    </div>`;
  editEls.menu.hidden = false;
  placeNear(editEls.menu, anchor);
  const first = editEls.menu.querySelector('button:not([disabled])');
  if (first) first.focus({ preventScroll: true });
}

function closeEditMenu() {
  editMode.item = null;
  if (editEls.menu) editEls.menu.hidden = true;
  document.querySelectorAll('.is-edit-picked').forEach((el) => el.classList.remove('is-edit-picked'));
}

/* ----- Hinweis beim Darüberfahren ----- */
function showEditTip(kind, key, anchor) {
  const item = getEditItem(kind, key);
  if (!item) return hideEditTip();
  const tipKey = `${kind}:${key}:${item.wear.id}:${item.sale}`;
  if (editMode.tipKey !== tipKey) {
    editMode.tipKey = tipKey;
    editEls.tip.innerHTML = `<b>${item.name}</b> · ${item.wear.name} · ${item.why ? 'bleibt drin' : formatRubies(item.sale)}`;
  }
  editEls.tip.hidden = false;
  const frame = editEls.frame.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const scale = frame.width / editEls.frame.offsetWidth || 1;
  const left = (rect.left + rect.width / 2 - frame.left) / scale;
  const top = (rect.top - frame.top) / scale;
  editEls.tip.style.left = `${Math.round(Math.min(Math.max(left, 90), editEls.frame.offsetWidth - 90))}px`;
  editEls.tip.style.top = `${Math.round(Math.max(top, 34))}px`;
}

function hideEditTip() {
  editMode.tipKey = '';
  if (editEls.tip) editEls.tip.hidden = true;
}

/* ----- Start ----- */
function initEditMode() {
  editEls.frame = garageEl.querySelector('.garage-frame');
  editEls.toggle = document.getElementById('edit-toggle');
  editEls.bar = document.getElementById('edit-bar');
  editEls.menu = document.getElementById('edit-menu');
  editEls.tip = document.getElementById('edit-tip');
  editEls.undo = document.getElementById('edit-undo');
  editEls.undoText = editEls.undo.querySelector('span');

  editEls.toggle.addEventListener('click', () => setEditMode(!editMode.on));
  editEls.undo.querySelector('button').addEventListener('click', undoEditSale);

  // Fängt Klicks ab, bevor Zoom und Auswahl (script.js, racks.js) sie bekommen
  garageSceneEl.addEventListener('click', (event) => {
    if (!editMode.on || placing) return;
    const target = findEditTarget(event.target);
    if (!target) {
      if (!event.target.closest('.rack-zoom')) closeEditMenu();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openEditMenu(...target);
  }, true);

  garageSceneEl.addEventListener('pointerover', (event) => {
    if (!editMode.on || placing || editMode.item) return;
    const target = findEditTarget(event.target);
    if (target) showEditTip(...target);
    else hideEditTip();
  });
  garageSceneEl.addEventListener('pointerleave', hideEditTip);

  editEls.menu.addEventListener('click', (event) => {
    const button = event.target.closest('[data-edit]');
    if (!button || !editMode.item) return;
    const item = getEditItem(editMode.item.kind, editMode.item.key);
    if (!item) return closeEditMenu();
    if (button.dataset.edit === 'sell') sellEditItem(item);
    else {
      closeEditMenu();
      startPlacing({ kind: item.kind, id: item.type, from: item.key });
    }
  });

  // Klick daneben schließt das Menü
  document.addEventListener('pointerdown', (event) => {
    if (editMode.item && !editEls.menu.contains(event.target) && !garageSceneEl.contains(event.target)) closeEditMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !editMode.on || placing || openModalEl) return;
    if (editMode.item) closeEditMenu();
    else setEditMode(false);
  });
}
