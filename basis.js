/* =========================================================
 * Fenster „Basis“: Woher kommen Bits und Rubys?
 * (geladen vor script.js; alles hier läuft erst zur Laufzeit)
 *
 * Bits:  Gesamt = Switches × Server × Rack-Bonus × Geräte × Klima ×
 *        Errungenschaften × Hitze × Boosts × Aktivität.
 * Rubys: je Kunde Grundpreis × Sterne × VLANs × Server × NAS.
 *
 * Weil die Boni multipliziert werden, hat „Was bringt der Lüfter?“ keine
 * eindeutige Antwort. Die Mehr-Bits werden darum nach dem Logarithmus des
 * Faktors aufgeteilt (logarithmisches Mittel): Jeder Faktor bekommt
 * L(T, B) × ln(f), alle Teile zusammen ergeben genau die Gesamtzahl. Ein
 * Faktor unter 1 (Hitze) bekommt einen negativen Teil.
 *
 * Zeitweise Boosts sind Zeilen wie alle anderen, nur mit Restzeit-Balken.
 * Jede Art aus BOOST_TYPES (label, color) erscheint von selbst, auch neue.
 * ========================================================= */

const BASE_SRC_COLORS = {
  switches: '#22d3ee', server: '#a78bfa', rack: '#fbbf24', fan: '#38bdf8', nas: '#f472b6', ac: '#5eead4',
  ach: '#facc15', heat: '#f43f5e', activity: '#4ade80', dieter: '#2dd4bf',
  customers: '#fb7185', stars: '#fbbf24', vlan: '#4ade80',
};

// Logarithmisches Mittel: (T − B) / ln(T / B), bei T = B einfach B
function getLogMean(total, base) {
  if (base <= 0 || total <= 0) return 0;
  return Math.abs(total - base) < base * 1e-9 ? base : (total - base) / Math.log(total / base);
}

// Faktoren [{ f, … }] → jedem seinen Teil (part) der Mehr-Bits; liefert die Summe
function splitFactors(base, factors) {
  const total = factors.reduce((product, item) => product * item.f, base);
  const mean = getLogMean(total, base);
  factors.forEach((item) => { item.part = item.f > 0 ? mean * Math.log(item.f) : 0; });
  return total;
}

/* ----- Bits ----- */
function getBitSources(now = Date.now()) {
  const base = getRawMainRate() + getParkedRawRate();
  const switches = getRackSwitchCount();
  const servers = getServers().length;
  const devices = getDevices();
  const fans = devices.filter((device) => device.type === 'fan');
  const nases = devices.filter((device) => device.type === 'nas');
  const fanAdd = fans.reduce((sum, device) => sum + FAN_BONUS * getFanPower(device), 0);
  const nasAdd = getNasBitBonus();
  const throttle = getServerThrottle();
  const dusty = fans.filter((device) => getDust(device) > 0.5).length;
  const badNas = nases.filter((device) => getNasState(device) !== 'ok').length;
  const heat = getHeatLoss();
  const rows = [
    { id: 'server', label: `Server ×${servers}`, f: 1 + getServerShare(), show: servers,
      warn: throttle < 1 ? `Zu wenig Leitung: läuft nur mit ${Math.round(throttle * 100)} %` : '' },
    { id: 'rack', label: 'Rack-Bonus', f: 1 + getRackBonus() },
    { id: 'devices', f: 1 + fanAdd + nasAdd }, // wird unten auf Lüfter und NAS verteilt
    { id: 'ac', label: 'Klimaanlage', f: hasAc() ? 1 + AC_BONUS : 1 },
    { id: 'dieter', label: 'Dieter', f: hasDieter() ? 1 + DIETER_BONUS : 1 },
    { id: 'ach', label: 'Errungenschaften', f: 1 + getAchievementBonus('auto') },
    { id: 'heat', label: 'Hitze', f: 1 - heat, warn: heat ? (hasRenovation('fan') ? 'Klimaanlage fehlt noch' : 'Ventilator oder Klimaanlage helfen') : '' },
  ];
  // Zeitweise: jeder laufende Boost einzeln, dazu die Aktivität vom Klicken
  const temp = state.boosts
    .filter((boost) => getBoostTarget(boost) === 'auto' && now >= boost.startedAt && now < boost.endsAt)
    .map((boost, i) => {
      const info = BOOST_TYPES[boost.type] || {};
      return { id: `boost-${boost.type}-${boost.startedAt}-${i}`, label: info.label || 'Boost', f: boost.multiplier, color: info.color || '#fbbf24',
        temp: true, endsAt: boost.endsAt, length: boost.endsAt - boost.startedAt };
    });
  const activity = getActivityMultiplier();
  if (activity > 1.005) temp.push({ id: 'activity', label: 'Aktivität (Klicken)', f: activity, temp: true });
  const all = [...rows, ...temp];
  const total = splitFactors(base, all);
  // Geräte: ein Faktor, aufgeteilt nach ihren Prozentanteilen
  const devicesRow = rows.find((row) => row.id === 'devices');
  const addSum = fanAdd + nasAdd;
  const list = [{ id: 'switches', label: `Switches ×${switches}`, part: base, base: true, note: 'Grundwert' }];
  all.forEach((row) => {
    if (row.id !== 'devices') { list.push(row); return; }
    if (fans.length) list.push({ id: 'fan', label: `Lüfter ×${fans.length}`, f: 1 + fanAdd, part: addSum ? devicesRow.part * (fanAdd / addSum) : 0, add: fanAdd, show: true,
      warn: dusty ? `${dusty === 1 ? 'Einer ist' : `${dusty} sind`} verstaubt: wischen bringt bis zu +${formatDevicePercent(FAN_BONUS * fans.length - fanAdd)} %` : '' });
    if (nases.length) list.push({ id: 'nas', label: nases.length > 1 ? `NAS ×${nases.length}` : 'NAS', f: 1 + nasAdd, part: addSum ? devicesRow.part * (nasAdd / addSum) : 0, add: nasAdd, show: true,
      warn: badNas ? `RAID gestört: nur ${Math.round(NAS_DEGRADED * 100)} % Wirkung` : '' });
  });
  return { total, base, rows: list.filter((row) => row.base || row.show || row.warn || Math.abs(row.f - 1) > 1e-6) };
}

/* ----- Rubys (je Minute; alle 60 s zahlt jeder Kunde) ----- */
function getRubySources() {
  const sums = { stars: 0, vlan: 0, server: 0, nas: 0 };
  const best = { stars: 1, vlan: 1, server: 1, nas: 1 };
  let base = 0;
  let total = 0;
  const online = state.rack && state.rack.patch ? getOnlineCustomers() : [];
  online.forEach(({ customer, panel, jack }) => {
    const unit = getJackUnit(jack, panel);
    const stars = getCustomerStars(customer);
    const factors = [
      { id: 'stars', f: 1 + (stars ? CUSTOMER_STARS[stars - 1].bonus : 0) },
      { id: 'vlan', f: 1 + getVlanBonus('customers', unit) },
      { id: 'server', f: 1 + getServerRubyBonus(unit) },
      { id: 'nas', f: getDeviceRubyFactor() },
    ];
    base += customer.rubies;
    total += splitFactors(customer.rubies, factors);
    factors.forEach((item) => { sums[item.id] += item.part; best[item.id] = Math.max(best[item.id], item.f); });
  });
  const patch = state.rack && state.rack.patch;
  const jacks = patch ? getJackTotal() : 0;
  const connected = patch ? getConnectedCustomers().length : 0;
  const waiting = connected - online.length;
  const nases = getDevices().filter((device) => device.type === 'nas');
  const badNas = nases.filter((device) => getNasState(device) !== 'ok').length;
  const free = jacks - connected;
  const rows = [
    { id: 'customers', label: `Kunden ${online.length} / ${jacks}`, part: base, base: true, note: 'Grundwert',
      warn: [free > 0 && `${free} ${free === 1 ? 'Anschluss' : 'Anschlüsse'} frei`, waiting > 0 && `${waiting} ${waiting === 1 ? 'wartet' : 'warten'} auf Ports`].filter(Boolean).join(' · ') },
    { id: 'stars', label: 'Stammkunden-Sterne', part: sums.stars, f: best.stars, upTo: true },
    { id: 'vlan', label: 'VLANs', part: sums.vlan, f: best.vlan, upTo: true },
    { id: 'server', label: `Server ×${getServers().length}`, part: sums.server, f: best.server, upTo: true },
    { id: 'nas', label: nases.length > 1 ? `NAS ×${nases.length}` : 'NAS', part: sums.nas, f: best.nas, show: nases.length,
      warn: badNas ? `RAID gestört: nur ${Math.round(NAS_DEGRADED * 100)} % Wirkung` : '' },
  ];
  return { total, base, patch: Boolean(patch), rows: rows.filter((row) => row.base || row.show || row.warn || row.part > 1e-9) };
}

/* ----- Darstellung ----- */
const formatFactor = (row) => {
  if (row.base) return row.note;
  if (row.temp && row.f >= 2) return `×${row.f.toLocaleString('de-DE', { maximumFractionDigits: 1 })}`;
  const value = ((row.add !== undefined ? row.add : row.f - 1) * 100);
  const text = Math.abs(value).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(value) < 10 ? 1 : 0 });
  return `${row.upTo ? 'bis ' : ''}${value < 0 ? '−' : '+'}${text} %`;
};

const baseSrcView = { bits: '', rubies: '', fresh: false };

// Gerüst einer Box (nur neu, wenn sich die Zeilen selbst ändern)
function baseSourcesHtml(kind, data) {
  const isBits = kind === 'bits';
  const icon = isBits
    ? '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01M12 7h5M12 17h5"/></svg>'
    : '<svg class="ruby-icon" viewBox="0 0 24 24"><path class="ruby-facet-a" d="M7 3h10l5 6-10 12L2 9z"/><path class="ruby-facet-b" d="M2 9h20L12 21z"/><path class="ruby-facet-c" d="M7 3l2 6h6l2-6M9 9l3 12 3-12"/></svg>';
  const fixed = data.rows.filter((row) => !row.temp);
  const temp = data.rows.filter((row) => row.temp);
  const rowHtml = (row) => `<li class="src-row${row.temp ? ' is-temp' : ''}${row.part < 0 ? ' is-minus' : ''}" data-src="${row.id}" style="--c: ${row.color || BASE_SRC_COLORS[row.id] || '#94a3b8'}">
          <i class="src-dot" aria-hidden="true"></i>
          <span class="src-name"><b>${row.label}</b><em data-f></em></span>
          <span class="src-val" data-v></span>
          ${row.temp && row.endsAt ? '<span class="src-time" aria-hidden="true"><i data-t></i></span>' : ''}
          ${row.warn ? `<span class="src-warn">${row.warn}</span>` : ''}
        </li>`;
  const empty = isBits ? 'Noch kein Switch im Rack.' : data.patch ? 'Noch kein Kunde am Patchpanel.' : 'Rubys kommen von Kunden am Patchpanel. Das gibt es im Shop.';
  return `
        <div class="src-head">
          <span class="src-icon" aria-hidden="true">${icon}</span>
          <span class="src-kicker">${isBits ? 'Bits gesamt' : 'Rubys gesamt'}</span>
          <b class="src-amount" data-amount></b>
          <span class="src-rate" data-rate></span>
        </div>
        ${data.base > 0 ? `<div class="src-stack" aria-hidden="true">${data.rows.filter((row) => row.part > 0).map((row) => `<i data-seg="${row.id}" style="--c: ${row.color || BASE_SRC_COLORS[row.id] || '#94a3b8'}"></i>`).join('')}<i class="is-minus" data-seg="minus"></i></div>
        <ol class="src-list">${fixed.map(rowHtml).join('')}</ol>
        ${temp.length ? `<div class="src-sub">Gerade aktiv</div><ol class="src-list">${temp.map(rowHtml).join('')}</ol>` : ''}
        ${isBits ? '' : '<p class="src-note">Dazu kommen Aufträge und Level-Belohnungen.</p>'}`
    : `<p class="src-note">${empty}</p>`}`;
}

// Zahlen und Breiten im Takt in die fertige Box schreiben
function fillBaseSources(box, kind, data, now) {
  const isBits = kind === 'bits';
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  // Zahl weiß, Einheit klein und farbig (nur bei Änderung neu schreiben)
  const amountEl = box.querySelector('[data-amount]');
  const amount = isBits ? formatBits(state.bits) : `${formatRubies(state.rubies, false)} Rubys`;
  if (amountEl && amountEl.dataset.text !== amount) {
    amountEl.dataset.text = amount;
    const cut = amount.lastIndexOf(' ');
    amountEl.innerHTML = cut > 0 ? `${amount.slice(0, cut)}<small>${amount.slice(cut + 1)}</small>` : amount;
  }
  setText(box.querySelector('[data-rate]'), isBits ? `+${formatRate(data.total)}` : `+${formatRubies(Math.round(data.total), false)}/min`);
  const format = (value) => (isBits ? formatRate(Math.abs(value)) : `${formatRubies(Math.round(Math.abs(value)), false)}/min`);
  const positive = data.rows.reduce((sum, row) => sum + Math.max(0, row.part), 0);
  const minus = -data.rows.reduce((sum, row) => sum + Math.min(0, row.part), 0);
  const maxPart = Math.max(...data.rows.map((row) => Math.abs(row.part)), 1e-12);
  const extras = data.rows.filter((row) => !row.base && row.part > 0);
  const top = extras.length > 1 ? extras.reduce((a, b) => (b.part > a.part ? b : a)) : null;
  data.rows.forEach((row) => {
    const li = box.querySelector(`[data-src="${row.id}"]`);
    if (!li) return;
    setText(li.querySelector('[data-f]'), formatFactor(row));
    setText(li.querySelector('[data-v]'), `${row.part < 0 ? '−' : '+'}${format(row.part)}`);
    li.style.setProperty('--src-w', `${(Math.abs(row.part) / maxPart) * 100}%`);
    li.classList.toggle('is-top', row === top);
    const time = li.querySelector('[data-t]');
    if (time) time.style.width = `${Math.max(0, Math.min(1, (row.endsAt - now) / row.length)) * 100}%`;
    const seg = box.querySelector(`[data-seg="${row.id}"]`);
    if (seg) seg.style.flexGrow = String(Math.max(0, row.part) / (positive || 1));
  });
  const minusEl = box.querySelector('[data-seg="minus"]');
  if (minusEl) minusEl.style.width = `${positive ? (minus / positive) * 100 : 0}%`;
}

// Im Takt aus updateBaseFunds: beide Boxen
function updateBaseSources(now = Date.now()) {
  [['bits', getBitSources(now)], ['rubies', getRubySources()]].forEach(([kind, data]) => {
    const box = document.getElementById(`base-src-${kind}`);
    if (!box) return;
    const key = `${data.base > 0}:${data.patch}:${data.rows.map((row) => `${row.id}|${row.label}|${row.warn || ''}|${row.part > 0}`).join(',')}`;
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = baseSourcesHtml(kind, data);
      box.classList.toggle('is-fresh', baseSrcView.fresh); // Einblenden nur beim Öffnen
    }
    fillBaseSources(box, kind, data, now);
  });
  baseSrcView.fresh = false;
}

/* ----- Strom & Klima ----- */
function getBaseClimateHtml(site) {
  const watt = getPowerW();
  const power = `<div class="clim-card${!isInCellar() && getRackSwitchCount() >= getPowerSlots() ? ' is-full' : ''}" title="${site.powerInfo}">
          <span class="clim-label">Strom</span><b>${watt.toLocaleString('de-DE')} <small>/ ${formatWatt(site.watt)}</small></b>
          <span class="clim-bar"><i style="--p: ${Math.min(100, Math.round((watt / site.watt) * 100))}%"></i></span></div>`;
  if (!isInCellar() || !getRackSwitchCount()) return `<section class="base-climate is-single" aria-label="Strom">${power}</section>`;
  const temp = getCellarTemp();
  const heat = getHeatPercent();
  // Farbe von 16 °C (grün) bis 40 °C (rot)
  const p = Math.max(0, Math.min(100, Math.round(((temp - 16) / 24) * 100)));
  return `<section class="base-climate" aria-label="Strom und Klima">${power}
        <div class="clim-card${heat ? ' is-hot' : ''}" title="Ab ${HEAT_WARM_C} °C bremst die Hitze die Produktion. Rubys und Klicks bleiben gleich.">
          <span class="clim-label">Temperatur</span><b>${Math.round(temp)} °C</b>
          <span class="clim-bar is-temp"><i style="--p: ${p}%"></i></span>
          <small class="clim-note">${heat ? `bremst −${heat} %` : hasAc() ? `Klimaanlage ${formatBonus(AC_BONUS)}` : 'alles im grünen Bereich'}</small></div>
      </section>`;
}

/* ----- Rack-Bonus als Stufenleiste ----- */
function getRackBonusTrackHtml() {
  const bonus = getRackBonus();
  const steps = getRackBonusSteps();
  const nextIndex = steps.findIndex((step) => !isBonusStepDone(step));
  const next = steps[nextIndex];
  const hint = !next ? 'Alle Stufen erreicht.'
    : countRackUnits(next.ports) < next.switches
    ? `Nächste Stufe: ${next.switches} Switches mit je ${next.ports} Ports (${countRackUnits(next.ports)} von ${next.switches})`
    : `Nächste Stufe: dazu ${serversText(next.servers)}`;
  const done = nextIndex < 0 ? steps.length : nextIndex;
  return `
      <section class="rack-track" aria-label="Rack-Bonus">
        <div class="rack-track-head"><b>Rack-Bonus</b><span>${bonus ? `${formatBonus(bonus)} aktiv` : 'noch keiner'}</span></div>
        <ol class="${steps.length > 5 ? 'is-many' : ''}" style="--n: ${steps.length}; --done: ${steps.length > 1 ? Math.max(0, done - 1) / (steps.length - 1) : 0}">${steps.map((step, i) => `<li class="${i < done ? 'is-done' : i === done ? 'is-next' : ''}${i === steps.length - 1 ? ' is-last' : ''}" title="${step.switches} Switches mit je ${step.ports} Ports${step.servers ? ` und ${serversText(step.servers)}` : ''}"><i></i><span>${formatBonus(step.bonus)}</span></li>`).join('')}</ol>
        <p>${hint}</p>
      </section>`;
}

// Details unten: offen bleibt offen, auch wenn das Fenster neu gebaut wird
document.addEventListener('toggle', (event) => {
  if (event.target.classList && event.target.classList.contains('base-details')) baseView.details = event.target.open;
}, true);
