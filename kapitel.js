/* =========================================================
 * Kapitelabschluss (geladen vor script.js): ein Muster für jeden Umzug
 *
 * Vor dem großen Schritt soll man merken, dass gleich etwas Besonderes
 * passiert. Das Fenster "Basis" zeigt dann statt eines Angebots einen
 * Abschluss in drei Teilen:
 *  1. Rückblick:   Kopf ("Kapitel … · Abgeschlossen"), die eigenen Zahlen
 *  2. Der Tausch:  was es kostet, was bleibt, was geht
 *  3. Entschluss:  Knopf gedrückt halten (MOMENT_HOLD_MS), Loslassen bricht ab
 * Dazu Stimmung (syncMomentMood): das Spiel dunkelt um die Hauptsache herum
 * ab (.moment-dim), die Musik wird leiser (musik.js), ein Klangteppich setzt
 * ein (ton.js startDrone), beim Halten steigt ein Ton (startRise).
 * Ist der Ring voll, schließt sich ein Vorhang um die Hauptsache
 * (closeMomentCurtain) und der Film beginnt genau dort.
 *
 * Neue Umzüge: einen Eintrag in getMomentConfig ergänzen und das Fenster
 * mit baseView.mode = 'moment:<art>' zeigen (script.js renderBase).
 * ========================================================= */
const MOMENT_HOLD_MS = 1600;
const moment = { hold: null, drone: null, going: false, dimEl: null };

function getMomentConfig(kind) {
  if (kind === 'garage') {
    return {
      kicker: 'Kapitel 1 · Abgeschlossen',
      title: 'Zeit für etwas Eigenes',
      text: `Dein ${SWITCH_MODELS.v3.name} hat alles gegeben, jeder Port ist belegt. Mehr geht hier nicht. Verkauf ihn und erfüll dir einen Traum: eine eigene Garage als erste Basis für dein Netzwerk.`,
      stats: [
        [formatBits(state.stats.totalEarned), 'verdient'],
        [state.stats.clicks.toLocaleString('de-DE'), state.stats.clicks === 1 ? 'Klick' : 'Klicks'],
        [formatFilmTime(state.stats.playTime), 'gemeinsame Zeit'],
        [`${SWITCH_MODELS.v3.ports} + ${SWITCH_MODELS.v3.sfpSlots || 0}`, 'Ports und SFP'],
      ],
      deal: [
        [`Verkauf ${SWITCH_MODELS.v3.name}`, `+${formatRubies(GARAGE_PRICE)}`, 'is-plus'],
        ['Alte Garage', `−${formatRubies(GARAGE_PRICE)}`, 'is-minus'],
        ['Dein Guthaben danach', '', 'is-total', 'base-balance'], // füllt renderBase
      ],
      keep: ['Rubys', 'Level', 'Gadgets', 'Cosmetics'],
      lose: [`${SWITCH_MODELS.v3.name} mit allen Upgrades`, 'Alle Bits – Neuanfang'],
      hold: 'Gedrückt halten · Umziehen',
      note: 'Loslassen bricht ab. Danach gibt es kein Zurück.',
      focus: () => wrapperEl,
      spot: true, // der Vorhang lässt den V3 im Licht: dort beginnt der Film
      go: () => sellV3ForGarage(),
    };
  }
  if (kind === 'cellar') {
    const customers = state.rack && state.rack.patch ? getConnectedCustomers().length : 0;
    const blackouts = Math.max(1, state.garage.blackouts || 0);
    return {
      kicker: 'Die Garage · Abgeschlossen',
      title: 'Tiefer geht es nicht',
      text: 'Die Garage ist an ihre Grenze gestoßen, die Sicherung hat es oft genug gesagt. Unter einem Bürohaus wartet ein Keller mit Starkstrom und Platz für zwei weitere Racks.',
      stats: [
        [formatFilmTime(Math.max(0, (Date.now() - (state.garage.movedInAt || Date.now())) / 1000)), 'in der Garage'],
        [String(getRackSwitchCount()), getRackSwitchCount() === 1 ? 'Switch im Rack' : 'Switches im Rack'],
        [String(customers), customers === 1 ? 'Kunde' : 'Kunden'],
        [String(blackouts), blackouts === 1 ? 'Stromausfall' : 'Stromausfälle'],
      ],
      deal: [
        ['Umzug in den Keller', `−${formatRubies(CELLAR_PRICE)}`, 'is-minus'],
        ['Dein Guthaben danach', formatRubies(Math.max(0, state.rubies - CELLAR_PRICE)), 'is-total'],
      ],
      keep: ['Rack und Switches', 'Kunden und Kabel', 'Bits und Rubys'],
      lose: ['Die Garage', 'Der Rückweg'],
      hold: 'Gedrückt halten · Ab in den Keller',
      note: 'Loslassen bricht ab. In die Garage kommst du nicht mehr zurück.',
      back: { action: 'cellar-no', label: 'Noch nicht' },
      focus: () => rackEl,
      spot: false, // der Kellerfilm beginnt draußen: ganz schwarz
      go: () => moveToCellar(),
    };
  }
  if (kind === 'jungle') { // Deal mit Don Bytero (baron.js): erst die Anzahlung, Film und Halle folgen
    const customers = state.rack && state.rack.patch ? getConnectedCustomers().length : 0;
    return {
      kicker: 'Der Keller · Abgeschlossen',
      title: 'Ein Angebot unter Freunden',
      text: 'Drei Racks, kein Platz mehr, und ein Anrufer mit Sonnenbrille. Don Bytero bietet dir eine Halle im Dschungel. Ein Viertel zahlst du, den Rest legt er aus. Du zahlst es zurück. Irgendwann. Irgendwie.',
      stats: [
        [formatFilmTime(Math.max(0, (Date.now() - (state.garage.cellarAt || Date.now())) / 1000)), 'im Keller'],
        [String(getRackSwitchCount()), getRackSwitchCount() === 1 ? 'Switch' : 'Switches'],
        [String(getServers().length), 'Server'],
        [String(customers), customers === 1 ? 'Kunde' : 'Kunden'],
      ],
      deal: [
        ['Umzug in die Halle', formatRubies(JUNGLE_TOTAL), 'is-note'],
        ['Dein Viertel für Transport und Tarnung', `−${formatRubies(JUNGLE_PRICE)}`, 'is-minus'],
        ['Den Rest zahlt Bytero', `${formatRubies(JUNGLE_LOAN)} Schulden`, 'is-note'],
        ['Dein Guthaben danach', formatRubies(Math.max(0, state.rubies - JUNGLE_PRICE)), 'is-total'],
      ],
      keep: ['Racks, Switches und Server', 'Kunden und Kabel', 'Bits und Rubys'],
      lose: [`${formatRubies(JUNGLE_PRICE)} Anzahlung`, 'Dein reines Gewissen'],
      hold: 'Gedrückt halten · Deal annehmen',
      note: 'Loslassen bricht ab. Bytero nimmt kein Geld zurück.',
      back: { action: 'jungle-no', label: 'Noch nicht' },
      focus: () => rackEl,
      spot: false,
      go: () => payJungleDeposit(),
    };
  }
  return null;
}

const getMomentKind = () => (typeof baseView !== 'undefined' && baseView.mode && baseView.mode.startsWith('moment:') ? baseView.mode.slice(7) : null);

function getMomentHtml(kind) {
  const cfg = getMomentConfig(kind);
  return `
      <div class="moment" data-moment="${kind}">
        <header class="moment-hero">
          <span class="moment-kicker">${cfg.kicker}</span>
          <h2 class="moment-title">${cfg.title}</h2>
          <p class="moment-text">${cfg.text}</p>
        </header>
        <dl class="moment-stats">${cfg.stats.map(([value, label], i) => `<div style="--i: ${i}"><dd>${value}</dd><dt>${label}</dt></div>`).join('')}</dl>
        <div class="base-deal">${cfg.deal.map(([label, value, cls, id]) => `
          <div class="base-deal-row${cls === 'is-total' ? ' is-total' : ''}"><span>${label}</span><b${id ? ` id="${id}"` : ''}${cls !== 'is-total' ? ` class="${cls}"` : ''}>${value}</b></div>`).join('')}
        </div>
        <div class="base-lists">
          <div class="base-list is-keep"><span class="base-list-title">Bleibt dir</span>
            <ul>${cfg.keep.map((item) => `<li>${item}</li>`).join('')}</ul></div>
          <div class="base-list is-lose"><span class="base-list-title">Geht weg</span>
            <ul>${cfg.lose.map((item) => `<li>${item}</li>`).join('')}</ul></div>
        </div>
        <button type="button" class="moment-hold" data-moment-hold aria-describedby="moment-note">
          <span class="moment-hold-fill" aria-hidden="true"></span>
          <svg class="moment-ring" viewBox="0 0 48 48" aria-hidden="true"><circle class="moment-ring-bg" cx="24" cy="24" r="20"/><circle class="moment-ring-fill" cx="24" cy="24" r="20" pathLength="100"/></svg>
          <span class="moment-hold-label">${cfg.hold}</span>
        </button>
        <p id="moment-note" class="moment-note">${cfg.note}</p>
        ${cfg.back ? `<button type="button" class="base-btn is-wide moment-back" data-base="${cfg.back.action}">${cfg.back.label}</button>` : ''}
      </div>`;
}

/* ----- Stimmung: abdunkeln, Musik leiser, Klangteppich ----- */
function syncMomentMood() {
  const kind = getMomentKind();
  // Nach dem Entschluss (moment.going) nicht wieder einschalten, auch wenn das Fenster noch kurz offen ist
  const on = Boolean(kind) && openDockWindow === 'base' && !garageMove.running && !document.hidden && !moment.going;
  document.body.classList.toggle('moment-on', on || moment.going);
  if (on) placeMomentDim(getMomentConfig(kind).focus());
  if (on && !moment.drone) moment.drone = startDrone();
  else if (!on && moment.drone && !moment.going) stopMomentDrone(1.2);
  if (!on && moment.hold) cancelMomentHold();
}

function stopMomentDrone(secs) {
  if (moment.drone) moment.drone.stop(secs);
  moment.drone = null;
}

// Das Licht bleibt auf der Hauptsache (V3 bzw. Rack)
function placeMomentDim(el) {
  const r = el && el.getBoundingClientRect();
  if (!r || !r.width) return;
  const dim = moment.dimEl;
  dim.style.setProperty('--x', `${Math.round(r.left + r.width / 2)}px`);
  dim.style.setProperty('--y', `${Math.round(r.top + r.height / 2)}px`);
  dim.style.setProperty('--w', `${Math.round(r.width * 0.62)}px`);
  dim.style.setProperty('--h', `${Math.round(r.height * 0.9)}px`);
}

/* ----- Gedrückt halten ----- */
function startMomentHold(button) {
  if (moment.hold || moment.going) return;
  const hold = { button, start: performance.now(), rise: startRise(MOMENT_HOLD_MS / 1000), frame: 0 };
  moment.hold = hold;
  button.classList.add('is-holding');
  const step = () => {
    const p = Math.min(1, (performance.now() - hold.start) / MOMENT_HOLD_MS);
    button.style.setProperty('--p', p.toFixed(3));
    moment.dimEl.style.setProperty('--hold', p.toFixed(3));
    if (p >= 1) {
      moment.hold = null;
      if (hold.rise) hold.rise.stop(0.05);
      completeMoment(button);
      return;
    }
    hold.frame = requestAnimationFrame(step);
  };
  hold.frame = requestAnimationFrame(step);
}

// Losgelassen: Ring läuft zurück, der Ton fällt in sich zusammen
function cancelMomentHold() {
  const hold = moment.hold;
  if (!hold) return;
  moment.hold = null;
  cancelAnimationFrame(hold.frame);
  if (hold.rise) hold.rise.stop(0.25);
  const { button } = hold;
  button.classList.remove('is-holding');
  button.classList.add('is-dropping');
  button.style.setProperty('--p', '0');
  moment.dimEl.style.setProperty('--hold', '0');
  setTimeout(() => button.classList.remove('is-dropping'), 400);
}

// Ring voll: Vorhang zu, dann der eigentliche Umzug (cfg.go startet den Film)
function completeMoment(button) {
  const kind = getMomentKind();
  const cfg = getMomentConfig(kind);
  if (!cfg) return;
  moment.going = true;
  button.classList.remove('is-holding');
  button.classList.add('is-done');
  button.disabled = true;
  playSound('momentGo');
  stopMomentDrone(0.8);
  const curtain = closeMomentCurtain(cfg.focus(), cfg.spot, () => {
    if (!cfg.go()) { // ging doch nicht (z. B. eine Animation lief noch)
      moment.going = false;
      curtain.remove();
      if (kind === 'cellar') baseView.cellarConfirm = false;
      if (kind === 'jungle') baseView.jungleConfirm = false;
      baseView.mode = null;
      renderBase();
      return;
    }
    // Der Film zeigt jetzt seine eigene Kopie (über dem Vorhang): Licht ganz zu,
    // damit das zurückgesetzte Spiel nicht durchscheint
    const hole = curtain.firstElementChild;
    if (typeof hole.animate === 'function') hole.animate([{}, { width: '0px', height: '0px' }], { duration: 250, easing: 'ease-in', fill: 'forwards' });
    // Vorhang erst weg, wenn der Film das Spiel verdeckt
    const wait = setInterval(() => {
      if (garageMove.running && !(film.el && film.el.style.backgroundColor)) return;
      clearInterval(wait);
      moment.going = false;
      document.body.classList.remove('moment-on');
      curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).onfinish = () => curtain.remove();
    }, 100);
  });
}

// Schwarz schließt sich um el; spot: ein Lichtkegel bleibt auf el stehen
function closeMomentCurtain(el, spot, done) {
  const r = el && el.getBoundingClientRect();
  const has = r && r.width;
  const cx = has ? r.left + r.width / 2 : window.innerWidth / 2;
  const cy = has ? r.top + r.height / 2 : window.innerHeight / 2;
  const far = 2 * Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
  const curtain = document.createElement('div');
  curtain.className = 'moment-curtain';
  curtain.setAttribute('aria-hidden', 'true');
  const hole = document.createElement('i');
  hole.style.left = `${cx}px`;
  hole.style.top = `${cy}px`;
  curtain.append(hole);
  document.body.append(curtain);
  const endW = spot && has ? r.width * 1.25 : 0;
  const endH = spot && has ? r.height * 1.9 : 0;
  if (reduceMotion.matches || typeof hole.animate !== 'function') {
    Object.assign(hole.style, { width: `${endW}px`, height: `${endH}px` });
    curtain.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
    setTimeout(done, 350);
    return curtain;
  }
  hole.animate([
    { width: `${far}px`, height: `${far}px` },
    { width: `${endW}px`, height: `${endH}px` },
  ], { duration: 1150, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' }).onfinish = () => setTimeout(done, spot ? 300 : 200);
  return curtain;
}

function initMoment() {
  moment.dimEl = document.createElement('div');
  moment.dimEl.className = 'moment-dim';
  moment.dimEl.setAttribute('aria-hidden', 'true');
  document.body.append(moment.dimEl);
  const body = baseBodyEl;
  const holdButton = (event) => event.target.closest('[data-moment-hold]');
  body.addEventListener('pointerdown', (event) => {
    const button = holdButton(event);
    if (!button || event.button) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    startMomentHold(button);
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => body.addEventListener(type, (event) => {
    if (holdButton(event)) cancelMomentHold();
  }));
  // Tastatur: Leertaste oder Enter gedrückt halten
  body.addEventListener('keydown', (event) => {
    const button = holdButton(event);
    if (!button || (event.key !== ' ' && event.key !== 'Enter')) return;
    event.preventDefault();
    if (!event.repeat) startMomentHold(button);
  });
  body.addEventListener('keyup', (event) => {
    if (holdButton(event) && (event.key === ' ' || event.key === 'Enter')) cancelMomentHold();
  });
  document.addEventListener('visibilitychange', syncMomentMood);
}
