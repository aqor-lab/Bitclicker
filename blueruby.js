/* =========================================================
 * Blue Rubys: seltene Edelwährung ab der Garage
 * (geladen vor script.js, daher greifen nur Funktionen auf dessen Werte zu)
 *
 *  - Bezahlen die Durchbrüche der Server (racks.js, Stufe 5, 10 und 15).
 *  - Glücksklick: Beim Klicken auf den Switch springt sehr selten einer heraus.
 *    Im Schnitt einer auf BLUE_LUCK.chance Klicks, höchstens einer pro Stunde
 *    (bremst Autoclicker, ohne sie zu verbieten), spätestens nach
 *    BLUE_LUCK.pity Klicks garantiert, damit niemand ewig Pech hat.
 *  - Meilensteine: einmalige, feste Belohnungen (BLUE_MILESTONES). Alte
 *    Spielstände bekommen erreichte Meilensteine beim Laden nachträglich.
 *  - state.blue = { luckClicks, luckAt, milestones: [id …], found }
 *    found: Es gab schon einmal einen (Wallet-Zeile bleibt sichtbar).
 * ========================================================= */
const BLUE_LUCK = {
  chance: 1 / 5000,
  pity: 20000,          // spätestens nach so vielen Klicks
  cooldownMs: 3600000,  // höchstens einer pro Stunde
};

// Volle Racky V2 im Rack (alle 24 Ports aktiv)
function countFullRacky2() {
  return state.rack.units.filter((unit, i) => unit && unit.model === 'racky2' && getRackUnitPorts(i) >= SWITCH_MODELS.racky2.ports).length;
}

// Ein Racky V2 mit allen Ports im selben VLAN
function hasPureVlanSwitch() {
  return state.rack.units.some((unit, i) => Boolean(unit && unit.vlans) && isVlanPure(unit, getVlanCounts(unit, getRackUnitPorts(i))));
}

// Die Garage gilt im Keller als erledigt, auch wenn sie vor diesem System lag
const BLUE_MILESTONES = [
  { id: 'rack', name: 'Erstes Rack aufgestellt', blue: 1, done: () => state.rack.units.length > 0 },
  { id: 'panelFull', name: 'Patchpanel voll belegt', blue: 2, done: () => isInCellar() || Boolean(getPanel() && getPanel().jacks.every(Boolean)) },
  { id: 'cellar', name: 'Umzug in den Keller', blue: 3, done: () => isInCellar() },
  { id: 'rack2', name: 'Zweites Rack im Keller', blue: 1, done: () => isInCellar() && state.rack.places.length >= 2 },
  { id: 'rack3', name: 'Keller bis unters Dach voll', blue: 1, done: () => isInCellar() && (getSite() !== 'cellar' || isCellarFull()) }, // früher: drittes Rack (heute hat der Keller zwei Plätze)
  ...['Erster', 'Zweiter', 'Dritter', 'Vierter'].map((word, i) => ({
    id: `server${i + 1}`, name: `${word} Server`, blue: 2, done: () => isInCellar() && getOwnedCount(SERVER_PRODUCT) > i,
  })),
  ...['Erster', 'Zweiter', 'Dritter', 'Vierter', 'Fünfter', 'Sechster'].map((word, i) => ({
    id: `racky2Full${i + 1}`, name: `${word} voller Racky V2`, blue: 1, done: () => isInCellar() && countFullRacky2() > i,
  })),
  { id: 'vlanPure', name: 'Lauter gleiche Ports im VLAN', blue: 2, done: () => isInCellar() && hasPureVlanSwitch() },
];

const createBlueState = () => ({ luckClicks: 0, luckAt: 0, diskLuckAt: 0, milestones: [], found: false });

function loadBlueState(saved) {
  const blue = createBlueState();
  if (!saved || typeof saved !== 'object') return blue;
  if (Number.isInteger(saved.luckClicks) && saved.luckClicks > 0) blue.luckClicks = Math.min(saved.luckClicks, BLUE_LUCK.pity);
  if (Number.isFinite(saved.luckAt) && saved.luckAt > 0) blue.luckAt = Math.min(saved.luckAt, Date.now());
  if (Number.isFinite(saved.diskLuckAt) && saved.diskLuckAt > 0) blue.diskLuckAt = Math.min(saved.diskLuckAt, Date.now()); // Glücks-Platte (nas.js)
  if (Array.isArray(saved.milestones)) blue.milestones = BLUE_MILESTONES.map(({ id }) => id).filter((id) => saved.milestones.includes(id));
  blue.found = saved.found === true;
  return blue;
}

const blueText = (count) => `${count} Blue Ruby${count === 1 ? '' : 's'}`;

// Einzige Stelle, an der Blue Rubys dazukommen
function addBlueRubies(count) {
  state.blueRubies += count;
  state.blue.found = true;
  saveGame();
  updateUI();
}

/* ----- Glücksklick ----- */
function rollBlueLuck(clientX, clientY) {
  if (!isChapter2() || garageMove.running) return;
  const blue = state.blue;
  const now = Date.now();
  if (blue.luckAt > now) blue.luckAt = now; // Uhr zurückgestellt: nicht ewig sperren
  blue.luckClicks = Math.min(blue.luckClicks + 1, BLUE_LUCK.pity);
  if (now - blue.luckAt < BLUE_LUCK.cooldownMs) return;
  if (blue.luckClicks < BLUE_LUCK.pity && Math.random() >= BLUE_LUCK.chance) return;
  const first = !blue.found;
  blue.luckClicks = 0;
  blue.luckAt = now;
  addBlueRubies(1);
  playSound('blueRuby');
  playBlueLuckPop(clientX, clientY);
  if (first) {
    showAchievementToast({
      icon: 'gem', kicker: 'Glücksklick', dock: 'base',
      name: 'Ein Blue Ruby!', rewardText: 'Wofür? Keine Ahnung. Aber er glänzt, also behältst du ihn.',
    });
  }
}

// Der Stein springt aus dem Switch und fliegt in die Währungsleiste
function playBlueLuckPop(clientX, clientY) {
  const switchBox = wrapperEl.getBoundingClientRect();
  const x = clientX === null ? switchBox.left + switchBox.width / 2 : clientX;
  const y = clientY === null ? switchBox.top + switchBox.height / 2 : clientY;
  const gem = document.createElement('span');
  gem.className = 'blue-pop';
  gem.setAttribute('aria-hidden', 'true');
  gem.innerHTML = `${blueIconHtml}<b>+1 Blue Ruby</b>`;
  gem.style.left = `${x}px`;
  gem.style.top = `${y}px`;
  document.body.append(gem);
  if (reduceMotion.matches || typeof gem.animate !== 'function') {
    setTimeout(() => gem.remove(), 1600);
    return;
  }
  const panel = document.getElementById('blue-ruby-panel');
  const target = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
  const dx = target && target.width ? target.left + 20 - x : 0;
  const dy = target && target.width ? target.top + target.height / 2 - y : -140;
  const anim = gem.animate([
    { transform: 'translate(-50%, -50%) scale(0.2) rotate(-30deg)', opacity: 0 },
    { transform: 'translate(-50%, -170%) scale(1.5) rotate(8deg)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%, -150%) scale(1.3)', opacity: 1, offset: 0.55 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0.2 },
  ], { duration: 1700, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' });
  anim.finished.then(() => {
    gem.remove();
    if (panel && !panel.hidden) panel.animate([{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(1.08)', filter: 'brightness(1.6)', offset: 0.3 }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 600, easing: 'ease-out' });
  }, () => gem.remove());
}

/* ----- Meilensteine ----- */
const getOpenMilestones = () => BLUE_MILESTONES.filter(({ id, done }) => !state.blue.milestones.includes(id) && done());

function checkBlueMilestones() {
  if (!isChapter2() || !state.rack || garageMove.running) return;
  const reached = getOpenMilestones();
  if (!reached.length) return;
  reached.forEach(({ id }) => state.blue.milestones.push(id));
  const total = reached.reduce((sum, { blue }) => sum + blue, 0);
  addBlueRubies(total);
  playSound('blueRuby');
  showAchievementToast({
    icon: 'gem', kicker: 'Meilenstein · Blue Ruby', dock: 'base',
    name: reached.length === 1 ? reached[0].name : `${reached.length} Meilensteine auf einmal`,
    rewardText: `+${blueText(total)}. Selten, blau und völlig unverdient.`,
  });
}

// Szenen im Admin Panel: Erreichtes gilt als schon belohnt
function markBlueMilestonesDone() {
  if (!isChapter2() || !state.rack) return;
  getOpenMilestones().forEach(({ id }) => state.blue.milestones.push(id));
}
