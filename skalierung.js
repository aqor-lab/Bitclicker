/* ---------- Skalierung auf jede Fenstergröße ----------
 * Das Layout ist für Fenster von rund 1150 × 660 bis 2080 × 1060 Pixel gebaut.
 * Ist das Fenster kleiner oder größer, wird die GANZE Seite gleichmäßig
 * verkleinert bzw. vergrößert (CSS zoom am <html>), statt jedes Teil einzeln
 * anzupassen. Dazwischen bleibt alles bei 1.
 *
 * Der übrige Code merkt davon nichts: Fenstergröße, Mausposition und
 * getBoundingClientRect werden hier zentral in "Layout-Pixel" umgerechnet,
 * also in dieselben Pixel, die auch in CSS und element.style stehen.
 *  - CSS: statt vh/vw/vmax immer calc(… * var(--vh)) usw. benutzen. Echte
 *    Viewport-Einheiten kennen den Zoom nicht.
 *  - Statt @media (max-width / max-height): Klassen .is-narrow und .is-flat am <html>.
 * Muss vor allen anderen Skripten laden. */
(() => {
  const MIN_W = 1150;
  const MIN_H = 660;
  const MAX_W = 2080;
  const MAX_H = 1060;
  const root = document.documentElement;
  const native = (object, name) => Object.getOwnPropertyDescriptor(object, name);
  const realWidth = native(window, 'innerWidth').get.bind(window);
  const realHeight = native(window, 'innerHeight').get.bind(window);
  const realRect = Element.prototype.getBoundingClientRect;
  let scale = 1;     // Zoom der Seite
  let rectScale = 1; // so viel steckt davon in den Messwerten des Browsers

  function getScale(w, h) {
    if (!w || !h) return 1;
    const small = Math.min(w / MIN_W, h / MIN_H);
    if (small < 1) return Math.max(0.4, small);
    return Math.max(1, Math.min(w / MAX_W, h / MAX_H));
  }

  function update() {
    const w = realWidth();
    const h = realHeight();
    scale = Math.round(getScale(w, h) * 1000) / 1000;
    root.style.zoom = scale === 1 ? '' : String(scale);
    root.style.setProperty('--vw', `${w / scale / 100}px`);
    root.style.setProperty('--vh', `${h / scale / 100}px`);
    root.style.setProperty('--vmax', `${Math.max(w, h) / scale / 100}px`);
    root.classList.toggle('is-narrow', w / scale <= 1300);
    root.classList.toggle('is-flat', h / scale <= 840);
    // Nicht jeder Browser misst mit Zoom gleich: an einem Probestück nachsehen
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:1px;visibility:hidden';
    root.appendChild(probe);
    rectScale = realRect.call(probe).width / 1000 || 1;
    probe.remove();
  }

  Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    const rect = realRect.call(this);
    return rectScale === 1 ? rect : new DOMRect(rect.x / rectScale, rect.y / rectScale, rect.width / rectScale, rect.height / rectScale);
  };
  [['innerWidth', realWidth], ['innerHeight', realHeight]].forEach(([name, get]) => {
    Object.defineProperty(window, name, { configurable: true, get: () => get() / scale });
  });
  ['clientX', 'clientY'].forEach((name) => {
    const { get } = native(MouseEvent.prototype, name);
    Object.defineProperty(MouseEvent.prototype, name, { configurable: true, get() { return get.call(this) / scale; } });
  });
  const realHit = Document.prototype.elementFromPoint;
  Document.prototype.elementFromPoint = function elementFromPoint(x, y) { return realHit.call(this, x * scale, y * scale); };

  window.getPageScale = () => scale;
  update();
  window.addEventListener('resize', update); // zuerst angemeldet: alle anderen sehen schon die neuen Werte
})();
