/* =========================================================
 * Umzugsfilm in die Dschungelhalle, gestartet von moveToJungle (script.js)
 * und vom Admin Panel ("Dschungel-Umzug abspielen", ändert nichts).
 *
 *  1. Straße (0 bis 10 s):   Nahaufnahme Sonnenbrille, die Kamera fährt
 *     zurück: Racks angekettet übereinander, der zweite Junge kommt, die
 *     Katze springt vom Schild oben auf die Racks. Der Hubschrauber kommt,
 *     im Bürohaus gehen nacheinander die Lichter an (Handys, Blitz).
 *     Der Film hält an: Der Spieler zieht den Haken herunter und hängt die
 *     Racks ein (askForHook, pauseFilm/resumeFilm in umzug.js). Die Racks
 *     heben ab, alle Lichter gehen gleichzeitig aus (eins zu spät):
 *     „Die Nachbarn haben nichts gesehen.“ Reißschwenk nach oben.
 *  2. Flug (bis 22 s):        Stadt bei Nacht. Unten fährt die Polizei
 *     vorbei, der Pilot macht die Lichter aus. Funksprüche als Sprechblase am
 *     Cockpit. Über dem Meer bleibt die Kamera ruhig bei der Katze: Sie
 *     schläft, streckt sich, gähnt langsam. Abwärts durch die Wolken.
 *  3. Dschungel (bis 27,4 s): Der Hubschrauber kommt aus der Ferne auf die
 *     Kamera zu, das unterste Rack streift einen Baum, die Katze erschrickt,
 *     der Papagei flieht. Blätter wischen durchs Bild.
 *  4. Landung (bis 38,4 s):   vor der Halle setzen die Racks eins nach dem
 *     anderen auf. Die Katze springt herunter, der Papagei landet oben:
 *     "BYTERO!". Die Katze starrt ihn an. "…bytero." Eine Seitentür geht
 *     einen Spalt auf, ein Schatten mit Kapuze schaut heraus, Tür zu.
 *     Der Papagei: "…psst." (Der Nebenraum der Halle, halle.js)
 *  5. Titel, dann deckungsgleich ins Spiel (landFilm aus umzug.js).
 *  Die Zeiten ab Szene 2 verschieben sich um die Dauer des Einhängens.
 *
 * Jede Szene hat eine Kamera (.dsch-cam, dschCam: Bildmitte und Zoom).
 * Der Hubschrauber (.dsch-heli) hat seinen Nullpunkt am Rotorkopf. Darunter
 * hängt das Seil (.dsch-sling), an zwei Ketten das oberste Rack, darunter
 * an Ketten die übrigen (.dsch-link). Die Flugbahn rechnet dschFly: weiche
 * Kurve durch Wegpunkte, Neigung aus Tempo und Bremsen, die Racks pendeln
 * als echtes Pendel. Die Katze kommt nur mit, wenn der Spieler sie hat;
 * sie wird mit drawCat aus script.js in festen Haltungen gezeichnet.
 * ========================================================= */
const JUNGLE_TITLE = ['DER DSCHUNGEL', 'Keine Nachbarn. Fast keine.'];
const DSCH_T = { flight: 10000, jungle: 22000, land: 27400, title: 38400 };
const DSCH_HOOK_AT = 6500;   // hier hält der Film an: Haken einhängen
const DSCH_HOOK_WAIT = 9000; // ms ohne Eingabe, dann hängt er sich von allein ein
const DSCH_HOOK_REST = 14;   // Haken hängt erst so weit unter dem Rumpf (Seillänge)
const DSCH_HOOK_HANG = 60;   // eingehängt: Seillänge, der Ring der Ketten liegt dann im Haken
const DSCH_HOOK_SLACK = 33;  // so tief liegt der Ring vor dem Anheben (auf dem obersten Rack)
const DSCH_BELLY = 112;   // vom Rotorkopf bis zum Haken unter dem Rumpf
const DSCH_CABLE = 90;    // Seil vom Haken bis zu den Ketten
const DSCH_RIG = 40;      // Ketten vom Seil bis zur Oberkante des obersten Racks
const DSCH_CHAIN = 36;    // Kette zwischen zwei Racks (straff)
const DSCH_RACK_W = 110;  // Breite eines Racks im Film (Bühne 1600 x 900)
const DSCH_STREET = 742;  // Gehweg vor dem Bürohaus
const DSCH_GROUND = 806;  // Boden vor der Halle
const DSCH_G = 2400;      // Schwerkraft fürs Pendel in px/s² (eine Schwingung etwa 2,3 s)
const DSCH_SIGN = [1092, 447]; // Katze sitzt anfangs oben auf dem Schild "KELLER"

/* ---------- Bilder ---------- */
const DSCH_HELI = `<svg class="dsch-heli-art" viewBox="-290 -40 580 200" width="580" height="200"><defs>
    <linearGradient id="dsch-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46535f"/><stop offset="0.4" stop-color="#1f2731"/><stop offset="1" stop-color="#0a0e13"/></linearGradient>
    <linearGradient id="dsch-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4f1ff" stop-opacity="0.95"/><stop offset="0.5" stop-color="#5b9bc0" stop-opacity="0.85"/><stop offset="1" stop-color="#173246" stop-opacity="0.9"/></linearGradient>
    <linearGradient id="dsch-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#c8901f"/></linearGradient></defs>
  <path d="M-112 40H-252l-16 20h158z" fill="#1b222b"/><path d="M-112 44H-250" stroke="rgba(255,255,255,0.12)" stroke-width="2"/>
  <path d="M-252 44l-30-46h20l36 46z" fill="#242d38"/><path d="M-262 52h-22v8h26z" fill="#242d38"/>
  <text x="-182" y="56" text-anchor="middle" class="dsch-heli-small">Gewürze &amp; Mehl GmbH</text>
  <path d="M-130 62Q-132 22-90 14H58Q122 14 154 58Q172 88 152 106Q140 116 110 116H-96Q-130 116-130 86Z" fill="url(#dsch-body)"/>
  <path d="M-88 19H58Q108 19 136 50" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3" stroke-linecap="round"/>
  <path d="M-122 96H140" stroke="url(#dsch-gold)" stroke-width="3"/>
  <path d="M66 22Q120 24 148 64L151 74H70Z" fill="url(#dsch-glass)"/><path d="M80 28Q112 32 132 56" stroke="rgba(255,255,255,0.6)" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M92 74V58q0-12 12-12t12 12v16z" fill="#0b1016"/><circle cx="104" cy="40" r="9" fill="#0b1016"/><rect x="104" y="37" width="11" height="4" rx="1.500" fill="#000"/>
  <path d="M-62 28H34V66H-62Z" fill="url(#dsch-glass)" opacity="0.7"/><path d="M-14 28V66" stroke="#141a21" stroke-width="4"/>
  <text x="-14" y="88" text-anchor="middle" class="dsch-heli-name">BYTERO AIR</text>
  <rect x="-12" y="-2" width="24" height="18" rx="4" fill="#2a333e"/><rect x="-26" y="10" width="52" height="8" rx="4" fill="#1a2129"/>
  <path d="M-70 116l-12 30M62 116l12 30" stroke="#38414c" stroke-width="6"/>
  <path d="M-114 148H124Q142 148 150 134" fill="none" stroke="#56606d" stroke-width="7" stroke-linecap="round"/>
  <g class="dsch-lights"><circle class="dsch-beacon" cx="-280" cy="-2" r="4.500" fill="#ff3b4e"/><circle cx="122" cy="113" r="7" fill="#fff6cf"/><circle cx="122" cy="113" r="14" fill="rgba(255,246,207,0.25)"/>
    <circle class="dsch-beacon is-late" cx="0" cy="117" r="3.500" fill="#ff3b4e"/></g>
</svg>
<span class="dsch-tail-rotor"></span><span class="dsch-rotor"><i></i><i></i></span>`;

// Jeder Hubschrauber im Film bekommt eigene Farbverläufe (sonst verschwinden sie mit der ersten Szene)
const dschHeli = (k) => DSCH_HELI.replace(/dsch-(body|glass|gold)/g, `dsch-$1-${k}`);

// Einer der Jungs: Anzug, Glatze, Sonnenbrille. Nullpunkt = Mitte unten.
// Beine und Arme sind eigene Gruppen, damit sie beim Gehen schwingen (dschungel.css)
const DSCH_GOON = `<svg viewBox="0 0 70 190" width="70" height="190">
  <g class="goon-leg is-l"><path d="M17 96h17l-2 90H16z" fill="#0b0d11"/><rect x="8" y="184" width="24" height="6" rx="2.500" fill="#000"/></g>
  <g class="goon-leg is-r"><path d="M36 96h17l1 90H38z" fill="#0b0d11"/><rect x="38" y="184" width="24" height="6" rx="2.500" fill="#000"/></g>
  <path d="M10 64q0-18 25-18t25 18l6 50H4z" fill="#171a21"/><path d="M29 47l6 34 6-34z" fill="#e8eaee"/><path d="M33.500 51h3l1.500 26-3 4-3-4z" fill="#0b0d11"/>
  <g class="goon-arm is-l"><path d="M4 68l-5 46h10l6-40z" fill="#171a21"/><circle cx="2" cy="117" r="5" fill="#b98762"/></g>
  <g class="goon-arm is-r"><path d="M66 68l5 46H61l-6-40z" fill="#171a21"/><circle cx="68" cy="117" r="5" fill="#b98762"/></g>
  <circle cx="35" cy="28" r="15" fill="#c3906a"/><path d="M22 21q13-9 26 0" stroke="rgba(255,255,255,0.25)" stroke-width="2" fill="none"/>
  <rect x="21" y="23" width="13" height="6.500" rx="2.500" fill="#04060a"/><rect x="36" y="23" width="13" height="6.500" rx="2.500" fill="#04060a"/><path d="M33 25h4" stroke="#04060a" stroke-width="2"/>
  <path d="M24 25l5-1.500" stroke="#a5b4c4" stroke-width="1.200" stroke-linecap="round"/><path d="M30 37q5 2.400 10 0" stroke="#5a3520" stroke-width="1.600" fill="none"/></svg>`;

const DSCH_LAMP = `<svg viewBox="0 0 160 430" width="160" height="430"><defs><radialGradient id="dsch-lamp-glow"><stop offset="0" stop-color="rgba(255,214,137,0.55)"/><stop offset="1" stop-color="rgba(255,214,137,0)"/></radialGradient></defs>
  <circle cx="112" cy="40" r="70" fill="url(#dsch-lamp-glow)"/><path d="M40 430V60q0-30 30-30h42" stroke="#2a3346" stroke-width="9" fill="none"/>
  <path d="M92 30h40l-8 16H100z" fill="#2a3346"/><ellipse cx="112" cy="47" rx="13" ry="4" fill="#ffe2a6"/><rect x="28" y="414" width="24" height="16" rx="3" fill="#1d2536"/></svg>`;

// Papagei von der Seite (Blick nach rechts), Flügel schlagen per CSS
const DSCH_PARROT = `<svg viewBox="-40 -40 80 90" width="80" height="90">
  <path d="M-6 18q-14 18-26 28 16-2 26-12z" fill="#2563eb"/><path d="M-4 20q-6 16-8 26 8-6 12-18z" fill="#facc15"/>
  <ellipse cx="2" cy="6" rx="15" ry="19" fill="#e11d48"/><circle cx="8" cy="-14" r="11" fill="#ef233c"/>
  <path d="M16-18q12 2 10 14-4-6-10-5z" fill="#f1f5f9"/><path d="M17-11q6 3 4 8-3-1-5-4z" fill="#1f2937"/>
  <circle cx="11" cy="-16" r="3.600" fill="#fff"/><circle cx="12" cy="-16" r="1.800" fill="#0b0d11"/>
  <g class="dsch-wing"><path d="M-6 0q-22 4-28 26 18-4 30-16z" fill="#facc15"/><path d="M-8 8q-16 8-20 24 14-6 22-16z" fill="#2563eb"/></g>
  <path d="M0 24v8M6 24v8" stroke="#6b7280" stroke-width="2.400" stroke-linecap="round"/></svg>`;

// Blätterdach als Reihe aus Kronen; light = hellere Kuppen oben links
function dschCanopy(width, height, color, light, seed, size = 60) {
  const rnd = filmRandom(seed);
  let crowns = '';
  let tops = '';
  for (let x = -size; x < width + size; x += size * (0.45 + rnd() * 0.5)) {
    const r = size * (0.65 + rnd() * 0.75);
    const y = r + rnd() * height * 0.3;
    crowns += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(0)}"/>`;
    tops += `<circle cx="${(x - r * 0.25).toFixed(0)}" cy="${(y - r * 0.3).toFixed(0)}" r="${(r * 0.55).toFixed(0)}"/>`;
    if (rnd() > 0.8) { // Palme ragt heraus
      const px = x + r * 0.4;
      const py = y - r - 30 - rnd() * 40;
      crowns += `<path d="M${px.toFixed(0)} ${(y - r * 0.5).toFixed(0)}Q${(px + 6).toFixed(0)} ${(py + 40).toFixed(0)} ${px.toFixed(0)} ${py.toFixed(0)}" stroke="${color}" stroke-width="7" fill="none"/>`
        + [-60, -20, 25, 70, 160, 200].map((a) => {
          const rad = (a * Math.PI) / 180;
          const ex = px + Math.cos(rad) * 52;
          const ey = py + Math.sin(rad) * 26 + 14;
          return `<path d="M${px.toFixed(0)} ${py.toFixed(0)}Q${((px + ex) / 2).toFixed(0)} ${(Math.min(py, ey) - 18).toFixed(0)} ${ex.toFixed(0)} ${ey.toFixed(0)}" stroke="${color}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
        }).join('');
    }
  }
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="${color}">${crowns}<rect y="${(size * 1.3).toFixed(0)}" width="${width}" height="${height}"/></g><g fill="${light}" opacity="0.35">${tops}</g></svg>`;
}

// Großer Baum, an dem ein Rack hängen bleibt
const DSCH_TREE = `<svg viewBox="-200 -90 400 420" width="400" height="420"><path d="M-14 330 -8 60h16l8 270z" fill="#2b1d12"/>
  <g fill="#14341f"><circle cx="-90" cy="40" r="80"/><circle cx="0" cy="0" r="92"/><circle cx="96" cy="36" r="78"/><circle cx="-40" cy="80" r="70"/><circle cx="50" cy="86" r="74"/></g>
  <g fill="#2f6b3c" opacity="0.6"><circle cx="-110" cy="20" r="40"/><circle cx="-20" cy="-30" r="48"/><circle cx="70" cy="6" r="40"/></g></svg>`;

// Halle von außen: Wellblech, Lianen, offenes Tor mit Licht
function dschHallFront() {
  const rnd = filmRandom(77);
  let vines = '';
  for (let x = 380; x < 1240; x += 40 + rnd() * 60) {
    const top = x < 800 ? 380 - (x - 360) * 0.272 : 380 - (1240 - x) * 0.272;
    const len = 60 + rnd() * 220;
    vines += `<path d="M${x.toFixed(0)} ${top.toFixed(0)}q${(rnd() * 30 - 15).toFixed(0)} ${(len / 2).toFixed(0)} ${(rnd() * 16 - 8).toFixed(0)} ${len.toFixed(0)}" stroke="#2f6d35" stroke-width="3.500" fill="none"/>`;
    for (let k = 20; k < len; k += 26) vines += `<ellipse cx="${(x + (rnd() * 14 - 7)).toFixed(0)}" cy="${(top + k).toFixed(0)}" rx="7" ry="3.500" fill="${rnd() > 0.5 ? '#3f8f45' : '#2c6b33'}" transform="rotate(${(rnd() * 80 - 40).toFixed(0)} ${x.toFixed(0)} ${(top + k).toFixed(0)})"/>`;
  }
  return `<svg width="1600" height="900" viewBox="0 0 1600 900"><defs>
      <pattern id="dsch-rib" width="22" height="40" patternUnits="userSpaceOnUse"><rect width="22" height="40" fill="#4a5a52"/><rect width="7" height="40" fill="#5f7067"/><rect x="15" width="3" height="40" fill="#34413b"/></pattern>
      <linearGradient id="dsch-rust" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(146,64,14,0)"/><stop offset="1" stop-color="rgba(146,64,14,0.55)"/></linearGradient>
      <radialGradient id="dsch-door" cx="0.5" cy="0.7" r="0.7"><stop offset="0" stop-color="#9df0b6"/><stop offset="0.35" stop-color="#2f7a52"/><stop offset="1" stop-color="#0b1d15"/></radialGradient>
      <linearGradient id="dsch-dirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3b26"/><stop offset="1" stop-color="#1d170e"/></linearGradient>
      <linearGradient id="dsch-spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(157,240,182,0.45)"/><stop offset="1" stop-color="rgba(157,240,182,0)"/></linearGradient></defs>
    <path d="M330 386 800 254l470 132z" fill="#2b332f"/>
    <path d="M360 780V386L800 262l440 124v394z" fill="url(#dsch-rib)"/><path d="M360 780V386L800 262l440 124v394z" fill="url(#dsch-rust)"/>
    <path d="M330 388 800 256l470 132" stroke="#1d2421" stroke-width="14" fill="none" stroke-linejoin="round"/>
    <path d="M560 330l40-10 6 24-38 8zM1010 312l34 8-4 20-32-6z" fill="#16201b"/>
    <rect x="620" y="500" width="360" height="280" fill="#1a2420"/><rect x="636" y="514" width="328" height="266" fill="url(#dsch-door)"/>
    <g fill="#0c1712" opacity="0.8"><rect x="680" y="600" width="60" height="180"/><rect x="770" y="600" width="60" height="180"/><rect x="860" y="600" width="60" height="180"/></g>
    <path d="M620 500h360" stroke="#6b7a72" stroke-width="10"/><g fill="#6b7a72"><rect x="604" y="500" width="16" height="280"/><rect x="980" y="500" width="16" height="280"/></g>
    <rect x="700" y="418" width="200" height="46" rx="4" fill="#20302a" stroke="#8aa298" stroke-width="3"/><text x="800" y="452" text-anchor="middle" class="dsch-sign">LAGER 7</text>
    <text x="396" y="660" class="dsch-graffiti" transform="rotate(-6 396 660)">BYTERO WAR HIR</text>
    ${vines}
    <rect y="780" width="1600" height="140" fill="url(#dsch-dirt)"/><path d="M0 782H1600" stroke="#5c4a30" stroke-width="4"/>
    <polygon points="636,780 964,780 1120,900 480,900" fill="url(#dsch-spill)"/>
    <g fill="#2f6d35">${Array.from({ length: 40 }, (_, i) => { const x = i * 41 + (i % 3) * 9; return `<path d="M${x} 786l6-22 4 22 7-16 2 16z"/>`; }).join('')}</g></svg>`;
}

// Streifenwagen von der Seite (fährt nach rechts), Blaulicht blinkt per CSS
const DSCH_POLICE = `<svg viewBox="0 0 150 58" width="150" height="58">
  <path d="M4 44q0-12 12-14l26-4 18-13h40l22 15 16 2q8 1 8 10v8H4z" fill="#e9eef3"/>
  <path d="M4 40h142v7H4z" fill="#1d4ed8"/><path d="M4 47h142v5H4z" fill="#c7d0da"/>
  <path d="M64 17h17v13H56zM85 17h14l16 13H85z" fill="#1b2a3a"/><path d="M83 17v13" stroke="#e9eef3" stroke-width="3"/>
  <text x="70" y="38" text-anchor="middle" class="dsch-police-word">POLIZEI</text>
  <rect x="70" y="8" width="30" height="6" rx="2" fill="#334155"/>
  <rect class="dsch-blue" x="70" y="4" width="14" height="8" rx="2.500" fill="#3b82f6"/><rect class="dsch-blue is-b" x="86" y="4" width="14" height="8" rx="2.500" fill="#3b82f6"/>
  <circle cx="36" cy="49" r="9" fill="#0b0d11"/><circle cx="36" cy="49" r="4" fill="#9ca3af"/><circle cx="118" cy="49" r="9" fill="#0b0d11"/><circle cx="118" cy="49" r="4" fill="#9ca3af"/>
  <rect x="138" y="34" width="9" height="5" rx="2" fill="#fff7c2"/><rect x="3" y="34" width="6" height="5" rx="2" fill="#ef4444"/></svg>`;

// Fenster des Nachbarn: Licht, Vorhänge, der Nachbar mit Schlafmütze
const DSCH_NEIGHBOR = `<svg viewBox="0 0 66 70" width="66" height="70">
  <rect width="66" height="70" fill="#ffd689"/><path d="M0 0h15q-3 35 2 70H0zM66 0H51q3 35-2 70h17z" fill="#e2a95b"/>
  <g class="dsch-nb-man"><path d="M19 70V54q0-13 14-13t14 13v16z" fill="#2b2233"/><circle cx="33" cy="31" r="9" fill="#2b2233"/>
    <path d="M24 27q4-12 14-10l12 10-4 3-9-5z" fill="#3a2a40"/><circle cx="49" cy="29" r="3" fill="#3a2a40"/></g></svg>`;
// Variante mit Handy vor dem Gesicht (leuchtet, blitzt einmal)
const DSCH_NEIGHBOR_PHONE = DSCH_NEIGHBOR.replace('</g></svg>', '<rect x="36" y="28" width="9" height="15" rx="1.500" fill="#cfe8ff"/><circle class="dsch-nb-flash" cx="40.500" cy="31" r="10" fill="#fff"/></g></svg>');
// Lichter-Domino im Bürohaus: [x, y] eines Fensters (Raster aus cellarTower), Handy, ab wann Licht (ms)
const DSCH_WINDOWS = [[840, 380, false, 4500], [668, 276, true, 4700], [1012, 276, false, 4880], [496, 380, true, 5040],
  [926, 172, false, 5200], [582, 172, true, 5340], [754, 68, false, 5480], [1098, 380, false, 5600]];
const DSCH_LIGHTS_OUT = 7900;  // alle Lichter gleichzeitig aus …
const DSCH_LATE = 3;           // … bis auf dieses Fenster, das kommt zu spät
const DSCH_LATE_OUT = 8350;

const DSCH_SIDE_DOOR_AT = [1096, 630]; // Seitentür rechts an der Halle (links oben)
const DSCH_SIDE_OPEN = 8000;           // ms nach Beginn der Landung: Tür geht auf
// Seitentür der Halle (Landung): Spalt Licht, ein Schatten mit Kapuze schaut heraus
const DSCH_SIDE_DOOR = `<svg viewBox="0 0 64 150" width="64" height="150">
  <rect width="64" height="150" fill="#1a2420"/>
  <rect class="dsch-sd-light" x="5" y="5" width="54" height="145" fill="#ffcf8a"/>
  <path class="dsch-sd-man" d="M14 150V104q0-18 18-21 18 3 18 21v46zM20 84q-3-24 12-24t12 24l4 6H16z" fill="#120b06"/>
  <g class="dsch-sd-leaf"><rect x="5" y="5" width="54" height="145" fill="#4a5a52" stroke="#34413b" stroke-width="2"/><path d="M12 30h40M12 125h40" stroke="#34413b" stroke-width="3"/>
  <circle cx="50" cy="80" r="2.500" fill="#8aa298"/></g></svg>`;
// Haken am Seil (Nullpunkt = Seilende). Die Rundung unten ist um x = 0, ihr tiefster Punkt bei y = 28:
// Dort liegt der Ring der Ketten, wenn das Seil DSCH_HOOK_HANG lang ist.
const DSCH_HOOK = `<svg viewBox="-16 -4 32 40" width="32" height="40"><rect x="-4" y="-3" width="8" height="7" rx="2" fill="#6b7480"/>
  <path d="M0 3q-8 1-8 9v6q0 10 8 10t8-10v-3" fill="none" stroke="#c9d2db" stroke-width="4.500" stroke-linecap="round"/>
  <path d="M8 15l-4 4" stroke="#c9d2db" stroke-width="3.500" stroke-linecap="round"/><circle class="dsch-hook-glow" cy="22" r="13"/></svg>`;

/* ---------- Katze ----------
 * Gezeichnet mit drawCat (script.js), jede Haltung ein eigenes Bild; im Film
 * ist immer genau eins sichtbar (dschCatPoses). Nullpunkt = Mitte der Pfoten. */
const DSCH_CAT_EXTRA = {
  // eingerollt, Augen zu
  loaf: { hip: [22, 34, 8.5], chest: [44, 35, 7.5], head: [54, 30, 6], front: [0], shut: [1], belly: [36, 40, 9, 2, 0, 0], tail: [14, 37, 6, 42, 20, 45, 36, 44], rearN: [24, 40, 28, 42.4], rearF: [28, 40, 32, 42.4], foreN: [47, 40, 56, 42.4], foreF: [51, 40, 60, 42.4] },
  // Strecken und Gähnen: vorne tief, hinten hoch
  stretch: { hip: [22, 25, 8], chest: [46, 35, 7], head: [57, 31, -16], front: [0.7], shut: [1], belly: [34, 33, 8, 2, 0, 0], tail: [14, 23, 8, 13, 13, 6, 19, 1], rearN: [20, 29, 18, 42.4], rearF: [26, 29, 24, 42.4], foreN: [46, 38, 61, 42.4], foreF: [50, 38, 65, 42.4] },
  // erschrocken: hoch auf den Beinen, Schwanz steil
  spook: { hip: [20, 22, 8.6], chest: [46, 22, 8], head: [56, 14, -4], front: [1], tail: [13, 20, 9, 8, 12, 0, 17, -7], rearN: [18, 26, 15, 42.4], rearF: [24, 26, 22, 42.4], foreN: [44, 26, 47, 42.4], foreF: [49, 26, 52, 42.4] },
};

function dschCatSvg(pose) {
  const box = document.createElement('div');
  box.innerHTML = GARAGE_CAT_SVG;
  drawCat(box.firstElementChild, CAT_POSES[pose] || { ...CAT_POSES.stand, ...DSCH_CAT_EXTRA[pose] });
  return box.innerHTML;
}

const DSCH_CAT_POSES = ['sit', 'crouch', 'run', 'lookUp', 'loaf', 'stretch', 'spook'];
function dschCat() {
  const cat = document.createElement('div');
  cat.className = 'dsch-cat';
  cat.innerHTML = `<div class="dsch-cat-flip"><div class="dsch-cat-body">${DSCH_CAT_POSES.map((pose) => `<span data-pose="${pose}">${dschCatSvg(pose)}</span>`).join('')}</div></div>
    <i class="dsch-cat-mark film-hide">!</i><i class="dsch-zzz film-hide"><b>z</b><b>z</b><b>Z</b></i><p class="dsch-cat-say film-hide">*gähn*</p>`;
  return cat;
}

// Haltungen nacheinander: first gilt ab Szenenbeginn, steps = [[ms, Haltung], ...]
function dschCatPoses(cat, first, steps) {
  cat.querySelectorAll('[data-pose]').forEach((span) => {
    const on = (pose) => (pose === span.dataset.pose ? 1 : 0);
    dschSteps(span, 'opacity', on(first), steps.map(([t, pose]) => [t, on(pose)]));
  });
}

// Sprung im Bogen von from nach to ([x, y]), h = Höhe über der Geraden
function dschCatJump(cat, from, to, at, dur, h) {
  filmAnim(cat, [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => ({
    transform: `translate(${(from[0] + (to[0] - from[0]) * f).toFixed(1)}px, ${(from[1] + (to[1] - from[1]) * f - 4 * h * f * (1 - f)).toFixed(1)}px)`,
  })), at, dur, 'linear');
}

/* ---------- Kamera und Übergänge ---------- */

// Werte in Stufen schalten: first gilt von Anfang an, steps = [[ms, Wert], ...]
function dschSteps(node, prop, first, steps) {
  const end = Math.max(1, ...steps.map(([t]) => t)) + 1;
  const frames = [{ [prop]: first, offset: 0 }];
  let now = first;
  steps.forEach(([t, value]) => {
    const o = Math.min(1, Math.max(0, t / end));
    frames.push({ [prop]: now, offset: Math.max(0, o - 0.00001) }, { [prop]: value, offset: o });
    now = value;
  });
  frames.push({ [prop]: now, offset: 1 });
  filmAnim(node, frames, 0, end, 'linear');
}

// Kamera einer Szene: keys = [ms, x, y, zoom, easing] (Bildmitte x, y auf der Bühne), ab base
const dschView = (x, y, s) => `translate(800px, 450px) scale(${s}) translate(${-x}px, ${-y}px)`;
function dschCam(cam, keys, base) {
  const end = keys[keys.length - 1][0];
  cam.style.transform = dschView(...keys[0].slice(1, 4));
  filmAnim(cam, keys.map(([t, x, y, s, easing]) => ({ offset: t / end, transform: dschView(x, y, s), easing: easing || FILM_EASE })), base, end, 'linear');
}

// Reißschwenk: Bild verwischt am Szenenende (out) oder am Szenenanfang (in)
function dschBlur(world, at, out) {
  filmAnim(world, [{ filter: `blur(${out ? 0 : 14}px)` }, { filter: `blur(${out ? 14 : 0}px)` }], at, 320, out ? 'ease-in' : 'ease-out');
}

// Wolken, durch die der Hubschrauber nach unten fliegt: oben Nacht, unten Morgenrot
function dschCloudWipe() {
  const rnd = filmRandom(610);
  const mix = (y) => { // Farbe nach Höhe: Nacht oben, Morgen unten
    const f = Math.min(1, Math.max(0, (y - 300) / 1400));
    return [58, 68, 102].map((c, i) => Math.round(c + ([233, 176, 160][i] - c) * f)).join(',');
  };
  let puffs = '';
  for (let y = 0; y < 2000; y += 70) {
    const edge = Math.min(y, 2000 - y);
    for (let x = -150; x < 1750; x += 130 + rnd() * 70) {
      if (edge < 420 && rnd() > edge / 420 + 0.15) continue; // Ränder ausgefranst
      const r = 150 + rnd() * 140;
      puffs += `<i style="left:${(x - r).toFixed(0)}px;top:${(y - r).toFixed(0)}px;width:${(2 * r).toFixed(0)}px;height:${(2 * r).toFixed(0)}px;--cl:rgb(${mix(y)})"></i>`;
    }
  }
  return `<div class="film-world dsch-wipe is-clouds"><div class="dsch-wipe-move"><span class="dsch-wipe-core" style="background:linear-gradient(rgb(${mix(450)}), rgb(${mix(1550)}))"></span>${puffs}</div></div>`;
}

// Große Blätter wischen von rechts nach links durchs Bild
function dschLeafWipe() {
  const rnd = filmRandom(620);
  const colors = ['#0f3320', '#14432a', '#1d5a34', '#0b2918', '#2f7a44'];
  let leaves = '';
  for (let i = 0; i < 170; i++) {
    const edge = i % 3 ? 0 : 1; // jedes dritte Blatt an einer Kante der dichten Mitte, damit sie ausgefranst ist
    const x = edge ? (rnd() > 0.5 ? 480 : 2600) + rnd() * 280 : 300 + rnd() * 2800;
    const y = -150 + rnd() * 1200;
    const s = 180 + rnd() * 220;
    const a = (rnd() * 360).toFixed(0);
    leaves += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${a})"><path d="M0 0Q${s * 0.5} ${-s * 0.36} ${s} 0Q${s * 0.5} ${s * 0.36} 0 0Z" fill="${colors[i % colors.length]}"/><path d="M4 0H${s * 0.92}" stroke="rgba(255,255,255,0.12)" stroke-width="3"/></g>`;
  }
  return `<div class="film-world dsch-wipe is-leaves"><div class="dsch-wipe-move"><span class="dsch-wipe-core"></span><svg width="3400" height="900" viewBox="0 0 3400 900">${leaves}</svg></div></div>`;
}

/* ---------- Racks und Ketten ---------- */

// Kopie eines echten Racks für den Film
function cloneJungleRack(el) {
  const rack = el.cloneNode(true);
  rack.removeAttribute('id');
  rack.hidden = false;
  rack.querySelectorAll('.rack-main-tag, .garage-gain, .rack-zoom').forEach((node) => node.remove());
  rack.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  rack.style.width = `${DSCH_RACK_W}px`;
  rack.style.setProperty('--rack-k', ((DSCH_RACK_W * 0.936) / RACKY_DESIGN_W).toFixed(5));
  return rack;
}

// Die echten Racks des Spielers (mindestens eins)
function getJungleRackEls() {
  const racks = ['#rack', '#rack2', '#rack3'].map((id) => garageEl.querySelector(id)).filter((el) => el && !el.hidden);
  return racks.length ? racks : [rackEl];
}

// Am Boden: die Racks stehen angekettet übereinander (Ketten liegen schlaff dazwischen)
function buildJungleTower() {
  const tower = document.createElement('div');
  tower.className = 'dsch-tower';
  getJungleRackEls().forEach((el) => tower.append(cloneJungleRack(el)));
  return tower;
}

// Seil, zwei Ketten zum obersten Rack, darunter die Racks an Ketten.
// Nullpunkt = Haken am Rumpf. Jedes Rack steckt in einem .dsch-link, den
// dschFly verschiebt (Ketten straff oder schlaff) und leicht mitdreht. Die Katze (falls
// dabei) sitzt oben auf dem obersten Rack.
function buildJungleSling(cat) {
  const sling = document.createElement('div');
  sling.className = 'dsch-sling';
  const half = DSCH_RACK_W / 2 - 16;
  sling.innerHTML = `<span class="dsch-cable" style="height:${DSCH_CABLE}px"></span>
    <svg class="dsch-rig" style="left:${-half - 10}px;top:${DSCH_CABLE - 8}px" width="${2 * half + 20}" height="${DSCH_RIG + 12}" viewBox="${-half - 10} ${DSCH_CABLE - 8} ${2 * half + 20} ${DSCH_RIG + 12}">
      <path class="dsch-rig-chain" d="M0 ${DSCH_CABLE}L${-half} ${DSCH_CABLE + DSCH_RIG}M0 ${DSCH_CABLE}L${half} ${DSCH_CABLE + DSCH_RIG}"/>
      <path class="dsch-rig-links" d="M0 ${DSCH_CABLE}L${-half} ${DSCH_CABLE + DSCH_RIG}M0 ${DSCH_CABLE}L${half} ${DSCH_CABLE + DSCH_RIG}"/>
      <circle cy="${DSCH_CABLE}" r="6" fill="none" stroke="#c9d2db" stroke-width="3"/></svg>
    <div class="dsch-hook" style="transform:translateY(${DSCH_HOOK_HANG}px)">${DSCH_HOOK}</div>
    <div class="dsch-slung"></div>`;
  const slung = sling.querySelector('.dsch-slung');
  const links = getJungleRackEls().map((el, i) => {
    const link = document.createElement('div');
    link.className = 'dsch-link';
    if (i) link.innerHTML = '<span class="dsch-chain is-l"></span><span class="dsch-chain is-r"></span>';
    link.append(cloneJungleRack(el));
    if (cat && !i) link.append(cat);
    return link;
  });
  // Unten zuerst ins DOM: So liegt jedes Rack über der Kette des nächsten (schlaffe Kette verschwindet dahinter)
  [...links].reverse().forEach((link) => slung.append(link));
  return { sling, links };
}

// Höhe des Rotorkopfs, wenn die Racks übereinander auf groundY stehen (Ketten schlaff)
const getJungleHover = (stackH, groundY) => groundY - DSCH_BELLY - DSCH_CABLE - DSCH_RIG - stackH;

/* ---------- Flugbahn ----------
 * keys: Wegpunkte { t (ms ab at), x, y } mit hold: true (steht still) oder
 * v: [vx, vy] (px/ms, feste Richtung). Dazwischen eine weiche Kurve.
 * Neigung: Bug nach unten beim Vorwärtsfliegen, nach oben beim Bremsen.
 * Die Kette mit den Racks ist ein gedämpftes Pendel am Haken; solange ein
 * Rack am Boden steht (hoverRef, Abstand kleiner als die Ketten), hängt sie
 * senkrecht. Gibt Zeitpunkte zurück, an denen Racks abheben oder aufsetzen. */
function dschFly(heli, keys, at, o = {}) {
  const { pitch0 = 0, drag = 0, bob = 0, hoverRef = null, links = [], rackH = 100, kicks = [], damp = 0.6 } = o;
  const full = Math.max(0, links.length - 1) * DSCH_CHAIN; // so weit über dem Stapel hängt alles frei
  const len = DSCH_CABLE + DSCH_RIG + (links.length * rackH + full) / 2;
  const tan = keys.map((k, i) => {
    if (k.v) return k.v;
    if (k.hold) return [0, 0];
    const a = keys[Math.max(0, i - 1)];
    const b = keys[Math.min(keys.length - 1, i + 1)];
    const span = b.t - a.t || 1;
    return [(b.x - a.x) / span, (b.y - a.y) / span];
  });
  const path = (t) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i += 1;
    const a = keys[i];
    const b = keys[i + 1];
    const h = b.t - a.t;
    const s = Math.min(1, Math.max(0, (t - a.t) / h));
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1;
    const h10 = s ** 3 - 2 * s ** 2 + s;
    const h01 = -2 * s ** 3 + 3 * s ** 2;
    const h11 = s ** 3 - s ** 2;
    return [0, 1].map((d) => h00 * [a.x, a.y][d] + h10 * h * tan[i][d] + h01 * [b.x, b.y][d] + h11 * h * tan[i + 1][d]);
  };
  const T = keys[keys.length - 1].t;
  const dt = 1000 / 60;
  const steps = Math.ceil(T / dt);
  const pts = [];
  for (let k = 0; k <= steps; k++) {
    const t = Math.min(T, k * dt);
    const [x, y] = path(t);
    pts.push({ t, x, y: y + (bob ? bob * Math.sin((t / 2300) * Math.PI * 2) : 0) });
  }
  const s = dt / 1000;
  const vel = (k, d) => (pts[Math.min(steps, k + 1)][d] - pts[Math.max(0, k - 1)][d]) / ((Math.min(steps, k + 1) - Math.max(0, k - 1)) * s);
  let ax = 0;
  let ay = 0;
  let pitch = pitch0;
  let theta = 0;
  let omega = 0;
  let lastD = Infinity;
  const frames = { heli: [], sling: [], links: links.map(() => []) };
  const samples = [];
  const downs = [];
  const ups = [];
  const smooth = (tau) => 1 - Math.exp(-s / tau);
  pts.forEach((p, k) => {
    const vx = vel(k, 'x');
    const rawAx = k ? (vx - vel(k - 1, 'x')) / s : 0;
    const rawAy = k ? (vel(k, 'y') - vel(k - 1, 'y')) / s : 0;
    ax += (rawAx - ax) * smooth(0.12);
    ay += (rawAy - ay) * smooth(0.12);
    pitch += (Math.min(15, Math.max(-14, pitch0 + 0.01 * vx + 0.005 * ax)) - pitch) * smooth(0.3);
    const d = hoverRef === null ? Infinity : Math.max(0, hoverRef - p.y); // Höhe über dem Stapel
    for (let j = links.length - 1; j >= 0; j--) { // Rack j setzt auf / hebt ab, wenn d über j Ketten geht
      const th = j * DSCH_CHAIN + 0.5;
      if (lastD > th && d <= th) downs.push({ t: p.t, rack: j });
      if (lastD <= th && d > th && k) ups.push({ t: p.t, rack: j });
    }
    lastD = d;
    kicks.forEach((kick) => { if (p.t >= kick.t && p.t - s * 1000 < kick.t) omega += kick.w; });
    if (d < full + 0.5) {
      theta = 0;
      omega = 0;
    } else {
      omega += (-((DSCH_G - ay) * Math.sin(theta) - (ax + drag) * Math.cos(theta)) / len - damp * omega) * s;
      theta += omega * s;
    }
    if (k % 2 && k !== steps) return; // 30 Bilder pro Sekunde reichen
    const offset = p.t / T;
    const deg = (theta * 180) / Math.PI;
    samples.push({ t: p.t, x: p.x, y: p.y, deg, pitch });
    frames.heli.push({ offset, transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(${pitch.toFixed(2)}deg)` });
    frames.sling.push({ offset, transform: `rotate(${(deg - pitch).toFixed(2)}deg)` });
    links.forEach((link, i) => {
      const local = DSCH_CABLE + DSCH_RIG + i * rackH + Math.min(d, i * DSCH_CHAIN);
      const bend = d >= full ? Math.min(9, Math.max(-9, -omega * 57.3 * 0.18 * i)) : 0; // untere Racks hängen nach
      frames.links[i].push({ offset, transform: `translateY(${local.toFixed(1)}px) rotate(${bend.toFixed(2)}deg)` });
    });
  });
  filmAnim(heli, frames.heli, at, T, 'linear');
  const sling = heli.querySelector('.dsch-sling');
  if (sling) filmAnim(sling, frames.sling, at, T, 'linear');
  links.forEach((link, i) => filmAnim(link, frames.links[i], at, T, 'linear'));
  const step = T / (samples.length - 1);
  return { at: (t) => samples[Math.min(samples.length - 1, Math.max(0, Math.round(t / step)))], downs, ups };
}

// Einer der Jungs läuft von x nach x2 (Beine und Arme schwingen, solange .is-walking)
function walkGoon(goon, from, to, start, dur) {
  const stand = (gx) => ({ transform: `translate(${gx - 35}px, ${DSCH_STREET - 190}px)` });
  goon.style.transform = stand(from).transform;
  filmAnim(goon, [stand(from), stand(to)], start, dur, 'linear');
  filmAt(start, () => goon.classList.add('is-walking'));
  filmAt(start + dur, () => goon.classList.remove('is-walking'));
}

// Wo die Katze oben auf dem obersten Rack gerade ist (für die Kamera); s = Punkt aus dschFly
function dschCatSpot(s) {
  const p = (s.pitch * Math.PI) / 180;
  const d = (s.deg * Math.PI) / 180;
  const hookX = s.x - Math.sin(p) * DSCH_BELLY;
  const hookY = s.y + Math.cos(p) * DSCH_BELLY;
  const r = DSCH_CABLE + DSCH_RIG;
  return [hookX - Math.sin(d) * r + 8, hookY + Math.cos(d) * r - 16];
}

// Text erscheint, steht, verschwindet
const dschShow = (node, at, dur, rise = 14) => filmAnim(node, [
  { opacity: 0, transform: `translateY(${rise}px)`, easing: FILM_OUT }, { opacity: 1, transform: 'none', offset: 0.18 },
  { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: `translateY(${-rise}px)` },
], at, dur, 'linear');

/* ---------- Ablauf ---------- */
function playJungleFilm(hooks) {
  const cover = openFilm('Umzug in den Dschungel', hooks);
  const { el } = film;
  el.classList.add('is-jungle');
  if (reduceMotion.matches) {
    playFilmTitleCard(cover, ...JUNGLE_TITLE);
    return;
  }
  el.innerHTML = `
    <div class="film-scene" data-scene="street"><div class="film-fill keller-night film-hide"></div>
      <div class="film-world dsch-street film-hide"><div class="dsch-cam">
        <div class="dsch-city">${cellarTower()}<div class="dsch-pave">${CELLAR_PAVEMENT}</div></div>
        <div class="dsch-neighbors"></div>
        <div class="dsch-lamp">${DSCH_LAMP}</div><div class="dsch-ground-racks"></div>
        <div class="dsch-goon is-a">${DSCH_GOON}</div><div class="dsch-goon is-b">${DSCH_GOON}</div>
        <span class="dsch-glasses"></span><div class="dsch-dust"></div>
        <div class="dsch-heli"><span class="dsch-beam film-hide"></span>${dschHeli(0)}</div></div></div>
      <div class="film-stage"><p class="film-line dsch-line film-hide" data-line="time">03:00 Uhr<b>Die Nachbarn schlafen.</b></p>
        <p class="dsch-caption film-hide" data-line="seen">Die Nachbarn haben nichts gesehen.</p>
        <p class="film-prompt is-down film-hide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l7-7 7 7M5 19l7-7 7 7"/></svg>Häng die Racks ein</p></div></div>
    <div class="film-scene is-off" data-scene="flight"><div class="film-fill dsch-sky-night"></div><div class="film-fill dsch-sky-dawn film-hide"></div>
      <div class="film-world"><div class="dsch-cam"><svg class="dsch-stars" width="1600" height="560" viewBox="0 0 1600 560"></svg><span class="dsch-moon"></span>
        <div class="dsch-sea"><span class="dsch-glint"></span></div>
        <div class="dsch-far-city">${filmSkyline(2600, 40, 150, '#1a2346', '', 3, 1300)}</div>
        <div class="dsch-near-city">${filmSkyline(3800, 90, 300, '#0b1022', '#ffd689', 7, 2600)}<span class="dsch-road"></span></div>
        <div class="dsch-police"><span class="dsch-police-glow"></span>${DSCH_POLICE}</div>
        <div class="dsch-heli">${dschHeli(1)}</div><div class="dsch-radio-box">
          <p class="dsch-radio film-hide" data-radio="1"><span>Funk · Pilot</span>Wir fliegen tief.<br>Radar sieht uns nicht.</p>
          <p class="dsch-radio film-hide" data-radio="2"><span>Funk · Pilot</span>Polizei. Licht aus.<br>Keiner atmet.</p>
          <p class="dsch-radio is-near film-hide" data-radio="3"><span>Funk · Pilot</span>Die Katze schläft.<br>Wie macht sie das?</p></div></div></div></div>
    <div class="film-scene is-off" data-scene="jungle"><div class="film-fill dsch-sky-dawn"></div>
      <div class="film-world"><div class="dsch-cam"><span class="film-sun dsch-sun is-up"></span><span class="dsch-mist"></span>
        <div class="dsch-canopy is-far">${dschCanopy(2400, 360, '#1c4a3c', '#4b8f6a', 21, 54)}</div>
        <div class="dsch-canopy is-mid">${dschCanopy(3400, 320, '#1a5a35', '#55a35f', 33, 64)}</div>
        <div class="dsch-depth"><div class="dsch-heli">${dschHeli(2)}</div></div>
        <div class="dsch-canopy is-near">${dschCanopy(4200, 300, '#0f3320', '#2f7a44', 45, 80)}<div class="dsch-tree">${DSCH_TREE}</div></div>
        <div class="dsch-leaves"></div><p class="dsch-bonk is-knirsch film-hide">Knirsch.</p>
        <div class="dsch-parrot is-flying is-wild">${DSCH_PARROT}</div></div></div></div>
    <div class="film-scene is-off" data-scene="land"><div class="film-fill dsch-sky-day"></div>
      <div class="film-world dsch-landing"><div class="dsch-cam"><div class="dsch-canopy is-back">${dschCanopy(1800, 520, '#1d4d36', '#4f9a68', 57, 70)}</div>
        <div class="dsch-hall">${dschHallFront()}</div><div class="dsch-ground-racks is-hall film-hide"></div>
        <div class="dsch-heli"><span class="dsch-downwash"></span>${dschHeli(3)}</div>
        <div class="dsch-dust is-hall"></div><p class="dsch-bonk is-rumms film-hide">Rumms.</p>
        <div class="dsch-parrot is-flying is-home">${DSCH_PARROT}<p class="dsch-squawk film-hide">BYTERO!</p><p class="dsch-squawk is-small film-hide">…bytero.</p><p class="dsch-squawk is-small film-hide">…psst.</p></div>
        <div class="dsch-side-door">${DSCH_SIDE_DOOR}</div></div></div></div>
    <div class="film-scene film-outside is-off" data-scene="hall"><div class="film-set is-inside"><div class="film-hole film-inside"></div></div>${filmTitleHtml(...JUNGLE_TITLE)}</div>
    ${dschCloudWipe()}${dschLeafWipe()}
    ${FILM_FRAME}`;
  const q = (selector) => el.querySelector(selector);
  const next = (from, to) => {
    q(`[data-scene="${from}"]`).remove();
    q(`[data-scene="${to}"]`).classList.remove('is-off');
  };
  startFilmFrame(q);
  // Racks: übereinander am Boden (Straße, Halle) und an der Kette unter jedem Hubschrauber
  const tower = buildJungleTower();
  q('.dsch-street .dsch-ground-racks').append(tower);
  q('.dsch-landing .dsch-ground-racks').append(buildJungleTower());
  const rackH = Math.max(...[...tower.children].map((rack) => rack.offsetHeight)) || 100;
  const withCat = ownsCat();
  const loads = {};
  el.querySelectorAll('.film-scene[data-scene]').forEach((scene) => {
    const heli = scene.querySelector('.dsch-heli');
    if (!heli) return;
    const cat = withCat ? dschCat() : null;
    if (cat) cat.style.transform = `translate(${DSCH_RACK_W / 2 + 8}px, 0)`;
    const { sling, links } = buildJungleSling(cat);
    heli.append(sling);
    loads[scene.dataset.scene] = { heli, links, rackH, cat, cam: scene.querySelector('.dsch-cam'), world: scene.querySelector('.film-world') };
  });
  // Katze auf der Straße und vor der Halle (auf dem Boden, nicht am Haken)
  if (withCat) {
    loads.street.walker = dschCat();
    q('.dsch-street .dsch-ground-racks').before(loads.street.walker);
    loads.land.walker = dschCat();
    q('.dsch-landing .dsch-dust').before(loads.land.walker);
  }
  const starRnd = filmRandom(300);
  q('.dsch-stars').innerHTML = Array.from({ length: 70 }, () => `<circle cx="${(starRnd() * 1600).toFixed(0)}" cy="${(starRnd() * 520).toFixed(0)}" r="${(0.6 + starRnd() * 1.4).toFixed(1)}" fill="#fff" opacity="${(0.3 + starRnd() * 0.6).toFixed(2)}"/>`).join('');
  playJungleStreet(q, loads.street);
  filmAt(1500, cover);
  filmAt(DSCH_T.flight, () => next('street', 'flight'));
  playJungleFlight(q, loads.flight);
  playJungleClouds(q);
  filmAt(DSCH_T.jungle, () => next('flight', 'jungle'));
  playJungleCanopy(q, loads.jungle);
  playJungleLeaves(q);
  filmAt(DSCH_T.land, () => next('jungle', 'land'));
  playJungleLanding(q, loads.land);
  filmAt(DSCH_T.title, () => {
    next('land', 'hall');
    playJungleArrival(q);
  });
  playJungleSounds(withCat);
}

/* ---------- 1. Straße: Sonnenbrille, Katze, Nachbar, Abheben ---------- */
function playJungleStreet(q, load) {
  const { heli, links, rackH, cat, cam, world, walker } = load;
  const x = 800;
  const n = links.length;
  const full = (n - 1) * DSCH_CHAIN;
  const top = DSCH_STREET - n * rackH; // Oberkante der Racks am Boden
  const hover = getJungleHover(n * rackH, DSCH_STREET);
  const hookY = hover + DSCH_BELLY; // Seilanfang unter dem Rumpf (beim Schweben)
  ['.keller-night', '.dsch-street'].forEach((name) => filmFade(q(name), 0, 1, 0, 900, 'ease-in-out'));
  const tower = q('.dsch-street .dsch-ground-racks');
  tower.style.transform = `translate(${x}px, ${top}px)`;
  // Kamera: ganz nah an der Sonnenbrille, zurück aufs ganze Bild (Lichter-Domino), nah an Haken und Racks
  // (dort hält der Film an), nach dem Einhängen zurück, die Lichter gehen aus, beim Abheben nach oben
  const goonX = 640;
  const glassY = DSCH_STREET - 190 + 26;
  const askY = hookY + (DSCH_HOOK_REST + DSCH_HOOK_HANG + DSCH_HOOK_SLACK + 30) / 2;
  dschCam(cam, [
    [0, goonX + 4, glassY + 6, 3.6], [1300, goonX + 4, glassY + 6, 3.3, 'cubic-bezier(0.6, 0, 0.25, 1)'],
    [3600, 800, 420, 1], [5700, 800, 420, 1], [DSCH_HOOK_AT - 50, x, askY, 1.7, FILM_EASE],
    [DSCH_HOOK_AT + 600, x, askY, 1.7], [7400, 800, 410, 1.02, FILM_EASE], [8800, 800, 400, 1.02],
    [9300, 840, 290, 1.06, 'ease-in'], [9750, 980, 120, 1.02, 'ease-in'], [DSCH_T.flight, 1500, 40, 1],
  ], 0);
  dschBlur(world, DSCH_T.flight - 320, true);
  // Glanz auf der Sonnenbrille
  const glasses = q('.dsch-glasses');
  glasses.style.transform = `translate(${goonX - 35 + 25}px, ${glassY - 2}px)`;
  filmAnim(glasses, [{ opacity: 0, scale: '0.2', rotate: '0deg' }, { opacity: 1, scale: '1.2', rotate: '70deg', offset: 0.4 }, { opacity: 0, scale: '0.3', rotate: '140deg' }], 450, 700, 'ease-out');
  // Die Jungs: einer steht schon da, der andere kommt von rechts
  const goonA = q('.dsch-goon.is-a');
  const goonB = q('.dsch-goon.is-b');
  goonA.style.transform = `translate(${goonX - 35}px, ${DSCH_STREET - 190}px)`;
  walkGoon(goonB, 1720, 1100, 1500, 2600);
  dschShow(q('[data-line="time"]'), 500, 2900, 18);
  // Hubschrauber: von links rein, abbremsen, schweben (der Film wartet aufs Einhängen),
  // Racks eins nach dem anderen anheben, ab nach rechts oben
  const at = 3200;
  const lift = 4300; // ab at: Racks heben an
  const fly = dschFly(heli, [
    { t: 0, x: -560, y: hover - 300 },
    { t: 1500, x: x - 300, y: hover - 110 },
    { t: 2400, x: x - 26, y: hover - 14 },
    { t: 2800, x, y: hover, hold: true },
    { t: lift, x, y: hover, hold: true },
    { t: lift + 1000, x, y: hover - full - 30, v: [0, -0.08] },
    { t: lift + 1900, x: x + 160, y: hover - full - 250 },
    { t: lift + 3100, x: x + 1050, y: hover - 1000 },
  ], at, { hoverRef: hover, links, rackH, damp: 0.7 });
  filmFade(heli.querySelector('.dsch-beam'), 0, 1, 4500, 600);
  // Seil mit Haken kommt herunter; die Ketten liegen schon oben auf den Racks (.dsch-ground-rig)
  const sling = heli.querySelector('.dsch-sling');
  const cable = sling.querySelector('.dsch-cable');
  const hook = sling.querySelector('.dsch-hook');
  const rig = sling.querySelector('.dsch-rig');
  const groundRig = rig.cloneNode(true);
  groundRig.classList.add('dsch-ground-rig');
  groundRig.style.transform = `translate(${x}px, ${hookY + DSCH_HOOK_SLACK}px)`;
  tower.before(groundRig);
  const down = DSCH_HOOK_REST / DSCH_CABLE;
  const cableIn = filmAnim(cable, [{ transform: 'scaleY(0)' }, { transform: `scaleY(${down})` }], 5900, 500, 'ease-out', { fill: 'both' });
  const hookIn = filmAnim(hook, [{ transform: 'translateY(0)' }, { transform: `translateY(${DSCH_HOOK_REST}px)` }], 5900, 500, 'ease-out', { fill: 'both' });
  dschSteps(hook, 'opacity', 0, [[5900, 1]]);
  dschSteps(rig, 'opacity', 0, [[DSCH_HOOK_AT + 20, 1]]);
  dschSteps(groundRig, 'opacity', 1, [[DSCH_HOOK_AT + 20, 0]]);
  const hookAt = at + lift - 60; // ab hier hängen die Racks am Hubschrauber
  dschSteps(sling.querySelector('.dsch-slung'), 'opacity', 0, [[hookAt, 1]]);
  dschSteps(tower, 'opacity', 1, [[hookAt, 0]]);
  filmAt(DSCH_HOOK_AT, () => {
    pauseFilm();
    askForHook(q, { cable, hook, rig, cableIn, hookIn }, resumeFilm);
  });
  // Lichter-Domino: Im Bürohaus geht ein Fenster nach dem anderen an, manche mit Handy und Blitz.
  // Nach dem Abheben alle gleichzeitig aus, eins zu spät.
  const box = q('.dsch-neighbors');
  DSCH_WINDOWS.forEach(([wx, wy, phone, on], i) => {
    const win = document.createElement('div');
    win.className = 'dsch-neighbor';
    win.innerHTML = `<span class="dsch-nb-glow"></span>${phone ? DSCH_NEIGHBOR_PHONE : DSCH_NEIGHBOR}`;
    win.style.transform = `translate(${wx}px, ${wy}px)`;
    box.append(win);
    const off = i === DSCH_LATE ? DSCH_LATE_OUT : DSCH_LIGHTS_OUT;
    dschSteps(win, 'opacity', 0, [[on, 1], [off, 0]]);
    filmTone(on, 'filmSwitch');
    const man = win.querySelector('.dsch-nb-man');
    filmAnim(man, [{ transform: 'translateY(30px)' }, { transform: 'none' }], on + 120, 350, 'ease-out');
    filmAnim(man, [{ transform: 'none' }, { transform: 'translate(2px, 1px) rotate(-6deg)' }, { transform: 'translate(-2px, 0) rotate(5deg)' }, { transform: 'none' }], on + 600 + (i % 3) * 150, 600, 'ease-in-out');
    if (phone) filmAnim(win.querySelector('.dsch-nb-flash'), [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0 }], on + 700 + i * 60, 260, 'ease-out', { fill: 'both' });
    if (i === DSCH_LATE) filmAnim(man, [{ transform: 'none' }, { transform: 'translateY(4px) rotate(8deg)' }], DSCH_LIGHTS_OUT + 80, 200, 'ease-out');
  });
  filmTone(DSCH_LIGHTS_OUT, 'filmSwitch');
  filmTone(DSCH_LATE_OUT, 'filmSwitch');
  dschShow(q('[data-line="seen"]'), DSCH_LATE_OUT + 250, DSCH_T.flight - DSCH_LATE_OUT + 200, 8);
  // Katze: sitzt auf dem Schild, springt auf die Racks, hängt dann mit am Haken
  if (cat) {
    const seat = [x + 8, top];
    walker.style.transform = `translate(${DSCH_SIGN[0]}px, ${DSCH_SIGN[1]}px)`;
    dschCatPoses(walker, 'sit', [[3550, 'crouch'], [3850, 'run'], [4350, 'crouch'], [4550, 'sit'], [5950, 'lookUp']]);
    dschSteps(walker.querySelector('.dsch-cat-flip'), 'transform', 'none', [[3500, 'scaleX(-1)'], [4600, 'none']]);
    dschCatJump(walker, DSCH_SIGN, seat, 3850, 520, 70);
    dschSteps(walker, 'opacity', 1, [[hookAt, 0]]);
    dschCatPoses(cat, 'lookUp', [[hookAt + 900, 'sit']]);
  }
  fly.ups.forEach((up) => filmTone(at + up.t, 'filmChain', 1 - up.rack * 0.15)); // jedes Rack hebt mit Kettenrasseln ab
  // Abwind: Staub fliegt vom Gehweg weg, die Jungs wanken, einer winkt den Racks hinterher
  const dust = q('.dsch-street .dsch-dust');
  for (let i = 0; i < 18; i++) {
    const rnd = filmRandom(90 + i);
    const dot = document.createElement('i');
    dust.append(dot);
    const dir = i % 2 ? 1 : -1;
    const sx = x + dir * (60 + rnd() * 200);
    filmAnim(dot, [{ opacity: 0, transform: `translate(${sx}px, ${DSCH_STREET - 6}px)` }, { opacity: 0.8, offset: 0.2 }, { opacity: 0, transform: `translate(${sx + dir * (220 + rnd() * 260)}px, ${DSCH_STREET - 40 - rnd() * 120}px)` }], 5600 + rnd() * 3200, 1100, 'ease-out');
  }
  [goonA, goonB].forEach((goon) => filmAnim(goon.firstElementChild, [{ rotate: '0deg' }, { rotate: '-3deg' }, { rotate: '2deg' }, { rotate: '0deg' }], 5800, 500, 'ease-in-out', { iterations: 5 }));
  filmAt(at + lift + 900, () => goonA.classList.add('is-waving'));
}

/* ---------- Haken einhängen (der Film steht still) ----------
 * Der Spieler zieht den Haken nach unten bis an den Ring der Ketten (oben auf
 * den Racks): er schnappt ein, Seil und Ketten straffen sich, der Film läuft
 * weiter. Zu früh losgelassen, schwingt er zurück. Enter/Leertaste oder
 * DSCH_HOOK_WAIT ohne Eingabe: er hängt sich von allein ein. Solange der Film
 * steht, brummt der Rotor weiter. */
function askForHook(q, parts, onDone) {
  const { cable, hook, rig, cableIn, hookIn } = parts;
  const prompt = q('.film-prompt.is-down');
  const reach = DSCH_HOOK_HANG + DSCH_HOOK_SLACK; // Seillänge, bei der der Haken den Ring fasst
  // Die geplanten Bewegungen geben Seil und Haken frei, ab jetzt setzt sie die Maus
  [cableIn, hookIn].forEach((anim) => anim.cancel());
  film.anims = film.anims.filter((anim) => anim !== cableIn && anim !== hookIn);
  const view = { len: DSCH_HOOK_REST, startY: 0, from: 0, held: false, moved: 0, done: false, raf: 0, px: 1 };
  const set = (len) => {
    view.len = len;
    cable.style.transform = `scaleY(${(len / DSCH_CABLE).toFixed(4)})`;
    hook.style.transform = `translateY(${len.toFixed(1)}px)`;
  };
  // Bildschirm-Pixel pro Bühnen-Pixel (Kamera-Zoom und Fenstergröße stecken darin)
  const measure = () => {
    const r = cable.getBoundingClientRect();
    view.px = Math.max(0.2, r.height / Math.max(1, view.len));
  };
  const slide = (to, ms, done) => {
    cancelAnimationFrame(view.raf);
    const from = view.len;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = done ? t * t : 1 - (1 - t) * (1 - t);
      set(from + (to - from) * e);
      if (t < 1) view.raf = requestAnimationFrame(step);
      else if (done) done();
    };
    view.raf = requestAnimationFrame(step);
  };
  film.loop = setInterval(() => playSound('filmRotor', 1), 900);
  const wait = () => {
    clearTimeout(film.doorTimer);
    film.doorTimer = setTimeout(() => catchRing(true), DSCH_HOOK_WAIT);
  };
  const stopAsking = () => {
    view.done = true;
    clearTimeout(film.doorTimer);
    clearInterval(film.loop);
    film.openDoor = null;
    film.el.classList.remove('is-asking', 'is-hooking');
    film.el.removeEventListener('pointerdown', grab);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    prompt.getAnimations().forEach((anim) => anim.cancel());
    prompt.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
  };
  // Eingehängt: Klonk, Ring und Haken gehen zusammen hoch, die Ketten straffen sich
  const snap = () => {
    playSound('filmHook');
    playSound('filmChain', 0.5);
    const lift = 380;
    // Die Ketten am Seil übernehmen (der Film tauscht sie gleich nach dem Weiterlaufen aus)
    rig.animate([{ transform: `translateY(${DSCH_HOOK_SLACK}px)` }, { transform: 'none' }], { duration: lift, easing: FILM_OUT, fill: 'backwards' });
    slide(DSCH_HOOK_HANG, lift);
    onDone();
  };
  const catchRing = (auto) => {
    if (view.done) return;
    stopAsking();
    if (auto) slide(reach, 650, snap);
    else snap();
  };
  const grab = (event) => {
    if (view.done || event.button > 0) return;
    event.preventDefault();
    cancelAnimationFrame(view.raf);
    measure();
    Object.assign(view, { held: true, startY: event.clientY, from: view.len, moved: 0 });
    film.el.classList.add('is-hooking');
    clearTimeout(film.doorTimer);
  };
  const move = (event) => {
    if (!view.held || view.done) return;
    const dy = (event.clientY - view.startY) / view.px;
    view.moved = Math.max(view.moved, Math.abs(dy));
    set(Math.min(reach, Math.max(DSCH_HOOK_REST * 0.5, view.from + dy)));
    if (view.len >= reach - 3) catchRing(false);
  };
  const release = () => {
    if (!view.held || view.done) return;
    view.held = false;
    film.el.classList.remove('is-hooking');
    if (view.len >= reach - 12) {
      catchRing(true); // fast da: rutscht hinein
      return;
    }
    slide(DSCH_HOOK_REST, 520); // schwingt zurück
    wait();
  };
  film.el.addEventListener('pointerdown', grab);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  set(DSCH_HOOK_REST);
  prompt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 250, fill: 'both' });
  film.openDoor = () => catchRing(true);
  film.el.classList.add('is-asking');
  wait();
}

/* ---------- 2. Flug: Stadt, Polizei, schlafende Katze ---------- */
function playJungleFlight(q, load) {
  const { heli, links, rackH, cat, cam, world } = load;
  const t0 = DSCH_T.flight;
  const dur = DSCH_T.jungle - t0;
  const scene = q('[data-scene="flight"]');
  const fly = dschFly(heli, [
    { t: 0, x: -640, y: 250 },
    { t: 1800, x: 520, y: 210 },
    { t: 4200, x: 640, y: 190 },
    { t: 6500, x: 700, y: 175 },
    { t: 10000, x: 660, y: 195 },
    { t: dur, x: 760, y: 180 },
  ], t0, { pitch0: 7, drag: 320, bob: 3, links, rackH, damp: 0.35 });
  // Kamera: kommt aus dem Reißschwenk, steht ruhig, solange gefunkt wird und die Polizei vorbeifährt,
  // fährt über dem Meer an die Katze heran und bleibt dort, bis sie fertig gegähnt hat
  const catA = dschCatSpot(fly.at(7600));
  const catB = dschCatSpot(fly.at(11000));
  const keys = [[0, 250, 450, 1], [380, 800, 450, 1, 'ease-out'], [1500, 800, 470, 1.04], [6600, 800, 470, 1.04]];
  if (cat) keys.push([7600, catA[0], catA[1] + 26, 2.3, FILM_EASE], [11000, catB[0], catB[1] + 26, 2.3, 'linear'], [11700, 800, 520, 1.12, 'ease-in'], [dur, 800, 560, 1.15, 'ease-in']);
  else keys.push([8500, 800, 450, 1.08], [dur, 800, 560, 1.15, 'ease-in']);
  dschCam(cam, keys, t0);
  dschBlur(world, t0, false);
  filmAnim(scene.querySelector('.dsch-near-city'), [{ transform: 'translateX(-200px)' }, { transform: 'translateX(-3800px)' }], t0, dur * 0.7, 'linear');
  filmAnim(scene.querySelector('.dsch-far-city'), [{ transform: 'translateX(0)' }, { transform: 'translateX(-2400px)' }], t0, dur * 0.85, 'linear');
  filmFade(scene.querySelector('.dsch-sky-dawn'), 0, 1, t0 + dur * 0.55, dur * 0.45, 'ease-in');
  filmFade(scene.querySelector('.dsch-stars'), 1, 0, t0 + dur * 0.5, dur * 0.4);
  filmFade(scene.querySelector('.dsch-moon'), 1, 0, t0 + dur * 0.55, dur * 0.4);
  filmFade(scene.querySelector('.dsch-glint'), 1, 0, t0 + dur * 0.55, dur * 0.4);
  // Streifenwagen fährt unten durch; der Pilot macht die Lichter aus, bis er weg ist
  const police = scene.querySelector('.dsch-police');
  filmAnim(police, [{ transform: 'translate(-260px, 718px)' }, { transform: 'translate(1760px, 718px)' }], t0 + 3900, 3000, 'linear');
  dschSteps(heli.querySelector('.dsch-lights'), 'opacity', 1, [[t0 + 4500, 0], [t0 + 6900, 1]]);
  // Funk: Sprechblase am Cockpit, immer nur eine, davor knackt es. Sie fliegt mit, kippt aber nicht mit.
  const radioBox = scene.querySelector('.dsch-radio-box');
  filmAnim(radioBox, Array.from({ length: 61 }, (_, i) => {
    const s = fly.at((dur * i) / 60);
    return { transform: `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)` };
  }), t0, dur, 'linear');
  [[1, 1700, 2300], [2, 4300, 2500], [3, 7900, 2500]].forEach(([k, at, len]) => {
    if (k === 3 && !cat) return;
    dschShow(radioBox.querySelector(`[data-radio="${k}"]`), t0 + at, len, 10);
    filmTone(t0 + at - 120, 'filmRadio');
  });
  // Katze: schläft (atmet), streckt sich langsam und gähnt, schläft weiter
  if (cat) {
    dschCatPoses(cat, 'loaf', [[t0 + 9500, 'stretch'], [t0 + 10900, 'loaf']]);
    filmAnim(cat.querySelector('.dsch-cat-body'), [{ scale: '1' }, { scale: '1.03 0.96' }, { scale: '1' }], t0 + 7300, 1100, 'ease-in-out', { iterations: 2 });
    dschSteps(cat.querySelector('.dsch-zzz'), 'opacity', 1, [[t0 + 9400, 0], [t0 + 11100, 1]]);
    dschShow(cat.querySelector('.dsch-cat-say'), t0 + 9650, 1300, 4);
  }
}

// Durch die Wolken nach unten: Nacht oben, Morgen unten; hinter den Wolken wechselt die Szene
function playJungleClouds(q) {
  const move = q('.dsch-wipe.is-clouds .dsch-wipe-move');
  const at = DSCH_T.jungle - 1250;
  filmAnim(move, [
    { transform: 'translateY(900px)', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
    { transform: 'translateY(-500px)', offset: 0.37, easing: 'linear' },
    { transform: 'translateY(-600px)', opacity: 1, offset: 0.55, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)' },
    { transform: 'translateY(-2100px)', opacity: 0 },
  ], at, 2400, 'linear');
}

/* ---------- 3. Über dem Dschungel: aus der Ferne heran, Baum, Papagei ---------- */
function playJungleCanopy(q, load) {
  const { cat, cam } = load;
  const t0 = DSCH_T.jungle;
  const dur = DSCH_T.land - t0;
  const scene = q('[data-scene="jungle"]');
  const hitAt = 2300; // ms in der Szene: unterstes Rack streift den Baum
  const n = load.links.length;
  const drop = DSCH_BELLY + DSCH_CABLE + DSCH_RIG + n * load.rackH + (n - 1) * DSCH_CHAIN; // Rotorkopf bis Unterkante
  const hx = 640;
  const hy = 700 - drop; // Unterkante streift die Kronen
  const fly = dschFly(load.heli, [
    { t: 0, x: hx - 300, y: hy - 30 },
    { t: 2000, x: hx - 20, y: hy },
    { t: 2600, x: hx + 20, y: hy - 4 },
    { t: 4100, x: hx + 90, y: hy - 12 },
    { t: dur, x: hx + 460, y: hy + 20 },
  ], t0, { pitch0: 6, drag: 300, bob: 3, links: load.links, rackH: load.rackH, damp: 0.5, kicks: [{ t: hitAt, w: 1.4 }] });
  // Aus der Ferne: klein über dem Horizont, wird größer, bis er vorne ist
  const ox = hx - 300;
  const oy = hy - 30 + drop * 0.55;
  const depth = (s) => `translate(${ox}px, ${oy}px) scale(${s}) translate(${-ox}px, ${-oy}px)`;
  filmAnim(scene.querySelector('.dsch-depth'), [{ transform: depth(0.42) }, { transform: depth(1) }], t0, 2000, 'cubic-bezier(0.3, 0, 0.5, 1)');
  dschCam(cam, [[0, 760, 470, 1.12], [2200, 740, 480, 1.06], [dur, 860, 450, 1, 'ease-in-out']], t0);
  const hit = fly.at(hitAt);
  const hitX = hit.x;
  const rackBottom = hit.y + drop;
  // Ebenen ziehen vorbei; der große Baum steht beim Treffer genau unter den Racks
  const nearShift = 2600;
  const treeX = hitX + (nearShift * hitAt) / dur - 200; // Baum-SVG ist 400 breit, Mitte bei 200
  scene.querySelector('.dsch-tree').style.transform = `translate(${treeX.toFixed(0)}px, ${(rackBottom - 40 - 680).toFixed(0)}px)`;
  filmAnim(scene.querySelector('.dsch-canopy.is-near'), [{ transform: 'translate(0, 680px)' }, { transform: `translate(${-nearShift}px, 680px)` }], t0, dur, 'linear');
  filmAnim(scene.querySelector('.dsch-canopy.is-mid'), [{ transform: 'translate(0, 600px)' }, { transform: 'translate(-1100px, 600px)' }], t0, dur, 'linear');
  filmAnim(scene.querySelector('.dsch-canopy.is-far'), [{ transform: 'translate(0, 520px)' }, { transform: 'translate(-420px, 520px)' }], t0, dur, 'linear');
  shakeFilm(scene, t0 + hitAt, 9);
  // Katze erschrickt: hoch, Ausrufezeichen, dann rollt sie sich wieder ein
  if (cat) {
    dschCatPoses(cat, 'loaf', [[t0 + hitAt + 40, 'spook'], [t0 + hitAt + 1500, 'loaf']]);
    dschSteps(cat.querySelector('.dsch-zzz'), 'opacity', 1, [[t0 + hitAt, 0], [t0 + hitAt + 1900, 1]]);
    filmAnim(cat.querySelector('.dsch-cat-body'), [{ transform: 'none' }, { transform: 'translateY(-16px) scale(1.12)', offset: 0.3 }, { transform: 'scale(1.1)', offset: 0.55 }, { transform: 'none' }], t0 + hitAt + 40, 1300, 'ease-out');
    filmAnim(cat.querySelector('.dsch-cat-mark'), [{ opacity: 0, transform: 'translateY(8px) scale(0.4)' }, { opacity: 1, transform: 'scale(1.2)', offset: 0.15 }, { opacity: 1, transform: 'none', offset: 0.75 }, { opacity: 0, transform: 'none' }], t0 + hitAt + 60, 1200, 'ease-out');
  }
  // Blätter fliegen
  const leaves = scene.querySelector('.dsch-leaves');
  for (let i = 0; i < 26; i++) {
    const rnd = filmRandom(500 + i);
    const leaf = document.createElement('i');
    leaf.style.background = rnd() > 0.5 ? '#3f8f45' : '#6dbb5a';
    leaves.append(leaf);
    const ax = hitX + (rnd() - 0.5) * 200;
    filmAnim(leaf, [{ opacity: 1, transform: `translate(${ax.toFixed(0)}px, ${rackBottom - 20}px) rotate(0deg)` },
      { opacity: 1, transform: `translate(${(ax + (rnd() - 0.3) * 240).toFixed(0)}px, ${(rackBottom - 120 - rnd() * 160).toFixed(0)}px) rotate(${(rnd() * 360).toFixed(0)}deg)`, offset: 0.35 },
      { opacity: 0, transform: `translate(${(ax - 200 - rnd() * 300).toFixed(0)}px, ${(rackBottom + 140).toFixed(0)}px) rotate(${(rnd() * 720).toFixed(0)}deg)` }], t0 + hitAt, 1600 + rnd() * 900, 'cubic-bezier(0.2, 0.7, 0.4, 1)');
  }
  const kx = hitX + 140;
  filmAnim(scene.querySelector('.is-knirsch'), [{ opacity: 0, transform: `translate(${kx}px, ${rackBottom - 70}px) scale(0.6) rotate(-6deg)` }, { opacity: 1, transform: `translate(${kx}px, ${rackBottom - 90}px) scale(1.1) rotate(-6deg)`, offset: 0.2 }, { opacity: 1, transform: `translate(${kx}px, ${rackBottom - 100}px) scale(1) rotate(-6deg)`, offset: 0.75 }, { opacity: 0, transform: `translate(${kx}px, ${rackBottom - 120}px) scale(1) rotate(-6deg)` }], t0 + hitAt, 1500, 'ease-out');
  // Papagei schreckt aus dem Baum auf und fliegt davon
  filmAnim(scene.querySelector('.dsch-parrot'), [
    { opacity: 0, transform: `translate(${hitX}px, ${rackBottom}px) scale(0.6)` }, { opacity: 1, transform: `translate(${hitX + 120}px, ${rackBottom - 160}px) scale(1.1) rotate(-14deg)`, offset: 0.3 },
    { opacity: 1, transform: `translate(${hitX + 460}px, ${rackBottom - 420}px) scale(1.3) rotate(-8deg)`, offset: 0.7 }, { opacity: 1, transform: 'translate(1800px, -120px) scale(1.4) rotate(-6deg)' },
  ], t0 + hitAt + 150, 2600, 'ease-in');
}

// Blätter wischen von rechts nach links durchs Bild; dahinter wechselt die Szene
function playJungleLeaves(q) {
  const move = q('.dsch-wipe.is-leaves .dsch-wipe-move');
  filmAnim(move, [
    { transform: 'translateX(1600px)', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
    { transform: 'translateX(-800px)', offset: 0.4, easing: 'linear' },
    { transform: 'translateX(-1000px)', offset: 0.58, easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)' },
    { transform: 'translateX(-3400px)' },
  ], DSCH_T.land - 820, 1650, 'linear');
}

/* ---------- 4. Landung vor der Halle: Katze und Papagei ---------- */
function playJungleLanding(q, load) {
  const t0 = DSCH_T.land;
  const { heli, links, rackH, cat, cam, walker } = load;
  const scene = q('[data-scene="land"]');
  const x = 800;
  const n = links.length;
  const full = (n - 1) * DSCH_CHAIN;
  const hover = getJungleHover(n * rackH, DSCH_GROUND);
  const top = DSCH_GROUND - n * rackH;
  const releaseAt = 3000;
  // Anflug von links, abbremsen, senkrecht absetzen: erst das unterste Rack, dann die anderen obendrauf
  const fly = dschFly(heli, [
    { t: 0, x: x - 980, y: hover - 430 },
    { t: 1200, x: x - 90, y: hover - full - 60 },
    { t: 1700, x, y: hover - full - 8, v: [0, 0.06] },
    { t: 2500, x, y: hover, hold: true },
    { t: releaseAt, x, y: hover, hold: true },
    { t: 3500, x: x + 30, y: hover - 80 },
    { t: 4600, x: x + 820, y: hover - 560 },
    { t: 5400, x: x + 1800, y: hover - 1000 },
  ], t0, { hoverRef: hover, links, rackH, damp: 1.2 });
  // Kamera: erst die ganze Halle, dann nah an Racks, Katze und Papagei, zum Schluss rüber zur Seitentür
  const perchY = top - 38;
  const closeY = (perchY - 110 + DSCH_GROUND) / 2;
  const close = Math.min(1.6, 700 / (DSCH_GROUND - perchY + 150));
  dschCam(cam, [[0, 800, 450, 1], [3800, 800, 450, 1], [4700, x - 40, closeY, close, FILM_EASE], [7500, x - 40, closeY + 6, close * 1.05, 'linear'],
    [8300, x + 150, closeY + 10, close * 0.9, FILM_EASE], [DSCH_T.title - DSCH_T.land, x + 150, closeY + 14, close * 0.93, 'linear']], t0);
  // Abgesetzt: Racks bleiben stehen, der Hubschrauber fliegt ohne sie weg
  const tower = scene.querySelector('.dsch-ground-racks');
  tower.style.transform = `translate(${x}px, ${top}px)`;
  dschSteps(tower, 'opacity', 0, [[t0 + releaseAt, 1]]);
  dschSteps(heli.querySelector('.dsch-slung'), 'opacity', 1, [[t0 + releaseAt, 0]]);
  filmFade(heli.querySelector('.dsch-downwash'), 1, 0, t0 + releaseAt + 300, 900);
  const dust = scene.querySelector('.dsch-dust');
  fly.downs.forEach((down, k) => {
    const at = t0 + down.t;
    const first = k === 0;
    shakeFilm(scene, at, first ? 10 : 5);
    filmFile(at, first ? 'schlagGross' : (k % 2 ? 'schlagA' : 'schlagB'), { vol: first ? 1.3 : 1 });
    if (first) filmTone(at, 'filmBoom');
    for (let i = 0; i < (first ? 20 : 8); i++) {
      const rnd = filmRandom(700 + k * 40 + i);
      const dot = document.createElement('i');
      dust.append(dot);
      const dir = i % 2 ? 1 : -1;
      const sx = x + dir * (40 + rnd() * 100);
      filmAnim(dot, [{ opacity: 0.9, transform: `translate(${sx}px, ${DSCH_GROUND - 4}px) scale(1)` }, { opacity: 0, transform: `translate(${sx + dir * (100 + rnd() * 200)}px, ${DSCH_GROUND - 30 - rnd() * 80}px) scale(3)` }], at + rnd() * 150, 1100 + rnd() * 500, 'ease-out');
    }
  });
  const rummsAt = t0 + (fly.downs[0] ? fly.downs[0].t : 1800);
  const rx = x + 200;
  filmAnim(scene.querySelector('.is-rumms'), [{ opacity: 0, transform: `translate(${rx}px, ${DSCH_GROUND - 160}px) scale(0.6) rotate(5deg)` }, { opacity: 1, transform: `translate(${rx}px, ${DSCH_GROUND - 190}px) scale(1.15) rotate(5deg)`, offset: 0.15 }, { opacity: 1, transform: `translate(${rx}px, ${DSCH_GROUND - 200}px) scale(1) rotate(5deg)`, offset: 0.8 }, { opacity: 0, transform: `translate(${rx}px, ${DSCH_GROUND - 220}px) scale(1) rotate(5deg)` }], rummsAt, 1600, 'ease-out');
  // Katze: wach, springt als Erste herunter, setzt sich und schaut hoch
  const seat = [x + 8, top];
  const ground = [x - 125, DSCH_GROUND - 2];
  if (cat) {
    dschCatPoses(cat, 'sit', []);
    walker.style.transform = `translate(${seat[0]}px, ${seat[1]}px)`;
    dschSteps(walker, 'opacity', 0, [[t0 + releaseAt, 1]]);
    dschCatPoses(walker, 'sit', [[t0 + 3350, 'crouch'], [t0 + 3600, 'run'], [t0 + 4060, 'crouch'], [t0 + 4250, 'sit'], [t0 + 5250, 'lookUp']]);
    dschSteps(walker.querySelector('.dsch-cat-flip'), 'transform', 'none', [[t0 + 3300, 'scaleX(-1)'], [t0 + 4300, 'none']]);
    dschCatJump(walker, seat, ground, t0 + 3600, 480, 40);
  }
  // Papagei kommt zurück, landet auf dem obersten Rack, wo eben noch die Katze saß
  const parrot = scene.querySelector('.dsch-parrot');
  filmAnim(parrot, [{ transform: 'translate(1750px, 180px) scale(1.2)' }, { transform: `translate(${x + 120}px, ${perchY - 120}px) scale(1.05) rotate(-6deg)`, offset: 0.7, easing: 'ease-out' }, { transform: `translate(${x + 8}px, ${perchY}px) scale(1)` }], t0 + 3800, 1100, 'ease-in-out');
  filmAt(t0 + 4900, () => parrot.classList.remove('is-flying'));
  const [loud, small, psst] = parrot.querySelectorAll('.dsch-squawk');
  filmAnim(loud, [{ opacity: 0, transform: 'translate(-10px, 10px) scale(0.4)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.15 }, { opacity: 1, transform: 'none', offset: 0.3 }, { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'none' }], t0 + 5000, 1500, 'ease-out');
  if (cat) { // Die Katze starrt. Stille. Dann leiser.
    filmAnim(parrot.querySelector('svg'), [{ transform: 'none' }, { transform: 'translateY(4px) scale(0.92, 0.88)' }], t0 + 6800, 600, 'ease-in-out');
    dschShow(small, t0 + 7000, 1300, 4);
  }
  // Zum Schluss: Rechts geht eine Seitentür einen Spalt auf, ein Schatten mit Kapuze schaut heraus
  // (der Nebenraum, halle.js), die Tür fällt zu. Der Papagei: "…psst."
  const door = scene.querySelector('.dsch-side-door');
  door.style.transform = `translate(${DSCH_SIDE_DOOR_AT[0]}px, ${DSCH_SIDE_DOOR_AT[1]}px)`;
  const leaf = door.querySelector('.dsch-sd-leaf');
  const open = DSCH_SIDE_OPEN;
  filmAnim(leaf, [{ transform: 'none' }, { transform: 'scaleX(0.3)', offset: 0.12, easing: 'ease-in-out' }, { transform: 'scaleX(0.3)', offset: 0.82, easing: 'ease-in' }, { transform: 'none' }], t0 + open, 1700, 'linear');
  filmAnim(door.querySelector('.dsch-sd-man'), [{ transform: 'translateX(-52px)' }, { transform: 'translateX(-52px)', offset: 0.15 }, { transform: 'translateX(-4px) rotate(4deg)', offset: 0.35 }, { transform: 'translateX(-4px) rotate(4deg)', offset: 0.7 }, { transform: 'translateX(-52px)', offset: 0.8 }, { transform: 'translateX(-52px)' }], t0 + open, 1700, 'ease-in-out', { fill: 'both' });
  filmTone(t0 + open + 1640, 'filmSwitch');
  shakeFilm(door.querySelector('svg'), t0 + open + 1660, 2);
  if (psst) {
    dschShow(psst, t0 + open + 1850, 1100, 4);
    filmTone(t0 + open + 1850, 'filmParrot', 0.25);
  }
  filmAnim(q('.film-flash'), [{ opacity: 0, background: '#000' }, { opacity: 1, background: '#000', offset: 0.5 }, { opacity: 0, background: '#000' }], DSCH_T.title - 350, 700, 'linear');
}

/* ---------- 5. In der Halle: Titel, dann ins Spiel ---------- */
function playJungleArrival(q) {
  film.set = q('.film-set');
  placeFilmSet();
  const { rect } = film;
  const hall = buildFilmGarage('jungle');
  q('.film-inside').append(hall);
  if (getShownSite() === 'garage') { // Vorschau aus der Garage: Rack ist dort anders breit
    const rack = hall.querySelector('#rack');
    rack.hidden = false;
    rack.style.setProperty('--rack-k', ((Math.max(rect.w * 0.184, 148) * 0.936) / RACKY_DESIGN_W).toFixed(5));
  }
  const fill = Math.max(window.innerWidth / rect.w, window.innerHeight / rect.h) * 1.08;
  film.set.style.transform = filmCamera(fill);
  filmAnim(film.set, [{ transform: filmCamera(fill * 1.16) }, { transform: filmCamera(fill) }], 0, 2600, 'ease-out');
  filmAt(150, () => hall.classList.remove('is-opening'));
  landFilm(q, fill, 2700);
}

/* ---------- Ton ---------- */
function playJungleSounds(withCat) {
  filmFile(0, 'stadt', { vol: 1.2, fadeIn: 1, fadeOut: 2 });
  // Filmmusik: unter der Straße noch leise, ab dem Abheben voll, blendet bei der Landung im Spiel aus
  filmFile(0, 'musikDschungel', { bus: 'music', vol: 1.8, to: 0.45, fadeIn: 1.5, fadeOut: 3 }, 'musik');
  filmFileFade(7600, 'musik', 1, 2.5);
  filmTone(450, 'filmShimmer');
  if (withCat) filmTone(3600, 'catMeow');
  // Rotor: kommt näher, fliegt mit, fliegt am Ende davon (beim Einhängen brummt er in askForHook weiter)
  const leave = DSCH_T.land + 3000;
  for (let t = 3000; t < leave + 2000; t += 900) {
    let amount = 0.85;
    if (t < 6000) amount = 0.25 + ((t - 3000) / 3000) * 0.75;
    else if (t < DSCH_T.flight) amount = 1;
    else if (t > leave) amount = Math.max(0.1, 1 - (t - leave) / 2000);
    filmTone(t, 'filmRotor', amount);
  }
  filmTone(DSCH_T.flight - 380, 'filmWhooshUp');
  filmTone(DSCH_T.flight + 3800, 'filmSiren');
  filmTone(DSCH_T.flight + 4500, 'filmSwitch');
  filmTone(DSCH_T.flight + 6900, 'filmSwitch');
  filmTone(DSCH_T.jungle - 900, 'filmWhooshDown');
  filmFile(DSCH_T.jungle - 300, 'voegel', { vol: 1, fadeIn: 2.5 });
  filmTone(DSCH_T.jungle + 2300, 'filmLeaves');
  filmTone(DSCH_T.jungle + 2500, 'filmParrot');
  filmTone(DSCH_T.land - 700, 'filmLeaves');
  filmTone(DSCH_T.land + 5000, 'filmParrot', 1.4);
  filmTone(DSCH_T.land + 5300, 'filmParrot', 1.2);
  if (withCat) filmTone(DSCH_T.land + 7000, 'filmParrot', 0.35);
}
