/* =========================================================
 * Dieter: Helfer am Monitor in der Halle (seit 2026-12-23)
 * (geladen nach halle.js und vor script.js, daher greifen nur Funktionen auf
 *  dessen Werte zu)
 *
 *  - Freischalten: Steht das erste Hochrack, ruft Bytero „wegen Personal“ an
 *    (Anruf 11, baron.js, state.baron.staff). Danach gibt es Dieter im Fenster
 *    „Renovierung“ (RENOVATION_ITEMS, id 'dieter', DIETER_PRICE).
 *  - Gekauft sitzt er hinten am Schreibtisch vor dem Monitor (index.html
 *    .hall-dieter, sichtbar mit .garage.has-dieter) und bringt dauerhaft
 *    DIETER_BONUS mehr Bits (getSharedRateFactor, Fenster „Basis“).
 *  - Antippen: eine Sprechblase mit der wichtigsten Info (getDieterTips,
 *    nur vorhandene Daten). Nochmal tippen: die nächste. Ist alles gut oder
 *    durch, kommt ein Spruch (Schulden, Nebenraum, Bytero).
 *  - „!“ über ihm, wenn etwas nicht läuft (Tipps mit warn).
 * ========================================================= */
const DIETER_PRICE = 150000;  // Rubys, vorläufig (Balancing kommt gesammelt)
const DIETER_BONUS = 0.05;    // +5 % Bits, dauerhaft
const DIETER_SAY_MS = 7000;   // so lange bleibt die Sprechblase stehen

const hasDieter = () => isChapter2() && hasRenovation('dieter');
const isDieterOffered = () => Boolean(state.baron && state.baron.staff);

// Bild fürs Fenster „Renovierung“: Fischerhut, grauer Bart, Hawaiihemd
const DIETER_PICTURE = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 64c1-13 9-20 22-20s21 7 22 20z" fill="#0f766e"/><g fill="#f472b6"><circle cx="20" cy="54" r="3"/><circle cx="44" cy="58" r="3.400"/><circle cx="38" cy="50" r="2"/></g><circle cx="32" cy="30" r="12" fill="#d6a37a"/><path d="M21 33q0 13 11 13t11-13q-4 5-11 5t-11-5z" fill="#cbd5e1"/><path d="M27 37q5 2 10 0" stroke="#7c4a1e" stroke-width="1.600" fill="none"/><circle cx="27.500" cy="29" r="1.400" fill="#1f2937"/><circle cx="36.500" cy="29" r="1.400" fill="#1f2937"/><path d="M14 22q18-6 36 0l-4 3H18z" fill="#c8b07a"/><path d="M20 22q1-12 12-12t12 12z" fill="#d9c28c"/><path d="M20 20h24" stroke="#a8915e" stroke-width="2"/></svg>';

// Was Dieter sagt, wenn nichts klemmt (Story, Aufbau zum Finale)
const DIETER_STORY = [
  () => `Du schuldest dem Don ${formatRubies(getByteroDebt())}. Ich hab 1998 ein Moped bei ihm geliehen. Ich bin immer noch hier.`,
  () => 'Nebenan packen sie wieder Urlaubsfotos. So viel Urlaub hat keiner. Nicht mal ich.',
  () => 'Seit 1998 halte ich hier alles mit Klebeband zusammen. Läuft. Frag nicht, wie.',
  () => 'Der Papagei ist kein Haustier. Der schreibt mit. Ich hab ihn mal Bratwurst sagen hören. Dann war Bytero da.',
  () => 'Die Kurve geht nach oben. Ich mag Kurven, die nach oben gehen. Die anderen erinnern mich an mein Konto.',
  () => 'Wenn der Hubschrauber mal wieder fliegt: Ich hab ’nen Rucksack gepackt. Seit 1998. Nur so.',
  () => 'Alles im grünen Bereich. Ich sag dir Bescheid, wenn nicht. Dafür bin ich ja da. Und für den Kaffee.',
];

// Alle Hinweise, das Wichtigste zuerst. warn: etwas läuft nicht („!“)
function getDieterTips() {
  if (!state.rack) return [];
  const tips = [];
  const add = (warn, text) => tips.push({ warn, text });
  const devices = getDevices();
  const throttle = getServerThrottle();
  if (throttle < 1) add(true, `Die Server kriegen zu wenig Leitung, die laufen nur mit ${Math.round(throttle * 100)} %. Rotes Licht oben am Rack. Mehr Switches oder weniger Server.`);
  devices.filter((d) => d.type === 'nas').forEach((d) => {
    const nasState = getNasState(d);
    if (nasState === 'bad') add(true, `Im NAS (${getDeviceText(d.at)}) ist eine Platte tot. Rausziehen, neue rein. Das RAID jammert schon.`);
    else if (nasState === 'out') add(true, `Im NAS (${getDeviceText(d.at)}) fehlt eine Platte. Leerer Schacht bringt nix.`);
  });
  devices.filter((d) => d.type === 'ups').forEach((d) => {
    const upsState = getUpsState(d);
    if (upsState === 'dead' || upsState === 'out') add(true, `Die USV (${getDeviceText(d.at)}) hat keinen Saft mehr. Neuer Akku, dann übertaktet sie wieder.`);
  });
  const patch = state.rack.patch;
  const connected = patch ? getConnectedCustomers().length : 0;
  const waiting = connected - (patch ? getOnlineCustomers().length : 0);
  if (waiting > 0) add(true, `${waiting === 1 ? 'Ein Kunde wartet' : `${waiting} Kunden warten`} auf Ports und ${waiting === 1 ? 'zahlt' : 'zahlen'} nix. Mehr Ports am Switch.`);
  const stored = Object.values(state.rack.store || {}).reduce((sum, n) => sum + n, 0);
  if (stored > 0) add(true, `Im Inventar liegt noch ${stored === 1 ? 'ein Teil' : `${stored} Teile`} rum. Einbauen, sonst verdient das nix.`);
  devices.filter((d) => d.type === 'fan' && getDust(d) > 0.6).forEach((d) => add(true, `Der Lüfter (${getDeviceText(d.at)}) ist zugestaubt. Einmal drüberwischen, dann bläst er wieder.`));
  if (getHeatLoss() > 0) add(true, `Zu warm hier drin, das kostet ${getHeatPercent()} %. Und ich schwitze.`);
  devices.filter((d) => d.type === 'ups' && getUpsState(d) === 'low').forEach((d) => add(false, `Der Akku der USV (${getDeviceText(d.at)}) wird schwach. Noch läuft sie, aber leg mal einen bereit.`));
  devices.filter((d) => d.type === 'nas' && getNasState(d) === 'ok' && d.disks.some((disk) => disk && isDiskWarn(disk))).forEach((d) => add(false, `Im NAS (${getDeviceText(d.at)}) pfeift eine Platte aus dem letzten Loch. Ich sag’s nur.`));
  if (patch && connected) {
    const weakest = Math.min(...getConnectedCustomers().map((c) => c.rubies));
    const best = patch.offers.reduce((max, offer) => Math.max(max, offer.rubies), 0);
    if (best > weakest * 1.25) add(false, `Bei den Anfragen wartet einer, der ${formatRubies(best)} pro Minute zahlt. Dein schwächster zahlt ${formatRubies(weakest)}. Tauschen lohnt sich.`);
  }
  const free = patch ? getJackTotal() - connected : 0;
  if (free > 0 && patch.offers.length) add(false, `${free === 1 ? 'Ein Anschluss ist' : `${free} Anschlüsse sind`} frei, und Anfragen gibt es. Verschenktes Geld.`);
  const freeHe = getFreeRackSlotCount();
  if (freeHe > 0) add(false, `In den Racks ${freeHe === 1 ? 'ist noch eine HE' : `sind noch ${freeHe} HE`} frei. Da passt noch was rein.`);
  return tips;
}

/* ----- Bild und Sprechblase ----- */
const dieterUi = {
  btn: null, bubble: null, badge: null, text: null, hint: null,
  timer: 0, turnTimer: 0, talkTimer: 0, outTimer: 0, pose: 'back',
  index: 0, story: 0, shown: false, key: '', warn: false, checkAt: 0,
};
const DIETER_TURN_MS = 190; // so lange ist er beim Umdrehen von der Seite zu sehen

function initDieter() {
  const row = getHallRowEl();
  if (!row) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hall-dieter-btn';
  btn.setAttribute('aria-label', 'Dieter fragen');
  btn.hidden = true;
  btn.innerHTML = '<span class="hall-dieter-badge" hidden>!</span>';
  const bubble = document.createElement('div');
  bubble.className = 'hall-dieter-say';
  bubble.setAttribute('role', 'status');
  bubble.hidden = true;
  bubble.innerHTML = '<span class="hall-dieter-name">Dieter</span><span class="hall-dieter-text"></span><span class="hall-dieter-hint"></span>';
  row.append(btn, bubble);
  Object.assign(dieterUi, {
    btn, bubble, badge: btn.firstChild,
    text: bubble.querySelector('.hall-dieter-text'), hint: bubble.querySelector('.hall-dieter-hint'),
  });
  btn.addEventListener('click', tapDieter);
}

// Antippen: wichtigste Info, dann die nächste; danach ein Spruch
function tapDieter() {
  const tips = getDieterTips();
  if (!dieterUi.shown) dieterUi.index = 0;
  let text;
  let hint = '';
  if (dieterUi.index < tips.length) {
    text = tips[dieterUi.index].text;
    if (dieterUi.index === 0 && tips.length > 1) hint = `Tipp 1 von ${tips.length} · nochmal tippen`;
    else if (tips.length > 1) hint = `Tipp ${dieterUi.index + 1} von ${tips.length}`;
  } else {
    text = DIETER_STORY[dieterUi.story % DIETER_STORY.length]();
    dieterUi.story += 1;
  }
  dieterUi.index += 1;
  playSound('tap');
  showDieterSay(text, hint);
}

// Ansicht: 'back' (am Monitor), 'side' (dreht sich gerade), 'front' (schaut dich an)
function setDieterPose(pose) {
  dieterUi.pose = pose;
  garageEl.classList.toggle('dieter-pose-side', pose === 'side');
  garageEl.classList.toggle('dieter-pose-front', pose === 'front');
}

// Umdrehen über die Seitenansicht; ohne Bewegung (Systemeinstellung) sofort
function turnDieter(to, then) {
  clearTimeout(dieterUi.turnTimer);
  if (dieterUi.pose === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setDieterPose(to);
    if (then) then();
    return;
  }
  setDieterPose('side');
  dieterUi.turnTimer = setTimeout(() => {
    setDieterPose(to);
    if (then) then();
  }, DIETER_TURN_MS);
}

// Mund bewegt sich ungefähr so lange, wie man zum Lesen braucht (höchstens 4,5 s)
function talkDieter(text) {
  clearTimeout(dieterUi.talkTimer);
  garageEl.classList.add('dieter-talk');
  dieterUi.talkTimer = setTimeout(() => garageEl.classList.remove('dieter-talk'), Math.min(4500, Math.max(1200, text.length * 40)));
}

function showDieterSay(text, hint = '') {
  const { bubble } = dieterUi;
  clearTimeout(dieterUi.outTimer);
  dieterUi.text.textContent = text;
  dieterUi.hint.textContent = hint;
  bubble.hidden = false;
  bubble.classList.remove('is-in', 'is-out');
  void bubble.offsetWidth; // Einblenden von vorn
  bubble.classList.add('is-in');
  dieterUi.shown = true;
  dieterUi.btn.classList.add('is-open'); // „!“ weg, solange er redet
  turnDieter('front', () => talkDieter(text)); // dreht sich zu dir um und redet
  clearTimeout(dieterUi.timer);
  dieterUi.timer = setTimeout(hideDieterSay, DIETER_SAY_MS);
}

function hideDieterSay(now = false) {
  clearTimeout(dieterUi.timer);
  clearTimeout(dieterUi.talkTimer);
  clearTimeout(dieterUi.outTimer);
  garageEl.classList.remove('dieter-talk');
  const wasShown = dieterUi.shown;
  dieterUi.shown = false;
  if (dieterUi.btn) dieterUi.btn.classList.remove('is-open');
  if (!dieterUi.bubble) return;
  if (now === true) {
    clearTimeout(dieterUi.turnTimer);
    dieterUi.bubble.hidden = true;
    setDieterPose('back');
    return;
  }
  if (!wasShown) return;
  dieterUi.bubble.classList.add('is-out'); // Blase blendet aus, Dieter dreht sich zurück zum Monitor
  dieterUi.outTimer = setTimeout(() => { dieterUi.bubble.hidden = true; }, 200);
  turnDieter('back');
}

// Im Spieltakt (updateHall): sichtbar, „!“
function updateDieter() {
  if (!dieterUi.btn) initDieter();
  if (!dieterUi.btn) return;
  const show = isHall() && hasDieter();
  const now = Date.now();
  if (show && now >= dieterUi.checkAt) { // Tipps nur einmal pro Sekunde prüfen
    dieterUi.checkAt = now + 1000;
    dieterUi.warn = getDieterTips().some((tip) => tip.warn);
  }
  const warn = show && dieterUi.warn;
  const key = `${show}|${warn}`;
  if (key === dieterUi.key) return;
  dieterUi.key = key;
  garageEl.classList.toggle('has-dieter', show);
  dieterUi.btn.hidden = !show;
  dieterUi.badge.hidden = !warn;
  dieterUi.btn.setAttribute('aria-label', warn ? 'Dieter fragen: er hat etwas zu sagen' : 'Dieter fragen');
  if (!show) hideDieterSay(true);
}
