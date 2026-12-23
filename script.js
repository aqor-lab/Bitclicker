/* =========================================================
   Bitclicker – Spiellogik
   ========================================================= */
'use strict';

/* ---------- Einstellungen ---------- */

// Unter diesem Namen wird der Spielstand im LocalStorage gespeichert.
// Der Name bleibt gleich, damit alte Spielstände erhalten bleiben.
const SAVE_KEY = 'bitclicker-save-v1';

// Standard-Preissteigerung nach jedem Kauf (1.15 = +15 %).
// Einzelne Upgrades können mit "priceGrowth" einen eigenen Wert haben.
const PRICE_GROWTH = 1.12; // Standard für Upgrades ohne eigene "priceGrowth"

// Ports des Switches (Port-Tempo und Klick-Grundwert: siehe balance in SWITCH_MODELS)
const START_PORTS = 1;     // Ports nach dem Kauf von "Der erste Port"
const MAX_PORTS = 24;      // meiste Ports, die ein Switch-Modell hat (= Steckplätze im HTML)
const MAX_SFP_SLOTS = 4;   // meiste SFP-Steckplätze eines Modells (V3)
// Auftragsbrett (siehe "Aufträge"): Plätze von oben nach unten mit Kategorie
// und Takt in Minuten – oben alle 3 Minuten neu, unten alle 15 (seltener, wertvoller)
const ORDER_SLOT_PLAN = [
  { tier: 'easy', minutes: 3 },
  { tier: 'easy', minutes: 6 },
  { tier: 'rare', minutes: 9 },
  { tier: 'rare', minutes: 12 },
  { tier: 'epic', minutes: 15 },
];
const ORDER_STATE_VERSION = 2; // Format von state.orders

/*
 * Errungenschaften (Kapitel 2 – erst nach dem Verkauf des V3, siehe
 * "Errungenschaften" weiter unten). Jede bringt eine kleine, dauerhafte
 * Belohnung; mehrere gleicher Art addieren sich:
 *   reward.auto      +Anteil Produktion (0.05 = +5 %)
 *   reward.click     +Anteil Bits pro Klick
 *   reward.cooldown  −Anteil Wartezeit der Gadgets (WinkeKatze, Energy Wheel)
 * goal: { metric, amount } – Zähler ab dem Start von Kapitel 2
 *   (clicks, earned, orders, epicOrders, levels); ohne goal: wird gezielt
 *   vergeben (z. B. "Home sweet Home" beim Verkauf des V3).
 * secret: true – bis zum Freischalten steht in der Liste nur "???".
 * icon: Schlüssel in ACHIEVEMENT_ICONS. Neue Errungenschaft = neuer Eintrag.
 */
const ACHIEVEMENTS = [
  { id: 'homeSweetHome', name: 'Home sweet Home', icon: 'home', story: true,
    text: 'Verkaufe deinen SculptNet V3 und zieh in deine erste eigene Garage.',
    reward: { cooldown: 0.10 } },
  { id: 'backInBusiness', name: 'Wieder im Geschäft', icon: 'clipboard',
    text: 'Schließe ab der Garage deinen ersten Auftrag ab.',
    goal: { metric: 'orders', amount: 1 }, reward: { auto: 0.02 } },
  { id: 'busyHands', name: 'Fleißige Hände', icon: 'cursor',
    text: 'Klicke ab der Garage 10.000-mal auf deinen Switch.',
    goal: { metric: 'clicks', amount: 10000 }, reward: { click: 0.05 } },
  { id: 'climber', name: 'Aufsteiger', icon: 'star',
    text: 'Steige ab der Garage 5 Level auf.',
    goal: { metric: 'levels', amount: 5 }, reward: { auto: 0.03 } },
  { id: 'epicDelivery', name: 'Episch geliefert', icon: 'gem',
    text: 'Schließe ab der Garage 3 epische Aufträge ab.',
    goal: { metric: 'epicOrders', amount: 3 }, reward: { cooldown: 0.05 } },
  { id: 'orderPro', name: 'Auftragsprofi', icon: 'clipboard',
    text: 'Schließe ab der Garage 25 Aufträge ab.',
    goal: { metric: 'orders', amount: 25 }, reward: { auto: 0.05 } },
  { id: 'clickMarathon', name: 'Klick-Marathon', icon: 'cursor',
    text: 'Klicke ab der Garage 100.000-mal auf deinen Switch.',
    goal: { metric: 'clicks', amount: 100000 }, reward: { click: 0.10 } },
  { id: 'terabit', name: 'Erstes Terabit', icon: 'bolt',
    text: 'Verdiene ab der Garage insgesamt 1 TBit.',
    goal: { metric: 'earned', amount: 1e12 }, reward: { auto: 0.03 } },
  { id: 'proAtWork', name: 'Profi am Werk', icon: 'bolt', secret: true,
    text: 'Bitte nicht nachmachen. Die Sicherung hat den Chat verlassen. Für immer.',
    goal: { metric: 'blackouts', amount: 1 }, reward: { auto: 0.03 } },
  { id: 'unteachable', name: 'Lernresistent', icon: 'bolt', secret: true,
    text: 'Zehn Sicherungen. Zehn Beerdigungen. Null Einsicht.',
    goal: { metric: 'blackouts', amount: 10 }, reward: {} },
  { id: 'cellarWoodlouse', name: 'Kellerassel', icon: 'woodlouse', story: true, site: 'cellar',
    text: 'Zieh mit deinem Rack in den Keller unter einem Bürohaus.',
    kicker: 'Meilenstein · Der Keller',
    note: 'Blass, lichtscheu, lebt unter Steinen. Die Asseln halten dich für einen von ihnen.',
    reward: { auto: 0.05 } },
  { id: 'noQuestions', name: 'Keine weiteren Fragen', icon: 'parrot', story: true, site: 'jungle',
    text: 'Flieg mit deinen Racks unter einem Hubschrauber in die Lagerhalle im Dschungel.',
    kicker: 'Meilenstein · Der Dschungel',
    note: 'Du stellst keine Fragen. Der Papagei schon. Er kennt nur ein Wort, und das ist schon eins zu viel.',
    reward: { auto: 0.05 } },
];
const ACHIEVEMENT_COOLDOWN_MAX = 0.5; // Gadgets höchstens halb so lange Wartezeit

/*
 * Switch-Modelle in Kauf-Reihenfolge (SWITCH_ORDER). Der eingebaute Switch
 * steht in state.switchModel. Jedes Modell startet mit 0 Ports: Erst "Der
 * erste Port" (25 Bits), dann "Zusätzlicher Port" bis alle belegt sind.
 *   ports:    Anzahl Steckplätze
 *   rubyCost: Preis in Rubys (ab dem zweiten Modell). Zugleich muss der
 *             eingebaute Switch mindestens diesen Ruby-Wert erreicht haben.
 *   rubies:   Ruby-Wert dieses Modells (siehe "Rubys" weiter unten):
 *     base:       Grundwert des frisch eingebauten Switches
 *     levelScale: Faktor auf den Ruby-Wert je Upgrade-Stufe (UPGRADES.ruby)
 *   offer:    Texte der Angebotskarte im Shop
 *   balance:  eigenes Upgrade-Balancing dieses Modells
 *     portBase / portStep: Bit/s je Port zu Beginn / je Stufe Port-Geschwindigkeit
 *     clickBase:           Bits pro Klick ohne Upgrades
 *     upgrades:            überschreibt einzelne Werte aus UPGRADES (baseCost,
 *                          priceGrowth, priceEscalation, amount, maxLevel, unlock);
 *                          nicht genannte Werte gelten wie in UPGRADES.
 *     Der V1 nutzt UPGRADES unverändert – das V2-Profil ändert seine Balance nicht.
 * Sind alle Ports belegt, bietet der Shop das nächste Modell aus SWITCH_ORDER an
 * (gibt es keins, zeigt er "in Vorbereitung"); kaufbar ist es, sobald der
 * Ruby-Bestand seinen rubyCost erreicht. Ein künftiger V4 braucht nur einen
 * Eintrag hier (mit rubyCost und rubies), in SWITCH_ORDER und sein
 * Gehäuse-Design in style.css (Farbwelt: theme.wallpaper -> WALLPAPERS und
 * body[data-switch-model] in style.css).
 *   sfpSlots:   (optional) SFP-Steckplätze neben den Ports (V3: 4)
 *   portPrefix: (optional) Port-Bezeichnung, z. B. 'Gi1/0/' (Standard 'Fa0/');
 *               mit portPrefix steht am Gehäuse nur die Portnummer
 */
const SWITCH_MODELS = {
  v1: {
    id: 'v1',
    name: 'SculptNet V1',
    description: 'A basic switch for beginners.',
    ports: 6,
    sticker: '10 Mbit/s',
    rubies: { base: 10, levelScale: 1 }, // startet mit 10 Rubys, voll ausgebaut ca. 1.000–1.300
    // 1 Bit/s je Port (+1 je Stufe Port-Geschwindigkeit), 1 Bit pro Klick;
    // Automatik-Bonus höchstens +25 % je eingebautem Port (6 Ports = +150 %)
    balance: { portBase: 1, portStep: 1, clickBase: 1, autoPerPort: 0.25, upgrades: {} },
  },
  /*
   * V2: höhere Leistungsklasse (per Simulation abgestimmt, 1–3 Klicks/s, ohne
   * Winkekatzen-Boosts): 1 MBit/s nach ca. 8 min, 10 MBit/s nach ca. 15 min,
   * 100 MBit/s nach ca. 35 min, ca. 500 MBit/s nach 4 h, ca. 1 GBit/s nach 16 h.
   * Port 2 nach ca. 5 min … Port 10 (Langzeitziel) nach ca. 7 h.
   *  - Flache Werte ×3000 (Port-Tempo, Klick-Upgrades), Preise ×1000
   *  - Prozent-Upgrades doppelt so stark, Preise steigen langsamer
   *  - 9 Zusatzports mit eigener, gestreckter Preiskurve (25 MBit … ca. 2,9 TBit)
   * Seit der Port-Balance (Automatik-Bonus an die Ports gekoppelt, max. +15 %
   * je Port = +150 % bei 10 Ports) tragen Port-Tempo und Goldkontakte das
   * Wachstum: ca. 100 MBit/s nach 30–40 min, 500 MBit/s nach ca. 3,5 h,
   * ca. 0,9 GBit/s nach 16 h; Port 10 nach ca. 5 h. Ports liefern stets
   * mindestens 40 % der automatischen Produktion.
   */
  v2: {
    id: 'v2',
    name: 'SculptNet V2',
    description: 'A faster switch for growing networks.',
    ports: 10,
    sticker: '100 Mbit/s',
    // Preis: 1.000 Rubys – der V1 muss diesen Ruby-Wert erreicht haben
    // (per Simulation: etwa beim 6. Port, nach ca. 3–4 h)
    rubyCost: 1000,
    // startet mit 100 Rubys, je Upgrade-Stufe doppelter Ruby-Wert; voll
    // ausgebaut (10 Ports, ca. 5 h) etwa 5.000 – Richtwert für den Preis eines V3
    rubies: { base: 100, levelScale: 2 },
    // Farbwelt (nur Optik): violetter Hintergrund (style.css, body[data-switch-model="v2"])
    // und violette Binärzeichen im Matrix-Regen – etwas kräftiger, damit sie
    // auf dem violetten Grund sichtbar bleiben
    // wallpaper: Farbpalette der Fenster und Pop-ups (siehe WALLPAPERS)
    theme: { wallpaper: 'violet', matrixColors: ['167, 139, 250', '192, 132, 252', '221, 214, 254'], matrixAlpha: 1.15 },
    offer: {
      specs: [
        '<b>10 Ports</b> (Fa0/1 – Fa0/10), Schritt für Schritt ausbaubar',
        'Weißes Gehäuse · höhere Leistungsklasse (MBit/s bis GBit/s)',
        'Bits und Gadgets bleiben erhalten',
        'Bringt beim Einbau 100 Rubys mit',
      ],
      warn: 'Alle Upgrades starten neu – auch „Der erste Port“',
    },
    // Produktseite im Shop (Website Pablo Technology): Kachel + Detailansicht
    shop: {
      slug: 'sculptnet-v2',
      tagline: 'Der schnellere Switch für wachsende Netzwerke.',
      long: [
        'Der SculptNet V2 ist der nächste Schritt für dein Netzwerk: zehn Ports statt sechs, ein hochwertiges weißes Gehäuse und eine ganz neue Leistungsklasse – von MBit/s bis in den GBit/s-Bereich.',
        'Jeder Port lässt sich Schritt für Schritt nachrüsten, damit dein Netzwerk mit dir wächst. Beim Einbau starten alle Upgrades neu, deine Bits und Gadgets bleiben aber vollständig erhalten.',
      ],
      specs: [
        ['Ports', '10 × Fast Ethernet (Fa0/1 – Fa0/10)'],
        ['Leistungsklasse', 'MBit/s bis GBit/s'],
        ['Gehäuse', 'Weiß, passiv gekühlt'],
        ['Ausbau', 'Ports einzeln nachrüstbar'],
        ['Rubys beim Einbau', '+100 Rubys'],
        ['Im Lieferumfang', 'Einbau in deinen Spielbereich'],
      ],
    },
    balance: {
      portBase: 3000,
      portStep: 4500,
      clickBase: 1000,
      autoPerPort: 0.15, // Automatik-Bonus höchstens +15 % je Port (10 Ports = +150 %)
      upgrades: {
        portSpeed: { baseCost: 1000000, priceGrowth: 1.08, unlock: { bits: 1000000, purchases: 2 } },
        goldContacts: { baseCost: 30000000, priceGrowth: 1.085, amount: 0.35, unlock: { bits: 300000000, purchases: 38 } },
        extraPort: { baseCost: 25000000, priceGrowth: 2.8, priceEscalation: 1.13, maxLevel: 9,
          unlock: { bits: 50000000, purchases: 20 } },
        port: { baseCost: 60000, amount: 3000 },
        highend: { baseCost: 750000, amount: 15000, unlock: { bits: 2500000, purchases: 10 } },
        cpu: { baseCost: 400000, priceGrowth: 1.26, amount: 0.1, unlock: { bits: 6000000, purchases: 16 } },
        cooling: { baseCost: 2000000, priceGrowth: 1.28, amount: 0.2, unlock: { bits: 20000000, purchases: 26 } },
        firmware: { baseCost: 25000000, priceGrowth: 1.36, amount: 0.04, unlock: { bits: 100000000, purchases: 45 } },
      },
    },
  },
  /*
   * V3: schwarzer 24-Port-Gigabit-Switch mit 4 SFP-Steckplätzen (GBit/s bis
   * TBit/s). Gleiches Prinzip wie V1 -> V2: eigenes Balancing (flache Werte
   * ca. ×1000 des V2), alle Upgrades starten neu, Bits und Gadgets bleiben.
   * 23 Zusatzports mit gestreckter Preiskurve; dazu das Upgrade "SFP-Modul"
   * (nur am V3, ab 12 Ports): jedes Modul +50 % auf die gesamte Produktion.
   * Per Simulation abgestimmt (1–3 Klicks/s, mit und ohne Rest-Bits vom V2):
   * ca. 100 GBit/s nach 1 h, 0,7 TBit/s nach 4 h, 2 TBit/s nach 8 h,
   * ca. 8,6 TBit/s nach 24 h. Port 6 nach ca. 45 min, Port 12 nach ca. 2,5 h,
   * Port 18 nach ca. 7,5 h, Port 24 nach ca. 12,5 h. SFP-Module nach ca.
   * 6 / 10,5 / 18 h, das vierte ist ein Langzeitziel. Ruby-Wert voll
   * ausgebaut ca. 20.000 (Richtwert für den Preis eines V4).
   */
  v3: {
    id: 'v3',
    name: 'SculptNet V3',
    description: 'A gigabit switch for serious networks.',
    ports: 24,
    sfpSlots: 4,          // SFP-Steckplätze rechts neben den Ports (Upgrade "SFP-Modul")
    portPrefix: 'Gi1/0/', // Gigabit-Ports: Gi1/0/1 … Gi1/0/24 (am Gehäuse nur die Nummer)
    sticker: '1 Gbit/s',
    // Preis: 5.000 Rubys (alle 10 Ports des V2 belegt + 5.000 Rubys)
    rubyCost: 5000,
    // startet mit 500 Rubys, je Upgrade-Stufe vierfacher Ruby-Wert
    rubies: { base: 500, levelScale: 4 },
    // Farbwelt: grüner Hintergrund (style.css, body[data-switch-model="v3"]) und
    // grüne Binärzeichen im Matrix-Regen
    theme: { wallpaper: 'emerald', matrixColors: ['52, 211, 153', '74, 222, 128', '187, 247, 208'], matrixAlpha: 1.1 },
    offer: {
      specs: [
        '<b>24 Gigabit-Ports</b> in zwei Reihen + <b>4 SFP-Steckplätze</b>',
        'Schwarzes Rack-Gehäuse · Leistungsklasse GBit/s bis TBit/s',
        'Neues Upgrade: SFP-Module (je +50 % Produktion)',
        'Bits und Gadgets bleiben erhalten',
        'Bringt beim Einbau 500 Rubys mit',
      ],
      warn: 'Alle Upgrades starten neu – auch „Der erste Port“',
    },
    shop: {
      slug: 'sculptnet-v3',
      tagline: 'Gigabit für richtig große Netzwerke.',
      long: [
        'Der SculptNet V3 bringt dein Netzwerk in die Gigabit-Klasse: 24 Ports in zwei Reihen, ein schwarzes Rack-Gehäuse und Leistung vom GBit/s- bis in den TBit/s-Bereich.',
        'Rechts sitzen vier SFP-Steckplätze für Glasfaser-Uplinks. Jedes SFP-Modul, das du einsetzt, steigert die gesamte Produktion deines Netzwerks. Beim Einbau starten alle Upgrades neu, deine Bits und Gadgets bleiben vollständig erhalten.',
      ],
      specs: [
        ['Ports', '24 × Gigabit Ethernet (Gi1/0/1 – Gi1/0/24)'],
        ['Uplinks', '4 × SFP (Glasfaser-Module)'],
        ['Leistungsklasse', 'GBit/s bis TBit/s'],
        ['Gehäuse', 'Schwarz, 19"-Rack'],
        ['Ausbau', 'Ports und SFP-Module einzeln nachrüstbar'],
        ['Rubys beim Einbau', '+500 Rubys'],
      ],
    },
    balance: {
      portBase: 3000000,
      portStep: 4500000,
      clickBase: 1000000,
      autoPerPort: 0.0625, // Automatik-Bonus höchstens +6,25 % je Port (24 Ports = +150 %)
      upgrades: {
        portSpeed: { baseCost: 1000000000, priceGrowth: 1.07, unlock: { bits: 1000000000, purchases: 2 } },
        goldContacts: { baseCost: 30000000000, priceGrowth: 1.08, amount: 0.35, unlock: { bits: 300000000000, purchases: 38 } },
        // 23 Zusatzports: Eskalation UNTER 1 – der Aufschlag je Port sinkt
        // (×2,35 beim 2. Port … ×1,1 beim 24.). Frühe Ports kommen so mit
        // Abstand, späte bleiben erreichbar, weil die Produktion fast nur
        // noch linear mit den Ports wächst. 25 GBit … ca. 1,2 PBit
        // (letzter Port), alle 23 zusammen ca. 6,1 PBit.
        extraPort: { baseCost: 25000000000, priceGrowth: 2.35, priceEscalation: 0.966, maxLevel: 23,
          unlock: { bits: 50000000000, purchases: 20 } },
        port: { baseCost: 60000000, amount: 3000000 },
        highend: { baseCost: 750000000, amount: 15000000, unlock: { bits: 2500000000, purchases: 10 } },
        cpu: { baseCost: 400000000, priceGrowth: 1.26, amount: 0.1, unlock: { bits: 6000000000, purchases: 16 } },
        cooling: { baseCost: 2000000000, priceGrowth: 1.28, amount: 0.2, unlock: { bits: 20000000000, purchases: 26 } },
        firmware: { baseCost: 25000000000, priceGrowth: 1.36, amount: 0.04, unlock: { bits: 100000000000, purchases: 45 } },
        // SFP-Modul gibt es nur am V3: Werte direkt in UPGRADES
      },
    },
  },
};

/*
 * Rack-Switches (Kapitel 2, siehe "Rack"): stecken als 1-HE-Einschub im
 * Server-Rack der Garage. Nicht in SWITCH_ORDER – sie werden einzeln im Shop
 * gekauft (Preis steigt je Einschub, RACKY_PRICES) und laufen
 * nebeneinander. Jeder Einschub hat eigene Ports und Upgrades.
 * Racky V1: Balancing wie der V2, aber ×1000 (Neustart im MBit-Bereich):
 * 3 MBit/s je Port, 1 MBit pro Klick, Upgrades ab 60 MBit. Zum Start gibt es
 * RACKY_START_BITS Startkapital (genau einmal) – genug für "Der erste Port".
 */
SWITCH_MODELS.racky1 = {
  id: 'racky1',
  name: 'SculptNet Racky V1',
  description: '1 HE rack switch.',
  ports: 12,
  portPrefix: 'Gi1/0/',
  sticker: '1 HE',
  rack: true,          // Rack-Switch: 1 HE, im Rack der Garage
  rubyCost: 6000,      // Preis des ersten Einschubs; alle Stufen: RACKY_PRICES
  orderRubyScale: 3000, // Maßstab der Ruby-Aufträge (unabhängig vom Kaufpreis)
  // bringt 300 Rubys mit, je Upgrade-Stufe dreifacher Ruby-Wert
  rubies: { base: 300, levelScale: 3 },
  theme: { wallpaper: 'garage', matrixColors: ['245, 158, 11', '251, 191, 36', '253, 230, 138'], matrixAlpha: 1.1 },
  kicker: 'Rack-Switch · 1 HE',
  offer: {
    specs: [
      '<b>12 Gigabit-Ports</b> in einer Reihe, einzeln nachrüstbar',
      '1 Höheneinheit · passt in dein Server-Rack',
      'Eigene Upgrades – mehrere Einschübe laufen gleichzeitig',
      'Bringt beim Einbau 300 Rubys mit',
    ],
    warn: 'Braucht ein Server-Rack mit freier Höheneinheit',
  },
  confirmText: 'Wirklich kaufen und ins Rack einbauen? Dafür werden <b>{price}</b> abgebucht. Der neue Einschub startet mit eigenen Upgrades bei null.',
  shop: {
    slug: 'sculptnet-racky-v1',
    tagline: 'Der erste Rack-Switch: flach, schnell, stapelbar.',
    long: [
      'Der SculptNet Racky V1 ist ein flacher Switch für dein Server-Rack: eine Höheneinheit, zwölf Gigabit-Ports und Leistung im MBit- bis GBit-Bereich.',
      'Jeder Einschub hat eigene Ports und Upgrades. Deinen Haupt-Switch klickst du direkt im Rack an – alle anderen Einschübe produzieren nebenher weiter.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 1 HE'],
      ['Ports', '12 × Gigabit Ethernet'],
      ['Leistungsklasse', 'MBit/s bis GBit/s'],
      ['Ausbau', 'Ports einzeln nachrüstbar'],
      ['Rubys beim Einbau', '+300 Rubys'],
    ],
  },
  balance: {
    portBase: 3000000,
    portStep: 4500000,
    clickBase: 1000000,
    autoPerPort: 0.125, // Automatik-Bonus höchstens +12,5 % je Port (12 Ports = +150 %)
    upgrades: {
      firstPort: { baseCost: 25000000 },
      portSpeed: { baseCost: 1000000000, priceGrowth: 1.08, unlock: { bits: 1000000000, purchases: 2 } },
      goldContacts: { baseCost: 30000000000, priceGrowth: 1.085, amount: 0.35, unlock: { bits: 300000000000, purchases: 38 } },
      // 11 Zusatzports: 25 GBit, 65 GBit … ca. 2 PBit (sanft steigende Kurve)
      extraPort: { baseCost: 25000000000, priceGrowth: 2.6, priceEscalation: 1.04, maxLevel: 11,
        unlock: { bits: 50000000000, purchases: 20 } },
      port: { baseCost: 60000000, amount: 3000000 },
      highend: { baseCost: 750000000, amount: 15000000, unlock: { bits: 2500000000, purchases: 10 } },
      cpu: { baseCost: 400000000, priceGrowth: 1.26, amount: 0.1, unlock: { bits: 6000000000, purchases: 16 } },
      cooling: { baseCost: 2000000000, priceGrowth: 1.28, amount: 0.2, unlock: { bits: 20000000000, purchases: 26 } },
      firmware: { baseCost: 25000000000, priceGrowth: 1.36, amount: 0.04, unlock: { bits: 100000000000, purchases: 45 } },
    },
  },
};

/* Racky V2: Nachfolger im selben Format, ab dem Keller. 24 Ports in zwei
 * Reihen, je Port und Klick das Zehnfache des V1. Ist das Rack voll, ersetzt er einen
 * V1 (Kaufpreis zurück, siehe takeOutUnit) und startet bei null. */
SWITCH_MODELS.racky2 = {
  ...SWITCH_MODELS.racky1,
  id: 'racky2',
  name: 'SculptNet Racky V2',
  description: '1 HE, double density.',
  ports: 24,
  site: 'cellar',      // erst ab diesem Standort im Angebot
  replaces: 'racky1',  // darf bei vollem Rack dessen Platz nehmen
  vlans: true,         // Ports lassen sich in VLANs einteilen (VLANS)
  rubyCost: 180000,    // Preis des ersten Einschubs; alle Stufen: RACKY2_PRICES
  rubies: { base: 500, levelScale: 4 },
  offer: {
    specs: [
      '<b>24 Gigabit-Ports</b> in zwei Reihen auf derselben Höheneinheit',
      'Jeder Port und jeder Klick bringt das <b>Zehnfache</b> des Racky V1',
      '<b>VLANs</b>: Du teilst jeden Port für Produktion, Kunden oder Klicks ein',
      'Rack voll? Er ersetzt einen Racky V1, dessen <b>Kaufpreis du zurückbekommst</b>',
      'Bringt beim Einbau 500 Rubys mit',
    ],
    warn: 'Startet bei null: Ports und Upgrades des alten Switches sind weg',
  },
  shop: {
    slug: 'sculptnet-racky-v2',
    tagline: 'Doppelt so viele Ports, gleich viel Platz. Nur teurer.',
    long: [
      'Der SculptNet Racky V2 packt 24 Gigabit-Ports in eine einzige Höheneinheit. Jeder Port bringt zehnmal so viel wie beim Racky V1.',
      'Ist dein Rack voll, weicht ein Racky V1. Wir nehmen ihn zum vollen Kaufpreis zurück und stellen keine Fragen. Seine Ports und Upgrades sind danach Geschichte.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 1 HE'],
      ['Ports', '24 × Gigabit Ethernet'],
      ['Leistungsklasse', 'GBit/s bis TBit/s'],
      ['Ausbau', 'Ports einzeln nachrüstbar'],
      ['VLANs', 'Frei einteilbar, je Port'],
      ['Rubys beim Einbau', '+500 Rubys'],
    ],
  },
  balance: {
    portBase: 30000000,
    portStep: 45000000,
    clickBase: 10000000,
    autoPerPort: 0.0625, // höchstens +6,25 % je Port (24 Ports = +150 %)
    upgrades: {
      firstPort: { baseCost: 1500000000000 },
      portSpeed: { baseCost: 60000000000, priceGrowth: 1.08, unlock: { bits: 20000000000, purchases: 2 } },
      goldContacts: { baseCost: 1800000000000, priceGrowth: 1.085, amount: 0.35, unlock: { bits: 6000000000000, purchases: 38 } },
      // 23 Zusatzports, Kurve wie beim V3 (Aufschlag je Port sinkt): 1,5 TBit … ca. 70 PBit
      extraPort: { baseCost: 1500000000000, priceGrowth: 2.35, priceEscalation: 0.966, maxLevel: 23,
        unlock: { bits: 1000000000000, purchases: 20 } },
      port: { baseCost: 3600000000, amount: 30000000 },
      highend: { baseCost: 45000000000, amount: 150000000, unlock: { bits: 50000000000, purchases: 10 } },
      cpu: { baseCost: 24000000000, priceGrowth: 1.26, amount: 0.1, unlock: { bits: 120000000000, purchases: 16 } },
      cooling: { baseCost: 120000000000, priceGrowth: 1.28, amount: 0.2, unlock: { bits: 400000000000, purchases: 26 } },
      firmware: { baseCost: 1500000000000, priceGrowth: 1.36, amount: 0.04, unlock: { bits: 2000000000000, purchases: 45 } },
    },
  },
};

/* Racky V3: Switch der Dschungelhalle. 24 Ports in zwei Reihen wie der V2,
 * dazu 4 SFP-Schächte rechts (Module: Schritt 2). VLANs bleiben. Je Port und
 * Klick das Zehnfache des V2. Werte vom V2 hochgerechnet wie V1 → V2
 * (Kosten ×60, Freischalt-Bits ×20, Wirkung ×10), vorläufig: Balancing kommt gesammelt. */
SWITCH_MODELS.racky3 = {
  ...SWITCH_MODELS.racky2,
  id: 'racky3',
  name: 'SculptNet Racky V3',
  description: '1 HE, 24 ports + 4 SFP.',
  sfpSlots: 4,         // Schächte fürs Bild; die Module (Kupfer / Glasfaser) kommen in Schritt 2
  site: 'jungle',
  replaces: 'racky2',
  rubyCost: 1200000,   // Preis des ersten Einschubs; alle Stufen: RACKY3_PRICES
  rubies: { base: 5000, levelScale: 4 },
  offer: {
    specs: [
      '<b>24 Gigabit-Ports</b> in zwei Reihen und <b>4 SFP-Schächte</b>',
      'Jeder Port und jeder Klick bringt das <b>Zehnfache</b> des Racky V2',
      '<b>VLANs</b> wie beim V2: jeden Port frei einteilen',
      'Rack voll? Verkauf einen alten Switch im Bearbeitungsmodus',
      'Bringt beim Einbau 5.000 Rubys mit',
    ],
    warn: 'Startet bei null: Ports und Upgrades des alten Switches sind weg',
  },
  shop: {
    slug: 'sculptnet-racky-v3',
    tagline: 'Graphit, Glasfaser-Schächte und genug Tempo für eine ganze Halle.',
    long: [
      'Der SculptNet Racky V3 ist für Rechenzentren gebaut, die schon Lianen im Rack haben. 24 Gigabit-Ports, jeder zehnmal so stark wie beim V2.',
      'Rechts sitzen vier SFP-Schächte für Module. Die VLANs vom V2 sind natürlich wieder dabei: Deine Einteilung kennst du ja schon.',
    ],
    specs: [
      ['Bauform', '19"-Rack, 1 HE'],
      ['Ports', '24 × Gigabit Ethernet'],
      ['Uplinks', '4 × SFP-Schacht'],
      ['Leistungsklasse', 'TBit/s bis PBit/s'],
      ['VLANs', 'Frei einteilbar, je Port'],
      ['Rubys beim Einbau', '+5.000 Rubys'],
    ],
  },
  balance: {
    portBase: 300000000,
    portStep: 450000000,
    clickBase: 100000000,
    autoPerPort: 0.0625,
    upgrades: {
      firstPort: { baseCost: 90000000000000 },
      portSpeed: { baseCost: 3600000000000, priceGrowth: 1.08, unlock: { bits: 400000000000, purchases: 2 } },
      goldContacts: { baseCost: 108000000000000, priceGrowth: 1.085, amount: 0.35, unlock: { bits: 120000000000000, purchases: 38 } },
      extraPort: { baseCost: 90000000000000, priceGrowth: 2.35, priceEscalation: 0.966, maxLevel: 23,
        unlock: { bits: 20000000000000, purchases: 20 } },
      port: { baseCost: 216000000000, amount: 300000000 },
      highend: { baseCost: 2700000000000, amount: 1500000000, unlock: { bits: 1000000000000, purchases: 10 } },
      cpu: { baseCost: 1440000000000, priceGrowth: 1.26, amount: 0.1, unlock: { bits: 2400000000000, purchases: 16 } },
      cooling: { baseCost: 7200000000000, priceGrowth: 1.28, amount: 0.2, unlock: { bits: 8000000000000, purchases: 26 } },
      firmware: { baseCost: 90000000000000, priceGrowth: 1.36, amount: 0.04, unlock: { bits: 40000000000000, purchases: 45 } },
    },
  },
};

/* Server-Racks (Kapitel 2, RACK_PRODUCTS): stehen in der Garage. Das größere
 * ersetzt das kleine, sobald dort alle HE belegt sind; alles darin zieht mit um. */
const RACK_PRICE = 5000;           // Rubys, 3 HE
const RACK6_PRICES = [45000, 250000]; // Rubys, 6 HE: das erste ersetzt das kleine, ein weiteres im Keller
const RACK6_PRICE = RACK6_PRICES[0];
// Halle: Hochrack 12 HE, vier Stück (ersetzt je ein 6-HE-Rack oder kommt auf die leere Spalte), vorläufig
const RACK12_PRICES = [1500000, 2500000, 3500000]; // drei Hochracks in der Halle
const RACK_HE = 6;                 // HE je Rack, sobald es mehrere gibt (siehe getRackOf)
const SWITCH_MAX = 6;              // mehr Switches laufen nirgends, den Rest übernehmen Server (racks.js)
const HALL_SWITCH_MAX = 12;        // in der Dschungelhalle (zwei Reihen Racks)
const getSwitchMax = () => (getSite() === 'jungle' ? HALL_SWITCH_MAX : SWITCH_MAX);
// Rubys für den 1. bis 6. Racky-Einschub bzw. Racky V2. Die Werte ab dem 7. zählen nur noch
// für die Erstattung alter Spielstände mit bis zu 18 Switches (trimOldSwitches)
const RACKY_PRICES = [6000, 15000, 35000, 60000, 90000, 130000, 140000, 145000, 150000, 155000, 160000, 165000, 170000, 175000, 180000, 185000, 190000, 195000];
const RACKY2_PRICES = [180000, 185000, 190000, 195000, 200000, 205000, 210000, 215000, 220000, 225000, 230000, 235000, 300000, 325000, 350000, 375000, 400000, 425000];
const RACKY3_PRICES = [1200000, 1250000, 1300000, 1350000, 1400000, 1450000, 1500000, 1550000, 1600000, 1650000, 1700000, 1750000, 2000000, 2100000, 2200000, 2300000, 2400000, 2500000]; // Racky V3 (Halle), vorläufig
const RACKY_W = 800;               // Watt je Racky
/* Standorte (state.garage.site). Der Strom bestimmt, wie viele Switches laufen
 * (getPowerSlots). In der Garage fliegt beim fünften die Sicherung raus
 * (playBlackout); er geht zurück, nichts ist verloren. */
const SITES = {
  garage: {
    title: 'Alte Garage', chapter: 'Die Garage', yours: 'Deine Garage', inYour: 'in deiner Garage', back: 'Zur Garage',
    text: 'Staubig, eng und ein bisschen zugig – aber sie gehört dir. Hier beginnt dein eigenes kleines Rechenzentrum.',
    watt: 3680, powerInfo: '1 Steckdose · 230 V · 16 A', // reicht für 4 Switches
  },
  cellar: {
    title: 'Keller', chapter: 'Der Keller', yours: 'Dein Keller', inYour: 'in deinem Keller', back: 'Zum Keller',
    text: 'Unter einem Bürohaus. Kein Tageslicht, kein Empfang, keine Kollegen. Also perfekt.',
    watt: 22080, powerInfo: 'Starkstrom · 400 V · 32 A',
  },
  jungle: {
    title: 'Lagerhalle im Dschungel', chapter: 'Der Dschungel', yours: 'Deine Halle', inYour: 'in deiner Halle', back: 'Zur Halle',
    text: 'Neu gebaut, schon undicht. Lianen im Rack, ein Nachbar mit Papagei und ein Vermieter, über den man nicht spricht.',
    watt: 22080, powerInfo: 'Generator · von Bytero geliehen',
  },
};
const SITE_ORDER = ['garage', 'cellar', 'jungle']; // Reihenfolge der Standorte (Reiseplan)
const CELLAR_PRICE = 200000;       // Rubys, Umzug in den Keller (moveToCellar)
const JUNGLE_TOTAL = 800000;       // Rubys, Umzug in die Dschungelhalle gesamt (vorläufig, baron.js)
const JUNGLE_PRICE = JUNGLE_TOTAL / 4; // davon zahlst du ein Viertel (Sparziel am Ende des Kellers, rund eine halbe Stunde)
const JUNGLE_LOAN = JUNGLE_TOTAL - JUNGLE_PRICE; // den Rest zahlt Bytero: Startwert der Schulden
const FAN_PRICE = 100000;          // Rubys, Standventilator (Renovierung, siehe "Hitze im Keller")
const AC_PRICE = 400000;           // Rubys, Klimaanlage (ebenso)
const CELLAR_SWITCHES = 4;         // so viele Switches müssen dafür voll ausgebaut sein …
const CELLAR_PORTS = 12;           // … mit so vielen Ports
const RACKY_START_BITS = 25000000; // Startkapital beim ersten Rack-Switch (25 MBit)
// Upgrade-Preise je Einschub nach Kaufreihenfolge (1. bis 12. Racky): Neue
// Einschübe holen auf, sind aber nicht geschenkt. Gehört fest zum Einschub (unit.tier).
const RACK_PRICE_FACTORS = [1, 3, 9, 27, 60, 120, 200, 300, 450, 650, 900, 1200, 1600, 2000, 2500, 3000, 3500, 4000];
const RACK2_PRICE_FACTORS = [1, 1.5, 2, 3, 4, 5, 5.5, 6.5, 7, 8, 8.5, 9, 9, 9, 9.5, 9.5, 10, 10]; // dasselbe für den Racky V2
Object.assign(SWITCH_MODELS.racky1, { prices: RACKY_PRICES, priceFactors: RACK_PRICE_FACTORS });
Object.assign(SWITCH_MODELS.racky2, { prices: RACKY2_PRICES, priceFactors: RACK2_PRICE_FACTORS });
Object.assign(SWITCH_MODELS.racky3, { prices: RACKY3_PRICES, priceFactors: RACK2_PRICE_FACTORS });
// Rack-Bonus: Haben mindestens "switches" Einschübe je "ports" Ports, produziert
// das ganze Rack mehr (es gilt die höchste erreichte Stufe)
const RACK_BONUS = [
  { switches: 3, ports: 4, bonus: 0.10 },
  { switches: 3, ports: 8, bonus: 0.25 },
  { switches: 3, ports: 12, bonus: 0.50 },
  { switches: 4, ports: 12, bonus: 0.75 }, // nur im 6-HE-Rack
  { switches: 6, ports: 12, bonus: 1 },    // braucht den Starkstrom im Keller
  { switches: 6, ports: 12, servers: 1, bonus: 1.25 }, // ab hier mit Servern
  { switches: 6, ports: 12, servers: 2, bonus: 1.5 },
  { switches: 6, ports: 12, servers: 3, bonus: 1.75 },
  { switches: 6, ports: 12, servers: 4, bonus: 2 },
  { switches: 8, ports: 12, servers: 4, bonus: 2.25 }, // ab hier nur in der Halle (mehr Switches)
  { switches: 10, ports: 12, servers: 6, bonus: 2.5 },
  { switches: 12, ports: 12, servers: 8, bonus: 3 },
];
/* VLANs (nur Switches mit vlans: true, also der Racky V2): Jeder Port gehört zu
 * einem VLAN und bringt dessen Bonus (perPort) für diesen Switch. Die Einteilung
 * ist frei, kostenlos und jederzeit änderbar. unit.vlans = je Port 0 (ohne) oder
 * die Nummer aus dieser Liste (1 bis 3); es zählen nur gekaufte Ports. */
const VLANS = [
  { id: 'auto', name: 'Produktion', perPort: 0.03, text: 'Produktion dieses Switches' },
  { id: 'customers', name: 'Kunden', perPort: 0.025, text: 'Rubys der Kunden an diesem Switch' },
  { id: 'click', name: 'Klicks', perPort: 0.06, text: 'Bits pro Klick auf diesen Switch' },
];
const VLAN_PURE = 1.25; // Spezialist: alle Ports des Modells in einem VLAN, Bonus × 1,25
/* Aktivitätsleiste (Kapitel 2): Klicks füllen sie, sie verstärkt die Produktion
 * des ganzen Racks (leer = 1x, voll = max). Werte ohne / mit Gadget Klickkombi:
 *   gain     Füllung je Klick (Anteil)
 *   holdMs   so lange nach dem letzten Klick sinkt sie noch nicht
 *   drainMs  danach von voll auf leer */
const ACTIVITY_BASE = { max: 2, gain: 1 / 39, holdMs: 1200, drainMs: 25000 };
const ACTIVITY_COMBO = { max: 2.5, gain: 1 / 27, holdMs: 1200, drainMs: 50000 };
const RACK_PRODUCT = {
  id: 'rack3',
  he: 3,
  name: 'Server-Rack 3 HE',
  description: '19" open frame rack, 3U.',
  rackItem: true,
  kicker: 'Rack · 19"',
  rubyCost: RACK_PRICE,
  offer: {
    specs: [
      '<b>3 Höheneinheiten</b> für Rack-Switches',
      'Offener 19"-Rahmen mit Standfüßen',
      'Wird auf den markierten Platz in deiner Garage gestellt',
    ],
    warn: 'Nur mit eigener Garage (nach dem Verkauf des V3)',
  },
  confirmText: 'Wirklich kaufen und in der Garage aufstellen? Dafür werden <b>{price}</b> abgebucht.',
  shop: {
    slug: 'server-rack-3he',
    tagline: 'Das Fundament für dein erstes Rechenzentrum.',
    long: [
      'Ein solides, offenes 19"-Rack mit drei Höheneinheiten – klein genug für die Garage, groß genug für deine ersten Rack-Switches.',
      'Stell es auf den markierten Platz und schieb deine Switches hinein. Jeder Einschub läuft für sich und steigert die Produktion deiner Basis.',
    ],
    specs: [
      ['Höheneinheiten', '3 HE'],
      ['Bauform', 'Offener 19"-Rahmen'],
      ['Aufstellort', 'Deine Garage'],
    ],
  },
};
const RACK6_PRODUCT = {
  id: 'rack6',
  he: 6,
  name: 'Server-Rack 6 HE',
  description: '19" open frame rack, 6U.',
  rackItem: true,
  kicker: 'Rack · 19"',
  rubyCost: RACK6_PRICE,
  prices: RACK6_PRICES,
  cellarCap: 2,
  // Im Keller: dasselbe Rack noch einmal, es ersetzt nichts (getShopInfo)
  cellar: {
    offer: {
      specs: [
        '<b>6 weitere Höheneinheiten</b>',
        'Kommt auf einen freien Stellplatz <b>deiner Wahl</b>',
        'Kommt leer, nichts wird ersetzt',
        'Ab dem zweiten Rack gibt es <b>Server</b> im Shop',
      ],
      warn: 'Im Keller ist Platz für zwei Racks',
    },
    confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht.',
    long: [
      'Das gleiche Rack wie dein jetziges, nur leer. Wo es steht, entscheidest du.',
      'Was hineinkommt, auch: Switches, Server und Patchpanels lassen sich jederzeit umbauen. Dein Rücken wurde dazu nicht befragt.',
    ],
    specs: [
      ['Höheneinheiten', '6 HE'],
      ['Bauform', 'Offener 19"-Rahmen'],
      ['Ersetzt', 'Nichts'],
      ['Aufstellort', 'Dein Keller'],
    ],
  },
  // In der Halle: Hochrack 12 HE (getShopInfo, Preise RACK12_PRICES, Aufbau racks.js HALL_COLUMNS)
  hall: {
    name: 'Hochrack 12 HE',
    he: 12,
    description: '19" open frame rack, 12U.',
    prices: RACK12_PRICES,
    offer: {
      specs: [
        '<b>12 Höheneinheiten</b>, doppelt so hoch',
        'Ersetzt eins deiner 6-HE-Racks, <b>alles darin zieht mit um</b>',
        'Oder kommt auf den freien dritten Platz',
        'Trägt zwei Patchpanels',
      ],
      warn: 'In der Halle ist Platz für drei Hochracks',
    },
    confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Danach wählst du, wo es hinkommt.',
    long: [
      'In der Halle ist Platz nach oben. Bis zur Decke, wenn man Dieter fragt. Das Hochrack nutzt ihn: zwölf Höheneinheiten auf derselben Fläche.',
      'Es ersetzt ein altes 6-HE-Rack, Switches, Server und Kunden ziehen mit. Das alte Rack nimmt Dieter. Was er damit macht, willst du nicht wissen.',
    ],
    specs: [
      ['Höheneinheiten', '12 HE'],
      ['Bauform', 'Offener 19"-Rahmen'],
      ['Ersetzt', 'Ein Server-Rack 6 HE'],
      ['Aufstellort', 'Deine Halle'],
    ],
  },
  offer: {
    specs: [
      '<b>6 Höheneinheiten</b>, doppelt so viel Platz',
      'Ersetzt dein 3-HE-Rack',
      'Switches, Patchpanel, Kabel und Kunden <b>ziehen mit um</b>',
      'Trägt auch das Patchpanel 12',
    ],
    warn: 'Nur mit einem voll belegten 3-HE-Rack',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Das neue Rack ersetzt dein 3-HE-Rack, alles darin zieht mit um.',
  shop: {
    slug: 'server-rack-6he',
    tagline: 'Sechs Höheneinheiten. Füllen musst du sie selbst.',
    long: [
      'Dein kleines Rack ist voll? Das Server-Rack 6 HE steht auf demselben Platz und bietet doppelt so viele Höheneinheiten.',
      'Beim Aufbau wandert alles hinüber: Deine Switches behalten ihre Ports und Upgrades, deine Kunden bleiben online. Prüf vorher, ob deine Steckdose mithält.',
    ],
    specs: [
      ['Höheneinheiten', '6 HE'],
      ['Bauform', 'Offener 19"-Rahmen'],
      ['Ersetzt', 'Server-Rack 3 HE'],
      ['Aufstellort', 'Deine Garage'],
    ],
  },
};
const RACK_PRODUCTS = [RACK_PRODUCT, RACK6_PRODUCT];
// die Rack-Switch-Reihe, die schon im Shop steht (Reihenfolge der Kacheln)
const RACKY_MODELS = ['racky1', 'racky2', 'racky3'];

/* Patchpanel (Kapitel 2, siehe "Kunden"): weiße Zusatz-HE oben auf dem Rack,
 * hinein passt nur das Patchpanel. Das größere ersetzt das kleine (upgradePanel). */
const PANEL_PRICE = 12000;         // Rubys, 6 Anschlüsse
const PANEL12_PRICES = [35000, 150000, 300000, 450000, 650000, 900000, 1200000, 1600000]; // Rubys, 12 Anschlüsse: eins je Rack (im Keller zwei)
const PANEL12_PRICE = PANEL12_PRICES[0];
/* Bauarten: Zahl der Anschlüsse, davon je HE (per, von oben verteilt), Mitte des
 * ersten und Abstand (% der Panel-Breite). Größe der Anschlüsse, Stecker, Kabel
 * und Schilder folgt aus dem Abstand. */
const PANEL_MODELS = {
  patch6: { jacks: 6, per: 2, x: 50, step: 8 },
  patch12: { jacks: 12, per: 3, x: 20, step: 6.4 },
};
const CUSTOMER_PAY_S = 60;         // alle 60 s zahlt jeder Kunde
const CUSTOMER_OFFERS = 3;         // so viele Anfragen warten höchstens
const CUSTOMER_NEXT_MS = [35000, 70000];      // Abstand zwischen zwei Anfragen (geteilt durch die Zahl der Panels)
const CUSTOMER_ROTATE_MS = 8 * 60000;         // danach macht eine alte Anfrage Platz
// Stammkunden: Sterne nach Minuten am Netz (nur Spielzeit), bonus = Aufschlag auf die Rubys
const CUSTOMER_STARS = [
  { minutes: 10, bonus: 0.10 },
  { minutes: 30, bonus: 0.25 },
  { minutes: 90, bonus: 0.50 },
];
/* Kundenarten, klein nach groß:
 *   ports       so viele Ports braucht der Racky, an dem er hängt
 *   rubies      Rubys je Minute (von, bis)
 *   cats        verlangte Kabel (Stufe in CABLE_PRODUCTS); wer mehr verlangt, zahlt mehr
 *   bitSeconds  Download je Minute: so viele Sekunden der Rack-Produktion
 *   vlan        so viele Ports im Kunden-VLAN braucht der Switch (nur Racky V2)
 *   quotes      Spruch je Name (Anfrage und Karte) */
const CUSTOMER_TYPES = [
  { id: 'home', label: 'Haushalt', ports: 1, cats: [0], rubies: [8, 12], bitSeconds: 1, color: '#60a5fa',
    names: ['Nachbarin Rosi', 'WG im 2. Stock', 'Familie Berger', 'Opa Franz', 'Studentin Mia', 'Hausmeister Kurt'] },
  { id: 'gamer', label: 'Gamer', ports: 4, cats: [1, 2], rubies: [18, 26], bitSeconds: 1.5, color: '#c084fc',
    names: ['LagKiller99', 'PixelPaula', 'NoobMaster', 'StreamerTom', 'ClanWolf', 'SpeedrunSam'] },
  { id: 'shop', label: 'Geschäft', ports: 8, cats: [1, 2], rubies: [36, 48], bitSeconds: 2, color: '#4ade80',
    names: ['Café Krümel', 'Bäckerei Sonne', 'Pizzeria Luigi', 'Friseur Schnipp', 'Buchladen Seite 7', 'Radwerkstatt Kette',
      'Metzgerei Wurstcase', 'Optiker Durchblick', 'Blumen Verwelkt', 'Schlüsseldienst Dietrich', 'Tattoo Schmerzlos', 'Kiosk Immerzu'] },
  { id: 'firm', label: 'Firma', ports: 12, cats: [2, 3], rubies: [64, 84], bitSeconds: 3, color: '#fbbf24',
    names: ['Kanzlei Huber', 'Logistik Nord', 'Filmstudio Klappe', 'Architekten Plan B', 'Praxis Dr. Wolf', 'Agentur Weitblick',
      'Spedition Irgendwann', 'Bauträger Risse', 'Labor Ups', 'Druckerei Papierstau', 'Statik Pi mal Daumen', 'Security Passwort123'] },
  // Die Büros über dem Keller
  { id: 'corp', label: 'Großkunde', ports: 8, vlan: 8, cats: [3], rubies: [130, 170], bitSeconds: 4, color: '#f472b6',
    names: ['Kanzlei Streit & Partner', 'Versicherung Restrisiko', 'Steuerbüro Grauzone', 'Bestattungen Endlich Ruhe', 'Inkasso Freundlich', 'Beratung Heiße Luft',
      'Immobilien Aussichtslos', 'Eventagentur Letzte Runde', 'Coaching Burnout & Söhne', 'Pharma Nebenwirkung', 'Wachschutz Augenzu', 'Headhunter Kopf & Kragen'],
    quotes: {
      'Kanzlei Streit & Partner': 'Wir verklagen dich nur bei Ausfall.',
      'Versicherung Restrisiko': 'Dein Keller ist nicht versichert. Wir haben nachgesehen.',
      'Steuerbüro Grauzone': 'Alles legal. Frag bitte nicht nach.',
      'Bestattungen Endlich Ruhe': 'Unsere Kunden haben sich noch nie beschwert.',
      'Inkasso Freundlich': 'Wir wissen, wo du wohnst. Direkt unter uns.',
      'Beratung Heiße Luft': 'Wir raten dir, die Hälfte der Belegschaft zu entlassen. Du bist allein? Schade.',
      'Immobilien Aussichtslos': 'Hübscher Keller. Wir hätten da schon einen Nachmieter.',
      'Eventagentur Letzte Runde': 'Wir feiern, bis einer umfällt. Meistens der Server.',
      'Coaching Burnout & Söhne': 'Schlaf ist eine Ausrede. Sagte unser Gründer. Früher.',
      'Pharma Nebenwirkung': 'Bei Störungen fragen Sie bitte unseren Anwalt.',
      'Wachschutz Augenzu': 'Dein Passwort ist schwach. Dein Türschloss auch.',
      'Headhunter Kopf & Kragen': 'Wir suchen gerade jemanden für deinen Job. Hast du das noch nicht gehört?',
    } },
];
const PANEL_PRODUCT = {
  id: 'patch6',
  rackHe: 3, // braucht mindestens ein Rack dieser Größe
  name: 'Patchpanel +1 HE',
  description: '19" patch panel, 6 ports, add-on unit.',
  panelItem: true,
  kicker: 'Rack-Erweiterung',
  rubyCost: PANEL_PRICE,
  offer: {
    specs: [
      '<b>6 Anschlüsse</b> für zahlende Kunden, 1 Cat5-Kabel liegt bei',
      '<b>Weiße Zusatz-HE</b> oben auf dem Rack, nur fürs Patchpanel',
      'Jeder Racky versorgt 2 Anschlüsse',
      'Kunden zahlen jede Minute Rubys',
    ],
    warn: 'Ein Patchpanel je Rack',
  },
  confirmText: 'Wirklich kaufen und oben aufs Rack setzen? Dafür werden <b>{price}</b> abgebucht.',
  shop: {
    slug: 'patchpanel-1he',
    tagline: 'Deine Leitung zu den ersten zahlenden Kunden.',
    long: [
      'Das Patchpanel sitzt in einer eigenen, weißen Höheneinheit oben auf deinem Server-Rack. Dort passt wirklich nur das Patchpanel hinein, deine Switches behalten ihre Plätze.',
      'Steck die LAN-Kabel deiner Kunden ein: Sie laden über deine Switches herunter, bringen Bits und zahlen jede Minute Rubys. Je mehr Ports ein Switch hat, desto größere Kunden schafft er.',
    ],
    specs: [
      ['Bauform', '19", 1 HE (weiß), nur Patchpanel'],
      ['Anschlüsse', '6 (2 je Racky)'],
      ['Passt auf', 'Server-Rack 3 HE und 6 HE'],
    ],
  },
};
const PANEL12_PRODUCT = {
  id: 'patch12',
  rackHe: 6,
  name: 'Patchpanel 12',
  description: '19" patch panel, 12 ports, add-on unit.',
  panelItem: true,
  kicker: 'Rack-Erweiterung',
  rubyCost: PANEL12_PRICE,
  prices: PANEL12_PRICES,
  cellarCap: 2,
  // Im Keller, sobald schon eins da ist: ein weiteres (getShopInfo)
  cellar: {
    offer: {
      specs: [
        '<b>12 weitere Anschlüsse</b>, also mehr Kunden',
        'Kommt oben auf ein Rack <b>deiner Wahl</b>',
        'Je 3 Anschlüsse hängen an HE 1 bis 4, egal ob dort ein Switch oder ein Server steckt',
        'Kabel und Anfragen teilen sich alle Patchpanels',
      ],
      warn: 'Jedes Rack trägt ein Patchpanel',
    },
    confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht.',
    long: [
      'Noch einmal das Patchpanel 12, diesmal für ein anderes Rack. Deine bisherigen Kunden bleiben, wo sie sind.',
      'Mehr Kunden heißt mehr Rubys und mehr Leute, die sich beschweren können.',
    ],
    specs: [
      ['Bauform', '19", 1 HE (weiß), nur Patchpanel'],
      ['Anschlüsse', '12 (3 je HE)'],
      ['Passt auf', 'Server-Rack 6 HE'],
      ['Ersetzt', 'Nichts'],
    ],
  },
  offer: {
    specs: [
      '<b>12 Anschlüsse</b>, doppelt so viele Kunden',
      'Jeder Racky versorgt <b>3 Anschlüsse</b>, bis zu 4 Rackys',
      'Ersetzt dein kleines Patchpanel',
      'Kunden, Sterne und Kabel <b>ziehen mit um</b>',
    ],
    warn: 'Braucht das Server-Rack 6 HE',
  },
  confirmText: 'Wirklich kaufen und oben aufs Rack setzen? Dafür werden <b>{price}</b> abgebucht. Deine Kunden und Kabel ziehen mit um.',
  shop: {
    slug: 'patchpanel-12',
    tagline: 'Doppelt so viele Leitungen auf derselben Höhe.',
    long: [
      'Das Patchpanel 12 sitzt in derselben weißen Höheneinheit wie dein bisheriges, nur dichter bestückt: zwölf Anschlüsse statt sechs.',
      'Jeder Racky versorgt damit drei Kunden statt zwei. Wer schon online ist, bleibt online und behält seine Sterne.',
    ],
    specs: [
      ['Bauform', '19", 1 HE (weiß), nur Patchpanel'],
      ['Anschlüsse', '12 (3 je Racky)'],
      ['Passt auf', 'Server-Rack 6 HE'],
      ['Ersetzt', 'Patchpanel +1 HE'],
    ],
  },
};
const PANEL_PRODUCTS = [PANEL_PRODUCT, PANEL12_PRODUCT];
const getPanelSpec = (item) => PANEL_MODELS[item.id];
/* Patchkabel (Shop-Seite "Zubehör", siehe "Patchpanel-Ansicht"): beliebig oft
 * kaufbar, landen im Inventar. Je Farbe eine Geschwindigkeit. */
const CABLE_PRODUCTS = [
  // langsam nach schnell; die Stelle in der Liste ist die Stufe (level).
  // Die IDs heißen nach der Farbe, damit alte Spielstände weiter passen.
  ['blue', 'Blau', '#3b82f6', 'Cat5', '100 Mbit/s', 150],
  ['green', 'Grün', '#22c55e', 'Cat5e', '1 Gbit/s', 400],
  ['red', 'Rot', '#ef4444', 'Cat6', '10 Gbit/s', 1000],
  ['yellow', 'Gelb', '#facc15', 'Cat8', '40 Gbit/s', 2000],
].map(([key, label, color, cat, speed, price], level) => ({
  id: `cable-${key}`,
  name: `Patchkabel ${cat}`,
  description: `RJ45 patch cable, ${cat}, ${speed}.`,
  cableItem: true,
  level,
  cat,
  speed,
  color,
  kicker: 'Zubehör · RJ45',
  rubyCost: price,
  offer: {
    specs: [`<b>${cat}</b> mit bis zu ${speed}`, 'Passt in jeden Anschluss deines Patchpanels', 'Jeder Kunde braucht sein eigenes, genügend schnelles Kabel', 'Landet im Inventar unter deinem Patchpanel'],
    warn: 'Nur mit Patchpanel',
  },
  confirmText: 'Wirklich kaufen? Dafür werden <b>{price}</b> abgebucht. Das Kabel landet in deinem Inventar.',
  shop: {
    slug: `patchkabel-${key}`,
    tagline: `Netzwerkkabel bis ${speed} zum Selberstecken.`,
    long: ['Zieh das Kabel in der Ansicht des Patchpanels mit der Maus aus dem Inventar in einen freien Anschluss. Herausziehen geht genauso.', 'Manche Kunden verlangen ein schnelles Kabel. Ein schnelleres als verlangt passt immer, ein langsameres nicht.'],
    specs: [['Kategorie', cat], ['Tempo', `bis ${speed}`], ['Stecker', 'RJ45'], ['Farbe', label]],
  },
}));
// alles, was es ab der Garage im Shop gibt (Reihenfolge der Kacheln)
const getRackProducts = () => [...RACK_PRODUCTS, ...PANEL_PRODUCTS, ...RACKY_MODELS.map((id) => SWITCH_MODELS[id]), SERVER_PRODUCT, ...DEVICE_PRODUCTS, ...CABLE_PRODUCTS, ...DISK_PRODUCTS, UPS_BATTERY_PRODUCT];

const SWITCH_ORDER = ['v1', 'v2', 'v3'];

// Spielstände ab dieser Balance-Version haben V2-Upgrades zu V2-Preisen gekauft
// (ältere V2-Spielstände werden beim Laden angepasst, siehe loadGame)
const BALANCE_VERSION = 2;

// Wie oft (in Millisekunden) die automatische Produktion berechnet wird
const TICK_INTERVAL = 100;

// Wie oft (in Millisekunden) automatisch gespeichert wird
const SAVE_INTERVAL = 5000;

/*
 * Klick-Effekte (Cosmetics): alle Designs des Kreiseffekts beim Klicken.
 * Sie erscheinen im Register "Cosmetics" (Vorschau + Auswahl).
 * Jeder Effekt besteht aus Ebenen ("layers"), die nacheinander gezeichnet
 * werden – verfügbare Bausteine siehe CLICK_FX_LAYERS (Abschnitt
 * "Klick-Effekte (Cosmetics)"): glow, ring, flash, sparks, bolts, plasma,
 * pixels, brackets, scanline, polygon, glyphs, radar, blips, glitch, shards.
 * Größen- und Zeitangaben der Ebenen: delay (ms), scale (Anteil der Größe),
 * color (sonst die Effektfarbe), count (Anzahl Teilchen) …
 * free: true = ohne Freischaltung verfügbar (vorerst sind alle kostenlos).
 * snapshotAt: Zeitpunkt (Anteil der Dauer) für das Standbild im Kärtchen.
 */
const DEFAULT_CLICK_EFFECT = 'standard';

const CLICK_EFFECTS = {
  standard: {
    name: 'Datenimpuls',
    description: 'Weicher Lichtimpuls mit feinem Ring – der Klassiker.',
    color: '#22d3ee', accent: '#a5f3fc', size: 92, duration: 560, free: true, snapshotAt: 0.18,
    layers: [{ type: 'glow' }, { type: 'ring' }],
  },
  neon: {
    name: 'Neon-Ringe',
    description: 'Drei Neonringe in Pink, Violett und Cyan laufen nacheinander aus.',
    color: '#f472b6', accent: '#fdf2f8', size: 112, duration: 720, free: true,
    layers: [
      { type: 'glow', opacity: 0.4 },
      { type: 'ring', width: 0.05, color: '#f472b6' },
      { type: 'ring', width: 0.045, color: '#c084fc', delay: 90, scale: 0.84 },
      { type: 'ring', width: 0.04, color: '#22d3ee', delay: 180, scale: 0.68 },
    ],
  },
  lightning: {
    name: 'Elektroblitz',
    description: 'Gezackte Blitze schlagen flackernd aus dem Klickpunkt.',
    color: '#60a5fa', accent: '#eff6ff', size: 124, duration: 540, free: true,
    layers: [{ type: 'flash', scale: 0.55 }, { type: 'bolts', count: 6 }, { type: 'sparks', count: 6, distance: 0.5, size: 3 }],
  },
  plasma: {
    name: 'Plasma-Welle',
    description: 'Eine wirbelnde Plasmawelle in Violett breitet sich aus.',
    color: '#a855f7', accent: '#f0abfc', size: 130, duration: 860, free: true, snapshotAt: 0.28,
    layers: [{ type: 'glow', opacity: 0.5 }, { type: 'plasma' }, { type: 'ring', width: 0.035, color: '#f0abfc', delay: 140, scale: 0.92 }],
  },
  gold: {
    name: 'Goldener Impuls',
    description: 'Warmer Goldschein mit kräftigem Ring und Funkenregen.',
    color: '#fbbf24', accent: '#fff7d6', size: 106, duration: 660, free: true, snapshotAt: 0.2,
    layers: [{ type: 'glow', opacity: 0.85 }, { type: 'ring', width: 0.09 }, { type: 'sparks', count: 10, distance: 0.55, color: '#fde68a' }],
  },
  pixel: {
    name: 'Pixelring',
    description: 'Digitale Pixel springen stufenweise nach außen – wie ein 8-Bit-Signal.',
    color: '#4ade80', accent: '#dcfce7', size: 108, duration: 620, free: true,
    layers: [{ type: 'pixels', count: 16 }, { type: 'pixels', count: 8, scale: 0.55, delay: 70, color: '#dcfce7' }],
  },
  explosion: {
    name: 'Energieexplosion',
    description: 'Greller Blitz, Druckwelle und glühende Trümmer.',
    color: '#fb923c', accent: '#fff7ed', size: 144, duration: 780, free: true, snapshotAt: 0.26,
    layers: [
      { type: 'flash', scale: 0.6 },
      { type: 'glow', opacity: 0.9, color: '#f97316' },
      { type: 'ring', width: 0.14, color: '#fdba74' },
      { type: 'sparks', count: 14, distance: 0.62, size: 4, color: '#fed7aa' },
    ],
  },
  scanner: {
    name: 'Zielscanner',
    description: 'Zielklammern rasten ein, ein Scanstrahl tastet die Stelle ab.',
    color: '#2dd4bf', accent: '#ccfbf1', size: 96, duration: 760, free: true,
    layers: [{ type: 'brackets' }, { type: 'scanline' }, { type: 'glow', opacity: 0.3, delay: 380, scale: 0.8 }],
  },
  hexshield: {
    name: 'Hex-Schild',
    description: 'Zwei Sechseck-Schilde bauen sich gegenläufig auf.',
    color: '#38bdf8', accent: '#e0f2fe', size: 114, duration: 720, free: true,
    layers: [
      { type: 'glow', opacity: 0.4 },
      { type: 'polygon', sides: 6, spin: 30 },
      { type: 'polygon', sides: 6, rotate: 30, spin: -30, delay: 110, scale: 0.68, width: 1.8, color: '#e0f2fe' },
    ],
  },
  binary: {
    name: 'Binär-Burst',
    description: 'Nullen und Einsen sprühen aus dem Klick.',
    color: '#22c55e', accent: '#dcfce7', size: 120, duration: 820, free: true,
    layers: [{ type: 'glow', opacity: 0.3 }, { type: 'glyphs', count: 8 }],
  },
  radar: {
    name: 'Radar',
    description: 'Ein Radarstrahl dreht eine Runde und markiert Ziele.',
    color: '#34d399', accent: '#d1fae5', size: 116, duration: 920, free: true,
    layers: [{ type: 'radar' }, { type: 'ring', width: 0.025, opacity: 0.6 }, { type: 'blips', count: 3 }],
  },
  glitch: {
    name: 'Glitch',
    description: 'RGB-Versatz und flackernde Störstreifen.',
    color: '#f43f5e', accent: '#22d3ee', size: 104, duration: 540, free: true,
    layers: [{ type: 'glitch' }],
  },
  crystal: {
    name: 'Kristallsplitter',
    description: 'Eisige Kristallsplitter zerspringen in alle Richtungen.',
    color: '#a5b4fc', accent: '#ffffff', size: 118, duration: 700, free: true,
    layers: [{ type: 'glow', opacity: 0.45 }, { type: 'polygon', sides: 4, width: 1.8, scale: 0.7 }, { type: 'shards', count: 8 }],
  },
};
/*
 * Liste aller Upgrades.
 * Neue Upgrades kannst du einfach hier hinzufügen.
 *
 * type:   'portSpeed' = erhöht die Geschwindigkeit aller Ports
 *         'portCount' = fügt dem Switch einen Port hinzu
 *         'click'     = erhöht die Bits pro Klick um "amount"
 *         'auto'      = erzeugt zusätzlich "amount" Bit/s
 *         Prozent-Upgrades ("amount" = Anteil je Kauf, 0.05 = +5 %):
 *         'portEfficiency' = mehr Leistung für jeden Port (Goldkontakte)
 *         Automatik (zahlen in den gemeinsamen Automatik-Bonus ein):
 *         'portBoost'   = CPU-Upgrade
 *         'autoBoost'   = Aktive Kühlung
 *         'globalBoost' = Firmware (zusätzlich: Bits pro Klick)
 *         Verrechnung (siehe getBitsPerSecond / getBitsPerClick):
 *          - Port-Leistung = Ports × Port-Tempo × Goldkontakte  ("Ports")
 *          - Automatik-Bonus: CPU + Kühlung + Firmware ergeben einen Rohwert R,
 *            der durch die eingebauten Ports begrenzt wird (getAutoBonus):
 *              Grenze G = Ports × autoPerPort (V1 25 %, V2 15 % je Port)
 *              Bonus    = G × R / (R + G)      (nähert sich G weich an)
 *            Ohne Port gibt es also keinen Bonus, jeder Port hebt die Grenze.
 *          - Bits/s     = Port-Leistung × (1 + Automatik-Bonus)
 *            -> Ports liefern immer mindestens 1 / (1 + G) der Produktion
 *               (bei voll ausgebautem V1/V2: mindestens 40 %)
 *          - Bits/Klick = (1 + Klick-Upgrades) × Firmware
 *          - Stufen DESSELBEN Upgrades addieren sich: 5 × CPU = +25 % Rohwert
 *          - Boosts (WinkeKatze, Energy Wheel) und Klickkombi kommen danach
 *            noch obendrauf.
 * maxLevel:    (optional) wie oft das Upgrade höchstens gekauft werden kann
 * models:      (optional) nur an diesen Switch-Modellen verfügbar, z. B. ['v1']
 * priceGrowth: (optional) eigene Preissteigerung pro Kauf
 * priceEscalation: (optional) lässt die Preissteigerung selbst mit jedem Kauf
 *              wachsen – für seltene Meilenstein-Upgrades (siehe getCostAtLevel);
 *              unter 1 schrumpft sie stattdessen (V3: 23 Zusatzports)
 *
 * Preisgestaltung (per Simulation abgestimmt, Spieler mit 0,5–3 Klicks/s):
 *  - Normale Upgrades: Startpreis ≈ Zuwachs × 20–50 s Amortisation, danach
 *    +11–14 % pro Stufe. Anfangs alle paar Sekunden ein Kauf, später alle
 *    paar Minuten – ohne dass der Fortschritt komplett einbricht.
 *  - Ports: seltene Meilensteine. Jeder Port kostet ein Vielfaches des
 *    vorherigen, und dieses Vielfache wächst (×5,5 / ×6,3 / ×7,3 / ×8,4).
 *    Port 2 nach ca. 7–15 min, Port 4 nach ca. ½–1 h, Port 6 ist ein
 *    Langzeitziel von mehreren Stunden.
 * unlock:      Freischaltbedingung – das Upgrade erscheint erst im Shop, wenn
 *              BEIDES erfüllt ist:
 *                bits:      so viele Bits insgesamt verdient (Bit-Meilenstein;
 *                           Ausgeben macht ihn nicht rückgängig)
 *                purchases: so viele Upgrade-Stufen insgesamt gekauft
 *              Ohne Angabe ist das Upgrade sofort sichtbar.
 *
 * Regelwerk der Freischaltung (siehe checkUnlocks):
 *  - Immer nur EIN neues Upgrade auf einmal, frühestens UNLOCK_GAP_MS nach dem
 *    vorigen. Sind mehrere Bedingungen erfüllt, kommt das mit dem kleinsten
 *    Bit-Meilenstein zuerst; die anderen folgen nacheinander.
 *  - Einmal freigeschaltet bleibt freigeschaltet (wird gespeichert). Bereits
 *    gekaufte Upgrades sind immer sichtbar.
 *  - Reihenfolge und Zeitpunkte (Simulation, Spieler mit 1 / 2 Klicks/s):
 *      1. Besserer Netzwerkport    sofort                – das erste Ziel
 *      2. Port-Geschwindigkeit       150 Bits,  2 Käufe  (≈ 1:00 / 0:36)
 *      3. High-End-Switch          2.500 Bits, 10 Käufe  (≈ 4:40 / 2:35)
 *      4. CPU-Upgrade              6.000 Bits, 16 Käufe  (≈ 7:00 / 3:45)
 *      5. Zusätzlicher Port        9.000 Bits, 20 Käufe  (≈ 8:10 / 4:25)
 *      6. Aktive Kühlung          20.000 Bits, 26 Käufe  (≈ 11:10 / 6:00)
 *      7. Firmware-Update        100.000 Bits, 45 Käufe  (spät, Langzeitziel)
 *    Die Prozent-Upgrades erscheinen erst, wenn es genug Port-Produktion zum
 *    Verstärken gibt. Port 2 wird nach ca. 9–13 Minuten gekauft, Port 4 nach
 *    ca. 25–40 Minuten. Dazu kommen die Gadgets (10.000 / 100.000 Bits).
 *  - Neue Upgrades: einfach mit "unlock" eintragen. Den Bit-Meilenstein etwa
 *    beim 1,5- bis 2-Fachen des Startpreises ansetzen, damit das Upgrade bald
 *    nach dem Erscheinen auch kaufbar ist.
 */
const UPGRADES = [
  /*
   * Start-Upgrade (rot): Ein neues Spiel beginnt mit einem Switch ohne aktiven
   * Port. Erst "Der erste Port" (25 Bits, einmalig) schaltet Port Fa0/1 frei –
   * vorher ist kein anderes Upgrade (und kein Gadget) sichtbar oder kaufbar.
   * Nach dem Kauf verschwindet die Karte. Ältere Spielstände hatten Port 1
   * schon immer und gelten beim Laden als "gekauft" (siehe loadGame).
   * Der Kauf zählt nicht zu den "purchases" der Freischaltregeln – so bleibt
   * das Tempo der übrigen Freischaltungen wie bisher.
   */
  {
    id: 'firstPort',
    name: 'Der erste Port',
    description: 'Dein Switch ist noch tot: Schalte den ersten Ethernet-Port frei – damit beginnt dein Netzwerk Bits zu übertragen.',
    baseCost: 25,
    type: 'firstPort',
    category: 'start',
    maxLevel: 1,
    starter: true,
    ruby: 30, // Rubys je Stufe (siehe RUBY-Wert unten)
  },
  {
    id: 'portSpeed',
    name: 'Port-Geschwindigkeit',
    description: 'Schnellere Übertragung – gilt für alle Ports gleichzeitig.',
    baseCost: 250,
    priceGrowth: 1.14, // wirkt auf alle Ports -> etwas steiler als Klick-Upgrades
    type: 'portSpeed',
    ruby: 4,
    unlock: { bits: 150, purchases: 2 },    // 2. Freischaltung
  },
  {
    id: 'extraPort',
    name: 'Zusätzlicher Port',
    description: 'Erweitert den Switch um einen weiteren Ethernet-Port.',
    // Seltener Meilenstein: 4.000 / 22.000 / 139.150 / ≈1,01 Mio. / ≈8,47 Mio. Bits
    baseCost: 4000,
    priceGrowth: 5.5,
    priceEscalation: 1.15,
    type: 'portCount',
    ruby: 50, // jeder neue Port ist ein großer Ausbauschritt
    maxLevel: SWITCH_MODELS.v1.ports - START_PORTS, // V2: 9 (siehe SWITCH_MODELS)
    unlock: { bits: 9000, purchases: 20 },  // 5. Freischaltung (Langzeitziel)
  },
  /*
   * Goldkontakte (Port-Upgrade, orange): macht jeden eingebauten Port
   * prozentual effizienter – auch alle künftigen Ports. Stufen addieren sich
   * (5 × 10 % = +50 %). Wirkt direkt auf die Port-Leistung und wird damit
   * auch vom Automatik-Bonus (CPU, Kühlung, Firmware) weiter verstärkt.
   * V2: stärker (+35 % je Stufe) und teurer, siehe SWITCH_MODELS.v2.
   */
  {
    id: 'goldContacts',
    name: 'Goldkontakte',
    description: 'Bessere Übertragung und weniger Störeinfluss.',
    baseCost: 2000,
    priceGrowth: 1.3,
    type: 'portEfficiency',
    ruby: 5,
    amount: 0.1,                              // +10 % Port-Leistung je Kauf
    unlock: { bits: 30000, purchases: 30 },   // nach der Kühlung
  },
  /*
   * SFP-Modul (Port-Upgrade, orange, nur am SculptNet V3): steckt ein
   * Glasfaser-Modul in einen der 4 SFP-Steckplätze. Jedes Modul steigert die
   * gesamte automatische Produktion um +50 % (Stufen addieren sich: 4 Module
   * = ×3). Erscheint erst ab 12 eingebauten Ports (unlock.ports); seltener,
   * teurer Meilenstein mit stark steigendem Preis.
   */
  {
    id: 'sfp',
    name: 'SFP-Modul',
    description: 'Ein Glasfaser-Uplink für einen SFP-Steckplatz – mehr Durchsatz für das ganze Netzwerk.',
    baseCost: 2e14,                            // 200 TBit, 800 TBit, 3,2 PBit, 12,8 PBit
    priceGrowth: 4,
    type: 'uplink',
    ruby: 100,
    amount: 0.5,                               // +50 % gesamte Produktion je Modul
    maxLevel: MAX_SFP_SLOTS,
    models: ['v3'],
    unlock: { bits: 1e14, purchases: 60, ports: 12 },
  },
  {
    id: 'port',
    name: 'Besserer Netzwerkport',
    description: 'Schnellere Ports übertragen mehr Daten bei jedem Klick.',
    baseCost: 60,
    priceGrowth: 1.12,
    type: 'click',
    amount: 1,
    ruby: 1, // günstiges Klick-Upgrade: kleinster Ausbauschritt
    unlock: { bits: 0, purchases: 0 },      // 1. von Anfang an sichtbar
  },
  {
    id: 'highend',
    name: 'High-End-Switch',
    description: 'Enterprise-Hardware mit deutlich mehr Durchsatz – stärkt jeden Klick massiv.',
    baseCost: 750,
    priceGrowth: 1.13,
    type: 'click',
    amount: 5,
    ruby: 2,
    unlock: { bits: 2500, purchases: 10 },  // 3. Freischaltung
  },
  /*
   * Automatische Produktion (gelb): drei Prozent-Upgrades. Sie ersetzen den
   * früheren Netzwerkserver (siehe REMOVED_UPGRADES). Sie verstärken die
   * Port-Leistung über den gemeinsamen Automatik-Bonus, dessen Grenze mit
   * jedem eingebauten Port wächst (siehe getAutoBonus) – so können sie die
   * Ports nie ersetzen. Preise steigen steiler als bei den anderen Upgrades
   * (+40 / +45 / +60 % je Kauf; per Simulation abgestimmt).
   */
  {
    id: 'cpu',
    name: 'CPU-Upgrade',
    description: 'Ein schnellerer Prozessor im Switch verstärkt die Ports – je mehr Ports eingebaut sind, desto mehr holt er heraus.',
    baseCost: 400,
    priceGrowth: 1.4,
    type: 'portBoost',
    category: 'auto',
    ruby: 5,
    amount: 0.05,                           // +5 % Automatik-Bonus (Rohwert) je Kauf
    unlock: { bits: 6000, purchases: 16 },  // 4. Freischaltung
  },
  {
    id: 'cooling',
    name: 'Aktive Kühlung',
    description: 'Lüfter und Kühlkörper halten die Hardware kühl – die Ports laufen schneller, je mehr Ports, desto stärker.',
    baseCost: 2000,
    priceGrowth: 1.45,
    type: 'autoBoost',
    category: 'auto',
    ruby: 6,
    amount: 0.1,                            // +10 % Automatik-Bonus (Rohwert) je Kauf
    unlock: { bits: 20000, purchases: 26 }, // 6. Freischaltung
  },
  {
    id: 'firmware',
    name: 'Firmware-Update',
    description: 'Optimierte Software für das ganze Netzwerk – Klicks und Übertaktung profitieren.',
    baseCost: 25000,
    priceGrowth: 1.6,
    type: 'globalBoost',
    category: 'auto',
    ruby: 12, // wirkt auf das ganze Netzwerk
    amount: 0.02,                           // +2 % Bits pro Klick und +2 % Automatik-Bonus (Rohwert) je Kauf
    unlock: { bits: 100000, purchases: 45 }, // 7. Freischaltung (Langzeitziel)
  },
];

/*
 * Entfernte Upgrades. Spielstände, die sie noch enthalten, bekommen beim
 * Laden alle dafür ausgegebenen Bits zurück (die gekauften Stufen entfallen).
 * legacy: Startpreis und Wachstum vor dem überarbeiteten Preissystem (für
 * sehr alte Spielstände ohne Statistik).
 */
const REMOVED_UPGRADES = {
  // Netzwerkserver (+1 Bit/s je Stufe) – ersetzt durch CPU, Kühlung, Firmware
  server: { baseCost: 100, priceGrowth: 1.11, legacy: [100, 1.15] },
};

/*
 * Upgrade-Klassen. Die Zuordnung ergibt sich automatisch aus dem Typ:
 * 'click' -> Klick-Upgrades (grün), 'portSpeed'/'portCount' -> Ports (orange),
 * alles andere -> Übertaktung (gelb; intern 'auto' – nur die Anzeige heißt so).
 * Ein Upgrade kann die Klasse mit "category" auch ausdrücklich festlegen.
 * Die Kennfarben stehen in style.css (.upgrade-category[data-category=...]).
 */
const UPGRADE_CATEGORIES = [
  // Nur in der Startphase sichtbar: das rote Start-Upgrade "Der erste Port"
  {
    id: 'start',
    title: 'Netzwerk starten',
    subtitle: 'Einmaliges Start-Upgrade',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/></svg>',
  },
  {
    id: 'click',
    title: 'Klick-Upgrades',
    subtitle: 'Mehr Bits pro Klick',
    icon: '<svg viewBox="0 0 24 24"><path d="M5 3l14 7-6 2-2 6z"/><path d="M13 13l5 5"/></svg>',
  },
  {
    id: 'auto',
    title: 'Übertaktung',
    subtitle: 'Mehr Bits pro Sekunde',
    icon: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  },
  {
    id: 'ports',
    title: 'Ports',
    subtitle: 'Durchsatz des Switches',
    // Ethernet-Buchse (RJ45)
    icon: '<svg viewBox="0 0 24 24"><path d="M4 6h16v10h-4v3H8v-3H4z"/><path d="M8 9v2M11 9v2M14 9v2M17 9v2"/></svg>',
  },
];

const PORT_TYPES = ['portSpeed', 'portCount', 'portEfficiency', 'uplink'];
const SFP_UPGRADE = UPGRADES.find((upgrade) => upgrade.id === 'sfp');

function getCategory(upgrade) {
  if (upgrade.category) return upgrade.category;
  if (upgrade.type === 'click') return 'click';
  if (PORT_TYPES.includes(upgrade.type)) return 'ports';
  return 'auto';
}

/*
 * Gadgets: besondere, teure Einmal-Anschaffungen (Register "Gadgets").
 * Weitere Gadgets einfach hier ergänzen. Die Wirkung fragt man im Code mit
 * hasGadget('id') ab.
 *
 * Optional "apply(owned)": wird beim Laden und nach dem Kauf aufgerufen, um
 * sichtbare Teile des Gadgets ein- oder auszublenden (z. B. die Winkekatze).
 * Optional "deactivate()": beendet laufende Vorgänge des Gadgets sauber, bevor
 * es (z. B. im Admin-Panel) abgeschaltet wird.
 * Optional "cooldown": { remaining(now), skip() } für Gadgets mit Wartezeit –
 * das Admin Panel zeigt damit die Restzeit an und kann sie überspringen.
 * remaining() gibt die Restzeit in ms zurück (0 = bereit), null während das
 * Gadget gerade beschäftigt ist (z. B. ein Slot-Spin läuft).
 *
 * Optional "shelf": eigenes Fach im Gadget-Regal (links), sobald gekauft:
 *   icon:      HTML des Symbols – das Gadget-Bild (gadgetImageHtml); dient auch
 *              als quadratisches Cover der Kachel im Register "Gadgets"
 *   status(now) -> { label, value, tone, progress, title }
 *              tone: 'idle' | 'active' | 'ready' | 'busy' (Farbe/Leuchten),
 *              progress: 0 … 1 für die LED-Leiste oder null (keine Leiste)
 *   action():  Klick auf das Fach (ohne action ist das Fach nur Anzeige)
 *   handle:    true = Symbol und Status erscheinen auch am Griff des Regals
 * Neue Gadgets brauchen nur diesen Eintrag – das Regal baut das Fach selbst.
 *
 * Klickkombi-Preis: 10.000 Bits (10 kBit), Preis für den einmaligen Kauf.
 * Winkekatze-Preis: 100.000 Bits (100 kBit).
 * Energy-Wheel-Preis: 1.000.000.000 Bits (1 GBit).
 */
/*
 * Gadget-Bild (Kachel-Cover und Fach im Gadget-Regal): quadratische
 * Originaldatei (768×768), vollständig im 1:1-Format mit leicht abgerundeten
 * Ecken gezeigt – nicht zugeschnitten, nicht verzerrt (style.css: .gadget-img).
 */
function gadgetImageHtml(src) {
  return `<img class="gadget-img" src="${src}" alt="" width="768" height="768" draggable="false" decoding="async">`;
}

const GADGETS = [
  {
    id: 'clickCombo',
    name: 'Klickkombi',
    get description() {
      return isChapter2()
        ? 'Verstärkt in der Garage die Aktivitätsleiste: Sie füllt sich schneller, sinkt langsamer und treibt das Rack stärker an.'
        : 'Schnelle Klickfolgen bauen eine Kombi auf: alle 5 Klicks steigt der Multiplikator für Klick-Bits um eine Stufe.';
    },
    get effect() { return isChapter2() ? 'Aktivität bis 2,5x' : 'Klick-Bits bis 2x'; },
    cost: 10000,
    deactivate: breakCombo, // laufende Kombi beenden, Leiste ausblenden
    shelf: {
      icon: gadgetImageHtml('Images/gadget_klickkombi.jpeg'),
      status: getComboShelfStatus,
    },
  },
  {
    id: 'luckyCat',
    name: 'WinkeKatze',
    description: 'Hat ihr eigenes Fach im Gadget-Regal (links). Alle 3 Minuten leuchtet sie golden – Fach anklicken und in der WinkeKatze mit fünf Walzen drehen!',
    effect: 'Pfoten: bis 25x Bits/s · 5/5: +50x',
    cost: 100000,
    apply: applyLuckyCat,           // Funktionen stehen im Abschnitt "Gadget: Winkekatze"
    deactivate: deactivateLuckyCat,
    // Cooldown = der vorhandene 3-Minuten-Countdown (state.catReadyAt)
    cooldown: {
      remaining: getCatCooldownRemaining,
      skip: skipCatCooldown,
    },
    shelf: {
      icon: gadgetImageHtml('Images/gadget_winkekatze.jpeg'),
      status: getCatShelfStatus,
      action: onCatClick,
      handle: true,
    },
  },
  {
    id: 'energyWheel',
    name: 'Energy Wheel',
    description: 'Glücksrad mit eigenem Fach im Gadget-Regal. Alle 3 Minuten voll geladen – Fach anklicken und drehen: 2x bis 50x Bits pro Klick für 30 Sekunden. Die automatische Produktion bleibt unverändert.',
    effect: 'Klick-Boost 2x–50x (30 s)',
    cost: 1000000000,
    apply: applyEnergyWheel,        // Funktionen stehen im Abschnitt "Gadget: Energy Wheel"
    deactivate: deactivateEnergyWheel,
    cooldown: {
      remaining: getWheelCooldownRemaining,
      skip: skipWheelCooldown,
    },
    shelf: {
      icon: gadgetImageHtml('Images/gadget_energy_wheel.jpeg'),
      status: getWheelShelfStatus,
      action: onWheelClick,
    },
  },
];

// Ruft für alle Gadgets ihre apply-Funktion auf (Sichtbarkeit nach Laden/Kauf/Löschen)
// und ordnet danach die Fächer im Gadget-Regal neu
function applyGadgets() {
  GADGETS.forEach((gadget) => {
    if (gadget.apply) gadget.apply(hasGadget(gadget.id));
  });
  syncShelf();
}

// Gadget frei- oder abschalten (Kauf und Admin-Panel nutzen denselben Weg).
// Beim Abschalten beendet "deactivate" zuerst laufende Vorgänge des Gadgets.
function setGadgetOwned(gadget, owned) {
  if (owned === hasGadget(gadget.id)) return;
  if (owned) {
    state.gadgets[gadget.id] = true;
  } else {
    if (gadget.deactivate) gadget.deactivate();
    delete state.gadgets[gadget.id];
  }
  applyGadgets();
  updateUI();
  saveGame();
}

// Kaufmengen: Anzahl Stufen pro Kauf, 'max' = so viele wie bezahlbar
const BUY_MODES = [1, 10, 50, 100, 'max'];

// Sicherheitsgrenze für MAX-Käufe (Preise steigen exponentiell, wird praktisch nie erreicht)
const MAX_BULK_LEVELS = 10000;

/* ---------- Spielzustand ---------- */

// Alle Werte werden intern ungerundet gespeichert und berechnet.
// Gerundet wird nur für die Anzeige.
// Statistiken für das Statistik-Fenster
function createEmptyStats() {
  return {
    clicks: 0,      // Klicks auf den Switch insgesamt
    totalEarned: 0, // insgesamt verdiente Bits (Klicks + Produktion)
    playTime: 0,    // Spielzeit in Sekunden (solange das Spiel geöffnet ist)
  };
}

const state = {
  bits: 0,
  owned: {}, // gekaufte Stufen je Upgrade, z. B. { portSpeed: 2, extraPort: 1, ... }
  stats: createEmptyStats(),
  introDone: false, // wurde die Geschenk-Startanimation schon abgeschlossen?
  buyMode: 1,       // gewählte Kaufmenge (siehe BUY_MODES)
  limitSeen: false, // Meldung "Dein V3 läuft am Limit" schon gezeigt (Vorbote des Umzugs)
  shopOpen: false,  // Upgrade-Fenster (Spalte rechts) ausgefahren? (Knopfleiste; neues Spiel: eingefahren, bis der erste Port bezahlbar ist)
  unlocked: {},     // freigeschaltete Upgrades, z. B. { port: true, portSpeed: true }
  knownUpgrades: {}, // je Switch-Modell schon einmal freigeschaltete Upgrades: { racky1: { cpu: true } } (kommen am nächsten gleichen Switch sofort)
  gadgets: {},      // gekaufte Gadgets, z. B. { clickCombo: true }
  gadgetsUnlocked: false, // Register "Gadgets" freigeschaltet (erstes Gadget war einmal leistbar)
  boosts: [],       // aktive Produktionsboosts: [{ type, multiplier, duration, startedAt, endsAt }]
  catReadyAt: null, // Winkekatze: Zeitpunkt (ms), ab dem der Slot der WinkeKatze wieder bereit ist
  catSpin: null,    // Winkekatze: laufender Spin, dessen Ergebnis noch eingelöst wird ({ result })
  // Erst-Bonus der Winkekatze: 'none' = noch nie freigeschaltet, 'pending' = der
  // erste Spin garantiert mindestens eine Pfote, 'used' = eingelöst
  catFirstBonus: 'none',
  wheelReadyAt: null, // Energy Wheel: Zeitpunkt (ms), ab dem das Rad wieder geladen ist
  wheelSpin: null,    // Energy Wheel: laufender Spin, dessen Gewinn noch eingelöst wird ({ multiplier })
  // Cosmetics (rein optisch): gewählter Klick-Effekt und freigeschaltete Effekte,
  // siehe CLICK_EFFECTS. Ohne Freischaltungen gilt der Standard-Effekt.
  cosmetics: { clickEffect: 'standard', unlocked: [] },
  // Bereits gesehene Inhalte für die "!"-Hinweise ({ "upgrade:cpu": true, … });
  // null = noch kein Ausgangsstand (alles Vorhandene gilt dann als gesehen)
  seen: null,
  switchModel: 'v1',    // eingebauter Switch (siehe SWITCH_MODELS)
  switchEarnedBase: 0,  // insgesamt verdiente Bits beim Einbau des Switches
                        // (Bit-Meilensteine der Freischaltung zählen ab hier neu)
  rubies: 10,           // Ruby-Bestand (zweite Währung, siehe "Rubys")
  rubyCredited: 10,     // Ruby-Wert des eingebauten Switches, der schon gutgeschrieben ist
  xp: 0, // Erfahrung fürs Level (siehe "Level"): jedes verdiente Bit = 1 XP
  levelRewarded: 1, // höchstes Level, dessen Ruby-Belohnung gutgeschrieben ist
  // Rubys sichtbar? Erst ab Port RUBY_REVEAL_PORTS am V1, dann für immer (siehe areRubiesShown)
  rubiesRevealed: false,
  blueRubies: 0, // Blue Rubys: selten (Glücksklick, Meilensteine), bezahlen Durchbrüche der Server
  blue: createBlueState(), // Glücksklick und Meilensteine (blueruby.js)
  orders: null,  // Auftragsbrett (siehe "Aufträge"), wird in resetState gesetzt
  // Kapitel: 1 = Switches V1–V3, 2 = Basis (Garage) nach dem Verkauf des V3
  chapter: 1,
  // Errungenschaften (erst ab Kapitel 2, siehe "Errungenschaften"):
  // { unlocked: { id: Zeitpunkt }, base: Zählerstände beim Start von Kapitel 2 }
  achievements: null, // wird in resetState gesetzt
  // Basis (Kapitel 2): null = noch keine, sonst { movedInAt, items: { id: Kaufzeitpunkt },
  // catPetAt, site: Standort aus SITES, cellarAt: Einzug in den Keller }
  // (siehe "Basis" und "Renovierung")
  garage: null,
  // Server-Rack in der Garage (siehe "Rack"): null = noch keins, sonst
  // { units: [Einschub|null × 3 oder 6], main: Index des Haupt-Switches|null, startGiven,
  // panel: Patchpanel mit Kunden|null (siehe "Kunden") }
  rack: null,
  // Tutorial-Fortschritt (siehe "Tutorial"): { steps, skipped, hints, hintsOff }
  tutorial: null, // wird in resetState gesetzt
};

function hasGadget(id) {
  return state.gadgets[id] === true;
}

// Setzt Bits, Upgrades, Statistiken und die Startanimation auf den Anfangszustand
function resetState() {
  state.bits = 0;
  UPGRADES.forEach((upgrade) => {
    state.owned[upgrade.id] = 0;
  });
  state.stats = createEmptyStats();
  state.introDone = false;
  state.buyMode = 1;
  state.limitSeen = false;
  state.shopOpen = false; // fährt aus, sobald der erste Port bezahlbar ist (autoOpenUpgradesForFirstPort)
  state.unlocked = {};
  state.knownUpgrades = {};
  state.gadgets = {};
  state.gadgetsUnlocked = false;
  state.boosts = [];
  state.catReadyAt = null;
  state.catSpin = null;
  state.catFirstBonus = 'none';
  state.wheelReadyAt = null;
  state.wheelSpin = null;
  state.cosmetics = { clickEffect: DEFAULT_CLICK_EFFECT, unlocked: [] };
  state.seen = null;
  state.switchModel = 'v1';
  state.switchEarnedBase = 0;
  state.rubies = getSwitchRubyValue();      // der V1 startet mit 10 Rubys
  state.rubyCredited = state.rubies;
  state.xp = 0;
  state.levelRewarded = 1;
  state.rubiesRevealed = false;
  state.blueRubies = 0;
  state.blue = createBlueState();
  state.orders = createOrdersState();
  state.chapter = 1;
  state.achievements = createAchievementsState();
  state.garage = null;
  state.rack = null;
  // Neues Spiel: Tutorial beginnt von vorn
  state.tutorial = createTutorialState();
}

// Am Anfang besitzt der Spieler von jedem Upgrade 0 Stufen
resetState();

/* ---------- Berechnungen ---------- */

function getLevel(type) {
  const upgrade = UPGRADES.find((u) => u.type === type);
  return upgrade ? state.owned[upgrade.id] : 0;
}

// Wurde das Start-Upgrade "Der erste Port" schon gekauft? Bis dahin läuft die
// Startphase: kein Port aktiv, alle anderen Upgrades und Gadgets gesperrt.
// (Gilt für jedes Switch-Modell – auch der V2 startet mit 0 Ports.)
// Kein Switch eingebaut? Nach dem Verkauf des V3 steht die Garage leer
// (Phase 3: bis ein Rack-Switch läuft). Siehe "Basis".
function isSwitchGone() {
  return state.chapter === 2 && !(state.rack && state.rack.main !== null);
}

function hasFirstPort() {
  return state.owned.firstPort > 0;
}

// Eingebautes Switch-Modell (siehe SWITCH_MODELS)
function getSwitchModel() {
  return SWITCH_MODELS[state.switchModel] || SWITCH_MODELS.v1;
}

// Steckplätze des eingebauten Switches (V1: 6, V2: 10, V3: 24)
function getMaxPorts() {
  return getSwitchModel().ports;
}

// SFP-Steckplätze des eingebauten Switches (nur V3: 4)
function getMaxSfpSlots() {
  return getSwitchModel().sfpSlots || 0;
}

// Port-Bezeichnung je Modell: Fa0/1 (V1, V2), Gi1/0/1 (V3)
function getPortPrefix() {
  return getSwitchModel().portPrefix || 'Fa0/';
}

// Gibt es das Upgrade am eingebauten Switch? (optional: "models" im Upgrade)
function isUpgradeAvailable(upgrade) {
  if (isSwitchGone()) return false; // Garage ohne Switch: keine Upgrades
  return !upgrade.models || upgrade.models.includes(state.switchModel);
}

// Balancing-Wert eines Upgrades für ein Switch-Modell: Das Profil des Modells
// (SWITCH_MODELS[…].balance.upgrades) überschreibt den Wert aus UPGRADES.
// Alle Berechnungen lesen Preise, Effekte, Maximalstufen und Freischaltregeln
// nur hierüber – so gibt es genau ein Upgrade-System für alle Modelle.
function getUpgradeStat(upgrade, key, model = getSwitchModel()) {
  const override = model.balance.upgrades[upgrade.id];
  return override && override[key] !== undefined ? override[key] : upgrade[key];
}

// Grundwerte des Modells (Port-Tempo, Klick-Ertrag ohne Upgrades)
function getBalanceValue(key) {
  return getSwitchModel().balance[key];
}

// Anzahl der aktiven Ports am Switch (0, solange der erste Port fehlt)
function getPortCount() {
  if (!hasFirstPort()) return 0;
  return Math.min(START_PORTS + getLevel('portCount'), getMaxPorts());
}

// Leistung eines einzelnen Ports in Bit/s: Port-Geschwindigkeit × Goldkontakte.
// Gilt für jeden Port gleich – also auch für später gekaufte Ports.
function getPortSpeed() {
  return (getBalanceValue('portBase') + getBalanceValue('portStep') * getLevel('portSpeed'))
    * getBoostFactor('portEfficiency');
}

// Port-Leistung: Anzahl Ports × Leistung pro Port (ohne Automatik-Bonus)
function getPortThroughput(ports = getPortCount()) {
  return ports * getPortSpeed();
}

// Standard für künftige Switch-Modelle ohne eigenen Wert (balance.autoPerPort)
const AUTO_BONUS_PER_PORT = 0.15;

// Höchster Automatik-Bonus bei "ports" eingebauten Ports (0,25 = +25 % je Port)
function getAutoBonusCap(ports = getPortCount()) {
  const perPort = getBalanceValue('autoPerPort');
  return ports * (perPort !== undefined ? perPort : AUTO_BONUS_PER_PORT);
}

// Rohwert aller Automatik-Upgrades (CPU + Kühlung + Firmware), z. B. 1,8 = +180 %
function getAutoBonusRaw() {
  return getTotalEffect('portBoost') + getTotalEffect('autoBoost') + getTotalEffect('globalBoost');
}

/*
 * Tatsächlicher Automatik-Bonus: Der Rohwert wird durch die Port-Grenze weich
 * begrenzt – Bonus = G × R / (R + G). Kleine Rohwerte wirken fast voll, große
 * nähern sich der Grenze G, ohne sie zu erreichen; jede weitere Stufe bringt
 * also immer noch etwas, aber immer weniger. Mehr Ports = höhere Grenze.
 */
function getAutoBonus(ports = getPortCount()) {
  const cap = getAutoBonusCap(ports);
  const raw = getAutoBonusRaw();
  return cap > 0 && raw > 0 ? (cap * raw) / (raw + cap) : 0;
}

// Automatische Produktion (ohne Boosts) bei "ports" eingebauten Ports – auch
// für Effekt-Texte, die den echten Zuwachs eines weiteren Ports zeigen
function getBitsPerSecondWithPorts(ports) {
  return getRawMainRate(ports) * getSharedRateFactor();
}

// Haupt-Switch ohne die gemeinsamen Faktoren (getSharedRateFactor)
function getRawMainRate(ports = getPortCount(), withUps = true) {
  if (isSwitchGone()) return 0; // V3 verkauft, Garage noch leer: keine Produktion
  // USV im selben Rack (usv.js): Übertaktung stärker. Gespeicherte Einschübe ohne, getParkedRawRate rechnet sie dazu
  const ups = withUps ? getMainUpsFactor() : 1;
  return (getPortThroughput(ports) + getTotalEffect('auto')) * (1 + getAutoBonus(ports) * ups)
    * getBoostFactor('uplink') * (1 + getMainVlanBonus('auto', ports));
}

// Eingesetzte SFP-Module (nur am V3; sonst 0)
function getSfpCount() {
  return isUpgradeAvailable(SFP_UPGRADE) ? Math.min(state.owned.sfp || 0, getSwitchModel().sfpSlots || 0) : 0;
}

function isMaxed(upgrade) {
  const maxLevel = getUpgradeStat(upgrade, 'maxLevel');
  return maxLevel !== undefined && state.owned[upgrade.id] >= maxLevel;
}

// Preis eines Upgrades auf einer bestimmten Stufe
/*
 * Preisformel für Stufe "level" (0 = erster Kauf):
 *
 *   Preis = Startpreis × Wachstum^level × Eskalation^(level·(level−1)/2)
 *
 * Ohne Eskalation (= 1) ist das die übliche Formel mit festem Aufschlag pro
 * Kauf. Mit Eskalation wird auch der Aufschlag selbst jedes Mal größer:
 * Faktor zur nächsten Stufe = Wachstum × Eskalation^level.
 */
// (model: Balancing-Profil, Standard = eingebauter Switch)
function getCostAtLevel(upgrade, level, model = getSwitchModel()) {
  const baseCost = getUpgradeStat(upgrade, 'baseCost', model);
  const priceGrowth = getUpgradeStat(upgrade, 'priceGrowth', model);
  const priceEscalation = getUpgradeStat(upgrade, 'priceEscalation', model);
  const growth = priceGrowth !== undefined ? priceGrowth : PRICE_GROWTH;
  const escalation = priceEscalation !== undefined ? priceEscalation : 1;
  // Rack-Switch: Aufschlag des gerade gewählten Einschubs
  const factor = model.rack && model === getSwitchModel() ? getRackPriceFactor() : 1;
  return Math.ceil(
    baseCost * factor * Math.pow(growth, level) * Math.pow(escalation, (level * (level - 1)) / 2)
  );
}

// Wie viele Stufen dürfen noch gekauft werden? (Infinity = unbegrenzt)
function getRemainingLevels(upgrade) {
  const maxLevel = getUpgradeStat(upgrade, 'maxLevel');
  if (maxLevel === undefined) return Infinity;
  return Math.max(0, maxLevel - state.owned[upgrade.id]);
}

// Summe der Preise für "count" Stufen ab der aktuellen Stufe
function getBulkCost(upgrade, count) {
  const start = state.owned[upgrade.id];
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += getCostAtLevel(upgrade, start + i);
  }
  return total;
}

/*
 * Berechnet, was ein Kauf mit der gewählten Kaufmenge bewirkt.
 * Die Preise werden Stufe für Stufe aufaddiert – genau so, als würde man
 * einzeln kaufen. Gekauft werden nur Stufen, die tatsächlich bezahlbar sind.
 *
 *   count  = Stufen, die jetzt gekauft würden (0 = nichts bezahlbar)
 *   cost   = Gesamtpreis dafür
 *   target = gewünschte Menge (für die Anzeige, falls nichts bezahlbar ist)
 */
function getPurchasePlan(upgrade, mode = state.buyMode) {
  const remaining = getRemainingLevels(upgrade);
  const limit = Math.min(mode === 'max' ? remaining : mode, remaining, MAX_BULK_LEVELS);
  const start = state.owned[upgrade.id];

  let count = 0;
  let cost = 0;
  while (count < limit) {
    const next = getCostAtLevel(upgrade, start + count);
    if (cost + next > state.bits) break;
    cost += next;
    count++;
  }

  const target = mode === 'max' ? Math.min(1, limit) : limit;
  return { count, cost, target };
}

// Anzahl aller bisher gekauften Upgrades (für die Statistik)
function getUpgradesBought() {
  return UPGRADES.reduce((sum, upgrade) => sum + state.owned[upgrade.id], 0);
}

// Käufe für die Freischaltregeln: ohne das Start-Upgrade, damit die
// bisherigen Schwellen (z. B. "2 Käufe") unverändert gelten
function getUnlockPurchases() {
  return UPGRADES.reduce((sum, upgrade) => sum + (upgrade.starter ? 0 : state.owned[upgrade.id]), 0);
}

/*
 * Preise aus der Zeit vor dem überarbeiteten Preissystem (Startpreis, Wachstum).
 * Spielstände ohne Statistik stammen alle aus dieser Zeit – ihre Ausgaben
 * werden deshalb mit den damaligen Preisen nachgerechnet.
 */
const LEGACY_PRICES = {
  portSpeed: [50, 1.5],
  extraPort: [150, 2],
  port: [50, 1.15],
  highend: [250, 1.15],
  // Netzwerkserver: siehe REMOVED_UPGRADES (wird erstattet)
};

// Summe aller für Upgrades ausgegebenen Bits (zu den damaligen Preisen)
function getLegacyTotalSpent() {
  return UPGRADES.reduce((sum, upgrade) => {
    const legacy = LEGACY_PRICES[upgrade.id];
    if (!legacy) return sum;
    let spent = 0;
    for (let level = 0; level < state.owned[upgrade.id]; level++) {
      spent += Math.ceil(legacy[0] * Math.pow(legacy[1], level));
    }
    return sum + spent;
  }, 0);
}

// Erstattet alle für Upgrades ausgegebenen Bits (zu den Preisen des Profils
// "model") und setzt Upgrades und Freischaltungen auf den Anfang zurück.
function refundSwitchUpgrades(model) {
  UPGRADES.forEach((upgrade) => {
    for (let level = 0; level < state.owned[upgrade.id]; level++) {
      state.bits += getCostAtLevel(upgrade, level, model);
    }
    state.owned[upgrade.id] = 0;
  });
  state.unlocked = {};
}

/* ---------- Rubys (zweite Währung: Switch-Fortschritt) ----------
 *
 * Rubys messen, wie weit der eingebaute Switch ausgebaut ist – nicht, wie
 * viele Bits man hat. Sie entstehen NUR durch Upgrade-Stufen am Switch,
 * niemals durch Klicks, Produktion, Boosts oder Gadgets.
 *
 * Ruby-Wert des Switches (getSwitchRubyValue) – jederzeit aus den gekauften
 * Stufen berechnet, also nachvollziehbar und nicht manipulierbar:
 *     Grundwert des Modells + Σ (Rubys je Stufe × gekaufte Stufen)
 * Rubys je Stufe = UPGRADES[].ruby × levelScale des Modells (gerundet),
 * gewichtet nach Bedeutung für den Ausbau:
 *     Zusätzlicher Port 50 · Der erste Port 30 · Firmware 12 · Kühlung 6 ·
 *     CPU 5 · Goldkontakte 5 · Port-Geschwindigkeit 4 · High-End 2 ·
 *     Besserer Netzwerkport 1
 * V1 (Faktor 1): Start 10, beim 6. Port ca. 950–1.100 (Simulation 0,5–3
 * Klicks/s). V2 (Faktor 2): Start 100, voll ausgebaut ca. 5.000.
 *
 * Ruby-Bestand (state.rubies): Jede Steigerung des Switch-Werts wird genau
 * einmal gutgeschrieben. state.rubyCredited merkt sich, bis zu welchem Wert
 * schon gutgeschrieben wurde – Neuladen oder erneutes Speichern kann so nie
 * doppelt Rubys geben (syncRubies). Beim Kauf des nächsten Switches werden
 * dessen rubyCost abgezogen; der neue Switch beginnt mit seinem Grundwert,
 * der wieder gutgeschrieben wird. Ruby-Bestand = Summe aller erreichten
 * Switch-Werte − ausgegebene Rubys.
 */

// Rubys, die eine Stufe dieses Upgrades am Modell wert ist
function getRubyPerLevel(upgrade, model = getSwitchModel()) {
  const perLevel = getUpgradeStat(upgrade, 'ruby', model) || 0;
  return Math.round(perLevel * model.rubies.levelScale);
}

// Ruby-Wert des eingebauten Switches (Grundwert + gekaufte Stufen)
function getSwitchRubyValue(model = getSwitchModel()) {
  return UPGRADES.reduce(
    (sum, upgrade) => sum + getRubyPerLevel(upgrade, model) * (state.owned[upgrade.id] || 0),
    model.rubies.base
  );
}

// Neue Steigerungen des Switch-Werts genau einmal gutschreiben.
// Gibt die neu gutgeschriebenen Rubys zurück.
function syncRubies() {
  const value = getSwitchRubyValue();
  if (value <= state.rubyCredited) return 0;
  const gained = value - state.rubyCredited;
  state.rubies += gained;
  state.rubyCredited = value;
  return gained;
}

// Rubys als Text: "1.040 Rubys" / "1 Ruby"
function formatRubies(value, withUnit = true) {
  const text = Math.floor(value).toLocaleString('de-DE');
  if (!withUnit) return text;
  return `${text} ${Math.floor(value) === 1 ? 'Ruby' : 'Rubys'}`;
}

// Summe aller Effekte eines bestimmten Upgrade-Typs ('click' oder 'auto')
function getTotalEffect(type) {
  return UPGRADES
    .filter((upgrade) => upgrade.type === type)
    .reduce((sum, upgrade) => sum + getUpgradeStat(upgrade, 'amount') * state.owned[upgrade.id], 0);
}

// Faktor eines Prozent-Upgrade-Typs: Stufen addieren sich (5 × 5 % = ×1,25)
function getBoostFactor(type) {
  return 1 + getTotalEffect(type);
}

// Bits pro Klick: Klick-Upgrades × Firmware (die Klickkombi kommt beim Klick dazu)
function getBitsPerClick() {
  if (isSwitchGone()) return 0;
  return (getBalanceValue('clickBase') + getTotalEffect('click')) * getBoostFactor('globalBoost')
    * (1 + getAchievementBonus('click')) * (1 + getMainVlanBonus('click')) * (1 + getServerClickBonus()) * (1 + getDiskClickBonus());
}

// Aktueller Boost-Faktor (1 = kein Boost) für ein Ziel der Boosts (siehe
// BOOST_TYPES): 'auto' = automatische Produktion, 'click' = Bits pro Klick.
// Mehrere aktive Boosts desselben Ziels werden multipliziert (2x und 5x = 10x);
// Boosts des anderen Ziels zählen hier nicht mit.
function getBoostMultiplier(now = Date.now(), target = 'auto') {
  let multiplier = 1;
  state.boosts.forEach((boost) => {
    if (getBoostTarget(boost) !== target) return;
    if (now >= boost.startedAt && now < boost.endsAt) multiplier *= boost.multiplier;
  });
  return multiplier;
}

function getBoostTarget(boost) {
  const info = BOOST_TYPES[boost.type];
  return info && info.target === 'click' ? 'click' : 'auto';
}

// "Geboostete Sekunden" im Zeitraum [from, to] (Zeiten in ms): Der Zeitraum wird
// an jedem Start/Ende eines Boosts geteilt; jedes Stück zählt mit dem dort
// gültigen Gesamt-Multiplikator. Ohne Boost ergibt das genau die Sekundenzahl.
function getBoostedSeconds(from, to) {
  if (to <= from) return 0;
  const points = [from, to];
  state.boosts.forEach((boost) => {
    if (boost.startedAt > from && boost.startedAt < to) points.push(boost.startedAt);
    if (boost.endsAt > from && boost.endsAt < to) points.push(boost.endsAt);
  });
  points.sort((a, b) => a - b);

  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const length = points[i] - points[i - 1];
    if (length > 0) total += length * getBoostMultiplier(points[i - 1]);
  }
  return total / 1000;
}

// Tatsächliche Produktion inklusive Boost und Aktivität (für Anzeige und Statistik)
function getEffectiveBitsPerSecond() {
  return getBitsPerSecond() * getBoostMultiplier() * getActivityMultiplier();
}

// Faktoren, die für jeden Switch gleich gelten: Errungenschaften, Rack-Bonus,
// Hitze und Klimaanlage im Keller (mainPorts: auch für "was wäre mit einem Port mehr",
// denn jeder belegte Port wärmt mit)
function getSharedRateFactor(mainPorts = getPortCount()) {
  return (1 + getAchievementBonus('auto')) * (1 + getRackBonus()) * (1 - getHeatLoss(mainPorts)) * (hasAc() ? 1 + AC_BONUS : 1) * getDeviceFactor()
    * (hasDieter() ? 1 + DIETER_BONUS : 1); // Dieter am Monitor (dieter.js)
}

// Basis-Produktion ohne Boost:
// (Port-Leistung + feste Bit/s-Upgrades) × (1 + Automatik-Bonus)
function getBitsPerSecond() {
  return getMainBitsPerSecond() + getParkedRate() + getServerRate();
}

// nur der eingebaute bzw. Haupt-Switch (ohne die übrigen Rack-Einschübe)
function getMainBitsPerSecond() {
  return getBitsPerSecondWithPorts(getPortCount());
}

/* ---------- Formatierung mit SI-Einheiten ---------- */

const SI_PREFIXES = ['', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];

/*
 * Zerlegt einen Wert in Zahl und SI-Vorsatz:
 *   999      -> { text: "999",   prefix: "" }
 *   1250     -> { text: "1,25",  prefix: "k" }
 *   3400000  -> { text: "3,40",  prefix: "M" }
 * Es wird abgerundet, damit nie mehr angezeigt wird, als vorhanden ist.
 */
function splitSI(value) {
  let scaled = Math.max(0, value);

  if (scaled < 1000) {
    return { text: Math.floor(scaled).toLocaleString('de-DE'), prefix: '', whole: Math.floor(scaled) };
  }

  let index = 0;
  while (scaled >= 1000 && index < SI_PREFIXES.length - 1) {
    scaled /= 1000;
    index++;
  }

  // Kleiner Zuschlag gleicht Rundungsfehler von Kommazahlen aus (z. B. 4.35 * 100 = 434.999...)
  const truncated = Math.floor(scaled * 100 + 1e-9) / 100;
  const text = truncated.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return { text, prefix: SI_PREFIXES[index], whole: null };
}

// Menge: "1 Bit", "523 Bits", "1,25 kBit", "3,40 MBit"
function formatBits(value) {
  const si = splitSI(value);
  if (si.prefix === '') {
    return `${si.text} ${si.whole === 1 ? 'Bit' : 'Bits'}`;
  }
  return `${si.text} ${si.prefix}Bit`;
}

// Unter 1.000: bis zu zwei Nachkommastellen, abgerundet und ohne überflüssige
// Nullen ("25,74", "6,5", "18"). Ab 1.000 wie splitSI ("1,25" + "k").
// Prozent-Upgrades erzeugen krumme Werte – so sieht man den echten Wert.
function splitSIFine(value) {
  const si = splitSI(value);
  if (si.prefix !== '') return si;
  const truncated = Math.floor(Math.max(0, value) * 100 + 1e-9) / 100;
  return { text: truncated.toLocaleString('de-DE', { maximumFractionDigits: 2 }), prefix: '', whole: truncated };
}

// Datenrate: "1 Bit/s", "25,74 Bit/s", "1,25 kBit/s"
function formatRate(value) {
  const si = splitSIFine(value);
  return `${si.text} ${si.prefix}Bit/s`;
}

// Ertrag pro Klick mit bis zu zwei Nachkommastellen: "1 Bit", "92,82 Bits", "1,25 kBit"
function formatClickBits(value) {
  const si = splitSIFine(value);
  if (si.prefix !== '') return `${si.text} ${si.prefix}Bit`;
  return `${si.text} ${si.whole === 1 ? 'Bit' : 'Bits'}`;
}

/* ---------- Texte der Upgrades ---------- */

// Effekt-Text für "quantity" gekaufte Stufen
function getEffectText(upgrade, quantity = 1) {
  switch (upgrade.type) {
    case 'firstPort':
      if (isMaxed(upgrade)) return `Port ${getPortName(0)} aktiv`;
      return `Port ${getPortName(0)} frei (+${formatRate(getBitsPerSecondWithPorts(START_PORTS))})`;
    case 'portSpeed':
      // inklusive Goldkontakte und Automatik-Bonus = echter Zuwachs je Port
      return `+${formatRate(getBalanceValue('portStep') * getBoostFactor('portEfficiency') * (1 + getAutoBonus()) * quantity)} je Port`;
    case 'portCount': {
      if (isMaxed(upgrade)) return `${getMaxPorts()} von ${getMaxPorts()} Ports belegt`;
      // echter Zuwachs: mehr Port-Leistung UND höhere Grenze des Automatik-Bonus
      const target = Math.min(getPortCount() + quantity, getMaxPorts());
      const rate = getRawMainRate(target); // alle Switches zusammen, also samt Hitze
      const gain = (rate + getParkedRawRate()) * getSharedRateFactor(target) * (1 + getServerShare(target)) - getBitsPerSecond();
      return `+${quantity} ${quantity === 1 ? 'Port' : 'Ports'} (+${formatRate(gain)})`;
    }
    case 'portEfficiency':
      return `+${formatPercent(getUpgradeStat(upgrade, 'amount') * quantity)} Port-Leistung`
        + ` · jetzt +${formatPercent(getTotalEffect(upgrade.type))}`;
    case 'uplink':
      if (isMaxed(upgrade)) return `Alle ${getMaxSfpSlots()} SFP-Module stecken · +${formatPercent(getTotalEffect(upgrade.type))} Produktion`;
      return `+${formatPercent(getUpgradeStat(upgrade, 'amount') * quantity)} Produktion`
        + ` (+${formatRate(getBitsPerSecond() * getUpgradeStat(upgrade, 'amount') * quantity / getBoostFactor('uplink'))})`;
    case 'click':
      return `+${formatBits(getUpgradeStat(upgrade, 'amount') * quantity)} pro Klick`;
    case 'portBoost':
    case 'autoBoost':
    case 'globalBoost':
      // geschützte Leerzeichen ( ): "+5 %" und "Bonus +30 %" brechen nie auseinander;
      // "Bonus" = tatsächlich wirksamer Automatik-Bonus (durch die Ports begrenzt)
      return `+${formatPercent(getUpgradeStat(upgrade, 'amount') * quantity)} ${BOOST_TARGETS[upgrade.type]}`
        + ` · Bonus +${formatPercent(getAutoBonus())} von max. +${formatPercent(getAutoBonusCap())}`;
    default:
      return `+${formatRate(getUpgradeStat(upgrade, 'amount') * quantity)}`;
  }
}

// Wirkungsbereich der Prozent-Upgrades (für den Effekt-Text)
const BOOST_TARGETS = {
  portBoost: 'Übertaktung',
  autoBoost: 'Übertaktung',
  globalBoost: 'Klicks & Übertaktung',
};

// 0.05 -> "5 %", 0.125 -> "12,5 %"
function formatPercent(value) {
  return `${(Math.round(value * 1000) / 10).toLocaleString('de-DE')} %`;
}

function getOwnedText(upgrade) {
  switch (upgrade.type) {
    case 'firstPort':
      return state.owned[upgrade.id] > 0 ? 'gekauft' : 'Start · einmalig';
    case 'portSpeed':
    case 'portEfficiency':
    case 'portBoost':
    case 'autoBoost':
    case 'globalBoost':
      return `Stufe ${state.owned[upgrade.id]}`;
    case 'portCount':
      return `${getPortCount()}/${getMaxPorts()}`;
    case 'uplink':
      return `${getSfpCount()}/${getMaxSfpSlots()}`;
    default:
      return `×${state.owned[upgrade.id]}`;
  }
}

/* ---------- Speichern & Laden ---------- */

let saveLocked = false; // vor dem Neuladen nach einem Szenen-Sprung nicht mehr überschreiben
function saveGame() {
  if (saveLocked) return;
  try {
    const data = {
      bits: state.bits,
      owned: state.owned,
      ports: getPortCount(), // nur zur Info; maßgeblich ist owned.extraPort
      stats: state.stats,
      introDone: state.introDone,
      savedAt: Date.now(), // nur für den Startbildschirm ("zuletzt gespielt")
      buyMode: state.buyMode,
      shopOpen: state.shopOpen,
      limitSeen: state.limitSeen,
      unlocked: state.unlocked,
      knownUpgrades: state.knownUpgrades,
      gadgets: state.gadgets,
      gadgetsUnlocked: state.gadgetsUnlocked,
      boosts: state.boosts,
      catReadyAt: state.catReadyAt,
      catSpin: state.catSpin,
      catFirstBonus: state.catFirstBonus,
      wheelReadyAt: state.wheelReadyAt,
      wheelSpin: state.wheelSpin,
      cosmetics: state.cosmetics,
      seen: state.seen,
      switchModel: state.switchModel,
      switchEarnedBase: state.switchEarnedBase,
      rubies: state.rubies,
      rubyCredited: state.rubyCredited,
      tutorial: state.tutorial,
      xp: state.xp,
      levelRewarded: state.levelRewarded,
      rubiesRevealed: state.rubiesRevealed,
      blueRubies: state.blueRubies,
      blue: state.blue,
      orders: state.orders,
      chapter: state.chapter,
      achievements: state.achievements,
      garage: state.garage,
      rack: state.rack,
      baron: state.baron,
      balanceVersion: BALANCE_VERSION,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (error) {
    // z. B. wenn der Browser LocalStorage blockiert – das Spiel läuft trotzdem weiter
    console.warn('Spielstand konnte nicht gespeichert werden:', error);
  }
}

function isValidAmount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;

    const saved = JSON.parse(raw);
    // so lange war das Spiel zu: Platten und Akkus altern nur, solange es läuft (nas.js, usv.js)
    loadAwayMs = Number.isFinite(saved.savedAt) ? Math.max(0, Date.now() - saved.savedAt) : 0;

    if (isValidAmount(saved.bits)) {
      state.bits = saved.bits;
    } else if (isValidAmount(saved.coins)) {
      // Alter Spielstand aus der Version mit "IT Coins":
      // die Coins werden 1:1 als Bits übernommen
      state.bits = saved.coins;
    }

    // Eingebauter Switch (ältere Spielstände: V1) – zuerst, weil Maximalstufen
    // und Preise vom Balancing-Profil des Modells abhängen
    if (SWITCH_MODELS[saved.switchModel]) state.switchModel = saved.switchModel;

    // Gekaufte Stufen übernehmen. Upgrades, die es im alten Spielstand
    // noch nicht gab (z. B. die Port-Upgrades), starten einfach bei 0.
    if (saved.owned && typeof saved.owned === 'object') {
      UPGRADES.forEach((upgrade) => {
        let count = saved.owned[upgrade.id];
        if (Number.isInteger(count) && count >= 0) {
          const maxLevel = getUpgradeStat(upgrade, 'maxLevel');
          if (maxLevel !== undefined) count = Math.min(count, maxLevel);
          state.owned[upgrade.id] = count;
        }
      });
    }

    // Start-Upgrade: Spielstände von vor dem Start-Upgrade hatten Port 1 schon
    // von Anfang an – sie gelten als "gekauft" und müssen nichts nachholen.
    if (!(saved.owned && Number.isInteger(saved.owned.firstPort))) {
      state.owned.firstPort = 1;
    }

    // Entfernte Upgrades (z. B. Netzwerkserver): alle dafür ausgegebenen Bits
    // zurückgeben. Sehr alte Spielstände ohne Statistik wurden zu den damaligen
    // Preisen gekauft. Weil die Stufen danach nicht mehr gespeichert werden,
    // geschieht das genau einmal.
    const isLegacySave = !(saved.stats && isValidAmount(saved.stats.totalEarned));
    if (saved.owned && typeof saved.owned === 'object') {
      Object.entries(REMOVED_UPGRADES).forEach(([id, info]) => {
        const count = saved.owned[id];
        if (!Number.isInteger(count) || count <= 0) return;
        const [base, growth] = isLegacySave ? info.legacy : [info.baseCost, info.priceGrowth];
        let spent = 0;
        for (let level = 0; level < Math.min(count, 10000); level++) {
          spent += Math.ceil(base * Math.pow(growth, level));
        }
        state.bits += spent;
      });
    }

    // Statistiken übernehmen
    const stats = saved.stats && typeof saved.stats === 'object' ? saved.stats : {};
    if (Number.isInteger(stats.clicks) && stats.clicks >= 0) {
      state.stats.clicks = stats.clicks;
    }
    if (isValidAmount(stats.playTime)) {
      state.stats.playTime = stats.playTime;
    }
    if (isValidAmount(stats.totalEarned)) {
      state.stats.totalEarned = stats.totalEarned;
    } else {
      // Älterer Spielstand ohne Statistik: verdiente Bits lassen sich genau
      // rekonstruieren (aktuelle Bits + alles, was für Upgrades ausgegeben wurde)
      // (Ausgaben für entfernte Upgrades sind schon als Erstattung in state.bits)
      state.stats.totalEarned = state.bits + getLegacyTotalSpent();
    }

    // Level-Erfahrung. Ältere Spielstände ohne XP: alle bisher verdienten Bits
    // zählen nachträglich (gleiche Regel: 1 verdientes Bit = 1 XP)
    state.xp = isValidAmount(saved.xp) ? saved.xp : state.stats.totalEarned;
    // Bis zu welchem Level die Ruby-Belohnung schon gutgeschrieben ist. Fehlt
    // der Wert (älterer Spielstand), werden alle erreichten Level einmalig
    // nachträglich belohnt (siehe syncLevelRewards).
    if (Number.isInteger(saved.levelRewarded) && saved.levelRewarded >= 1) {
      state.levelRewarded = saved.levelRewarded;
    }
    // Rubys sichtbar (einmal freigeschaltet: für immer). Fehlt der Wert, gilt
    // die Regel aus areRubiesShown (Port 5 am V1 oder ein späterer Switch).
    state.rubiesRevealed = saved.rubiesRevealed === true;
    state.blueRubies = isValidAmount(saved.blueRubies) ? Math.floor(saved.blueRubies) : 0;
    state.blue = loadBlueState(saved.blue);
    // Auftragsbrett (ältere Spielstände: leer, füllt sich nach der Freischaltung)
    state.orders = loadOrdersState(saved.orders);
    // Kapitel und Errungenschaften (ältere Spielstände: Kapitel 1, keine)
    state.chapter = saved.chapter === 2 ? 2 : 1;
    state.achievements = loadAchievementsState(saved.achievements, state.chapter);
    state.garage = state.chapter === 2
      ? {
        movedInAt: saved.garage && isValidAmount(saved.garage.movedInAt) ? saved.garage.movedInAt : Date.now(),
        items: loadRenovationItems(saved.garage && saved.garage.items),
        catPetAt: saved.garage && isValidAmount(saved.garage.catPetAt) ? saved.garage.catPetAt : 0,
        blackoutAt: saved.garage && isValidAmount(saved.garage.blackoutAt) ? saved.garage.blackoutAt : 0, // Sicherung flog raus
        blackouts: saved.garage && Number.isInteger(saved.garage.blackouts) && saved.garage.blackouts > 0 ? saved.garage.blackouts : 0, // wie oft schon
        site: saved.garage && SITE_ORDER.includes(saved.garage.site) ? saved.garage.site : 'garage', // ältere Spielstände: Garage
        cellarAt: saved.garage && isValidAmount(saved.garage.cellarAt) ? saved.garage.cellarAt : 0,
        jungleAt: saved.garage && isValidAmount(saved.garage.jungleAt) ? saved.garage.jungleAt : 0, // Einzug in die Dschungelhalle
        heatAt: saved.garage && isValidAmount(saved.garage.heatAt) ? saved.garage.heatAt : 0, // Hinweis auf die Hitze kam schon
      }
      : null;
    state.rack = state.chapter === 2 ? loadRackState(saved.rack) : null;
    state.baron = state.chapter === 2 ? loadBaronState(saved.baron) : null; // Telefon (baron.js)

    // Meilenstein-Startwert des Switches: nie über den insgesamt verdienten Bits
    if (isValidAmount(saved.switchEarnedBase)) {
      state.switchEarnedBase = Math.min(saved.switchEarnedBase, state.stats.totalEarned);
    }

    // Startanimation: Ältere Spielstände ohne diesen Wert gelten als abgeschlossen,
    // damit bestehende Spieler die Animation nicht nachträglich sehen
    state.introDone = saved.introDone !== false;

    if (BUY_MODES.includes(saved.buyMode)) {
      state.buyMode = saved.buyMode;
    }

    // Upgrade-Fenster: ältere Spielstände ohne diese Angabe starten ausgefahren
    state.shopOpen = saved.shopOpen !== false;
  state.limitSeen = saved.limitSeen === true || saved.chapter === 2; // Meldung "V3 am Limit" schon gezeigt?

    // Freigeschaltete Upgrades übernehmen. Ältere Spielstände ohne diese Angabe
    // werden beim Start über die Freischaltbedingungen ergänzt (siehe checkUnlocks).
    if (saved.unlocked && typeof saved.unlocked === 'object') {
      UPGRADES.forEach((upgrade) => {
        if (saved.unlocked[upgrade.id] === true) state.unlocked[upgrade.id] = true;
      });
    }
    // Gelernte Upgrades je Modell (nur bekannte Modelle und Upgrades übernehmen)
    if (saved.knownUpgrades && typeof saved.knownUpgrades === 'object') {
      Object.entries(saved.knownUpgrades).forEach(([model, ids]) => {
        if (!SWITCH_MODELS[model] || !ids || typeof ids !== 'object') return;
        UPGRADES.forEach((upgrade) => {
          if (ids[upgrade.id] === true) (state.knownUpgrades[model] ||= {})[upgrade.id] = true;
        });
      });
    }

    // Gekaufte Gadgets (nur bekannte übernehmen; ältere Spielstände haben keine)
    if (saved.gadgets && typeof saved.gadgets === 'object') {
      GADGETS.forEach((gadget) => {
        if (saved.gadgets[gadget.id] === true) state.gadgets[gadget.id] = true;
      });
    }
    // Register "Gadgets" schon freigeschaltet? (ältere Spielstände: nein – mit einem
    // gekauften Gadget gilt es aber immer als freigeschaltet, siehe isGadgetTabUnlocked)
    state.gadgetsUnlocked = saved.gadgetsUnlocked === true;

    // Laufende Produktionsboosts (nur bekannte Arten, noch nicht abgelaufen).
    // Boosts der früheren Goldfisch-Mechanik haben keine "type"-Angabe und
    // werden deshalb nicht übernommen (sie liefen ohnehin höchstens 30 s).
    const now = Date.now();
    const savedBoosts = Array.isArray(saved.boosts) ? saved.boosts : [];
    savedBoosts.slice(0, BOOST_MAX).forEach((boost) => {
      const info = boost && BOOST_TYPES[boost.type];
      if (!info || !isValidAmount(boost.startedAt) || !isValidAmount(boost.endsAt) || boost.endsAt <= now) return;
      state.boosts.push({
        type: boost.type,
        multiplier: info.isValid(boost.multiplier) ? boost.multiplier : info.multiplier,
        duration: info.duration,
        startedAt: Math.min(boost.startedAt, now),
        endsAt: Math.min(boost.endsAt, now + info.duration * 1000),
      });
    });

    // Winkekatze: Countdown-Ende (höchstens 3 Minuten in der Zukunft) und ein
    // evtl. noch nicht eingelöster Spin (Neuladen während der Walzen-Animation)
    if (isValidAmount(saved.catReadyAt)) {
      state.catReadyAt = Math.min(saved.catReadyAt, now + CAT_COOLDOWN);
    }
    // Energy Wheel: Lade-Countdown (höchstens 3 Minuten in der Zukunft) und ein
    // evtl. noch nicht eingelöster Spin (Neuladen während das Rad dreht)
    // Cosmetics: nur bekannte Effekte übernehmen (sonst Standard)
    if (saved.cosmetics && typeof saved.cosmetics === 'object') {
      const unlocked = Array.isArray(saved.cosmetics.unlocked) ? saved.cosmetics.unlocked : [];
      state.cosmetics.unlocked = unlocked.filter((id, index) => typeof id === 'string'
        && Object.prototype.hasOwnProperty.call(CLICK_EFFECTS, id) && unlocked.indexOf(id) === index);
      if (isClickEffectAvailable(saved.cosmetics.clickEffect)) state.cosmetics.clickEffect = saved.cosmetics.clickEffect;
    }
    if (isValidAmount(saved.wheelReadyAt)) {
      state.wheelReadyAt = Math.min(saved.wheelReadyAt, now + WHEEL_COOLDOWN);
    }
    if (saved.wheelSpin && WHEEL_PRIZES.some((prize) => prize.multiplier === saved.wheelSpin.multiplier)) {
      state.wheelSpin = { multiplier: saved.wheelSpin.multiplier };
    }

    // Gesehene Inhalte ("!"-Hinweise). Fehlt der Wert (älterer Spielstand),
    // bleibt er null: dann gilt alles bereits Vorhandene als gesehen.
    if (saved.seen && typeof saved.seen === 'object' && !Array.isArray(saved.seen)) {
      state.seen = {};
      Object.keys(saved.seen).forEach((key) => {
        if (saved.seen[key] === true && key.length <= 80) state.seen[key] = true;
      });
    }

    // Tutorial: nur bekannte Schlüssel übernehmen. Ältere Spielstände ohne
    // Tutorial kennen das Spiel schon: Erststart gilt als erledigt, und
    // Hinweise starten beim Ausgangsstand (hints = null, siehe updateTutorial).
    const savedTutorial = saved.tutorial && typeof saved.tutorial === 'object' ? saved.tutorial : null;
    const pickDone = (source, list) => {
      const result = {};
      if (source && typeof source === 'object') {
        list.forEach((item) => { if (source[item.id] === true) result[item.id] = true; });
      }
      return result;
    };
    if (savedTutorial) {
      state.tutorial = {
        steps: pickDone(savedTutorial.steps, TUTORIAL_STEPS),
        skipped: savedTutorial.skipped === true,
        hints: savedTutorial.hints === null ? null : pickDone(savedTutorial.hints, TUTORIAL_HINTS),
        hintsOff: savedTutorial.hintsOff === true,
        upgradesShown: savedTutorial.upgradesShown === true,
      };
    } else {
      state.tutorial = { steps: {}, skipped: true, hints: null, hintsOff: false };
    }

    // Erst-Bonus: Spielstände ohne diesen Wert hatten die Katze entweder schon
    // (dann gilt der Bonus als eingelöst) oder noch nie freigeschaltet
    if (['none', 'pending', 'used'].includes(saved.catFirstBonus)) {
      state.catFirstBonus = saved.catFirstBonus;
    } else {
      const hadCat = (saved.gadgets && saved.gadgets.luckyCat === true) || isValidAmount(saved.catReadyAt);
      state.catFirstBonus = hadCat ? 'used' : 'none';
    }

    const isSymbol = (value) => value === 'paw' || value === 'stone';
    const spin = saved.catSpin;
    if (spin && Array.isArray(spin.results) && spin.results.length >= 1
      && spin.results.length <= SLOT_REELS && spin.results.every(isSymbol)) {
      const granted = Number.isInteger(spin.granted) ? spin.granted : 0;
      state.catSpin = {
        results: spin.results.slice(),
        granted: Math.min(Math.max(granted, 0), spin.results.length),
      };
    } else if (spin && isSymbol(spin.result)) {
      // Spielstand der früheren Ein-Walzen-Version
      state.catSpin = { results: [spin.result], granted: 0 };
    }

    // V2-Spielstände aus der Zeit vor dem eigenen V2-Balancing: Dort startete
    // der V2 mit 10 aktiven Ports und die Upgrades wurden zu V1-Preisen gekauft.
    // Jetzt startet er mit 0/10 Ports wie ein neuer Switch: Alle dafür
    // ausgegebenen Bits kommen zurück, Upgrades und Freischaltungen beginnen
    // neu (auch "Der erste Port"). Gadgets, Boosts und Statistik bleiben.
    if (state.switchModel !== 'v1' && saved.balanceVersion !== BALANCE_VERSION) {
      refundSwitchUpgrades(SWITCH_MODELS.v1);
      state.switchEarnedBase = state.stats.totalEarned;
    }

    // Rubys (erst nach allen Anpassungen der Stufen): Der gutgeschriebene
    // Wert liegt nie über dem tatsächlichen Switch-Wert. Spielstände von vor
    // den Rubys bekommen genau den aktuellen Switch-Wert – einmalig, weil er
    // danach als gutgeschrieben gespeichert wird.
    const switchValue = getSwitchRubyValue();
    if (isValidAmount(saved.rubies) && isValidAmount(saved.rubyCredited)) {
      state.rubies = Math.floor(saved.rubies) + (state.chapter === 2 ? getCrewRefund(saved.crew) : 0); // Crashkurse der früheren Crew zurück (crew.js)
      // Rack-Switch: darf darüber liegen (nach dem Ausbau wieder gekauft, siehe takeOutUnit)
      state.rubyCredited = getSwitchModel().rack ? Math.floor(saved.rubyCredited) : Math.min(Math.floor(saved.rubyCredited), switchValue);
    } else {
      state.rubies = 0;
      state.rubyCredited = 0;
    }
    syncRubies(); // Stufen, die noch nicht gutgeschrieben sind (sonst nichts)
    shrinkOldRacks(); // Spielstände mit mehr Stellplätzen als heute (racks.js)
    trimOldSwitches(); // Spielstände mit mehr als SWITCH_MAX Switches (braucht die fertigen Rubys)
  } catch (error) {
    console.warn('Spielstand konnte nicht geladen werden:', error);
  }
}

/* ---------- DOM-Elemente ---------- */

const bitsEl = document.getElementById('bits');
const bitsUnitEl = document.getElementById('bits-unit');
const bitsDecEl = document.getElementById('bits-dec');
const bitsDisplayEl = document.getElementById('bits-display');
const bitsValueEl = document.getElementById('bits-value');
const bitsTierEl = document.getElementById('bits-tier');
const bitsHeadEl = document.getElementById('bits-head');
const bitsGlowEl = document.getElementById('bits-glow');
const bitsGainEl = document.getElementById('bits-gain');
const bitsFromEl = document.getElementById('bits-from');
const bitsNextEl = document.getElementById('bits-next');
const bitsProgressFillEl = document.getElementById('bits-progress-fill');
const perClickEl = document.getElementById('per-click');
const perSecondEl = document.getElementById('per-second');
const clickNoteEl = document.getElementById('click-note');
const ratePortsEl = document.getElementById('rate-ports');
const rateAutoEl = document.getElementById('rate-auto');
const rateBarPortsEl = document.getElementById('rate-bar-ports');
const rateBarAutoEl = document.getElementById('rate-bar-auto');

/*
 * Übersicht unter dem Switch (pro Klick | Produktion | Rubys) – immer die tatsächlich
 * wirksamen Werte, berechnet mit denselben Funktionen wie das Spiel selbst:
 *  - pro Klick:   getBitsPerClick() (Klick-Upgrades × Firmware), während
 *                 einer Klickkombi zusätzlich × Kombi-Multiplikator
 *  - Ports:       getPortThroughput() = Ports × Port-Tempo × Goldkontakte
 *  - Automatisch: was der Automatik-Bonus (CPU, Kühlung, Firmware – durch
 *                 die Ports begrenzt) zusätzlich erzeugt = Gesamt − Ports
 *  - Gesamt:      getBitsPerSecond() × aktive Boosts × Aktivität (Kapitel 2)
 * Boosts wirken auf die ganze automatische Produktion; sie werden deshalb
 * anteilig auf Ports und Automatik verteilt, damit die Summe stimmt.
 */
const shownRates = {};
function setRateText(el, key, text) {
  if (shownRates[key] === text) return; // nur bei Änderung schreiben
  shownRates[key] = text;
  el.textContent = text;
}

function updateProductionOverview() {
  // Ertrag pro Klick
  const comboMultiplier = isComboOn() ? getComboMultiplier() : 1;
  const clickBoost = getBoostMultiplier(Date.now(), 'click');
  setRateText(perClickEl, 'click', formatClickBits(getBitsPerClick() * comboMultiplier * clickBoost));
  const notes = [];
  if (comboMultiplier > 1) {
    notes.push(`Kombi ×${comboMultiplier.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  }
  if (clickBoost > 1) notes.push(`Boost ×${clickBoost.toLocaleString('de-DE')}`);
  setRateText(clickNoteEl, 'note', notes.length > 0 ? `inkl. ${notes.join(' · ')}` : '');
  // Während eines Klick-Boosts leuchtet der Klick-Wert in der Boost-Farbe
  perClickEl.classList.toggle('is-boosted', clickBoost > 1);

  // Produktion
  const boostMultiplier = getBoostMultiplier();
  const base = getBitsPerSecond();
  // weitere Rack-Einschübe und Server zählen zu "Ports" (ihre Produktion steckt im Rack)
  const parked = getParkedRate() + getServerRate();
  // (Errungenschaften, Rack-Bonus und VLANs verstärken beides, sind also keine "Übertaktung")
  const ports = Math.min(getPortThroughput() * getSharedRateFactor() * (1 + getMainVlanBonus('auto')), base - parked) + parked;
  const total = base * boostMultiplier * getActivityMultiplier();
  const portsShare = base > 0 ? Math.min(1, ports / base) : 0;
  setRateText(perSecondEl, 'total', formatRate(total));
  setRateText(ratePortsEl, 'ports', formatRate(total * portsShare));
  setRateText(rateAutoEl, 'auto', formatRate(total * (1 - portsShare)));
  rateAutoEl.classList.toggle('is-ups', getMainUpsFactor() > 1); // USV gibt Strom: Blitz
  // Während eines Boosts leuchtet die Gesamtzahl in der Boost-Farbe (siehe updateBoostMeters)
  perSecondEl.classList.toggle('is-boosted', boostMultiplier > 1);
  // Der Eintrag erscheint erst, wenn es wirklich Produktion gibt (z. B. ab dem ersten Port)
  setInfoItemVisible(productionPanelEl, base > 0);

  const portsPercent = `${(portsShare * 100).toFixed(1)}%`;
  if (shownRates.bar !== portsPercent) {
    shownRates.bar = portsPercent;
    rateBarPortsEl.style.width = base > 0 ? portsPercent : '0%';
    rateBarAutoEl.style.width = base > 0 ? `${((1 - portsShare) * 100).toFixed(1)}%` : '0%';
  }
}
/*
 * Infobox unter dem Switch: Einträge ein-/ausblenden. Nicht verfügbare
 * Einträge sind [hidden] und belegen keinen Platz:
 *   - Produktion: nur bei tatsächlicher Produktion (> 0 Bit/s)
 * Kommt ein Eintrag dazu, wächst die Box weich auf ihre neue Größe und der
 * Eintrag blendet ein; fällt einer weg, blendet er aus und die Box schrumpft.
 * Beim ersten Aufbau und bei "Bewegung reduzieren" ohne Animation.
 */
const infoBarEl = document.getElementById('info-bar');
const productionPanelEl = document.getElementById('production-panel');
const infoItemState = new Map(); // Eintrag -> { shown, anim }
let infoBarAnim = null;

function canAnimateInfoBar() {
  return uiReady && !reduceMotion.matches && typeof Element.prototype.animate === 'function';
}

// Box von ihrer alten auf die neue Größe gleiten lassen
function resizeInfoBar(before) {
  const after = infoBarEl.getBoundingClientRect();
  if (Math.abs(before.width - after.width) < 0.5 && Math.abs(before.height - after.height) < 0.5) return;
  if (infoBarAnim) infoBarAnim.cancel();
  infoBarAnim = infoBarEl.animate(
    [
      { width: `${before.width}px`, height: `${before.height}px` },
      { width: `${after.width}px`, height: `${after.height}px` },
    ],
    { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );
}

function setInfoItemVisible(el, visible) {
  let entry = infoItemState.get(el);
  if (!entry) {
    entry = { shown: null, anim: null };
    infoItemState.set(el, entry);
  }
  if (entry.shown === visible) return;
  const first = entry.shown === null;
  entry.shown = visible;
  if (entry.anim) {
    entry.anim.cancel();
    entry.anim = null;
  }
  if (first || !canAnimateInfoBar()) {
    el.hidden = !visible;
    return;
  }

  if (visible) {
    const before = infoBarEl.getBoundingClientRect();
    el.hidden = false;
    resizeInfoBar(before);
    entry.anim = el.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, delay: 140, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
    );
    return;
  }

  // Ausblenden: erst der Eintrag, danach schrumpft die Box
  const out = el.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 220, easing: 'ease-in', fill: 'forwards' }
  );
  entry.anim = out;
  out.finished.then(() => {
    if (entry.anim !== out) return; // inzwischen wieder eingeblendet
    entry.anim = null;
    const before = infoBarEl.getBoundingClientRect();
    el.hidden = true;
    out.cancel();
    resizeInfoBar(before);
  }, () => {});
}

// Rubys bleiben anfangs verborgen (gesammelt werden sie trotzdem): Sie
// erscheinen, sobald am V1 Port RUBY_REVEAL_PORTS aktiv ist (oder ein späterer
// Switch eingebaut ist) – und bleiben ab dann für immer sichtbar: Infobox,
// Ruby-Zuwachs der Upgrades, Ruby-Belohnungen der Level, Tutorial-Schritt.
const RUBY_REVEAL_PORTS = 5;

function areRubiesShown() {
  if (!state.rubiesRevealed
    && (state.switchModel !== SWITCH_ORDER[0] || getPortCount() >= RUBY_REVEAL_PORTS)) {
    state.rubiesRevealed = true;
  }
  return state.rubiesRevealed;
}
const switchEl = document.getElementById('switch');
const wrapperEl = document.getElementById('switch-wrapper');
const portRowEl = document.getElementById('port-row');
const displayPortsEl = document.getElementById('display-ports');
const displaySpeedEl = document.getElementById('display-speed');
const displayTotalEl = document.getElementById('display-total');
const effectsEl = document.getElementById('effects');
const upgradeListEl = document.getElementById('upgrade-list');

// Hier merken wir uns die Elemente jeder Upgrade-Karte
const upgradeElements = {};

// Steckplätze am Switch: [{ slot, actLed }]
const portSlots = [];

/* ---------- Switch: Port-Steckplätze ---------- */

// Cisco-ähnliche Bezeichnung: Port 1 = Fa0/1 (V1, V2) bzw. Gi1/0/1 (V3) …
// (wächst automatisch mit, wenn MAX_PORTS größer wird)
function getPortName(index) {
  return `${getPortPrefix()}${index + 1}`;
}

// Beschriftung am Gehäuse: beim V3 (24 Ports, eng) nur die Nummer wie bei
// echten Rack-Switches, sonst der volle Name
function getPortCaption(index) {
  return getSwitchModel().portPrefix ? String(index + 1) : getPortName(index);
}

// SFP-Steckplätze rechts neben den Ports (nur V3): [{ slot }]
const sfpRowEl = document.getElementById('sfp-row');
const sfpSlots = [];
let shownSfpCount = null;

function buildSfpSlots() {
  for (let i = 0; i < MAX_SFP_SLOTS; i++) {
    const slot = document.createElement('span');
    slot.className = 'sfp-slot';
    slot.innerHTML = `
      <span class="port-led sfp-led"></span>
      <span class="sfp-cage"><span class="sfp-module"><span class="sfp-tab"></span></span></span>
      <span class="led-caption sfp-name">SFP${i + 1}</span>
    `;
    slot.style.setProperty('--act-delay', `${(Math.random() * -3).toFixed(2)}s`);
    sfpRowEl.appendChild(slot);
    sfpSlots.push({ slot });
  }
}

// Eingesetzte SFP-Module anzeigen (neues Modul leuchtet kurz auf)
function updateSfpSlots() {
  const max = getMaxSfpSlots();
  const count = getSfpCount();
  sfpRowEl.hidden = max === 0;
  if (count === shownSfpCount) return;
  sfpSlots.forEach(({ slot }, index) => {
    slot.hidden = index >= max;
    const isActive = index < count;
    const isNew = shownSfpCount !== null && isActive && index >= shownSfpCount;
    slot.classList.toggle('active', isActive);
    if (isNew) {
      slot.classList.add('just-added');
      setTimeout(() => slot.classList.remove('just-added'), 900);
    }
  });
  shownSfpCount = count;
}

function buildPorts() {
  for (let i = 0; i < MAX_PORTS; i++) {
    const slot = document.createElement('span');
    slot.className = 'port-slot';
    slot.innerHTML = `
      <span class="port-leds">
        <span class="port-led link-led"></span>
        <span class="port-led act-led"></span>
      </span>
      <span class="rj45"><span class="rj45-pins"></span></span>
      <span class="led-caption port-name">${getPortName(i)}</span>
    `;
    // Jeder Port flackert in einem etwas anderen Takt
    slot.style.setProperty('--act-delay', `${(Math.random() * -3).toFixed(2)}s`);

    portRowEl.appendChild(slot);
    portSlots.push({
      slot,
      leds: [slot.querySelector('.link-led'), slot.querySelector('.act-led')],
      rj45: slot.querySelector('.rj45'),
      caption: slot.querySelector('.port-name'),

    });
  }
}

let shownPortCount = null;

// Schaltet so viele Steckplätze frei, wie der Spieler Ports besitzt
function updatePorts() {
  updateSfpSlots();
  const count = getPortCount();
  if (count === shownPortCount) return;

  portSlots.forEach(({ slot }, index) => {
    const isActive = index < count;
    const isNew = shownPortCount !== null && isActive && index >= shownPortCount;
    slot.classList.toggle('active', isActive);

    if (isNew) {
      slot.classList.add('just-added');
      setTimeout(() => slot.classList.remove('just-added'), 900);
    }
  });

  shownPortCount = count;
}

/* ---------- Klick-Animationen am Switch ---------- */
/*
 * Die Animationen laufen über die Web Animations API (element.animate).
 * Vorteil: Jede Animation lässt sich sofort abbrechen und neu starten –
 * auch bei sehr schnellen Klicks – ohne Klassen-Tricks oder Reflows.
 * Am Ende kehrt jedes Element automatisch in seinen CSS-Zustand zurück.
 */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// Goldenes Aufleuchten der Ports (startet hell, klingt dann weich ab; Farben: CSS .port-gold)
const GOLD_KEYFRAMES = [
  { offset: 0, opacity: 1 },
  { offset: 0.35, opacity: 0.95 },
  { offset: 1, opacity: 0 },
];

// Druckeffekt: kurz nach unten drücken, dann federnd zurückspringen
const PRESS_KEYFRAMES = [
  { offset: 0, transform: 'translateY(0) scale(1)', filter: 'brightness(1)' },
  { offset: 0.14, transform: 'translateY(5px) scale(0.965)', filter: 'brightness(1.18)', easing: 'cubic-bezier(0.2, 0, 0.2, 1)' },
  { offset: 0.45, transform: 'translateY(-3px) scale(1.012)', filter: 'brightness(1.06)', easing: 'ease-in-out' },
  { offset: 0.7, transform: 'translateY(1px) scale(0.997)', filter: 'brightness(1)', easing: 'ease-in-out' },
  { offset: 1, transform: 'translateY(0) scale(1)', filter: 'brightness(1)' },
];

// Lichtschein auf dem Gehäuse: leuchtet schnell auf, verblasst weich
const SHINE_KEYFRAMES = [
  { offset: 0, opacity: 0 },
  { offset: 0.12, opacity: 1, easing: 'cubic-bezier(0.25, 0.6, 0.3, 1)' },
  { offset: 1, opacity: 0 },
];

// Weicher Glow-Impuls hinter dem Switch beim Upgrade-Kauf
const UPGRADE_GLOW_KEYFRAMES = [
  { offset: 0, opacity: 0, transform: 'scale(0.98)' },
  { offset: 0.2, opacity: 1, transform: 'scale(1)', easing: 'ease-out' },
  { offset: 1, opacity: 0, transform: 'scale(1.03)' },
];

// Farben der Glitzer-Partikel: [Sternfarbe, Lichthof]
const SPARKLE_COLORS = [
  ['#cffafe', 'rgba(34, 211, 238, 0.75)'], // Cyan
  ['#d1fae5', 'rgba(52, 211, 153, 0.7)'],  // Grün
  ['#fef3c7', 'rgba(251, 191, 36, 0.7)'],  // Gold
];
const SPARKLES_PER_UPGRADE = 16;
const MAX_SPARKLES = 64; // Obergrenze, falls sehr schnell hintereinander gekauft wird

const switchShineEl = document.getElementById('switch-shine');
const switchGlowEl = document.getElementById('switch-glow');
let pressAnimation = null;
let shineAnimation = null;
let glowAnimation = null;

// Lässt alle Lichter der vorhandenen Ports kurz golden aufleuchten
// Das Gold liegt als EINE fertig gezeichnete Ebene über den Ports (.port-gold) und
// blendet als Ganzes aus. Einzeln animiert wären es beim Racky V2 72 Animationen
// je Klick, das bremst schnelles Klicken stark.
const portGold = { el: null, key: '', animation: null };

function buildPortGold(count) {
  const bay = portRowEl.parentNode;
  const key = `${switchEl.dataset.model}|${count}|${bay.offsetWidth}|${bay.offsetHeight}`;
  if (portGold.key === key) return;
  portGold.key = key;
  if (!portGold.el) {
    portGold.el = document.createElement('span');
    portGold.el.className = 'port-gold';
    portGold.el.setAttribute('aria-hidden', 'true');
    bay.appendChild(portGold.el);
  }
  const root = portGold.el.offsetParent;
  // Lage im Layout: unabhängig von Druck-Animation und Verkleinerung
  const copy = (el, className) => {
    let x = 0;
    let y = 0;
    for (let node = el; node && node !== root; node = node.offsetParent) {
      x += node.offsetLeft + (node === el ? 0 : node.clientLeft);
      y += node.offsetTop + (node === el ? 0 : node.clientTop);
    }
    const { borderTopWidth, borderRadius } = getComputedStyle(el); // Rahmen je Modell verschieden dick
    return `<i class="${className}" style="left:${x}px;top:${y}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px;border-width:${borderTopWidth};border-radius:${borderRadius}"></i>`;
  };
  portGold.el.innerHTML = portSlots.slice(0, count)
    .map(({ leds, rj45 }) => leds.map((led) => copy(led, 'is-led')).join('') + copy(rj45, 'is-port')).join('');
}

function flashPortsGold() {
  const count = getPortCount();
  if (!count) return;
  buildPortGold(count);
  // Vorherige Animation abbrechen, damit sie bei schnellen Klicks neu startet
  if (portGold.animation) portGold.animation.cancel();
  portGold.animation = portGold.el.animate(GOLD_KEYFRAMES, { duration: reduceMotion.matches ? 200 : 480, easing: 'ease-out' });
}

// Druckeffekt und Lichtschein des Switches (clientX/clientY = null: Tastatur -> Mitte)
function animateSwitchPress(clientX, clientY) {
  const rect = wrapperEl.getBoundingClientRect();
  const x = clientX === null ? 50 : ((clientX - rect.left) / rect.width) * 100;
  const y = clientY === null ? 50 : ((clientY - rect.top) / rect.height) * 100;
  switchShineEl.style.setProperty('--shine-x', `${x.toFixed(1)}%`);
  switchShineEl.style.setProperty('--shine-y', `${y.toFixed(1)}%`);

  if (shineAnimation) shineAnimation.cancel();
  shineAnimation = switchShineEl.animate(SHINE_KEYFRAMES, { duration: reduceMotion.matches ? 250 : 520 });

  if (reduceMotion.matches) return;

  if (pressAnimation) pressAnimation.cancel();
  pressAnimation = switchEl.animate(PRESS_KEYFRAMES, { duration: 380 });
}

// Funkeln beim Upgrade-Kauf: Glow-Impuls + Glitzer-Partikel rund um den Switch
function celebrateUpgrade() {
  if (glowAnimation) glowAnimation.cancel();
  glowAnimation = switchGlowEl.animate(UPGRADE_GLOW_KEYFRAMES, {
    duration: reduceMotion.matches ? 300 : 700,
  });

  if (reduceMotion.matches) return;

  const free = MAX_SPARKLES - effectsEl.querySelectorAll('.sparkle').length;
  const count = Math.min(SPARKLES_PER_UPGRADE, free);
  const width = switchEl.offsetWidth;
  const height = switchEl.offsetHeight;

  for (let i = 0; i < count; i++) {
    spawnSparkle(width, height);
  }
}

// Erzeugt einen Partikel an einer zufälligen Stelle am Rand des Switches
function spawnSparkle(width, height) {
  // Zufälliger Punkt auf dem Umfang des Gehäuses
  const perimeter = 2 * (width + height);
  let t = Math.random() * perimeter;
  let x;
  let y;
  if (t < width) {
    x = t; y = 0;
  } else if ((t -= width) < height) {
    x = width; y = t;
  } else if ((t -= height) < width) {
    x = width - t; y = height;
  } else {
    x = 0; y = t - width;
  }

  // Flugrichtung: vom Mittelpunkt nach außen, leicht nach oben treibend
  const dirX = x - width / 2;
  const dirY = y - height / 2;
  const length = Math.hypot(dirX, dirY) || 1;
  const distance = 18 + Math.random() * 30;
  const dx = (dirX / length) * distance;
  const dy = (dirY / length) * distance - 10;

  const [color, glow] = SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)];
  const size = 9 + Math.random() * 9;
  const spin = Math.random() < 0.5 ? -90 : 90;

  const sparkle = document.createElement('span');
  sparkle.className = 'sparkle';
  sparkle.style.left = `${x - size / 2}px`;
  sparkle.style.top = `${y - size / 2}px`;
  sparkle.style.setProperty('--size', `${size.toFixed(1)}px`);
  sparkle.style.setProperty('--color', color);
  sparkle.style.setProperty('--glow', glow);
  effectsEl.appendChild(sparkle);

  const animation = sparkle.animate(
    [
      { transform: 'translate(0, 0) scale(0) rotate(0deg)', opacity: 0 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45}px) scale(1) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.2) rotate(${spin}deg)`, opacity: 0 },
    ],
    {
      duration: 650 + Math.random() * 400,
      delay: Math.random() * 180,
      easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
      fill: 'backwards',
    }
  );
  animation.onfinish = () => sparkle.remove();
  animation.oncancel = () => sparkle.remove();
}

/* ---------- Upgrade-Karten aufbauen ---------- */

const buyModesEl = document.getElementById('buy-modes');
const categoryElements = {}; // je Klasse: { section, list, total }

// Kaufmengen-Schalter x1 / x10 / x50 / x100 / MAX
function buildBuyModes() {
  BUY_MODES.forEach((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'buy-mode';
    button.dataset.mode = String(mode);
    button.textContent = mode === 'max' ? 'MAX' : `x${mode}`;
    button.addEventListener('click', () => setBuyMode(mode));
    buyModesEl.appendChild(button);
  });
  updateBuyModes();
}

function setBuyMode(mode) {
  state.buyMode = mode;
  updateBuyModes();
  updateUI();
  saveGame();
}

// Hebt die gewählte Kaufmenge hervor
function updateBuyModes() {
  buyModesEl.querySelectorAll('.buy-mode').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === String(state.buyMode)));
  });
}

// Abschnitte für die Upgrade-Klassen (nur Klassen, die auch Upgrades haben)
function buildCategories() {
  UPGRADE_CATEGORIES.forEach((category) => {
    if (!UPGRADES.some((upgrade) => getCategory(upgrade) === category.id)) return;

    const section = document.createElement('section');
    section.className = 'upgrade-category';
    section.dataset.category = category.id;
    section.innerHTML = `
      <div class="category-head">
        <span class="category-icon" aria-hidden="true">${category.icon}</span>
        <span class="category-text">
          <span class="category-title"></span>
          <span class="category-sub"></span>
        </span>
        <span class="category-total"></span>
      </div>
      <div class="category-list"></div>
    `;
    section.querySelector('.category-title').textContent = category.title;
    section.querySelector('.category-sub').textContent = category.subtitle;

    categoryElements[category.id] = {
      section,
      list: section.querySelector('.category-list'),
      total: section.querySelector('.category-total'),
    };
    upgradeListEl.appendChild(section);
  });
}

/*
 * Kompakte Shop-Karte (Upgrades und Gadgets):
 *   Zeile 1: Name · Stufe/Status · [?]          ┌──────────┐
 *   Zeile 2: wichtigster Effekt (Kennfarbe)     │ KAUFEN   │
 *                                               │ 3,01 kBit│
 *   ▼ ausklappbar: vollständige Beschreibung    └──────────┘
 * Die Beschreibung gleitet UNTER der Zeile auf (die Karte wird höher), sie
 * verdeckt also nie Preis oder Kaufbutton. Es ist immer höchstens eine offen.
 */
let shopCardCount = 0;

function createShopCard(name, description, className = 'upgrade') {
  const card = document.createElement('article');
  card.className = className;
  const descId = `shop-desc-${++shopCardCount}`;
  card.innerHTML = `
    <div class="upgrade-info">
      <div class="upgrade-head">
        <h3 class="upgrade-name"></h3>
        <button class="info-btn" type="button" aria-expanded="false" aria-controls="${descId}">?</button>
      </div>
      <div class="upgrade-sub">
        <span class="upgrade-effect"><span class="effect-main"></span></span>
        <span class="upgrade-owned"></span>
      </div>
    </div>
    <button class="buy-btn" type="button">
      <span class="buy-label">Kaufen</span>
      <span class="buy-price"></span>
    </button>
    <div class="upgrade-more" id="${descId}" aria-hidden="true">
      <div class="upgrade-more-inner">
        <div class="upgrade-detail">
          <p class="upgrade-desc"></p>
          <p class="upgrade-status"></p>
        </div>
      </div>
    </div>
  `;

  // Texte mit textContent setzen (sicher und einfach)
  card.querySelector('.upgrade-name').textContent = name;
  card.querySelector('.upgrade-name').title = name;
  card.querySelector('.upgrade-desc').textContent = description;

  const infoButton = card.querySelector('.info-btn');
  infoButton.setAttribute('aria-label', `Beschreibung: ${name}`);
  infoButton.addEventListener('click', () => toggleShopInfo(card));

  return {
    card,
    owned: card.querySelector('.upgrade-owned'),
    status: card.querySelector('.upgrade-status'),
    effect: card.querySelector('.upgrade-effect'),
    effectMain: card.querySelector('.effect-main'),
    label: card.querySelector('.buy-label'),
    price: card.querySelector('.buy-price'),
    button: card.querySelector('.buy-btn'),
  };
}

/* ---------- Ausklappbare Beschreibung ("?") ---------- */
let openInfoCard = null;

function setShopInfo(card, open) {
  card.classList.toggle('is-open', open);
  card.querySelector('.info-btn').setAttribute('aria-expanded', String(open));
  card.querySelector('.upgrade-more').setAttribute('aria-hidden', String(!open));
}

function toggleShopInfo(card) {
  const open = openInfoCard !== card;
  if (openInfoCard) setShopInfo(openInfoCard, false);
  openInfoCard = open ? card : null;
  if (open) setShopInfo(card, true);
}

function closeShopInfo() {
  if (!openInfoCard) return;
  setShopInfo(openInfoCard, false);
  openInfoCard = null;
}

// Schließen: Klick außerhalb der offenen Karte oder Escape
function initShopInfo() {
  // Die Kaufmengen-Leiste klebt (Desktop) direkt unter den Registern
  const tabsEl = document.querySelector('.shop-tabs');
  const setTabsHeight = () => shopEl.style.setProperty('--tabs-h', `${tabsEl.offsetHeight}px`);
  setTabsHeight();
  window.addEventListener('resize', setTabsHeight);

  document.addEventListener('pointerdown', (event) => {
    if (openInfoCard && !openInfoCard.contains(event.target)) closeShopInfo();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openInfoCard) {
      const button = openInfoCard.querySelector('.info-btn');
      closeShopInfo();
      button.focus();
    }
  });
}

// Effekt-Text in Hauptwirkung und Zusatz aufteilen:
// "+5 % Port-Durchsatz · jetzt +30 %" -> Effektzeile "+5 % Port-Durchsatz",
// der Zusatz "jetzt +30 %" wandert klein hinter die Stufe
// Text nur schreiben, wenn er sich geändert hat (updateUI läuft alle 100 ms)
// (schon gleicher Text erzeugt sonst einen neuen Textknoten und damit neues Layout)
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function setAttr(el, name, value) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function setCardText(refs, key, el, text) {
  const cacheKey = `_${key}`;
  if (refs[cacheKey] === text) return;
  refs[cacheKey] = text;
  el.textContent = text;
}

function splitEffectText(text) {
  const index = text.indexOf(' · ');
  return index < 0 ? [text, ''] : [text.slice(0, index), text.slice(index + 3)];
}

function buildUpgrades() {
  buildBuyModes();
  buildCategories();
  buildNextUpgradeCard();

  UPGRADES.forEach((upgrade) => {
    const refs = createShopCard(upgrade.name, upgrade.description);
    if (upgrade.starter) refs.card.classList.add('upgrade-starter'); // rot hervorgehoben
    // Ruby-Zuwachs dieses Kaufs, klein neben dem Namen (z. B. "◆ +4")
    refs.ruby = document.createElement('span');
    refs.ruby.className = 'ruby-gain';
    refs.card.querySelector('.upgrade-head').insertBefore(refs.ruby, refs.card.querySelector('.info-btn'));
    refs.button.addEventListener('click', () => buyUpgrade(upgrade));
    upgradeElements[upgrade.id] = refs;
    categoryElements[getCategory(upgrade)].list.appendChild(refs.card);
  });
}

/* ---------- Bits-Anzeige: Zählanimation und Gewinn-Rückmeldung ----------
 *
 * Intern bleibt state.bits immer exakt – animiert wird nur der angezeigte Wert.
 *
 * Zählen: Bei sichtbaren Gewinnen läuft der angezeigte Wert weich zum echten
 * Wert hinterher (0,35 s, bei größeren Gewinnen bis 0,9 s, am Ende
 * abbremsend). Die Schleife läuft nur, solange
 * es etwas aufzuholen gibt, und stoppt danach von selbst. Normale Produktion
 * und Ausgaben werden sofort angezeigt (Ausgaben nie "rückwärts zählen").
 *
 * Reaktion nach Größe – gemessen in "Sekunden normalem Einkommen"
 * (Produktion ohne Boosts bzw. Klick-Ertrag beim aktuellen Klick-Tempo):
 *   Stufe 0 – Klick:          kurzes, kaum merkliches Anheben der Zahl
 *   Stufe 1 – größer (≥ 8 s): weicher Lichtimpuls hinter der Zahl
 *   Stufe 2 – groß  (≥ 60 s oder ≥ halbes Guthaben): Lichtexplosion,
 *             Lichtstreifen über die Zahl und schwebendes "+X"
 *   Neue Größenordnung (z. B. erstmals kBit): wie Stufe 2, dazu leuchtet die
 *             Plakette auf und die Zahl wechselt in die neue Farbe
 * Gewinne werden 250 ms gesammelt und dann gemeinsam bewertet, damit schnelle
 * Klicks oder Boost-Produktion nicht dauernd Effekte auslösen. Alle Effekte
 * sind einmalige Web-Animationen (nur transform/opacity, ein Streifen per
 * background-position) ohne zusätzliche DOM-Elemente.
 */
const TIER_NAMES = ['', 'Kilo', 'Mega', 'Giga', 'Tera', 'Peta', 'Exa', 'Zetta', 'Yotta'];
const TIER_WORDS = ['', 'Tausend', 'Millionen', 'Milliarden', 'Billionen', 'Billiarden', 'Trillionen', 'Trilliarden', 'Quadrillionen'];
const BITS_ROLL_MS = 350;       // ms: Dauer des Hochzählens bei Klicks
const BITS_ROLL_MS_MID = 600;   // ms: bei größeren Gewinnen
const BITS_ROLL_MS_BIG = 900;   // ms: bei großen Gewinnen
const GAIN_WINDOW_MS = 250;     // Gewinne so lange sammeln, dann bewerten
const GAIN_PULSE_SEC = 8;       // ab so vielen Sekunden Einkommen: Lichtimpuls
const GAIN_BURST_SEC = 60;      // ab so vielen Sekunden Einkommen: großer Effekt
const POP_MIN_INTERVAL = 110;   // ms zwischen zwei Klick-Anhebungen
const PULSE_MIN_INTERVAL = 600; // ms zwischen zwei Lichtimpulsen
const BURST_MIN_INTERVAL = 1500; // ms zwischen zwei großen Effekten

const bitsFx = {
  shown: 0,             // angezeigter Wert
  frame: null,          // laufende Zählschleife
  rollFrom: 0,          // Startwert, Startzeit und Dauer des Hochzählens
  rollStart: 0,
  rollDuration: BITS_ROLL_MS,
  rollPending: false,   // seit der letzten Anzeige kam ein Gewinn dazu
  gain: 0,              // gesammelte Gewinne (Klicks, Boost-Anteil, Admin …)
  clickGain: 0,         // davon durch Klicks
  windowStart: 0,
  tier: -1,             // angezeigte Größenordnung
  bestTier: 0,          // höchste in dieser Sitzung erreichte Größenordnung
  lastPop: -Infinity,
  lastPulse: -Infinity,
  lastBurst: -Infinity,
  text: {},             // zuletzt geschriebene Texte (nur bei Änderung schreiben)
  anim: {},             // laufende Web-Animationen je Ziel (werden ersetzt)
};

// Gewinn melden (Klick, zusätzlicher Boost-Ertrag, Admin). Nur für die Optik.
function noteBitsGain(amount, fromClick = false) {
  if (!(amount > 0)) return;
  if (bitsFx.gain === 0) bitsFx.windowStart = performance.now();
  bitsFx.gain += amount;
  bitsFx.rollPending = true;
  if (fromClick) bitsFx.clickGain += amount;
}

// Größenordnung wie in splitSI: 0 = unter 1.000, 1 = k, 2 = M …
function getBitsTier(value) {
  let tier = 0;
  let scaled = Math.max(0, value);
  while (scaled >= 1000 && tier < SI_PREFIXES.length - 1) {
    scaled /= 1000;
    tier++;
  }
  return tier;
}

// Kleinster sichtbarer Schritt der Anzeige (1 Bit bzw. 0,01 kBit, 0,01 MBit …)
function getBitsDisplayStep(value) {
  const tier = getBitsTier(value);
  return tier === 0 ? 1 : Math.pow(1000, tier) / 100;
}

function setBitsText(el, key, text) {
  if (bitsFx.text[key] === text) return;
  bitsFx.text[key] = text;
  el.textContent = text;
}

// Startet eine einmalige Animation und ersetzt eine noch laufende auf demselben Ziel
function playBitsAnim(key, el, keyframes, options) {
  if (bitsFx.anim[key]) bitsFx.anim[key].cancel();
  bitsFx.anim[key] = el.animate(keyframes, options);
}

function canAnimateBits() {
  return uiReady && !introRunning && !reduceMotion.matches && typeof Element.prototype.animate === 'function';
}

// Zeichnet einen Wert: "20" groß, ",00" kleiner, "kBit" klein
function renderBits(value) {
  const si = splitSI(value);
  let whole = si.text;
  let decimals = '';
  if (si.prefix) {
    const comma = si.text.lastIndexOf(',');
    whole = si.text.slice(0, comma);
    decimals = si.text.slice(comma);
  }
  setBitsText(bitsEl, 'whole', whole);
  setBitsText(bitsDecEl, 'dec', decimals);
  setBitsText(bitsUnitEl, 'unit', si.prefix ? `${si.prefix}Bit` : '');

  // Größenordnung: Farbe, Plakette und Fortschritt bis zur nächsten Stufe
  const tier = getBitsTier(value);
  if (tier !== bitsFx.tier) {
    const previous = bitsFx.tier;
    bitsFx.tier = tier;
    bitsDisplayEl.dataset.tier = String(Math.min(tier, 5));
    bitsTierEl.hidden = tier === 0;
    bitsTierEl.innerHTML = tier === 0 ? '' : `<b>${TIER_NAMES[tier].toUpperCase()}</b> · ${TIER_WORDS[tier]}`;
    bitsFromEl.textContent = `${SI_PREFIXES[tier]}Bit`;
    bitsNextEl.textContent = tier < SI_PREFIXES.length - 1 ? `${SI_PREFIXES[tier + 1]}Bit` : '∞';
    // Feier nur beim ersten Erreichen (nicht nach Ausgeben und Wiederverdienen)
    if (previous >= 0 && tier > bitsFx.bestTier && canAnimateBits()) celebrateTier(tier);
  }
  bitsFx.bestTier = Math.max(bitsFx.bestTier, tier);

  // logarithmisch: 1 → 10 → 100 → 1.000 sind je ein Drittel der Leiste
  const inTier = Math.max(1, value / Math.pow(1000, tier));
  const progress = tier >= SI_PREFIXES.length - 1 ? 1 : Math.min(1, Math.log10(inTier) / 3);
  const width = `${(progress * 100).toFixed(1)}%`;
  if (bitsFx.text.progress !== width) {
    bitsFx.text.progress = width;
    bitsProgressFillEl.style.width = width;
  }
}

// Zählt vom aktuell angezeigten Wert weich zum echten Wert (feste Dauer,
// am Ende abbremsend). Ein neuer Gewinn startet ab dem aktuellen Stand neu.
function startBitsRoll(now, duration) {
  const remaining = bitsFx.frame ? bitsFx.rollStart + bitsFx.rollDuration - now : 0;
  bitsFx.rollFrom = bitsFx.shown;
  bitsFx.rollStart = now;
  bitsFx.rollDuration = Math.max(duration, remaining);
  if (!bitsFx.frame) bitsFx.frame = requestAnimationFrame(rollBits);
}

function rollBits(time) {
  const target = state.bits; // läuft live mit (Produktion während des Zählens)
  const t = Math.min(1, Math.max(0, (time - bitsFx.rollStart) / bitsFx.rollDuration));
  const eased = 1 - Math.pow(1 - t, 3);

  if (t >= 1 || target <= bitsFx.rollFrom) {
    bitsFx.shown = target;
    bitsFx.frame = null;
  } else {
    bitsFx.shown = bitsFx.rollFrom + (target - bitsFx.rollFrom) * eased;
    bitsFx.frame = requestAnimationFrame(rollBits);
  }
  renderBits(bitsFx.shown);
}

function stopBitsRoll() {
  if (bitsFx.frame) cancelAnimationFrame(bitsFx.frame);
  bitsFx.frame = null;
}

function updateBitsDisplay() {
  const target = state.bits;
  const animate = canAnimateBits();
  const now = performance.now();

  // Klicks: sofort ein kurzes Anheben der Zahl
  if (bitsFx.clickGain > 0) {
    bitsFx.clickGain = 0;
    if (animate) popBits(now);
  }

  // Gesammelte Gewinne: Effekt sofort, sobald sie dafür reichen –
  // sonst nach 250 ms verwerfen und neu sammeln
  let level = -1;
  let gain = 0;
  if (bitsFx.gain > 0) {
    gain = bitsFx.gain;
    if (animate) level = rateBitsGain(gain, target - gain, now);
    if (level >= 1 || !animate || now - bitsFx.windowStart >= GAIN_WINDOW_MS) bitsFx.gain = 0;
  }

  const newGain = bitsFx.rollPending;
  bitsFx.rollPending = false;

  if (!animate || target < bitsFx.shown) {
    // Ausgaben, Laden, Startanimation, reduzierte Bewegung: sofort anzeigen
    stopBitsRoll();
    bitsFx.shown = target;
    renderBits(target);
  } else if (newGain && target - bitsFx.shown >= 2 * getBitsDisplayStep(target)) {
    // sichtbarer Gewinn: hochzählen (größere Gewinne etwas länger)
    startBitsRoll(now, level >= 2 ? BITS_ROLL_MS_BIG : level === 1 ? BITS_ROLL_MS_MID : BITS_ROLL_MS);
  } else if (!bitsFx.frame) {
    bitsFx.shown = target; // normale Produktion: kein Hochzählen nötig
    renderBits(target);
  }
  // sonst: Zählschleife läuft und holt den neuen Wert ein

  if (level >= 1) reactToBitsGain(level, gain, now);
}

// Stufe eines Gewinns: -1 keine, 1 Lichtimpuls, 2 großer Effekt
function rateBitsGain(gain, before, now) {
  const clicksPerSecond = getClicksPerSecond(now);
  const income = Math.max(getBitsPerSecond(), getBitsPerClick() * Math.max(1, clicksPerSecond), 1);
  const seconds = gain / income;
  if (seconds >= GAIN_BURST_SEC || (seconds >= GAIN_PULSE_SEC && gain >= before * 0.5)) return 2;
  if (seconds >= GAIN_PULSE_SEC) return 1;
  return -1;
}

// Klick: kaum merkliches Anheben (nicht während eines größeren Effekts)
function popBits(now) {
  if (now - bitsFx.lastPop < POP_MIN_INTERVAL || now - bitsFx.lastPulse < 400) return;
  bitsFx.lastPop = now;
  playBitsAnim('value', bitsValueEl,
    [{ transform: 'scale(1.03)' }, { transform: 'scale(1)' }],
    { duration: 160, easing: 'ease-out' });
}

function reactToBitsGain(level, gain, now) {
  // Großer Effekt höchstens alle 1,5 s – dazwischen nur Lichtimpulse
  if (level >= 2 && now - bitsFx.lastBurst >= BURST_MIN_INTERVAL) {
    bitsFx.lastBurst = now;
    burstBits(`+${formatBits(gain)}`);
    return;
  }
  if (now - bitsFx.lastPulse >= PULSE_MIN_INTERVAL) {
    bitsFx.lastPulse = now;
    playBitsAnim('glow', bitsGlowEl,
      [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 0.6, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(1.1)' }],
      { duration: 700, easing: 'ease-out' });
    playBitsAnim('value', bitsValueEl,
      [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: 380, easing: 'ease-out' });
  }
}

// Großer Effekt: Lichtexplosion, Streifen über die Zahl, schwebender Text
function burstBits(label) {
  const now = performance.now();
  bitsFx.lastPulse = now;
  bitsFx.lastPop = now;
  playBitsAnim('glow', bitsGlowEl,
    [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1.15)', offset: 0.2 }, { opacity: 0, transform: 'scale(1.45)' }],
    { duration: 1100, easing: 'ease-out' });
  playBitsAnim('value', bitsValueEl,
    [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.3 }, { transform: 'scale(0.98)', offset: 0.65 }, { transform: 'scale(1)' }],
    { duration: 560, easing: 'ease-out' });
  playBitsAnim('shine', bitsValueEl,
    [{ backgroundPosition: '100% 0, 0 0' }, { backgroundPosition: '0% 0, 0 0' }],
    { duration: 750, easing: 'ease-in-out' });
  bitsGainEl.textContent = label;
  playBitsAnim('gain', bitsGainEl,
    [
      { opacity: 0, transform: 'translate(-50%, 60%) scale(0.85)' },
      { opacity: 1, transform: 'translate(-50%, 0) scale(1.08)', offset: 0.15 },
      { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.3 },
      { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.78 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
    ],
    { duration: 1800, easing: 'ease-out' });
  // Kopfzeile macht solange Platz
  playBitsAnim('head', bitsHeadEl,
    [{ opacity: 1 }, { opacity: 0, offset: 0.1 }, { opacity: 0, offset: 0.82 }, { opacity: 1 }],
    { duration: 1800 });
}

// Neue Größenordnung erreicht (z. B. erstmals kBit): großer Effekt + Plakette
function celebrateTier(tier) {
  bitsFx.lastBurst = performance.now();
  burstBits(`${TIER_NAMES[tier]}-Bereich erreicht!`);
  playBitsAnim('tier', bitsTierEl,
    [
      { transform: 'scale(0.6)', opacity: 0, boxShadow: '0 0 0 0 transparent' },
      { transform: 'scale(1.15)', opacity: 1, boxShadow: '0 0 18px 2px var(--tier-color)', offset: 0.4 },
      { transform: 'scale(1)', opacity: 1, boxShadow: '0 0 0 0 transparent' },
    ],
    // erst wenn die Kopfzeile zurückkommt: die neue Plakette leuchtet auf
    { duration: 900, delay: 1450, easing: 'ease-out', fill: 'backwards' });
}

/* ---------- Freischaltung von Upgrades ---------- */

let uiReady = false; // erst nach dem ersten Aufbau werden Freischaltungen animiert

const UNLOCK_GAP_MS = 20000;   // Mindestabstand zwischen zwei Freischaltungen im Spiel
let lastUnlockAt = -Infinity;  // Zeitpunkt der letzten Freischaltung (nur im Speicher)

// Freischaltregel eines Upgrades am eingebauten Switch ({ bits, purchases })
function getUnlockRule(upgrade) {
  return getUpgradeStat(upgrade, 'unlock') || {};
}

// Upgrades in Freischalt-Reihenfolge: kleinster Bit-Meilenstein zuerst
// (je Switch-Modell einmal berechnet, weil jedes eigene Meilensteine hat)
const unlockOrderCache = {};
function getUnlockOrder() {
  const id = getSwitchModel().id;
  if (!unlockOrderCache[id]) {
    unlockOrderCache[id] = [...UPGRADES].sort(
      (a, b) => (getUnlockRule(a).bits || 0) - (getUnlockRule(b).bits || 0)
    );
  }
  return unlockOrderCache[id];
}

/* „Schon gelernt“: Was an einem Switch-Modell einmal freigeschaltet war, kommt
 * am nächsten Switch desselben Modells sofort (nur die Port-Bedingung bleibt,
 * die ist echte Technik). Sie fliegen dann schnell nacheinander herein
 * (KNOWN_GAP_MS statt UNLOCK_GAP_MS). Neue Modelle und neue Spieler behalten
 * das langsame Tempo. Ältere Spielstände: Auch was in einem anderen Einschub
 * gleichen Modells freigeschaltet ist, gilt als gelernt. */
const KNOWN_GAP_MS = 300;
function isUpgradeKnown(upgrade) {
  const model = state.switchModel;
  if (state.knownUpgrades[model] && state.knownUpgrades[model][upgrade.id]) return true;
  const rack = state.rack;
  return Boolean(rack && rack.units.some((unit, i) => unit && i !== rack.main && unit.model === model && unit.unlocked && unit.unlocked[upgrade.id]));
}
function rememberUpgrade(upgrade) {
  (state.knownUpgrades[state.switchModel] ||= {})[upgrade.id] = true;
}

// Bedingung erfüllt? (Bit-Meilenstein UND Anzahl Käufe – oder schon gekauft)
function isUnlockConditionMet(upgrade) {
  if (!isUpgradeAvailable(upgrade)) return false;
  if (state.owned[upgrade.id] > 0) return true;
  // Startphase: nur das Start-Upgrade ist verfügbar
  if (!upgrade.starter && !hasFirstPort()) return false;
  const rule = getUnlockRule(upgrade);
  if (getPortCount() < (rule.ports || 0)) return false; // z. B. SFP-Modul: erst ab 12 Ports
  if (!upgrade.starter && isUpgradeKnown(upgrade)) return true; // schon gelernt
  return getUnlockEarned() >= (rule.bits || 0)
    && getUnlockPurchases() >= (rule.purchases || 0);
}

// Bit-Meilenstein der Freischaltung: verdiente Bits seit dem Einbau des
// aktuellen Switches (am V1 = alles; nach dem Kauf des V2 zählt es neu)
function getUnlockEarned() {
  return Math.max(0, state.stats.totalEarned - state.switchEarnedBase);
}

// Darf das Upgrade gerade angezeigt werden? In der Startphase nur das
// Start-Upgrade; das Start-Upgrade selbst verschwindet nach dem Kauf.
// Upgrades, die es am eingebauten Switch nicht gibt, sind nie sichtbar.
function isUpgradeVisible(upgrade) {
  if (!isUpgradeAvailable(upgrade)) return false;
  if (upgrade.starter) return !hasFirstPort();
  return hasFirstPort() && state.unlocked[upgrade.id] === true;
}

/*
 * Prüft die noch gesperrten Upgrades und schaltet sie dauerhaft frei.
 * animate = false (erster Aufbau nach dem Laden): alles Erfüllte sofort und
 *   ohne Animation – so bleibt ein geladener Spielstand vollständig.
 * animate = true (im Spiel): höchstens EIN Upgrade, frühestens UNLOCK_GAP_MS
 *   nach dem vorigen; weitere erfüllte folgen der Reihe nach.
 */
function checkUnlocks(animate) {
  let changed = false;
  const now = Date.now();

  for (const upgrade of getUnlockOrder()) {
    if (state.unlocked[upgrade.id] || !isUnlockConditionMet(upgrade)) continue;
    // Start-Upgrades (ohne Bedingung) sind sofort da, z. B. nach "Spielstand löschen"
    const rule = getUnlockRule(upgrade);
    const isStarter = !rule.bits && !rule.purchases;
    const gap = isUpgradeKnown(upgrade) ? KNOWN_GAP_MS : UNLOCK_GAP_MS;
    if (animate && !isStarter && now - lastUnlockAt < gap) continue; // noch warten (bekannte dahinter dürfen schon)
    const wasKnown = gap === KNOWN_GAP_MS;
    state.unlocked[upgrade.id] = true;
    if (!isStarter) rememberUpgrade(upgrade);
    changed = true;
    if (animate && !isStarter) {
      lastUnlockAt = now;
      revealUpgradeCard(upgrade);
      playSound(wasKnown ? 'tap' : 'unlock');
      break; // nur eins auf einmal
    }
  }

  applyUnlockVisibility();
  if (changed && animate) saveGame();
  updateNextUpgrade();
}


/* Schattenkarte: das nächste noch gesperrte Upgrade als abgedunkelte Karte
 * „???“ unter der Liste, mit dem, was noch fehlt (Bits verdienen, Käufe,
 * Ports) und einem Fortschrittsbalken. Immer nur eine, damit neue Spieler
 * nicht überladen werden. Gelernte Upgrades zeigt sie nie (die kommen sofort). */
const nextUpgradeView = { key: '' };
function getNextLockedUpgrade() {
  if (isSwitchGone() || !hasFirstPort()) return null;
  return getUnlockOrder().find((upgrade) => !upgrade.starter && isUpgradeAvailable(upgrade)
    && !state.unlocked[upgrade.id] && !isUpgradeKnown(upgrade)) || null;
}

function updateNextUpgrade() {
  const card = document.getElementById('upgrade-next');
  if (!card) return;
  const upgrade = getNextLockedUpgrade();
  if (!upgrade) {
    if (!card.hidden) { card.hidden = true; nextUpgradeView.key = ''; }
    return;
  }
  const rule = getUnlockRule(upgrade);
  const earned = getUnlockEarned();
  const bought = getUnlockPurchases();
  const ports = getPortCount();
  const parts = [];
  const shares = [];
  if (rule.bits) { shares.push(earned / rule.bits); if (earned < rule.bits) parts.push(`noch ${formatBits(rule.bits - earned)} verdienen`); }
  if (rule.purchases) { shares.push(bought / rule.purchases); if (bought < rule.purchases) parts.push(`noch ${rule.purchases - bought} ${rule.purchases - bought === 1 ? 'Kauf' : 'Käufe'}`); }
  if (rule.ports) { shares.push(ports / rule.ports); if (ports < rule.ports) parts.push(`ab ${rule.ports} Ports`); }
  // Alles erfüllt: Es wartet nur noch auf den Abstand zwischen zwei Freischaltungen
  // (UNLOCK_GAP_MS). Dann zählt die Karte herunter und der Balken läuft leer.
  const wait = Math.max(0, UNLOCK_GAP_MS - (Date.now() - lastUnlockAt));
  const share = parts.length ? (shares.length ? Math.max(0, Math.min(1, ...shares)) : 1) : wait / UNLOCK_GAP_MS;
  const text = parts.length ? parts.join(' · ') : `Bereit · erscheint in ${Math.max(1, Math.ceil(wait / 1000))} s`;
  const key = `${upgrade.id}:${text}`;
  card.hidden = false;
  card.classList.toggle('is-ready', !parts.length);
  card.style.setProperty('--p', `${Math.round(share * 100)}%`);
  if (nextUpgradeView.key === key) return;
  nextUpgradeView.key = key;
  card.querySelector('.upgrade-next-need').textContent = text;
}

function buildNextUpgradeCard() {
  const card = document.createElement('article');
  card.id = 'upgrade-next';
  card.className = 'upgrade-next';
  card.hidden = true;
  card.setAttribute('aria-label', 'Nächstes Upgrade, noch gesperrt');
  card.innerHTML = `<span class="upgrade-next-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>
    <span class="upgrade-next-text"><b>???</b><small class="upgrade-next-need"></small></span>
    <span class="upgrade-next-bar" aria-hidden="true"><i></i></span>`;
  upgradeListEl.after(card);
}
// Gesperrte Upgrades und Klassen ohne freigeschaltete Upgrades komplett ausblenden
function applyUnlockVisibility() {
  UPGRADES.forEach((upgrade) => {
    upgradeElements[upgrade.id].card.hidden = !isUpgradeVisible(upgrade);
  });
  Object.entries(categoryElements).forEach(([id, category]) => {
    category.section.hidden = !UPGRADES.some((u) => getCategory(u) === id && isUpgradeVisible(u));
  });
}

/*
 * Neu freigeschaltetes Upgrade dezent einblenden:
 *  - Die neue Kachel blendet weich auf, gleitet ein kleines Stück herein und
 *    schimmert einmal sanft in ihrer Kennfarbe.
 *  - Bereits sichtbare Kacheln und Klassen behalten ihre Reihenfolge. Rutschen
 *    sie durch die neue Kachel nach unten, gleiten sie sanft an die neue
 *    Stelle, statt zu springen (FLIP: alte Position merken, neue messen,
 *    Unterschied weich ausgleichen).
 */
function revealUpgradeCard(upgrade) {
  const card = upgradeElements[upgrade.id].card;
  const section = categoryElements[getCategory(upgrade)].section;
  const newSection = section.hidden;
  const animate = !reduceMotion.matches && !introRunning;

  // Positionen vor dem Einblenden merken: die anderen Klassen (ihre Kacheln
  // bewegen sich mit) und die Kacheln in der eigenen Klasse
  const others = animate
    ? [
      ...Object.values(categoryElements).map((c) => c.section).filter((s) => s !== section && !s.hidden),
      ...[...section.querySelectorAll('.upgrade')].filter((c) => c !== card && !c.hidden),
    ]
    : [];
  const before = new Map(others.map((el) => [el, el.getBoundingClientRect().top]));

  card.hidden = false;
  section.hidden = false;
  if (!animate) return;

  // Verschobene Elemente gleiten weich an ihre neue Position
  others.forEach((el) => {
    const shift = before.get(el) - el.getBoundingClientRect().top;
    if (Math.abs(shift) < 1) return;
    el.animate(
      [{ translate: `0 ${shift}px` }, { translate: '0 0' }],
      { duration: 450, easing: EASE_OUT }
    );
  });

  if (newSection) {
    section.querySelector('.category-head').animate(
      [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }],
      { duration: 500, delay: 150, easing: EASE_OUT, fill: 'backwards' }
    );
  }
  card.animate(
    [
      { opacity: 0, translate: '12px 0', boxShadow: '0 0 0 0 transparent' },
      { opacity: 1, translate: '0 0', boxShadow: '0 0 0 1px var(--accent-soft), 0 0 14px var(--accent-soft)', offset: 0.5 },
      { opacity: 1, translate: '0 0', boxShadow: '0 0 0 0 transparent' },
    ],
    { duration: 1100, delay: newSection ? 300 : 150, easing: EASE_OUT, fill: 'backwards' }
  );
}

/* ---------- Anzeige aktualisieren ---------- */

/* ---------- Level (Erfahrung) ----------
 * Jedes verdiente Bit – per Klick oder Produktion (inklusive Boosts) – bringt
 * 1 XP (state.xp, gespeichert). Admin-Bits und Erstattungen zählen nicht.
 * Das Level ergibt sich aus den XP: Level 1 -> 2 braucht LEVEL_XP_BASE XP,
 * jedes weitere Level LEVEL_XP_GROWTH-mal so viele wie das vorige (passend
 * zum exponentiellen Wachstum der Bits). Kein Höchstlevel.
 * Abgestimmt per Simulation (1–3 Klicks/s): Level 3–5 nach 10 min, 7–8 nach
 * 1 h, ca. 10 beim Abschluss des V1, ca. 20 im Lauf des V2.
 * Belohnung: Jedes erreichte Level bringt LEVEL_REWARD_PER_LEVEL × Level
 * Rubys, jedes LEVEL_MILESTONE_EVERY-te Level ist ein Meilenstein (× Faktor).
 * Genau einmal je Level (state.levelRewarded). Die Rubys landen im Bestand;
 * sie zählen wie alle Rubys auch für den Preis des nächsten Switches.
 * Anzeige oben im Aktionsmenü (index.html #level-display: Levelzahl mit
 * Fortschrittsring), beim Darüberfahren fährt links die Roadmap aus
 * (#level-roadmap). */
const LEVEL_XP_BASE = 1000;
const LEVEL_XP_GROWTH = 3;
const LEVEL_REWARD_PER_LEVEL = 10;
const LEVEL_MILESTONE_EVERY = 5;
const LEVEL_MILESTONE_FACTOR = 2;
const LEVEL_ROADMAP_AHEAD = 5; // so viele kommende Level zeigt die Roadmap

function isLevelMilestone(level) {
  return level % LEVEL_MILESTONE_EVERY === 0;
}

// Rubys für das Erreichen von "level" (Level 1 hat man von Anfang an)
function getLevelReward(level) {
  if (level < 2) return 0;
  return LEVEL_REWARD_PER_LEVEL * level * (isLevelMilestone(level) ? LEVEL_MILESTONE_FACTOR : 1);
}

// Summe aller Level-Belohnungen bis einschließlich "level"
function getLevelRewardTotal(level) {
  let total = 0;
  for (let l = 2; l <= level; l++) total += getLevelReward(l);
  return total;
}

// Belohnungen aller neu erreichten Level genau einmal gutschreiben.
// Gibt die gutgeschriebenen Rubys zurück.
function syncLevelRewards(level = getLevelInfo().level) {
  let gained = 0;
  while (state.levelRewarded < level) {
    state.levelRewarded += 1;
    gained += getLevelReward(state.levelRewarded);
  }
  state.rubies += gained;
  return gained;
}

// XP, die für den Schritt von "level" auf "level + 1" nötig sind
function getLevelXpNeeded(level) {
  return LEVEL_XP_BASE * Math.pow(LEVEL_XP_GROWTH, level - 1);
}

// Gesamt-XP, ab denen "level" erreicht ist (Level 1 = 0 XP)
function getLevelXpStart(level) {
  return (LEVEL_XP_BASE * (Math.pow(LEVEL_XP_GROWTH, level - 1) - 1)) / (LEVEL_XP_GROWTH - 1);
}

// { level, current (XP im Level), needed, progress (0–1) }
function getLevelInfo(xp = state.xp) {
  const safeXp = Number.isFinite(xp) && xp > 0 ? xp : 0;
  let level = Math.floor(Math.log((safeXp * (LEVEL_XP_GROWTH - 1)) / LEVEL_XP_BASE + 1) / Math.log(LEVEL_XP_GROWTH)) + 1;
  if (!Number.isFinite(level) || level < 1) level = 1;
  // Rundungsfehler der Formel ausgleichen
  while (getLevelXpStart(level + 1) <= safeXp) level++;
  while (level > 1 && getLevelXpStart(level) > safeXp) level--;
  const start = getLevelXpStart(level);
  const needed = getLevelXpNeeded(level);
  const current = Math.max(0, safeXp - start);
  return { level, current, needed, progress: Math.min(1, current / needed) };
}

function gainXp(amount) {
  if (Number.isFinite(amount) && amount > 0) state.xp += amount;
}

// XP-Zahl kurz: "850", "1,25k", "3,40M"
function formatXp(value) {
  const si = splitSI(value);
  return `${si.text}${si.prefix}`;
}

const levelDisplayEl = document.getElementById('level-display');
const levelNumberEl = document.getElementById('level-number');
const levelFillEl = document.getElementById('level-fill'); // Fortschrittsring (pathLength 100)
const levelShown = { level: null, percent: -1 };
const LEVEL_UP_MS = 900;

function updateLevelDisplay() {
  const info = getLevelInfo();
  // Belohnung für neu erreichte Level (auch nachträglich nach dem Laden)
  const reward = syncLevelRewards(info.level);
  if (reward > 0) {
    if (uiReady) {
      celebrateRubies(reward);
      showLevelRewardPop(reward);
    }
    saveGame();
  }
  const levelUp = levelShown.level !== null && info.level > levelShown.level;
  if (info.level !== levelShown.level) {
    levelNumberEl.textContent = info.level.toLocaleString('de-DE');
    levelDisplayEl.setAttribute('aria-label', `Level ${info.level} – Roadmap anzeigen`);
    if (levelUp) playLevelUp();
    levelShown.level = info.level;
  }
  if (levelRoadmap.open) renderLevelRoadmap(info);
  // Ring: nur bei sichtbarer Änderung (0,1 %-Schritte) neu setzen
  const percent = Math.floor(info.progress * 1000) / 10;
  if (percent !== levelShown.percent) {
    levelFillEl.style.strokeDashoffset = String(100 - percent);
    levelDisplayEl.title = `Level ${info.level} · ${formatXp(info.current)} / ${formatXp(info.needed)} XP (${percent.toLocaleString('de-DE')} %)`;
    levelShown.percent = percent;
  }
}

// "+80" mit Ruby schwebt links neben dem Level-Knopf auf
function showLevelRewardPop(amount) {
  if (!areRubiesShown()) return; // Rubys noch verborgen
  if (reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  const chip = document.createElement('span');
  chip.className = 'level-reward-pop';
  chip.innerHTML = `${RUBY_ICON_SVG}<b>+${formatRubies(amount, false)}</b>`;
  levelDisplayEl.appendChild(chip);
  const pop = chip.animate([
    { opacity: 0, transform: 'translate(10px, -50%) scale(0.7)' },
    { opacity: 1, transform: 'translate(0, -50%) scale(1.08)', offset: 0.2 },
    { opacity: 1, transform: 'translate(-4px, -50%) scale(1)', offset: 0.7 },
    { opacity: 0, transform: 'translate(-14px, -50%) scale(1)' },
  ], { duration: 1600, easing: 'ease-out', fill: 'forwards' });
  pop.finished.then(() => chip.remove(), () => chip.remove());
}

/* Roadmap: fährt beim Darüberfahren (oder Fokus per Tastatur) links aus dem
 * Aktionsmenü aus (Glas, Farben der Palette), oben bündig mit der Leiste.
 * Zeigt das aktuelle Level, die XP bis zum nächsten und eine Strecke mit
 * dem letzten, dem aktuellen und den nächsten LEVEL_ROADMAP_AHEAD Leveln samt
 * Belohnung; Meilensteine sind hervorgehoben. Wird nur gebaut, solange offen. */
const levelRoadmapEl = document.getElementById('level-roadmap');
const levelRoadmapClipEl = levelRoadmapEl.parentElement;
const LEVEL_ROADMAP_CLOSE_MS = 140;
const levelRoadmap = { open: false, timer: 0, key: '' };

function renderLevelRoadmap(info = getLevelInfo()) {
  const percent = Math.floor(info.progress * 1000) / 10;
  const rubies = areRubiesShown(); // vorher: Roadmap ohne Ruby-Belohnungen
  const key = `${info.level}|${percent}|${formatXp(state.xp)}|${rubies}`;
  if (key === levelRoadmap.key) return;
  levelRoadmap.key = key;

  const first = Math.max(1, info.level - 1);
  const levels = [];
  for (let l = first; l <= info.level + LEVEL_ROADMAP_AHEAD; l++) levels.push(l);
  const currentIndex = levels.indexOf(info.level);
  const fill = (currentIndex + info.progress) / (levels.length - 1);
  const ruby = RUBY_ICON_SVG;

  const nodes = levels.map((l) => {
    const status = l < info.level ? 'done' : l === info.level ? 'current' : 'next';
    const milestone = rubies && isLevelMilestone(l) ? ' is-milestone' : ''; // Meilenstein = doppelte Rubys
    const reward = getLevelReward(l);
    const rewardHtml = !rubies ? ''
      : reward > 0
      ? `<span class="roadmap-reward">${ruby}${formatRubies(reward, false)}</span>`
      : '<span class="roadmap-reward is-empty">Start</span>';
    const xp = l === 1 ? '0' : formatXp(getLevelXpStart(l)); // Gesamt-XP, ab denen das Level erreicht ist
    return `<li class="roadmap-step is-${status}${milestone}"${l === info.level + 1 ? ' data-next' : ''} title="Level ${l} ab ${xp} XP">

      <span class="roadmap-node">${l.toLocaleString('de-DE')}</span>
      ${rewardHtml}
      <span class="roadmap-xp">${xp}</span>
    </li>`;
  }).join('');

  const next = info.level + 1;
  const nextMilestone = Math.ceil((info.level + 1) / LEVEL_MILESTONE_EVERY) * LEVEL_MILESTONE_EVERY;
  levelRoadmapEl.innerHTML = `
    <div class="roadmap-head">
      <div>
        <span class="roadmap-kicker">Level-Roadmap</span>
        <strong class="roadmap-level">Level ${info.level.toLocaleString('de-DE')}</strong>
      </div>
      <div class="roadmap-total">
        <span>Gesamt</span>
        <b>${formatXp(state.xp)} XP</b>
      </div>
    </div>
    <p class="roadmap-next">Noch <b>${formatXp(Math.max(0, info.needed - info.current))} XP</b> bis Level ${next.toLocaleString('de-DE')}
      ${rubies ? `<span class="roadmap-next-reward">${ruby}+${formatRubies(getLevelReward(next), false)}</span>` : ''}</p>
    <div class="roadmap-track" style="--roadmap-fill: ${(fill * 100).toFixed(2)}%; --roadmap-steps: ${levels.length}">
      <span class="roadmap-line" aria-hidden="true"><span class="roadmap-line-fill"></span></span>
      <ol class="roadmap-steps">${nodes}</ol>
    </div>
    <p class="roadmap-foot"${rubies ? '' : ' hidden'}>
      <span>Jedes Level bringt Rubys · <span class="roadmap-star">★</span> Meilenstein ×${LEVEL_MILESTONE_FACTOR} (nächster: Level ${nextMilestone.toLocaleString('de-DE')})</span>
      <span>Erhalten: <b>${ruby}${formatRubies(getLevelRewardTotal(state.levelRewarded), false)}</b></span>
    </p>`;
}

function setLevelRoadmapOpen(open) {
  clearTimeout(levelRoadmap.timer);
  if (open === levelRoadmap.open) return;
  levelRoadmap.open = open;
  if (open) {
    levelRoadmap.key = '';
    renderLevelRoadmap();
  }
  levelDisplayEl.setAttribute('aria-expanded', String(open));
  levelRoadmapEl.setAttribute('aria-hidden', String(!open));
  if (open) {
    // oben bündig mit dem Aktionsmenü (dessen Höhe hängt von den Knöpfen ab)
    levelRoadmapClipEl.style.top = `${Math.round(dockEl.getBoundingClientRect().top)}px`;
  }
  levelRoadmapClipEl.classList.toggle('is-open', open);
  dockEl.classList.toggle('roadmap-open', open);
}

function initLevelRoadmap() {
  const keep = () => setLevelRoadmapOpen(true);
  const leave = () => {
    clearTimeout(levelRoadmap.timer);
    levelRoadmap.timer = setTimeout(() => setLevelRoadmapOpen(false), LEVEL_ROADMAP_CLOSE_MS);
  };
  [levelDisplayEl, levelRoadmapEl].forEach((el) => {
    el.addEventListener('mouseenter', keep);
    el.addEventListener('mouseleave', leave);
  });
  levelDisplayEl.addEventListener('focus', keep);
  levelDisplayEl.addEventListener('blur', leave);
  levelDisplayEl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setLevelRoadmapOpen(false);
  });
}

// Level-up: Ring startet neu, Knopf leuchtet auf
function playLevelUp() {
  levelDisplayEl.classList.remove('is-levelup');
  void levelDisplayEl.offsetWidth;
  levelDisplayEl.classList.add('is-levelup');
  playSound('levelUp');
  clearTimeout(playLevelUp.timer);
  playLevelUp.timer = setTimeout(() => levelDisplayEl.classList.remove('is-levelup'), LEVEL_UP_MS);
  // Ring ohne Rücklauf: kurz ohne Übergang auf 0, dann weich zum neuen Stand
  levelFillEl.classList.add('no-anim');
  levelFillEl.style.strokeDashoffset = '100';
  void levelFillEl.offsetWidth;
  levelFillEl.classList.remove('no-anim');
  levelShown.percent = -1;
}

function updateUI() {
  // Neue Upgrades freischalten (ab dem ersten Aufbau mit Animation)
  checkUnlocks(uiReady);

  // Großer Zähler (zählt sichtbar hoch, reagiert auf Gewinne – siehe updateBitsDisplay)
  updateBitsDisplay();

  updateProductionOverview();
  updateRubyDisplay();
  updateWallet();     // Währungsleiste oben links
  updateLevelDisplay(); // Level und Leiste im Header
  updateCosmetics(); // nur bei Änderung (z. B. Neues Spiel)

  // Anzeige auf dem Switch – während der alte Switch beim Einbau noch zu sehen
  // ist, bleiben seine Werte stehen (der neue übernimmt beim Tausch)
  if (switchEl.dataset.model === state.switchModel) {
    setText(displayPortsEl, `${getPortCount()} / ${getMaxPorts()}`);
    // pro Port und gesamt inklusive Automatik-Bonus (= echte Produktion ohne Boosts)
    setText(displaySpeedEl, formatRate(getPortSpeed() * (1 + getAutoBonus() * getMainUpsFactor())));
    setText(displayTotalEl, formatRate(getBitsPerSecond()));
    updatePorts();
  }

  // Summen in den Kopfzeilen der Upgrade-Klassen
  if (categoryElements.click) setText(categoryElements.click.total, `${formatBits(getBitsPerClick())}/Klick`);
  // Automatik: wirksamer Bonus und seine Grenze durch die Ports;
  // Ports: Anzahl und Port-Leistung des Switches
  if (categoryElements.auto) {
    const ups = getMainUpsFactor(); // USV (usv.js): Bonus und Grenze wachsen mit
    const text = `+${formatPercent(getAutoBonus() * ups)} / max. +${formatPercent(getAutoBonusCap() * ups)}${ups > 1 ? ' ⚡' : ''}`;
    if (categoryElements.auto.total.textContent !== text) {
      categoryElements.auto.total.textContent = text;
      categoryElements.auto.total.title = 'Übertaktungs-Bonus auf die Port-Leistung – die Grenze wächst mit jedem eingebauten Port';
    }
  }
  if (categoryElements.ports) {
    setText(categoryElements.ports.total, `${getPortCount()}/${getMaxPorts()} · ${formatRate(getPortThroughput())}`);
  }
  if (categoryElements.start) {
    setText(categoryElements.start.total, `${getPortCount()}/${getMaxPorts()} Ports`);
  }

  // Upgrade-Karten (Menge und Preis passend zur gewählten Kaufmenge)
  UPGRADES.forEach((upgrade) => {
    const el = upgradeElements[upgrade.id];
    const maxed = isMaxed(upgrade);
    const plan = getPurchasePlan(upgrade);
    const canAfford = !maxed && plan.count > 0;

    // Bezahlbar: zeigt, was wirklich gekauft wird; sonst die gewünschte Menge
    const quantity = canAfford ? plan.count : Math.max(1, plan.target);
    const cost = canAfford ? plan.cost : getBulkCost(upgrade, quantity);

    // Effektzeile: Hauptwirkung; Zusatz ("jetzt +30 %") klein hinter der Stufe
    const effectText = getEffectText(upgrade, maxed ? 1 : quantity);
    const [effectMain, effectExtra] = splitEffectText(effectText);
    const ownedText = effectExtra ? `${getOwnedText(upgrade)} · ${effectExtra}` : getOwnedText(upgrade);
    setCardText(el, 'owned', el.owned, ownedText);
    setCardText(el, 'effect', el.effectMain, effectMain);
    // vollständig in der ausklappbaren Beschreibung (die Kartenzeile kürzt notfalls)
    setCardText(el, 'status', el.status, `Aktuell: ${ownedText}`);
    if (el.effect.title !== effectText) el.effect.title = effectText;
    if (el.owned.title !== ownedText) el.owned.title = ownedText;
    // Ruby-Zuwachs: so viel steigt der Switch-Wert durch diesen Kauf
    const rubyGain = maxed || !areRubiesShown() ? 0 : getRubyPerLevel(upgrade) * quantity;
    const rubyText = rubyGain > 0 ? `+${formatRubies(rubyGain, false)}` : '';
    if (el._ruby !== rubyText) {
      el._ruby = rubyText;
      el.ruby.textContent = rubyText;
      el.ruby.hidden = rubyText === '';
      el.ruby.title = rubyText ? `Dieser Kauf bringt dir ${formatRubies(rubyGain)}` : '';
    }
    setText(el.label, quantity === 1 ? 'Kaufen' : `Kaufen ×${quantity}`);
    setText(el.price, maxed ? 'MAX. ERREICHT' : formatBits(cost));
    if (el.button.disabled === canAfford) el.button.disabled = !canAfford;
    setAttr(
      el.button,
      'aria-label',
      maxed
        ? `${upgrade.name}: Maximum erreicht`
        : `${upgrade.name}: ${quantity} ${quantity === 1 ? 'Stufe' : 'Stufen'} kaufen für ${formatBits(cost)}`
    );
    el.card.classList.toggle('affordable', canAfford);
    el.card.classList.toggle('maxed', maxed);
  });

  updateGadgets();
  updateShop();

  // Statistik nur aktualisieren, wenn das Fenster offen ist
  if (openModalEl === statsModalEl) {
    updateStats();
  }
}

/* ---------- Spielaktionen ---------- */

/*
 * Klick-Verarbeitung – ausgelegt auch für Autoklicker und extrem schnelle Folgen.
 *
 * 1. Spielwerte (Bits, Klickzähler, Statistik, Kombi) werden bei JEDEM Klick
 *    sofort und vollständig verbucht – ohne Limit oder Cooldown.
 * 2. Alles Sichtbare wird gesammelt und im nächsten Bildschirm-Frame
 *    gezeichnet – dabei bekommt JEDER Klick seine eigene Bits-Zahl und seinen
 *    eigenen Klick-Effekt (nichts wird zusammengefasst oder ausgelassen).
 *    Nur Switch-Druck, Port-Lichter, Bits und Ertrag laufen einmal pro Frame,
 *    die übrigen Anzeigen im Spieltakt (gameTick).
 */
function registerClick(clientX = null, clientY = null) {
  if (isSwitchGone()) return; // kein Switch zum Klicken (leere Garage)
  const now = performance.now();

  // Klickkombi und Klick-Boosts (z. B. Energy Wheel) wirken nur hier – also
  // nur auf manuell erzeugte Klick-Bits, nie auf die automatische Produktion
  const multiplier = registerComboClick(now) * getBoostMultiplier(Date.now(), 'click');
  const amount = getBitsPerClick() * multiplier;
  registerActivityClick(); // Kapitel 2: treibt das ganze Rack an
  state.bits += amount;
  state.stats.clicks += 1;
  rollBlueLuck(clientX, clientY); // seltener Glücksklick (blueruby.js)
  state.stats.totalEarned += amount;
  gainXp(amount);
  noteBitsGain(amount, true); // nur für die Optik der Bits-Anzeige

  recordClickTime(now); // Klick-Tempo für Überhitzung und Matrix-Regen
  queueClickVisual(amount, clientX, clientY);
  playSound('click', isComboOn() ? getComboMultiplier() : 1);
}

/*
 * Eingabe: Maus, Touch und Stift werden beim Loslassen gezählt.
 * Angenommen wird das Drücken auf dem unbewegten Rahmen um den Switch
 * (switch-wrapper), nicht auf dem animierten Gehäuse: Die Druck-Animation
 * verschiebt und verkleinert den Switch kurz – ein Klick nahe am Rand würde
 * das Gehäuse sonst verfehlen. Der Rahmen "hält" den Zeiger außerdem fest
 * (Pointer Capture), damit auch das Loslassen sicher ankommt.
 * Mehrere Finger gleichzeitig zählen jeweils einzeln.
 */
const activePresses = new Set();

function onSwitchPointerDown(event) {
  if (event.button !== 0) return; // nur Haupttaste
  activePresses.add(event.pointerId);
  try {
    wrapperEl.setPointerCapture(event.pointerId);
  } catch (error) {
    // Ohne Capture funktioniert es trotzdem (Prüfung erfolgt über die Fläche)
  }
}

function onSwitchPointerUp(event) {
  if (!activePresses.delete(event.pointerId)) return;

  // Losgelassen über dem Switch? Gemessen an der festen Fläche des Wrappers,
  // nicht am gerade animierten (verkleinerten) Gehäuse
  const rect = wrapperEl.getBoundingClientRect();
  const inside = event.clientX >= rect.left && event.clientX <= rect.right
    && event.clientY >= rect.top && event.clientY <= rect.bottom + 8; // + Gerätefüße
  if (inside) registerClick(event.clientX, event.clientY);
}

function onSwitchPointerCancel(event) {
  activePresses.delete(event.pointerId); // z. B. Wischen zum Scrollen auf dem Handy
}

// Tastatur (Enter/Leertaste), Screenreader und Skripte lösen nur "click" aus
// (detail = 0). Klicks aus Maus/Touch (detail > 0) sind bereits über Pointer gezählt.
function clickSwitch(event) {
  if (event.detail > 0) return;
  registerClick();
}

/* ---------- Sichtbare Klick-Rückmeldung (einmal pro Frame) ---------- */

const PRESS_MIN_INTERVAL = 90;  // ms: Druck-Animation höchstens so oft neu starten
const PORT_FLASH_INTERVAL = 90; // ms: Port-Lichter höchstens so oft neu aufleuchten

const clickVisual = {
  clicks: [],     // Klicks seit dem letzten Frame – jeder einzeln ({ amount, x, y, tone, combo, time })
  frame: null,
  lastPress: -Infinity,
  lastPortFlash: -Infinity,
};

function queueClickVisual(amount, x, y) {
  // Farbton und Kombi so, wie sie bei GENAU diesem Klick waren
  clickVisual.clicks.push({
    amount, x, y,
    tone: getClickTextTone(),
    combo: isComboOn() ? getComboMultiplier() : 1,
    time: performance.now(), // Animation startet passend zum echten Klick-Zeitpunkt
  });
  if (!clickVisual.frame) clickVisual.frame = requestAnimationFrame(flushClickVisuals);
}

// Klicks eines Bildes auf höchstens CLICK_VISUALS_PER_FRAME Gruppen verteilen
// (Summe der Bits, Position/Farbe/Zeit des letzten Klicks, stärkste Kombi)
const CLICK_VISUALS_PER_FRAME = 4;
function bundleClickVisuals(clicks) {
  if (clicks.length <= CLICK_VISUALS_PER_FRAME) return clicks;
  const groups = [];
  const size = clicks.length / CLICK_VISUALS_PER_FRAME;
  for (let g = 0; g < CLICK_VISUALS_PER_FRAME; g++) {
    const part = clicks.slice(Math.round(g * size), Math.round((g + 1) * size));
    const lastClick = part[part.length - 1];
    groups.push({
      ...lastClick,
      amount: part.reduce((sum, click) => sum + click.amount, 0),
      combo: part.reduce((max, click) => Math.max(max, click.combo || 1), 1),
    });
  }
  return groups;
}

function flushClickVisuals(time) {
  const clicks = clickVisual.clicks;
  clickVisual.clicks = [];
  clickVisual.frame = null;
  const count = clicks.length;
  if (count === 0) return;
  const { x, y } = clicks[count - 1];

  if (time - clickVisual.lastPress >= PRESS_MIN_INTERVAL) {
    clickVisual.lastPress = time;
    animateSwitchPress(x, y);
  }
  if (time - clickVisual.lastPortFlash >= PORT_FLASH_INTERVAL) {
    clickVisual.lastPortFlash = time;
    flashPortsGold();
  }
  // Bis CLICK_VISUALS_PER_FRAME Klicks pro Bild: jeder einzeln. Mehr (z. B.
  // Autoklicker): gleichmäßig zu so vielen Gruppen gebündelt – jede Gruppe zeigt
  // die Summe ihrer Klicks an ihrem letzten Klickpunkt. Gezählt wird immer jeder Klick.
  const rect = wrapperEl.getBoundingClientRect(); // einmal pro Bild messen (kein Layout je Klick)
  bundleClickVisuals(clicks).forEach((click) => showClickEffect(click, rect));
  spawnMatrixDrops(getClicksPerSecond(), count);
  renderComboIfActive();
  // Sofort nur Bits und Ertrag; Karten, Preise usw. folgen mit dem nächsten
  // Spieltakt (höchstens TICK_INTERVAL später)
  updateBitsDisplay();
  updateProductionOverview();
}

// Kauft so viele Stufen, wie die gewählte Kaufmenge vorgibt und das Guthaben erlaubt
function buyUpgrade(upgrade) {
  if (isMaxed(upgrade) || !isUpgradeAvailable(upgrade)) return;
  if (!upgrade.starter && !hasFirstPort()) return; // Startphase: erst der erste Port

  const plan = getPurchasePlan(upgrade);
  if (plan.count === 0 || plan.cost > state.bits) return; // nicht genug Bits

  state.bits -= plan.cost;
  state.owned[upgrade.id] += plan.count;
  state.orders.levels += plan.count; // für Aufträge "Wartung"
  const rubyGain = syncRubies(); // Ausbau steigert den Switch-Wert (genau einmal)

  updateUI();
  saveGame();
  celebrateUpgrade();
  playSound(upgrade.id === 'extraPort' || upgrade.starter ? 'port' : 'upgrade');
  if (rubyGain > 0) {
    celebrateRubies(rubyGain);
    if (areRubiesShown()) playSound('ruby');
  }
}

/* ---------- Ruby-Anzeige ----------
 * Zeile "Rubys" in der Währungsleiste: EINE Zahl – alle gewonnenen Rubys
 * (Ausbau, Ports, Level-Belohnungen) – dahinter klein das Ziel, der Preis des
 * nächsten Switches ("330 / 1.000"), darunter der Fortschritt als feine
 * Leiste. Ohne nächstes Modell nur die Zahl. Texte nur bei Änderung schreiben.
 */
const rubyPanelEl = document.getElementById('ruby-panel');
const rubyCountEl = document.getElementById('ruby-count');
const rubyGoalEl = document.getElementById('ruby-goal');
const rubyFillEl = document.getElementById('ruby-fill');
const rubyShown = {};

function updateRubyDisplay() {
  const next = getNextSwitchModel();
  const count = formatRubies(state.rubies, false);
  const goal = next ? `/ ${formatRubies(next.rubyCost, false)}` : '';
  const progress = next ? Math.min(1, state.rubies / next.rubyCost) : 1;
  if (rubyShown.count !== count) {
    rubyShown.count = count;
    rubyCountEl.textContent = count;
  }
  if (rubyShown.goal !== goal) {
    rubyShown.goal = goal;
    rubyGoalEl.textContent = goal;
    rubyGoalEl.hidden = goal === '';
    rubyPanelEl.querySelector('.ruby-track').hidden = !next;
    rubyPanelEl.title = next
      ? `Rubys – Preis des ${next.name}: ${formatRubies(next.rubyCost)}. Rubys bekommst du für den Ausbau deines Switches und für Level-Aufstiege.`
      : 'Rubys bekommst du für den Ausbau deines Switches und für Level-Aufstiege.';
  }
  if (rubyShown.progress !== progress) {
    rubyShown.progress = progress;
    rubyFillEl.style.transform = `scaleX(${progress})`;
    rubyPanelEl.classList.toggle('is-ready', next !== null && progress >= 1);
  }
}
// Rückmeldung beim Ruby-Zuwachs: kurzes Aufleuchten und schwebendes "+4"
function celebrateRubies(amount) {
  if (!areRubiesShown()) return; // noch verborgen
  if (reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  // In der Patchpanel-Ansicht ist die Währungsleiste verborgen, dort zählt die Mitte
  const targetEl = isPanelView() ? patchRubiesEl.parentNode : rubyPanelEl;
  targetEl.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.3 }, { transform: 'scale(1)' }],
    { duration: 380, easing: 'ease-out' }
  );
  if (isPanelView()) {
    // Lichtreflex läuft durch die Zahl
    patchRubiesEl.animate([{ backgroundPosition: '260% 0, 0 0, 0 0' }, { backgroundPosition: '-160% 0, 0 0, 0 0' }], { duration: 1100, easing: 'ease-in-out' });
  }
  const chip = document.createElement('span');
  chip.className = 'ruby-pop';
  chip.textContent = `+${formatRubies(amount, false)}`;
  targetEl.appendChild(chip);
  const pop = chip.animate(
    [
      { opacity: 0, transform: 'translate(-6px, -50%) scale(0.8)' },
      { opacity: 1, transform: 'translate(2px, -50%) scale(1)', offset: 0.25 },
      { opacity: 0, transform: 'translate(16px, -50%) scale(1)' },
    ],
    { duration: 900, easing: 'ease-out', fill: 'forwards' }
  );
  pop.finished.then(() => chip.remove(), () => chip.remove());
}

/* ---------- Währungsleiste (oben links) ----------
 * Eigene Glas-Box unter der Kopfzeile mit einer Zeile je Währung; Rahmen,
 * Fläche und Beschriftung folgen der Wallpaper-Palette, die Währungen behalten
 * ihre eigene Farbe. Eine Zeile erscheint, sobald shown() gilt; ohne sichtbare
 * Zeile ist die ganze Leiste verborgen. Neue Währung: Zeile in index.html
 * (#wallet) und Eintrag hier (amount: Text der Zahl, null = Zeile füllt
 * sich selbst wie die Rubys in updateRubyDisplay).
 */
const walletEl = document.getElementById('wallet');
const blueRubyCountEl = document.getElementById('blue-ruby-count');
const WALLET_CURRENCIES = [
  { id: 'ruby', el: rubyPanelEl, shown: () => areRubiesShown(), amount: null },
  // Blue Rubys: erst, wenn man einen hat oder hatte (blueruby.js)
  { id: 'blueRuby', el: document.getElementById('blue-ruby-panel'), shown: () => areRubiesShown() && (state.blueRubies > 0 || state.blue.found),
    amount: () => formatRubies(state.blueRubies, false), countEl: blueRubyCountEl },
];
const walletShown = new Map(); // Währung -> zuletzt geschriebene Zahl

function updateWallet() {
  let any = false;
  WALLET_CURRENCIES.forEach((currency) => {
    const visible = currency.shown();
    any = any || visible;
    if (currency.el.hidden === visible) {
      currency.el.hidden = !visible;
      // neu dazugekommen (im Spiel): Zeile blendet von links ein
      if (visible && uiReady && !walletEl.hidden && !reduceMotion.matches) {
        currency.el.animate(
          [{ opacity: 0, transform: 'translateX(-12px)' }, { opacity: 1, transform: 'none' }],
          { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    }
    if (visible && currency.amount) {
      const text = currency.amount();
      if (walletShown.get(currency.id) !== text) {
        walletShown.set(currency.id, text);
        currency.countEl.textContent = text;
      }
    }
  });
  if (walletEl.hidden === any) {
    walletEl.hidden = !any;
    // Leiste erscheint (z. B. mit Port 5): gleitet von links herein
    if (any && uiReady && !reduceMotion.matches && typeof Element.prototype.animate === 'function') {
      walletEl.animate(
        [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }],
        { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }
}

/* ---------- Gadgets ----------
 * Register "Gadgets": zunächst ganz verborgen. Sobald das erste Gadget leistbar
 * ist (gleiche Bedingung wie der Kauf), wird es dauerhaft freigeschaltet
 * (state.gadgetsUnlocked, gespeichert) und einmalig mit dem "!" markiert. Das
 * "!" am Register verschwindet erst, wenn man es öffnet (siehe updateNewContent).
 *
 * Gekaufte Gadgets: rundes Coverbild, großer Titel, Status im Kaufbutton –
 * Wirkung und Beschreibung stehen in der aufklappbaren Beschreibung ("?").
 * Nicht gekaufte Gadgets sind verschleiert: Name, Beschreibung, Bild und Effekte
 * stehen dann gar nicht im Dokument – sichtbar ist nur der Preis. Beim Kauf
 * enthüllt sich die Karte (revealGadgetCard), danach ist alles sichtbar.
 */
const gadgetTabEl = document.getElementById('tab-gadgets');
const gadgetListEl = document.getElementById('gadget-list');
const gadgetBadgeEl = document.getElementById('gadget-badge');
const gadgetElements = {};
const GADGET_REVEAL_MS = 950;   // Dauer der Enthüllung beim Kauf
const GADGET_REVEAL_SPARKS = 16;

// Schleier-Markup: nur Andeutungen (Siegel, zwei verschwommene Zeilen) – kein Text
const GADGET_VEIL_HTML = `
  <span class="veil-sigil"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4z"/><path class="veil-mark" d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 16.3v.2"/></svg></span>
  <span class="veil-lines"><i></i><i></i></span>`;

// Coverbild eines Gadgets: eigenes "cover" (HTML) oder das Symbol aus dem Regal
function getGadgetCover(gadget) {
  return gadget.cover || (gadget.shelf && gadget.shelf.icon) || '';
}

function isGadgetTabUnlocked() {
  return state.gadgetsUnlocked || GADGETS.some((gadget) => hasGadget(gadget.id));
}

// Gadget-Karten im gleichen Stil wie die Upgrade-Karten (Kennfarbe Violett).
// Die Texte kommen erst mit dem Kauf hinein (setGadgetVeiled).
function buildGadgets() {
  GADGETS.forEach((gadget) => {
    const refs = createShopCard('', '', 'upgrade gadget');
    refs.info = refs.card.querySelector('.upgrade-info');
    refs.name = refs.card.querySelector('.upgrade-name');
    refs.desc = refs.card.querySelector('.upgrade-desc');
    refs.infoBtn = refs.card.querySelector('.info-btn');
    // rundes Coverbild links neben dem Titel (erst nach dem Kauf befüllt)
    refs.cover = document.createElement('span');
    refs.cover.className = 'gadget-cover';
    refs.cover.setAttribute('aria-hidden', 'true');
    refs.info.prepend(refs.cover);
    refs.veil = document.createElement('div');
    refs.veil.className = 'gadget-veil';
    refs.veil.setAttribute('aria-hidden', 'true');
    refs.veil.innerHTML = GADGET_VEIL_HTML;
    refs.card.insertBefore(refs.veil, refs.button);
    refs.veiled = null;
    refs.button.addEventListener('click', () => buyGadget(gadget));
    gadgetElements[gadget.id] = refs;
    gadgetListEl.appendChild(refs.card);
  });
}

// Karte verschleiern (Texte entfernen) oder enthüllen (Texte einsetzen)
function setGadgetVeiled(gadget, veiled) {
  const el = gadgetElements[gadget.id];
  if (el.veiled === veiled) return;
  el.veiled = veiled;
  el.card.classList.toggle('is-veiled', veiled);
  if (veiled && openInfoCard === el.card) closeShopInfo();
  const [effectMain, effectExtra] = veiled ? ['', ''] : splitEffectText(gadget.effect);
  el.name.textContent = veiled ? '' : gadget.name;
  el.cover.innerHTML = veiled ? '' : getGadgetCover(gadget);
  el.name.title = veiled ? '' : gadget.name;
  el.desc.textContent = veiled ? '' : gadget.description;
  el.infoBtn.setAttribute('aria-label', veiled ? 'Beschreibung' : `Beschreibung: ${gadget.name}`);
  el.infoBtn.tabIndex = veiled ? -1 : 0;
  el.effectMain.textContent = effectMain;
  el.effect.title = veiled ? '' : gadget.effect;
  el.effectExtra = effectExtra;
  // zwischengespeicherte Kartentexte neu schreiben lassen
  delete el._owned;
  delete el._status;
}

// Register "Gadgets" zeigen/verbergen; die erste Freischaltung wird gespeichert
function updateGadgetTab(anyAffordable) {
  if (anyAffordable && !state.gadgetsUnlocked) {
    state.gadgetsUnlocked = true;
    // einmalig als neu markieren – auch wenn ein alter Spielstand das Register kannte
    if (state.seen !== null) delete state.seen['tab:gadgets'];
    if (uiReady) saveGame();
  }
  const unlocked = isGadgetTabUnlocked();
  if (gadgetTabEl.hidden !== unlocked) return;
  gadgetTabEl.hidden = !unlocked;
  if (!unlocked) {
    if (activeShopTab === 'gadgets') setShopTab('upgrades');
    return;
  }
  // Register erscheint: kurz einblenden
  if (uiReady && !reduceMotion.matches) {
    gadgetTabEl.animate(
      [
        { opacity: 0, transform: 'translateY(-6px) scale(0.9)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
    );
  }
}

function updateGadgets() {
  let anyAffordable = false;

  GADGETS.forEach((gadget) => {
    const el = gadgetElements[gadget.id];
    const owned = hasGadget(gadget.id);
    const canAfford = !owned && state.bits >= gadget.cost && hasFirstPort();
    if (canAfford) anyAffordable = true;

    if (!el.revealing) setGadgetVeiled(gadget, !owned);
    const ownedText = [el.effectExtra, owned ? 'gekauft' : ''].filter(Boolean).join(' · ');
    setCardText(el, 'owned', el.owned, ownedText);
    setCardText(el, 'status', el.status, owned ? `Wirkung: ${gadget.effect} · gekauft` : '');
    setText(el.price, owned ? 'AKTIV' : formatBits(gadget.cost));
    if (el.button.disabled === canAfford) el.button.disabled = !canAfford;
    setAttr(
      el.button,
      'aria-label',
      owned ? `${gadget.name}: gekauft und aktiv` : `Unbekanntes Gadget kaufen für ${formatBits(gadget.cost)}`
    );
    el.card.classList.toggle('affordable', canAfford);
    el.card.classList.toggle('maxed', owned); // gleiche Darstellung wie "Maximum erreicht"
  });

  updateGadgetTab(anyAffordable);
  // Hinweis-Punkt am Register, solange ein Gadget bezahlbar ist und man nicht dort ist
  gadgetBadgeEl.hidden = !anyAffordable || activeShopTab === 'gadgets';
  // … und am Knopf "Upgrades", solange das Upgrade-Fenster nicht zu sehen ist
  dockUpgradesDotEl.hidden = !anyAffordable || isDockOpen('upgrades');
}

function buyGadget(gadget) {
  if (hasGadget(gadget.id) || state.bits < gadget.cost || !hasFirstPort()) return;

  state.bits -= gadget.cost;
  playSound('purchase');
  setGadgetOwned(gadget, true); // z. B. Winkekatze sofort erscheinen lassen (speichert)
  celebrateUpgrade();
  revealGadgetCard(gadget);
}

/* Enthüllung beim Kauf (~1 s, blockiert nichts): Der Schleier löst sich mit
 * einem Lichtstreif auf, die Karte leuchtet violett auf, Funken stieben aus
 * dem Siegel, und Name/Effekt schärfen sich aus der Unschärfe heraus.
 * Animiert werden nur transform, opacity und (kurz) filter. */
function revealGadgetCard(gadget) {
  const el = gadgetElements[gadget.id];
  setGadgetVeiled(gadget, false);
  if (!uiReady || reduceMotion.matches || typeof el.card.animate !== 'function') return;

  el.revealing = true;
  const card = el.card;
  const layer = document.createElement('div');
  layer.className = 'gadget-reveal';
  layer.setAttribute('aria-hidden', 'true');
  // Der Schleier bleibt als Kopie über der Karte und löst sich auf
  const veil = el.veil.cloneNode(true);
  veil.classList.add('is-leaving');
  layer.innerHTML = '<span class="reveal-glow"></span><span class="reveal-sweep"></span><span class="reveal-ring"></span>';
  layer.prepend(veil);
  card.appendChild(layer);
  card.classList.add('is-revealing');

  const easeOut = 'cubic-bezier(0.2, 0.8, 0.3, 1)';
  const parts = [
    veil.animate(
      [
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
        { opacity: 0.9, transform: 'scale(1.02)', filter: 'blur(1px)', offset: 0.25 },
        { opacity: 0, transform: 'scale(1.12)', filter: 'blur(8px)' },
      ],
      { duration: 620, easing: easeOut, fill: 'forwards' }
    ),
    layer.querySelector('.reveal-sweep').animate(
      [{ transform: 'translateX(-120%) skewX(-18deg)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'translateX(320%) skewX(-18deg)', opacity: 0 }],
      { duration: 700, delay: 60, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' }
    ),
    layer.querySelector('.reveal-glow').animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }],
      { duration: GADGET_REVEAL_MS, easing: 'ease-out', fill: 'forwards' }
    ),
    layer.querySelector('.reveal-ring').animate(
      [{ opacity: 0.9, transform: 'translate(-50%, -50%) scale(0.2)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(2.6)' }],
      { duration: 700, easing: easeOut, fill: 'forwards' }
    ),
    el.info.animate(
      [
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px) scale(0.98)' },
        { opacity: 0, filter: 'blur(6px)', transform: 'translateY(4px) scale(0.98)', offset: 0.18 },
        { opacity: 1, filter: 'blur(0)', transform: 'none' },
      ],
      { duration: 760, easing: easeOut }
    ),
    card.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.025)', offset: 0.22 }, { transform: 'scale(1)' }],
      { duration: 620, easing: easeOut }
    ),
  ];

  // Funken aus dem Siegel
  const rect = card.getBoundingClientRect();
  const originX = 34;
  const originY = rect.height / 2;
  for (let i = 0; i < GADGET_REVEAL_SPARKS; i++) {
    const spark = document.createElement('span');
    spark.className = 'reveal-spark';
    spark.style.left = `${originX}px`;
    spark.style.top = `${originY}px`;
    const angle = (i / GADGET_REVEAL_SPARKS) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 30 + Math.random() * 70;
    const dx = Math.cos(angle) * dist * 1.6;   // in die Breite der Karte
    const dy = Math.sin(angle) * dist * 0.55;
    const size = 3 + Math.random() * 3;
    spark.style.setProperty('--size', `${size.toFixed(1)}px`);
    layer.appendChild(spark);
    parts.push(spark.animate(
      [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0.4)' },
        { opacity: 1, transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.35}px)) scale(1)`, offset: 0.25 },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.3)` },
      ],
      { duration: 600 + Math.random() * 300, delay: 60 + Math.random() * 120, easing: easeOut, fill: 'both' }
    ));
  }

  Promise.all(parts.map((animation) => animation.finished.catch(() => {}))).then(() => {
    layer.remove();
    card.classList.remove('is-revealing');
    el.revealing = false;
  });
}
/* ---------- Gadget-Regal (linker Bildschirmrand) ----------
 *
 * Eingeklappt ist nur der Griff sichtbar (Gadget-Symbol + Status der WinkeKatze).
 * Mit der Maus fährt das Regal beim Darüberfahren aus und beim Verlassen
 * wieder ein (kurze Schonfrist). Touch/Tastatur: Antippen bzw. Taste am Griff
 * öffnet; erneutes Antippen, Tippen außerhalb oder Escape schließen es. Jedes GEKAUFTE Gadget mit "shelf"-Eintrag (siehe
 * GADGETS) bekommt ein eigenes Fach – nicht gekaufte bleiben unsichtbar, es
 * gibt keine Platzhalter. Neu gekaufte Gadgets kommen ins nächste freie Fach
 * (unten angehängt), das Regal fährt kurz aus und das Fach blendet ein.
 * Der Status jedes Fachs kommt aus gadget.shelf.status(now) und wird im
 * Spieltakt aktualisiert (geschrieben wird nur, was sich ändert).
 */
const shelfEl = document.getElementById('gadget-shelf');
const shelfPanelEl = document.getElementById('shelf-panel');
const shelfSlotsEl = document.getElementById('shelf-slots');
const shelfCountEl = document.getElementById('shelf-count');
const shelfHandleEl = document.getElementById('shelf-handle');
const shelfHandleStatusEl = document.getElementById('shelf-handle-status');
const SHELF_NEW_SHOW_MS = 2600; // so lange bleibt das Regal nach einem Neuzugang offen
const SHELF_HOVER_CLOSE_MS = 80;       // Schonfrist nach dem Verlassen mit der Maus
const SHELF_HOVER_CLICK_GRACE_MS = 800;  // Klick kurz nach dem Hover-Öffnen schließt nicht

const shelfSlots = {};          // je Gadget: { gadget, el, label, value, fill, shown }
const shelf = {
  open: false,
  autoClose: null,
  handleGadget: null,           // Gadget, dessen Symbol/Status der Griff zeigt
  handleShown: {},
  hovered: false,               // Maus über Griff oder Regal
  openedAt: 0,                  // Zeitpunkt des Öffnens per Hover
  handlePointer: null,          // Eingabeart des letzten Drucks auf den Griff
};

function buildShelf() {
  GADGETS.forEach((gadget) => {
    if (!gadget.shelf) return;
    const interactive = typeof gadget.shelf.action === 'function';
    const el = document.createElement(interactive ? 'button' : 'div');
    if (interactive) el.type = 'button';
    el.className = 'shelf-slot';
    el.dataset.gadget = gadget.id;
    el.hidden = true;
    el.innerHTML = `
      <span class="shelf-slot-icon" aria-hidden="true">${gadget.shelf.icon}</span>
      <span class="shelf-slot-text">
        <span class="shelf-slot-name"></span>
        <span class="shelf-slot-label"></span>
        <b class="shelf-slot-value"></b>
      </span>
      <span class="shelf-slot-led" aria-hidden="true"></span>
      <span class="shelf-slot-bar" aria-hidden="true"><span class="shelf-slot-fill"></span></span>
    `;
    el.querySelector('.shelf-slot-name').textContent = gadget.name;
    if (interactive) el.addEventListener('click', () => gadget.shelf.action());

    shelfSlots[gadget.id] = {
      gadget,
      el,
      label: el.querySelector('.shelf-slot-label'),
      value: el.querySelector('.shelf-slot-value'),
      fill: el.querySelector('.shelf-slot-fill'),
      shown: {},
    };
    shelfSlotsEl.appendChild(el);
  });

  // Maus: Regal öffnet beim Darüberfahren und schließt beim Verlassen (nach
  // kurzer Schonfrist – Griff und Regal bilden eine zusammenhängende Fläche,
  // ein kurzer Ausrutscher über den Rand klappt es also nicht zu).
  // Touch/Stift/Tastatur: wie bisher per Antippen bzw. Taste am Griff.
  shelfEl.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    shelf.hovered = true;
    cancelShelfAutoClose();
    if (!shelf.open) {
      openShelf();
      shelf.openedAt = performance.now();
    }
  });
  shelfEl.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    shelf.hovered = false;
    if (!shelf.open) return;
    cancelShelfAutoClose();
    shelf.autoClose = setTimeout(closeShelf, SHELF_HOVER_CLOSE_MS);
  });
  shelfHandleEl.addEventListener('pointerdown', (event) => { shelf.handlePointer = event.pointerType; });
  shelfHandleEl.addEventListener('click', () => {
    const viaMouse = shelf.handlePointer === 'mouse';
    shelf.handlePointer = null;
    // Mit der Maus ist das Regal schon per Hover offen: ein Klick direkt
    // danach (Gewohnheit) soll es nicht gleich wieder zuklappen
    if (viaMouse && shelf.open && shelf.hovered && performance.now() - shelf.openedAt < SHELF_HOVER_CLICK_GRACE_MS) return;
    if (shelf.open) closeShelf();
    else openShelf();
  });
  // Schließen bei Klick außerhalb (auch ein Klick auf den Switch zählt dann normal)
  document.addEventListener('pointerdown', (event) => {
    if (shelf.open && !shelfEl.contains(event.target)) closeShelf();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && shelf.open && !openModalEl) {
      closeShelf();
      shelfHandleEl.focus();
    }
  });
  // Wer das Regal benutzt, dem klappt es nicht unter der Hand zu
  shelfEl.addEventListener('pointerenter', cancelShelfAutoClose);
  shelfEl.addEventListener('focusin', cancelShelfAutoClose);
}

// Fächer an die gekauften Gadgets anpassen (Laden, Kauf, Admin, Löschen)
function syncShelf() {
  let count = 0;
  let newest = null;
  GADGETS.forEach((gadget) => {
    const slotRefs = shelfSlots[gadget.id];
    if (!slotRefs) return;
    const owned = hasGadget(gadget.id);
    if (owned && slotRefs.el.hidden) {
      shelfSlotsEl.appendChild(slotRefs.el); // ins nächste freie Fach
      slotRefs.el.hidden = false;
      slotRefs.shown = {};
      if (uiReady) newest = slotRefs;        // beim Laden ohne Animation
    } else if (!owned && !slotRefs.el.hidden) {
      slotRefs.el.hidden = true;
    }
    if (owned) count += 1;
  });

  shelfEl.hidden = count === 0;
  document.body.classList.toggle('has-shelf', count > 0);
  shelfCountEl.textContent = count === 0 ? '' : `${count} ${count === 1 ? 'Modul' : 'Module'}`;
  if (count === 0) closeShelf();

  // Griff: immer das allgemeine Gadget-Symbol aus dem HTML. Das Gadget mit
  // "handle" (Winkekatze) liefert nur noch den Status darunter (Countdown /
  // "Bereit!"-Leuchten) – sein eigenes Symbol zeigt es in seinem Fach.
  const handleGadget = GADGETS.find((gadget) => gadget.shelf && gadget.shelf.handle && hasGadget(gadget.id)) || null;
  if (handleGadget !== shelf.handleGadget) {
    shelf.handleGadget = handleGadget;
    shelf.handleShown = {};
    if (!handleGadget) {
      shelfHandleStatusEl.textContent = '';
      delete shelfEl.dataset.handleTone;
    }
  }

  updateShelf(Date.now());
  if (newest) revealShelfSlot(newest);
}

function openShelf() {
  if (shelf.open || shelfEl.hidden || document.body.classList.contains('garage-view')) return;
  shelf.open = true;
  shelfEl.classList.add('is-open');
  shelfPanelEl.inert = false;
  shelfHandleEl.setAttribute('aria-expanded', 'true');
  shelfHandleEl.setAttribute('aria-label', 'Gadget-Regal schließen');
}

function closeShelf() {
  cancelShelfAutoClose();
  if (!shelf.open) return;
  shelf.open = false;
  if (shelfPanelEl.contains(document.activeElement)) shelfHandleEl.focus();
  shelfEl.classList.remove('is-open');
  shelfPanelEl.inert = true;
  shelfHandleEl.setAttribute('aria-expanded', 'false');
  shelfHandleEl.setAttribute('aria-label', 'Gadget-Regal öffnen');
}

function cancelShelfAutoClose() {
  clearTimeout(shelf.autoClose);
  shelf.autoClose = null;
}

// Neu gekauft: Regal kurz ausfahren, Fach elegant einblenden, wieder schließen
function revealShelfSlot(slotRefs) {
  const wasOpen = shelf.open;
  openShelf();
  if (!reduceMotion.matches) {
    slotRefs.el.animate(
      [
        { opacity: 0, transform: 'translateX(-18px) scale(0.96)', boxShadow: '0 0 0 0 rgba(34, 211, 238, 0)' },
        { opacity: 1, transform: 'translateX(0) scale(1.02)', boxShadow: '0 0 22px 2px rgba(34, 211, 238, 0.45)', offset: 0.6 },
        { opacity: 1, transform: 'none', boxShadow: '0 0 0 0 rgba(34, 211, 238, 0)' },
      ],
      { duration: 750, delay: wasOpen ? 0 : 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
    );
  }
  if (!wasOpen) {
    cancelShelfAutoClose();
    shelf.autoClose = setTimeout(closeShelf, SHELF_NEW_SHOW_MS);
  }
}

// Kurzes "noch nicht bereit"-Wackeln eines Fachs
function nudgeShelfSlot(id) {
  const slotRefs = shelfSlots[id];
  if (!slotRefs || reduceMotion.matches) return;
  slotRefs.el.animate(
    [
      { transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' },
      { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' },
    ],
    { duration: 320, easing: 'ease-out' }
  );
}

// Status aller sichtbaren Fächer und des Griffs (im Spieltakt)
function updateShelf(now = Date.now()) {
  if (shelfEl.hidden) return;
  GADGETS.forEach((gadget) => {
    const slotRefs = shelfSlots[gadget.id];
    if (!slotRefs || slotRefs.el.hidden) return;
    const status = gadget.shelf.status(now);
    renderShelfSlot(slotRefs, status);
    if (gadget === shelf.handleGadget) renderShelfHandle(status);
  });
}

function renderShelfSlot(slotRefs, status) {
  const shown = slotRefs.shown;
  if (shown.label !== status.label) slotRefs.label.textContent = shown.label = status.label;
  if (shown.value !== status.value) slotRefs.value.textContent = shown.value = status.value;
  if (shown.tone !== status.tone) slotRefs.el.dataset.tone = shown.tone = status.tone;
  if (shown.title !== status.title) {
    shown.title = status.title;
    slotRefs.el.title = status.title;
    if (slotRefs.el.tagName === 'BUTTON') slotRefs.el.setAttribute('aria-label', status.title);
  }
  // LED-Leiste: in 0,5-%-Schritten (nicht bei jedem Takt neu zeichnen)
  const progress = status.progress === null ? null : Math.round(Math.min(1, Math.max(0, status.progress)) * 200) / 200;
  if (shown.progress !== progress) {
    shown.progress = progress;
    slotRefs.el.classList.toggle('no-bar', progress === null);
    // ohne Fortschritt übernimmt die CSS-Regel (.no-bar) die Leiste
    slotRefs.fill.style.transform = progress === null ? '' : `scaleX(${progress})`;
  }
}

function renderShelfHandle(status) {
  const shown = shelf.handleShown;
  if (shown.value !== status.value) shelfHandleStatusEl.textContent = shown.value = status.value;
  if (shown.tone !== status.tone) shelfEl.dataset.handleTone = shown.tone = status.tone;
}

// Status für das Klickkombi-Fach (passives Gadget: zeigt die laufende Kombi)
function getComboShelfStatus() {
  if (isChapter2()) {
    const now = getActivityMultiplier();
    const max = `bis ×${COMBO_FORMAT.format(ACTIVITY_COMBO.max)}`;
    const title = `Klickkombi: verstärkt in der Garage die Aktivitätsleiste (${max}, füllt schneller, sinkt langsamer)`;
    if (activity.level > 0.02) return { label: 'Aktivität', value: `×${COMBO_FORMAT.format(now)}`, tone: 'active', progress: activity.level, title };
    return { label: 'Aktivität', value: max, tone: 'idle', progress: null, title };
  }
  const multiplier = getComboMultiplier();
  if (multiplier > 1) {
    const text = `×${COMBO_FORMAT.format(multiplier)}`;
    return { label: 'Kombi läuft', value: text, tone: 'active', progress: (multiplier - 1) / (COMBO_MAX - 1), title: `Klickkombi aktiv: ${text}` };
  }
  return { label: 'Schnell klicken', value: `bis ×${COMBO_FORMAT.format(COMBO_MAX)}`, tone: 'idle', progress: null, title: 'Klickkombi: schnelle Klickfolgen erhöhen die Klick-Bits' };
}

/* ---------- Switch-Modelle und Register "Shop" ----------
 *
 * Das Register "Shop" erscheint, sobald alle 6 Ports des SculptNet V1 belegt
 * sind (und bleibt danach sichtbar). Angeboten wird immer das nächste Modell
 * aus SWITCH_ORDER (V2 für 1.000 Rubys, V3 für 5.000 Rubys), sobald alle Ports des
 * eingebauten Switches belegt sind; kaufbar, sobald zusätzlich sein Ruby-Wert
 * den Preis erreicht (canBuyNextSwitch). Gibt es kein nächstes Modell, zeigt
 * die Karte den eingebauten Switch – und bei vollen Ports "in Vorbereitung".
 *
 * Kauf (buySwitch) – zweistufig mit Sicherheitsabfrage, weil Upgrades neu starten:
 *  1. Spielwerte sofort und genau einmal: Rubys abziehen (Bits bleiben),
 *     neuen Ruby-Grundwert gutschreiben, Modell merken, alle
 *     Upgrades auf 0 (auch "Der erste Port": der neue Switch startet mit 0
 *     Ports), Freischaltungen neu (Bit-Meilensteine zählen ab jetzt),
 *     speichern. Bits-Rest, Gadgets, Boosts, Statistik bleiben.
 *  2. Optik (playSwitchSwap): V1 verschwindet, V2 fällt von oben herab und
 *     landet mit Aufprall, Stoßwelle, Funken und kurzem Beben. Produktion und
 *     Klicks laufen währenddessen ganz normal weiter.
 */
const switchNameEl = document.getElementById('switch-name');
const switchModelTextEl = document.getElementById('switch-model');
const switchStickerEl = document.getElementById('switch-sticker');
const dockShopEl = document.getElementById('dock-shop');
const shopBadgeEl = document.getElementById('shop-badge');
const offerEl = document.getElementById('switch-offer');
const offerNameEl = document.getElementById('offer-name');
const offerDescEl = document.getElementById('offer-desc');
const offerSpecsEl = document.getElementById('offer-specs');
const offerNextEl = document.getElementById('offer-next');
const offerBuyEl = document.getElementById('offer-buy');
const offerPriceEl = document.getElementById('offer-price');
const offerPriceExactEl = document.getElementById('offer-price-exact');
const offerMissingEl = document.getElementById('offer-missing');
const offerBtnEl = document.getElementById('offer-btn');
const offerQtyEl = document.getElementById('offer-qty');
const offerQtyNumEl = document.getElementById('offer-qty-n');
const offerOwnedEl = document.getElementById('offer-owned');
// Produkt-Detailansicht der Shop-Website (die offer-…-Elemente liegen darin)
const productImageEl = document.getElementById('product-image');
const productFlagEl = document.getElementById('product-flag');
const productTaglineEl = document.getElementById('product-tagline');
const productBalanceEl = document.getElementById('product-balance');
const productLongEl = document.getElementById('product-long');
const productSpecsEl = document.getElementById('product-specs');
const productKickerEl = document.getElementById('product-kicker');
const offerConfirmTextEl = document.getElementById('offer-confirm-text');
const productBackEl = document.getElementById('product-back');
const productBackTextEl = document.getElementById('product-back-text');
let selectedProductId = null;  // Modell in der Detailansicht (null = nächstes Modell)
const productTiles = {};       // Raster ("home"/"hardware"/"racks"/"accessories") -> Modell-ID -> Kachel

const SWAP_PARTICLES = 30;         // Funken beim Aufprall (begrenzt für flüssige Animation)
let switchSwapRunning = false;     // läuft gerade die Einbau-Animation?
const shownOffer = {};             // zuletzt geschriebene Shop-Texte (nur bei Änderung schreiben)

// Nächstes Modell nach dem eingebauten (SWITCH_ORDER) – null, wenn es keins gibt
function getNextSwitchModel() {
  const index = SWITCH_ORDER.indexOf(getSwitchModel().id);
  if (index < 0) return null; // Rack-Switch: keine "nächste" Stufe in SWITCH_ORDER
  const next = SWITCH_ORDER[index + 1];
  return next ? SWITCH_MODELS[next] : null;
}

// Sind alle Ports des eingebauten Switches belegt? (Bedingung für das nächste Modell)
function areAllPortsFilled() {
  return getPortCount() >= getMaxPorts();
}

// Shop sichtbar? Ab 6/6 Ports am V1 – und dauerhaft, sobald ein neuerer Switch läuft
function isShopUnlocked() {
  return state.switchModel !== SWITCH_ORDER[0] || areAllPortsFilled();
}

// Kann das nächste Modell gerade angeboten werden? (alle Ports belegt)
function isNextSwitchOffered() {
  return getNextSwitchModel() !== null && areAllPortsFilled();
}

// Kaufbar? Beide Bedingungen: alle Ports belegt UND genug Rubys. Es gibt nur
// EINE Ruby-Zahl: Ausbau, Ports und Level-Belohnungen zählen alle dazu.
function canBuyNextSwitch() {
  const next = getNextSwitchModel();
  return next !== null && isNextSwitchOffered() && state.rubies >= next.rubyCost;
}

/*
 * ---------- Farbsystem der Fenster und Pop-ups (Wallpaper-Paletten) ----------
 * Jedes Wallpaper braucht nur eine Grundfarbe (base, die vorherrschende Farbe
 * des Hintergrunds) und eine Akzentfarbe (accent). Daraus werden alle Farben
 * der Glas-Fenster (Klasse "ui-glass" in index.html) abgeleitet: Flächen,
 * Rahmen, Leuchten, Text und Akzent – Text und Akzent werden dabei so lange
 * aufgehellt (bzw. auf hellem Grund abgedunkelt), bis der Kontrast reicht.
 * Einzelne Werte lassen sich in "palette" fest vorgeben (sie gewinnen).
 * Ergebnis: CSS-Variablen --ui-… am <body> (Startwerte in style.css, :root).
 * Neues Wallpaper: Eintrag hier + Hintergrund in style.css; ein Switch-Modell
 * wählt es über theme.wallpaper (ohne Angabe: DEFAULT_WALLPAPER).
 * Gadget-Pop-ups (WinkeKatze, Energy Wheel) haben bewusst eigene Farben.
 */
const WALLPAPERS = {
  cyber: {
    name: 'Cyber-Raster (Cyan)',
    base: '#0c1628',
    accent: '#22d3ee',
    // feste Werte: das bisherige Aussehen des SculptNet V1 bleibt genau erhalten
    palette: { border: '#1c2c47', tile: 'rgba(16, 29, 51, 0.62)', text: '#d8e4f5', muted: '#7d8ea9', icon: '#7fb3c4' },
  },
  violet: {
    name: 'Violetter Nebel (SculptNet V2)',
    base: '#1a0f33',
    accent: '#a78bfa',
  },
  emerald: {
    name: 'Grüner Datenstrom (SculptNet V3)',
    base: '#071a12',
    accent: '#34d399',
  },
  garage: {
    name: 'Alte Garage (Kapitel 2)',
    base: '#17120c',
    accent: '#f59e0b',
  },
  cellar: {
    name: 'Keller unter dem Bürohaus (Kapitel 2)',
    base: '#0c1620',
    accent: '#5cc4e8',
  },
  // Auch die graue Wand selbst entsteht aus base (style.css --wall-grey-*)
  steel: {
    name: 'Grauer Stahl (Patchpanel-Ansicht)',
    base: '#3b4048',
    accent: '#a9c6e2',
  },
};
const DEFAULT_WALLPAPER = 'cyber';
const UI_TEXT_CONTRAST = 7;   // Fließtext (WCAG AAA)
const UI_MUTED_CONTRAST = 4.5; // Nebentext, Akzent (WCAG AA)

function hexToRgb(hex) {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mixRgb(a, b, amount) {
  return a.map((channel, i) => Math.round(channel + (b[i] - channel) * amount));
}

function rgbCss(rgb, alpha = 1) {
  return alpha >= 1 ? `rgb(${rgb.join(', ')})` : `rgba(${rgb.join(', ')}, ${alpha})`;
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Farbe schrittweise Richtung "ink" (weiß/schwarz) schieben, bis der Kontrast reicht
function ensureContrast(color, background, ratio, ink) {
  let result = color;
  for (let step = 1; step <= 20 && contrastRatio(result, background) < ratio; step++) {
    result = mixRgb(color, ink, step / 20);
  }
  return result;
}

// Alle Fensterfarben aus Grund- und Akzentfarbe ableiten
function deriveUiPalette(wallpaper) {
  const wallBase = hexToRgb(wallpaper.base);
  const accent = hexToRgb(wallpaper.accent);
  const white = [255, 255, 255];
  const black = [0, 0, 0];
  // Heller oder dunkler Text – je nachdem, was auf dem Wallpaper besser lesbar ist
  const isDark = contrastRatio(white, wallBase) >= contrastRatio(black, wallBase);
  const ink = isDark ? white : black;   // Richtung "mehr Kontrast"
  const shade = isDark ? black : white; // Richtung "tiefer"
  // Mittlere Töne (z. B. graues Wallpaper): Fensterfläche so weit abdunkeln
  // bzw. aufhellen, bis Text dort sicher lesbar ist. Dunkle Wallpaper bleiben.
  let base = wallBase;
  for (let step = 1; step <= 10 && contrastRatio(ink, mixRgb(base, ink, 0.05)) < UI_TEXT_CONTRAST + 1; step++) {
    base = mixRgb(wallBase, shade, step / 10);
  }
  const lift = (amount) => mixRgb(base, ink, amount);
  const deep = mixRgb(base, shade, 0.35);

  // Kontrast gegen die hellste Fläche, auf der Text steht (Kacheln)
  const tileRgb = mixRgb(lift(0.05), accent, 0.04);
  const text = ensureContrast(mixRgb(ink, accent, 0.1), tileRgb, UI_TEXT_CONTRAST, ink);
  const muted = ensureContrast(mixRgb(base, text, 0.5), tileRgb, UI_MUTED_CONTRAST, ink);
  const accentText = ensureContrast(accent, tileRgb, UI_MUTED_CONTRAST, ink);

  return {
    surface: rgbCss(lift(0.02), 0.72),        // Glasfläche der Fenster
    surfaceDeep: rgbCss(deep, 0.8),           // unteres Ende des Verlaufs
    bar: rgbCss(deep, 0.88),                  // klebende Leisten (Register, Kaufmenge)
    tile: rgbCss(tileRgb, 0.62),              // Kacheln/Abschnitte im Fenster
    tileHover: rgbCss(mixRgb(lift(0.09), accent, 0.07), 0.75),
    tab: rgbCss(mixRgb(lift(0.03), accent, 0.03), 0.92), // aktives Register
    field: rgbCss(deep, 0.7),                 // Knöpfe, Eingabefelder
    border: rgbCss(mixRgb(lift(0.08), accent, 0.12)),
    edge: rgbCss(accent, 0.22),               // leuchtender Rand (Regal, Leiste)
    edgeStrong: rgbCss(accent, 0.55),
    glow: rgbCss(accent, 0.3),
    glowSoft: rgbCss(accent, 0.08),
    accent: rgbCss(accentText),
    accentDim: rgbCss(accent, 0.15),
    icon: rgbCss(mixRgb(muted, accentText, 0.45)),
    text: rgbCss(text),
    muted: rgbCss(muted),
  };
}

function getUiPalette(wallpaperId) {
  const wallpaper = WALLPAPERS[wallpaperId] || WALLPAPERS[DEFAULT_WALLPAPER];
  return { ...deriveUiPalette(wallpaper), ...(wallpaper.palette || {}) };
}

/* ---------- Anzeigeeinstellungen: Glas-Effekt ----------
   Stärke 0–100 % (0 = aus: deckende Flächen, kein Weichzeichner).
   Gespeichert pro Browser unter eigenem Schlüssel – "Spielstand löschen"
   setzt die Anzeige also nicht zurück. Die Stärke wirkt auf die
   Durchsichtigkeit der Glasflächen der Palette und auf den Blur. */
const DISPLAY_KEY = 'bitclicker-display-v1';
const GLASS_DEFAULT = 50;
// Diese Palettenfarben sind halbtransparente Glasflächen
const GLASS_KEYS = ['surface', 'surfaceDeep', 'bar', 'tile', 'tileHover', 'tab', 'field'];
// Bei dieser Stärke entspricht die Durchsicht genau den Grundwerten der Palette;
// darüber wird es durchsichtiger (100 % = sehr durchsichtig), darunter deckender
const GLASS_BASE_LEVEL = 62.5;

let glassLevel = GLASS_DEFAULT; // 0–100, 0 = aus
let glassEnabled = true;

function loadDisplaySettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(DISPLAY_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (Number.isFinite(saved.glass)) glassLevel = Math.min(100, Math.max(5, Math.round(saved.glass)));
      if (typeof saved.glassOn === 'boolean') glassEnabled = saved.glassOn;
    }
  } catch (error) {
    // Kaputte Einstellung: Standardwerte behalten
  }
}

function saveDisplaySettings() {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify({ glass: glassLevel, glassOn: glassEnabled }));
  } catch (error) {
    // Speicher voll/gesperrt: Einstellung gilt dann nur bis zum Neuladen
  }
}

// Wirksame Stärke 0–1 (0 = Glas aus)
function getGlassStrength() {
  return glassEnabled ? glassLevel / 100 : 0;
}

loadDisplaySettings(); // vor dem ersten Setzen der Palette

// Deckkraft einer Glasfarbe an die Stärke anpassen: rgba(r, g, b, a) -> rgba(r, g, b, a')
function scaleGlassAlpha(color, strength) {
  const match = /^rgba\(([^)]+),\s*([\d.]+)\)$/.exec(color);
  if (!match) return color;
  const alpha = Number(match[2]);
  const factor = strength * (100 / GLASS_BASE_LEVEL);
  const scaled = Math.min(1, Math.max(0.3, 1 - (1 - alpha) * factor));
  return scaled >= 1 ? `rgb(${match[1]})` : `rgba(${match[1]}, ${Number(scaled.toFixed(3))})`;
}

// Wallpaper der aktuellen Ansicht: Kapitel 2 hat eigene Farbwelten
function getWallpaperId() {
  if (isChapter2()) return document.body.classList.contains('panel-view') ? 'steel' : getShownSite();
  return (getSwitchModel().theme || {}).wallpaper || DEFAULT_WALLPAPER;
}

// Palette als CSS-Variablen setzen (z. B. surfaceDeep -> --ui-surface-deep)
function applyUiPalette(wallpaperId) {
  const palette = getUiPalette(wallpaperId);
  const body = document.body;
  const strength = getGlassStrength();
  GLASS_KEYS.forEach((key) => {
    if (palette[key]) palette[key] = scaleGlassAlpha(palette[key], strength);
  });
  // Weichzeichner wächst mit der Stärke (50 % ≈ 13 px, 100 % = 20 px); aus = keiner
  body.style.setProperty('--glass-filter', strength > 0
    ? `blur(${Math.round(6 + 14 * strength)}px) saturate(140%)`
    : 'none');
  // Kleinere feste Weichzeichner (obere Leiste, Menü-Knopf, Abdunklung, Shop-Navigation) ziehen mit: 50 % = 1, 100 % = 1,6, aus = 0
  body.style.setProperty('--glass-k', strength > 0 ? String(Number((0.4 + 1.2 * strength).toFixed(3))) : '0');
  body.classList.toggle('glass-off', strength === 0);
  body.dataset.wallpaper = WALLPAPERS[wallpaperId] ? wallpaperId : DEFAULT_WALLPAPER;
  body.style.setProperty('--wall-base', WALLPAPERS[body.dataset.wallpaper].base);
  Object.entries(palette).forEach(([key, value]) => {
    body.style.setProperty(`--ui-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  });
}

// Farbwelt der Seite (Hintergrund, Binärzeichen, Fensterfarben) an das eingebaute Modell anpassen.
// instant = ohne Überblenden (beim Laden der Seite / Spielstand löschen).
function applySwitchTheme(instant = false) {
  const body = document.body;
  if (instant) body.classList.add('theme-instant');
  // Leere Garage: eigene Farbwelt (warmes Bernstein, siehe Abschnitt Basis)
  body.dataset.switchModel = isChapter2() ? 'garage' : getSwitchModel().id;
  applyUiPalette(getWallpaperId());
  body.classList.toggle('in-garage', isChapter2());
  body.classList.toggle('no-switch', isSwitchGone());
  if (instant) {
    void body.offsetWidth; // Stil sofort übernehmen, erst danach wieder überblenden
    body.classList.remove('theme-instant');
  }
}

// Switch-Gehäuse an das eingebaute Modell anpassen (Name, Farbe, Anzahl Steckplätze).
// withTheme = false: die Farbwelt folgt später (beim Einbau erst mit der Landung).
function applySwitchModel(withTheme = true) {
  const model = getSwitchModel();
  switchEl.dataset.model = model.id;
  wrapperEl.dataset.model = model.id;
  switchNameEl.textContent = model.name;
  switchModelTextEl.textContent = model.description;
  switchStickerEl.textContent = model.sticker;
  switchEl.setAttribute('aria-label', `${model.name} anklicken, um Bits zu verdienen`);
  portRowEl.style.setProperty('--port-cols', String(model.ports));
  portSlots.forEach(({ slot, caption }, index) => {
    slot.hidden = index >= model.ports;
    caption.textContent = getPortCaption(index);
    slot.title = getPortName(index);
  });
  shownPortCount = null; // Ports ohne "neu"-Aufleuchten neu zeichnen
  shownSfpCount = null;
  updatePorts();
  if (withTheme) applySwitchTheme(true);
}

function setOfferText(key, el, text) {
  if (shownOffer[key] === text) return;
  shownOffer[key] = text;
  el.textContent = text;
}

// Knopf "Shop" (Knopfleiste) und Angebotskarte aktualisieren (aus updateUI)
function updateShop() {
  const unlocked = isShopUnlocked();
  if (dockShopEl.hidden === unlocked) {
    dockShopEl.hidden = !unlocked;
    if (!unlocked && openDockWindow === 'shop') setDockWindow(null);
    // Knopf erscheint: kurz einblenden
    if (unlocked && uiReady && !reduceMotion.matches) {
      dockShopEl.animate(
        [
          { opacity: 0, transform: 'translateX(10px) scale(0.8)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
      );
    }
  }
  if (!unlocked) {
    shopBadgeEl.hidden = true;
    return;
  }

  updateProductTiles();
  updateProductDetail();

  // Hinweis-Punkt am Knopf "Shop", solange der nächste Switch bezahlbar ist
  const nextAffordable = (isNextSwitchOffered() && !switchSwapRunning && canBuyNextSwitch())
    || (isChapter2() && getRackProducts()
      .some((item) => !item.cableItem && !item.diskItem && !item.batteryItem && getRackProductStatus(item) === 'affordable'));
  shopBadgeEl.hidden = !nextAffordable || isDockOpen('shop');
}

/* ---------- Produkte im Shop (Website Pablo Technology) ----------
 * Modular: Kacheln und Detailansicht entstehen aus SWITCH_MODELS (Feld shop:
 * slug, tagline, long, specs; dazu offer und rubyCost) in der Reihenfolge von
 * SWITCH_ORDER (ohne das Startmodell), dazu Server-Rack und Racky-Reihe.
 * Was davon gerade im Sortiment ist, bestimmt isInShop.
 * Ein neues Modell (z. B. V3) braucht keinen eigenen Shop-Code.
 * Kaufbar ist nur das nächste Modell nach dem eingebauten – mit denselben
 * Bedingungen wie bisher (canBuyNextSwitch: alle Ports belegt und genug
 * Rubys). Abgebucht wird ausschließlich in buySwitch. */

// Produkte im Shop: verkaufte Switches (außer dem Startmodell), dann die
// Rack-Produkte für Kapitel 2 (Server-Rack, Racky-Reihe)
function getShopModels() {
  return SWITCH_ORDER.slice(1).map((id) => SWITCH_MODELS[id])
    .concat(getRackProducts());
}

// Shop-Seite eines Produkts: "racks" (Gestelle), "hardware" (Switches) oder "accessories" (Kabel)
function getShopGroup(item) {
  if (item.cableItem || item.diskItem || item.batteryItem) return 'accessories'; // Festplatten fürs NAS (nas.js) wie Kabel
  return item.rackItem || item.panelItem ? 'racks' : 'hardware'; // auch der Server
}

// Steht das Produkt gerade in diesem Raster ("home", "hardware", "racks")?
//  - Tutorial: V2 und V3; das Server-Rack nur als Ausblick auf der Seite "Racks"
//  - ab der Garage: nur noch Server-Rack und Racky-Reihe
function isInShop(item, grid = getShopGroup(item)) {
  if (grid !== 'home' && grid !== getShopGroup(item)) return false;
  if (grid === 'home' && item.cableItem && item !== CABLE_PRODUCTS[0]) return false; // Startseite: ein Kabel genügt
  if (grid === 'home' && (item.diskItem || item.batteryItem)) return false;
  if (isChapter2()) return isRackProduct(item) && !(grid === 'home' && getRackProductStatus(item) === 'replaced');
  return !isRackProduct(item) || (Boolean(item.rackItem) && grid === 'racks');
}

// Produkt der Detailansicht (ohne Auswahl: das nächste sinnvolle)
function getDetailItem() {
  const item = getShopItem(selectedProductId);
  if (item && isInShop(item)) return item;
  if (isChapter2()) return isInCellar() ? RACK6_PRODUCT : RACK_PRODUCT;
  return getNextSwitchModel() || getSwitchModel();
}

// Produkt zu einer ID (Switch-Modell oder Rack)
function getShopItem(id) {
  return RACK_PRODUCTS.concat(PANEL_PRODUCTS, SERVER_PRODUCT, DEVICE_PRODUCTS, DISK_PRODUCTS, UPS_BATTERY_PRODUCT).find((item) => item.id === id)
    || SWITCH_MODELS[id] || getCableProduct(id) || null;
}

function isRackProduct(item) {
  return Boolean(item && (item.rackItem || item.panelItem || item.serverItem || item.deviceItem || item.diskItem || item.batteryItem || item.cableItem || item.rack));
}

// Angaben fürs Schaufenster: Im Keller werden Rack und Patchpanel nicht mehr
// ersetzt, sondern dazugekauft. Dann gelten die Texte aus item.cellar.
function getShopInfo(item) {
  if (item.hall && getSite() === 'jungle') { // Halle: eigene Angaben (Hochrack)
    const { long, specs, ...rest } = item.hall;
    return { ...item, ...rest, shop: { ...item.shop, long, specs } };
  }
  if (!item.cellar || !isInCellar() || (item.panelItem && !getOwnedCount(item))) return item;
  const { long, specs, ...rest } = item.cellar;
  return { ...item, ...rest, shop: { ...item.shop, long, specs } };
}

// So viele davon gibt es am Standort (im Keller weniger als in der Halle: cellarCap)
const getItemPrices = (item) => getShopInfo(item).prices || item.prices; // Halle: Hochrack hat eigene Preise
const getItemCap = (item) => (getSite() === 'jungle' || !item.cellarCap ? getItemPrices(item).length : item.cellarCap);

// Aktueller Preis: Racky-Einschübe werden mit jedem gekauften teurer (RACKY_PRICES)
function getItemPrice(item) {
  if (item.rack) return item.prices[Math.min(getOwnedCount(item), getRackyLimit() - 1)];
  if (item.prices && isInCellar()) return getItemPrices(item)[Math.min(getOwnedCount(item), getItemPrices(item).length - 1)];
  return item.rubyCost;
}

// Zustand eines Produkts aus Sicht des Shops
function getProductStatus(model) {
  if (isRackProduct(model)) return getRackProductStatus(model);
  const index = SWITCH_ORDER.indexOf(model.id);
  const current = SWITCH_ORDER.indexOf(getSwitchModel().id);
  if (index === current) return 'installed';
  if (index < current) return 'replaced';
  if (index > current + 1) return 'later';
  if (!areAllPortsFilled()) return 'locked';
  return !switchSwapRunning && canBuyNextSwitch() ? 'affordable' : 'available';
}

// Rack-Produkte: erst in Kapitel 2; Racky braucht ein Rack mit freier HE
function getRackProductStatus(item) {
  if (!isChapter2()) return 'later';
  if (item.rackItem) {
    if (item === RACK6_PRODUCT && isInCellar()) { // weitere Racks, auf einen Platz nach Wahl
      if (getOwnedCount(item) >= getItemCap(item)) return 'installed';
      if (getCellarLock(item)) return 'locked';
    } else {
      if (state.rack && item.he <= getRackSize()) return item.he < getRackSize() ? 'replaced' : 'installed';
      if (item !== RACK_PRODUCT && (!state.rack || getFreeRackSlot() >= 0)) return 'locked'; // erst, wenn das kleine voll ist
    }
  } else if (item.serverItem) {
    if (!hasReachedSite(item.site)) return 'later';
    if (getOwnedCount(item) >= getItemCap(item)) return 'installed';
    if (getCellarLock(item)) return 'locked';
  } else if (item.deviceItem) { // neue Hardware (geraete.js)
    if (!hasReachedSite(item.site)) return 'later';
    if (getOwnedCount(item) >= getItemCap(item)) return 'installed';
    if (getCellarLock(item)) return 'locked';
  } else if (item === PANEL12_PRODUCT && isInCellar() && getOwnedCount(item)) {
    if (getOwnedCount(item) >= getItemCap(item)) return 'installed';
    if (getCellarLock(item)) return 'locked';
  } else if (item.panelItem) {
    const patch = getPatch();
    const jacks = patch ? Math.max(...patch.panels.map((panel) => panel.jacks.length)) : 0;
    const size = getPanelSpec(item).jacks;
    if (size <= jacks) return size < jacks ? 'replaced' : 'installed';
    if (!getRackSwitchCount() || getRackSize() < item.rackHe) return 'locked'; // erst mit einem Racky im Rack
  } else if (item.batteryItem) { // USV-Akkus (usv.js): erst mit USV
    if (!hasReachedSite(item.site)) return 'later';
    if (!hasUps()) return 'locked';
    if (getBatteryStock() >= 99) return 'installed';
  } else if (item.diskItem) { // Festplatten (nas.js): erst mit NAS
    if (!hasReachedSite(item.site)) return 'later';
    if (!hasNas()) return 'locked';
    if ((getDiskStock()[item.diskKind] || 0) >= 99) return 'installed';
  } else if (item.cableItem) {
    if (!getPanel()) return 'locked';
  } else if (item.site && !hasReachedSite(item.site)) {
    return 'later';
  } else if (!state.rack || getFreeRackSlot() < 0 || getCellarLock(item)) {
    return 'locked';
  }
  if (garageMove.running || rackFx.busy) return 'available';
  if (item.rack && isPowerKnownFull()) return 'affordable'; // Stromausfall aus Spaß: kostet nie etwas
  return state.rubies >= getItemPrice(item) ? 'affordable' : 'available';
}
// Einen Tausch (alter Switch in Zahlung) gibt es nicht mehr: Wer aufrüsten will,
// verkauft den alten im Bearbeitungsmodus (bearbeiten.js) und kauft den neuen.

// Rack-Produkte: auf der Kachel gleich den Grund nennen statt nur "Gesperrt"
function getLockReason(item, status) {
  if (status !== 'locked') return '';
  const lock = getCellarLock(item);
  if (lock) return lock[0];
  if (item.cableItem) return 'Patchpanel fehlt';
  if (item.diskItem) return 'NAS fehlt';
  if (item.batteryItem) return 'USV fehlt';
  if (item.rackItem) return !state.rack ? 'Erst 3 HE' : 'Erst Rack füllen';
  if (item.panelItem) return getRackSize() < item.rackHe ? `Braucht ${item.rackHe} HE` : 'Racky fehlt';
  if (item.rack) return state.rack ? 'Rack voll' : 'Rack fehlt';
  return '';
}

const PRODUCT_STATUS_TEXT = {
  affordable: 'Kaufbar',
  available: 'Verfügbar',
  locked: 'Gesperrt',
  installed: 'Installiert',
  replaced: 'Bereits eingebaut',
  later: 'Später erhältlich',
};

const RUBY_ICON_SVG = '<svg class="product-ruby" viewBox="0 0 24 24" aria-hidden="true"><path class="ruby-facet-a" d="M7 3h10l5 6-10 12L2 9z"/><path class="ruby-facet-b" d="M2 9h20L12 21z"/><path class="ruby-facet-c" d="M7 3l2 6h6l2-6M9 9l3 12 3-12"/></svg>';

// Produktbild: gezeichneter Switch (Gehäusefarbe je Modell in style.css)
// (sfp: Anzahl SFP-Steckplätze rechts neben den Ports, z. B. V3: 4)
function productSwitchHtml(modelId, ports, sfp = 0) {
  return `<span class="product-switch" data-model="${modelId}" style="--cols: ${Math.min(ports, 12)}">
    <span class="product-switch-top"><span class="product-switch-brand">SculptNet</span><span class="product-switch-vents"></span></span>
    <span class="product-switch-bay">
      <span class="product-switch-ports">${'<i></i>'.repeat(ports)}</span>
      ${sfp > 0 ? `<span class="product-switch-sfp">${'<i></i>'.repeat(sfp)}</span>` : ''}
    </span>
  </span>`;
}

// Produktbild des Server-Racks: offener Rahmen mit leeren Höheneinheiten
function productRackHtml(he) {
  return `<span class="product-rack" data-he="${he}">
    <span class="product-rack-cap"></span>
    ${'<span class="product-rack-he"><i></i><i></i></span>'.repeat(he)}
    <span class="product-rack-feet"></span>
  </span>`;
}

function productImageHtml(item) {
  if (item.rackItem) return productRackHtml(item.he);
  if (item.serverItem) return `<span class="product-server">${serverFaceHtml({ cpu: 5, ram: 5, ssd: 5 })}</span>`;
  if (item.deviceItem) return `<span class="product-device is-${item.id}">${getDeviceFaceHtml(createDevice(item.id, 0))}</span>`;
  if (item.cableItem) return cablePicture(item);
  if (item.diskItem) return `<span class="product-disk">${diskIconHtml(item.diskKind)}</span>`;
  if (item.batteryItem) return `<span class="product-disk is-battery">${batteryIconHtml()}</span>`;
  if (item.panelItem) return `<span class="product-panel" data-jacks="${getPanelSpec(item).jacks}"><b class="pablos-logo"></b>${'<i></i>'.repeat(getPanelSpec(item).jacks)}</span>`;
  return productSwitchHtml(item.id, item.ports, item.sfpSlots || 0);
}

function createProductTile(item) {
  const tile = document.createElement('button');
  tile.className = 'product-tile';
  tile.type = 'button';
  tile.dataset.product = item.id;
  tile.innerHTML = `
    <span class="product-tile-media">${productImageHtml(item)}</span>
    <span class="product-tile-body">
      <span class="product-tile-kicker"></span>
      <span class="product-tile-name"></span>
      <span class="product-tile-text"></span>
      <span class="product-tile-foot">
        <span class="product-tile-price">${RUBY_ICON_SVG}<span class="product-tile-price-value"></span></span>
        <span class="product-status"></span>
      </span>
    </span>`;
  tile.querySelector('.product-tile-kicker').textContent = item.kicker || 'Switch';
  tile.querySelector('.product-tile-name').textContent = item.name;
  tile.querySelector('.product-tile-text').textContent = item.shop.tagline;
  return {
    el: tile,
    status: tile.querySelector('.product-status'),
    price: tile.querySelector('.product-tile-price-value'),
    name: tile.querySelector('.product-tile-name'),
    media: tile.querySelector('.product-tile-media'),
    shownName: item.name,
    shown: null,
    shownPrice: null,
  };
}

// Kacheln in alle Raster ([data-product-grid]) legen (einmalig beim Start);
// updateProductTiles blendet aus, was gerade nicht im Sortiment ist
function renderProductGrids() {
  document.querySelectorAll('[data-product-grid]').forEach((grid) => {
    const name = grid.dataset.productGrid;
    const tiles = {};
    getShopModels()
      .filter((item) => name === 'home' || name === getShopGroup(item))
      .forEach((item) => {
        tiles[item.id] = createProductTile(item);
        grid.appendChild(tiles[item.id].el);
      });
    productTiles[name] = tiles;
  });
}

// Status und Preis der Kacheln (nur bei Änderung schreiben)
function updateProductTiles() {
  Object.entries(productTiles).forEach(([grid, tiles]) => {
    Object.entries(tiles).forEach(([id, tile]) => {
      const item = getShopItem(id);
      const listed = isInShop(item, grid);
      if (tile.el.hidden === listed) tile.el.hidden = !listed;
      if (!listed) return;
      const info = getShopInfo(item); // in der Halle heißt das Rack anders und sieht anders aus
      if (tile.shownName !== info.name) {
        tile.shownName = info.name;
        tile.name.textContent = info.name;
        tile.media.innerHTML = productImageHtml(info);
      }
      const price = formatRubies(getItemPrice(item));
      if (tile.price && tile.shownPrice !== price) {
        tile.shownPrice = price;
        tile.price.textContent = price;
      }
      const status = getProductStatus(item);
      const text = getLockReason(item, status) || (status === 'replaced' && isRackProduct(item) ? 'Ersetzt' : PRODUCT_STATUS_TEXT[status]);
      if (tile.shown === text) return;
      tile.shown = text;
      tile.status.textContent = text;
      tile.status.dataset.status = status;
      tile.el.dataset.status = status;
    });
  });
}

// Detailansicht mit den Daten eines Produkts füllen (nur beim Wechsel)
function renderProductDetail(item) {
  const model = getShopInfo(item);
  const shown = model === item ? item.id : `${item.id}:${getSite()}`;
  if (shownOffer.model === shown) return;
  Object.keys(shownOffer).forEach((key) => { delete shownOffer[key]; });
  shownOffer.model = shown;
  const shop = model.shop || {};
  offerEl.dataset.model = model.id;
  productImageEl.innerHTML = productImageHtml(model);
  productKickerEl.textContent = model.kicker ? `${model.kicker} · Pablo Technology` : 'Switch · SculptNet-Serie';
  offerNameEl.textContent = model.name;
  productTaglineEl.textContent = shop.tagline || '';
  offerDescEl.textContent = model.description;
  offerSpecsEl.innerHTML = model.offer
    ? model.offer.specs.map((spec) => `<li>${spec}</li>`).join('') + `<li class="offer-warn">${model.offer.warn}</li>`
    : '';
  productLongEl.innerHTML = '';
  (shop.long || []).forEach((text) => {
    const p = document.createElement('p');
    p.textContent = text;
    productLongEl.appendChild(p);
  });
}

// Preisabhängige Texte der Detailansicht (Racky-Preis steigt je Einschub)
function renderProductPrice(model, cost) {
  const prank = Boolean(model.rack) && isPowerKnownFull(); // der fünfte Racky geht immer zurück
  const key = `${cost}:${prank}:${getRackyLimit()}:${getSite()}`;
  if (shownOffer.priceValue === key) return;
  shownOffer.priceValue = key;
  const template = prank
    ? 'Du weißt, was gleich passiert, oder? Abgebucht wird nichts, der Postbote wartet schon vor der Garage.'
    : getShopInfo(model).confirmText
    || 'Wirklich kaufen und einbauen? Dafür werden <b>{price}</b> abgebucht und alle Upgrades zurückgesetzt – deine Bits und Gadgets bleiben.';
  // Hinweis unter dem scharfen Knopf: ohne die Frage (die steht im Knopf)
  offerConfirmTextEl.innerHTML = template.replace(/^Wirklich[^?]*\?\s*/, '').replace('{price}', formatRubies(cost));
  productSpecsEl.innerHTML = '';
  const prices = [['Preis', cost ? formatRubies(cost) : '–']];
  if (model.rack || (model.prices && isInCellar())) {
    const to = model.rack ? getRackyLimit() : getItemCap(model);
    prices.push([`Staffel 1. bis ${to}.`, model.prices.slice(0, to).map((price) => formatRubies(price, false)).join(' / ')]);
  }
  ((getShopInfo(model).shop || {}).specs || []).concat(prices).forEach(([label, value]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    productSpecsEl.append(dt, dd);
  });
}

// Was beim Ausbau dieses Einschubs verloren geht (Warnung vor dem Bestätigen)
function getLossText(index) {
  const waiting = getOnlineCustomers().filter(({ panel, jack }) => getJackUnit(jack, panel) === index).length;
  return `Seine Ports und alle Upgrades sind danach weg.${waiting ? ` ${waiting === 1 ? '1 Kunde wartet' : `${waiting} Kunden warten`} dann, ohne zu zahlen, bis dort wieder genug Ports laufen.` : ''}`;
}

// Kaufbox der Detailansicht an den Spielstand anpassen (aus updateShop)
function updateProductDetail() {
  const model = getDetailItem();
  renderProductDetail(model);
  const status = getProductStatus(model);
  const current = getSwitchModel();
  const cost = getItemPrice(model);
  renderProductPrice(model, cost);
  const owned = status === 'installed' || status === 'replaced';
  const canAfford = status === 'affordable';
  const forSale = status === 'affordable' || status === 'available' || status === 'locked';

  setOfferText('flag', productFlagEl, owned ? 'Installiert' : status === 'later' ? 'Bald' : 'Neu');
  productFlagEl.dataset.status = status;
  offerEl.classList.toggle('is-owned', owned);
  offerEl.classList.toggle('affordable', canAfford);
  offerBuyEl.hidden = !forSale;
  offerOwnedEl.hidden = !owned;
  setOfferText('owned', offerOwnedEl, status === 'replaced' && isRackProduct(model)
    ? `Ersetzt ✓ – inzwischen hast du das ${model.rackItem ? RACK6_PRODUCT.name : PANEL12_PRODUCT.name}.`
    : isInCellar() && model.prices && !model.rack
    ? `${getOwnedCount(model)} von ${getItemCap(model)} im Besitz ✓ – mehr passt nicht ${getSite() === 'jungle' ? 'in die Halle. Noch nicht.' : 'in den Keller.'}`
    : model.rackItem
    ? `Aufgestellt ✓ – dein Server-Rack steht ${getSiteInfo().inYour}.`
    : model.panelItem
    ? `Eingebaut ✓ – dein Patchpanel mit ${getPanelSpec(model).jacks} Anschlüssen sitzt oben auf dem Rack.`
    : status === 'replaced'
    ? `Bereits eingebaut ✓ – inzwischen durch den ${current.name} ersetzt.`
    : `Installiert ✓ – dein Netzwerk läuft auf dem ${model.name}.`);
  if (!canAfford) disarmOffer();

  // Hinweis unter der Kaufbox: nächster Schritt bzw. wann das Produkt kommt
  const nextModel = getNextSwitchModel();
  let nextText = '';
  if (status === 'later' && model.site && isChapter2()) {
    nextText = 'Erhältlich, sobald du in den Keller gezogen bist.';
  } else if (model.rack && status === 'locked' && state.rack && getRackSwitchCount() > 0
    && (getFreeRackSlot() < 0 || getOwnedSwitches() >= getSwitchMax())) {
    nextText = 'Kein Platz für einen weiteren Switch. Verkauf erst einen alten: Knopf „Bearbeiten“ unten rechts in der Raumansicht.';
  } else if (status === 'later' && isRackProduct(model)) {
    nextText = 'Erhältlich, sobald du in deine eigene Garage gezogen bist (SculptNet V3 voll ausbauen und unter „Basis“ verkaufen).';
  } else if (status === 'later') {
    nextText = `Erhältlich nach dem ${SWITCH_MODELS[SWITCH_ORDER[SWITCH_ORDER.indexOf(model.id) - 1]].name}.`;
  } else if (model.batteryItem && hasUps()) {
    nextText = `Im Fach: ${getBatteryStock()} · USVs: ${getDevices().filter((device) => device.type === 'ups').length}`;
  } else if (model.diskItem && hasNas()) {
    nextText = `Im Fach: ${getDiskStock()[model.diskKind] || 0} · stecken im NAS: ${getDevices().reduce((sum, device) => sum + (device.type === 'nas' ? device.disks.filter((disk) => disk && !disk.dead && disk.kind === model.diskKind).length : 0), 0)}`;
  } else if (model.cableItem && getPanel()) {
    nextText = `Im Inventar: ${getPatch().stock[model.id] || 0} · eingesteckt: ${getPluggedCount(model.id)}`;
  } else if (model.rack && isPowerKnownFull()) {
    nextText = `Mehr als ${getPowerSlots()} Switches schafft die Steckdose nicht. Probieren darfst du es trotzdem, so oft du willst, und es kostet nichts.`;
  } else if (isInCellar() && model.prices && !model.rack && status !== 'installed') {
    nextText = `${getOwnedCount(model)} von ${getItemCap(model)} im Besitz.`;
  } else if (model.rack && state.rack) {
    nextText = `${getRackTotal() > 1 ? 'In deinen Racks' : 'In deinem Rack'}: ${getRackSwitchCount(model.id)} × ${model.name} · ${getRackSwitchCount()} von ${getPowerSlots()} Switches.${getFreeRackSlotCount() > 0 && getRackSwitchCount() < getPowerSlots() && model.priceFactors[getNextTier(model.id)] > 1 ? ` Die Upgrades des nächsten kosten das ${model.priceFactors[getNextTier(model.id)].toLocaleString('de-DE')}-Fache.` : ''}`;
  } else if (status === 'installed' && !isRackProduct(model)) {
    nextText = isV3Complete()
      ? 'Voll ausgebaut! Unter „Basis“ im Aktionsmenü kannst du ihn verkaufen und in deine erste eigene Garage ziehen.'
      : areAllPortsFilled() && !nextModel && model.sfpSlots
      ? `Alle ${model.ports} Ports belegt – setze alle ${model.sfpSlots} SFP-Module ein, dann wartet ein großer Schritt.`
      : areAllPortsFilled() && !nextModel
      ? `Alle ${model.ports} Ports belegt – der nächste Switch ist in Vorbereitung.`
      : nextModel
        ? `Für den ${nextModel.name}: alle ${model.ports} Ports belegen und ${formatRubies(nextModel.rubyCost)} sammeln.`
        : `Belege alle ${model.ports} Ports, um später den nächsten Switch zu kaufen.`;
  }
  setOfferText('next', offerNextEl, nextText);
  offerNextEl.hidden = nextText === '';

  if (forSale) {
    setOfferText('price', offerPriceEl, formatRubies(cost));
    setOfferText('balance', productBalanceEl, `Dein Guthaben: ${formatRubies(state.rubies)}`);
    setOfferText('exact', offerPriceExactEl, `Rubys: ${formatRubies(state.rubies, false)} / ${formatRubies(cost)}`);
    // Verständliche Meldung, warum (noch) nicht gekauft werden kann
    let missing = '';
    const lock = status === 'locked' ? getCellarLock(model) : null;
    if (lock) {
      [, missing] = lock;
    } else if (status === 'locked' && model.batteryItem) {
      missing = 'Zuerst brauchst du eine USV in deiner Halle (Seite „Hardware“).';
    } else if (status === 'locked' && model.diskItem) {
      missing = 'Zuerst brauchst du ein NAS in deiner Halle (Seite „Hardware“).';
    } else if (status === 'locked' && model.cableItem) {
      missing = 'Zuerst brauchst du ein Patchpanel auf deinem Rack.';
    } else if (status === 'locked' && model.rackItem) {
      missing = !state.rack
        ? 'Fang mit dem Server-Rack 3 HE an.'
        : `Erst kaufbar, wenn dein ${getRackSize()}-HE-Rack voll ist (${getRackSwitchCount()} von ${getRackSize()} HE belegt).`;
    } else if (status === 'locked' && model.panelItem && getRackSize() < model.rackHe) {
      missing = `Passt nur auf das ${model.rackHe > RACK_PRODUCT.he ? RACK6_PRODUCT.name : RACK_PRODUCT.name}.`;
    } else if (status === 'locked' && model.panelItem) {
      missing = 'Zuerst brauchst du ein Server-Rack mit einem Racky V1 darin.';
    } else if (status === 'locked' && model.rack) {
      missing = state.rack
        ? `Dein Rack ist voll (${getRackSize()} von ${getRackSize()} HE belegt).`
        : 'Zuerst brauchst du ein Server-Rack in deiner Garage.';
    } else if (status === 'locked') {
      missing = `Erst kaufbar, wenn alle ${current.ports} Ports deines ${current.name} belegt sind.`;
    } else if (!canAfford && !switchSwapRunning && isRackProduct(model)) {
      missing = `Nicht genug Rubys: Du hast ${formatRubies(state.rubies)}, es fehlen noch ${formatRubies(Math.max(getItemPrice(model) - state.rubies, 1))}.`;
    } else if (!canAfford && !switchSwapRunning) {
      missing = `Nicht genug Rubys: Du hast ${formatRubies(state.rubies)}, es fehlen noch ${formatRubies(Math.max(cost - state.rubies, 1))} – baue deinen ${current.name} weiter aus oder steig im Level auf.`;
    }
    setOfferText('missing', offerMissingEl, missing);
  }
  offerBtnEl.disabled = !canAfford;
  offerQtyEl.hidden = !forSale || !isAccessory(model);
  renderOfferButton(model);
  renderByteroOffer(model); // Halle: Knopf „Bytero zahlt“ (baron.js)
}

// Detailansicht eines Produkts öffnen
function openProduct(modelId) {
  if (!getShopItem(modelId)) return;
  if (selectedProductId !== modelId) { disarmOffer(); offerArm.qty = 1; }
  selectedProductId = modelId;
  // "Zurück" führt auf die Seite, zu der das Produkt gehört
  const group = getShopGroup(getShopItem(modelId));
  productBackEl.dataset.webLink = group;
  productBackTextEl.textContent = { racks: 'Zurück zu Racks', hardware: 'Zurück zu Hardware', accessories: 'Zurück zu Zubehör' }[group];
  updateProductDetail();
  showWebPage('product');
}

// Kauft einen Switch: Spielwerte sofort (genau einmal), danach die Einbau-Animation.
// Nur das nächste Modell aus SWITCH_ORDER, und nur bei vollständig belegten Ports.
function buySwitch(modelId) {
  const model = SWITCH_MODELS[modelId];
  if (!model || !model.rubyCost || switchSwapRunning) return;
  if (getNextSwitchModel() !== model || !canBuyNextSwitch()) return;

  syncRubies();
  state.rubies -= model.rubyCost; // Bits bleiben vollständig erhalten
  playSound('purchase');
  state.switchModel = modelId;
  // Alle Upgrades und Freischaltungen starten neu – auch "Der erste Port":
  // Der neue Switch startet mit 0 Ports und eigenem Balancing.
  UPGRADES.forEach((upgrade) => {
    state.owned[upgrade.id] = 0;
  });
  // Neue Ruby-Wertentwicklung: Der neue Switch bringt seinen Grundwert mit
  state.rubyCredited = 0;
  syncRubies();
  state.unlocked = {};
  state.switchEarnedBase = state.stats.totalEarned; // Bit-Meilensteine zählen ab jetzt
  lastUnlockAt = Date.now(); // die erste neue Freischaltung folgt mit dem üblichen Abstand
  clearOrdersForNewSwitch(); // offene Aufträge passen nicht mehr zum neuen Switch
  closeShopInfo();
  disarmOffer();
  saveGame();

  playSwitchSwap(() => {
    applySwitchModel(false); // Farbwelt wechselt erst bei der Landung (playSwitchSwap)
    updateUI();
  });
  updateUI();
}

function initShop() {
  renderProductGrids();
  // Kachel anklicken -> Detailansicht
  document.querySelectorAll('[data-product-grid]').forEach((grid) => {
    grid.addEventListener('click', (event) => {
      const tile = event.target.closest('[data-product]');
      if (tile) openProduct(tile.dataset.product);
    });
  });

  // Ein Knopf: erster Klick macht scharf, zweiter Klick am selben Platz kauft
  offerBtnEl.addEventListener('click', () => {
    if (offerBtnEl.disabled || switchSwapRunning) return;
    if (!offerArm.on) { armOffer(); return; }
    disarmOffer();
    const item = getDetailItem();
    // Zubehör: Menge auf einmal, man bleibt im Shop
    if (isAccessory(item)) {
      const bought = buyAccessories(item, offerArm.qty);
      if (bought) {
        offerArm.done = { at: Date.now() + 1400, count: bought };
        offerBtnEl.classList.add('is-done');
        setTimeout(() => { offerBtnEl.classList.remove('is-done'); renderOfferButton(); }, 1400);
      }
      updateShop();
      return;
    }
    // Rack-Produkte (Kapitel 2): eigener Kauf; das Fenster schließt, damit man das Aufstellen sieht
    if (isRackProduct(item)) {
      if (buyRackProduct(item.id)) setDockWindow(null);
      updateShop();
      return;
    }
    // buySwitch prüft selbst noch einmal (kein zweiter Kauf, keine zweite Abbuchung)
    const model = SWITCH_MODELS[selectedProductId] || getNextSwitchModel();
    if (!model || model !== getNextSwitchModel() || !canBuyNextSwitch()) {
      updateShop();
      return;
    }
    setDockWindow(null); // Fenster schließen, damit die Einbau-Animation zu sehen ist
    buySwitch(model.id);
  });
  // Mengenwähler (nur Zubehör): ändern macht den Knopf wieder unscharf
  offerQtyEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-qty]');
    const item = getDetailItem();
    if (!button || !isAccessory(item)) return;
    const max = getAccessoryMax(item);
    const step = button.dataset.qty;
    offerArm.qty = Math.max(1, Math.min(max, step === 'max' ? max : offerArm.qty + Number(step)));
    playSound('tap');
    disarmOffer();
    renderOfferButton(item);
  });
}

/* ----- Kaufknopf mit Bestätigung im selben Knopf -----
 * Erster Klick: Der Knopf wird scharf („Wirklich kaufen? · Preis“, gold), ein
 * feiner Balken im Knopf läuft in OFFER_ARM_MS leer, dann springt er zurück.
 * Wichtige Hinweise (confirmText ohne die Frage) stehen klein darunter, bei
 * Zubehör nicht. Zweiter Klick: Kauf. Zubehör (Kabel, Platten) hat dazu den
 * Mengenwähler; Switches, Racks, Server und Geräte gibt es nur einzeln. */
const OFFER_ARM_MS = 4000;
const offerArm = { on: false, timer: 0, qty: 1, done: null };
const isAccessory = (item) => Boolean(item && (item.cableItem || item.diskItem || item.batteryItem));

// So viele gehen gerade: Geld, bei Platten höchstens 99 im Fach
function getAccessoryMax(item) {
  const price = getItemPrice(item);
  let max = price ? Math.floor(state.rubies / price) : 99;
  if (item.diskItem) max = Math.min(max, 99 - (getDiskStock()[item.diskKind] || 0));
  if (item.batteryItem) max = Math.min(max, 99 - getBatteryStock());
  return Math.max(1, Math.min(99, max));
}

function renderOfferButton(item = getDetailItem()) {
  const accessory = isAccessory(item);
  if (accessory) offerArm.qty = Math.max(1, Math.min(offerArm.qty, getAccessoryMax(item)));
  const count = accessory ? offerArm.qty : 1;
  const total = formatRubies(getItemPrice(item) * count);
  const text = offerArm.done && Date.now() < offerArm.done.at
    ? (offerArm.done.count > 1 ? `${offerArm.done.count} gekauft ✓` : 'Gekauft ✓')
    : offerArm.on ? `${count > 1 ? `Wirklich ${count} kaufen?` : 'Wirklich kaufen?'} · ${total}`
    : count > 1 ? `${count} kaufen · ${total}` : 'Jetzt kaufen';
  if (offerBtnEl.textContent !== text) offerBtnEl.textContent = text;
  const qty = String(count);
  if (offerQtyNumEl.textContent !== qty) offerQtyNumEl.textContent = qty;
}

function armOffer() {
  const item = getDetailItem();
  offerArm.on = true;
  offerArm.done = null;
  offerBtnEl.classList.remove('is-armed');
  void offerBtnEl.offsetWidth; // Balken von vorn
  offerBtnEl.classList.add('is-armed');
  offerBtnEl.style.setProperty('--arm-ms', `${OFFER_ARM_MS}ms`);
  offerConfirmTextEl.hidden = isAccessory(item) || !offerConfirmTextEl.textContent.trim();
  clearTimeout(offerArm.timer);
  offerArm.timer = setTimeout(disarmOffer, OFFER_ARM_MS);
  playSound('tap');
  renderOfferButton(item);
}

function disarmOffer() {
  clearTimeout(offerArm.timer);
  if (!offerArm.on) return;
  offerArm.on = false;
  offerBtnEl.classList.remove('is-armed');
  offerConfirmTextEl.hidden = true;
  renderOfferButton();
}

// Zubehör in Menge kaufen: einmal abbuchen, alles ins Inventar bzw. Fach
function buyAccessories(item, wanted) {
  if (getRackProductStatus(item) !== 'affordable') return 0;
  const price = getItemPrice(item);
  const count = Math.min(wanted, getAccessoryMax(item), price ? Math.floor(state.rubies / price) : wanted);
  if (count < 1) return 0;
  syncRubies();
  state.rubies -= price * count;
  playSound('purchase');
  if (item.batteryItem) {
    addBatteries(count);
    if (isDeviceView()) renderDeviceView();
  } else if (item.diskItem) {
    const stock = getDiskStock();
    stock[item.diskKind] = (stock[item.diskKind] || 0) + count;
    if (isDeviceView()) renderDeviceView();
  } else {
    const { stock } = state.rack.patch;
    stock[item.id] = (stock[item.id] || 0) + count;
  }
  saveGame();
  updateUI();
  return count;
}

/*
 * Einbau-Animation (nur Optik, Web Animations API, nur transform/opacity):
 *    0 ms  V1 hebt kurz ab, sinkt weg und verblasst (520 ms)
 *  520 ms  Modell wird getauscht (swapModel) – unsichtbar
 *          V2 fällt von oberhalb des Bildschirms (beschleunigt wie im freien Fall)
 * +700 ms  Aufprall: Stauchen, Rückprall, Stoßwelle, Funken, Lichtblitz,
 *          kurzes Beben der Spielfläche, "SculptNet V2 installiert!"
 * +1350 ms steht ruhig an der alten Position
 * Bei "Bewegung reduzieren": nur weiches Aus- und Einblenden.
 */
function playSwitchSwap(swapModel) {
  switchSwapRunning = true;
  const done = () => {
    switchSwapRunning = false;
    updateUI();
  };

  if (reduceMotion.matches) {
    const out = wrapperEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    out.onfinish = () => {
      swapModel();
      applySwitchTheme();
      out.cancel();
      wrapperEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 }).onfinish = done;
      burstBits(`${getSwitchModel().name} installiert!`);
    };
    return;
  }

  // 1. Der V1 verschwindet
  const out = wrapperEl.animate([
    { transform: 'none', opacity: 1, filter: 'none' },
    { transform: 'translateY(-10px) scale(1.02)', opacity: 1, filter: 'brightness(1.4)', offset: 0.25 },
    { transform: 'translateY(70px) scale(0.82)', opacity: 0, filter: 'brightness(0.6) blur(3px)' },
  ], { duration: 520, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)', fill: 'forwards' });

  out.onfinish = () => {
    swapModel();
    out.cancel();

    // Landeplatz messen (ohne laufende Animation = echte Position)
    const rect = wrapperEl.getBoundingClientRect();
    const fallFrom = -(rect.bottom + 80); // komplett oberhalb des sichtbaren Bereichs
    const DROP = 1350;
    const IMPACT = 0.52; // Anteil der Dauer bis zum Aufprall

    // 2. Der V2 fällt herab und landet
    const drop = wrapperEl.animate([
      { transform: `translateY(${fallFrom}px) rotate(-5deg)`, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
      { transform: 'translateY(0) rotate(0deg) scale(1, 1)', offset: IMPACT, easing: 'ease-out' },
      { transform: 'translateY(10px) scale(1.06, 0.86)', offset: IMPACT + 0.06, easing: 'ease-out' },
      { transform: 'translateY(-22px) scale(0.98, 1.04)', offset: IMPACT + 0.2, easing: 'ease-in' },
      { transform: 'translateY(0) scale(1.02, 0.97)', offset: IMPACT + 0.32, easing: 'ease-out' },
      { transform: 'translateY(-5px) scale(1, 1)', offset: IMPACT + 0.39, easing: 'ease-in' },
      { transform: 'translateY(0) scale(1, 1)' },
    ], { duration: DROP });
    drop.onfinish = done;

    // Mit dem Aufprall wechselt die Farbwelt (z. B. violetter Hintergrund am V2)
    setTimeout(() => {
      applySwitchTheme();
      playImpactFx(rect);
    }, DROP * IMPACT);
  };
}

// Aufprall-Effekte: Stoßwelle, Funken, Lichtblitz und kurzes Beben
function playImpactFx(rect) {
  const layer = document.createElement('div');
  layer.className = 'swap-fx';
  layer.style.left = `${rect.left}px`;
  layer.style.top = `${rect.top}px`;
  layer.style.width = `${rect.width}px`;
  layer.style.height = `${rect.height}px`;
  document.body.appendChild(layer);
  const parts = [];

  // Lichtblitz hinter dem Switch
  const flash = document.createElement('span');
  flash.className = 'swap-flash';
  layer.appendChild(flash);
  parts.push(flash.animate([
    { opacity: 0, transform: 'scale(0.6)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.15 },
    { opacity: 0, transform: 'scale(1.5)' },
  ], { duration: 900, easing: 'ease-out' }));

  // Stoßwelle am Boden (zwei Ringe)
  [0, 140].forEach((delay) => {
    const ring = document.createElement('span');
    ring.className = 'swap-ring';
    layer.appendChild(ring);
    parts.push(ring.animate([
      { opacity: 0.9, transform: 'translateX(-50%) scale(0.3, 0.3)' },
      { opacity: 0, transform: 'translateX(-50%) scale(1.9, 1.9)' },
    ], { duration: 800, delay, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'backwards' }));
  });

  // Funken und Staub: fliegen vom Boden seitlich und nach oben, fallen zurück
  for (let i = 0; i < SWAP_PARTICLES; i++) {
    const spark = document.createElement('span');
    spark.className = i % 3 === 0 ? 'swap-spark is-dust' : 'swap-spark';
    const x = (Math.random() * 0.9 + 0.05) * rect.width;
    spark.style.left = `${x}px`;
    layer.appendChild(spark);
    const side = x < rect.width / 2 ? -1 : 1;
    const dx = side * (40 + Math.random() * 160);
    const up = 40 + Math.random() * 120;
    const duration = 650 + Math.random() * 450;
    parts.push(spark.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.6}px, ${-up}px) scale(0.9)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${-up * 0.25}px) scale(0.3)`, opacity: 0 },
    ], { duration, easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)' }));
  }

  // Kurzes Beben der Spielfläche
  const gameArea = document.querySelector('.game-area');
  if (gameArea) {
    gameArea.animate([
      { transform: 'translate(0, 0)' },
      { transform: 'translate(-5px, 4px)' },
      { transform: 'translate(5px, -3px)' },
      { transform: 'translate(-3px, 2px)' },
      { transform: 'translate(2px, -1px)' },
      { transform: 'translate(0, 0)' },
    ], { duration: 380, easing: 'ease-out' });
  }

  celebrateUpgrade(); // vorhandener Glow hinter dem Switch
  burstBits(`${getSwitchModel().name} installiert!`);

  // Aufräumen, sobald alle Effekte fertig sind
  Promise.all(parts.map((animation) => animation.finished.catch(() => {})))
    .then(() => layer.remove());
}

/* ---------- Shop-Register (Tabs) ---------- */

const shopEl = document.querySelector('.shop');
const shopTabEls = [...document.querySelectorAll('#upgrades-window .shop-tab')]; // Aufträge haben eigene Register
let activeShopTab = 'upgrades';
const shopTabScroll = {}; // Scrollposition je Register

/* Wechsel-Animation der Register:
 *  - Reiter: Der hervorgehobene Kasten des aktiven Reiters (Hintergrund,
 *    Rahmen, Leuchtlinie) ist ein eigenes Element (.shop-tab-glider) und
 *    gleitet per CSS-Übergang zum neuen Reiter. Ein schneller zweiter Klick
 *    lenkt ihn von seiner aktuellen Position aus um – nichts bleibt hängen.
 *  - Inhalt: Die sichtbaren Elemente des neuen Registers erscheinen von oben
 *    nach unten (Stagger). Laufende Einblendungen werden beim nächsten
 *    Wechsel sofort beendet. */
const SHOP_TAB_STAGGER_MS = 26; // Versatz zwischen zwei Elementen
const SHOP_TAB_STAGGER_MAX = 260; // längste Wartezeit eines Elements
const SHOP_TAB_ITEMS = {
  upgrades: '.shop-header, .category-head, .category-list > *, .upgrades-empty',
  gadgets: '.gadget-intro, .gadget-list > *',
  cosmetics: '.gadget-intro, .cosmetic-preview, .cosmetic-heading, .cosmetic-list > *',
};
let shopTabItemAnims = [];

const shopTabGliderEl = document.createElement('span');
shopTabGliderEl.className = 'shop-tab-glider no-anim';
shopTabGliderEl.setAttribute('aria-hidden', 'true');

// Kasten an den aktiven Reiter setzen (mit Übergang, außer animate = false)
function placeShopTabGlider(animate = true) {
  const button = shopTabEls.find((el) => el.dataset.tab === activeShopTab);
  // unsichtbarer Reiter (oder Fenster ohne Layout): Kasten nicht in die Ecke schrumpfen
  if (!button || !shopTabGliderEl.isConnected || button.offsetWidth === 0) return;
  const instant = !animate || !uiReady || reduceMotion.matches;
  shopTabGliderEl.classList.toggle('no-anim', instant);
  if (instant) void shopTabGliderEl.offsetWidth; // Übergang wirklich überspringen
  shopTabGliderEl.dataset.tab = activeShopTab;
  shopTabGliderEl.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop}px)`;
  shopTabGliderEl.style.width = `${button.offsetWidth}px`;
  shopTabGliderEl.style.height = `${button.offsetHeight}px`;
}

function setShopTab(tab, focus = false) {
  if (tab === activeShopTab) return;

  closeShopInfo(); // offene Beschreibung gehört zum alten Register
  shopTabScroll[activeShopTab] = shopEl.scrollTop;
  activeShopTab = tab;

  shopTabEls.forEach((button) => {
    const active = button.dataset.tab === tab;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
    document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) button.focus();
    if (active && button.confirmNew) button.confirmNew({ type: 'open' });
  });

  shopEl.scrollTop = shopTabScroll[tab] || 0; // jedes Register behält seine Position
  placeShopTabGlider();
  staggerShopPanel(tab);
  // Vorschau läuft nur bei offenem Register (und sichtbarem Upgrade-Fenster)
  setCosmeticsOpen(tab === 'cosmetics' && isDockOpen('upgrades'));
  updateGadgets();
  updateShop();
  updateNewContent();
}

// Sichtbare Elemente des Registers nacheinander von oben nach unten einblenden
// (withTabs: auch die Reiter-Leiste – beim Öffnen über die Knopfleiste)
function staggerShopPanel(tab, withTabs = false) {
  shopTabItemAnims.forEach((animation) => animation.cancel());
  shopTabItemAnims = [];
  if (!uiReady || reduceMotion.matches || typeof Element.prototype.animate !== 'function'
    || !isDockOpen('upgrades')) return;

  const panel = document.getElementById(`panel-${tab}`);
  const view = shopEl.getBoundingClientRect();
  const els = [...panel.querySelectorAll(SHOP_TAB_ITEMS[tab] || ':scope > *')];
  if (withTabs) els.unshift(shopEl.querySelector('.shop-tabs'));
  const items = els
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom)
    .sort((a, b) => (Math.round(a.rect.top) - Math.round(b.rect.top)) || (a.rect.left - b.rect.left));

  shopTabItemAnims = items.map(({ el }, i) => el.animate(
    // nur Startwert: endet beim eigenen Stil (z. B. gedimmte, gesperrte Karten)
    [{ opacity: 0, translate: '0px 10px' }, {}],
    {
      duration: 280,
      delay: 20 + Math.min(i * SHOP_TAB_STAGGER_MS, SHOP_TAB_STAGGER_MAX),
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'backwards',
    },
  ));
}

function initShopTabs() {
  shopTabEls.forEach((button) => {
    button.addEventListener('click', () => setShopTab(button.dataset.tab));
    // Pfeiltasten wechseln zwischen den sichtbaren Registern (wie bei Browser-Tabs)
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const tabs = shopTabEls.filter((tab) => !tab.hidden);
      const i = tabs.indexOf(button);
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      setShopTab(next.dataset.tab, true);
    });
  });

  // Gleitender Kasten des aktiven Reiters: liegt hinter den Reitern und folgt
  // auch, wenn sich Reiter verschieben (z. B. Register "Gadgets" erscheint,
  // ein "!" macht einen Reiter breiter)
  const bar = document.querySelector('.shop-tabs');
  bar.prepend(shopTabGliderEl);
  placeShopTabGlider(false);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => placeShopTabGlider());
    observer.observe(bar);
    shopTabEls.forEach((button) => observer.observe(button));
  }
}

/* ---------- Knopfleiste (rechter Bildschirmrand) ----------
 * Drei quadratische Symbol-Knöpfe:
 *  - "Upgrades" fährt das Upgrade-Fenster (Spalte rechts, Register Upgrades/
 *    Gadgets/Cosmetics) ein und aus. Eingefahren gleitet es zum Rand, der
 *    Spielbereich wächst weich in die Breite (CSS: body.shop-collapsed).
 *    Gespeichert: state.shopOpen.
 *  - "Aufträge" öffnet das Auftrags-Fenster an der Stelle der Upgrade-Spalte
 *    (gleiches Aussehen; die Spalte weicht so lange aus, body.orders-open).
 *  - "Shop" öffnet ein großes Fenster über dem Spiel.
 * Sichtbar ist immer höchstens ein Fenster: Der Shop schließt beim Öffnen alle
 * anderen (auch die Upgrade-Spalte fährt ein). Ein großes Fenster liegt über der
 * Upgrade-Spalte; "Upgrades" schließt es wieder (und fährt die Spalte aus).
 * Schließen: derselbe Knopf, das X im Fenster oder Escape. Große Fenster sind
 * nach dem Neuladen zu (nur die Spalte merkt sich ihren Zustand).
 * Neue Fenster brauchen nur einen Knopf (data-dock) und ein Fenster
 * (<name>-window, Klasse dock-window) in index.html.
 */
const DOCK_WINDOW_MS = 320; // Ein-/Ausblenden des Shops (wie im CSS)
const COLUMN_WINDOW_MS = 500; // Aufträge, Basis, Errungenschaften: wie die Upgrade-Spalte
const dockEl = document.getElementById('dock');
const dockUpgradesDotEl = document.getElementById('dock-upgrades-dot');
const dockButtons = {};
document.querySelectorAll('.dock-btn[data-dock]').forEach((button) => { // ohne Garage-Knopf (kein Fenster)
  dockButtons[button.dataset.dock] = button;
});
const dockWindows = {};
document.querySelectorAll('.dock-window').forEach((win) => {
  dockWindows[win.id.replace(/-window$/, '')] = win;
});
let openDockWindow = null; // Name des offenen großen Fensters oder null
// Fenster an der Stelle der Upgrade-Spalte (gleiches Aussehen, die Spalte weicht aus)
const COLUMN_WINDOWS = ['orders', 'vlans', 'base', 'customers', 'server', 'disks', 'renovation', 'phone', 'achievements'];

// Ist das Fenster gerade zu sehen? (Upgrades: ausgefahren und nicht verdeckt)
function isDockOpen(name) {
  if (name === 'upgrades') return state.shopOpen && openDockWindow === null;
  return openDockWindow === name;
}

// Knöpfe, Spalte und alles Abhängige an den Zustand anpassen
function applyDockState() {
  // "Aufträge" nimmt den Platz der Upgrade-Spalte ein: Die Spalte bleibt dann
  // ausgefahren (gleiche Breite), das Upgrade-Fenster weicht aus (CSS: body.orders-open)
  // Gleiches gilt für alle Fenster an der Stelle der Spalte (COLUMN_WINDOWS)
  const columnOpen = COLUMN_WINDOWS.includes(openDockWindow);
  document.body.classList.toggle('shop-collapsed', !state.shopOpen && !columnOpen);
  document.body.classList.toggle('column-open', columnOpen);
  document.body.classList.toggle('orders-open', openDockWindow === 'orders');
  shopEl.inert = !state.shopOpen || columnOpen; // eingefahren/verdeckt: nicht per Tastatur erreichbar
  Object.entries(dockButtons).forEach(([name, button]) => {
    const open = isDockOpen(name);
    button.classList.toggle('is-active', open);
    button.setAttribute('aria-expanded', String(open));
  });
  setCosmeticsOpen(activeShopTab === 'cosmetics' && isDockOpen('upgrades'));
  if (!uiReady) return;
  updateGadgets();
  updateShop();
  updateNewContent();
}

function setUpgradesOpen(open) {
  if (state.shopOpen === open) return;
  playSound(open ? 'open' : 'close');
  if (!open) closeShopInfo(); // offene "?"-Beschreibung gehört zur Spalte
  state.shopOpen = open;
  applyDockState();
  saveGame();
}

// Großes Fenster öffnen (name) oder schließen (null)
function setDockWindow(name) {
  if (openDockWindow === name) return;
  playSound(name === 'shop' ? 'shopOpen' : name ? 'open' : 'close');
  if (openDockWindow === 'shop') closeShopPortal(); // Shop klappt zur Lichtlinie zusammen
  if (openDockWindow) hideDockWindow(dockWindows[openDockWindow]);
  openDockWindow = name;
  if (name) {
    showDockWindow(dockWindows[name]);
  }
  if (name === 'orders') renderOrders(); // Inhalt sofort, nicht erst im nächsten Takt
  if (name === 'achievements') renderAchievements();
  if (name === 'base') renderBase();
  if (name === 'renovation') renderRenovation();
  if (name === 'phone') openBaron();
  if (name === 'customers') renderCustomers();
  if (name === 'vlans') renderVlans();
  if (name === 'server') renderServerView(true);
  if (name === 'disks') renderDisksOverview(true); // nas.js
  // Shop: Portal-Öffnung, die Website "lädt" ab der Mitte (bei jedem Öffnen)
  if (name === 'shop') playShopPortal();
  // Shop öffnen schließt alle anderen Fenster – auch die Upgrade-Spalte fährt ein
  if (name === 'shop' && state.shopOpen) {
    setUpgradesOpen(false);
    return; // setUpgradesOpen hat applyDockState schon aufgerufen
  }
  applyDockState();
}

// Vom Spieler geschlossen: Nach dem Shop stehen am Patchpanel wieder die Anfragen da
function closeDockWindow() {
  setDockWindow(openDockWindow === 'shop' && isPanelView() ? 'customers' : null);
}

function showDockWindow(win) {
  clearTimeout(win.hideTimer);
  win.hidden = false;
  win.inert = false;
  void win.offsetWidth; // Startzustand übernehmen, dann weich einblenden
  win.classList.add('is-open');
}

function hideDockWindow(win) {
  win.classList.remove('is-open');
  win.inert = true;
  clearTimeout(win.hideTimer);
  win.hideTimer = setTimeout(() => {
    if (!win.classList.contains('is-open')) win.hidden = true;
  }, reduceMotion.matches ? 0 : win.classList.contains('column-window') ? COLUMN_WINDOW_MS : DOCK_WINDOW_MS);
}

function onDockButton(name) {
  if (name === 'upgrades') {
    if (openDockWindow) {
      // großes Fenster zu, Upgrade-Spalte zeigen
      setDockWindow(null);
      setUpgradesOpen(true);
    } else {
      setUpgradesOpen(!state.shopOpen);
    }
    // Inhalt beim Erscheinen von oben nach unten einfliegen lassen (wie beim Registerwechsel)
    if (isDockOpen('upgrades')) staggerShopPanel(activeShopTab, true);
    return;
  }
  if (openDockWindow === name) closeDockWindow();
  else setDockWindow(name);
  if (name === 'orders' && isDockOpen('orders')) staggerOrderPanel(activeOrderTab, true);
  if (name === 'achievements' && isDockOpen('achievements')) staggerAchievements();
  if (name === 'base' && isDockOpen('base')) staggerBase();
  if (name === 'renovation' && isDockOpen('renovation')) staggerBase(renovationBodyEl);
  if (name === 'vlans' && isDockOpen('vlans')) staggerBase(vlansBodyEl);
  if (name === 'server' && isDockOpen('server')) staggerBase(document.getElementById('server-body'));
  if (name === 'disks' && isDockOpen('disks')) staggerBase(document.getElementById('disks-body'));
}

function initDock() {
  Object.entries(dockButtons).forEach(([name, button]) => {
    button.addEventListener('click', () => onDockButton(name));
  });
  document.querySelectorAll('[data-dock-close]').forEach((button) => {
    button.addEventListener('click', () => {
      const name = openDockWindow;
      closeDockWindow();
      if (dockButtons[name]) dockButtons[name].focus({ preventScroll: true });
    });
  });
  Object.values(dockWindows).forEach((win) => { win.inert = true; });
  applyDockState();
}

/* ---------- Aufträge ----------
 * Fenster "Aufträge" (Knopf in der Knopfleiste). Es sitzt an derselben Stelle
 * wie das Upgrade-Fenster (Spalte rechts) und sieht genauso aus; beim Öffnen
 * tauschen die beiden weich den Platz. Zwei Register:
 *
 *   Aufträge  Oben ein Kopf (mittig), darunter "Laufend" (nur wenn etwas
 *             läuft; höchstens ORDER_MAX_ACTIVE: Fortschritt, Countdown bei
 *             Zeitlimit, "Abholen", "Abbrechen") und "Neue Aufträge": das Brett
 *             mit 5 Plätzen (ORDER_SLOT_PLAN). Die Kategorie hängt am Platz:
 *             oben "Einfach", in der Mitte "Selten", unten "Episch" (ORDER_TIERS:
 *             größere Ziele, mehr Belohnung, episch zwei Belohnungen). Klick auf
 *             einen Auftrag klappt die Beschreibung mit "Annehmen" aus (immer nur
 *             einer offen). "Alle annehmen" / "Alle abholen" erst ab 2 Aufträgen.
 *   Verlauf   Erledigte Aufträge je Kategorie und die letzten Ergebnisse.
 *
 * Gemessen wird ab dem Annehmen (getOrderMetric): Klicks, verdiente Bits,
 * gekaufte Upgrade-Stufen (state.orders.levels) – nur "Bandbreite" misst den
 * aktuellen Wert (Bits/s ohne Boosts). Das Ziel eines Angebots folgt dem
 * aktuellen Stand und wird beim Annehmen festgelegt.
 *
 * Belohnung nach Aufwand ("weight", 1 ≈ 5 Minuten) × Faktor der Kategorie;
 * Aufträge mit Zeitlimit zählen ORDER_TIMED_BONUS-mal so viel:
 *   bits    das Größere aus x Minuten Produktion und einem Anteil am Preis
 *           des nächsten Ports – berechnet beim Abholen (passt zum Spielstand)
 *   xp      Anteil am aktuellen Level – ebenfalls beim Abholen
 *   rubies  fest (Anteil am Preis des nächsten Switches)
 *   boost   Auftrags-Boost 2x / 3x / 5x (Einfach/Selten/Episch) für 2 Minuten
 * Brett: Ein Auftrag verfällt nicht. Nach dem Annehmen bleibt der Platz für
 * seine Wartezeit leer (ORDER_SLOT_PLAN); liegen gelassene Aufträge werden
 * nach ORDER_OFFER_REFRESH_MS (12 h) ausgetauscht.
 * Ein "nettes Extra": Nichts im Spiel hängt von Aufträgen ab.
 * Freischaltung: ab ORDER_UNLOCK_PORTS Ports am V1 (oder später), dann für immer.
 * Gespeichert in state.orders (siehe createOrdersState).
 * Neue Auftragsart: Eintrag in ORDER_KINDS (Symbol in ORDER_ICONS).
 */
const ORDER_UNLOCK_PORTS = 3;
const ORDER_MAX_ACTIVE = 5;
const ORDER_HISTORY_MAX = 15;
const ORDER_SWITCH_DELAY_MS = 60 * 1000; // nach einem Switch-Wechsel: kurze Pause
const ORDER_OFFER_REFRESH_MS = 12 * 60 * 60 * 1000; // nicht angenommene Aufträge: nach 12 h ausgetauscht
const ORDER_PORT_SHARE = 0.12;           // Bits je Aufwand: Anteil am Preis des nächsten Ports
const ORDER_PORT_CAP = 3;               // … höchstens das Dreifache der Produktions-Belohnung
const ORDER_CLICK_RATE = 2;              // angenommene Klicks/s für Ziele und Belohnungen
const ORDER_TIMED_BONUS = 1.5;
const ORDER_RUBY_SHARE = 0.006;          // Rubys je Aufwand: Anteil am Preis des nächsten Switches

// Kategorien: scale = Größe der Ziele, reward = Faktor der Belohnung,
// rewards = Anzahl verschiedener Belohnungen
const ORDER_TIERS = {
  easy: { name: 'Einfach', scale: 1, reward: 1, rewards: 1, boost: 2 },
  rare: { name: 'Selten', scale: 2.5, reward: 1.6, rewards: 1, boost: 3 },
  epic: { name: 'Episch', scale: 5, reward: 2.5, rewards: 2, boost: 5 },
};

const ORDER_CUSTOMERS = [
  'Café Byte', 'Bäckerei Krume', 'Praxis am Markt', 'Schule am Hang', 'Gaming-Club Lag',
  'Hotel Seeblick', 'Start-up Nimbus', 'Stadtbibliothek', 'Fahrradladen Speiche',
  'Tonstudio Wellenform', 'Autohaus Kolben', 'Blumen Brise', 'Kino Lichtspiel', 'Sportverein Anpfiff',
];

const ORDER_ICONS = {
  sprint: '<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>',
  rush: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.6 1.6M9.5 2.8h5"/>',
  packet: '<path d="M3.8 7.6 12 3.3l8.2 4.3v8.8L12 20.7l-8.2-4.3z"/><path d="M3.8 7.6 12 12l8.2-4.4M12 12v8.7"/>',
  handwork: '<path d="M9 11.5V5.2a1.6 1.6 0 0 1 3.2 0v5.3"/><path d="M12.2 10.2V8.8a1.6 1.6 0 0 1 3.2 0v2"/><path d="M15.4 10.6a1.6 1.6 0 0 1 3.1.4v3.3a6.2 6.2 0 0 1-6.2 6.2h-.6a6 6 0 0 1-4.9-2.6L4.6 15a1.7 1.7 0 0 1 2.6-2.1L9 14.6"/>',
  maintenance: '<path d="M14.6 6.2a4.2 4.2 0 0 0-5.3 5.3l-5 5a1.9 1.9 0 0 0 2.7 2.7l5-5a4.2 4.2 0 0 0 5.3-5.3l-2.6 2.6-2.3-.4-.4-2.3z"/>',
  bandwidth: '<path d="M4 16.5a8 8 0 1 1 16 0"/><path d="M12 16.5l4.2-5.2"/><circle cx="12" cy="16.5" r="1.4"/>',
};

const orderPick = (list) => list[Math.floor(Math.random() * list.length)];
const getOrderRate = () => getBitsPerSecond() + getBitsPerClick() * ORDER_CLICK_RATE;

/*
 * Auftragsarten:
 *   title, timed, metric ('clicks' | 'earned' | 'levels' | 'rate')
 *   chance     relative Häufigkeit
 *   available  () => darf gerade erscheinen? (optional)
 *   roll       (tier) => zufällige Wahl ({ pick, limit }), passend zur Kategorie
 *   target     (order) => Ziel aus dem aktuellen Stand
 *   weight     (order) => Aufwand (1 ≈ 5 Minuten)
 *   text       (order, target) => Auftragstext (Beschreibung)
 */
const ORDER_KINDS = {
  sprint: {
    title: 'Lastspitze', timed: true, metric: 'clicks', chance: 1,
    roll: (tier) => ({
      limit: orderPick({ easy: [30, 45, 60], rare: [90, 120], epic: [180, 240] }[tier]),
      pick: orderPick([1.8, 2.1, 2.4]),
    }),
    target: (o) => Math.round(o.limit * o.pick),
    weight: (o) => 0.4 + o.limit / 100,
    text: (o, target) => `${o.customer} testet die Leitung: Klicke ${formatOrderCount(target)}-mal in ${formatOrderTime(o.limit)} auf den Switch.`,
  },
  rush: {
    title: 'Eil-Lieferung', timed: true, metric: 'earned', chance: 1,
    available: () => getBitsPerSecond() > 0,
    roll: (tier) => ({ limit: orderPick({ easy: [90, 120], rare: [180, 240], epic: [300, 420] }[tier]), pick: 1 }),
    // knapp über der eigenen Produktion: klicken, Boosts oder Ausbau nötig
    target: (o) => (getBitsPerSecond() * 1.12 + getBitsPerClick() * ORDER_CLICK_RATE) * o.limit,
    weight: (o) => 0.4 + o.limit / 150,
    text: (o, target) => `${o.customer} braucht dringend Daten: Liefere ${formatBits(target)} in ${formatOrderTime(o.limit)} – etwas mehr, als deine Produktion allein schafft.`,
  },
  packet: {
    title: 'Datenpaket', timed: false, metric: 'earned', chance: 1,
    available: () => getBitsPerSecond() > 0,
    roll: (tier) => ({ pick: orderPick([4, 6, 8]) * ORDER_TIERS[tier].scale }), // Minuten
    target: (o) => getOrderRate() * o.pick * 60,
    weight: (o) => o.pick / 6,
    text: (o, target) => `${o.customer} lädt ein großes Paket hoch: Übertrage insgesamt ${formatBits(target)} (Klicks und Produktion zählen).`,
  },
  handwork: {
    title: 'Handarbeit', timed: false, metric: 'clicks', chance: 0.8,
    roll: (tier) => ({ pick: orderPick([150, 250, 350]) * ORDER_TIERS[tier].scale }),
    target: (o) => Math.round(o.pick),
    weight: (o) => o.pick / 300,
    text: (o, target) => `${o.customer} will es persönlich: Klicke ${formatOrderCount(target)}-mal auf den Switch – ohne Zeitdruck.`,
  },
  maintenance: {
    title: 'Wartung', timed: false, metric: 'levels', chance: 1,
    available: () => hasFirstPort(),
    roll: (tier) => ({ pick: Math.round(orderPick([3, 4, 5]) * ORDER_TIERS[tier].scale) }),
    target: (o) => o.pick,
    weight: (o) => 0.5 + o.pick * 0.08,
    text: (o, target) => `${o.customer} bucht eine Wartung: Kaufe ${formatOrderCount(target)} Upgrade-Stufen (jede Stufe zählt, auch bei Mehrfachkauf).`,
  },
  bandwidth: {
    title: 'Bandbreiten-Vertrag', timed: false, metric: 'rate', chance: 0.7,
    available: () => getBitsPerSecond() > 0,
    roll: (tier) => ({ pick: orderPick({ easy: [1.15, 1.25], rare: [1.4, 1.6], epic: [2, 2.5] }[tier]) }),
    target: (o) => getBitsPerSecond() * o.pick,
    weight: (o) => 1 + (o.pick - 1) * 3,
    text: (o, target) => `${o.customer} will mehr Tempo: Steigere deine Produktion auf ${formatRate(target)} (ohne Boosts).`,
  },
};

// Belohnungsarten: chance = relative Häufigkeit, make(weight, tier) = gespeicherte Angaben
const ORDER_REWARDS = {
  // Bits: das Größere aus x Minuten Produktion und einem Anteil am Preis des nächsten Ports
  bits: { chance: 35, make: (w) => ({ minutes: Math.max(1, Math.round(w * 4 * 2) / 2), share: Math.min(2, Math.round(w * ORDER_PORT_SHARE * 100) / 100) }) },
  // XP: Anteil am aktuellen Level (episch etwa ein ganzes Level)
  xp: { chance: 25, make: (w) => ({ share: Math.min(1.5, Math.max(0.05, Math.round(w * 10) / 100)) }) },
  rubies: {
    chance: 20,
    available: () => areRubiesShown(),
    make: (w) => ({ amount: Math.max(2, Math.round(getOrderRubyScale() * ORDER_RUBY_SHARE * w)) }),
  },
  boost: { chance: 20, make: (w, tier) => ({ multiplier: ORDER_TIERS[tier].boost }) },
};

const ORDER_OUTCOMES = {
  claimed: 'Abgeholt',
  expired: 'Verpasst',
  cancelled: 'Abgebrochen',
  switch: 'Neuer Switch',
};

function getOrderRubyScale() {
  const model = getNextSwitchModel() || getSwitchModel();
  return model.orderRubyScale || model.rubyCost || 1000;
}

function createOrdersState() {
  return {
    version: ORDER_STATE_VERSION,
    unlocked: false,
    // Plätze des Bretts (ORDER_SLOT_PLAN): Angebot + nächster Wechsel (ms; 0 = sofort)
    slots: ORDER_SLOT_PLAN.map(() => ({ order: null, refreshAt: 0 })),
    active: [],   // angenommene Aufträge ('active' | 'done')
    history: [],  // letzte Ergebnisse, neueste zuerst
    levels: 0,    // gekaufte Upgrade-Stufen insgesamt (für "Wartung")
    completed: 0, // abgeholte Aufträge insgesamt
    completedByTier: { easy: 0, rare: 0, epic: 0 },
    nextId: 1,
  };
}

// Gespeichertes Auftragsbrett prüfen; Unbekanntes/Kaputtes fällt weg.
// Spielstände der ersten Version (3 Plätze): Brett startet neu, Zähler bleiben.
function loadOrdersState(saved) {
  const orders = createOrdersState();
  if (!saved || typeof saved !== 'object') return orders;
  orders.unlocked = saved.unlocked === true;
  if (isValidAmount(saved.levels)) orders.levels = Math.floor(saved.levels);
  if (isValidAmount(saved.completed)) orders.completed = Math.floor(saved.completed);
  if (Number.isInteger(saved.nextId) && saved.nextId > 0) orders.nextId = saved.nextId;
  if (saved.version !== ORDER_STATE_VERSION) return orders;

  const byTier = saved.completedByTier && typeof saved.completedByTier === 'object' ? saved.completedByTier : {};
  Object.keys(orders.completedByTier).forEach((tier) => {
    if (isValidAmount(byTier[tier])) orders.completedByTier[tier] = Math.floor(byTier[tier]);
  });
  const now = Date.now();
  const slots = Array.isArray(saved.slots) ? saved.slots : [];
  orders.slots.forEach((slot, index) => {
    const raw = slots[index];
    if (!raw || typeof raw !== 'object') return;
    // nie weiter in der Zukunft als möglich (leer: ein Takt, mit Angebot: 12 Stunden)
    const maxWait = raw.order ? ORDER_OFFER_REFRESH_MS : ORDER_SLOT_PLAN[index].minutes * 60000;
    if (isValidAmount(raw.refreshAt)) slot.refreshAt = Math.min(raw.refreshAt, now + maxWait);
    const order = sanitizeOrder(raw.order, ['offer']);
    if (order && order.tier === ORDER_SLOT_PLAN[index].tier) slot.order = order;
  });
  (Array.isArray(saved.active) ? saved.active : []).forEach((raw) => {
    const order = sanitizeOrder(raw, ['active', 'done']);
    if (order && orders.active.length < ORDER_MAX_ACTIVE) orders.active.push(order);
  });
  (Array.isArray(saved.history) ? saved.history : []).slice(0, ORDER_HISTORY_MAX).forEach((raw) => {
    if (!raw || !ORDER_KINDS[raw.kind] || !ORDER_TIERS[raw.tier] || !ORDER_OUTCOMES[raw.outcome] || !isValidAmount(raw.at)) return;
    orders.history.push({
      kind: raw.kind, tier: raw.tier, outcome: raw.outcome, at: raw.at,
      customer: typeof raw.customer === 'string' ? raw.customer.slice(0, 40) : '',
      rewards: Array.isArray(raw.rewards) ? raw.rewards.filter((t) => typeof t === 'string').slice(0, 2).map((t) => t.slice(0, 40)) : [],
    });
  });
  const ids = [...orders.slots.map((s) => s.order), ...orders.active].filter(Boolean).map((o) => o.id);
  orders.nextId = Math.max(orders.nextId, ...ids.map((id) => id + 1));
  return orders;
}

function sanitizeReward(raw, tier) {
  if (!raw || !ORDER_REWARDS[raw.type]) return null;
  const reward = { type: raw.type };
  if (raw.type === 'bits') {
    reward.minutes = Math.min(240, Math.max(1, Number(raw.minutes) || 1));
    reward.share = Math.min(2, Math.max(0.01, Number(raw.share) || ORDER_PORT_SHARE));
  }
  if (raw.type === 'xp') reward.share = Math.min(1.5, Math.max(0.01, Number(raw.share) || 0.1));
  if (raw.type === 'rubies') reward.amount = Math.min(2000, Math.max(1, Math.floor(Number(raw.amount) || 2)));
  if (raw.type === 'boost') reward.multiplier = BOOST_TYPES.orderBoost.isValid(raw.multiplier) ? raw.multiplier : ORDER_TIERS[tier].boost;
  return reward;
}

function sanitizeOrder(raw, statuses) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = ORDER_KINDS[raw.kind];
  if (!kind || !ORDER_TIERS[raw.tier] || !Number.isInteger(raw.id) || !statuses.includes(raw.status)) return null;
  const numbers = ['pick', 'weight'].concat(kind.timed ? ['limit'] : [], raw.status !== 'offer' ? ['target', 'base'] : []);
  if (!numbers.every((key) => isValidAmount(raw[key]))) return null;
  if (kind.timed && raw.status === 'active' && !isValidAmount(raw.endsAt)) return null;
  const rewards = (Array.isArray(raw.rewards) ? raw.rewards : []).slice(0, 2)
    .map((reward) => sanitizeReward(reward, raw.tier)).filter(Boolean);
  if (rewards.length === 0) return null;
  const order = {
    id: raw.id, kind: raw.kind, tier: raw.tier, status: raw.status, pick: raw.pick, weight: raw.weight,
    customer: typeof raw.customer === 'string' ? raw.customer.slice(0, 40) : orderPick(ORDER_CUSTOMERS),
    rewards,
  };
  if (kind.timed) order.limit = raw.limit;
  if (raw.status !== 'offer') { order.target = raw.target; order.base = raw.base; }
  if (kind.timed && raw.status === 'active') order.endsAt = raw.endsAt;
  return order;
}

function isOrdersUnlocked() {
  return state.orders.unlocked;
}

// Freischaltung erreicht? (V1 ab Port 3, jeder spätere Switch sofort)
function isOrdersUnlockReached() {
  return state.switchModel !== 'v1' || getPortCount() >= ORDER_UNLOCK_PORTS;
}

function getOrderMetric(metric) {
  switch (metric) {
    case 'clicks': return state.stats.clicks;
    case 'earned': return state.stats.totalEarned;
    case 'levels': return state.orders.levels;
    case 'rate': return getBitsPerSecond();
    default: return 0;
  }
}

// Ziel: beim Annehmen festgelegt – ein Angebot folgt dem aktuellen Stand
function getOrderTarget(order) {
  return order.status === 'offer' ? ORDER_KINDS[order.kind].target(order) : order.target;
}

function getOrderProgress(order) {
  if (order.status === 'done') return order.target;
  if (order.status !== 'active') return 0;
  const value = getOrderMetric(ORDER_KINDS[order.kind].metric);
  return ORDER_KINDS[order.kind].metric === 'rate' ? value : Math.max(0, value - order.base);
}

// Zufällige Auswahl nach "chance" (nur verfügbare, ohne "exclude")
function pickWeighted(entries, exclude = []) {
  let list = entries.filter(([key, info]) => (!info.available || info.available()) && !exclude.includes(key));
  if (list.length === 0) list = entries.filter(([, info]) => !info.available || info.available());
  const total = list.reduce((sum, [, info]) => sum + info.chance, 0);
  let roll = Math.random() * total;
  for (const [key, info] of list) {
    roll -= info.chance;
    if (roll < 0) return key;
  }
  return list.length ? list[list.length - 1][0] : null;
}

// Alle Aufträge auf Brett und in "Laufend"
function getAllOrders() {
  return state.orders.slots.map((slot) => slot.order).filter(Boolean).concat(state.orders.active);
}

// Neues Angebot der Kategorie würfeln (Art und Kunde möglichst nicht doppelt)
function createOrder(tier) {
  const others = getAllOrders();
  const kindId = pickWeighted(Object.entries(ORDER_KINDS), others.map((order) => order.kind));
  if (!kindId) return null;
  const kind = ORDER_KINDS[kindId];
  const customers = ORDER_CUSTOMERS.filter((name) => !others.some((order) => order.customer === name));
  const order = {
    id: state.orders.nextId++,
    kind: kindId,
    tier,
    customer: orderPick(customers.length ? customers : ORDER_CUSTOMERS),
    status: 'offer',
    ...kind.roll(tier),
  };
  order.weight = kind.weight(order) * ORDER_TIERS[tier].reward * (kind.timed ? ORDER_TIMED_BONUS : 1);
  // Belohnungen: verschiedene Arten (episch: zwei)
  order.rewards = [];
  for (let i = 0; i < ORDER_TIERS[tier].rewards; i++) {
    const type = pickWeighted(Object.entries(ORDER_REWARDS), order.rewards.map((reward) => reward.type));
    order.rewards.push({ type, ...ORDER_REWARDS[type].make(order.weight, tier) });
  }
  return order;
}

// Messung beginnt: Ziel festlegen, Ausgangswert merken, ggf. Countdown starten
function startOrder(order, now) {
  const kind = ORDER_KINDS[order.kind];
  order.target = kind.target(order);
  order.base = kind.metric === 'rate' ? 0 : getOrderMetric(kind.metric);
  order.status = 'active';
  if (kind.timed) order.endsAt = now + order.limit * 1000;
}

// Maßstab für Bits-Belohnungen: Preis des nächsten Ports (alle Ports belegt:
// nächste Stufe Port-Geschwindigkeit) – so bringt eine Belohnung immer spürbar etwas
function getOrderPortPrice() {
  const port = UPGRADES.find((upgrade) => upgrade.id === 'extraPort');
  const target = isMaxed(port) ? UPGRADES.find((upgrade) => upgrade.id === 'portSpeed') : port;
  const price = getCostAtLevel(target, state.owned[target.id] || 0);
  return Number.isFinite(price) ? price : 0;
}

// Wert einer Belohnung jetzt (Bits und XP wachsen mit dem Spielstand mit)
function getOrderRewardValue(reward) {
  switch (reward.type) {
    case 'bits': {
      // Produktion, bei teurem nächsten Port mehr (höchstens das Dreifache)
      const byRate = getOrderRate() * reward.minutes * 60;
      return Math.max(byRate, Math.min(getOrderPortPrice() * reward.share, byRate * ORDER_PORT_CAP));
    }
    case 'xp': return getLevelInfo().needed * reward.share;
    case 'rubies': return reward.amount;
    case 'boost': return reward.multiplier;
    default: return 0;
  }
}

const ORDER_RUBY_SVG = '<svg class="order-reward-icon is-ruby" viewBox="0 0 24 24" aria-hidden="true"><path class="ruby-facet-a" d="M7 3h10l5 6-10 12L2 9z"/><path class="ruby-facet-b" d="M2 9h20L12 21z"/><path class="ruby-facet-c" d="M7 3l2 6h6l2-6M9 9l3 12 3-12"/></svg>';

// { main, sub } für die Belohnungs-Anzeige
function getOrderRewardText(reward) {
  const value = getOrderRewardValue(reward);
  switch (reward.type) {
    case 'bits': {
      // Untertitel: woran sich der Wert gerade bemisst
      const byPort = value > getOrderRate() * reward.minutes * 60 + 1e-9;
      return {
        main: `+${formatBits(value)}`,
        sub: byPort ? `≈ ${Math.round((value / getOrderPortPrice()) * 100)} % eines Ports` : `${formatOrderNumber(reward.minutes)} Min. Produktion`,
      };
    }
    case 'xp': return { main: `+${formatXp(value)} XP`, sub: `${Math.round(reward.share * 100)} % eines Levels` };
    case 'rubies': return { main: `+${formatRubies(value)}`, sub: 'für deinen nächsten Switch' };
    case 'boost': return { main: `${value}x Produktion`, sub: `Boost · ${BOOST_TYPES.orderBoost.duration / 60} Min.` };
    default: return { main: '', sub: '' };
  }
}

function getOrderRewardIcon(type) {
  if (type === 'rubies') return ORDER_RUBY_SVG;
  const paths = {
    bits: '<path d="M7 5.5v13M4.8 7.2 7 5.5M14.5 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z"/>',
    xp: '<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z"/>',
    boost: '<path d="M12 20.5V5M6.5 10.5 12 5l5.5 5.5"/><path d="M6.5 16 12 10.5l5.5 5.5"/>',
  };
  return `<svg class="order-reward-icon" data-type="${type}" viewBox="0 0 24 24" aria-hidden="true">${paths[type] || ''}</svg>`;
}

// Belohnung gutschreiben; gibt den Text für die Einblendung zurück
function grantOrderReward(reward) {
  const value = getOrderRewardValue(reward);
  const text = getOrderRewardText(reward).main;
  switch (reward.type) {
    case 'bits':
      // ein Geschenk: zählt nicht als verdient (keine XP, keine Meilensteine)
      state.bits += value;
      noteBitsGain(value);
      break;
    case 'xp':
      gainXp(value); // Level-Aufstieg und dessen Rubys folgen über updateLevelDisplay
      break;
    case 'rubies':
      state.rubies += value;
      celebrateRubies(value);
      break;
    case 'boost':
      activateBoost('orderBoost', value);
      break;
    default:
      break;
  }
  return text;
}

// Zahl ohne Einheit: "1.250", "6,5"
function formatOrderNumber(value) {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

function formatOrderCount(value) {
  return Math.round(value).toLocaleString('de-DE');
}

// Zeitlimit als Text: "45 Sekunden", "1 Minute", "1:30 Minuten"
function formatOrderTime(seconds) {
  if (seconds < 60) return `${seconds} Sekunden`;
  if (seconds % 60 === 0) return `${seconds / 60} ${seconds === 60 ? 'Minute' : 'Minuten'}`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} Minuten`;
}

// Countdown "1:05"
function formatOrderClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// "gerade eben", "vor 5 Min.", "vor 2 Std."
function formatOrderAgo(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  return `vor ${Math.floor(hours / 24)} ${Math.floor(hours / 24) === 1 ? 'Tag' : 'Tagen'}`;
}

// Fortschritt als Text je nach Messgröße
function formatOrderAmount(metric, value) {
  switch (metric) {
    case 'earned': return formatBits(value);
    case 'rate': return formatRate(value);
    default: return formatOrderCount(Math.floor(value));
  }
}

const ORDER_UNITS = { clicks: 'Klicks', levels: 'Stufen' };

/* --- Spieltakt --- */
const dockOrdersEl = document.getElementById('dock-orders');
const ordersBadgeEl = document.getElementById('orders-badge');
const ordersWindowEl = document.getElementById('orders-window');
const ordersBoardEl = document.getElementById('orders-board');
const ordersRunningEl = document.getElementById('orders-running');
const ordersStatsEl = document.getElementById('orders-stats');
const ordersHistoryEl = document.getElementById('orders-history');
const ordersRunningCountEl = document.getElementById('orders-running-count');
const ordersRunningSectionEl = document.getElementById('orders-running-section');
const ordersClaimDotEl = document.getElementById('orders-claim-dot');
const ordersAcceptAllEl = document.getElementById('orders-accept-all');
const ordersClaimAllEl = document.getElementById('orders-claim-all');
const orderView = {
  slotKeys: [], slotRows: [],   // Brett
  runningKey: null, runningRows: new Map(), // Laufend: id -> Karte
  historyKey: null, historyTimes: [],
  expandedId: null,             // ausgeklappter Auftrag auf dem Brett
  text: {},
};

function addOrderHistory(order, outcome, rewards = []) {
  state.orders.history.unshift({
    kind: order.kind, tier: order.tier, customer: order.customer, outcome, at: Date.now(), rewards,
  });
  state.orders.history.length = Math.min(state.orders.history.length, ORDER_HISTORY_MAX);
}

function updateOrders(now = Date.now()) {
  const orders = state.orders;
  let changed = false;
  if (!orders.unlocked && !introRunning && isOrdersUnlockReached()) {
    orders.unlocked = true;
    changed = true;
  }
  // Leere Garage (V3 verkauft): keine Aufträge, bis wieder ein Switch läuft
  const ordersShown = orders.unlocked && !isSwitchGone();
  if (dockOrdersEl.hidden === ordersShown) {
    dockOrdersEl.hidden = !ordersShown;
    if (!ordersShown && openDockWindow === 'orders') setDockWindow(null);
    if (ordersShown && uiReady && !reduceMotion.matches) {
      dockOrdersEl.animate(
        [{ opacity: 0, transform: 'translateX(10px) scale(0.8)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }

  if (ordersShown && !introRunning) {
    // Brett: Ein leerer Platz (nach dem Annehmen) bekommt nach seiner Wartezeit
    // einen neuen Auftrag (oben 3 Min. … unten 15 Min.). Ein liegender Auftrag
    // verfällt nicht, wird aber nach 12 Stunden ausgetauscht – auch wenn das
    // Spiel so lange zu war (Zeitstempel).
    orders.slots.forEach((slot, index) => {
      if (now < slot.refreshAt) return;
      const order = createOrder(ORDER_SLOT_PLAN[index].tier);
      if (!order) return;
      if (slot.order && orderView.expandedId === slot.order.id) orderView.expandedId = null;
      slot.order = order;
      slot.refreshAt = now + ORDER_OFFER_REFRESH_MS;
      changed = true;
    });
    // Laufend: Ziel erreicht oder Zeit abgelaufen?
    orders.active = orders.active.filter((order) => {
      if (order.status !== 'active') return true;
      if (getOrderProgress(order) >= order.target) {
        order.status = 'done';
        delete order.endsAt;
        changed = true;
        return true;
      }
      if (order.endsAt !== undefined && now >= order.endsAt) {
        addOrderHistory(order, 'expired');
        changed = true;
        return false;
      }
      return true;
    });
  }

  if (changed) saveGame();
  renderOrders(now);
}

/* --- Aktionen --- */
// Auftrag eines Platzes übernehmen (ohne Speichern/Anzeige); true = angenommen
function takeOrder(slotIndex, now) {
  const slot = state.orders.slots[slotIndex];
  if (!slot || !slot.order || state.orders.active.length >= ORDER_MAX_ACTIVE) return false;
  const order = slot.order;
  startOrder(order, now);
  state.orders.active.push(order);
  slot.order = null;
  // Wartezeit des Platzes, bis der nächste Auftrag erscheint
  slot.refreshAt = now + ORDER_SLOT_PLAN[slotIndex].minutes * 60000;
  if (orderView.expandedId === order.id) orderView.expandedId = null;
  return true;
}

function acceptOrder(slotIndex, sourceEl) {
  if (!takeOrder(slotIndex, Date.now())) return;
  if (sourceEl) showOrderPop(sourceEl, 'Angenommen ✓');
  saveGame();
  updateOrders();
}

// "Alle annehmen": von oben nach unten, bis 5 Aufträge laufen
function acceptAllOrders(sourceEl) {
  const now = Date.now();
  let count = 0;
  state.orders.slots.forEach((slot, index) => {
    if (takeOrder(index, now)) count += 1;
  });
  if (count === 0) return;
  if (sourceEl) showOrderPop(sourceEl, `${count} angenommen ✓`);
  saveGame();
  updateOrders();
}

// "Alle abholen": jede erledigte Belohnung gutschreiben
function claimAllOrders(sourceEl) {
  const done = state.orders.active.filter((order) => order.status === 'done');
  if (done.length === 0) return;
  const texts = [];
  done.forEach((order) => {
    const rewards = order.rewards.map(grantOrderReward);
    texts.push(...rewards);
    state.orders.completed += 1;
    state.orders.completedByTier[order.tier] += 1;
    addOrderHistory(order, 'claimed', rewards);
  });
  state.orders.active = state.orders.active.filter((order) => order.status !== 'done');
  playSound('reward');
  if (sourceEl) showOrderPop(sourceEl, `${done.length} abgeholt ✓`);
  updateUI();
  saveGame();
  updateOrders();
}

function cancelOrder(id) {
  const order = state.orders.active.find((o) => o.id === id);
  if (!order || order.status === 'done') return;
  state.orders.active = state.orders.active.filter((o) => o !== order);
  addOrderHistory(order, 'cancelled');
  saveGame();
  updateOrders();
}

function claimOrder(id, sourceEl) {
  const order = state.orders.active.find((o) => o.id === id);
  if (!order || order.status !== 'done') return;
  const texts = order.rewards.map(grantOrderReward);
  state.orders.active = state.orders.active.filter((o) => o !== order);
  state.orders.completed += 1;
  state.orders.completedByTier[order.tier] += 1;
  addOrderHistory(order, 'claimed', texts);
  playSound('reward');
  if (sourceEl) showOrderPop(sourceEl, texts.join('  ·  '));
  updateUI();
  saveGame();
  updateOrders();
}

// Neuer Switch: Brett nach kurzer Pause neu füllen (Ziele passen nicht mehr);
// laufende Bandbreiten-Verträge sind am neuen Switch nicht mehr erfüllbar
function clearOrdersForNewSwitch() {
  const now = Date.now();
  state.orders.slots.forEach((slot) => {
    slot.order = null;
    slot.refreshAt = now + ORDER_SWITCH_DELAY_MS;
  });
  state.orders.active = state.orders.active.filter((order) => {
    if (order.status === 'done' || ORDER_KINDS[order.kind].metric !== 'rate') return true;
    addOrderHistory(order, 'switch');
    return false;
  });
  orderView.expandedId = null;
}

// Text steigt über dem Knopf auf ("Angenommen ✓", "+1,2 MBit")
function showOrderPop(sourceEl, text) {
  const rect = sourceEl.getBoundingClientRect();
  const pop = document.createElement('div');
  pop.className = 'order-pop';
  pop.textContent = text;
  pop.style.left = `${rect.left + rect.width / 2}px`;
  pop.style.top = `${rect.top}px`;
  document.body.appendChild(pop);
  if (reduceMotion.matches || typeof pop.animate !== 'function') {
    setTimeout(() => pop.remove(), 900);
    return;
  }
  pop.animate(
    [
      { opacity: 0, transform: 'translate(-50%, 0) scale(0.8)' },
      { opacity: 1, transform: 'translate(-50%, -18px) scale(1.08)', offset: 0.2 },
      { opacity: 0, transform: 'translate(-50%, -64px) scale(1)' },
    ],
    { duration: 1300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  ).finished.then(() => pop.remove(), () => pop.remove());
}

/* --- Register (wie im Upgrade-Fenster: gleitender Kasten) --- */
const orderTabEls = [...ordersWindowEl.querySelectorAll('.shop-tab')];
let activeOrderTab = 'board';
const orderTabGliderEl = document.createElement('span');
orderTabGliderEl.className = 'shop-tab-glider no-anim';
orderTabGliderEl.setAttribute('aria-hidden', 'true');

function placeOrderTabGlider(animate = true) {
  const button = orderTabEls.find((el) => el.dataset.otab === activeOrderTab);
  if (!button || !orderTabGliderEl.isConnected || button.offsetWidth === 0) return;
  const instant = !animate || !uiReady || reduceMotion.matches;
  orderTabGliderEl.classList.toggle('no-anim', instant);
  if (instant) void orderTabGliderEl.offsetWidth;
  orderTabGliderEl.dataset.tab = `orders-${activeOrderTab}`;
  orderTabGliderEl.style.transform = `translate(${button.offsetLeft}px, ${button.offsetTop}px)`;
  orderTabGliderEl.style.width = `${button.offsetWidth}px`;
  orderTabGliderEl.style.height = `${button.offsetHeight}px`;
}

function setOrderTab(tab, focus = false) {
  if (tab === activeOrderTab) return;
  activeOrderTab = tab;
  orderTabEls.forEach((button) => {
    const active = button.dataset.otab === tab;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
    document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) button.focus();
  });
  ordersWindowEl.scrollTop = 0;
  placeOrderTabGlider();
  renderOrders();
  staggerOrderPanel(tab);
}

// Inhalt von oben nach unten einblenden (wie die Register der Upgrades);
// withTabs: auch die Reiter-Leiste – beim Öffnen über die Knopfleiste
let orderTabItemAnims = [];
function staggerOrderPanel(tab, withTabs = false) {
  orderTabItemAnims.forEach((animation) => animation.cancel());
  orderTabItemAnims = [];
  if (!uiReady || reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  const panel = document.getElementById(`opanel-${tab}`);
  const view = ordersWindowEl.getBoundingClientRect();
  const els = [...panel.querySelectorAll('.orders-hero, .orders-section-head, .orders-board > *, .orders-stats > *, .cosmetic-heading, .orders-history > *')];
  if (withTabs) els.unshift(ordersWindowEl.querySelector('.orders-tabs'));
  orderTabItemAnims = els
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom)
    .sort((a, b) => (Math.round(a.rect.top) - Math.round(b.rect.top)) || (a.rect.left - b.rect.left))
    .map(({ el }, i) => el.animate(
      [{ opacity: 0, translate: '0px 10px' }, {}],
      {
        duration: 280,
        delay: 20 + Math.min(i * SHOP_TAB_STAGGER_MS, SHOP_TAB_STAGGER_MAX),
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    ));
}

/* --- Anzeige: Bausteine --- */
function orderTierChip(tier) {
  return `<span class="order-tier" data-tier="${tier}">${ORDER_TIERS[tier].name}</span>`;
}

function orderIconHtml(kindId) {
  return `<span class="order-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${ORDER_ICONS[kindId] || ''}</svg></span>`;
}

function orderRewardsHtml(order) {
  return order.rewards.map((reward) => `
    <span class="order-reward" data-type="${reward.type}">
      ${getOrderRewardIcon(reward.type)}
      <span class="order-reward-text"><b class="order-reward-main"></b><small class="order-reward-sub"></small></span>
    </span>`).join('');
}

function setOrderText(refs, key, el, text) {
  if (!el || refs.shown[key] === text) return;
  refs.shown[key] = text;
  el.textContent = text;
}

function updateOrderRewards(refs, order) {
  order.rewards.forEach((reward, i) => {
    const text = getOrderRewardText(reward);
    setOrderText(refs, `rm${i}`, refs.rewardMain[i], text.main);
    setOrderText(refs, `rs${i}`, refs.rewardSub[i], text.sub);
  });
}

/* --- Brett --- */
function buildOrderSlotRow(slot, index) {
  const plan = ORDER_SLOT_PLAN[index];
  const row = document.createElement('article');
  row.className = 'order-card order-slot';
  row.dataset.tier = plan.tier;
  const refs = { row, shown: {} };
  const order = slot.order;
  if (!order) {
    row.classList.add('is-empty');
    row.innerHTML = `
      <div class="order-empty">
        ${orderTierChip(plan.tier)}
        <span class="order-empty-text">Neuer Auftrag in <b class="order-refresh">0:00</b></span>
      </div>`;
    refs.refresh = row.querySelector('.order-refresh');
    return refs;
  }
  const kind = ORDER_KINDS[order.kind];
  row.dataset.kind = order.kind;
  row.dataset.id = String(order.id);
  row.classList.toggle('is-timed', kind.timed);
  const detailsId = `order-details-${order.id}`;
  row.innerHTML = `
    <button class="order-toggle" type="button" aria-expanded="false" aria-controls="${detailsId}" data-order-action="toggle" data-id="${order.id}">
      ${orderIconHtml(order.kind)}
      <span class="order-titles">
        <span class="order-title-row">${orderTierChip(order.tier)}<span class="order-title"></span></span>
        <span class="order-customer"></span>
      </span>
      <span class="order-side">
        <span class="order-mini-rewards">${order.rewards.map((r) => getOrderRewardIcon(r.type)).join('')}</span>
      </span>
      <svg class="order-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>
    </button>
    <div class="order-details" id="${detailsId}">
      <div class="order-details-inner">
        <p class="order-text"></p>
        <p class="order-limit"></p>
        <div class="order-rewards">${orderRewardsHtml(order)}</div>
        <div class="order-accept-row">
          <span class="order-accept-note"></span>
          <button class="btn btn-primary order-action" type="button" data-order-action="accept" data-slot="${index}">Annehmen</button>
        </div>
      </div>
    </div>`;
  row.querySelector('.order-title').textContent = kind.title;
  row.querySelector('.order-customer').textContent = order.customer;
  row.querySelector('.order-limit').textContent = kind.timed
    ? `⏱ Zeitlimit: ${formatOrderTime(order.limit)} ab dem Annehmen`
    : 'Ohne Zeitlimit – zählt ab dem Annehmen';
  Object.assign(refs, {
    toggle: row.querySelector('.order-toggle'),
    details: row.querySelector('.order-details'),
    text: row.querySelector('.order-text'),
    accept: row.querySelector('[data-order-action="accept"]'),
    note: row.querySelector('.order-accept-note'),
    rewardMain: [...row.querySelectorAll('.order-reward-main')],
    rewardSub: [...row.querySelectorAll('.order-reward-sub')],
  });
  return refs;
}

function updateOrderSlotRow(refs, slot, now) {
  const order = slot.order;
  // leerer Platz: Countdown bis zum neuen Auftrag (der 12-Std.-Austausch bleibt unsichtbar)
  if (!order) {
    setOrderText(refs, 'refresh', refs.refresh, formatOrderClock(slot.refreshAt - now));
    return;
  }
  const expanded = orderView.expandedId === order.id;
  if (refs.shown.expanded !== expanded) {
    refs.shown.expanded = expanded;
    refs.row.classList.toggle('is-expanded', expanded);
    refs.toggle.setAttribute('aria-expanded', String(expanded));
    refs.details.inert = !expanded;
  }
  if (!expanded && refs.shown.text !== undefined) return; // eingeklappt: Details ruhen
  setOrderText(refs, 'text', refs.text, ORDER_KINDS[order.kind].text(order, getOrderTarget(order)));
  updateOrderRewards(refs, order);
  const full = state.orders.active.length >= ORDER_MAX_ACTIVE;
  if (refs.accept.disabled !== full) refs.accept.disabled = full;
  setOrderText(refs, 'note', refs.note, full ? `Du hast schon ${ORDER_MAX_ACTIVE} laufende Aufträge.` : '');
}

/* --- Laufend --- */
function buildOrderRunningRow(order) {
  const kind = ORDER_KINDS[order.kind];
  const row = document.createElement('article');
  row.className = 'order-card order-running';
  row.dataset.tier = order.tier;
  row.dataset.status = order.status;
  row.classList.toggle('is-timed', kind.timed);
  row.innerHTML = `
    <header class="order-head">
      ${orderIconHtml(order.kind)}
      <div class="order-titles">
        <span class="order-title-row">${orderTierChip(order.tier)}<span class="order-title"></span></span>
        <span class="order-customer"></span>
      </div>
      <span class="order-tag"></span>
      ${order.status !== 'done' ? `<button class="order-cancel" type="button" data-order-action="cancel" data-id="${order.id}" title="Auftrag abbrechen" aria-label="Auftrag abbrechen">&times;</button>` : ''}
    </header>
    <p class="order-text"></p>
    <div class="order-progress">
      <div class="order-track"><span class="order-fill"></span></div>
      <span class="order-count"></span>
    </div>
    <footer class="order-foot">
      <div class="order-rewards">${orderRewardsHtml(order)}</div>
      ${order.status === 'done' ? `<button class="btn btn-primary order-action order-claim" type="button" data-order-action="claim" data-id="${order.id}">Abholen</button>` : ''}
    </footer>`;
  row.querySelector('.order-title').textContent = kind.title;
  row.querySelector('.order-customer').textContent = order.customer;
  return {
    row,
    shown: {},
    tag: row.querySelector('.order-tag'),
    text: row.querySelector('.order-text'),
    fill: row.querySelector('.order-fill'),
    count: row.querySelector('.order-count'),
    rewardMain: [...row.querySelectorAll('.order-reward-main')],
    rewardSub: [...row.querySelectorAll('.order-reward-sub')],
  };
}

function updateOrderRunningRow(refs, order, now) {
  const kind = ORDER_KINDS[order.kind];
  setOrderText(refs, 'text', refs.text, kind.text(order, order.target));
  let tag;
  if (order.status === 'done') tag = 'Erledigt ✓';
  else if (kind.timed) tag = `⏱ ${formatOrderClock(order.endsAt - now)}`;
  else tag = 'Ohne Zeitlimit';
  setOrderText(refs, 'tag', refs.tag, tag);
  const urgent = order.status === 'active' && kind.timed && order.endsAt - now <= 10000;
  if (refs.shown.urgent !== urgent) {
    refs.shown.urgent = urgent;
    refs.tag.classList.toggle('is-urgent', urgent);
  }
  const progress = getOrderProgress(order);
  const fraction = order.target > 0 ? Math.min(1, progress / order.target) : 0;
  const percent = Math.floor(fraction * 1000) / 10;
  if (refs.shown.percent !== percent) {
    refs.shown.percent = percent;
    refs.fill.style.transform = `scaleX(${fraction})`;
  }
  const unit = ORDER_UNITS[kind.metric] ? ` ${ORDER_UNITS[kind.metric]}` : '';
  setOrderText(refs, 'count', refs.count,
    `${formatOrderAmount(kind.metric, Math.min(progress, order.target))} / ${formatOrderAmount(kind.metric, order.target)}${unit}`);
  updateOrderRewards(refs, order);
}

/* --- Verlauf --- */
function renderOrderHistory(now) {
  const orders = state.orders;
  const key = `${orders.history.length}:${orders.history[0] ? orders.history[0].at : 0}:${orders.completed}`;
  if (orderView.historyKey !== key) {
    orderView.historyKey = key;
    ordersStatsEl.innerHTML = Object.entries(ORDER_TIERS).map(([tier, info]) => `
      <div class="orders-stat" data-tier="${tier}">
        <b>${orders.completedByTier[tier].toLocaleString('de-DE')}</b>
        <span>${info.name}</span>
      </div>`).join('') + `
      <div class="orders-stat is-total"><b>${orders.completed.toLocaleString('de-DE')}</b><span>Gesamt</span></div>`;
    ordersHistoryEl.replaceChildren();
    orderView.historyTimes = [];
    if (orders.history.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'orders-history-empty';
      empty.textContent = 'Noch keine Aufträge abgeschlossen.';
      ordersHistoryEl.appendChild(empty);
    }
    orders.history.forEach((entry) => {
      const li = document.createElement('li');
      li.className = 'orders-history-item';
      li.dataset.tier = entry.tier;
      li.dataset.outcome = entry.outcome;
      li.innerHTML = `
        ${orderIconHtml(entry.kind)}
        <div class="order-titles">
          <span class="order-title-row">${orderTierChip(entry.tier)}<span class="order-title"></span></span>
          <span class="order-customer"></span>
        </div>
        <div class="orders-history-side">
          <span class="orders-outcome"></span>
          <span class="orders-history-reward"></span>
        </div>`;
      li.querySelector('.order-title').textContent = ORDER_KINDS[entry.kind].title;
      const time = li.querySelector('.order-customer');
      li.querySelector('.orders-outcome').textContent = ORDER_OUTCOMES[entry.outcome] + (entry.outcome === 'claimed' ? ' ✓' : '');
      li.querySelector('.orders-history-reward').textContent = entry.rewards.join(' · ');
      orderView.historyTimes.push({ el: time, entry, text: '' });
      ordersHistoryEl.appendChild(li);
    });
  }
  orderView.historyTimes.forEach((item) => {
    const text = `${item.entry.customer} · ${formatOrderAgo(now - item.entry.at)}`;
    if (item.text !== text) {
      item.text = text;
      item.el.textContent = text;
    }
  });
}

/* --- Gesamtanzeige (jeder Spieltakt) --- */
function animateOrderRowIn(row) {
  if (!uiReady || reduceMotion.matches || typeof row.animate !== 'function') return;
  row.animate(
    [{ opacity: 0, transform: 'translateY(8px) scale(0.98)' }, { opacity: 1, transform: 'none' }],
    { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );
}

function renderOrders(now = Date.now()) {
  const orders = state.orders;
  const claimable = orders.active.some((order) => order.status === 'done');
  if (ordersBadgeEl.hidden === claimable) ordersBadgeEl.hidden = !claimable;
  if (ordersClaimDotEl.hidden === claimable) ordersClaimDotEl.hidden = !claimable;
  if (ordersWindowEl.hidden) return; // geschlossen: nur der Punkt am Knopf

  // Abschnitt "Laufend" nur, wenn etwas läuft; Anzahl "2 / 5"
  const countText = `${orders.active.length} / ${ORDER_MAX_ACTIVE}`;
  if (orderView.text.count !== countText) {
    orderView.text.count = countText;
    ordersRunningCountEl.textContent = countText;
    ordersRunningSectionEl.hidden = orders.active.length === 0;
  }

  // "Alle annehmen" / "Alle abholen": nur bei mehreren Aufträgen
  const offers = orders.slots.filter((slot) => slot.order).length;
  const canTake = Math.min(offers, ORDER_MAX_ACTIVE - orders.active.length);
  const doneCount = orders.active.filter((order) => order.status === 'done').length;
  const acceptText = offers < 2 ? '' : canTake > 0 ? `Alle annehmen (${canTake})` : `Schon ${ORDER_MAX_ACTIVE} laufend`;
  const claimText = doneCount < 2 ? '' : `Alle abholen (${doneCount})`;
  if (orderView.text.acceptAll !== acceptText) {
    orderView.text.acceptAll = acceptText;
    ordersAcceptAllEl.textContent = acceptText;
    ordersAcceptAllEl.hidden = acceptText === '';
    ordersAcceptAllEl.disabled = canTake === 0;
  }
  if (orderView.text.claimAll !== claimText) {
    orderView.text.claimAll = claimText;
    ordersClaimAllEl.textContent = claimText;
    ordersClaimAllEl.hidden = claimText === '';
  }

  // Brett: nur geänderte Plätze neu bauen
  orders.slots.forEach((slot, index) => {
    const key = slot.order ? `o${slot.order.id}` : 'empty';
    if (orderView.slotKeys[index] !== key) {
      const isNew = orderView.slotKeys[index] !== undefined;
      const refs = buildOrderSlotRow(slot, index);
      const old = orderView.slotRows[index];
      if (old) old.row.replaceWith(refs.row);
      else ordersBoardEl.appendChild(refs.row);
      orderView.slotRows[index] = refs;
      orderView.slotKeys[index] = key;
      if (isNew) animateOrderRowIn(refs.row);
    }
    updateOrderSlotRow(orderView.slotRows[index], slot, now);
  });

  // Laufend: Karten je Auftrag (Status-Wechsel baut die Karte neu)
  const runningKey = orders.active.map((order) => `${order.id}:${order.status}`).join('|');
  if (orderView.runningKey !== runningKey) {
    const firstBuild = orderView.runningKey === null;
    orderView.runningKey = runningKey;
    const previous = orderView.runningRows;
    orderView.runningRows = new Map();
    const fragment = document.createDocumentFragment();
    orders.active.forEach((order) => {
      const old = previous.get(order.id);
      const refs = old && old.status === order.status ? old : buildOrderRunningRow(order);
      refs.status = order.status;
      orderView.runningRows.set(order.id, refs);
      fragment.appendChild(refs.row);
      if (!old && !firstBuild) animateOrderRowIn(refs.row);
    });
    ordersRunningEl.replaceChildren(fragment);
  }
  orders.active.forEach((order) => updateOrderRunningRow(orderView.runningRows.get(order.id), order, now));

  if (activeOrderTab === 'history') renderOrderHistory(now);
}

// Klicks im Fenster: Ausklappen, Annehmen, Abholen, Abbrechen (mit Nachfrage)
function onOrdersClick(event) {
  const button = event.target.closest('[data-order-action]');
  if (!button || !ordersWindowEl.contains(button)) return;
  const id = Number(button.dataset.id);
  switch (button.dataset.orderAction) {
    case 'toggle':
      orderView.expandedId = orderView.expandedId === id ? null : id;
      renderOrders();
      break;
    case 'accept':
      acceptOrder(Number(button.dataset.slot), button);
      break;
    case 'accept-all':
      acceptAllOrders(button);
      break;
    case 'claim-all':
      claimAllOrders(button);
      break;
    case 'claim':
      claimOrder(id, button);
      break;
    case 'cancel':
      if (button.dataset.armed) {
        cancelOrder(id);
      } else {
        button.dataset.armed = 'true';
        button.textContent = 'Abbrechen?';
        button.classList.add('is-armed');
        clearTimeout(button.armTimer);
        button.armTimer = setTimeout(() => {
          delete button.dataset.armed;
          button.innerHTML = '&times;';
          button.classList.remove('is-armed');
        }, 3000);
      }
      break;
    default:
      break;
  }
}

function initOrders() {
  ordersWindowEl.addEventListener('click', onOrdersClick);
  orderTabEls.forEach((button) => {
    button.addEventListener('click', () => setOrderTab(button.dataset.otab));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const i = orderTabEls.indexOf(button);
      const next = orderTabEls[(i + (event.key === 'ArrowRight' ? 1 : -1) + orderTabEls.length) % orderTabEls.length];
      setOrderTab(next.dataset.otab, true);
    });
  });
  const bar = ordersWindowEl.querySelector('.shop-tabs');
  bar.prepend(orderTabGliderEl);
  if (typeof ResizeObserver === 'function') {
    // auch beim Öffnen des Fensters (vorher ohne Größe)
    const observer = new ResizeObserver(() => placeOrderTabGlider(false));
    observer.observe(bar);
  }

  // Admin Panel: Aufträge zum Testen
  document.getElementById('admin-orders-new').addEventListener('click', () => {
    state.orders.unlocked = true;
    state.orders.slots.forEach((slot) => { slot.refreshAt = 0; }); // alle Plätze sofort neu besetzen
    updateOrders();
    saveGame();
  });
  document.getElementById('admin-orders-finish').addEventListener('click', () => {
    state.orders.active.forEach((order) => {
      order.status = 'done';
      delete order.endsAt;
    });
    saveGame();
    updateOrders();
  });
  updateOrders();
}

/* ---------- Basis: V3 verkaufen, Garage beziehen (Kapitel 2) ----------
 * Story: Der voll ausgebaute SculptNet V3 (24 Ports + 4 SFP) wird verkauft,
 * um sich die erste eigene Basis zu leisten – eine alte Garage.
 *  - Knopf "Basis" (Aktionsmenü) erscheint, sobald der V3 voll ausgebaut ist.
 *    Das Fenster (an der Stelle der Upgrade-Spalte) zeigt erst das Angebot
 *    mit Sicherheitsabfrage, nach dem Einzug Details zur Garage.
 *  - Verkauf (sellV3ForGarage): Erlös = Preis der Garage (GARAGE_PRICE), das
 *    Ruby-Guthaben bleibt also gleich. Bleiben: Rubys, Level, Gadgets,
 *    Cosmetics. Weg: der V3 mit allen Upgrades und alle Bits (Neuanfang).
 *  - Danach: Kapitel 2 (state.chapter = 2, state.garage). Der Spielbereich
 *    wird zur Garage (#garage, body.no-switch), Farbwelt "garage". Bis ein
 *    Rack-Switch läuft (Phase 3) gibt es keinen Switch: keine Klicks, keine
 *    Produktion, keine Aufträge (isSwitchGone).
 *  - Dazwischen läuft der Umzugsfilm (umzug.js). Danach "Home sweet Home".
 */
const GARAGE_PRICE = 20000; // Rubys – genau der Verkaufserlös des voll ausgebauten V3
const garageMove = { running: false };

const dockBaseEl = document.getElementById('dock-base');
const baseWindowEl = document.getElementById('base-window');
const baseBodyEl = document.getElementById('base-body');
const garageEl = document.getElementById('garage');
const baseView = { mode: null, confirm: false, jungleConfirm: false }; // jungleConfirm: Deal mit Bytero (baron.js)

// Ist der V3 voll ausgebaut? (alle 24 Ports + alle 4 SFP-Module)
function isV3Complete() {
  return state.switchModel === 'v3' && !isSwitchGone() && areAllPortsFilled()
    && getSfpCount() >= (SWITCH_MODELS.v3.sfpSlots || 0);
}

function isBaseUnlocked() {
  return isChapter2() || isV3Complete();
}

// Verkauf: Spielwerte sofort und genau einmal, danach die Animation
function sellV3ForGarage() {
  if (!isV3Complete() || switchSwapRunning || garageMove.running || introRunning) return false;
  syncRubies();
  const shot = prepareMoveFilm(); // Switch und Zahlen festhalten, solange es sie gibt
  // Verkaufserlös und Preis der Garage heben sich auf (Rubys = Dollar)
  state.rubies += GARAGE_PRICE;
  state.rubies -= GARAGE_PRICE;
  // Neuanfang: alle Bits und alle Upgrades des V3 sind weg
  state.bits = 0;
  UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = 0; });
  state.unlocked = {};
  state.switchEarnedBase = state.stats.totalEarned;
  clearOrdersForNewSwitch();
  baseView.confirm = false;
  garageMove.running = true;
  startChapter2();
  saveGame();
  if (openDockWindow) setDockWindow(null);
  playGarageMove(shot, () => {
    garageMove.running = false;
    updateUI();
    updateAchievements(); // jetzt "Home sweet Home"
  });
  updateUI();
  return true;
}

// Umzugsfilm (umzug.js); das Spiel wechselt dahinter zur Garage
function playGarageMove(shot, done) {
  playMoveFilm(shot, {
    onCovered() {
      applySwitchTheme(true); // Farbwelt Garage, body.no-switch: Garage statt Switch
      updateBase();
    },
    done,
  });
}

// Admin: V3 sofort voll ausbauen (zum Testen des Verkaufs)
function adminMaxOutV3() {
  state.switchModel = 'v3';
  state.owned.firstPort = 1;
  state.owned.extraPort = getUpgradeStat(UPGRADES.find((u) => u.id === 'extraPort'), 'maxLevel');
  state.owned.sfp = SWITCH_MODELS.v3.sfpSlots;
  applySwitchModel();
  syncRubies();
  saveGame();
  updateUI();
  updateBase();
}

function formatGarageDate(ms) {
  return new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
}

const BASE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5"/><path d="M5 9.5V20h14V9.5"/><path d="M8 20v-6.5h8V20M8 16h8"/></svg>';

const CELLAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h5v4.5h4.5V14H17v4.5h4"/><path d="M16 3.5v6M13.2 7l2.8 2.8L18.8 7"/></svg>';

// Nächster Schritt an diesem Standort (Fenster "Basis")
function getBaseNextStep() {
  if (!state.rack) {
    return { title: 'Ein eigenes Server-Rack', text: `Das Server-Rack mit ${RACK_PRODUCT.he} Höheneinheiten gibt es jetzt im Shop (${formatRubies(RACK_PRICE)}). Stell es auf den markierten Platz.` };
  }
  if (state.rack.main === null) {
    return { title: 'Dein erster Rack-Switch', text: `Kauf im Shop den SculptNet Racky V1 (${formatRubies(getItemPrice(SWITCH_MODELS.racky1))}) und schieb ihn ins Rack – er bringt Startkapital mit.` };
  }
  if (!state.rack.patch) {
    return { title: 'Hol dir Kunden', text: `Mit dem Patchpanel (${formatRubies(PANEL_PRICE)}, im Shop unter „Racks“) schließt du Kunden an. Sie zahlen jede Minute Rubys – damit werden weitere Rackys erst erschwinglich.` };
  }
  if (!getConnectedCustomers().length && !getBestRackPorts()) {
    return { title: 'Kauf deinen ersten Port', text: 'Klick im Rack auf deinen Racky und kauf dort einen Port. Erst dann melden sich Kunden für dein Patchpanel.' };
  }
  const jungleStep = getJungleNextStep(); // Keller voll: Deal mit Bytero (baron.js)
  if (jungleStep) return jungleStep;
  if (!getConnectedCustomers().length) {
    return { title: 'Schließ deinen ersten Kunden an', text: 'Klick auf das Patchpanel oben am Rack, nimm eine Anfrage an und steck ein Kabel ein.' };
  }
  const small = getRackSize() < RACK6_PRODUCT.he;
  const total = getRackTotal();
  const servers = getServers().length;
  const count = getRackSwitchCount();
  const price = formatRubies(getItemPrice(SWITCH_MODELS.racky1));
  if (small && getFreeRackSlot() < 0) {
    return { title: 'Ein größeres Rack', text: `Dein Rack ist voll. Das ${RACK6_PRODUCT.name} (${formatRubies(RACK6_PRICE)}) gibt es jetzt im Shop, alles darin zieht mit um. Bis dahin lohnt sich der Rack-Bonus.` };
  }
  if (!small && getPanel().jacks.length < PANEL_MODELS.patch12.jacks) {
    return { title: 'Mehr Kunden', text: `Auf das neue Rack passt das ${PANEL12_PRODUCT.name} (${formatRubies(PANEL12_PRICE)}): 3 statt 2 Kunden je Switch. Alle, die schon online sind, bleiben es.` };
  }
  if (Object.values(state.rack.store).some(Boolean)) {
    return { title: 'Da liegt noch etwas', text: 'In deinem Inventar wartet Hardware auf ihren Einbau. Oben in diesem Fenster geht es los.' };
  }
  if (isInCellar() && servers && getPatch().panels.length < total) {
    return { title: 'Noch mehr Kunden', text: `Ein Rack hat noch kein Patchpanel. Ein weiteres (${formatRubies(getItemPrice(PANEL12_PRODUCT))}) bringt 12 Anschlüsse, Server versorgen sie genauso wie Switches.` };
  }
  if (getHeatPercent() >= 8 && hasRenovation('fan')) {
    return { title: 'Zeit für eine Klimaanlage', text: `Der Ventilator schafft es nicht mehr: ${Math.round(getCellarTemp())} °C, ${getHeatPercent()} % weniger Produktion. Mit der Klimaanlage (${formatRubies(AC_PRICE)}, Fenster „Renovierung“) ist die Bremse ganz weg, dazu gibt es ${formatBonus(AC_BONUS)} Produktion.` };
  }
  if (getHeatPercent() >= 3 && !hasRenovation('fan')) {
    return { title: 'Hier drin wird es heiß', text: `${Math.round(getCellarTemp())} °C, die Produktion läuft ${getHeatPercent()} % langsamer. Ein Standventilator (${formatRubies(FAN_PRICE)}, Fenster „Renovierung“) halbiert die Bremse.` };
  }
  if (servers && getServerThrottle() < 1) {
    return { title: 'Engpass in der Leitung', text: `Deine Server brauchen ${getLineDemand()} Leitung, deine Switches liefern ${formatLine(getLineSupply())}. ${getRackSwitchCount('racky1') ? 'Ein voller Racky V2 liefert doppelt so viel wie ein V1. Zeit zum Tauschen.' : 'Bau die Ports deiner Switches weiter aus.'}` };
  }
  if (total > 1 && servers < SERVER_PRICES.length && getServerStarts().length) {
    return { title: servers ? 'Noch ein Server' : 'Dein erster Server', text: `Hier ist noch Platz für einen ${SERVER_PRODUCT.name} (${formatRubies(getItemPrice(SERVER_PRODUCT))}). Er macht aus der Arbeit deiner Switches noch mehr Bits.` };
  }
  if (count < Math.min(getRackSize(), getPowerSlots())) {
    // Ab dem fünften Switch sind alle Anschlüsse des Patchpanels schon versorgt
    const jacks = Math.max(0, Math.min(getJacksPerUnit(), getPanel().jacks.length - count * getJacksPerUnit()));
    return { title: isInCellar() ? 'Endlich genug Strom' : 'Fülle dein Rack', text: `Ein weiterer Racky V1 (${price}) produziert mit${jacks ? ` und versorgt ${jacks} weitere Kunden` : ''}.${getNextTier('racky1') ? ` Seine Upgrades kosten das ${RACK_PRICE_FACTORS[getNextTier('racky1')]}-Fache.` : ''}${isInCellar() ? ' Oder du sparst gleich auf den stärkeren Racky V2.' : ''} Noch ${getFreeRackSlotCount()} HE frei.` };
  }
  if (!state.garage.blackoutAt) {
    return { title: `Noch ${getFreeRackSlotCount()} HE frei`, text: `Da passt doch noch ein Racky V1 hinein (${price}). Ob die alte Steckdose das mitmacht?` };
  }
  if (isInCellar() && getRackSwitchCount('racky1')) {
    const v2 = SWITCH_MODELS.racky2;
    return { title: 'Mach Platz für den V2', text: `Der ${v2.name} hat 24 Ports und ist viel stärker (${formatRubies(getItemPrice(v2))}). Verkauf dafür einen alten V1: Knopf „Bearbeiten“ unten rechts in der Raumansicht.` };
  }
  if (getSite() === 'jungle' && getRackSwitchCount('racky2') && !getRackSwitchCount('racky3')) { // nur bis zum ersten V3
    const v3 = SWITCH_MODELS.racky3;
    return { title: 'Der Racky V3 ist da', text: `Der ${v3.name} bringt das Zehnfache des V2, mit VLANs und vier SFP-Schächten (${formatRubies(getItemPrice(v3))}). Verkauf dafür einen V2: Knopf „Bearbeiten“ unten rechts in der Raumansicht.` };
  }
  const goal = getRackBonusSteps().find((step) => countRackUnits(step.ports) < step.switches);
  if (goal) {
    return { title: `Hol alles aus ${{ garage: 'der Garage', cellar: 'dem Keller', jungle: 'der Halle' }[getSite()]} heraus`, text: `Baue ${goal.switches} Switches auf ${goal.ports} Ports aus, dann produziert das ganze Rack ${formatBonus(goal.bonus)}.` };
  }
  if (isInCellar() && state.rack.units.some((unit, i) => unit && hasFreeVlanPort(i))) {
    return { title: 'Teil die VLANs ein', text: 'Auf einem Racky V2 sind noch Ports ohne VLAN. Zoom ihn heran und öffne „VLANs“ im Aktionsmenü.' };
  }
  if (isInCellar() && total === 1) return { title: 'Ein zweites Rack', text: `Mehr passt in dieses Rack nicht hinein, daneben schon. Noch ein ${RACK6_PRODUCT.name} kostet ${formatRubies(getItemPrice(RACK6_PRODUCT))}. Danach gibt es Server im Shop.` };
  if (isInCellar()) return { title: getSite() === 'jungle' ? 'Die Halle läuft!' : 'Beide Racks laufen!', text: `${count} Switches, ${serversText(servers)}. ` + (getSite() === 'jungle'
    ? (hasDieter() ? 'Dieter hat den Monitor im Blick. Tipp ihn an, wenn du den Überblick verlierst.' : 'Nebenan wird gepackt. Du hast nichts gesehen.')
    : `Der Keller ist voll. ${hasAc() ? 'Nur das Rohr in der Ecke klingt neuerdings anders.' : 'Ist dir auch so warm?'}`) };
  return canMoveToCellar()
    ? { title: 'Pack die Kisten', text: 'Du hast alles, was du für den Keller brauchst. Oben geht es zum Umzug.' }
    : { title: 'Garage voll ausgebaut!', text: `Mehr geht an dieser Steckdose nicht. Spar ${formatRubies(CELLAR_PRICE)} für den Umzug in den Keller.` };
}

/* ----- Standort: Garage oder Keller -----
 * Beide teilen sich dieselbe Szene (#garage): Rack, Schreibtisch, Monitor und
 * Katze sind dieselben und ziehen wirklich um. Nur der Raum dahinter wechselt
 * (index.html .only-garage / .only-cellar, Klasse .is-cellar). */
const getSite = () => (state.garage && SITE_ORDER.includes(state.garage.site) ? state.garage.site : 'garage');
// Ab dem Keller gilt alles, was für den Keller gebaut wurde (mehrere Racks, Hitze, Klima), auch in der Halle
const isInCellar = () => getSite() !== 'garage';
// Standort schon erreicht? (Angebote und Errungenschaften ab diesem Standort)
const hasReachedSite = (site) => SITE_ORDER.indexOf(getSite()) >= SITE_ORDER.indexOf(site);
const getSiteInfo = () => SITES[getSite()];
// So viele Switches laufen am Standort (Garage: 4 wegen der Steckdose, Keller: SWITCH_MAX)
const getPowerSlots = () => Math.min(getSwitchMax(), Math.floor(getSiteInfo().watt / RACKY_W));
// So viele Rackys lassen sich hier höchstens kaufen (Preisstaffel)
const getRackyLimit = getPowerSlots;
const getRackBonusSteps = () => RACK_BONUS.filter((step) => step.switches <= Math.min(getRackSize(), getPowerSlots()) && (!step.servers || getRackTotal() > 1));
const isBonusStepDone = (step) => countRackUnits(step.ports) >= step.switches && getServers().length >= (step.servers || 0);
const serversText = (count) => (count === 1 ? '1 Server' : `${count} Server`);

// Gezeigter Standort: folgt dem Spielstand, im Umzugsfilm erst hinter dem verdeckten Bild
const siteView = { shown: 'garage' };
const getShownSite = () => siteView.shown;

// Weg des Netzwerkkabels vom Rack zum Monitor
const SITE_CABLE = {
  garage: 'M372 262C396 284 420 271 446 271H596Q608 271 608 259V200Q608 186 620 186',
  cellar: 'M330 266C346 290 372 277 396 277H632Q645 277 645 265V228Q645 217 654 217',
  jungle: 'M330 266C346 290 372 277 396 277H632Q645 277 645 265V228Q645 217 654 217',
};

// Szene (echte Garage oder ihre Kopie im Film) auf einen Standort stellen
function dressSite(sceneEl, site) {
  sceneEl.classList.toggle('is-cellar', site !== 'garage'); // Halle: Racks und Technik wie im Keller
  sceneEl.classList.toggle('is-jungle', site === 'jungle');
  sceneEl.querySelectorAll('.garage-cable path').forEach((path) => path.setAttribute('d', SITE_CABLE[site]));
}

function showSite(site = getSite()) {
  if (siteView.shown === site) return;
  siteView.shown = site;
  const info = SITES[site];
  dressSite(garageEl, site);
  document.body.dataset.site = site;
  garageBackLabel = null;
  document.getElementById('ach-hero-kicker').textContent = `Kapitel 2 · ${info.chapter}`;
  applySwitchTheme(true);
  rackView.k = 0; // Rack ist dort anders breit
  measureRackMini();
}

// Verbrauch der laufenden Switches (Fenster "Basis")
const getPowerW = () => getRackSwitchCount() * RACKY_W + getServers().length * SERVER_W;
const formatWatt = (watt) => `${watt.toLocaleString('de-DE')} W`;

// Alles erfüllt für den Umzug? (alle Switches voll ausgebaut, Rubys gespart)
function canMoveToCellar() {
  return isChapter2() && !isInCellar() && Boolean(state.garage.blackoutAt)
    && countRackUnits(CELLAR_PORTS) >= CELLAR_SWITCHES && state.rubies >= CELLAR_PRICE;
}

// Angebot für den Keller: erst, wenn die Garage an ihre Grenze gestoßen ist
function getCellarHtml() {
  if (isInCellar() || !state.garage.blackoutAt) return '';
  const full = Math.min(countRackUnits(CELLAR_PORTS), CELLAR_SWITCHES);
  const checks = [
    [full >= CELLAR_SWITCHES, `${full} von ${CELLAR_SWITCHES} Switches mit ${CELLAR_PORTS} Ports`],
    [state.rubies >= CELLAR_PRICE, `${formatRubies(CELLAR_PRICE)} gespart`],
  ];
  const ready = canMoveToCellar();
  return `
      <section class="base-cellar${ready ? ' is-ready' : ''}" aria-label="Nächster Standort">
        <span class="base-next-kicker">Nächster Standort</span>
        <b>Keller unter einem Bürohaus</b>
        <p>Starkstrom für 6 Switches und Platz für zwei weitere Racks voller Server. Es zieht alles mit: Rack, Switches, Kunden, Kabel, Bits und Rubys. Nur die Garage bleibt hier.</p>
        <ul>${checks.map(([done, text]) => `<li class="${done ? 'is-done' : ''}">${text}</li>`).join('')}</ul>
        <button type="button" class="base-btn is-primary is-wide" data-base="cellar"${ready ? '' : ' disabled'}>${ready ? `Umziehen · ${formatRubies(CELLAR_PRICE)}` : 'Noch nicht so weit'}</button>
      </section>`;
}

// Umzug: Spielwerte sofort und genau einmal, danach der Film (umzug-keller.js).
// Abgebucht werden nur die Rubys, alles andere bleibt, wie es ist.
function moveToCellar() {
  if (garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning || introRunning) return false;
  syncRubies();
  if (!canMoveToCellar()) return false;
  state.rubies -= CELLAR_PRICE;
  state.garage.site = 'cellar';
  state.garage.cellarAt = Date.now();
  baseView.cellarConfirm = false;
  garageMove.running = true;
  saveGame();
  if (openDockWindow) setDockWindow(null);
  playCellarFilm({
    onCovered() {
      garageCam.view = 'rack';
      showSite();
      updateBase();
      measureRackMini();
      updateGarageGreeting();
    },
    done() {
      garageMove.running = false;
      updateUI();
      updateAchievements(); // jetzt "Kellerassel"
    },
  });
  updateUI();
  return true;
}

// Umzug in die Dschungelhalle (nach Anruf 4, baron.js canFlyToJungle). Kostet
// nichts mehr, die Anzahlung ist bezahlt. Danach der Film (umzug-dschungel.js).
function moveToJungle() {
  if (garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning || introRunning) return false;
  if (!canFlyToJungle()) return false;
  state.garage.site = 'jungle';
  state.garage.jungleAt = Date.now();
  garageMove.running = true;
  saveGame();
  if (openDockWindow) setDockWindow(null);
  playJungleFilm({
    onCovered() {
      garageCam.view = 'rack';
      showSite();
      updateBase();
      measureRackMini();
      updateGarageGreeting();
    },
    done() {
      garageMove.running = false;
      updateUI();
      updateAchievements(); // jetzt "Keine weiteren Fragen"
    },
  });
  updateUI();
  return true;
}

// Bits, Rubys und ihre Quellen im Fenster "Basis" (Kapitel 2), im Spieltakt (basis.js)
function updateBaseFunds() {
  if (document.getElementById('base-src-bits')) updateBaseSources();
}

// Inhalt des Fensters "Basis": Angebot (Kapitel 1) oder Garage (Kapitel 2)
function renderBase() {
  const rackKey = state.rack ? `${getRacksKey()}:${getSite()}:${Math.round(getCellarTemp())}:${getHeatPercent()}:${hasAc()}:${state.rack.units.map((unit) => unit && unit.model).join()}:${getCustomerRubies()}:${baseView.cellarConfirm}:${getRackSize()}:${state.garage.blackoutAt}:${state.rubies >= CELLAR_PRICE}:${state.rack.main}:${state.rack.units.map((unit, i) => (unit ? getRackUnitPorts(i) : '-')).join()}:${state.rack.patch ? getJackTotal() : ''}:${state.rack.patch ? getConnectedCustomers().map((c) => c.id).join() : 'x'}` : 'none';
  // Kapitelabschluss (kapitel.js): vor dem V3-Verkauf immer, vor dem Keller nach "Umziehen"
  // Deal mit Don Bytero (baron.js): Anzahlung als Kapitelabschluss 'jungle'
  const jungleKey = isInCellar() ? `${canFlyToJungle()}:${hasJungleOffer()}:${isJunglePaid()}:${isCellarFull()}:${state.rubies >= JUNGLE_PRICE}` : '';
  const mode = isChapter2()
    ? (baseView.cellarConfirm && canMoveToCellar() ? 'moment:cellar'
      : baseView.jungleConfirm && canPayJungle() ? 'moment:jungle' : `garage:${rackKey}:${jungleKey}`)
    : 'moment:garage';
  const next = getBaseNextStep();
  const site = getSiteInfo();
  if (baseView.mode !== mode) {
    baseView.mode = mode;
    // Aufbau (basis.js): Kopf, Bits und Rubys mit ihren Quellen, Strom & Klima,
    // Inventar, Rack-Bonus, Umzug, Nächster Schritt, unten zugeklappt die Details
    baseSrcView.fresh = true;
    baseBodyEl.innerHTML = mode.startsWith('moment:') ? getMomentHtml(mode.slice(7)) : `
      <header class="base-hero is-compact">
        <span class="base-hero-icon">${isInCellar() ? CELLAR_ICON : BASE_ICON}</span>
        <span class="base-kicker">Deine Basis</span>
        <h2 class="base-title">${site.title}</h2>
      </header>
      <section id="base-src-bits" class="base-src is-bits" aria-label="Bits gesamt und woher sie kommen"></section>
      <section id="base-src-rubies" class="base-src is-rubies" aria-label="Rubys gesamt und woher sie kommen"></section>
      ${getBaseClimateHtml(site)}
      ${state.rack ? getStoreHtml() + getRackBonusTrackHtml() + getCellarHtml() + getJungleHtml() : ''}
      <div class="base-next">
        <span class="base-next-kicker">Nächster Schritt</span>
        <b>${next.title}</b>
        <span>${next.text}</span>
      </div>
      <details class="base-details"${baseView.details ? ' open' : ''}>
        <summary>Details</summary>
        <dl class="base-facts">
        <div><dt>Eingezogen</dt><dd>${formatGarageDate(isInCellar() ? state.garage.cellarAt || Date.now() : state.garage.movedInAt)}</dd></div>
        <div><dt>Stellfläche</dt><dd>${getSite() === 'jungle' ? `3 Plätze für Hochracks, ${getHallTallCount()} stehen` : isInCellar() ? `2 Plätze, ${getRackTotal()} belegt` : '1 Platz für ein Server-Rack'}</dd></div>
        <div><dt>Server-Rack</dt>${state.rack
          ? `<dd>${getRackTotal() > 1 ? `${getRackTotal()} × ${RACK_HE}` : getRackSize()} HE${state.rack.patch ? ` + ${state.rack.patch.panels.length > 1 ? `${state.rack.patch.panels.length} Patchpanels` : 'Patchpanel'}` : ''} · ${getRackSize() - getFreeRackSlotCount()} belegt</dd>`
          : '<dd class="is-empty">Noch keins</dd>'}</div>
        ${state.rack && state.rack.patch ? `<div><dt>Kunden</dt><dd>${getConnectedCustomers().length} von ${getJackTotal()} angeschlossen</dd></div>` : ''}
        </dl>
      </details>`;
    baseView.balance = null;
  }
  updateBaseFunds();
  const balanceEl = document.getElementById('base-balance');
  if (balanceEl) {
    const text = formatRubies(state.rubies);
    if (baseView.balance !== text) {
      baseView.balance = text;
      balanceEl.textContent = text;
    }
  }
}

// Im Spieltakt: Knopf ein-/ausblenden, Garage zeigen, offenes Fenster aktualisieren
function updateBase() {
  const visible = isBaseUnlocked();
  if (dockBaseEl.hidden === visible) {
    dockBaseEl.hidden = !visible;
    if (!visible && openDockWindow === 'base') setDockWindow(null);
    if (visible && uiReady && !reduceMotion.matches) {
      dockBaseEl.animate(
        [{ opacity: 0, transform: 'translateX(10px) scale(0.8)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }
  if (!garageMove.running) showSite(); // im Film erst hinter dem verdeckten Bild
  if (garageCam.view === 'panel' && !getPanel()) garageCam.view = 'switch'; // z. B. nach einem Neustart
  if (garageCam.view === 'server' && !getViewServer()) garageCam.view = 'switch';
  if (garageCam.view === 'device' && !getViewDevice()) garageCam.view = 'switch';
  updateRack(); // Rack und Einschübe im Garagenbild
  updateEditToggle(); // Knopf "Bearbeiten" in der Raumansicht (bearbeiten.js)
  fitRackySwitch(); // Racky im Spielbereich auf den verfügbaren Platz skalieren
  // Garage im Spielbereich: erst nach dem Wegtragen des V3 (playGarageMove)
  // Mit laufendem Rack-Switch nur in der Übersicht (Kamera, zoomToUnit/zoomToGarage)
  const showGarage = isGarageOverview() && document.body.classList.contains('in-garage');
  if (garageEl.hidden === showGarage) garageEl.hidden = !showGarage;
  // Garagen-Übersicht: Upgrades, Aufträge, Bit-Zähler und Infobox gehören zum
  // Switch und sind ausgeblendet (CSS body.garage-view); ein offenes
  // Auftragsfenster schließt sich
  if (document.body.classList.contains('garage-view') !== showGarage) {
    document.body.classList.toggle('garage-view', showGarage);
    if (showGarage && openDockWindow === 'orders') setDockWindow(null);
    if (showGarage) closeShelf(); // Regal ist in der Garage ausgeblendet (CSS)
  }
  // Switch-Ansicht (herangezoomter Rack-Switch): Knopf "Zur Garage" im
  // Aktionsmenü; Shop, Basis und Errungenschaften gehören zur Garage und sind
  // ausgeblendet (CSS body.switch-view), ihre Fenster schließen sich
  const back = isChapter2() && !showGarage && document.body.classList.contains('in-garage');
  if (document.body.classList.contains('switch-view') !== back) {
    document.body.classList.toggle('switch-view', back);
    if (back && ['shop', 'base', 'renovation', 'achievements'].includes(openDockWindow)) setDockWindow(null);
  }
  const panelView = back && garageCam.view === 'panel'; // Patchpanel statt Switch
  if (document.body.classList.contains('panel-view') !== panelView) {
    document.body.classList.toggle('panel-view', panelView);
    applyUiPalette(getWallpaperId()); // Fenster und Leisten folgen der grauen Wand
    if (panelView && openDockWindow === 'orders') setDockWindow(null);
    if (panelView) closeShelf();
  }
  if (panelView) fitPatch();
  // Serveransicht (racks.js): nur Ausbau, kein Klicken
  const serverOn = back && garageCam.view === 'server';
  if (document.body.classList.contains('server-view') !== serverOn) {
    document.body.classList.toggle('server-view', serverOn);
    if (serverOn && ['orders', 'vlans'].includes(openDockWindow)) setDockWindow(null);
    if (serverOn) closeShelf();
  }
  updateServerDock(serverOn); // Knopf "Ausbau" im Aktionsmenü
  // Geräteansicht (geraete.js): Lüfter und Co. groß, Aufgabe direkt im Bild
  const deviceOn = back && garageCam.view === 'device';
  if (document.body.classList.contains('device-view') !== deviceOn) {
    document.body.classList.toggle('device-view', deviceOn);
    if (deviceOn && ['orders', 'vlans'].includes(openDockWindow)) setDockWindow(null);
    if (deviceOn) closeShelf();
    if (deviceOn) renderDeviceView();
  }
  // NAS (nas.js): Knopf "Platten" statt Telefon und VLANs (CSS body.nas-view)
  const nasOn = Boolean(deviceOn && getViewDevice() && getViewDevice().type === 'nas');
  if (document.body.classList.contains('nas-view') !== nasOn) {
    document.body.classList.toggle('nas-view', nasOn);
    if (nasOn && openDockWindow === 'phone') setDockWindow(null);
  }
  updateDisksDock(nasOn);
  updateDeviceLooks();
  if (serverOn) renderServerView();
  if (garageBackEl.hidden === back) garageBackEl.hidden = !back;
  if (back && state.rack && state.rack.main !== null) {
    const label = serverOn ? 'Server' : deviceOn ? getDeviceLabel()
      : panelView ? `Patch${getPatch().panels.length > 1 ? ` ${getPlaceName(getPanelIndex())}` : ''}` : `${getRackTotal() > 1 ? `${getPlaceName(getRackOf(state.rack.main))} · ` : ''}HE ${getHeOf(state.rack.main)}`;
    if (garageBackLabel !== label) {
      garageBackLabel = label;
      const { back: backText } = getSiteInfo();
      garageBackInfoEl.textContent = label;
      garageBackEl.dataset.label = `${backText} · ${label}`;
      garageBackEl.setAttribute('aria-label', `${backText} zurück (gerade: ${label} · ${serverOn ? SERVER_PRODUCT.name : deviceOn ? getDeviceName() : panelView ? PANEL_PRODUCT.name : getSwitchModel().name})`);
    }
  }
  if (!baseWindowEl.hidden) renderBase();
  updateV3Limit();
  syncMomentMood(); // kapitel.js
  updateVlans();
}

// Vorbote des Umzugs: Der volle V3 blinkt sanft rot, der Knopf "Basis" ruft,
// beim ersten Mal kommt eine Meldung (state.limitSeen)
function updateV3Limit() {
  const on = !isChapter2() && isV3Complete() && !garageMove.running;
  document.body.classList.toggle('v3-limit', on);
  dockBaseEl.classList.toggle('is-calling', on && openDockWindow !== 'base');
  if (!on || state.limitSeen || !uiReady) return;
  state.limitSeen = true;
  saveGame();
  playSound('limitWarn');
  showAchievementToast({
    icon: 'bolt', kicker: 'Warnung', dock: 'base',
    name: 'Dein V3 läuft am Limit',
    rewardText: 'Jeder Port belegt, mehr geht nicht. Vielleicht ist es Zeit für etwas Größeres …',
  });
}

function staggerBase(bodyEl = baseBodyEl) {
  if (!uiReady || reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  [...bodyEl.children]
    .forEach((el, i) => el.animate(
      [{ opacity: 0, translate: '0px 10px' }, {}],
      { duration: 280, delay: 20 + Math.min(i * SHOP_TAB_STAGGER_MS, SHOP_TAB_STAGGER_MAX), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
    ));
}

function initBase() {
  baseBodyEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-base]');
    if (!button) return;
    const action = button.dataset.base;
    if (onRacksAction(action, button)) return; // Umbauen, Einbauen, Server ausbauen (racks.js)
    if (action === 'fly') {
      flyToJungle(); // Einsteigen in den Hubschrauber (baron.js)
      return;
    }
    if (action === 'cellar' || action === 'cellar-no' || action === 'jungle' || action === 'jungle-no') {
      // Kapitelabschluss Keller bzw. Deal mit Bytero (kapitel.js) zeigen oder zurück zur Basis
      baseView.cellarConfirm = action === 'cellar';
      baseView.jungleConfirm = action === 'jungle';
      renderBase();
      staggerBase();
      baseWindowEl.scrollTop = 0;
      const hold = baseBodyEl.querySelector('[data-moment-hold]');
      if (hold) hold.focus({ preventScroll: true });
    }
  });
  initMoment(); // Gedrückthalten, Stimmung (kapitel.js)
  updateBase();
}

/* ---------- Rack: Server-Rack und Rack-Switches (Kapitel 2) ----------
 * Das Rack (3 HE, später 6 HE: getRackSize) steht in der Garage auf dem markierten Platz
 * (#rack im Garagenbild). Jede HE nimmt einen Rack-Switch (Racky V1) auf.
 *  - Haupt-Switch (state.rack.main): DER Switch zum Klicken und Ausbauen. Er
 *    ist der bekannte Klick-Switch (#switch-wrapper), der dafür in seinen
 *    Einschub umzieht und dort flach als 1 HE aussieht (CSS data-model).
 *    Seine Werte liegen wie immer in state.owned / unlocked / rubyCredited /
 *    switchEarnedBase / switchModel.
 *  - Übrige Einschübe: eigene Werte im Einschub ({ model, owned, unlocked,
 *    rubyCredited, earnedBase, rate }). Sie produzieren mit ihrer festen
 *    Leistung weiter (rate = Bit/s ohne Errungenschafts-Bonus, beim Parken
 *    gemessen; getParkedRate). Ein Klick auf den Einschub macht ihn zum
 *    Haupt-Switch (setMainUnit): Werte werden getauscht.
 *  - Kauf im Shop (buyRackProduct): Rack, Patchpanel und Racky V1 (Preise:
 *    RACK_PRICE, PANEL_PRICE, RACKY_PRICES). Der erste Racky wird Haupt-Switch und bringt einmalig
 *    RACKY_START_BITS Startkapital mit; jeder bringt seinen Ruby-Grundwert mit.
 */
const rackEl = document.getElementById('rack');
const rackBayEl = document.getElementById('rack-bay');
// Alle Racks im Garagenbild nach Stellplatz (Mitte, links, rechts): [{ el, bay }]
const rackEls = [{ el: rackEl, bay: rackBayEl }, ...['rack2', 'rack3', 'rack4', 'rack5', 'rack6', 'rack7', 'rack8'].map((id) => ({ el: document.getElementById(id), bay: document.getElementById(`${id}-bay`) }))];
const getRackEl = (index) => (rackEls[getRackOf(index)] || rackEls[0]).el; // Rack, in dem dieser Einschub steckt
const garageCaptionEl = document.getElementById('garage-caption');
const rackPriceNoteEl = document.getElementById('rack-price-note');
const rackFx = { busy: false };
const rackView = { key: null, slots: [], rates: [] };
const garageBackEl = document.getElementById('garage-back');
const garageBackInfoEl = document.getElementById('garage-back-info');
let garageBackLabel = null; // zuletzt gezeigte Beschriftung
/* Kamera in der Garage: Übersicht (Rack) oder herangezoomter Haupt-Switch.
 * In der Übersicht wird nur ausgewählt; geklickt und ausgebaut wird der
 * Switch groß im Spielbereich (wie V1–V3). "Zur Garage" zoomt wieder heraus. */
const garageCam = { view: 'switch', busy: false };
// Breite, bei der die Einschübe im Rack gezeichnet werden (= max-width des Racky im CSS)
const RACKY_DESIGN_W = 720;

function createRackState(size = RACK_PRODUCT.he) {
  return {
    units: Array(size).fill(null), main: null, startGiven: false, patch: null, recycled: {},
    // Stellplätze mit Rack, Server und Inventar: siehe racks.js
    places: Array.from({ length: Math.ceil(size / RACK_HE) }, (_, i) => i), servers: [], devices: [], store: createRackStore(),
  };
}

// Preisstufe des nächsten Switches dieser Bauart: die niedrigste, die gerade keiner belegt
function getNextTier(modelId) {
  const { priceFactors } = SWITCH_MODELS[modelId];
  const used = state.rack ? state.rack.units.filter((unit) => unit && unit.model === modelId).map((unit) => unit.tier) : [];
  const free = priceFactors.findIndex((_, tier) => !used.includes(tier));
  return free < 0 ? priceFactors.length - 1 : free;
}

function createRackUnit(modelId) {
  const owned = {};
  UPGRADES.forEach((upgrade) => { owned[upgrade.id] = 0; });
  return {
    model: modelId, owned, unlocked: {},
    rubyCredited: SWITCH_MODELS[modelId].rubies.base,
    earnedBase: state.stats.totalEarned, rate: 0, boughtAt: Date.now(),
    tier: getNextTier(modelId), // 0 = erster gekaufter seiner Bauart
    vlans: SWITCH_MODELS[modelId].vlans ? Array(SWITCH_MODELS[modelId].ports).fill(0) : null,
  };
}

// Gespeichertes Rack prüfen (unbekannte Modelle / kaputte Werte fallen weg)
function loadRackState(saved) {
  if (!saved || typeof saved !== 'object' || !Array.isArray(saved.units)) return null;
  const rack = createRackState([RACK_PRODUCT.he, RACK_HE].find((he) => he >= saved.units.length) || Math.min(HALL_ORDER.length, Math.ceil(saved.units.length / RACK_HE)) * RACK_HE);
  rack.startGiven = saved.startGiven === true;
  rack.patch = loadPatchState(saved.patch || saved.panel); // panel: alter Spielstand
  RACKY_MODELS.forEach((id) => {
    const list = saved.recycled && saved.recycled[id];
    if (Array.isArray(list)) rack.recycled[id] = list.filter(isValidAmount);
  });
  for (let i = 0; i < rack.units.length; i++) {
    const unit = saved.units[i];
    if (!unit || !SWITCH_MODELS[unit.model] || !SWITCH_MODELS[unit.model].rack) continue;
    const clean = createRackUnit(unit.model);
    UPGRADES.forEach((upgrade) => {
      const count = unit.owned && unit.owned[upgrade.id];
      if (Number.isInteger(count) && count >= 0) clean.owned[upgrade.id] = count;
    });
    clean.unlocked = unit.unlocked && typeof unit.unlocked === 'object' ? { ...unit.unlocked } : {};
    if (isValidAmount(unit.rubyCredited)) clean.rubyCredited = unit.rubyCredited;
    if (isValidAmount(unit.earnedBase)) clean.earnedBase = unit.earnedBase;
    if (isValidAmount(unit.rate)) clean.rate = unit.rate;
    if (isValidAmount(unit.oc)) clean.oc = unit.oc;
    if (clean.vlans && Array.isArray(unit.vlans)) clean.vlans = clean.vlans.map((_, p) => (VLANS[unit.vlans[p] - 1] ? unit.vlans[p] : 0));
    if (isValidAmount(unit.boughtAt)) clean.boughtAt = unit.boughtAt;
    if (unit.bytero === true) clean.bytero = true; // von Bytero bezahlt (baron.js)
    clean.tier = Number.isInteger(unit.tier) && SWITCH_MODELS[unit.model].priceFactors[unit.tier] ? unit.tier : -1;
    rack.units[i] = clean;
  }
  // Spielstände ohne Preisstufe: nach Kaufreihenfolge
  const units = rack.units.filter(Boolean);
  if (units.some((unit) => unit.tier < 0)) {
    units.sort((a, b) => a.boughtAt - b.boughtAt)
      .forEach((unit, i) => { unit.tier = Math.min(i, RACK_PRICE_FACTORS.length - 1); });
  }
  if (Number.isInteger(saved.main) && rack.units[saved.main]) rack.main = saved.main;
  else rack.main = rack.units.findIndex(Boolean) >= 0 ? rack.units.findIndex(Boolean) : null;
  loadRackParts(rack, saved);
  return rack;
}

function getRackSwitchCount(modelId = null) {
  if (!state.rack) return 0;
  return state.rack.units.filter((unit) => unit && (!modelId || unit.model === modelId)).length;
}

/* Mehrere Racks: state.rack.units ist EINE Liste nach Stellplatz: Mitte hat die
 * Plätze 0 bis 5, links 6 bis 11, rechts 12 bis 17. Ein Index meint daher immer
 * genau eine HE. Welche Stellplätze ein Rack haben, steht in rack.places (racks.js). */
const getRackTotal = () => (state.rack ? state.rack.places.length : 0);
const getRackSize = () => (getRackTotal() > 1 ? getRackTotal() * RACK_HE : state.rack ? state.rack.units.length : 0); // HE aller Racks zusammen
const getRackOf = (index) => Math.floor(index / RACK_HE);      // Stellplatz (0 = Mitte)
// Nummer am Rack (Hochrack in der Halle: untere Hälfte zählt 7 bis 12)
const getHeOf = (index) => (index % RACK_HE) + 1 + (isHallLowerHalf(getRackOf(index)) ? RACK_HE : 0);
const getHeText = (index) => `${getRackTotal() > 1 ? `${getRackName(getRackOf(index))} · ` : ''}HE ${getHeOf(index)}`;

// Hängt schon alles an der Steckdose, was geht (und weiß man es seit dem Stromausfall)?
const isPowerKnownFull = () => Boolean(state.garage && state.garage.blackoutAt) && !isInCellar() && getRackSwitchCount() >= getPowerSlots();

function getFreeRackSlot() {
  return state.rack ? state.rack.units.findIndex((_, i) => isSlotFree(i)) : -1;
}

function getFreeRackSlotCount() {
  return state.rack ? state.rack.units.filter((_, i) => isSlotFree(i)).length : 0;
}

// Preisfaktor der Upgrades eines Einschubs (Standard: Haupt-Switch)
function getRackPriceFactor(unit = state.rack && state.rack.main !== null ? state.rack.units[state.rack.main] : null) {
  return unit ? SWITCH_MODELS[unit.model].priceFactors[unit.tier] || 1 : 1;
}

// So viele Switches im Rack haben mindestens "ports" Ports
function countRackUnits(ports) {
  if (!isChapter2() || !state.rack) return 0;
  return state.rack.units.filter((_, i) => getRackUnitPorts(i) >= ports).length;
}

function getRackBonus() {
  return RACK_BONUS.reduce((best, step) => (isBonusStepDone(step) ? step.bonus : best), 0);
}

const formatBonus = (value) => `+${Math.round(value * 100)} %`;

// Produktion der übrigen Einschübe (ohne Boosts; mit Errungenschafts- und Rack-Bonus)
function getParkedRate() {
  return isChapter2() && state.rack ? getParkedRawRate() * getSharedRateFactor() : 0;
}

function getParkedRawRate() {
  if (!state.rack || state.chapter !== 2) return 0;
  return state.rack.units.reduce((sum, unit, i) => (unit && i !== state.rack.main ? sum + unit.rate * getUnitUpsFactor(i) : sum), 0);
}

/* ----- Hitze im Keller -----
 * Jeder Switch heizt gleich, egal ob Racky V1 oder V2 (der V1 ist dadurch
 * ineffizienter: gleiche Wärme, weniger Bits). Wie stark, hängt an der Belegung:
 * leer = kalt, alle Ports belegt = 1. Jeder Server mit voller Leitung heizt wie
 * SERVER_HEAT Switches (getServerHeat). Die Last hängt also nur daran, was im
 * Keller steht, das macht Ventilator und Klimaanlage planbar:
 *   4 Switches (Einzug) = 4 → noch keine Bremse
 *   5 Switches → 6 %, 6 Switches → 12 %, + 1 Server → 19 %, + 2 → 26 %, ab 3 → 30 %
 * Über HEAT_FREE kostet jede weitere Einheit HEAT_STEP der ganzen Produktion,
 * höchstens HEAT_MAX. Rubys und Klicks bleiben unberührt, kaputt geht nichts.
 * Der Ventilator (Renovierung) halbiert die Bremse, die Klimaanlage hebt sie
 * ganz auf und bringt dazu AC_BONUS. */
const HEAT_FREE = 4; // so viele Switches bringt man aus der Garage mit: der Einzug bremst nicht
const HEAT_STEP = 0.06;
const HEAT_MAX = 0.3;
const HEAT_FAN = 0.5;
const AC_BONUS = 0.1;
const HEAT_BASE_C = 22;  // leerer Keller
const HEAT_WARM_C = 30;  // ab hier bremst es
const HEAT_C_PER_LOSS = 50; // 30 % Verlust = 45 °C

function getHeatLoad(mainPorts = getPortCount()) {
  if (!isInCellar() || !state.rack || state.rack.main === null) return 0;
  const ports = (i) => (i === state.rack.main ? mainPorts : getRackUnitPorts(i));
  const switches = state.rack.units.reduce((sum, unit, i) => (unit ? sum + ports(i) / SWITCH_MODELS[unit.model].ports : sum), 0);
  return switches + getServerHeat(mainPorts);
}
const hasRenovation = (id) => Boolean(state.garage && state.garage.items && state.garage.items[id]);
const getHeatLossFor = (load, fan) => Math.min(HEAT_MAX, Math.max(0, load - HEAT_FREE) * HEAT_STEP) * (fan ? HEAT_FAN : 1);
const hasAc = () => isInCellar() && hasRenovation('ac');
const getHeatLoss = (mainPorts) => (hasAc() ? 0 : getHeatLossFor(getHeatLoad(mainPorts), hasRenovation('fan')) * (1 - getDiskCooling())); // Kühl-Platte: nas.js
function getCellarTemp() {
  const load = getHeatLoad();
  if (hasAc()) return 18 + Math.min(3, load / 3);
  return load <= HEAT_FREE
    ? HEAT_BASE_C + (load / HEAT_FREE) * (HEAT_WARM_C - HEAT_BASE_C)
    : HEAT_WARM_C + getHeatLoss() * HEAT_C_PER_LOSS;
}
const getHeatPercent = () => Math.round(getHeatLoss() * 100);

// Thermometer, warmes Licht und Flimmern; beim ersten Mal ein Hinweis
const heatView = { key: '' };
function updateCellarHeat() {
  const temp = isInCellar() ? Math.round(getCellarTemp()) : 0;
  const percent = getHeatPercent();
  const fan = isInCellar() && hasRenovation('fan');
  const key = `${temp}|${percent}|${fan}|${hasAc()}`;
  if (heatView.key !== key) {
    heatView.key = key;
    garageEl.classList.toggle('has-fan', fan);
    garageEl.classList.toggle('has-ac', hasAc());
    garageEl.classList.toggle('is-hot', percent > 0);
    garageEl.style.setProperty('--cellar-heat', String(Math.min(1, percent / 30)));
    garageEl.style.setProperty('--cellar-temp', String(Math.max(0, Math.min(1, (temp - 15) / 33))));
    document.getElementById('cellar-temp').textContent = `${temp} °C`;
  }
  if (percent < 1 || state.garage.heatAt || !uiReady || document.hidden) return;
  state.garage.heatAt = Date.now();
  saveGame();
  showAchievementToast({
    icon: 'bolt', kicker: 'Es wird warm', dock: 'renovation',
    name: `${temp} °C ${getSite() === 'jungle' ? 'in der Halle' : 'im Keller'}`, rewardText: 'Hitze bremst die Produktion',
  });
}

// Ports eines Einschubs (für die Anzeige im Rack)
function getUnitPortCount(unit) {
  if (!unit.owned.firstPort) return 0;
  return Math.min(START_PORTS + (unit.owned.extraPort || 0), SWITCH_MODELS[unit.model].ports);
}

// Werte des Haupt-Switches in seinen Einschub schreiben (vor dem Wechsel)
function saveMainIntoUnit() {
  const rack = state.rack;
  if (!rack || rack.main === null || !rack.units[rack.main]) return;
  const unit = rack.units[rack.main];
  unit.model = state.switchModel;
  unit.owned = { ...state.owned };
  unit.unlocked = { ...state.unlocked };
  unit.rubyCredited = state.rubyCredited;
  unit.earnedBase = state.switchEarnedBase;
  unit.rate = getRawMainRate(getPortCount(), false); // ohne USV (wirkt je nach Rack, getUnitUpsFactor)
  unit.oc = getAutoBonus();
}

// Übertaktungs-Bonus eines Einschubs (für die USV). Ältere Spielstände kennen
// ihn nicht: einmal kurz mit seinen Upgrades rechnen und merken.
function getUnitAutoBonus(index) {
  const unit = state.rack.units[index];
  if (!unit) return 0;
  if (index === state.rack.main) return getAutoBonus();
  if (Number.isFinite(unit.oc)) return unit.oc;
  const keepModel = state.switchModel;
  const keepOwned = { ...state.owned };
  state.switchModel = unit.model;
  UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = unit.owned[upgrade.id] || 0; });
  unit.oc = getAutoBonus();
  state.switchModel = keepModel;
  UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = keepOwned[upgrade.id]; });
  return unit.oc;
}

// Faktor auf die gespeicherte Leistung eines Einschubs: (1 + Bonus mal USV) / (1 + Bonus)
function getUnitUpsFactor(index) {
  const ups = getUpsOcFactor(index);
  if (ups === 1) return 1;
  const oc = getUnitAutoBonus(index);
  return (1 + oc * ups) / (1 + oc);
}

// Einschub als Haupt-Switch laden
function loadUnitIntoMain(index) {
  const unit = state.rack.units[index];
  state.rack.main = index;
  state.switchModel = unit.model;
  UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = unit.owned[upgrade.id] || 0; });
  state.unlocked = { ...unit.unlocked };
  state.rubyCredited = unit.rubyCredited;
  state.switchEarnedBase = unit.earnedBase;
  lastUnlockAt = Date.now();
  applySwitchModel();
}

// Haupt-Switch wechseln (Klick auf einen anderen Einschub)
function setMainUnit(index) {
  const rack = state.rack;
  if (!rack || index === rack.main || !rack.units[index] || rackFx.busy || garageMove.running) return false;
  saveMainIntoUnit();
  loadUnitIntoMain(index);
  updateUI(); // Switch zeigt die Werte des neuen Haupt-Switches (Vorlage der Rack-Kopie)
  rackView.key = null;
  renderRack();
  saveGame();
  return true;
}

function isGarageOverview() {
  return isChapter2() && (isSwitchGone() || garageCam.view === 'rack');
}

function getRackUnitEl(index) {
  const slot = rackView.slots[index];
  return slot ? slot.body.querySelector('.rack-unit') : null;
}

// Transform-Ursprung und Zoomfaktor für die Kamerafahrt auf einen Einschub
function getZoomTarget(index) {
  const frame = garageEl.querySelector('.garage-frame');
  const unit = getRackUnitEl(index);
  if (!frame || !unit) return null;
  const f = frame.getBoundingClientRect();
  const u = unit.getBoundingClientRect();
  if (!f.width || !u.width) return null;
  return {
    frame,
    origin: `${u.left + u.width / 2 - f.left}px ${u.top + u.height / 2 - f.top}px`,
    scale: Math.min(4, (f.width * 0.95) / u.width),
  };
}

/* Einschub auswählen – Gegenstück zum Rauszoomen:
 *  1. Demontage: die Schrauben des Einschubs drehen sich heraus und bleiben
 *     leicht angehoben stehen (playScrewsOut)
 *  2. Der echte Switch übernimmt deckungsgleich den Platz der Rack-Kopie
 *     (#cam-stage), die Bedienelemente der Garage gleiten hinaus
 *  3. Eine einzige Kamerafahrt: Garage und Switch gekoppelt (gleiche Kurve)
 *     direkt vom Einschub an den Platz des Switches in der Spielansicht. Das
 *     Ziel wird vorab gemessen (measureSwitchTarget), daher kein Zwischenhalt
 *     in der Bildschirmmitte. Die Garage blendet dabei weich aus, die
 *     Irisblende dunkelt die Umgebung nur leicht ab
 *  4. Angekommen: der Switch ist sofort klickbar, die Bedienelemente kommen
 *     währenddessen zurück */
function zoomToUnit(index) {
  const rack = state.rack;
  if (!rack || !rack.units[index] || placing || garageCam.busy || rackFx.busy || garageMove.running) return false;
  revealHallPlace(getRackOf(index));
  garageCam.busy = true; // ab hier keine weiteren Klicks
  if (index !== rack.main && !setMainUnit(index)) {
    garageCam.busy = false;
    return false;
  }
  const motion = uiReady && !reduceMotion.matches && typeof wrapperEl.animate === 'function' && !garageEl.hidden;
  const unitEl = getRackUnitEl(index);
  if (!motion || !unitEl) {
    resetGaragePan();
    showSwitchView();
    garageCam.busy = false;
    return true;
  }
  setCamLock(true);
  releaseGaragePan(50); // verschobene Garage: zügig zurück, während sich die Schrauben lösen
  const mini = unitEl.querySelector('.rack-mini');
  const outMs = mini ? playScrewsOut(mini) : 0;
  setTimeout(() => playGarageZoomIn(index), outMs);
  return true;
}

// Nach der Landung (oder sofort ohne Kamerafahrt) fährt das Fenster der Ansicht
// von selbst aus: Server "Ausbau", Patchpanel "Anfragen", NAS "Platten"
function openViewWindow(view) {
  if (view === 'server') setDockWindow('server');
  if (view === 'panel') setDockWindow('customers'); // Anfragen stehen dort immer bereit
  if (view === 'device' && getViewDevice() && getViewDevice().type === 'nas') setDockWindow('disks');
}

// Switch-Ansicht ohne Animation (Layout ohne Übergänge umstellen)
function showSwitchView(view = 'switch') {
  garageCam.view = view;
  document.body.classList.add('cam-instant');
  updateBase();
  void document.body.offsetWidth;
  document.body.classList.remove('cam-instant');
}

/* Was die Kamera heranholt: ein Einschub (index = HE) oder das Patchpanel
 * (index = 'panel'). wrap fliegt auf der Bühne, face wird gemessen, copy ist
 * das Gegenstück im Rack, hold wird während der Fahrt ausgeblendet. */
function getZoomSubject(index) {
  if (index === 'device') { // Geräteansicht (geraete.js): das Gerät in deviceView.at
    const slot = rackView.slots[deviceView.at];
    const wrap = getDeviceWrapper();
    return { view: 'device', wrap, face: wrap.querySelector('.device-big'), copy: slot ? slot.el.querySelector('.rack-device') : null, hold: slot && slot.el };
  }
  if (index === 'server') { // Serveransicht (racks.js): der Server in serverView.at
    const slot = rackView.slots[serverView.at];
    const wrap = getServerWrapper();
    return { view: 'server', wrap, face: wrap.querySelector('.server-big'), copy: slot ? slot.el.querySelector('.rack-server') : null, hold: slot && slot.el };
  }
  if (index === 'panel') {
    const { el } = rackPanels[getPanel() ? getPanelIndex() : 0];
    return { view: 'panel', wrap: patchWrapperEl, face: patchEl, copy: getPanel() ? el : null, hold: el };
  }
  const slot = rackView.slots[index];
  const unitEl = getRackUnitEl(index);
  return { view: 'switch', wrap: wrapperEl, face: switchEl, copy: unitEl && (unitEl.querySelector('.rack-mini') || unitEl), hold: slot && slot.el };
}

/* Kleine Details des Switches auf der Bühne (#cam-stage): false = vereinfacht
 * wie seine Kopie im kleinen Rack, true = vollständig. Blendet per CSS um. */
function setSwitchDetail(full, wrap = wrapperEl) {
  wrap.classList.toggle('lod-low', !full);
}

/* Platz und Größe des Switches in der Spielansicht, gemessen aus der Garage
 * heraus: Layout kurz umstellen, messen, zurückstellen – alles im selben
 * Moment, bevor der Browser zeichnet (zu sehen ist davon nichts). */
function measureSwitchTarget(subject) {
  const body = document.body;
  body.classList.add('cam-instant');
  garageCam.view = subject.view;
  updateBase();
  // Server, Patchpanel, NAS: landen mittig wie ohne Fenster, ihr Fenster fährt
  // erst nach der Landung aus (openViewWindow). Gemessen wird also ohne Spalte.
  if (subject.view === 'panel') fitPatch();
  else fitRackySwitch(); // schmale Fenster: seine Größe stammt sonst noch aus der engeren Garagenspalte
  const target = subject.face.getBoundingClientRect();
  garageCam.view = 'rack';
  updateBase();
  measureRackMini(); // ein offenes Fenster kann sich geschlossen haben: Garage jetzt breiter
  void body.offsetWidth;
  body.classList.remove('cam-instant');
  return target;
}

function playGarageZoomIn(index) {
  resetGaragePan(); // ab hier wird gemessen
  const body = document.body;
  const frame = garageEl.querySelector('.garage-frame');
  const subject = getZoomSubject(index);
  const { wrap, face, copy, hold } = subject;
  if (!copy || !hold) {
    showSwitchView(subject.view);
    openViewWindow(subject.view);
    setCamLock(false);
    garageCam.busy = false;
    return;
  }
  freezeGameAreaScroll();
  body.classList.add('cam-anim');
  void body.offsetWidth;
  body.classList.add('cam-out');

  const T0 = copy.getBoundingClientRect();  // Start: so steht der Einschub gerade im Bild
  const E = measureSwitchTarget(subject);   // Ziel: Platz in der Spielansicht
  const T = copy.getBoundingClientRect();   // = T0, außer ein Fenster ging dabei zu
  const F = frame.getBoundingClientRect();

  // Der echte Switch übernimmt deckungsgleich den Platz der Kopie im Einschub
  const holder = document.createElement('div');
  holder.className = 'cam-placeholder';
  holder.style.width = `${E.width}px`; // hält in der Spielansicht den Platz des Switches
  holder.style.height = `${E.height}px`;
  wrap.before(holder);
  const stage = document.createElement('div');
  stage.id = 'cam-stage';
  stage.style.width = subject.view === 'switch' ? `${RACKY_DESIGN_W * (rackyFit.s || 1)}px` : `${E.width}px`; // Breite in der Spielansicht (Panel und Server: so breit wie ihre Front)
  stage.style.left = '0px';
  stage.style.top = '0px';
  stage.appendChild(wrap);
  wrap.classList.add('screws-loose');
  setSwitchDetail(false, wrap); // startet so vereinfacht wie die Kopie, Details kommen unterwegs
  body.append(stage);
  const S0 = face.getBoundingClientRect(); // ungeskaliert an (0, 0)
  const st0 = stage.getBoundingClientRect();
  // Ursprung der Bühne = Mitte des Switches
  const ox = S0.left + S0.width / 2 - st0.left;
  const oy = S0.top + S0.height / 2 - st0.top;
  stage.style.transformOrigin = `${ox}px ${oy}px`;
  hold.classList.add('cam-hold');

  const startX = T0.left + T0.width / 2;
  const startY = T0.top + T0.height / 2;
  const endX = E.width ? E.left + E.width / 2 : window.innerWidth / 2;
  const endY = E.width ? E.top + E.height / 2 : window.innerHeight / 2;
  const endScale = E.width ? E.width / S0.width : 1;
  // Einschub im (ungezoomten) Garagenbild: Ursprung der Kamera
  const tx = T.left + T.width / 2;
  const ty = T.top + T.height / 2;
  const fox = tx - F.left;
  const foy = ty - F.top;
  const timing = { duration: CAM_TIMING.zoomIn, easing: CAM_EASE, fill: 'forwards' };
  const dur = timing.duration;

  setTimeout(() => setSwitchDetail(true, wrap), dur * 0.25);
  // Schrauben bleiben am Rack zurück: am gelösten Switch blenden sie aus
  wrap.querySelectorAll('.rack-screw').forEach((screw) => screw.animate(
    [{ opacity: 1 }, { opacity: 0, translate: `${screw.classList.contains('tl') || screw.classList.contains('bl') ? -4 : 4}px 3px` }],
    { duration: 260, easing: 'ease-in', fill: 'forwards' }
  ));
  // Switch und Kamera: gekoppelt (gleiche Kurve), direkt vom Einschub ans Ziel
  const fly = stage.animate([
    { transform: `translate(${startX - ox}px, ${startY - oy}px) scale(${T0.width / S0.width})` },
    { transform: `translate(${endX - ox}px, ${endY - oy}px) scale(${endScale})` },
  ], timing);
  frame.style.transformOrigin = `${fox}px ${foy}px`;
  frame.animate([
    { transform: `translate(${startX - tx}px, ${startY - ty}px) scale(${T0.width / T.width})` },
    { transform: `translate(${endX - tx}px, ${endY - ty}px) scale(${(S0.width * endScale) / T.width})` },
  ], timing);
  // Die Garage blendet weich aus, die Irisblende dunkelt dabei nur leicht ab
  const swapAt = CAM_TIMING.viewSwap;
  frame.animate([
    { opacity: 1 },
    { opacity: 1, offset: swapAt * 0.3, easing: 'ease-in-out' },
    { opacity: 0, offset: swapAt },
    { opacity: 0 },
  ], { duration: dur, fill: 'forwards' });
  const iris = createIris();
  moveIris(iris, startX, startY, endX, endY, dur);
  iris.animate([
    { '--iris-r': `${irisReach(startX, startY)}px` },
    { '--iris-r': `${E.width * IRIS_MIN}px` },
  ], { duration: dur, easing: 'ease-in-out', fill: 'both' });
  iris.animate([
    { opacity: 0, easing: 'ease-in-out' },
    { opacity: 1, offset: 0.5, easing: 'ease-in-out' },
    { opacity: 0 },
  ], { duration: dur, fill: 'both' });

  // Garage ausgeblendet: unbemerkt auf die Spielansicht umstellen
  let swapped = false;
  const swap = () => {
    if (swapped) return;
    swapped = true;
    hold.classList.remove('cam-hold');
    showSwitchView(subject.view);
    freezeGameAreaScroll();
    frame.getAnimations().forEach((a) => a.cancel());
    frame.style.transformOrigin = '';
    body.classList.remove('cam-out'); // Bedienelemente gleiten schon herein
  };
  setTimeout(swap, dur * swapAt + 20);

  fly.onfinish = fly.oncancel = () => {
    fly.onfinish = fly.oncancel = null;
    swap(); // falls der Zeitgeber sich verspätet hat
    // der Switch steht schon genau an seinem Platz
    wrap.classList.remove('screws-loose');
    wrap.querySelectorAll('.rack-screw').forEach((screw) => screw.getAnimations().forEach((a) => a.cancel()));
    holder.replaceWith(wrap);
    setSwitchDetail(true, wrap);
    stage.remove();
    iris.remove(); // schon ausgeblendet
    fitRackySwitch();
    if (subject.view === 'panel') {
      startCables();
      // nach der Landung sanft dazu (vorher flog das Panel allein)
      if (!reduceMotion.matches) cableLayerEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
    openViewWindow(subject.view); // nach der Kamerafahrt fährt das Fenster der Ansicht von selbst aus
    setCamLock(false); // sofort klickbar, während die Bedienelemente hereingleiten
    setTimeout(() => {
      body.classList.remove('cam-anim');
      releaseGameAreaScroll();
      garageCam.busy = false;
    }, CAM_TIMING.uiIn - dur * (1 - swapAt));
  };
}

/* ---------- Irisblende der Kamerafahrten ----------
 * #cam-iris liegt bildschirmfüllend über Garage und Bedienelementen, aber unter
 * dem Switch (#cam-stage). Sie verdeckt nie ganz, sondern dunkelt die Umgebung
 * nur leicht ab (Stärke: CSS --iris-dim). Der helle Kreis mit breitem, weichem
 * Verlauf (--iris-r, Mitte --iris-x / --iris-y) wandert mit dem Switch mit:
 *  - Hineinzoomen: zieht sich sanft bis auf IRIS_MIN zusammen
 *  - Rauszoomen: weitet sich wieder über den ganzen Bildschirm
 * Den Wechsel der Ansichten verdeckt das Ein- bzw. Ausblenden der Garage. */
const IRIS_MIN = 0.75; // kleinster Radius als Anteil der Switch-Breite

function createIris() {
  const iris = document.createElement('div');
  iris.id = 'cam-iris';
  document.body.appendChild(iris);
  return iris;
}

// Größter Radius: Abstand zur fernsten Bildschirmecke
function irisReach(x, y) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
}

// Mitte der Blende folgt dem Switch: gleiche Kurve und Dauer, im selben Moment gestartet
function moveIris(iris, x0, y0, x1, y1, dur) {
  iris.animate([
    { '--iris-x': `${x0}px`, '--iris-y': `${y0}px` },
    { '--iris-x': `${x1}px`, '--iris-y': `${y1}px` },
  ], { duration: dur, easing: CAM_EASE, fill: 'both' });
}

/* Schrauben eines Einschubs (Rack-Kopie): über Kreuz eindrehen bzw. lösen.
 * Rückgabe: Dauer in ms. Eindrehen: aus gelöster Lage mit schneller Drehung
 * bis fest, am Ende ein Lichtreflex. Lösen: schnell heraus, bleiben leicht
 * angehoben stehen (.is-loose). */
const SCREW_ORDER = ['tl', 'br', 'tr', 'bl'];
const SCREW_MS = 460;
const SCREW_STAGGER = 85;
const SCREW_OUT_MS = 260;       // Lösen: zügig, die Kamerafahrt schließt direkt an
const SCREW_OUT_STAGGER = 30;

function getScrews(root) {
  return SCREW_ORDER.map((pos) => root.querySelector(`.rack-screw.${pos}`)).filter(Boolean);
}

function playScrewsIn(root, delay = 0) {
  const screws = getScrews(root);
  screws.forEach((screw, i) => {
    screw.classList.remove('is-loose');
    const head = screw.querySelector('b');
    // vom Lösen gehaltenen Endzustand entfernen, sonst bliebe die Schraube locker
    head.getAnimations().forEach((a) => a.cancel());
    screw.querySelector('s').getAnimations().forEach((a) => a.cancel());
    const lx = getComputedStyle(screw).getPropertyValue('--lx').trim() || '0px';
    const at = delay + i * SCREW_STAGGER;
    head.animate([
      { transform: `translate(${lx}, -2px) scale(1.4) rotate(-1080deg)`, opacity: 0, boxShadow: '0 3px 4px rgba(0, 0, 0, 0.55)' },
      { transform: `translate(${lx}, -1px) scale(1.2) rotate(-760deg)`, opacity: 1, offset: 0.18 },
      { transform: 'translate(0px, 0px) scale(1.02) rotate(-20deg)', offset: 0.9 },
      { transform: 'none', opacity: 1, boxShadow: '0 1px 1.5px rgba(0, 0, 0, 0.65)' },
    ], { duration: SCREW_MS, delay: at, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)', fill: 'backwards' });
    screw.querySelector('s').animate([
      { opacity: 0, transform: 'rotate(-40deg)' },
      { opacity: 1, transform: 'rotate(0deg)', offset: 0.4 },
      { opacity: 0, transform: 'rotate(30deg)' },
    ], { duration: 420, delay: at + SCREW_MS - 60, easing: 'ease-out' });
  });
  return screws.length ? delay + (screws.length - 1) * SCREW_STAGGER + SCREW_MS : 0;
}

function playScrewsOut(root) {
  const screws = getScrews(root);
  screws.forEach((screw, i) => {
    const head = screw.querySelector('b');
    const lx = getComputedStyle(screw).getPropertyValue('--lx').trim() || '0px';
    const at = i * SCREW_OUT_STAGGER;
    screw.querySelector('s').animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.3 }, { opacity: 0 }], { duration: 300, delay: at });
    head.animate([
      { transform: 'none', boxShadow: '0 1px 1.5px rgba(0, 0, 0, 0.65)' },
      { transform: 'translate(0px, 0px) scale(1.05) rotate(-300deg)', offset: 0.45 },
      { transform: `translate(${lx}, -1px) scale(1.22) rotate(-760deg)`, boxShadow: '0 2px 3px rgba(0, 0, 0, 0.6)' },
    ], { duration: SCREW_OUT_MS, delay: at, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' });
  });
  return screws.length ? (screws.length - 1) * SCREW_OUT_STAGGER + SCREW_OUT_MS : 0;
}
// Offene Pop-ups, Fenster, Regal und Infokarten schließen (vor dem Rauszoomen)
function closeOverlaysForGarage() {
  if (openModalEl) closeModal();
  if (openDockWindow) setDockWindow(null);
  if (shelf.open) closeShelf();
  if (openInfoCard) closeShopInfo();
  if (isMenuOpen()) setMenuOpen(false);
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
}

// Während der Kamerafahrt: keine Klicks und Tasten (siehe initRack)
let camBlockerEl = null;
function setCamLock(on) {
  if (on && !camBlockerEl) {
    camBlockerEl = document.createElement('div');
    camBlockerEl.id = 'cam-blocker';
    document.body.appendChild(camBlockerEl);
    document.body.classList.add('cam-lock');
    updateTutorial(); // offene Tipp-Box gleich ausblenden, nicht erst beim nächsten Takt
  } else if (!on && camBlockerEl) {
    camBlockerEl.remove();
    camBlockerEl = null;
    document.body.classList.remove('cam-lock');
  }
}

// Kurve (Switch und Garage gekoppelt) und Zeitplan der Kamerafahrten (ms)
const CAM_EASE = 'cubic-bezier(0.5, 0, 0.15, 1)';
const CAM_TIMING = {
  uiOut: 180,      // Rauszoomen: so lange blenden die Bedienelemente aus, dann erscheint die Garage
  viewSwap: 0.72,  // Hineinzoomen: nach diesem Anteil der Fahrt ist die Garage ausgeblendet
  zoomIn: 900,     // Kamerafahrt hinein, direkt an den Platz in der Spielansicht
  zoomOut: 900,    // Kamerafahrt heraus, direkt in den Einschub
  settle: 200,     // Switch steckt, Kopie im Rack übernimmt
  uiIn: 650,       // Bedienelemente gleiten herein
};

/* Zurück zur Garage – Gegenstück zu playGarageZoomIn, eine einzige Bewegung:
 *  1. Der Einschub im Rack wird vorab gemessen (measureGarageTarget). Der echte
 *     Switch wechselt auf eine eigene Ebene (#cam-stage, gleiche Stelle) und
 *     fliegt sofort los, vom Platz in der Spielansicht direkt in den Einschub.
 *     Währenddessen blenden die Bedienelemente zügig aus.
 *  2. Nach CAM_TIMING.uiOut erscheint die Garage hinter ihm: so vergrößert, dass
 *     sein Einschub genau unter ihm liegt, auf derselben Zeitachse und Kurve wie
 *     der Switch. Sie blendet weich ein, die Irisblende weitet sich dabei.
 *  3. Einrasten: Die Kopie im Einschub übernimmt nahtlos, die Schrauben drehen
 *     sich ein, und gleichzeitig kommen die Bedienelemente der Garage herein,
 *     zusammen mit dem Fenster "Basis", das dabei automatisch ausfährt. */
/* Spielbereich während einer Kamerafahrt nicht scrollbar. Die Breite ändert
 * sich dadurch nie: .game-area reserviert den Platz der Scrollleiste immer
 * (scrollbar-gutter: stable). Ohne das erschiene kurz eine Scrollleiste, weil
 * die hinausgleitenden Bedienelemente über den Spielbereich ragen, und Garage
 * und Rack sprängen mitten in der Fahrt zur Seite. */
function freezeGameAreaScroll() {
  const area = document.querySelector('.game-area');
  if (!area) return;
  releaseGameAreaScroll();
  area.style.overflowY = 'hidden';
  // Passt alles hinein, darf die vergrößerte Garage über den Rand ragen (sonst
  // schneidet der Spielbereich sie mitten in der Irisblende gerade ab). Der
  // reservierte Platz der Scrollleiste bleibt als Innenabstand erhalten.
  if (area.scrollTop === 0 && area.scrollHeight <= area.clientHeight + 1) {
    const gutter = area.offsetWidth - area.clientWidth;
    const pad = parseFloat(getComputedStyle(area).paddingRight) || 0;
    area.style.paddingRight = `${pad + gutter}px`;
    area.style.overflow = 'visible';
  }
}
function releaseGameAreaScroll() {
  const area = document.querySelector('.game-area');
  if (!area) return;
  area.style.overflow = '';
  area.style.paddingRight = '';
}

/* Platz des Einschubs in der Garage, gemessen aus der Spielansicht heraus
 * (wie measureSwitchTarget: umstellen, messen, zurückstellen, nichts zu sehen) */
function measureGarageTarget(index) {
  const body = document.body;
  const area = document.querySelector('.game-area');
  const scroll = area ? area.scrollTop : 0;
  body.classList.add('cam-instant');
  garageCam.view = 'rack';
  updateBase();
  // im Patchpanel das Rack gewechselt: Die Nahansicht zeigt jetzt dieses
  if (rackFocus.index !== null) focusRack(index === 'panel' ? getPanelIndex() : getRackOf(index === 'server' ? serverView.at : index === 'device' ? deviceView.at : index), false);
  // das Fenster "Basis" fährt in der Garage aus: seine Spalte gleich mitmessen
  const collapsed = body.classList.contains('shop-collapsed');
  body.classList.add('column-open');
  body.classList.remove('shop-collapsed');
  measureRackMini();
  const { view, copy } = getZoomSubject(index);
  const target = copy ? copy.getBoundingClientRect() : null;
  garageCam.view = view;
  updateBase();
  body.classList.remove('column-open'); // hier ist nie ein Fenster offen (closeOverlaysForGarage)
  body.classList.toggle('shop-collapsed', collapsed);
  void body.offsetWidth;
  body.classList.remove('cam-instant');
  if (area) area.scrollTop = scroll;
  return target && target.width ? target : null;
}

function zoomToGarage() {
  if (!isChapter2() || isGarageOverview() || garageCam.busy || garageMove.running) return false;
  const index = ['panel', 'server', 'device'].includes(garageCam.view) ? garageCam.view : state.rack.main;
  const { wrap, face } = getZoomSubject(index);
  // Kabel bleiben dran und fliegen mit dem Panel (sie sitzen in seinem Element);
  // die Schleife hält an, weg sind sie erst nach der Landung
  if (index === 'panel') freezeCables(); else stopCables();
  garageCam.busy = true;
  closeOverlaysForGarage();
  const motion = uiReady && !reduceMotion.matches && typeof wrap.animate === 'function';
  freezeGameAreaScroll(); // keine Scrollleiste, die während der Fahrt kommt und geht
  const T = motion ? measureGarageTarget(index) : null;
  const S = face.getBoundingClientRect();
  if (!T || !S.width) {
    stopCables();
    garageCam.view = 'rack';
    updateBase();
    setDockWindow('base');
    releaseGameAreaScroll();
    garageCam.busy = false;
    return true;
  }
  setCamLock(true);
  const body = document.body;
  body.classList.add('cam-anim', 'cam-fast');
  void body.offsetWidth;
  body.classList.add('cam-out');

  // Switch auf die Bühne (gleiche Stelle), Platzhalter hält das Layout
  const r = wrap.getBoundingClientRect();
  const holder = document.createElement('div');
  holder.className = 'cam-placeholder';
  holder.style.width = `${r.width}px`;
  holder.style.height = `${r.height}px`;
  wrap.before(holder);
  const stage = document.createElement('div');
  stage.id = 'cam-stage';
  Object.assign(stage.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
  stage.appendChild(wrap);
  body.append(stage);

  // Mitte des Switches (Start) und seines Einschubs (Ziel)
  const path = {
    sx: S.left + S.width / 2, sy: S.top + S.height / 2,
    tx: T.left + T.width / 2, ty: T.top + T.height / 2,
    k: S.width / T.width, // Zoomfaktor: Einschub so groß wie der Switch
  };
  stage.style.transformOrigin = `${path.sx - r.left}px ${path.sy - r.top}px`;
  const dur = CAM_TIMING.zoomOut;
  const fly = stage.animate([
    { transform: 'translate(0px, 0px) scale(1)' },
    { transform: `translate(${path.tx - path.sx}px, ${path.ty - path.sy}px) scale(${1 / path.k})` },
  ], { duration: dur, easing: CAM_EASE, fill: 'forwards' });
  // Irisblende: dunkelt nur leicht ab und weitet sich, während die Garage erscheint
  const iris = createIris();
  moveIris(iris, path.sx, path.sy, path.tx, path.ty, dur);
  iris.animate([
    { '--iris-r': `${S.width * IRIS_MIN}px` },
    { '--iris-r': `${irisReach(path.tx, path.ty)}px` },
  ], { duration: dur, easing: 'ease-in-out', fill: 'both' });
  iris.animate([
    { opacity: 0, easing: 'ease-in-out' },
    { opacity: 1, offset: 0.4, easing: 'ease-in-out' },
    { opacity: 0 },
  ], { duration: dur, fill: 'both' });
  // Details ausblenden, bevor die vereinfachte Kopie im Rack übernimmt
  setTimeout(() => setSwitchDetail(false, wrap), dur * 0.25);
  // Bürstenleiste und Kabel fliegen mit und blenden erst kurz vor der Landung aus
  // (die Kopie im Rack hat ihre eigenen Kabel, aber keine Leiste)
  const guideEl = patchWrapperEl.querySelector('.patch-guide');
  if (index === 'panel') [cableLayerEl, guideEl].forEach((el) => el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0, offset: 0.9 }, { opacity: 0 }], { duration: dur, fill: 'forwards' }));

  let shown = false;
  const show = () => {
    if (shown) return;
    shown = true;
    showGarageBehindSwitch(index, fly, path);
  };
  setTimeout(show, CAM_TIMING.uiOut);
  fly.onfinish = fly.oncancel = () => {
    fly.onfinish = fly.oncancel = null;
    show(); // falls der Zeitgeber sich verspätet hat (z. B. Tab im Hintergrund)
    stopCables(); // erst jetzt: Sie sind mit dem Panel geflogen
    [cableLayerEl, patchWrapperEl.querySelector('.patch-guide')].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    finishGarageZoomOut({ index, stage, iris, holder });
  };
  return true;
}

// Während der Fahrt: auf die Garage umstellen und sie an den Switch koppeln
function showGarageBehindSwitch(index, fly, { sx, sy, tx, ty, k }) {
  const body = document.body;
  garageCam.view = 'rack';
  body.classList.add('cam-instant');
  updateBase();
  setDockWindow('base'); // noch aus dem Bild geschoben (cam-out), gleitet nach der Landung herein
  freezeGameAreaScroll(); // Scrollzustand des endgültigen Layouts, vor dem Messen
  measureRackMini();
  void body.offsetWidth;
  body.classList.remove('cam-instant', 'cam-fast');

  const frame = garageEl.querySelector('.garage-frame');
  const { hold } = getZoomSubject(index);
  if (!frame || !hold) return;
  hold.classList.add('cam-hold'); // der echte Switch steht an dieser Stelle
  const F = frame.getBoundingClientRect();
  const ox = tx - F.left;
  const oy = ty - F.top;
  const dur = CAM_TIMING.zoomOut;
  frame.style.transformOrigin = `${ox}px ${oy}px`;
  const cam = frame.animate([
    { transform: `translate(${sx - tx}px, ${sy - ty}px) scale(${k})` },
    { transform: 'translate(0px, 0px) scale(1)' },
  ], { duration: dur, easing: CAM_EASE, fill: 'backwards' });
  // Garage blendet weich hinter dem Switch ein
  const from = CAM_TIMING.uiOut / dur;
  const fadeIn = frame.animate([
    { opacity: 0 },
    { opacity: 0, offset: from, easing: 'ease-in-out' },
    { opacity: 1, offset: from + 0.45 },
    { opacity: 1 },
  ], { duration: dur, fill: 'backwards' });
  // gleiche Zeitachse wie der Switch: alles ist in jedem Bild gleich weit
  const now = fly.currentTime;
  [cam, fadeIn].forEach((a) => {
    if (fly.startTime !== null) {
      a.startTime = fly.startTime;
      return;
    }
    // Browser hat den Flug noch nicht gestartet (Ruckler): Startzeit nachreichen
    a.currentTime = now;
    fly.ready.then(() => { a.startTime = fly.startTime; }, () => {});
  });
}
function finishGarageZoomOut({ index, stage, iris, holder }) {
  const body = document.body;
  const frame = garageEl.querySelector('.garage-frame');
  frame.style.transformOrigin = '';
  iris.remove(); // schon ausgeblendet
  const slot = rackView.slots[index]; // undefined beim Patchpanel
  const { wrap, hold } = getZoomSubject(index);
  const unitEl = getRackUnitEl(index);
  if (hold) hold.classList.remove('cam-hold'); // Kopie im Einschub übernimmt
  // Montage: die Schrauben drehen sich über Kreuz ein, danach Lichtreflex
  let mountMs = 0;
  const mini = unitEl ? unitEl.querySelector('.rack-mini') : null;
  if (mini) {
    mountMs = playScrewsIn(mini);
    unitEl.animate([{ filter: 'brightness(1.35)' }, { filter: 'none' }], { duration: 420, delay: mountMs - 60, easing: 'ease-out' });
    const tag = slot.el.querySelector('.rack-main-tag');
    if (tag) {
      tag.animate([
        { transform: 'scale(0) rotate(-12deg)', opacity: 0 },
        { transform: 'scale(1.25) rotate(4deg)', opacity: 1, offset: 0.6 },
        { transform: 'none', opacity: 1 },
      ], { duration: 420, delay: mountMs - 40, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' });
    }
  }
  const fade = stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CAM_TIMING.settle, easing: 'ease-out', fill: 'forwards' });
  fade.onfinish = fade.oncancel = () => {
    fade.onfinish = fade.oncancel = null;
    holder.replaceWith(wrap); // zurück an seinen Platz (in der Übersicht verborgen)
    setSwitchDetail(true, wrap);
    wrap.getAnimations().forEach((a) => a.cancel());
    stage.remove();
    setCamLock(false); // Garage ist bedienbar, während die Schrauben noch eindrehen
  };
  // Bedienelemente der Garage kommen sofort; den nächsten Switch kann man
  // auswählen, sobald alles fest sitzt
  body.classList.remove('cam-out');
  setTimeout(() => {
    body.classList.remove('cam-anim');
    releaseGameAreaScroll();
    garageCam.busy = false;
  }, Math.max(CAM_TIMING.uiIn, mountMs));
}
// Kauf im Shop: Rack aufstellen oder Rack-Switch einbauen
// byBytero: Bytero zahlt (baron.js buyWithBytero prüft vorher canByteroPay), nichts wird abgebucht
function buyRackProduct(id, byBytero = false) {
  const item = getShopItem(id);
  if (!item || (!byBytero && getRackProductStatus(item) !== 'affordable')) return false;
  if (item.rack && getRackSwitchCount() >= getPowerSlots()) { // einer zu viel: nichts wird abgebucht
    playBlackout(id);
    return true;
  }
  const price = getItemPrice(item);
  syncRubies();
  playSound('purchase');
  if (!byBytero) state.rubies -= price;
  if (item.rackItem && !isInCellar()) {
    installRack(item.he);
  } else if (item.panelItem && !getOwnedCount(item)) { // das erste dieser Bauart
    if (getPanel()) upgradePanel(item.id);
    else installPanel(item.id);
  } else if (item.batteryItem) { // ins Fach unter der USV (usv.js)
    addBatteries(1);
    saveGame();
    if (isDeviceView()) renderDeviceView();
  } else if (item.diskItem) { // ins Fach unter dem NAS (nas.js)
    const stock = getDiskStock();
    stock[item.diskKind] = (stock[item.diskKind] || 0) + 1;
    saveGame();
    if (isDeviceView()) renderDeviceView();
  } else if (isInCellar() && !item.cableItem) { // Platz selbst aussuchen (racks.js)
    state.rack.store[item.id]++;
    saveGame();
    placeFromStore(item.id);
  } else if (item.cableItem) {
    const { stock } = state.rack.patch;
    stock[item.id] = (stock[item.id] || 0) + 1;
    saveGame();
  } else {
    installRackSwitch(id);
  }
  updateUI();
  return true;
}

// Übersicht zeigen (ein Kauf am Patchpanel führt zurück in die Garage).
// index: Einschub, an dem gleich etwas passiert; ist ein Rack herangezoomt,
// wechselt die Kamera zu seinem Rack, ohne index zur Gesamtansicht
function showRackOverview(index = null) {
  if (isPanelView()) stopCables();
  garageCam.view = 'rack';
  updateBase();
  if (rackFocus.index !== null) focusRack(index === null ? null : getRackOf(index), false);
}

/* ---------- Ein Rack heranzoomen ----------
 * Drei Stufen: Gesamtansicht → Rack (rackFocus.index) → Switch (zoomToUnit).
 * Herangezoomt wird nur die Szene im Rahmen, per transform in Prozent: So passt
 * der Ausschnitt auch, wenn sich die Breite ändert, und die Kamerafahrt zum
 * Switch startet und landet von selbst im herangezoomten Bild. */
const RACK_ZOOM_MS = 650;
const RACK_ZOOM_MAX = 3.2;
const RACK_ZOOM_BAR = 58; // Platz für die Knopfleiste oben im Bild (px)
const rackFocus = { index: null, transform: '', key: '' };
const rackFocusEl = document.getElementById('rack-focus');

function getRackFocusTransform(index) {
  const rack = rackEls[index];
  const w = garageSceneEl.clientWidth;
  const h = garageSceneEl.clientHeight;
  if (!rack || !w || !rack.el.offsetHeight) return '';
  const { offsetLeft: x, offsetTop: y, offsetWidth: rw, offsetHeight: rh } = rack.el;
  const s = Math.min(RACK_ZOOM_MAX, (h * 0.82) / rh, (h - RACK_ZOOM_BAR - 10) / rh, (w * 0.6) / rw);
  if (s <= 1) return '';
  const edge = ((s - 1) / 2) * 100; // weiter reicht die Szene nicht über den Rahmen
  const shift = (center, size, target = size / 2) => Math.max(-edge, Math.min(edge, (target / size - 0.5 - s * (center / size - 0.5)) * 100));
  const middle = Math.max(h / 2, RACK_ZOOM_BAR + (s * rh) / 2); // kleines Bild: unter die Knopfleiste rücken
  return `translate(${shift(x + rw / 2, w).toFixed(3)}%, ${shift(y + rh / 2, h, middle).toFixed(3)}%) scale(${s.toFixed(4)})`;
}

// Das Rack ist anders groß (Fensterbreite): Ausschnitt nachführen
function refreshRackFocus() {
  if (rackFocus.index === null) return;
  const transform = getRackFocusTransform(rackFocus.index);
  if (!transform || transform === rackFocus.transform) return;
  rackFocus.transform = transform;
  garageSceneEl.style.transform = transform;
}

// Rack heranzoomen (null = Gesamtansicht)
function focusRack(index, animate = true) {
  if (index === rackFocus.index) return false;
  if (index !== null) revealHallPlace(index); // Rack in der anderen Reihe der Halle: erst dorthin (halle.js)
  const transform = index === null ? '' : getRackFocusTransform(index);
  if (index !== null && !transform) return false;
  const from = rackFocus.transform || 'translate(0%, 0%) scale(1)';
  rackFocus.index = index;
  rackFocus.transform = transform;
  resetGaragePan(); // setzt die Szene auf den neuen Ausschnitt
  renderRackFocus();
  if (!animate || garageEl.hidden || reduceMotion.matches || typeof garageSceneEl.animate !== 'function') return true;
  garageCam.busy = true;
  garageEl.classList.add('is-zooming');
  const anim = garageSceneEl.animate([{ transform: from }, { transform: transform || 'translate(0%, 0%) scale(1)' }],
    { duration: RACK_ZOOM_MS, easing: 'cubic-bezier(0.45, 0, 0.15, 1)' });
  anim.onfinish = anim.oncancel = () => {
    anim.onfinish = anim.oncancel = null;
    garageCam.busy = false;
    garageEl.classList.remove('is-zooming');
  };
  return true;
}

// Klick im Bild: Zoom-Knopf, Rack-Wechsel, zurück
function requestRackFocus(index) {
  if (placing || garageCam.busy || rackFx.busy || garageMove.running || !isGarageOverview()) return;
  const last = rackFocus.index;
  if (!focusRack(index)) return;
  // Tastatur: Der gedrückte Knopf ist jetzt weg, der nächste übernimmt
  if (index === null) rackEls[last].el.querySelector('.rack-zoom').focus({ preventScroll: true });
  else rackFocusEl.querySelector('.rack-focus-back').focus({ preventScroll: true });
}

// Leiste oben im Bild: zurück zur Gesamtansicht und, bei mehreren, Wechsel zwischen den Racks
function renderRackFocus() {
  if (rackFocus.index !== null && !hasPlace(rackFocus.index)) { // z. B. nach einem Neustart
    rackFocus.index = null;
    rackFocus.transform = '';
    resetGaragePan();
  }
  const { index } = rackFocus;
  const key = `${index}:${getPlaces().join()}`;
  if (rackFocus.key === key) return;
  rackFocus.key = key;
  garageEl.classList.toggle('is-rack-zoom', index !== null);
  rackFocusEl.hidden = index === null;
  rackFocusEl.querySelector('.rack-focus-tabs').innerHTML = getRackTotal() < 2 ? '' : getPlaces()
    .map((i) => `<button type="button" data-rack="${i}" aria-pressed="${i === index}">${getPlaceName(i)}</button>`).join('');
  rackEls.forEach(({ el }, i) => {
    el.classList.toggle('is-focus', i === index);
    el.querySelector('.rack-zoom').setAttribute('aria-label', `${getRackTotal() > 1 ? getRackName(i) : 'Rack'} heranzoomen`);
  });
}

function initRackFocus() {
  garageSceneEl.addEventListener('click', (event) => {
    const zoom = event.target.closest('.rack-zoom');
    if (zoom) {
      requestRackFocus(Number(zoom.dataset.rack));
      return;
    }
    const unit = event.target.closest('.rack-unit');
    if (!unit) return;
    const index = Number(unit.dataset.unit);
    // Herangezoomt ragt das Nachbar-Rack ins Bild: ein Klick darauf wechselt erst hinüber
    if (rackFocus.index !== null && rackFocus.index !== getRackOf(index)) requestRackFocus(getRackOf(index));
    else zoomToUnit(index);
  });
  rackFocusEl.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) requestRackFocus(button.dataset.rack ? Number(button.dataset.rack) : null);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && rackFocus.index !== null && !openModalEl && isGarageOverview()) requestRackFocus(null);
  });
}

// Rack in der Garage. Das größere übernimmt alles, die Einschübe behalten ihre HE.
function installRack(he) {
  const old = state.rack;
  if (!old) {
    state.rack = createRackState(he);
    saveGame();
    updateRack();
    playRackArrive();
    return;
  }
  // Erst die Übersicht mit dem alten Rack, davon ein Bild, dann der Tausch (playRackSwap)
  showRackOverview();
  updateRack();
  const shot = captureRackSwap();
  old.units = old.units.concat(Array(he - old.units.length).fill(null));
  saveGame();
  updateRack();
  playRackSwap(shot);
}

// Beim Ausbau gibt es immer den Preis zurück, den der letzte dieser Bauart gekostet hat.
// So kommt beim Ein- und Ausbauen nie mehr heraus, als hineingesteckt wurde.
function getUnitRefund(modelId) {
  const { prices } = SWITCH_MODELS[modelId];
  return prices[Math.min(Math.max(getOwnedCount(SWITCH_MODELS[modelId]), 1), prices.length) - 1];
}

/* Einschub herausnehmen (nur Spielwerte). Seine schon ausgezahlten Upgrade-Rubys
 * merkt sich rack.recycled: Der nächste Switch derselben Bauart bringt sie nicht
 * noch einmal (createUnitWithRubies), sonst wäre Umbauen eine Ruby-Maschine.
 * War es der Haupt-Switch, muss der Aufrufer gleich einen anderen laden. */
function takeOutUnit(index, share = 1) {
  const { rack } = state;
  saveMainIntoUnit();
  const unit = rack.units[index];
  const refund = Math.floor(getUnitRefund(unit.model) * share); // share: Anteil nach Zustand (bearbeiten.js)
  (rack.recycled[unit.model] = rack.recycled[unit.model] || []).push(unit.rubyCredited);
  rack.units[index] = null;
  state.rubies += refund;
  return refund;
}

// Neuer Einschub samt Ruby-Grundwert; nach einem Ausbau derselben Bauart ohne
function createUnitWithRubies(modelId) {
  const unit = createRackUnit(modelId);
  const list = (state.rack.recycled[modelId] || []).sort((a, b) => a - b);
  if (list.length) {
    unit.rubyCredited = list.pop();
  } else {
    state.rubies += unit.rubyCredited;
    celebrateRubies(unit.rubyCredited);
  }
  return unit;
}

// Einschub verkaufen (Bearbeitungsmodus, bearbeiten.js): Anteil des Kaufpreises nach Zustand, die HE wird frei
function removeRackUnit(index, share = 1) {
  const { rack } = state;
  if (!rack || !rack.units[index] || getRackSwitchCount() < 2) return false;
  if (rackFx.busy || garageCam.busy || garageMove.running) return false;
  syncRubies();
  stopPlacing();
  const ghost = cloneUnit(index);
  const wasMain = rack.main === index;
  const refund = takeOutUnit(index, share);
  if (wasMain) loadUnitIntoMain(rack.units.findIndex(Boolean));
  saveGame();
  rackView.key = null;
  showRackOverview(index);
  updateUI();
  playUnitEject(index, ghost);
  if (!garageEl.hidden) floatGarageGain(getRackEl(index), `+${formatRubies(refund)}`, 'is-ruby');
  return refund;
}

// Bild des Einschubs für die Ausbau-Animation, bevor der Spielstand sich ändert
function cloneUnit(index) {
  const slot = rackView.slots[index];
  return slot ? slot.body.cloneNode(true) : null;
}

// Schrauben heraus, dann gleitet der alte Einschub nach rechts weg
function playUnitEject(index, ghost, then = () => {}) {
  const slot = rackView.slots[index];
  if (!ghost || !slot || garageEl.hidden || reduceMotion.matches || typeof rackEl.animate !== 'function') {
    then();
    return;
  }
  rackFx.busy = true;
  ghost.classList.add('is-ghost');
  ghost.inert = true;
  ghost.style.left = `${slot.body.offsetLeft}px`;
  ghost.style.top = `${slot.body.offsetTop}px`;
  ghost.style.width = getComputedStyle(slot.body).width;
  playSound('slideOut');
  slot.body.classList.add('is-waiting'); // das Neue erst zeigen, wenn die HE frei ist
  slot.el.appendChild(ghost);
  const outMs = playScrewsOut(ghost);
  const anim = ghost.animate([
    { transform: 'translateX(0)', opacity: 1 },
    { transform: 'translateX(-1.5%)', opacity: 1, offset: 0.2 },
    { transform: 'translateX(75%)', opacity: 0 },
  ], { duration: 650, delay: outMs, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)', fill: 'forwards' });
  anim.onfinish = anim.oncancel = () => {
    anim.onfinish = anim.oncancel = null;
    ghost.remove();
    slot.body.classList.remove('is-waiting');
    rackFx.busy = false;
    then();
  };
}

function installRackSwitch(modelId, index = getFreeRackSlot()) {
  if (index < 0) return;
  const unit = createUnitWithRubies(modelId);
  state.rack.units[index] = unit;
  const first = state.rack.main === null;
  if (first) {
    // erster Rack-Switch: wird Haupt-Switch, Startkapital (einmal), Farbwelt bleibt Garage
    if (!state.rack.startGiven) {
      state.rack.startGiven = true;
      state.bits += RACKY_START_BITS; // Startkapital zählt nicht als verdient (keine XP)
    }
    loadUnitIntoMain(index);
    applySwitchTheme();
  }
  saveGame();
  rackView.key = null;
  // Einbau in der Garagen-Übersicht zeigen; den ersten danach gleich heranzoomen
  showRackOverview(index);
  playUnitInsert(index);
  if (first) setTimeout(() => {
    if (garageCam.view === 'rack' && state.rack && state.rack.main === index) zoomToUnit(index);
  }, reduceMotion.matches ? 0 : 1650); // nach Einschub + Verschraubung
}


// Rack aufbauen (einmal je Größe) und je Einschub füllen (nur bei Änderung)
function buildRackSlots() {
  const total = state.rack.units.length;
  if (rackView.slots.length === total) return;
  rackEls.forEach(({ bay }) => { bay.textContent = ''; });
  rackView.slots = [];
  rackView.key = null;
  for (let i = 0; i < total; i++) {
    const el = document.createElement('div');
    el.className = 'rack-slot';
    el.dataset.he = String(getHeOf(i));
    el.innerHTML = '<span class="rack-ear" aria-hidden="true"></span><div class="rack-slot-body"></div><span class="rack-ear" aria-hidden="true"></span>';
    rackEls[getRackOf(i)].bay.appendChild(el);
    rackView.slots.push({ el, body: el.querySelector('.rack-slot-body') });
  }
}

// Einschub in der Garagen-Übersicht (Knopf: auswählen und heranzoomen).
// Das Bild ist eine verkleinerte Kopie des echten Racky (buildRackMini).
function rackUnitHtml(unit, index, isMain) {
  const model = SWITCH_MODELS[unit.model];
  return `<button type="button" class="rack-unit${isMain ? ' is-main' : ''}" data-unit="${index}" aria-label="${model.name} in ${getHeText(index)} auswählen">
    <span class="rack-unit-hint"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5"/></svg>Auswählen</span>
  </button>`;
}

function renderRack() {
  const rack = state.rack;
  const show = state.chapter === 2 && Boolean(rack);
  if (rackEl.hidden === show) rackEl.hidden = !show;
  garageEl.classList.toggle('has-rack', show);
  rackEls.forEach(({ el }, i) => {
    const on = show && hasPlace(i);
    if (i && el.hidden === on) el.hidden = !on;
    if (i) garageEl.classList.toggle(`has-rack${i + 1}`, on);
  });
  renderRackFocus();
  garageEl.classList.toggle('has-more-racks', show && getRackTotal() > 1);
  if (!show) return;
  buildRackSlots();
  // ab 6 HE: edles Grau mit Typenschild (CSS .rack.is-noble), das kleine bleibt schlicht
  const heCounts = rackEls.map(() => 0);
  rack.units.forEach((_, i) => { heCounts[getRackOf(i)] += 1; });
  rackEls.forEach(({ el }, i) => {
    const noble = heCounts[i] >= RACK6_PRODUCT.he;
    if (el.classList.contains('is-noble') !== noble) el.classList.toggle('is-noble', noble);
    // Hochrack in der Halle (beide Hälften stehen): Silber statt Grau
    const silver = getSite() === 'jungle' && HALL_COLUMNS.some((col) => col.includes(i) && col.every((place) => hasPlace(place)));
    if (el.classList.contains('is-silver') !== silver) el.classList.toggle('is-silver', silver);
    const cap = el.querySelector('.rack-cap');
    if (noble && cap.dataset.label !== `${heCounts[i]} HE`) cap.dataset.label = `${heCounts[i]} HE`;
  });
  const key = JSON.stringify([rack.servers, (rack.devices || []).map((device) => `${device.type}:${device.at}`), rack.main, getPortCount(), rack.units.map((unit) => unit && `${unit.model}:${getUnitPortCount(unit)}:${unit.vlans ? unit.vlans.join('') : ''}`)]);
  if (rackView.key !== key) {
    rackView.key = key;
    rackView.rates = [];
    rackView.heH = 0;
    rack.units.forEach((unit, i) => {
      const slot = rackView.slots[i];
      slot.el.classList.toggle('is-main', i === rack.main);
      slot.el.classList.toggle('is-empty', !unit);
      const oldTag = slot.el.querySelector('.rack-main-tag');
      if (i === rack.main && !oldTag) {
        const tag = document.createElement('span');
        tag.className = 'rack-main-tag';
        tag.title = 'Haupt-Switch';
        tag.innerHTML = '<b>★</b><i>Haupt-Switch</i>'; // bei mehreren Racks nur der Stern (CSS)
        slot.el.appendChild(tag);
      } else if (i !== rack.main && oldTag) {
        oldTag.remove();
      }
      slot.body.innerHTML = unit
        ? rackUnitHtml(unit, i, i === rack.main)
        : '<span class="rack-blank"></span>';
      if (unit) slot.body.firstElementChild.prepend(buildRackMini(unit, i === rack.main));
    });
    renderRackServers();
    renderRackDevices();
  }
  measureRackMini();
  renderPanel(); // weiße HE mit Kundenkabeln
  // Leistung je Einschub (mit Errungenschafts-Bonus), Haupt-Switch live
  const shared = getSharedRateFactor();
  rack.units.forEach((unit, i) => {
    if (!unit) return;
    const text = formatRate(i === rack.main ? getMainBitsPerSecond() : unit.rate * shared);
    if (rackView.rates[i] === text) return;
    rackView.rates[i] = text;
    const el = rackView.slots[i].body.querySelector('.rack-unit-rate');
    if (el) el.textContent = text;
  });
}

/* Verkleinerte Kopie des Racky für einen Einschub: gleiches Markup wie der
 * echte Switch (#switch), ohne IDs, mit den Werten dieses Einschubs. Der
 * Haupt-Switch sieht im Rack also genauso aus wie herangezoomt. */
function buildRackMini(unit, isMain) {
  const model = SWITCH_MODELS[unit.model];
  const ports = isMain ? getPortCount() : getUnitPortCount(unit);
  const mini = document.createElement('span');
  mini.className = 'switch rack-mini';
  mini.dataset.model = unit.model;
  mini.setAttribute('aria-hidden', 'true');
  mini.innerHTML = switchEl.innerHTML;
  mini.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  mini.querySelectorAll('.switch-heat-tint, .switch-shine, .port-gold').forEach((el) => el.remove());
  mini.querySelectorAll('.just-added').forEach((el) => el.classList.remove('just-added'));
  mini.querySelector('.switch-name').textContent = model.name;
  // Port-LEDs gibt es nur am großen Switch: Hier sähe man sie kaum, und jede
  // blinkende LED kostet Leistung. Ihr Platz bleibt frei (CSS .rack-mini .port-leds)
  mini.querySelectorAll('.port-leds').forEach((el) => { el.textContent = ''; });
  mini.querySelectorAll('.port-slot').forEach((slot, p) => {
    if (p >= model.ports) {
      slot.remove();
      return;
    }
    slot.hidden = false;
    slot.classList.toggle('active', p < ports);
    slot.dataset.vlan = unit.vlans ? unit.vlans[p] || 0 : 0;
  });
  const sfp = mini.querySelector('.sfp-row');
  if (sfp) sfp.remove(); // im Rack nie zu sehen
  const values = mini.querySelectorAll('.display-value');
  if (values.length === 3) {
    values[0].textContent = `${ports} / ${model.ports}`;
    if (!isMain) values[1].textContent = formatRate(ports ? (unit.rate * getSharedRateFactor()) / ports : 0);
    values[2].classList.add('rack-unit-rate');
  }
  return mini;
}

/* Racky im Spielbereich: immer im festen Design (RACKY_DESIGN_W) gezeichnet und
 * bei wenig Platz als Ganzes verkleinert (CSS --racky-s / --racky-h). So hat er
 * auf jedem Bildschirm dieselben Proportionen wie seine Kopie im Rack. */
const rackyFit = { s: 0, h: 0 };
function fitRackySwitch() {
  if (!getSwitchModel().rack) {
    if (rackyFit.s) {
      rackyFit.s = 0;
      rackyFit.h = 0;
      wrapperEl.style.removeProperty('--racky-s');
      wrapperEl.style.removeProperty('--racky-h');
    }
    return;
  }
  const parent = wrapperEl.parentNode;
  if (!parent || parent.id === 'cam-stage') return; // während der Kamerafahrt nichts ändern
  const h = switchEl.offsetHeight; // ungeskalierte Höhe
  const cs = getComputedStyle(parent);
  const avail = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 48; // Platz für die Rack-Winkel
  if (!h || avail <= 0) return;
  const s = Math.min(1, avail / RACKY_DESIGN_W);
  if (Math.abs(s - rackyFit.s) > 0.00005 || h !== rackyFit.h) {
    rackyFit.s = s;
    rackyFit.h = h;
    wrapperEl.style.setProperty('--racky-s', s.toFixed(4));
    wrapperEl.style.setProperty('--racky-h', String(h));
  }
}

// HE-Höhe = Höhe des flachen Racky bei RACKY_DESIGN_W; Skalierung der Kopien
/* Leistung: Im Rack ist ein Port nur ein paar Pixel breit, gebaut ist er aber
 * aus fünf Elementen (LEDs, Buchse, Pins, Nummer). Sobald die Kopie im Bild
 * steht, wird ihre Portreihe einmal vermessen und durch eine Zeichenfläche
 * ersetzt: Buchsen an genau denselben Stellen, Rand in VLAN-Farbe, freie
 * Plätze mit Blende. Die Reihe behält ihre Höhe, der Einschub bleibt gleich. */
const RACK_MINI_PX = 0.4; // Auflösung der Zeichenfläche je Design-Pixel (im Rack ~0,19)
const VLAN_RIM = { 1: '#38bdf8', 2: '#4ade80', 3: '#fb923c' };
function liteRackMini(mini) {
  const row = mini.querySelector('.port-row');
  if (!row || !row.offsetWidth) return false; // noch nicht im Bild: später
  const rowBox = row.getBoundingClientRect();
  const scale = rowBox.width / row.offsetWidth; // Verkleinerung des Racks
  const ports = [...row.querySelectorAll('.port-slot')].map((slot) => {
    const r = slot.querySelector('.rj45').getBoundingClientRect();
    return {
      x: (r.left - rowBox.left) / scale, y: (r.top - rowBox.top) / scale,
      w: r.width / scale, h: r.height / scale,
      on: slot.classList.contains('active'), vlan: Number(slot.dataset.vlan) || 0,
    };
  });
  const w = row.offsetWidth;
  const h = row.offsetHeight;
  const canvas = document.createElement('canvas');
  canvas.className = 'rack-mini-ports';
  canvas.width = Math.ceil(w * RACK_MINI_PX);
  canvas.height = Math.ceil(h * RACK_MINI_PX);
  const ctx = canvas.getContext('2d');
  ctx.scale(RACK_MINI_PX, RACK_MINI_PX);
  ports.forEach((p) => {
    ctx.beginPath();
    // Rand wie im CSS innen (border-box): Linie 1 Design-Pixel nach innen
    if (ctx.roundRect) ctx.roundRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2, 2);
    else ctx.rect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    if (p.on) { // wie .rj45: dunkel, Rand (VLAN-Farbe mit Schein), Pins, Einkerbung
      ctx.fillStyle = '#030407';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = VLAN_RIM[p.vlan] || '#5a6272';
      ctx.shadowColor = VLAN_RIM[p.vlan] ? `${VLAN_RIM[p.vlan]}8c` : 'transparent';
      ctx.shadowBlur = VLAN_RIM[p.vlan] ? 5 * RACK_MINI_PX : 0;
      ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(184, 145, 58, 0.45)'; // Pins: Streifen wie .rj45-pins, gemittelt
      ctx.fillRect(p.x + p.w * 0.17, p.y + p.h * 0.14, p.w * 0.66, p.h * 0.24);
      ctx.fillStyle = '#242932';
      ctx.fillRect(p.x + p.w * 0.33, p.y + p.h * 0.79, p.w * 0.34, p.h * 0.21);
      return;
    } else {
      const fill = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      fill.addColorStop(0, '#2c323c');
      fill.addColorStop(1, '#20252d');
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#3a4150';
    }
    ctx.stroke();
  });
  row.style.height = `${h}px`; // Höhe festhalten (border-box), Breite kommt vom Gehäuse
  row.replaceChildren(canvas);
  mini.dataset.lite = '';
  return true;
}

function measureRackMini() {
  const mini = rackEls.map(({ bay }) => bay.querySelector('.rack-mini')).find(Boolean);
  if (!mini) return;
  // erst messen (volle Kopie), dann leicht machen: die Höhe bleibt dieselbe
  const h = mini.offsetHeight;
  rackEls.forEach(({ bay }) => bay.querySelectorAll('.rack-mini:not([data-lite])').forEach(liteRackMini));
  if (h && h !== rackView.heH) {
    rackView.heH = h;
    rackEls.forEach(({ el }) => {
      el.style.setProperty('--he-w', String(RACKY_DESIGN_W));
      el.style.setProperty('--he-h', String(h));
    });
  }
  const body = mini.closest('.rack-slot-body');
  // Layout-Breite mit Nachkommastellen (clientWidth rundet: im kleinen Rack sichtbar)
  const w = body && body.clientWidth ? parseFloat(getComputedStyle(body).width) : 0;
  const k = w / RACKY_DESIGN_W;
  if (k && Math.abs(k - (rackView.k || 0)) > 0.00002) {
    rackView.k = k;
    rackEls.forEach(({ el }) => el.style.setProperty('--rack-k', k.toFixed(5)));
    refreshRackFocus();
  }
}

const GARAGE_CAPTIONS = {
  empty: '<b>Deine erste Basis.</b> Noch ist die alte Garage leer – aber hier beginnt dein eigenes Rechenzentrum.',
  rack: '<b>Dein Rack steht!</b> Jetzt fehlt nur noch ein Switch – den SculptNet Racky V1 gibt es im Shop.',
  running: '<b>Wähle einen Switch aus.</b> Die Kamera zoomt hinein, dann kannst du ihn klicken und ausbauen – alle anderen produzieren weiter.',
  editing: '<b>Bearbeitungsmodus.</b> Umbauen kostet nichts. Verkaufen bringt je nach Zustand 100, 75 oder 50 % des aktuellen Preises.',
};

// Im Spieltakt (über updateBase): Rack und Bildunterschrift
function updateRackPriceNote() {
  const factor = state.rack && !isSwitchGone() ? getRackPriceFactor() : 1;
  const text = factor > 1 ? `Einschub in ${getHeText(state.rack.main)}: Upgrades kosten hier das ${factor.toLocaleString('de-DE')}-Fache.` : '';
  if (rackView.priceNote === text) return;
  rackView.priceNote = text;
  rackPriceNoteEl.textContent = text;
  rackPriceNoteEl.hidden = !text;
}

// Neue Stufe des Rack-Bonus: Banner (beim Laden still)
function checkRackBonus() {
  const bonus = getRackBonus();
  const before = rackView.bonus;
  rackView.bonus = bonus;
  if (before === undefined || bonus <= before || !uiReady) return;
  if (bonus === 0) return;
  const step = RACK_BONUS.find((item) => item.bonus === bonus);
  showAchievementToast({
    icon: 'bolt', kicker: 'Rack-Bonus erreicht', dock: 'base',
    name: step.servers ? `${step.switches} Switches und ${serversText(step.servers)}` : `${step.switches} Switches mit je ${step.ports} Ports`, rewardText: `Ganzes Rack ${formatBonus(bonus)} Produktion`,
  });
}

function updateRack() {
  renderRack();
  updateFuseBox();
  updateCellarHeat();
  updateRackPriceNote();
  checkRackBonus();
  const caption = !state.rack ? 'empty' : state.rack.main === null ? 'rack' : isEditing() ? 'editing' : 'running';
  if (garageCaptionEl.dataset.mode !== caption) {
    garageCaptionEl.dataset.mode = caption;
    garageCaptionEl.innerHTML = GARAGE_CAPTIONS[caption];
  }
}

/* ----- Rack-Tausch: altes Rack raus, neues rein (etwa 5 s) -----
 * Am Spielstand ändert sich nichts Besonderes (installRack hängt HE an), das hier
 * ist nur das Bild: Die Hardware löst sich als Block und schwebt nach vorn (keine
 * Fläche daneben nötig, klappt auch zwischen Nachbar-Racks), dahinter verblasst
 * das alte Rack, das neue setzt auf, dann fährt der Block zurück und die
 * Einschübe werden festgeschraubt. Ein Klick in die Garage überspringt.
 * Bilder: zwei Kopien des alten Racks (nur Rahmen / nur Inhalt), vor dem
 * Spielstandwechsel gemacht (captureRackSwap). */
const RACK_SWAP = { lift: 1100, oldOut: [1100, 800], newIn: [1900, 1000], back: [3000, 1300] };
const rackSwap = { run: null };

function captureRackSwap(el = rackEl) {
  if (garageEl.hidden || reduceMotion.matches || typeof el.animate !== 'function') return null;
  const copy = (cls) => {
    const clone = el.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
    clone.classList.add('rack-swap', cls);
    clone.classList.remove('is-focus');
    clone.setAttribute('aria-hidden', 'true');
    clone.inert = true;
    return clone;
  };
  return { el, frame: copy('is-swap-frame'), load: copy('is-swap-load') };
}

// also: weitere Teile des neuen Racks (Halle: die obere Hälfte des Hochracks), blenden mit ein
function playRackSwap(shot, also = []) {
  if (!shot) return;
  const { el, frame, load } = shot;
  el.before(frame);
  el.after(load);
  [el, ...also].forEach((part) => part.classList.add('is-swap-new'));
  rackFx.busy = true;
  const dy = el.offsetTop - frame.offsetTop; // Rack wächst nach oben: der Inhalt sitzt danach so viel höher
  const anims = [];
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const play = (target, keys, opts) => {
    const anim = target.animate(keys, { fill: 'both', ...opts });
    anims.push(anim);
    return anim;
  };
  const lifted = 'translate(0, -6%) scale(1.12)';
  // 1. Block löst sich und schwebt nach vorn
  play(load, [
    { transform: 'none', filter: 'drop-shadow(0 0 0 rgba(0, 0, 0, 0))' },
    { transform: lifted, filter: 'drop-shadow(0 18px 16px rgba(0, 0, 0, 0.55))' },
  ], { duration: RACK_SWAP.lift, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
  playSound('tap');
  // 2. Altes Rack verblasst und sackt leicht ab
  play(frame, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(2%)' }],
    { delay: RACK_SWAP.oldOut[0], duration: RACK_SWAP.oldOut[1], easing: 'ease-in' });
  // 3. Neues Rack setzt auf: dumpf, mit Staub und Ruck
  // in px, damit beide Hälften eines Hochracks genau gleich weit fallen
  const drop = Math.max(6, Math.round(el.offsetHeight * 0.05));
  [el, ...also].forEach((part) => play(part, [
    { opacity: 0, transform: `translateY(${-drop}px)` },
    { opacity: 1, transform: 'translateY(0)', offset: 0.7, easing: 'ease-out' },
    { opacity: 1, transform: `translateY(${-Math.round(drop * 0.12)}px)`, offset: 0.85 },
    { opacity: 1, transform: 'none' },
  ], { delay: RACK_SWAP.newIn[0], duration: RACK_SWAP.newIn[1], easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' }));
  const landAt = RACK_SWAP.newIn[0] + RACK_SWAP.newIn[1] * 0.7;
  const dust = document.createElement('span');
  dust.className = 'rack-swap-dust';
  el.appendChild(dust);
  play(dust, [
    { opacity: 0, transform: 'scaleX(0.5)' },
    { opacity: 1, transform: 'scaleX(1)', offset: 0.25 },
    { opacity: 0, transform: 'scaleX(1.35) translateY(-30%)' },
  ], { delay: landAt, duration: 900, easing: 'ease-out' });
  play(garageEl.querySelector('.garage-frame'), [{ translate: '0 0' }, { translate: '0 3px' }, { translate: '0 -2px' }, { translate: '0 0' }],
    { delay: landAt, duration: 260, fill: 'none' });
  at(landAt, () => playSound('land'));
  // 4. Block fährt zurück an seinen Platz im neuen Rack
  play(load, [
    { transform: lifted, filter: 'drop-shadow(0 18px 16px rgba(0, 0, 0, 0.55))' },
    { transform: `translate(0, ${dy}px) scale(1.015)`, offset: 0.85, filter: 'drop-shadow(0 3px 3px rgba(0, 0, 0, 0.3))' },
    { transform: `translate(0, ${dy}px)`, filter: 'drop-shadow(0 0 0 rgba(0, 0, 0, 0))' },
  ], { delay: RACK_SWAP.back[0], duration: RACK_SWAP.back[1], easing: 'cubic-bezier(0.45, 0, 0.2, 1)', composite: 'replace' });
  const seatAt = RACK_SWAP.back[0] + RACK_SWAP.back[1];
  const end = (skip) => {
    if (rackSwap.run !== run) return;
    rackSwap.run = null;
    timers.forEach(clearTimeout);
    anims.forEach((anim) => anim.cancel());
    frame.remove();
    load.remove();
    dust.remove();
    [el, ...also].forEach((part) => part.classList.remove('is-swap-new'));
    document.removeEventListener('pointerdown', onSkip, true);
    if (skip) {
      rackFx.busy = false;
      return;
    }
    // Festschrauben, danach ein Lichtreflex übers ganze Rack
    playSound('diskIn');
    let screwMs = 0;
    el.querySelectorAll('.rack-mini').forEach((mini, i) => { screwMs = Math.max(screwMs, playScrewsIn(mini, i * 90)); });
    [el, ...also].forEach((part) => part.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.25)', offset: 0.3 }, { filter: 'brightness(1)' }],
      { delay: Math.max(0, screwMs - 200), duration: 600, easing: 'ease-out' }));
    setTimeout(() => { rackFx.busy = false; }, screwMs + 200);
  };
  const onSkip = (event) => {
    if (!garageEl.contains(event.target)) return;
    event.stopPropagation();
    event.preventDefault();
    end(true);
  };
  const run = { end };
  rackSwap.run = run;
  document.addEventListener('pointerdown', onSkip, true);
  at(seatAt, () => end(false));
}

// Rack wird aufgestellt: senkt sich auf den Platz, kurzes Rütteln
function playRackArrive(el = rackEl) {
  if (reduceMotion.matches || typeof el.animate !== 'function') return;
  rackFx.busy = true;
  playSound('land');
  const anim = el.animate([
    { transform: 'translateY(-120%)', opacity: 0 },
    { transform: 'translateY(0)', opacity: 1, offset: 0.6, easing: 'ease-out' },
    { transform: 'translateY(-3%)', offset: 0.75 },
    { transform: 'translateY(0)' },
  ], { duration: 900, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' });
  anim.onfinish = anim.oncancel = () => { rackFx.busy = false; };
  garageEl.querySelector('.garage-frame').animate(
    [{ translate: '0 0' }, { translate: '0 3px' }, { translate: '0 -2px' }, { translate: '0 0' }],
    { duration: 260, delay: 520 }
  );
}

/* ----- Stromausfall: der eine Switch zu viel -----
 * Der fünfte Racky gleitet hinein, der Sicherungskasten springt auf Rot, das
 * Licht flackert, dann knallt es und alles ist dunkel. Im Dunkeln kommt der
 * Switch wieder heraus, danach geht das Licht an. Am Spielstand ändert sich nur
 * state.garage.blackoutAt: Es wird nichts abgebucht, und die Produktion läuft weiter. */
// Text im Dunkeln: [Titel, Zeile]. Der erste erklärt, danach geht es reihum mit den anderen
const BLACKOUT_FIRST = ['Klack.', 'Zu viel Strom für eine einzige Steckdose.'];
const BLACKOUT_JOKES = [
  ['Schon wieder?', 'Die Physik hat sich seit vorhin nicht geändert.'],
  ['Mutig.', 'Nicht klug, aber mutig.'],
  ['Überraschung!', 'Also für dich. Für sonst niemanden.'],
  ['Romantisch.', 'Jetzt fehlen nur noch Kerzen.'],
  ['4 + 1 = dunkel', 'Mathe kann so einfach sein.'],
  ['Hast du es mal mit Aus- und Einschalten probiert?', 'Ach so. Hast du gerade.'],
  ['Die Nachbarn klatschen.', 'Aber nur, damit das Licht wieder angeht.'],
  ['Dark Mode aktiviert.', 'Diesmal in echt.'],
  ['Diesmal klappt es bestimmt!', 'Hat es nicht.'],
  ['Die Sicherung hat gekündigt.', 'Grund: du.'],
  ['Stromsparen: 10 von 10.', 'Alles andere: 2 von 10.'],
  ['Wer hat das Licht ausgemacht?', 'Wir wissen beide, wer das war.'],
  ['Ruhe in Frieden, Sicherung.', 'Sie wurde 4 Switches alt.'],
  ['Der Elektriker weint.', 'Leise, im Dunkeln, so wie du.'],
  ['Hartnäckig bist du ja.', 'Die Steckdose aber auch.'],
];
const blackoutEl = document.getElementById('garage-blackout');
function playBlackout(modelId) {
  const first = !state.garage.blackoutAt; // Erklärung und Ausblick auf den Keller nur beim ersten Mal
  if (openDockWindow) setDockWindow(null);
  showRackOverview();
  const index = getFreeRackSlot();
  const slot = rackView.slots[index];
  const count = first ? 0 : Math.max(1, state.garage.blackouts || 0); // bisherige Ausfälle
  const [title, line] = first ? BLACKOUT_FIRST : BLACKOUT_JOKES[(count - 1) % BLACKOUT_JOKES.length];
  blackoutEl.querySelector('.blackout-text b').textContent = title;
  blackoutEl.querySelector('.blackout-text span').textContent = line;
  const trip = () => {
    playSound('blackout');
    state.garage.blackoutAt = Date.now();
    state.garage.blackouts = count + 1;
    saveGame();
  };
  const done = () => {
    blackoutRunning = false; // Musik blendet wieder ein (musik.js)
    garageEl.classList.remove('is-overload', 'is-dark', 'is-light-on');
    blackoutEl.className = 'garage-blackout';
    rackView.key = null; // HE wieder leer zeichnen
    rackFx.busy = false;
    garageCam.busy = false;
    setCamLock(false);
    updateUI();
    updateBase();
    checkAchievements(); // „Profi am Werk“ und „Lernresistent“, erst wenn das Licht wieder an ist
    if (!first) return;
    setDockWindow('base'); // dort steht jetzt der Ausblick auf den Keller
  };
  if (garageEl.hidden || !slot || reduceMotion.matches || typeof rackEl.animate !== 'function') {
    trip();
    done();
    return;
  }
  setCamLock(true);
  garageCam.busy = true;
  blackoutRunning = true; // Musik blendet aus (musik.js)
  const unit = createRackUnit(modelId); // nur fürs Bild, nie im Spielstand
  slot.el.classList.remove('is-empty');
  slot.body.innerHTML = rackUnitHtml(unit, index, false);
  slot.body.firstElementChild.prepend(buildRackMini(unit, false));
  playUnitInsert(index);
  const at = (ms, fn) => setTimeout(fn, ms);
  at(1300, () => {
    rackFx.busy = true;
    garageEl.classList.add('is-overload');
  });
  at(2500, () => {
    trip();
    garageEl.classList.add('is-dark');
    blackoutEl.classList.add('is-bang');
    playFuseSparks();
    garageEl.querySelector('.garage-frame').animate(
      [{ translate: '0 0' }, { translate: '-5px 3px' }, { translate: '4px -3px' }, { translate: '-2px 2px' }, { translate: '0 0' }],
      { duration: 320 }
    );
  });
  at(3300, () => blackoutEl.classList.add('is-text'));
  at(5000, () => {
    slot.body.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(70%)', opacity: 0 }],
      { duration: 800, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)', fill: 'forwards' });
  });
  at(6500, () => { // Zeit zum Lesen
    blackoutEl.classList.remove('is-text');
    slot.body.innerHTML = '<span class="rack-blank"></span>';
    slot.body.getAnimations().forEach((anim) => anim.cancel());
  });
  at(6900, () => {
    garageEl.classList.remove('is-overload', 'is-dark');
    garageEl.classList.add('is-light-on'); // Lampe flackert an wie nach dem Einzug
    blackoutEl.classList.remove('is-bang');
  });
  at(8400, done);
}

// Funken aus dem Sicherungskasten
function playFuseSparks() {
  for (let i = 0; i < 16; i++) {
    const el = document.createElement('i');
    blackoutEl.querySelector('.blackout-sparks').appendChild(el);
    const angle = -Math.PI * Math.random();
    const reach = 30 + Math.random() * 70;
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach * 0.8;
    el.animate([
      { transform: 'translate(0, 0) scale(1.4)', opacity: 1 },
      { transform: `translate(${x}px, ${y}px) scale(1)`, opacity: 1, offset: 0.35, easing: 'ease-in' },
      { transform: `translate(${x * 1.35}px, ${y + 110}px) scale(0.3)`, opacity: 0 },
    ], { duration: 700 + Math.random() * 600, easing: 'ease-out' }).onfinish = () => el.remove();
  }
}

// Sicherungskasten an der Wand: ein Balken je Switch, der oberste ist Überlast
function updateFuseBox() {
  const count = getRackSwitchCount();
  document.querySelectorAll('#garage-fuse-bars rect').forEach((bar, i) => {
    bar.classList.toggle('is-on', i < count);
    bar.classList.toggle('is-full', count >= getPowerSlots() && i < count);
  });
  // Starkstromkasten im Keller: eine Lampe je belegter HE
  const used = getRackSize() - getFreeRackSlotCount();
  document.querySelectorAll('#cellar-power-leds circle').forEach((led, i) => led.classList.toggle('is-on', i < used));
}

// Einschub gleitet von rechts in seine HE, das Rack ruckelt beim Einrasten
function playUnitInsert(index) {
  if (reduceMotion.matches || typeof rackEl.animate !== 'function') return;
  const slot = rackView.slots[index];
  if (!slot) return;
  rackFx.busy = true;
  playSound('slideIn');
  const anim = slot.body.animate([
    { transform: 'translateX(70%)', opacity: 0 },
    { transform: 'translateX(-2%)', opacity: 1, offset: 0.8 },
    { transform: 'translateX(0)' },
  ], { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  // danach anschrauben; erst dann ist der Einschub auswählbar
  const mini = slot.body.querySelector('.rack-mini');
  const screwMs = mini ? playScrewsIn(mini, 640) : 0;
  setTimeout(() => { rackFx.busy = false; }, Math.max(700, screwMs));
  anim.oncancel = () => { rackFx.busy = false; };
  getRackEl(index).animate(
    [{ translate: '0 0' }, { translate: '2px 0' }, { translate: '-1px 0' }, { translate: '0 0' }],
    { duration: 220, delay: 520 }
  );
}

/* ---------- Garage mit der Maus verschieben ----------
 * Bei gedrückter Maustaste folgt die Szene (#garage-scene) dem Zeiger ein
 * Stück, der Rahmen bleibt stehen. Sie zoomt dabei leicht heran (PAN_ZOOM);
 * verschoben wird höchstens um den so gewonnenen Rand, daher ist nie eine
 * leere Kante zu sehen. Zum Rand hin wird es zäher. Beim Loslassen gleitet
 * alles zurück in die Standardansicht. Erst ab PAN_START_PX gilt es als
 * Ziehen, darunter bleibt es ein Klick auf den Einschub. */
const PAN_ZOOM = 1.2;       // Vergrößerung beim Ziehen = Spielraum (je Seite 10 % der Breite/Höhe)
const PAN_START_PX = 5;
const PAN_FOLLOW_MS = 70;   // Trägheit beim Ziehen
const PAN_RETURN_MS = 130;  // Zurückgleiten nach dem Loslassen
const garageSceneEl = document.getElementById('garage-scene');
const garageFrameEl = garageSceneEl.parentNode;
const garagePan = { pointer: null, dragging: false, startX: 0, startY: 0, dx: 0, dy: 0, x: 0, y: 0, s: 1, tau: PAN_RETURN_MS, raf: 0, last: 0 };

function stepGaragePan(now) {
  const pan = garagePan;
  const w = garageFrameEl.clientWidth;
  const h = garageFrameEl.clientHeight;
  const room = (PAN_ZOOM - 1) / 2;
  const soft = (delta, limit) => (limit ? limit * Math.tanh(delta / limit) : 0);
  const tx = pan.dragging ? soft(pan.dx, w * room) : 0;
  const ty = pan.dragging ? soft(pan.dy, h * room) : 0;
  const ts = pan.dragging ? PAN_ZOOM : 1;
  const k = 1 - Math.exp(-Math.min(64, Math.max(0, now - pan.last)) / pan.tau);
  pan.last = now;
  pan.s += (ts - pan.s) * k;
  const edge = (pan.s - 1) / 2; // so weit reicht die Szene gerade über den Rahmen
  pan.x = Math.max(-w * edge, Math.min(w * edge, pan.x + (tx - pan.x) * k));
  pan.y = Math.max(-h * edge, Math.min(h * edge, pan.y + (ty - pan.y) * k));
  if (!pan.dragging && pan.s - 1 < 0.0005) {
    resetGaragePan();
    return;
  }
  garageSceneEl.style.transform = `translate(${pan.x.toFixed(2)}px, ${pan.y.toFixed(2)}px) scale(${pan.s.toFixed(4)})`;
  pan.raf = requestAnimationFrame(stepGaragePan);
}

function runGaragePan() {
  if (garagePan.raf) return;
  garagePan.last = performance.now();
  garagePan.raf = requestAnimationFrame(stepGaragePan);
}

// Sofort in die Standardansicht (vor dem Messen einer Kamerafahrt)
function resetGaragePan() {
  cancelAnimationFrame(garagePan.raf);
  Object.assign(garagePan, { pointer: null, dragging: false, x: 0, y: 0, s: 1, raf: 0 });
  garageSceneEl.style.transform = rackFocus.transform; // herangezoomtes Rack bleibt im Bild
  garageFrameEl.classList.remove('is-panning');
}

// Loslassen: zurückgleiten (tau: wie schnell)
function releaseGaragePan(tau = PAN_RETURN_MS) {
  garagePan.pointer = null;
  garagePan.dragging = false;
  garagePan.tau = tau;
  garageFrameEl.classList.remove('is-panning');
  if (reduceMotion.matches) resetGaragePan();
}

function initGaragePan() {
  let dragged = false; // der Klick direkt nach dem Ziehen zählt nicht
  garageFrameEl.addEventListener('pointerdown', (event) => {
    dragged = false;
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (!isGarageOverview() || garageCam.busy || garageMove.running || rackFocus.index !== null) return;
    garagePan.pointer = event.pointerId;
    garagePan.startX = event.clientX;
    garagePan.startY = event.clientY;
  });
  garageFrameEl.addEventListener('pointermove', (event) => {
    if (garagePan.pointer !== event.pointerId) return;
    if (!(event.buttons & 1)) { // außerhalb losgelassen
      releaseGaragePan();
      return;
    }
    garagePan.dx = event.clientX - garagePan.startX;
    garagePan.dy = event.clientY - garagePan.startY;
    if (!garagePan.dragging) {
      if (Math.hypot(garagePan.dx, garagePan.dy) < PAN_START_PX) return;
      garagePan.dragging = true;
      garagePan.tau = PAN_FOLLOW_MS;
      garageFrameEl.setPointerCapture(event.pointerId); // auch außerhalb des Rahmens weiterziehen
      garageFrameEl.classList.add('is-panning');
      runGaragePan();
    }
  });
  const end = (event) => {
    if (garagePan.pointer !== event.pointerId) return;
    dragged = garagePan.dragging;
    releaseGaragePan();
    setTimeout(() => { dragged = false; }, 0);
  };
  garageFrameEl.addEventListener('pointerup', end);
  garageFrameEl.addEventListener('pointercancel', end);
  garageFrameEl.addEventListener('lostpointercapture', end);
  garageFrameEl.addEventListener('click', (event) => {
    if (!dragged) return;
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  garageFrameEl.addEventListener('dragstart', (event) => event.preventDefault());
}

function initRack() {
  initGaragePan();
  initGarageLife();
  initGarageGreeting();
  initRenovation();
  initHall();
  initBaron();
  initCustomers();
  initVlans();
  initCables();
  initRackFocus();
  initRacks();
  initDevices(); // geraete.js
  garageBackEl.addEventListener('click', zoomToGarage);
  window.addEventListener('resize', () => {
    fitRackySwitch();
    measureRackMini();
  });
  // Fährt rechts ein Fenster ein oder aus, ändert sich die Breite in jedem Bild.
  // Der Beobachter läuft nach dem Layout, aber vor dem Zeichnen: Die Switches
  // sitzen dadurch in jedem Bild fest im Rack (im Spieltakt ruckelten sie nach).
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(measureRackMini).observe(rackEl);
    new ResizeObserver(() => {
      fitRackySwitch();
      // Panel wandert: Die Kabel ziehen in seinem Element von selbst mit, wecken muss
      // sie nur ein neuer Maßstab (sonst liefe die Schleife bei jedem Fenster in jedem Bild)
      if (isPanelView()) {
        const { scale, h } = cableStage;
        fitPatch();
        if (cableStage.scale !== scale || cableStage.h !== h) wakeCables();
      }
    }).observe(document.querySelector('.game-area'));
  }
  // Kamerafahrt: keine Tasten (Leertaste, Enter, Escape …) bis sie fertig ist
  document.addEventListener('keydown', (event) => {
    if (camBlockerEl) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  updateRack();
}

/* ---------- Leben in der Garage ----------
 * Läuft im Spieltakt (updateGarageLife) und nur, solange die Garage zu sehen ist:
 *  - Datenfluss: Lichtpunkte im Kabel vom Rack zum Monitor. Tempo = Produktion
 *    inklusive Boosts (bernstein, solange ein Boost wirkt)
 *  - Ertrag: alle paar Sekunden steigt über dem Rack auf, was seit dem letzten
 *    Mal tatsächlich verdient wurde
 *  - Monitor: exakte Produktion, Verlauf der letzten Sekunden (mit leichtem
 *    Rauschen, nur Optik) und ein Balken je HE (grün läuft, gelb ohne Port)
 *  - Fenster: Himmel, Sonne und Mond nach der echten Uhrzeit, ab und zu Regen
 *  - Hauskatze: siehe unten (nur, wenn sie unter "Renovierung" gekauft wurde)
 */
const RAIN_DRY_MS = [180000, 480000];
const RAIN_WET_MS = [60000, 150000];
const GAIN_POP_MS = [5000, 8000];
const CHART_POINTS = 18;
const CHART_STEP_MS = 1000;
const randomBetween = ([min, max]) => min + Math.random() * (max - min);
const garageLife = {
  active: false, flow: null, speed: 0, gainAt: 0, gainFrom: 0, chart: [], wobble: 0, chartAt: 0,
  skyAt: 0, weatherAt: 0, raining: false,
};

// Himmel je Stunde: [Stunde, oben, unten, Tageslicht 0–1]; dazwischen gemischt
const GARAGE_SKY = [
  [0, [20, 32, 56], [9, 15, 28], 0],
  [5, [29, 45, 74], [24, 30, 52], 0],
  [6.5, [84, 96, 140], [226, 142, 98], 0.4],
  [8.5, [96, 158, 214], [184, 216, 236], 1],
  [16.5, [92, 152, 210], [190, 214, 228], 1],
  [19, [88, 78, 128], [232, 132, 78], 0.45],
  [20.5, [34, 46, 82], [44, 40, 70], 0.05],
  [24, [20, 32, 56], [9, 15, 28], 0],
];

function updateGarageSky(hour = new Date().getHours() + new Date().getMinutes() / 60) {
  const i = Math.max(1, GARAGE_SKY.findIndex((entry) => hour < entry[0]));
  const [h0, top0, bottom0, light0] = GARAGE_SKY[i - 1];
  const [h1, top1, bottom1, light1] = GARAGE_SKY[i];
  const t = (hour - h0) / (h1 - h0);
  const mix = (a, b) => a + (b - a) * t;
  const rgb = (a, b) => `rgb(${a.map((v, c) => Math.round(mix(v, b[c]))).join(',')})`;
  const light = mix(light0, light1);
  const get = (id) => document.getElementById(id);
  get('garage-sky-top').setAttribute('stop-color', rgb(top0, top1));
  get('garage-sky-bottom').setAttribute('stop-color', rgb(bottom0, bottom1));
  // Bogen durchs Fenster (x 76–184, y 52–110): Sonne 6–20 Uhr, Mond 19–7 Uhr
  const arc = (el, p) => {
    el.style.display = p > 0 && p < 1 ? '' : 'none';
    el.setAttribute('transform', `translate(${(80 + 100 * p).toFixed(1)} ${(108 - 40 * Math.sin(Math.PI * p)).toFixed(1)})`);
  };
  arc(get('garage-sun'), (hour - 6) / 14);
  arc(get('garage-moon'), ((hour + 5) % 24) / 12);
  get('garage-moon').setAttribute('opacity', (1 - light).toFixed(2));
  get('garage-stars').setAttribute('opacity', Math.max(0, 1 - light * 3).toFixed(2));
  const ray = get('garage-window-ray');
  ray.setAttribute('fill', light > 0.2 ? 'rgb(255,226,170)' : 'rgb(170,190,255)');
  ray.setAttribute('fill-opacity', (0.035 + light * 0.06).toFixed(3));
}

function setGarageRain(on) {
  garageLife.raining = on;
  garageEl.classList.toggle('is-raining', on);
}

// Kurzer Text steigt über einem Element der Szene auf
function floatGarageGain(parent, text, className = '') {
  if (reduceMotion.matches || typeof Element.prototype.animate !== 'function') return null;
  const el = document.createElement('span');
  el.className = `garage-gain ${className}`;
  el.textContent = text;
  parent.appendChild(el);
  const anim = el.animate([
    { opacity: 0, transform: 'translate(-50%, 8px)' },
    { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.2 },
    { opacity: 1, transform: 'translate(-50%, -14px)', offset: 0.65 },
    { opacity: 0, transform: 'translate(-50%, -26px)' },
  ], { duration: 2000, easing: 'ease-out' });
  anim.onfinish = anim.oncancel = () => el.remove();
  return el;
}

function updateGarageMonitor(rate, now) {
  const life = garageLife;
  const rateEl = document.getElementById('garage-monitor-rate');
  const text = rate > 0 ? formatRate(rate) : 'Kein Signal';
  if (rateEl.textContent !== text) rateEl.textContent = text;
  if (now < life.chartAt) return;
  life.chartAt = now + CHART_STEP_MS;
  life.wobble = life.wobble * 0.5 + (Math.random() - 0.5) * 0.24;
  const sample = rate * (1 + life.wobble);
  // ein Punkt mehr als sichtbar: Er liegt links hinter dem Bildschirmrand (Clip ab x 620),
  // dort fällt der älteste weg, ohne dass die Kurve am Rand abhakt
  if (!life.chart.length) life.chart = Array.from({ length: CHART_POINTS + 1 }, () => rate * (1 + (Math.random() - 0.5) * 0.2));
  life.chart.push(sample);
  while (life.chart.length > CHART_POINTS + 2) life.chart.shift();
  const max = Math.max(...life.chart, 1) * 1.15;
  const line = life.chart.map((v, i) => `${i ? 'L' : 'M'}${616 + i * 4} ${(178 - (v / max) * 20).toFixed(1)}`).join('');
  document.getElementById('garage-chart-line').setAttribute('d', line);
  document.getElementById('garage-chart-area').setAttribute('d', `${line}V179H616Z`);
  if (!reduceMotion.matches) {
    document.getElementById('garage-chart').animate(
      [{ transform: 'translateX(4px)' }, { transform: 'translateX(0px)' }], { duration: CHART_STEP_MS }
    );
  }
  const unitsEl = document.getElementById('garage-monitor-units');
  const cells = getRackCells();
  const size = cells.length || RACK_PRODUCT.he;
  if (unitsEl.children.length !== size) { // zusammen 64 breit
    const gap = size > 2 * RACK_HE ? 1.3 : size > RACK_HE ? 2 : size > RACK_PRODUCT.he ? 4.4 : 6.5;
    unitsEl.setAttribute('stroke-linecap', size > RACK_HE ? 'butt' : 'round');
    const w = (64 - gap * (size - 1)) / size;
    unitsEl.innerHTML = Array.from({ length: size }, (_, i) => `<path d="M${(622 + i * (w + gap)).toFixed(1)} 184h${w.toFixed(1)}"/>`).join('');
  }
  unitsEl.querySelectorAll('path').forEach((bar, n) => {
    const i = cells[n];
    const unit = state.rack && state.rack.units[i];
    const ports = unit ? getRackUnitPorts(i) : i !== undefined && getServerAt(i) ? 1 : 0;
    bar.classList.toggle('is-on', ports > 0);
    bar.classList.toggle('is-idle', Boolean(unit) && ports === 0);
  });
}

/* ---------- Hauskatze ----------
 * Gehört nach dem Kauf (Renovierung) zur Garage. Die meiste Zeit sitzt sie
 * (catRest: blinzelt, schaut sich um, putzt sich), dazwischen kommt jeweils
 * eine Beschäftigung aus CAT_BEHAVIORS (zufällig nach weight).
 *
 * Figur: eine einzige bewegliche Zeichnung. Eine Haltung (CAT_POSES) ist ein
 * Satz Zahlen: Hüfte, Brust, Kopf, Beine, Schwanz. catPose wechselt gleitend
 * von der jetzigen zur neuen Haltung, stepCat zeichnet sie in jedem Bild und
 * legt die lebendigen Teile darüber (Schritte, Atmen, Schwanz, Blinzeln).
 *
 * Ablauf: async-Funktionen aus kleinen Schritten (catWalkTo, catPose, catWait),
 * alle an der eigenen Uhr der Katze (garageCat.clock). Position in % der
 * Szene: x = linke Kante, y = Abstand vom unteren Rand. Ist die Garage nicht zu
 * sehen, bricht der laufende Schritt ab (CAT_STOP); später geht es an derselben
 * Stelle weiter. Streicheln: Herz, und höchstens alle CAT_PET_PAUSE_MS gibt es
 * CAT_REWARD_SECONDS Sekunden Produktion dazu.
 */
const CAT_REWARD_SECONDS = 10;
const CAT_PET_PAUSE_MS = 90000;
const CAT_REST_MS = [18000, 40000]; // so lange sitzt sie zwischen zwei Beschäftigungen
const CAT_SPEED = 5;        // % der Garagenbreite pro Sekunde (gehen)
const CAT_RUN_SPEED = 28;   // beim Herumrasen
const getCatWidth = () => (isInCellar() ? 6 : 8); // wie .garage-cat im CSS
const CAT_AREA = { x: [3, 89], y: [2, 10] }; // freier Boden vor Rack und Tisch
const CAT_STOP = Symbol('Katze gestoppt');

/* Haltungen, Blick nach rechts, Boden bei y = 44 (Zeichenfläche 72 × 46):
 * hip/chest/head [x, y, Radius bzw. Drehung], front 0 = Profil … 1 = schaut her,
 * shut = Augen zu, belly [x, y, rx, ry, Drehung, Deckkraft], stripes = Deckkraft,
 * tail [Ansatz, 2 Griffpunkte, Spitze], Beine [Ansatz, Pfote]: hinten/vorn,
 * vorderes (n) und abgewandtes (f); gait/paw/kick = Schritte, Kratzen, Strampeln */
const CAT_STAND = {
  hip: [19, 24, 8], chest: [47, 24, 8], head: [57, 14, 0], front: [0], shut: [0],
  belly: [36, 29, 9, 2, 0, 0], stripes: [1], tail: [13, 23, 5, 20, 4, 11, 9, 5],
  rearN: [17, 28, 17, 42], rearF: [23, 28, 23, 42], foreN: [43, 28, 43, 42], foreF: [49, 28, 49, 42],
  gait: [0], paw: [0], kick: [0],
};
const CAT_SIT = {
  ...CAT_STAND,
  hip: [31, 34, 10.3], chest: [38.5, 25, 7.6], head: [41, 13, 0], front: [1],
  belly: [43, 32, 3, 7.5, -4, 1], tail: [23, 41, 12, 44, 6, 37, 11, 29],
  rearN: [30, 41, 37, 42.4], rearF: [32, 41, 40, 42.4], foreN: [39, 29, 40, 42.2], foreF: [43.5, 28, 45.5, 42.2],
};
const CAT_POSES = {
  stand: CAT_STAND,
  walk: { ...CAT_STAND, gait: [1] },
  run: { ...CAT_STAND, hip: [17, 26, 7.6], chest: [48, 26, 7.6], head: [59, 19, 4], tail: [11, 25, 3, 24, -4, 20, -8, 15], gait: [1.35] },
  crouch: { ...CAT_STAND, hip: [20, 29, 8.6], chest: [44, 35, 7.6], head: [55, 29, 0], tail: [13, 28, 5, 26, 2, 20, 4, 14], rearN: [18, 34, 20, 42], rearF: [24, 34, 26, 42], foreN: [44, 38, 51, 42.4], foreF: [48, 38, 56, 42.4] },
  sit: CAT_SIT,
  look: { ...CAT_SIT, head: [42.5, 13, 0], front: [0] },
  lookUp: { ...CAT_SIT, head: [41.5, 12.5, -14], front: [0.15] },
  happy: { ...CAT_SIT, head: [41.5, 13.5, 7], shut: [1] },
  groom: { ...CAT_SIT, head: [42.5, 16, 12], front: [0.3], shut: [1], foreN: [41, 28, 50, 20], paw: [0.35] },
  scratch: { ...CAT_STAND, hip: [31, 34, 9], chest: [41, 13.5, 7], head: [46, 0, 0], belly: [42.5, 24, 3, 11, 20, 1], tail: [24, 41, 14, 44, 7, 40, 6, 33], rearN: [29, 39, 33, 42.4], rearF: [34, 39, 40, 42.4], foreN: [43, 17, 60, 12], foreF: [43, 13, 59, 8], paw: [1] },
  roll: { ...CAT_STAND, hip: [20, 35.5, 8], chest: [47, 35.5, 8], head: [58.5, 35, 150], front: [0.7], shut: [1], belly: [34, 31, 15, 4.4, 0, 1], stripes: [0], tail: [14, 38, 8, 37, 4, 40, 1, 43], rearN: [21, 31, 21, 19], rearF: [27, 30, 27, 18], foreN: [41, 31, 41, 19], foreF: [46, 30, 46, 18], kick: [1] },
};

// Leistung (stepCat): Abstand zwischen zwei Bildern der Katze in ms
const CAT_DRAW_MS = 33;   // in Bewegung: etwa 30 Bilder pro Sekunde
const CAT_IDLE_MS = 100;  // ruhig sitzend: 10 Bilder pro Sekunde
const CAT_SHOWN_MS = 500; // so oft prüfen, ob sie zu sehen ist
const garageCat = {
  track: null, el: null, svg: null, raf: 0, last: null, next: null, x: -10, y: 5,
  clock: 0, stamp: 0, timeScale: 1, waits: [], move: null, held: false, flow: 1, hop: null,
  pose: null, blend: null, face: 1, turn: null, step: 0, blinkAt: 2000,
  drawnAt: 0, moved: false, shown: true, shownAt: 0, // Leistung: wann zuletzt gezeichnet, ist sie zu sehen
};

const GARAGE_CAT_SVG = `<svg viewBox="0 0 72 46" aria-hidden="true" stroke-linecap="round" fill="none"><g data-c="all">
  <path data-c="tail" stroke="#c67a30" stroke-width="4"/>
  <path data-c="rearF" stroke="#a86224" stroke-width="4.4"/><path data-c="foreF" stroke="#a86224" stroke-width="4.4"/>
  <path data-c="body" fill="#d98b3a"/><ellipse data-c="belly" fill="#f3dcc0"/><path data-c="stripes" stroke="#a86224" stroke-width="2"/>
  <path data-c="rearN" stroke="#d98b3a" stroke-width="4.4"/><path data-c="foreN" stroke="#d98b3a" stroke-width="4.4"/>
  <g data-c="head"><path d="M-8 -4L-7 -13L-1 -8.6ZM1 -8.6L7 -13L8 -4Z" fill="#d98b3a"/><path d="M-6.4 -7L-6 -10.6L-3.4 -8.4ZM3.4 -8.4L6 -10.6L6.4 -7Z" fill="#b8664a"/><circle r="8.8" fill="#d98b3a"/>
    <ellipse data-c="muzzle" rx="3.9" ry="2.8" fill="#f3dcc0"/><ellipse data-c="eyeA" rx="1.4" fill="#1b1612"/><ellipse data-c="eyeB" rx="1.4" fill="#1b1612"/><circle data-c="nose" r="1" fill="#7a3d2a"/></g>
</g></svg>`;

const smoothStep = (t) => t * t * (3 - 2 * t);
const mixPose = (a, b, t) => Object.fromEntries(Object.keys(b).map((key) => [key, b[key].map((v, i) => a[key][i] + (v - a[key][i]) * t)]));

// Haltung zeichnen. live: { t Sekunden, step Schrittphase, blink, face, hop }
function drawCat(svg, p, live = {}) {
  const { t = 0, step = 0, blink = 0, face = 1, hop = 0 } = live;
  if (!svg.parts) svg.parts = Object.fromEntries([...svg.querySelectorAll('[data-c]')].map((el) => [el.dataset.c, el]));
  const parts = svg.parts;
  const n = (v) => v.toFixed(2);
  const set = (name, attrs) => Object.entries(attrs).forEach(([key, value]) => parts[name].setAttribute(key, value));
  const [gait, paw, kick] = [p.gait[0], p.paw[0], p.kick[0]];
  const bob = gait * Math.abs(Math.sin(step)) * 0.9;
  const breath = Math.sin(t * 1.7) * 0.22;
  const rock = kick * Math.sin(t * 3.6) * 7;
  set('all', { transform: `translate(36 ${n(-hop)}) scale(${n(face)} 1) translate(-36 0) rotate(${n(rock)} 34 43)` });

  // Rumpf: Hülle um Hüft- und Brustkreis
  const [hx, hy0, hr] = p.hip;
  const [cx, cy0, cr0] = p.chest;
  const hy = hy0 - bob;
  const cy = cy0 - bob * 0.7;
  const cr = cr0 + breath;
  const axis = Math.atan2(cy - hy, cx - hx);
  const open = Math.acos(Math.max(-1, Math.min(1, (hr - cr) / Math.hypot(cx - hx, cy - hy))));
  const on = (x, y, r, a) => `${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}`;
  const [up, down] = [axis - open, axis + open];
  set('body', { d: `M${on(hx, hy, hr, down)}A${n(hr)} ${n(hr)} 0 ${hr >= cr ? 1 : 0} 1 ${on(hx, hy, hr, up)}L${on(cx, cy, cr, up)}A${n(cr)} ${n(cr)} 0 ${hr >= cr ? 0 : 1} 1 ${on(cx, cy, cr, down)}Z` });
  const back = axis - Math.PI / 2;
  set('stripes', {
    opacity: n(p.stripes[0]),
    d: [0.15, 0.42, 0.69].map((q) => {
      const [x, y, r] = [hx + (cx - hx) * q, hy + (cy - hy) * q, hr + (cr - hr) * q];
      return `M${on(x, y, r - 1.2, back)}L${on(x, y, r - 6.5, back)}`;
    }).join(''),
  });
  const [bx, by, bw, bh, br, bo] = p.belly;
  set('belly', { cx: n(bx), cy: n(by - bob), rx: n(bw), ry: n(bh), opacity: n(bo ** 3), transform: `rotate(${n(br)} ${n(bx)} ${n(by)})` });

  // Beine: Gang (diagonal), Kratzen, Strampeln
  const leg = (name, phase, knee, isFore) => {
    const [x0, y0, x1, y1] = p[name];
    const a = step + phase;
    const fx = x1 + gait * Math.cos(a) * 6 + kick * Math.sin(t * 9 + phase) * 3;
    const fy = y1 - gait * Math.max(0, -Math.sin(a)) * 4 + (isFore ? paw * Math.sin(t * 15 + phase) * 5 : 0);
    const lift = y0 - bob;
    set(name, { d: `M${n(x0)} ${n(lift)}Q${n((x0 + fx) / 2 + knee)} ${n((lift + fy) / 2)} ${n(fx)} ${n(fy)}` });
  };
  leg('rearN', 0, -1.5);
  leg('rearF', Math.PI, -1.5);
  leg('foreN', Math.PI, 0.6, true);
  // beim Putzen bewegt sich nur die vordere Pfote
  leg('foreF', 0, 0.6, paw > 0.6);

  // Schwanz: Spitze pendelt, die Mitte kommt etwas später nach
  const q = p.tail;
  const sway = Math.sin(t * (1.25 + gait)) * (2 + gait);
  const late = Math.sin(t * (1.25 + gait) - 0.7) * 1.3;
  set('tail', { d: `M${n(q[0])} ${n(q[1] - bob)}C${n(q[2])} ${n(q[3] - bob)} ${n(q[4] + late)} ${n(q[5])} ${n(q[6] + sway)} ${n(q[7] - Math.abs(sway) * 0.3)}` });

  // Kopf: Gesicht wandert zwischen Profil und Blick nach vorn
  const [headX, headY, headTurn] = p.head;
  const f = p.front[0];
  set('head', { transform: `translate(${n(headX)} ${n(headY - bob * 0.5 - breath * 0.6)}) rotate(${n(headTurn + paw * Math.sin(t * 6) * 3)})` });
  const ry = n(Math.max(0.28, 1.4 * (1 - Math.max(blink, p.shut[0]))));
  const at = (a, b) => n(a + (b - a) * f);
  set('muzzle', { cx: at(5, 1.6), cy: '3.7' });
  set('nose', { cx: at(8, 1.7), cy: '2.5' });
  set('eyeA', { cx: at(3, -2.2), cy: '-1.3', ry });
  set('eyeB', { cx: at(8, 4.8), cy: '-1.3', ry, opacity: n(Math.max(0, f * 1.6 - 0.6)) });
}

// Stehendes Bild einer Haltung (Fenster "Renovierung")
function catPicture(pose) {
  const box = document.createElement('div');
  box.innerHTML = GARAGE_CAT_SVG;
  drawCat(box.firstElementChild, CAT_POSES[pose]);
  return box.innerHTML;
}

function ownsCat() {
  return Boolean(state.garage && state.garage.items && state.garage.items.cat);
}

function placeCat(x, y) {
  garageCat.x = x;
  garageCat.y = y;
  garageCat.track.style.transform = `translate(${x.toFixed(3)}%, ${(-y).toFixed(3)}%)`;
}

// Ein Bild: Uhr weiterstellen, Bewegung, Haltung und Wendung fortschreiben, zeichnen
function stepCat(stamp) {
  const cat = garageCat;
  const dt = Math.min(50, Math.max(0, stamp - cat.stamp)) * cat.timeScale;
  cat.stamp = stamp;
  cat.clock += dt;
  const now = cat.clock;

  // beim Streicheln weich anhalten und wieder loslaufen
  cat.flow += ((cat.held ? 0 : 1) - cat.flow) * Math.min(1, dt / 120);
  if (cat.move && (!cat.held || cat.flow > 0.02)) {
    const m = cat.move;
    m.time = Math.min(m.duration, m.time + dt * cat.flow);
    // weich anlaufen und ausrollen, dazwischen gleichmäßig
    const ramp = Math.min(m.ramp, m.duration / 2);
    const { time, duration } = m;
    let way = time - ramp / 2;
    if (time < ramp) way = (time * time) / (2 * ramp);
    else if (time > duration - ramp) way = duration - ramp - ((duration - time) ** 2) / (2 * ramp);
    const k = way / (duration - ramp);
    const x = m.x0 + (m.x1 - m.x0) * k;
    const y = m.y0 + (m.y1 - m.y0) * k;
    // Schrittphase aus dem Weg: die Pfoten rutschen nicht (beim Rennen gedeckelt)
    cat.step += Math.min(Math.hypot(x - cat.x, (y - cat.y) / 2) * 2.4, dt * 0.024);
    cat.x = x; // Position setzt erst das Zeichnen (s. u.)
    cat.y = y;
    cat.moved = true;
    if (time >= duration) {
      cat.move = null;
      m.done();
    }
  } else if (cat.pose.gait[0] > 0.5 && !cat.held) {
    cat.step += dt * 0.018; // Strampeln auf der Stelle
  }
  if (cat.blend) {
    const b = cat.blend;
    const k = Math.min(1, (now - b.start) / b.duration);
    cat.pose = mixPose(b.from, b.to, smoothStep(k));
    if (k >= 1) cat.blend = null;
  }
  if (cat.turn) {
    const k = Math.min(1, (now - cat.turn.start) / cat.turn.duration);
    cat.face = cat.turn.from + (cat.turn.to - cat.turn.from) * smoothStep(k);
    if (k >= 1) cat.turn = null;
  }
  let hop = 0;
  if (cat.hop) {
    const k = (now - cat.hop.start) / cat.hop.duration;
    if (k >= 1) cat.hop = null;
    else hop = 4 * k * (1 - k) * cat.hop.height;
  }
  if (now > cat.blinkAt + 170) cat.blinkAt = now + randomBetween([2200, 6500]);
  const blink = now > cat.blinkAt ? Math.sin(((now - cat.blinkAt) / 170) * Math.PI) : 0;
  // Leistung: Gerechnet wird jedes Bild, gezeichnet seltener. In Bewegung (Laufen,
  // Haltung wechseln, Blinzeln …) 30-mal pro Sekunde, beim ruhigen Sitzen 10-mal,
  // gar nicht, solange sie nicht zu sehen ist (Zoom-Ansicht, Fenster davor).
  if (stamp - cat.shownAt > CAT_SHOWN_MS) {
    cat.shownAt = stamp;
    cat.shown = typeof cat.el.checkVisibility !== 'function'
      || cat.el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  const busy = cat.move || cat.blend || cat.turn || cat.hop || cat.held || blink > 0 || cat.pose.gait[0] > 0.5;
  if (cat.shown && stamp - cat.drawnAt >= (busy ? CAT_DRAW_MS : CAT_IDLE_MS)) {
    cat.drawnAt = stamp;
    if (cat.moved) {
      cat.moved = false;
      placeCat(cat.x, cat.y);
    }
    drawCat(cat.svg, cat.pose, { t: now / 1000, step: cat.step, blink, face: cat.face, hop });
  }

  const due = cat.waits.filter((wait) => wait.until <= now);
  if (due.length) {
    cat.waits = cat.waits.filter((wait) => wait.until > now);
    due.forEach((wait) => wait.done());
  }
  if (cat.track) cat.raf = requestAnimationFrame(stepCat);
}

// Schritte der Beschäftigungen: "track" ist der Durchlauf, zu dem sie gehören
async function catWait(track, ms) {
  await new Promise((done) => garageCat.waits.push({ until: garageCat.clock + ms, done }));
  if (garageCat.track !== track) throw CAT_STOP;
}

function blendCat(name, ms) {
  garageCat.blend = { from: garageCat.pose, to: CAT_POSES[name], name, start: garageCat.clock, duration: ms };
  garageCat.el.dataset.pose = name;
}

// Gleitend in eine Haltung wechseln und warten, bis sie erreicht ist
async function catPose(track, name, ms = 600) {
  blendCat(name, ms);
  await catWait(track, ms);
}

// Umdrehen (nur, wenn nötig)
async function catFace(track, left, ms = 380) {
  const to = left ? -1 : 1;
  if ((garageCat.turn ? garageCat.turn.to : garageCat.face) === to) return;
  garageCat.turn = { from: garageCat.face, to, start: garageCat.clock, duration: ms };
  await catWait(track, ms);
}

async function catWalkTo(track, x, y, run = false) {
  const { x: x0, y: y0 } = garageCat;
  const distance = Math.hypot(x - x0, (y - y0) / 2);
  if (distance < 0.5) return;
  if (!['stand', 'walk', 'run', 'crouch'].includes(garageCat.el.dataset.pose)) await catPose(track, 'stand', 750); // erst aufstehen
  if (Math.abs(x - x0) > 0.3) await catFace(track, x < x0, run ? 260 : 420);
  const ramp = run ? 260 : 450;
  blendCat(run ? 'run' : 'walk', ramp);
  await new Promise((done) => {
    garageCat.move = {
      x0, y0, x1: x, y1: y, time: 0, ramp, done,
      duration: (distance / (run ? CAT_RUN_SPEED : CAT_SPEED)) * 1000 + ramp,
    };
  });
  if (garageCat.track !== track) throw CAT_STOP;
  blendCat('stand', 300);
}

const catSpot = () => [randomBetween(CAT_AREA.x), randomBetween(CAT_AREA.y)];

function catHop(height, duration) {
  garageCat.hop = { height, duration, start: garageCat.clock };
}

// Ruhe: hinsetzen und lange sitzen bleiben, dabei nur Kleinigkeiten
async function catRest(track, ms = randomBetween(CAT_REST_MS)) {
  await catPose(track, 'sit', 900);
  const until = garageCat.clock + ms;
  while (garageCat.clock < until) {
    await catWait(track, randomBetween([3000, 7000]));
    const pick = Math.random();
    if (pick < 0.3) {
      await catPose(track, 'look', 700);
      await catWait(track, randomBetween([1500, 3500]));
    } else if (pick < 0.42) {
      await catPose(track, 'lookUp', 800);
      await catWait(track, randomBetween([1500, 3000]));
    } else if (pick < 0.56) {
      await catPose(track, 'groom', 800);
      await catWait(track, randomBetween([2500, 4500]));
    } else {
      continue; // sitzt einfach nur da
    }
    await catPose(track, 'sit', 800);
  }
}

const CAT_BEHAVIORS = {
  walk: { weight: 64, run: (track) => catWalkTo(track, ...catSpot()) },

  // An einer Seite des Racks aufrichten und kratzen, das Rack wackelt ein wenig
  scratch: {
    weight: 12,
    possible: () => Boolean(state.rack),
    run: async (track) => {
      const w = garageSceneEl.clientWidth;
      const left = (rackEl.offsetLeft / w) * 100;
      const right = ((rackEl.offsetLeft + rackEl.offsetWidth) / w) * 100;
      const onLeft = Math.abs(garageCat.x - left) < Math.abs(garageCat.x - right);
      // Pfotenspitze liegt bei 60 von 72 der Zeichnung
      await catWalkTo(track, onLeft ? left - getCatWidth() * 0.83 : right - getCatWidth() * 0.17, 17);
      await catFace(track, !onLeft);
      await catPose(track, 'scratch', 800);
      const times = Math.round(randomBetween([7, 12]));
      for (let i = 0; i < times; i++) {
        await catWait(track, 420);
        if (garageCam.busy || rackFx.busy) continue;
        rackEl.animate([{ translate: '0 0' }, { translate: `${onLeft ? 1 : -1}px 0` }, { translate: '0 0' }], { duration: 160 });
      }
      await catPose(track, 'stand', 700);
      await catWalkTo(track, garageCat.x + (onLeft ? -5 : 5), 8);
    },
  },

  // Rumblödeln: ein, zwei Runden durch die Garage rasen
  zoomies: {
    weight: 5,
    run: async (track) => {
      await catPose(track, 'crouch', 600);
      await catWait(track, 500);
      const turns = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < turns; i++) {
        await catWalkTo(track, garageCat.x < 46 ? randomBetween([68, 87]) : randomBetween([4, 22]), randomBetween(CAT_AREA.y), true);
      }
    },
  },

  // dem eigenen Schwanz nachjagen
  tail: {
    weight: 6,
    run: async (track) => {
      await catPose(track, 'stand', 750);
      blendCat('walk', 300);
      const turns = 5 + Math.floor(Math.random() * 3);
      for (let i = 0; i < turns; i++) {
        await catFace(track, garageCat.face > 0, 430);
        if (i % 3 === 2) catHop(5, 380);
      }
      await catPose(track, 'stand', 400);
    },
  },

  // auf den Rücken rollen und strampeln
  roll: {
    weight: 7,
    run: async (track) => {
      await catPose(track, 'crouch', 800);
      await catPose(track, 'roll', 900);
      await catWait(track, randomBetween([3500, 6000]));
      await catPose(track, 'crouch', 900);
    },
  },

  // das LAN-Kabel am Boden belauern und anspringen
  pounce: {
    weight: 6,
    run: async (track) => {
      const shift = isInCellar() ? 8 : 0; // dort liegt das Kabel weiter rechts
      await catWalkTo(track, 61 + shift, 8);
      await catFace(track, false);
      await catPose(track, 'crouch', 900);
      await catWait(track, 1600);
      catHop(16, 620);
      await catWalkTo(track, 68 + shift, 8, true);
      const lan = document.getElementById('garage-lan');
      for (let i = 0; i < 2; i++) {
        await catPose(track, 'crouch', 350);
        lan.animate([{ transform: 'translate(0, 0)' }, { transform: `translate(${i % 2 ? -3 : 4}px, -1px)` }, { transform: 'translate(0, 0)' }], { duration: 420, easing: 'ease-in-out' });
        await catWait(track, 600);
        await catPose(track, 'stand', 350);
      }
    },
  },
};

function pickCatBehavior() {
  if (garageCat.next) { // vorgemerkt (z. B. nach dem Kauf)
    const next = garageCat.next;
    garageCat.next = null;
    return next;
  }
  // Unsinn nie zweimal hintereinander gleich
  const options = Object.entries(CAT_BEHAVIORS)
    .filter(([id, item]) => (id === 'walk' || id !== garageCat.last) && (!item.possible || item.possible()));
  let roll = Math.random() * options.reduce((sum, [, item]) => sum + item.weight, 0);
  return (options.find(([, item]) => (roll -= item.weight) < 0) || options[0])[0];
}

async function startGarageCat() {
  if (garageCat.track) return;
  const track = document.createElement('div');
  track.className = 'garage-cat-track';
  track.innerHTML = `<button type="button" class="garage-cat" data-pose="sit" tabindex="-1" aria-label="Katze streicheln">${GARAGE_CAT_SVG}</button>`;
  const el = track.firstElementChild;
  Object.assign(garageCat, {
    track, el, svg: el.firstElementChild, waits: [], move: null, held: false, flow: 1, hop: null, blend: null, turn: null,
    face: garageCat.face < 0 ? -1 : 1, pose: CAT_POSES.sit, stamp: performance.now(),
  });
  el.addEventListener('click', petGarageCat);
  garageSceneEl.appendChild(track);
  if (reduceMotion.matches) { // sitzt nur da
    placeCat(randomBetween([55, 80]), 5);
    drawCat(garageCat.svg, garageCat.pose);
    return;
  }
  // Nur direkt nach dem Kauf kommt sie von draußen herein (next ist vorgemerkt).
  // Sonst, z. B. nach dem Laden, sitzt sie immer sichtbar in der Garage.
  if (!garageCat.next && (garageCat.x < CAT_AREA.x[0] || garageCat.x > CAT_AREA.x[1])) [garageCat.x, garageCat.y] = catSpot();
  placeCat(garageCat.x, garageCat.y);
  garageCat.raf = requestAnimationFrame(stepCat);
  try {
    while (garageCat.track === track) {
      if (!garageCat.next) await catRest(track);
      const id = pickCatBehavior();
      garageCat.last = id;
      await CAT_BEHAVIORS[id].run(track);
    }
  } catch (error) {
    if (error !== CAT_STOP) throw error;
  }
}

function stopGarageCat() {
  const { track, waits, move, raf } = garageCat;
  if (!track) return;
  cancelAnimationFrame(raf);
  Object.assign(garageCat, { track: null, el: null, svg: null, waits: [], move: null });
  track.remove();
  // wartende Schritte wecken: sie bemerken den Abbruch (CAT_STOP)
  waits.forEach((wait) => wait.done());
  if (move) move.done();
}

function petGarageCat() {
  const { track, el } = garageCat;
  if (!track || track.dataset.petting) return;
  const now = Date.now();
  let amount = 0;
  if (now - (state.garage.catPetAt || 0) >= CAT_PET_PAUSE_MS) {
    amount = getEffectiveBitsPerSecond() * CAT_REWARD_SECONDS;
  }
  if (amount > 0) {
    state.garage.catPetAt = now;
    state.bits += amount;
    state.stats.totalEarned += amount;
    garageLife.gainFrom += amount; // nicht zusätzlich als Ertrag des Racks zeigen
    gainXp(amount);
    noteBitsGain(amount);
    saveGame();
  }
  playSound('catMeow');
  floatGarageGain(el, amount > 0 ? `♥ +${formatBits(amount)}` : '♥', 'is-cat');
  if (reduceMotion.matches) return;
  // unterwegs oder im Sitzen: genießt kurz, dann geht es weiter wie vorher
  const before = el.dataset.pose;
  if (!garageCat.move && before !== 'sit') return;
  track.dataset.petting = 'true';
  garageCat.held = true;
  const enjoy = async () => {
    await catPose(track, 'happy', 600);
    await catWait(track, 1500);
    // nur zurück, wenn die Ruhe inzwischen nichts Neues begonnen hat
    if (el.dataset.pose === 'happy') await catPose(track, before, 600);
    garageCat.held = false;
    delete track.dataset.petting;
  };
  enjoy().catch((error) => { if (error !== CAT_STOP) throw error; });
}
/* ---------- Kunden am Patchpanel (Kapitel 2) ----------
 * Das Patchpanel (PANEL_PRODUCT) sitzt in der weißen HE oben auf dem Rack
 * (#rack-panel). Zustand: state.rack.patch = null oder
 * { panels: [{ model, jacks: [Kunde|null …], plugs: [Kabel-ID|null …] }],
 *   stock, offers: [Anfrage …], nextOfferAt, seq }
 *  - Inventar (stock) und Anfragen gelten für alle Panels gemeinsam (getPatch).
 *  - getPanel ist das Panel in der Ansicht (customersView.active = Stellplatz). Es gibt
 *    eins je Rack (panel.place), das größere ersetzt das kleine (upgradePanel, Bauarten: PANEL_MODELS).
 *  - Steckt in der HE ein Server, versorgt er die Anschlüsse dort (alles außer Großkunden).
 *  - Anfragen kommen von selbst (höchstens CUSTOMER_OFFERS). Anschließen in der
 *    Patchpanel-Ansicht: Anfrage annehmen (customersView.selected), dann ein
 *    Kabel in einen passenden Anschluss stecken (plugRope -> connectCustomer).
 *  - Kabelwunsch: customer.cat ist die verlangte Stufe in CABLE_PRODUCTS. Ein zu
 *    langsames Kabel lässt sich nicht einstecken (isTooSlow, rejectCable).
 *  - Kein Kunde ohne Kabel: jacks[i] ist nur belegt, wenn plugs[i] belegt ist.
 *    Wer das Kabel herauszieht und fallen lässt, verliert den Kunden.
 *  - Die Anschlüsse verteilen sich von oben auf die HE (getJackUnit), beim kleinen
 *    also 1+2 an HE 1, 3+4 an HE 2, 5+6 an HE 3. Der Switch dort
 *    braucht genug Ports für die Kundenart (CUSTOMER_TYPES.ports).
 *  - Stammkunden: customer.online zählt die Sekunden am Netz, daraus folgen
 *    Sterne und Aufschlag (CUSTOMER_STARS, getCustomerPay). Umstecken behält sie.
 *  - Jeder Kunde zahlt alle CUSTOMER_PAY_S Sekunden Rubys und bringt mit seinem
 *    Download Bits (Anteil an der Rack-Produktion ohne Boosts und Aktivität). */
const rackPanelEl = document.getElementById('rack-panel');
const rackCablesEl = document.getElementById('rack-cables');
// Panel und Kabel im Garagenbild je Stellplatz
const rackPanels = [{ el: rackPanelEl, cables: rackCablesEl },
  ...['rack2', 'rack3', 'rack4', 'rack5', 'rack6', 'rack7', 'rack8'].map((id) => ({ el: document.getElementById(`${id}-panel`), cables: document.getElementById(`${id}-cables`) }))];
const patchRacksEl = document.getElementById('patch-racks');
const customersBodyEl = document.getElementById('customers-body');
const customersWindowEl = document.getElementById('customers-window');
const customersBadgeEl = document.getElementById('customers-badge');
const dockCustomersEl = document.getElementById('dock-customers');
const patchTagsEl = document.getElementById('patch-tags');
const patchCardEl = document.getElementById('patch-card');
const patchRubiesEl = document.getElementById('patch-rubies');
const patchIncomeEl = document.getElementById('patch-income');
// selected: angenommene Anfrage, die noch ein Kabel braucht; note: kurze Meldung unter dem Panel
// linkedAt: { Kunden-ID: wann verbunden } (Link-LED blinkt dann erst orange)
const customersView = { active: 0, key: null, panelKey: null, selected: null, note: null, linkedAt: {} };

const getPatch = () => (isChapter2() && state.rack ? state.rack.patch : null);
function getPanel() {
  const patch = getPatch();
  return patch ? getPanelAt(customersView.active) || patch.panels[0] : null;
}
const getPanelAt = (place) => (getPatch() ? getPatch().panels.find((panel) => panel.place === place) : undefined);
const getPanelModel = (panel = getPanel()) => PANEL_MODELS[panel.model];
// Stellplatz des Racks, auf dem das Panel sitzt (0 = Mitte)
const getPanelIndex = (panel = getPanel()) => panel.place;
// Anschlüsse aller Panels zusammen
const getJackTotal = () => getPatch().panels.reduce((sum, panel) => sum + panel.jacks.length, 0);
const getCustomerType = (id) => CUSTOMER_TYPES.find((type) => type.id === id);
const getJacksPerUnit = (panel = getPanel()) => PANEL_MODELS[panel.model].per;
const getJackUnit = (jack, panel = getPanel()) => getPanelIndex(panel) * RACK_HE + Math.floor(jack / getJacksPerUnit(panel));
// Andere Racks mit einem freien, passenden Anschluss für diese Anfrage
const getOtherPanels = (offer) => getPatch().panels.filter((panel) => panel !== getPanel()
  && panel.jacks.some((customer, jack) => !customer && !panel.plugs[jack] && fitsJack(offer, jack, panel)));
const getNextOfferAt = (patch, now) => now + randomBetween(CUSTOMER_NEXT_MS) / patch.panels.length;

function createPanel(model = 'patch6', place = 0) {
  const { jacks } = PANEL_MODELS[model];
  return { model, place, jacks: Array(jacks).fill(null), plugs: Array(jacks).fill(null) };
}

const createPatchState = (model) => ({ panels: [createPanel(model)], stock: {}, offers: [], nextOfferAt: 0, seq: 0 });

function loadCustomer(raw) {
  const type = raw && typeof raw === 'object' ? getCustomerType(raw.type) : null;
  if (!type || !Number.isInteger(raw.id) || !isValidAmount(raw.rubies)) return null;
  return {
    id: raw.id, type: type.id,
    name: type.names.includes(raw.name) ? raw.name : type.names[0],
    rubies: Math.min(type.rubies[1], Math.max(type.rubies[0], Math.round(raw.rubies))),
    at: isValidAmount(raw.at) ? raw.at : Date.now(),
    cat: CABLE_PRODUCTS[raw.cat] ? raw.cat : type.cats[0], // verlangte Kabelstufe
    progress: isValidAmount(raw.progress) ? Math.min(raw.progress, CUSTOMER_PAY_S) : 0,
    online: isValidAmount(raw.online) ? raw.online : 0, // Sekunden am Netz (Stammkunden)
  };
}

function loadPanel(saved) {
  if (!saved || typeof saved !== 'object' || !Array.isArray(saved.jacks)) return null;
  const panel = createPanel(Object.hasOwn(PANEL_MODELS, saved.model) ? saved.model : 'patch6', saved.place);
  panel.jacks = panel.jacks.map((_, i) => loadCustomer(saved.jacks[i]));
  panel.plugs = panel.plugs.map((_, i) => (Array.isArray(saved.plugs) && getCableProduct(saved.plugs[i]) ? saved.plugs[i] : null));
  // Alte Spielstände: Kunden ohne gekauftes Kabel bekommen eines geschenkt,
  // und wer schon online war, gibt sich mit seinem Kabel zufrieden
  panel.jacks.forEach((customer, i) => {
    if (!customer) return;
    if (!panel.plugs[i]) panel.plugs[i] = CABLE_PRODUCTS[customer.cat].id;
    customer.cat = Math.min(customer.cat, getCableProduct(panel.plugs[i]).level);
  });
  return panel;
}

function loadPatchState(saved) {
  if (!saved || typeof saved !== 'object') return null;
  // Alte Spielstände: genau ein Panel, Inventar und Anfragen lagen mit darin
  const list = Array.isArray(saved.jacks) ? [saved] : Array.isArray(saved.panels) ? saved.panels : [];
  const panels = list.map(loadPanel).filter(Boolean); // Stellplätze prüft loadRackParts
  if (!panels.length) return null;
  const patch = createPatchState();
  patch.panels = panels;
  patch.stock = loadCableStock(saved.stock);
  patch.offers = (Array.isArray(saved.offers) ? saved.offers : []).map(loadCustomer).filter(Boolean).slice(0, CUSTOMER_OFFERS);
  // Wartezeit nie länger als normal (z. B. nach einer verstellten Uhr)
  if (isValidAmount(saved.nextOfferAt)) patch.nextOfferAt = Math.min(saved.nextOfferAt, Date.now() + CUSTOMER_NEXT_MS[1]);
  patch.seq = Math.max(0, ...panels.flatMap((panel) => panel.jacks).concat(patch.offers).filter(Boolean).map((customer) => customer.id));
  return patch;
}

// Ports des Switches in einer HE (Haupt-Switch: aktueller Stand)
function getRackUnitPorts(index) {
  const unit = state.rack && state.rack.units[index];
  if (!unit) return 0;
  return index === state.rack.main ? getPortCount() : getUnitPortCount(unit);
}

const getBestRackPorts = () => Math.max(0, ...state.rack.units.map((_, i) => getRackUnitPorts(i)));
// Reicht der Switch in dieser HE für die Kundenart (Ports, bei Großkunden auch das Kunden-VLAN)?
// Server versorgen jede Kundenart ohne VLAN, sobald irgendein Switch Leitung liefert
function fitsUnit(type, index) {
  if (getServerAt(index)) return !type.vlan && getLineSupply() > 0;
  const ports = getRackUnitPorts(index);
  return ports >= type.ports && (!type.vlan || getVlanCounts(state.rack.units[index], ports)[2] >= type.vlan);
}
const fitsJack = (customer, jack, panel = getPanel()) => fitsUnit(getCustomerType(customer.type), getJackUnit(jack, panel));
const getNeedText = (type) => (type.vlan ? `${portsText(type.vlan)} im Kunden-VLAN` : portsText(type.ports));

// Ist das Kabel schnell genug für den Kunden?
const isCableFast = (cableId, customer) => getCableProduct(cableId).level >= customer.cat;
// Text der Anforderung: "Cat6"
const getCatText = (customer) => CABLE_PRODUCTS[customer.cat].cat;

// Liegt ein passendes Kabel bereit (im Inventar, in der Hand oder eingesteckt ohne Kunde)?
function hasCableFor(customer) {
  const panel = getPanel();
  return Object.keys(getPatch().stock).some((id) => isCableFast(id, customer))
    || panel.plugs.some((id, jack) => id && !panel.jacks[jack] && isCableFast(id, customer));
}

function getConnectedCustomers() {
  const patch = getPatch();
  return patch ? patch.panels.flatMap((panel) => panel.jacks).filter(Boolean) : [];
}

// Stammkunden: 0 bis 3 Sterne, Zahlung mit Aufschlag, Text bis zum nächsten Stern
const getCustomerStars = (customer) => CUSTOMER_STARS.filter((star) => customer.online >= star.minutes * 60).length;

// (unit: HE, an der er hängt; ihr Kunden-VLAN erhöht die Zahlung)
function getCustomerPay(customer, unit) {
  const stars = getCustomerStars(customer);
  return Math.round(customer.rubies * (1 + (stars ? CUSTOMER_STARS[stars - 1].bonus : 0)) * (1 + getVlanBonus('customers', unit)) * (1 + getServerRubyBonus(unit)) * getDeviceRubyFactor());
}

function getNextStarText(customer) {
  const next = CUSTOMER_STARS[getCustomerStars(customer)];
  return next ? `nächster Stern in ${Math.ceil((next.minutes - customer.online / 60) / getStarSpeed())} min` : 'Stammkunde, mehr geht nicht';
}

const starsHtml = (count) => (count
  ? `<span class="cust-stars" role="img" aria-label="${count} von ${CUSTOMER_STARS.length} Sternen">${'★'.repeat(count)}<i>${'★'.repeat(CUSTOMER_STARS.length - count)}</i></span>` : '');

/* Kunden, die gerade surfen und zahlen: [{ customer, panel, jack }]. Nach einem
 * Ausbau bleiben Kunde, Kabel und Sterne erhalten, er wartet nur, bis in seiner
 * HE wieder genug Ports laufen. */
function getOnlineCustomers() {
  const patch = getPatch();
  if (!patch) return [];
  return patch.panels.flatMap((panel) => panel.jacks
    .map((customer, jack) => ({ customer, panel, jack }))
    .filter(({ customer, jack }) => customer && fitsJack(customer, jack, panel)));
}

// Rubys je Minute aller zahlenden Kunden
function getCustomerRubies() {
  return getOnlineCustomers().reduce((sum, { customer, panel, jack }) => sum + getCustomerPay(customer, getJackUnit(jack, panel)), 0);
}

// Bits je Minute aus den Downloads
function getCustomerBits(customers = getOnlineCustomers().map(({ customer }) => customer)) {
  return getBitsPerSecond() * customers.reduce((sum, customer) => sum + getCustomerType(customer.type).bitSeconds, 0);
}

// Datenmenge zu Bits: 8 GBit = 1 GB
function formatBytes(bits) {
  const { text, prefix } = splitSI(bits / 8);
  return `${text} ${prefix}B`;
}

// Neue Anfrage: passend zum besten Switch, größere Kunden öfter; ab und zu
// einer, für den noch Ports fehlen (als Ansporn, höchstens einer)
// (wanted: feste Kundenart, für die Szenen)
function createOffer(patch, now, wanted = null) {
  // nur Switches, zu denen auch Anschlüsse des Patchpanels führen
  const isOpen = (type) => patch.panels.some((panel) => panel.jacks.some((_, jack) => fitsUnit(type, getJackUnit(jack, panel))));
  const open = CUSTOMER_TYPES.filter(isOpen);
  if (!open.length) return null;
  // Großkunden klopfen erst an, wenn ein Switch mit VLANs im Rack steckt
  const next = CUSTOMER_TYPES.find((type) => !isOpen(type) && (!type.vlan || state.rack.units.some((unit) => unit && unit.vlans)));
  const hasLocked = patch.offers.some((offer) => !isOpen(getCustomerType(offer.type)));
  let type;
  if (wanted) {
    type = getCustomerType(wanted);
  } else if (next && !hasLocked && patch.offers.length && Math.random() < 0.2) {
    type = next;
  } else {
    let roll = Math.random() * (open.length * (open.length + 1)) / 2;
    type = open.find((_, i) => (roll -= i + 1) < 0) || open[open.length - 1];
  }
  const used = getConnectedCustomers().concat(patch.offers).filter(Boolean).map((customer) => customer.name);
  const free = type.names.filter((name) => !used.includes(name));
  // Kabelwunsch: Wer das schnellere verlangt, zahlt in der oberen Hälfte der Spanne
  const step = Math.floor(Math.random() * type.cats.length);
  const span = (type.rubies[1] - type.rubies[0]) / type.cats.length;
  const min = Math.ceil(type.rubies[0] + span * step);
  const max = Math.floor(type.rubies[0] + span * (step + 1));
  patch.seq++;
  return {
    id: patch.seq, type: type.id, name: orderPick(free.length ? free : type.names),
    cat: type.cats[step], rubies: min + Math.floor(Math.random() * (max - min + 1)), at: now, progress: 0, online: 0,
  };
}

// Nachschub: alle CUSTOMER_NEXT_MS eine Anfrage; ist die Liste voll, macht
// die älteste nach CUSTOMER_ROTATE_MS Platz (nie die gerade ausgewählte)
function updateOffers(patch, now) {
  if (now < patch.nextOfferAt) return;
  if (patch.offers.length >= CUSTOMER_OFFERS) {
    const old = patch.offers.findIndex((offer) => now - offer.at >= CUSTOMER_ROTATE_MS && offer.id !== customersView.selected);
    if (old < 0) return;
    patch.offers.splice(old, 1);
  }
  const offer = createOffer(patch, now);
  if (!offer) return; // noch kein Port im Rack: Die erste Anfrage kommt gleich nach dem Kauf
  patch.offers.push(offer);
  patch.nextOfferAt = getNextOfferAt(patch, now);
}

// Im Spieltakt: zahlen, neue Anfragen. Auch lange Takte (Hintergrund-Tab) zahlen genau.
function updateCustomers(seconds, now) {
  const patch = getPatch();
  if (!patch) return;
  updateOffers(patch, now);
  let rubies = 0;
  let bits = 0;
  const paid = []; // [Anschluss, Rubys] im Panel der Ansicht
  const sums = rackPanels.map(() => 0); // Rubys je Rack
  const risen = []; // Kunden mit neuem Stern
  let payments = 0; // Zahlungen dieses Takts (Glücks-Platte)
  getOnlineCustomers().forEach(({ customer, panel, jack }) => {
    const pay = getCustomerPay(customer, getJackUnit(jack, panel));
    const stars = getCustomerStars(customer);
    customer.progress += seconds;
    customer.online += seconds * getStarSpeed(); // Archiv-Platte: schneller Stammkunde (nas.js)
    if (getCustomerStars(customer) > stars) risen.push(customer);
    const times = Math.floor(customer.progress / CUSTOMER_PAY_S);
    if (!times) return;
    customer.progress -= times * CUSTOMER_PAY_S;
    rubies += times * pay;
    payments += times;
    sums[getPanelIndex(panel)] += times * pay;
    if (panel === getPanel()) paid.push([jack, times * pay]);
    bits += times * getCustomerBits([customer]);
  });
  if (risen.length) celebrateStars(risen);
  rollDiskLuck(payments); // Glücks-Platte (nas.js)
  if (!rubies) return;
  state.rubies += rubies;
  state.bits += bits;
  state.stats.totalEarned += bits;
  gainXp(bits);
  if (!uiReady || document.hidden) return;
  if (isPanelView()) paid.forEach(([jack, amount]) => floatPatchGain(jack, amount));
  if (garageEl.hidden) celebrateRubies(rubies);
  else if (!garageCam.busy) sums.forEach((sum, i) => { if (sum) floatGarageGain(rackPanels[i].el, `+${formatRubies(sum)}`, 'is-ruby'); });
}

// Neuer Stern: Schild und Liste neu zeichnen, Meldung unter dem Panel bzw. über dem Rack
function celebrateStars(customers) {
  saveGame();
  renderPanel();
  if (!uiReady || document.hidden) return;
  const customer = customers[customers.length - 1];
  const stars = getCustomerStars(customer);
  const home = getPatch().panels.find((panel) => panel.jacks.includes(customer)) || getPanel();
  if (isPanelView()) {
    showPatchNote(`<b>${customer.name}</b> hat jetzt ${starsHtml(stars)} und zahlt <b>+${formatRubies(getCustomerPay(customer, getJackUnit(Math.max(0, home.jacks.indexOf(customer)), home)))}</b> pro Minute.`);
    if (reduceMotion.matches) return;
    customers.forEach((item) => {
      const el = patchTagsEl.querySelector(`[data-tag="${getPanel().jacks.indexOf(item)}"] .cust-stars`);
      if (el && typeof el.animate === 'function') el.animate([{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1.6)', opacity: 1, offset: 0.5 }, { transform: 'scale(1)' }], { duration: 700, easing: 'ease-out' });
    });
  } else if (!garageEl.hidden && !garageCam.busy) { // versetzt, damit die Rubys lesbar bleiben
    setTimeout(() => {
      if (!garageEl.hidden && !garageCam.busy) floatGarageGain(rackPanels[getPanelIndex(home)].el, `${customer.name} ${'★'.repeat(stars)}`, 'is-star');
    }, 900);
  }
}

// Zahlung in der Patchpanel-Ansicht: Rubys steigen über dem Schild des Kunden auf
function floatPatchGain(jack, amount) {
  const tagEl = patchTagsEl.querySelector(`[data-tag="${jack}"]`);
  const el = tagEl && floatGarageGain(patchTagsEl, `+${formatRubies(amount)}`, 'is-ruby is-patch');
  if (!el) return;
  el.style.setProperty('--i', jack);
  el.style.bottom = `${tagEl.offsetHeight + 10}px`;
  const color = getCustomerType(getPanel().jacks[jack].type).color;
  tagEl.animate([{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: `0 0 20px 2px ${color}`, offset: 0.25 }, { boxShadow: '0 0 0 0 transparent' }], { duration: 900, easing: 'ease-out' });
}

function getSelectedOffer() {
  const patch = getPatch();
  return (patch && patch.offers.find((offer) => offer.id === customersView.selected)) || null;
}

// Anfrage mit dem Kabel in diesem Anschluss verbinden (dort steckt ein Kabel ohne Kunde)
function connectCustomer(offerId, jack) {
  const panel = getPanel();
  const { offers } = getPatch() || { offers: [] };
  const index = panel ? offers.findIndex((offer) => offer.id === offerId) : -1;
  if (index < 0 || !panel.plugs[jack] || panel.jacks[jack] || !fitsJack(offers[index], jack)
    || !isCableFast(panel.plugs[jack], offers[index])) return false;
  const [customer] = offers.splice(index, 1);
  customer.progress = 0;
  customer.online = 0;
  panel.jacks[jack] = customer;
  customersView.linkedAt[customer.id] = performance.now();
  customersView.selected = null;
  showPatchNote(`<b>${customer.name}</b> ist online und zahlt <b>+${getCustomerPay(customer, getJackUnit(jack))} Rubys</b> pro Minute.`);
  afterCableChange();
  playSound('online');
  const tagEl = patchTagsEl.querySelector(`[data-tag="${jack}"]`);
  if (tagEl && !reduceMotion.matches && typeof tagEl.animate === 'function') {
    tagEl.animate([{ opacity: 0, transform: 'translate(-50%, 10px) scale(0.8)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
  return true;
}

// Anfrage annehmen (oder die Auswahl zurücknehmen). Steckt schon ein passendes
// Kabel ohne Kunde, ist er sofort online: am kleinsten Switch, der reicht.
function acceptOffer(offerId) {
  const panel = getPanel();
  const offer = panel && getPatch().offers.find((item) => item.id === offerId);
  if (!offer) return;
  if (customersView.selected === offerId) {
    customersView.selected = null;
    afterCableChange();
    return;
  }
  const jacks = panel.jacks.map((_, jack) => jack).filter((jack) => !panel.jacks[jack] && fitsJack(offer, jack));
  const ready = jacks.filter((jack) => panel.plugs[jack] && isCableFast(panel.plugs[jack], offer))
    .sort((a, b) => getRackUnitPorts(getJackUnit(a)) - getRackUnitPorts(getJackUnit(b)));
  if (ready.length) {
    connectCustomer(offerId, ready[0]);
    return;
  }
  customersView.selected = offerId;
  customersView.note = null;
  afterCableChange();
}

function declineOffer(offerId) {
  const patch = getPatch();
  if (!patch) return;
  patch.offers = patch.offers.filter((offer) => offer.id !== offerId);
  if (customersView.selected === offerId) customersView.selected = null;
  afterCableChange();
}

/* ----- Weiße HE im Rack: Anschlüsse und Kabel -----
 * Kabel in Einheiten von 1 % der Rack-Breite (cqw, wie das CSS des Racks): vom
 * Anschluss nach unten, rechts am Rack vorbei und in die HE des Switches.
 * Linke Anschlüsse laufen unten und innen, so kreuzt sich nichts. */
function getCablePath(jack, panel) {
  const he = 93.6 * ((rackView.heH || 92) / RACKY_DESIGN_W);
  const top = he + 2.4;
  const model = getPanelModel(panel);
  const x = model.x + jack * model.step;
  const lane = (jack * 5) / (model.jacks - 1); // 0 bis 5, egal wie viele Anschlüsse
  const run = top - 0.7 - lane * 0.9;
  const side = 101.5 + lane * 1.3;
  const unit = getJackUnit(jack, panel) % RACK_HE; // Lage im eigenen Rack (nicht die HE-Nummer: Hochrack zählt bis 12)
  const per = getJacksPerUnit(panel);
  const y = top + 3.2 + 1.8 + unit * (he + 1.6) + he / 2 + (per > 1 ? 1.3 - (2.6 * (jack % per)) / (per - 1) : 0);
  return `M${x} ${1.2 + he / 2}V${run - 1}q0 1 1 1H${side - 1}q1 0 1 1V${y - 1}q0 1 -1 1H97.5`;
}

// Maße der Anschlüsse ans CSS geben; viele Anschlüsse: kleine Schilder (is-dense)
function applyPanelModel() {
  const { jacks, x, step } = getPanelModel();
  const apply = (el, model) => {
    el.style.setProperty('--jn', model.jacks);
    el.style.setProperty('--jx', model.x);
    el.style.setProperty('--js', model.step);
  };
  apply(patchWrapperEl, getPanelModel());
  getPatch().panels.forEach((panel) => {
    const i = panel.place;
    apply(rackPanels[i].el, getPanelModel(panel));
    rackPanels[i].cables.style.setProperty('--w', Math.max(0.5, getPanelModel(panel).step / 8));
  });
  patchWrapperEl.classList.toggle('is-dense', step < 6);
  patchWrapperEl.classList.toggle('is-wide', x < 45); // Schilder bis links: Karte darüber
  // welche Anschlüsse zu welcher HE gehören (immer zwischen zwei Kabeln)
  const per = getJacksPerUnit();
  patchEl.querySelector('.patch-hes').innerHTML = Array.from({ length: jacks / per }, (_, i) => `<span class="patch-he" style="--i: ${i * per + Math.floor(per / 2) - 0.5}">HE ${i + 1}</span>`).join('');
}

// Über renderRack; nur bei Änderung neu zeichnen
function renderPanel() {
  const panel = getPanel();
  const { panels } = getPatch() || { panels: [] };
  rackPanels.forEach(({ el, cables }, i) => {
    const on = Boolean(panel) && Boolean(getPanelAt(i));
    if (el.hidden === on) el.hidden = !on;
    if (cables.classList.contains('is-on') !== on) cables.classList.toggle('is-on', on);
  });
  if (!panel) return;
  const key = `${rackView.heH}|${getPanelIndex()}|${getLineSupply() > 0}|${state.rack.servers.map((server) => server.at).join()}|${panels.map((item) => `${item.place}${item.model}|${item.jacks.map((customer, i) => (customer ? `${customer.id}:${getCustomerStars(customer)}:${getCustomerPay(customer, getJackUnit(i, item))}:${fitsJack(customer, i, item)}` : '-')).join()}|${item.plugs.join()}`).join('|')}|${state.rack.units.map((unit, i) => (unit ? getRackUnitPorts(i) > 0 : '-')).join()}`;
  if (customersView.panelKey === key) return;
  customersView.panelKey = key;
  applyPanelModel();
  // is-on = Kunde (farbiger Rand), has-cable = eingestecktes Kabel (gefüllt)
  const jacksHtml = (item) => item.jacks.map((customer, i) => {
    const cable = getCableProduct(item.plugs[i]);
    const classes = [customer && 'is-on', customer && !fitsJack(customer, i, item) && 'is-paused', cable && 'has-cable'].filter(Boolean).join(' ');
    const colors = `${customer ? `--c: ${getCustomerType(customer.type).color};` : ''}${cable ? `--k: ${cable.color}` : ''}`;
    // Alter der Verbindung als negative Verzögerung: Neuzeichnen startet die LED nicht neu
    const age = Math.min(60000, performance.now() - ((customer && customersView.linkedAt[customer.id]) ?? -60000));
    return `<i data-n="${i + 1}" class="${classes}" style="${colors}"><em class="jack-led" style="--age: ${-Math.round(age)}ms; --beat: ${2100 + i * 230}ms"></em></i>`;
  }).join('');
  patchEl.querySelector('.rack-panel-jacks').innerHTML = jacksHtml(panel);
  panels.forEach((item) => { rackPanels[item.place].el.querySelector('.rack-panel-jacks').innerHTML = jacksHtml(item); });
  cableStage.markKey = null; // Markierungen neu setzen
  markCableTargets();
  // Schilder über dem großen Panel: wer hängt an welchem Kabel?
  patchTagsEl.innerHTML = panel.plugs.map((plug, i) => {
    const customer = panel.jacks[i];
    if (!customer) {
      const unit = getJackUnit(i);
      const text = !state.rack.units[unit] && !getServerAt(unit) ? 'HE leer' : !isJackLive(i) ? 'kein Port' : plug ? 'ohne Kunde' : 'frei';
      return `<div class="patch-tag is-idle${text === 'frei' || text === 'ohne Kunde' ? ' is-free' : ''}" style="--i: ${i}" title="Port ${i + 1}: ${text}"><span>${text}</span></div>`;
    }
    const type = getCustomerType(customer.type);
    const pay = getCustomerPay(customer, getJackUnit(i));
    const stars = getCustomerStars(customer);
    // Name und Details stehen in der Karte (updatePatchCard)
    const paused = !fitsJack(customer, i);
    return `<div class="patch-tag${paused ? ' is-paused' : ''}" data-tag="${i}" tabindex="0" style="--i: ${i}; --c: ${type.color}" aria-label="${customer.name} (${type.label}): ${paused ? `wartet auf ${getNeedText(type)}` : `+${pay} Rubys pro Minute`}, Kabel ${getCableProduct(plug).cat}">
      <span class="tag-ring" data-pay="${i}">${customerIcon(type)}</span><span class="patch-tag-pay">${paused ? '–' : `+${pay}`}</span>
      ${starsHtml(stars) || `<span class="cust-stars"><i>${'★'.repeat(CUSTOMER_STARS.length)}</i></span>`}</div>`;
  }).join('');
  panels.forEach((item) => { rackPanels[item.place].cables.innerHTML = item.jacks.map((customer, jack) => {
    if (!customer) return '';
    const path = getCablePath(jack, item);
    return `<g data-jack="${jack}" class="${fitsJack(customer, jack, item) ? '' : 'is-paused'}" style="--c: ${getCableProduct(item.plugs[jack]).color}"><path class="cable-edge" d="${path}"/><path class="cable" d="${path}"/><path class="cable-flow" d="${path}"/></g>`;
  }).join(''); });
  panels.forEach((item) => rackPanels[item.place].el.setAttribute('aria-label',
    `Patchpanel${panels.length > 1 ? ` auf ${getRackName(item.place)}` : ''}: ${item.jacks.filter(Boolean).length} von ${item.jacks.length} Kunden angeschlossen – heranzoomen`));
  // Umschalter in der Patchpanel-Ansicht
  patchRacksEl.hidden = panels.length < 2;
  patchRacksEl.innerHTML = panels.length < 2 ? '' : getPlaces().map(getPanelAt).filter(Boolean).map((item) => `<button type="button" data-panel="${item.place}" aria-pressed="${item === panel}">${getPlaceName(item.place)}<small>${item.jacks.filter(Boolean).length}/${item.jacks.length}</small></button>`).join('');
}

// Patchpanel-Ansicht: zum Panel des anderen Racks wechseln (eine angenommene Anfrage bleibt angenommen)
function switchPanel(index) {
  if (!getPanelAt(index) || index === getPanelIndex() || garageCam.busy || !isPanelView()) return;
  stopCables(); // lose Kabel liegen wieder im Inventar
  const side = getPlaceOrder().indexOf(index) > getPlaceOrder().indexOf(getPanelIndex()) ? 34 : -34;
  customersView.active = index;
  customersView.note = null;
  renderPanel();
  updateBase();
  startCables();
  afterCableChange();
  patchRacksEl.querySelector(`[data-panel="${index}"]`).focus({ preventScroll: true });
  if (reduceMotion.matches || typeof patchEl.animate !== 'function') return;
  [patchEl, patchTagsEl, cableLayerEl].forEach((el) => el.animate(
    [{ opacity: 0, translate: `${side}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' }));
}


// Kauf: die weiße HE setzt sich von oben aufs Rack
function playPanelArrive(el = rackPanelEl) {
  if (reduceMotion.matches || typeof el.animate !== 'function') return;
  rackFx.busy = true;
  playSound('land');
  const anim = el.animate([
    { transform: 'translateY(-260%)', opacity: 0 },
    { transform: 'translateY(0)', opacity: 1, offset: 0.7, easing: 'ease-out' },
    { transform: 'translateY(-8%)', offset: 0.84 },
    { transform: 'translateY(0)' },
  ], { duration: 850, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' });
  anim.onfinish = anim.oncancel = () => { rackFx.busy = false; };
}

// Größeres Panel: Kunden und Kabel bleiben an ihrem Switch
function upgradePanel(model) {
  showRackOverview(); // ein Kabel in der Hand kommt vorher zurück
  const { panels } = getPatch();
  const [old] = panels;
  const panel = createPanel(model, old.place);
  old.jacks.forEach((customer, jack) => {
    const to = getJackUnit(jack, old) * getJacksPerUnit(panel) + (jack % getJacksPerUnit(old));
    panel.jacks[to] = customer;
    panel.plugs[to] = old.plugs[jack];
  });
  panels[0] = panel;
  saveGame();
  updateRack();
  updateCustomersUi();
  playPanelArrive();
}

// Weiteres Panel auf ein anderes Rack: eigene Anschlüsse, Inventar und Anfragen sind gemeinsam
function installExtraPanel(place) {
  getPatch().panels.push(createPanel('patch12', place));
  customersView.active = place; // dort geht es gleich weiter
  saveGame();
  showRackOverview();
  updateRack();
  updateCustomersUi();
  playPanelArrive(rackPanels[place].el);
}

function installPanel(model = 'patch6') {
  if (!state.rack || state.rack.patch) return false;
  const now = Date.now();
  const patch = createPatchState(model);
  state.rack.patch = patch;
  patch.stock[CABLE_PRODUCTS[0].id] = 1; // ein Kabel liegt bei
  for (let i = 0; i < 2; i++) { // zwei Anfragen warten schon
    const offer = createOffer(patch, now);
    if (offer) patch.offers.push(offer);
  }
  patch.nextOfferAt = now + randomBetween(CUSTOMER_NEXT_MS);
  saveGame();
  updateRack();
  updateCustomersUi();
  playPanelArrive();
  return true;
}

/* ----- Fenster "Anfragen" (nur in der Patchpanel-Ansicht) ----- */
const CUSTOMER_ICONS = {
  home: '<path d="M4 11 12 4l8 7"/><path d="M6.5 9.5V20h11V9.5"/><path d="M10 20v-5h4v5"/>',
  gamer: '<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4M15.5 12h.01M18 14h.01"/>',
  shop: '<path d="M4 10 5.5 5h13L20 10"/><path d="M5.5 10v10h13V10M4 10h16M10 20v-5.5h4V20"/>',
  firm: '<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M9.5 7h.01M14.5 7h.01M9.5 11h.01M14.5 11h.01M9.5 15h.01M14.5 15h.01M11 21v-3h2v3"/>',
  corp: '<path d="M4 21V9l7-3v15M11 21V3l9 4v14M2.5 21h19"/><path d="M7.5 11.5h.01M7.5 15.5h.01M15.5 9.5h.01M15.5 13h.01M15.5 16.5h.01"/>',
};
const customerIcon = (type) => `<span class="cust-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${CUSTOMER_ICONS[type.id]}</svg></span>`;
const NO_PORT_TEXT = 'Noch hat kein Switch im Rack einen Port. Kauf zuerst einen, dann melden sich Kunden.';
const portsText = (ports) => `${ports} ${ports === 1 ? 'Port' : 'Ports'}`;

// Verlangtes Kabel einer Anfrage. Liegt keines bereit, führt ein Klick in den Shop
function catHtml(offer) {
  const cable = CABLE_PRODUCTS[offer.cat];
  const text = `${offer.cat < CABLE_PRODUCTS.length - 1 ? 'ab ' : ''}${cable.cat} · ${cable.speed}`;
  return hasCableFor(offer)
    ? `<span class="cust-cat" style="--k: ${cable.color}">${text}</span>`
    : `<button type="button" class="cust-cat is-missing" style="--k: ${cable.color}" data-shop aria-label="Kabel ${text} fehlt dir, zum Shop">${text}<b>fehlt – Shop</b></button>`;
}

function renderCustomers() {
  const panel = getPanel();
  if (!panel || customersWindowEl.hidden) return;
  const { offers } = getPatch();
  const ports = state.rack.units.map((_, i) => getRackUnitPorts(i));
  const key = JSON.stringify([getPanelIndex(), offers.map((o) => getOtherPanels(o).length), panel.jacks.map((c) => c && [c.id, getCustomerStars(c)]), offers.map((o) => o.id), customersView.selected, ports, offers.map(hasCableFor), offers.map((offer) => panel.jacks.some((_, jack) => fitsJack(offer, jack)))]);
  if (customersView.key !== key) {
    customersView.key = key;
    customersBodyEl.innerHTML = `
    <header class="cust-head">
      <h2 class="base-title">Anfragen</h2>
      <p id="customers-sum"></p>
    </header>
    ${offers.map((offer) => {
    const type = getCustomerType(offer.type);
    const fits = panel.jacks.some((_, jack) => fitsJack(offer, jack));
    const picked = offer.id === customersView.selected;
    const [other] = getOtherPanels(offer);
    const need = fits ? '' : ` · ${other ? `passt an ${getRackName(getPanelIndex(other))}` : `braucht ${getNeedText(type)}`}`;
    return `<article class="cust-offer${picked ? ' is-picked' : ''}${fits ? '' : ' is-locked'}" style="--c: ${type.color}">
      ${customerIcon(type)}
      <span class="cust-info"><b>${offer.name}</b><span>${type.label}${need}</span>${type.quotes ? `<q>${type.quotes[offer.name]}</q>` : ''}</span>
      <span class="cust-pay">+${offer.rubies}<small>/min</small></span>
      <span class="cust-actions">${catHtml(offer)}
        ${fits ? `<button type="button" class="base-btn${picked ? '' : ' is-primary'}" data-offer="${offer.id}">${picked ? 'Doch nicht' : 'Annehmen'}</button>` : ''}
        <button type="button" class="base-btn cust-decline" data-decline="${offer.id}" aria-label="${offer.name} ablehnen" title="Ablehnen">✕</button>
      </span>
    </article>`;
  }).join('') || `<p class="inv-empty">${getBestRackPorts() ? 'Gerade keine Anfragen. Gleich meldet sich jemand.' : NO_PORT_TEXT}</p>`}`;
  }
  const text = getConnectedCustomers().length
    ? `Downloads deiner Kunden: ${formatBytes(getCustomerBits())} (+${formatBits(getCustomerBits())}) pro Minute`
    : 'Annehmen, dann ein Kabel in einen leuchtenden Anschluss ziehen.';
  const sumEl = document.getElementById('customers-sum');
  if (sumEl.dataset.text !== text) {
    sumEl.dataset.text = text;
    sumEl.innerHTML = text;
  }
}

// Im Spieltakt: Knopf nur in der Patchpanel-Ansicht; Punkt am Knopf und am
// Panel im Rack, solange eine Anfrage auf einen freien Anschluss passt
function updateCustomersUi() {
  const patch = getPatch();
  const visible = isPanelView();
  if (dockCustomersEl.hidden === visible) {
    dockCustomersEl.hidden = !visible;
    if (!visible && openDockWindow === 'customers') setDockWindow(null);
  }
  const open = rackPanels.map((_, i) => {
    const panel = getPanelAt(i);
    return Boolean(panel) && patch.offers.some((offer) => panel.jacks.some((customer, jack) => !customer && fitsJack(offer, jack, panel)));
  });
  const waiting = open.some(Boolean);
  if (customersBadgeEl.hidden === waiting) customersBadgeEl.hidden = !waiting;
  rackPanels.forEach(({ el }, i) => { if (el.classList.contains('has-offer') !== open[i]) el.classList.toggle('has-offer', open[i]); });
  if (!visible) {
    customersView.selected = null;
    customersView.note = null;
    return;
  }
  renderCustomers();
  patchTagsEl.querySelectorAll('[data-pay]').forEach((ring) => {
    const customer = getPanel().jacks[Number(ring.dataset.pay)];
    if (customer) ring.style.setProperty('--p', `${((customer.progress / CUSTOMER_PAY_S) * 100).toFixed(1)}%`);
  });
  updatePatchCounter();
  updatePatchCard();
}

const getPayWait = (customer) => Math.max(1, Math.ceil(CUSTOMER_PAY_S - customer.progress));

// Mitte oben: Guthaben, darunter Einkommen, Belegung und nächste Zahlung
function updatePatchCounter() {
  const rubies = formatRubies(state.rubies, false);
  if (patchRubiesEl.textContent !== rubies) patchRubiesEl.textContent = rubies;
  const customers = getConnectedCustomers();
  const online = getOnlineCustomers();
  const waiting = customers.length - online.length;
  const html = customers.length
    ? `<b>+${formatRubies(getCustomerRubies(), false)} pro Minute</b><span>${customers.length} von ${getJackTotal()} Kunden${waiting ? `, ${waiting} ${waiting === 1 ? 'wartet' : 'warten'} auf Ports` : ''}</span>${online.length ? `<span>nächste Zahlung in ${Math.min(...online.map(({ customer }) => getPayWait(customer)))} s</span>` : ''}`
    : '<span>Noch zahlt kein Kunde</span>';
  if (patchIncomeEl.dataset.html === html) return;
  patchIncomeEl.dataset.html = html;
  patchIncomeEl.innerHTML = html;
}

// Karte links über dem Panel: Details zum Schild unter der Maus (oder mit Tastaturfokus).
// Im Spieltakt geprüft, weil die Schilder bei Änderungen neu gebaut werden.
function updatePatchCard() {
  const panel = getPanel();
  const tagEl = panel && !cableStage.drag && patchTagsEl.querySelector('[data-tag]:is(:hover, :focus-visible)');
  const jack = tagEl ? Number(tagEl.dataset.tag) : -1;
  const customer = tagEl ? panel.jacks[jack] : null;
  if (patchCardEl.hidden === Boolean(customer)) patchCardEl.hidden = !customer;
  if (!customer) return;
  const type = getCustomerType(customer.type);
  const cable = getCableProduct(panel.plugs[jack]);
  const html = `${customerIcon(type)}<span class="patch-card-info"><b>${customer.name}</b>
    <span>${type.label} · Port ${jack + 1} · ${cable.cat} (${cable.speed})</span>
    <span>${fitsJack(customer, jack) ? `<strong>+${getCustomerPay(customer, getJackUnit(jack))} Rubys</strong> in ${getPayWait(customer)} s` : `<strong>Wartet:</strong> braucht ${getNeedText(type)} in ${getHeText(getJackUnit(jack))}`}</span>
    <span>${getNextStarText(customer)}</span>${type.quotes ? `<q>${type.quotes[customer.name]}</q>` : ''}</span>`;
  if (patchCardEl.dataset.html === html) return;
  patchCardEl.dataset.html = html;
  patchCardEl.style.setProperty('--c', type.color);
  patchCardEl.innerHTML = html;
}

function initCustomers() {
  customersBodyEl.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.offer) acceptOffer(Number(button.dataset.offer));
    else if (button.dataset.decline) declineOffer(Number(button.dataset.decline));
    else if ('shop' in button.dataset) setDockWindow('shop');
  });
  patchRacksEl.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) switchPanel(Number(button.dataset.panel));
  });
  ['pointerover', 'pointerout', 'focusin', 'focusout'].forEach((type) => patchTagsEl.addEventListener(type, updatePatchCard));
  updateCustomersUi();
}

/* ---------- VLANs: Ports des Racky V2 einteilen ----------
 * Knopf im Aktionsmenü, nur herangezoomt an einem Switch mit VLANs. Im Fenster
 * wählt man ein VLAN und malt damit über die Ports (Klick oder Ziehen). Noch
 * nicht gekaufte Ports lassen sich schon einteilen, sie zählen ab dem Kauf.
 * Die Farben stehen auch am großen Switch und im Rack (data-vlan am Port). */
const vlansWindowEl = document.getElementById('vlans-window');
const vlansBodyEl = document.getElementById('vlans-body');
const dockVlansEl = document.getElementById('dock-vlans');
const vlansBadgeEl = document.getElementById('vlans-badge');
const vlanView = { brush: 1, key: null, live: null, slots: null, paint: null };

const getMainUnit = () => (state.rack && state.rack.main !== null ? state.rack.units[state.rack.main] : null);

// Gekaufte Ports je VLAN: [ohne, Produktion, Kunden, Klicks]
function getVlanCounts(unit, ports) {
  const counts = [0, ...VLANS.map(() => 0)];
  if (unit && unit.vlans) unit.vlans.slice(0, ports).forEach((vlan) => { counts[vlan] += 1; });
  return counts;
}

// Alle Ports des Modells gekauft und im selben VLAN?
const isVlanPure = (unit, counts) => counts.slice(1).includes(unit.vlans.length);

// Bonus eines VLANs (z. B. 0,24 = +24 %) für den Switch in einer HE
function getVlanBonus(id, index, ports = getRackUnitPorts(index)) {
  const unit = state.rack && state.rack.units[index];
  if (!unit || !unit.vlans) return 0;
  const counts = getVlanCounts(unit, ports);
  const vlan = VLANS.findIndex((item) => item.id === id);
  return counts[vlan + 1] * VLANS[vlan].perPort * (isVlanPure(unit, counts) ? VLAN_PURE : 1);
}

function getMainVlanBonus(id, ports = getPortCount()) {
  return getMainUnit() ? getVlanBonus(id, state.rack.main, ports) : 0;
}

const hasFreeVlanPort = (index) => {
  const unit = state.rack.units[index];
  return Boolean(unit && unit.vlans) && getVlanCounts(unit, getRackUnitPorts(index))[0] > 0;
};

// Einteilung eines Einschubs ändern. Geparkte Switches produzieren mit fester
// Leistung (unit.rate): Der alte Bonus kommt heraus, der neue hinein.
function setUnitVlans(index, vlans) {
  const unit = state.rack.units[index];
  const before = 1 + getVlanBonus('auto', index);
  unit.vlans = vlans;
  if (index !== state.rack.main) unit.rate *= (1 + getVlanBonus('auto', index)) / before;
}

function renderVlans() {
  const unit = getMainUnit();
  if (!unit || !unit.vlans || vlansWindowEl.hidden) return;
  const index = state.rack.main;
  const others = state.rack.units.filter((item, i) => item && item.vlans && i !== index).length;
  const key = `${index}:${unit.boughtAt}:${others}`;
  if (vlanView.key !== key) {
    vlanView.key = key;
    vlanView.live = null;
    vlansBodyEl.innerHTML = `
      <header class="base-hero">
        <span class="base-hero-icon">${dockVlansEl.querySelector('svg').outerHTML}</span>
        <span class="base-kicker">${getSwitchModel().name} · ${getHeText(index)}</span>
        <h2 class="base-title">VLANs</h2>
        <p class="base-text">Wähl ein VLAN und zieh damit über die Ports. Umstellen kostet nichts.</p>
      </header>
      <div class="vlan-brushes" role="radiogroup" aria-label="VLAN wählen">
        ${VLANS.map((vlan, i) => `<button type="button" role="radio" class="vlan-brush" data-brush="${i + 1}" data-vlan="${i + 1}"><i></i><b>${vlan.name}</b><small>+${(vlan.perPort * 100).toLocaleString('de-DE')} % je Port</small></button>`).join('')}
      </div>
      <div class="vlan-ports" role="group" aria-label="Ports">${unit.vlans.map((_, p) => `<button type="button" class="vlan-port" data-port="${p}"><span>${p + 1}</span></button>`).join('')}</div>
      <div class="vlan-actions">
        <button type="button" class="base-btn" data-vlan-all>Alle Ports füllen</button>
        ${others ? `<button type="button" class="base-btn" data-vlan-copy>Auf alle V2 übertragen</button>` : ''}
      </div>
      <dl class="base-facts vlan-facts">${VLANS.map((vlan, i) => `<div data-vlan="${i + 1}"><dt><i></i>${vlan.text}</dt><dd></dd></div>`).join('')}</dl>
      <p class="vlan-note"></p>
      <p class="vlan-note vlan-corp"></p>`;
  }
  const ports = getPortCount();
  const customers = getPatch() ? getOnlineCustomers().filter(({ panel, jack }) => getJackUnit(jack, panel) === index).length : 0;
  // Großkunden: reicht das Kunden-VLAN, und wartet hier schon einer darauf?
  const corp = CUSTOMER_TYPES.find((type) => type.vlan);
  const waiting = !getPatch() || fitsUnit(corp, index) ? 0 : getPatch().panels
    .flatMap((panel) => panel.jacks.filter((customer, jack) => customer && customer.type === corp.id && getJackUnit(jack, panel) === index)).length;
  const live = `${unit.vlans.join('')}:${ports}:${vlanView.brush}:${customers}:${waiting}`;
  if (vlanView.live === live) return;
  vlanView.live = live;
  const counts = getVlanCounts(unit, ports);
  vlansBodyEl.querySelectorAll('.vlan-brush').forEach((el) => el.setAttribute('aria-checked', String(Number(el.dataset.brush) === vlanView.brush)));
  vlansBodyEl.querySelectorAll('.vlan-port').forEach((el, p) => {
    el.dataset.vlan = unit.vlans[p];
    el.classList.toggle('is-off', p >= ports);
    const name = unit.vlans[p] ? VLANS[unit.vlans[p] - 1].name : 'ohne VLAN';
    el.setAttribute('aria-label', `Port ${p + 1}: ${name}${p >= ports ? ', noch nicht gekauft' : ''}`);
  });
  vlansBodyEl.querySelectorAll('.vlan-facts dd').forEach((el, i) => {
    const bonus = getVlanBonus(VLANS[i].id, index);
    el.textContent = `+${(bonus * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
    el.classList.toggle('is-empty', !bonus);
  });
  const all = unit.vlans.length;
  const note = isVlanPure(unit, counts)
    ? `★ Spezialist: alle ${all} Ports in einem VLAN, Bonus × ${VLAN_PURE.toLocaleString('de-DE')}.`
    : `Spezialist: ${all} Ports in einem einzigen VLAN erhöhen den Bonus noch einmal um ein Viertel.`;
  const noteEl = vlansBodyEl.querySelector('.vlan-note');
  noteEl.classList.toggle('is-pure', isVlanPure(unit, counts));
  const corpEl = vlansBodyEl.querySelector('.vlan-corp');
  // Nur wo auch Anschlüsse des Patchpanels hinführen (nicht an HE 5 und 6)
  corpEl.hidden = !getPatch() || !getPatch().panels.some((panel) => panel.jacks.some((_, jack) => getJackUnit(jack, panel) === index));
  corpEl.classList.toggle('is-pure', counts[2] >= corp.vlan);
  corpEl.classList.toggle('is-warn', waiting > 0);
  corpEl.textContent = waiting ? `${waiting === 1 ? 'Ein Großkunde wartet' : `${waiting} Großkunden warten`} hier und ${waiting === 1 ? 'zahlt' : 'zahlen'} nicht: Es braucht ${corp.vlan} Ports im Kunden-VLAN.`
    : counts[2] >= corp.vlan ? '★ Großkunden können sich an diesen Switch anschließen.'
    : `Ab ${corp.vlan} Ports im Kunden-VLAN kannst du hier Großkunden anschließen (${counts[2]} von ${corp.vlan}).`;
  noteEl.textContent = counts[2] && !customers ? `An diesem Switch zahlt gerade kein Kunde, das Kunden-VLAN bringt hier also nichts. ${note}` : note;
}

// Farben der Ports am großen Switch (im Rack: buildRackMini)
function paintPortVlans() {
  const unit = getMainUnit();
  const key = unit && unit.vlans ? unit.vlans.join('') : '';
  if (vlanView.slots === key) return;
  vlanView.slots = key;
  portSlots.forEach(({ slot }, p) => { slot.dataset.vlan = key ? unit.vlans[p] || 0 : 0; });
}

// Im Spieltakt (über updateBase): Knopf, Punkt, Farben, offenes Fenster
function updateVlans() {
  const unit = getMainUnit();
  const visible = Boolean(unit && unit.vlans) && document.body.classList.contains('switch-view') && !isPanelView() && !isServerView();
  if (dockVlansEl.hidden === visible) {
    dockVlansEl.hidden = !visible;
    if (!visible && openDockWindow === 'vlans') setDockWindow(null);
  }
  paintPortVlans();
  if (!visible) return;
  const free = hasFreeVlanPort(state.rack.main);
  if (vlansBadgeEl.hidden === free) vlansBadgeEl.hidden = !free;
  renderVlans();
}

function changeVlans(change) {
  const unit = getMainUnit();
  if (!unit || !unit.vlans) return;
  setUnitVlans(state.rack.main, unit.vlans.map(change));
  updateVlans();
}

function initVlans() {
  let last = null; // letzte Zeigerposition, damit schnelles Ziehen keinen Port auslässt
  const portAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return el && vlansBodyEl.contains(el) ? el.closest('.vlan-port') : null;
  };
  const paint = (el) => {
    const port = Number(el.dataset.port);
    const unit = getMainUnit();
    if (unit && unit.vlans && unit.vlans[port] !== vlanView.paint) changeVlans((vlan, p) => (p === port ? vlanView.paint : vlan));
  };
  // Schon in dieser Farbe? Dann radiert der Strich stattdessen
  const pickPaint = (el) => (Number(el.dataset.vlan) === vlanView.brush ? 0 : vlanView.brush);
  const stop = () => {
    if (vlanView.paint === null) return;
    vlanView.paint = null;
    updateUI();
    saveGame();
  };
  vlansBodyEl.addEventListener('pointerdown', (event) => {
    const el = event.target.closest('.vlan-port');
    if (!el || event.button !== 0) return;
    vlanView.paint = pickPaint(el);
    last = { x: event.clientX, y: event.clientY };
    paint(el);
  });
  window.addEventListener('pointermove', (event) => {
    if (vlanView.paint === null) return;
    const { clientX: x, clientY: y } = event;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) / 8));
    for (let i = 1; i <= steps; i++) {
      const el = portAt(last.x + ((x - last.x) * i) / steps, last.y + ((y - last.y) * i) / steps);
      if (el) paint(el);
    }
    last = { x, y };
  });
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
  vlansBodyEl.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.brush) {
      vlanView.brush = Number(button.dataset.brush);
      renderVlans();
      return;
    }
    if (button.dataset.port) {
      if (event.detail !== 0) return; // Maus: schon beim Drücken gemalt
      vlanView.paint = pickPaint(button); // Tastatur
      paint(button);
      stop();
      return;
    }
    if ('vlanAll' in button.dataset) changeVlans(() => vlanView.brush);
    if ('vlanCopy' in button.dataset) {
      const { vlans } = getMainUnit();
      state.rack.units.forEach((unit, i) => { if (unit && unit.vlans && i !== state.rack.main) setUnitVlans(i, [...vlans]); });
      button.textContent = 'Übertragen ✓';
      setTimeout(() => { button.textContent = 'Auf alle V2 übertragen'; }, 1600);
    }
    updateUI();
    saveGame();
  });
  updateVlans();
}

/* ---------- Patchpanel-Ansicht: Inventar und Kabel ----------
 * Klick auf das Patchpanel im Rack zoomt heran wie bei einem Switch (zoomToPanel,
 * garageCam.view = 'panel', CSS body.panel-view). Dort steht es groß im
 * Spielbereich (#patch-wrapper). Darunter liegt das Inventar als
 * Kabelleiste (#cable-tray), rechts stehen die Anfragen.
 *  - Kabel kommen aus dem Shop (CABLE_PRODUCTS, Seite "Zubehör").
 *  - getPatch().stock = { Kabel-ID: Anzahl im Inventar },
 *    getPanel().plugs = [Kabel-ID|null …] (eingesteckt).
 *  - Antippen: Das Kabel fliegt von selbst in den passenden Anschluss (tapRope).
 *    Ziehen: Der Stecker hängt an der Maus.
 *  - Alle Kabel gehen in der Bürstenleiste direkt unter dem Panel (.patch-guide)
 *    nach hinten: Sie hängen im Bogen davor und laufen in den Schatten des
 *    Schlitzes. Das Ende läuft im Schlitz mit (rope.ax), darunter bleibt Platz.
 *  - Lose Kabel (cableStage.ropes mit jack = null) zählen bis zum Einstecken
 *    weiter zum Inventar. Daneben losgelassen fliegt der Stecker in die Leiste
 *    zurück (sendRopeHome), dann zieht die Rolle das Kabel ein (rope.reel).
 *  - Ein Kabel ist steif: eine einzige Kurve (drawRope). rope.link: 0 = das Ende
 *    ist noch in der Rolle, 1 = im Schlitz. Beim Bewegen biegt es sich leicht nach.
 *  - Ruhende Kabel (rope.still) werden weder gerechnet noch neu gezeichnet.
 *  - rope.flight: selbstständiger Flug (zum Anschluss oder zurück in die Leiste).
 *  - rope.customer: Kunde eines gerade herausgezogenen Kabels. Er zieht mit um,
 *    wenn man es gleich wieder einsteckt, und geht, wenn man es fallen lässt. */
const patchWrapperEl = document.getElementById('patch-wrapper');
const patchEl = document.getElementById('patch');
const patchHintEl = document.getElementById('patch-hint');
const cableLayerEl = document.getElementById('cable-layer');
const trayEl = document.getElementById('cable-tray');
const trayView = { key: null };

const CABLE_STEP = 1 / 120;      // fester Rechenschritt (s)
const CABLE_SNAP = 40;           // Fangbereich eines Anschlusses (px bei voller Größe)
const CABLE_PULL = 18;           // so weit ziehen, bis sich ein Stecker löst
const CABLE_LINK_MS = 170;       // Kabel schießt aus der Rolle in den Schlitz …
const CABLE_REEL_MS = 260;       // … und wird am Ende wieder eingezogen
const CABLE_GUIDE = 5.4;         // Höhe der Bürstenleiste (% der Panel-Breite, wie im CSS)
const CABLE_BRISTLE = 0.55;      // Abstand der Borsten (ebenso)
const CABLE_EXIT = 29;           // hier verlässt das Kabel den Stecker (unter seiner Mitte)
const PATCH_UNIT = RACKY_DESIGN_W / 93.6; // 1 % der Patchpanel-Breite bei voller Größe (px)
const cableStage = { raf: 0, last: 0, rest: 0, ropes: [], count: 0, drag: null, scale: 1, jacks: [], box: null };

const getCableProduct = (id) => CABLE_PRODUCTS.find((item) => item.id === id);
const isPanelView = () => document.body.classList.contains('panel-view');
const getLooseCount = (id) => cableStage.ropes.filter((rope) => rope.jack === null && rope.cable === id).length;
const getPluggedCount = (id = null) => {
  const patch = getPatch();
  return patch ? patch.panels.flatMap((panel) => panel.plugs).filter((plug) => plug && (!id || plug === id)).length : 0;
};

function loadCableStock(saved) {
  const stock = {};
  CABLE_PRODUCTS.forEach(({ id }) => {
    const count = saved && saved[id];
    if (Number.isInteger(count) && count > 0) stock[id] = count;
  });
  return stock;
}

/* ----- Ansicht ----- */
// Patchpanel groß im Spielbereich: gleicher Maßstab wie der Racky (fitRackySwitch)
function fitPatch() {
  const parent = patchWrapperEl.parentNode;
  if (!parent || parent.id === 'cam-stage') return; // während der Kamerafahrt nichts ändern
  const cs = getComputedStyle(parent);
  const avail = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 48;
  if (avail <= 0) return;
  const scale = Math.min(1, avail / RACKY_DESIGN_W);
  const h = rackView.heH || 92;
  if (Math.abs(scale - cableStage.scale) < 0.00005 && h === cableStage.h) return;
  cableStage.scale = scale;
  cableStage.h = h;
  patchWrapperEl.style.setProperty('--u', `${(PATCH_UNIT * scale).toFixed(4)}px`);
  patchWrapperEl.style.setProperty('--he-h', String(h));
  patchWrapperEl.classList.toggle('is-small', scale < 0.8); // Schilder ohne Namen
}

function zoomToPanel(index = getPanel() ? getPatch().panels[0].place : 0) {
  if (placing || !getPanelAt(index) || !isGarageOverview() || garageCam.busy || rackFx.busy || garageMove.running) return false;
  if (rackFocus.index !== null && rackFocus.index !== index) { // Nachbar-Rack am Bildrand: erst hinüber
    requestRackFocus(index);
    return false;
  }
  customersView.active = index;
  renderPanel();
  garageCam.busy = true; // ab hier keine weiteren Klicks
  const motion = uiReady && !reduceMotion.matches && typeof patchWrapperEl.animate === 'function' && !garageEl.hidden;
  if (!motion) {
    resetGaragePan();
    showSwitchView('panel');
    openViewWindow('panel');
    garageCam.busy = false;
    startCables();
    return true;
  }
  setCamLock(true);
  releaseGaragePan(50);
  setTimeout(() => playGarageZoomIn('panel'), 120);
  return true;
}

function showPatchNote(html) {
  customersView.note = { html, until: Date.now() + 4000 };
  updatePatchHint();
}

// Text unter dem Patchpanel: immer der nächste sinnvolle Schritt
function getPatchHint(panel) {
  const { note } = customersView;
  const { drag } = cableStage;
  const held = drag && drag.rope.jack === null && drag.rope.customer;
  if (held) return `Steck <b>${held.name}</b> wieder ein. Lässt du das Kabel fallen, ist der Kunde ${getCustomerStars(held) ? `samt ${starsHtml(getCustomerStars(held))} ` : ''}weg.`;
  if (note && Date.now() < note.until) return note.html;
  const offer = getSelectedOffer();
  const loose = offer && drag && drag.rope.jack === null && isCableFast(drag.rope.cable, offer);
  const stocked = offer && Object.keys(getPatch().stock).some((id) => isCableFast(id, offer));
  if (offer) {
    const free = panel.plugs.some((plug, jack) => !plug && fitsJack(offer, jack));
    const [other] = free ? [] : getOtherPanels(offer);
    if (other) return `Für <b>${offer.name}</b> ist an <b>${getRackName(getPanelIndex(other))}</b> noch ein Anschluss frei. Wechsle oben das Rack.`;
    if (!free) return `Für <b>${offer.name}</b> ist kein passender Anschluss frei. Zieh ein Kabel heraus, um Platz zu machen.`;
    if (loose) return `Steck das Kabel für <b>${offer.name}</b> in einen leuchtenden Anschluss.`;
    const need = `<b>${getCatText(offer)}</b>-Kabel${offer.cat < CABLE_PRODUCTS.length - 1 ? ' oder schneller' : ''}`;
    if (stocked) return `Tipp für <b>${offer.name}</b> im Inventar auf ein ${need} oder zieh es in einen leuchtenden Anschluss.`;
    return `<b>${offer.name}</b> braucht ein ${need}. Das gibt es im <b>Shop</b>.`;
  }
  const open = getPatch().offers.some((item) => panel.jacks.some((customer, jack) => !customer && fitsJack(item, jack)));
  if (open) return 'Nimm rechts unter <b>Anfragen</b> einen Kunden an.';
  const [other] = getPatch().offers.flatMap(getOtherPanels);
  if (other) return `An <b>${getRackName(getPanelIndex(other))}</b> ist noch ein Anschluss für eine Anfrage frei.`;
  if (!getBestRackPorts()) return NO_PORT_TEXT;
  if (!panel.jacks.some((_, jack) => isJackLive(jack, panel))) return `<b>${getRackTotal() > 1 ? getRackName(getPanelIndex(panel)) : 'Dein Rack'}</b> hat in HE 1 bis 4 noch keinen Port und keinen Server. Bau dort etwas ein oder um.`;
  return '';
}

function updatePatchHint() {
  const panel = getPanel();
  if (!panel) return;
  const text = getPatchHint(panel);
  if (patchHintEl.dataset.text === text) return;
  patchHintEl.dataset.text = text;
  patchHintEl.innerHTML = text;
}

/* ----- Inventar: Kabelleiste unter dem Panel ----- */
function cablePicture(item) {
  return `<svg class="cable-pic" viewBox="0 0 96 64" style="--k: ${item.color}" aria-hidden="true"><ellipse cx="48" cy="34" rx="32" ry="20"/><ellipse cx="48" cy="34" rx="24" ry="14"/><ellipse class="cable-pic-turn" cx="48" cy="34" rx="32" ry="20"/><ellipse class="cable-pic-turn" cx="48" cy="34" rx="24" ry="14"/><path d="M78 27C86 20 82 12 72 12M18 41C10 48 14 56 24 56"/><path class="cable-pic-end" d="M72 8h-9v8h9zM24 52h9v8h-9z"/></svg>`;
}

// Nur was da ist: ein Platz je Kabelart, dazu der Weg zum Shop. Bei angenommener
// Anfrage leuchten die Kabel, die schnell genug sind, die anderen werden blass.
function renderTray() {
  const patch = getPatch();
  if (!patch) return;
  const { stock } = patch;
  const offer = getSelectedOffer();
  const items = CABLE_PRODUCTS.filter(({ id }) => stock[id]);
  const key = JSON.stringify([items.map(({ id }) => [id, stock[id] - getLooseCount(id)]), offer && offer.cat]);
  if (trayView.key === key) return;
  trayView.key = key;
  trayEl.innerHTML = `${items.map((item) => {
    const free = stock[item.id] - getLooseCount(item.id);
    const state = !free ? ' is-empty' : !offer ? '' : isCableFast(item.id, offer) ? ' is-fit' : ' is-slow';
    return `<div class="tray-item${state}" data-cable="${item.id}" role="button" tabindex="0" style="--k: ${item.color}" aria-label="${item.name}, bis ${item.speed}, ${free} im Inventar: einstecken" title="Antippen zum Einstecken oder in einen Anschluss ziehen">
      ${cablePicture(item)}<b>${item.cat}</b><small>${item.speed}</small><em>×${free}</em></div>`;
  }).join('') || `<p class="tray-none">${getPluggedCount() ? 'Alle Kabel sind eingesteckt.' : 'Noch keine Kabel.'}</p>`}
    <button type="button" class="tray-shop" data-shop><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5h14l-1.2 12H6.2z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/></svg><span>Shop</span></button>`;
}

// Neues loses Kabel an seiner Rolle in der Leiste
function pullFromTray(item) {
  const patch = getPatch();
  if (!item || !patch || cableStage.drag || garageCam.busy || !isPanelView()) return null;
  const id = item.dataset.cable;
  if ((patch.stock[id] || 0) <= getLooseCount(id) || !measureCableStage()) return null;
  const rope = addRope(id, null);
  const slot = item.querySelector('.cable-pic').getBoundingClientRect();
  rope.slot = { x: slot.left + slot.width / 2 - getCableOrigin().left, y: slot.top + slot.height / 2 - getCableOrigin().top };
  Object.assign(rope, rope.slot, { mx: rope.slot.x, my: rope.slot.y, ax: rope.slot.x, link: reduceMotion.matches ? 1 : 0, born: performance.now() });
  return rope;
}

// Greifen: Der Stecker springt aus der Rolle zur Maus
function grabFromTray(event) {
  if (event.button !== 0) return;
  const rope = pullFromTray(event.target.closest('[data-cable]'));
  if (!rope) return;
  grabRope(rope, event);
  const { drag } = cableStage;
  Object.assign(drag, { dx: 0, dy: 0, x: drag.startX, y: drag.startY });
  startCables();
  renderTray();
}

// Ziel beim Antippen: wie beim Ziehen erlaubt, am kleinsten Switch, der reicht;
// ohne Anfrage zuerst Anschlüsse, hinter denen ein Switch mit Ports steckt
function findTapJack(rope) {
  const taken = cableStage.ropes.map((r) => (r.flight ? r.flight.jack : -1));
  const ports = (jack) => getRackUnitPorts(getJackUnit(jack)) || Infinity;
  const free = cableStage.jacks.map((_, jack) => jack).filter((jack) => canPlug(jack, rope) && !taken.includes(jack));
  return free.length ? free.sort((a, b) => (ports(a) - ports(b) || a - b))[0] : -1;
}

// Angetippt: Das Kabel steckt sich selbst ein
function tapRope(rope) {
  const jack = findTapJack(rope);
  if (jack < 0) {
    const offer = getSelectedOffer();
    showPatchNote(offer ? `Für <b>${offer.name}</b> ist kein passender Anschluss frei.` : 'Alle Anschlüsse sind belegt.');
    sendRopeHome(rope);
    return;
  }
  startFlight(rope, jack);
}

function startFlight(rope, jack, delay = 0) {
  const goal = jack >= 0 ? cableStage.jacks[jack] : getRopeRest(rope);
  const dist = Math.hypot(goal.x - rope.x, goal.y - rope.y);
  const ms = reduceMotion.matches ? 0 : Math.min(620, 300 + dist * 0.55);
  rope.flight = { jack, x: rope.x, y: rope.y, at: performance.now() + delay, ms, shake: delay };
  wakeCables();
}

// Daneben losgelassen oder abgewiesen: zurück in die Leiste, dann zieht die Rolle
// das Kabel ein. Abgewiesen schüttelt sich der Stecker vorher kurz.
function sendRopeHome(rope, shake = false) {
  if (reduceMotion.matches) {
    removeRope(rope);
  } else {
    measureCableStage(); // der Platz in der Leiste kann neu sein
    startFlight(rope, -1, shake ? 260 : 0);
  }
  renderTray();
}

// Flug: zum Anschluss erst darunter, dann mit Schwung hinein; zurück im Bogen
function stepFlight(rope, now) {
  const { flight } = rope;
  const { k } = cableStage;
  if (flight.shake && now < flight.at) { // abgewiesen: schütteln
    const t = 1 - (flight.at - now) / flight.shake;
    rope.x = flight.x + Math.sin(t * Math.PI * 5) * 9 * k * (1 - t);
    rope.y = flight.y + Math.sin(Math.min(1, t * 2) * Math.PI / 2) * 22 * k;
    return;
  }
  if (flight.shake) Object.assign(flight, { x: rope.x, y: rope.y, shake: 0 });
  const t = flight.ms ? Math.max(0, Math.min(1, (now - flight.at) / flight.ms)) : 1; // now kann knapp vor at liegen
  const ease = (v) => (v < 0.5 ? 4 * v ** 3 : 1 - ((2 - 2 * v) ** 3) / 2);
  if (flight.jack >= 0) {
    const jack = cableStage.jacks[flight.jack];
    const below = jack.y + 52 * k;
    const p = ease(Math.min(1, t / 0.78));
    const push = Math.max(0, (t - 0.8) / 0.2) ** 2;
    rope.x = flight.x + (jack.x - flight.x) * p;
    rope.y = flight.y + (below - flight.y) * p + (jack.y - below) * push;
  } else {
    const rest = getRopeRest(rope);
    const p = ease(t);
    rope.x = flight.x + (rest.x - flight.x) * p;
    rope.y = flight.y + (rest.y - flight.y) * p - Math.sin(p * Math.PI) * 34 * k;
    rope.size = 1 - 0.62 * Math.max(0, (t - 0.6) / 0.4);
  }
  if (t >= 1) flight.done = true;
}

// Flüge, die in diesem Bild angekommen sind
function landFlights() {
  cableStage.ropes.filter((rope) => rope.flight && rope.flight.done).forEach((rope) => {
    const { jack } = rope.flight;
    rope.flight = null;
    if (jack < 0) rope.reel = performance.now(); // Stecker ist da, jetzt das Kabel einziehen
    else if (!plugRope(rope, jack)) sendRopeHome(rope, true);
  });
  cableStage.ropes.filter((rope) => rope.reel && rope.link <= 0).forEach((rope) => {
    removeRope(rope);
    renderTray();
    popTrayItem(rope.cable);
  });
}

// Aufgerollt: Das Fach federt und leuchtet kurz in der Farbe des Kabels
function popTrayItem(id) {
  const el = trayEl.querySelector(`[data-cable="${id}"]`);
  if (!el || reduceMotion.matches || typeof el.animate !== 'function') return;
  const { color } = getCableProduct(id);
  el.animate([
    { transform: 'scale(1)', boxShadow: `0 0 0 0 ${color}` },
    { transform: 'scale(1.1, 0.92)', boxShadow: `0 0 22px 2px ${color}`, offset: 0.25 },
    { transform: 'scale(0.97, 1.05)', offset: 0.55 },
    { transform: 'scale(1)', boxShadow: '0 0 0 0 transparent' },
  ], { duration: 420, easing: 'ease-out' });
  el.querySelector('em').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.7)', offset: 0.3 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
}

// Licht läuft um die Rolle, solange ein Kabel heraus- oder hineinläuft
function turnCoils() {
  const lengths = {};
  cableStage.ropes.filter((rope) => rope.jack === null && rope.link < 1).forEach((rope) => {
    lengths[rope.cable] = (lengths[rope.cable] || 0) + rope.link * 240;
  });
  trayEl.querySelectorAll('[data-cable]').forEach((el) => {
    const length = lengths[el.dataset.cable];
    el.classList.toggle('is-turning', length !== undefined);
    if (length !== undefined) el.style.setProperty('--turn', (-length * 0.5).toFixed(1));
  });
}

// Im Spieltakt, nur in der Patchpanel-Ansicht
function updateCableTray() {
  if (!isPanelView()) {
    // z. B. nach einem Racky-Kauf im Shop; nicht während das Panel mit den Kabeln fliegt
    if (cableStage.ropes.length && patchWrapperEl.parentNode.id !== 'cam-stage') stopCables();
    return;
  }
  updatePatchHint();
  renderTray();
  checkCablesAsleep();
}

/* ----- Kabel: Aufbau ----- */
const PLUG_SVG = `
  <rect class="plug-hit" x="-32" y="-34" width="64" height="82"/>
  <g class="plug-tip"><rect x="-13" y="-20" width="26" height="28" rx="2.5"/><path class="plug-pins" d="M-9-17v9M-5.4-17v9M-1.8-17v9M1.8-17v9M5.4-17v9M9-17v9"/><rect class="plug-clip" x="-5" y="-5" width="10" height="13" rx="1.5"/></g>
  <g class="plug-boot"><path d="M-15 5q0-3 3-3h24q3 0 3 3v12q0 3-3 5l-5 4v5H-7v-5l-5-4q-3-2-3-5z"/><path class="plug-ridge" d="M-10 9h20M-10 13.5h20M-9 18h18"/></g>`;

function addRope(cable, jack) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  el.setAttribute('class', 'rope');
  el.style.setProperty('--k', getCableProduct(cable).color);
  // Die Farben laufen rund ums Ende aus (erst dunkel, dann durchsichtig): Das Kabel
  // verschwindet im Schlitz. Lage und Größe stehen im ersten Verlauf, siehe drawRope
  const id = `rope-${++cableStage.count}`;
  const fade = (name, dark, color) => `<radialGradient id="${id}-${name}" href="#${id}"><stop offset="0.2" stop-color="${dark}" stop-opacity="0"/><stop offset="0.5" stop-color="${dark}"/><stop offset="1" stop-color="${color}"/></radialGradient>`;
  const { color } = getCableProduct(cable);
  el.innerHTML = `<radialGradient id="${id}" gradientUnits="userSpaceOnUse"/>${fade('edge', '#02040a', '#0b0f19')}${fade('body', `color-mix(in srgb, ${color} 35%, #02040a)`, color)}${fade('shine', 'transparent', 'rgba(255, 255, 255, 0.3)')}
    <path class="rope-edge" stroke="url(#${id}-edge)"/><path class="rope-body" stroke="url(#${id}-body)"/><path class="rope-shine" stroke="url(#${id}-shine)"/><path class="bristles" d="${getPanelModel().step < 6 ? 'M-1-7V5M0-7V7M1-7V6' : 'M-3-7V6M-2-7V7M-1-7V5M0-7V7M1-7V6M2-7V7M3-7V5'}"/><g class="rope-plug">${PLUG_SVG}</g>`;
  cableLayerEl.appendChild(el);
  const rope = { cable, jack, el, plug: el.querySelector('.rope-plug'), dark: el.querySelector('radialGradient'), bristles: el.querySelector('.bristles'), paths: [...el.querySelectorAll('path[class^="rope"]')], x: 0, y: 0, mx: 0, my: 0, angle: 0, size: 1, born: 0, fit: 1, slot: null, ax: 0, dir: 1, link: 1, reel: 0, inside: false, still: false, flight: null };
  rope.fit = getPlugFit(rope);
  rope.plug.addEventListener('pointerdown', (event) => grabRope(rope, event));
  cableStage.ropes.push(rope);
  wakeCables(); // neues Kabel bewegt sich
  return rope;
}

// Maßstab des Steckers: eingesteckt so klein wie der Anschluss, lose besser greifbar
function getPlugFit(rope) {
  const size = getPanelModel().step / 8;
  return rope.jack !== null || (rope.flight && rope.flight.jack >= 0) ? size : Math.sqrt(size);
}

function removeRope(rope) {
  if (cableStage.drag && cableStage.drag.rope === rope) endCableDrag(false);
  cableStage.ropes = cableStage.ropes.filter((r) => r !== rope);
  rope.el.remove();
}

// Ecke der Kabel-Ebene auf dem Bildschirm: frisch gemessen, weil sie mit dem
// Panel scrollt (die Schleife schläft im Ruhezustand)
const getCableOrigin = () => cableLayerEl.getBoundingClientRect();

// Maße der Ansicht; jedes Bild neu, damit ein ein- oder ausfahrendes Fenster mitgeht
function measureCableStage() {
  const stage = cableStage;
  fitPatch(); // Maßstab gehört zu diesem Bild, nicht erst zum nächsten Spieltakt
  const box = patchEl.getBoundingClientRect();
  const origin = cableLayerEl.getBoundingClientRect();
  if (!box.width) return false;
  const he = box.width * 0.936 * (stage.h / RACKY_DESIGN_W);
  const u = box.width / 100;
  const old = stage.box;
  stage.origin = origin;
  stage.box = { left: box.left - origin.left, top: box.top - origin.top, width: box.width, bottom: box.bottom - origin.top };
  if (old && old.width) moveRopes(old, stage.box);
  stage.k = box.width / (PATCH_UNIT * 100);
  stage.guide = { top: stage.box.bottom, bottom: stage.box.bottom + CABLE_GUIDE * u, slot: stage.box.bottom + CABLE_GUIDE * 0.34 * u, left: stage.box.left + 4 * u, right: stage.box.left + 96 * u };
  // Mitte der Anschlüsse wie im CSS
  const model = getPanelModel();
  stage.jacks = Array.from({ length: model.jacks }, (_, i) => ({
    x: stage.box.left + (model.x + i * model.step) * u,
    y: stage.box.top + 1.2 * u + he / 2,
  }));
  // Plätze in der Leiste: von dort kommen und dorthin gehen lose Kabel
  stage.slots = {};
  if (stage.ropes.some((rope) => rope.jack === null)) {
    trayEl.querySelectorAll('[data-cable]').forEach((el) => {
      const slot = el.querySelector('.cable-pic').getBoundingClientRect();
      stage.slots[el.dataset.cable] = { x: slot.left + slot.width / 2 - origin.left, y: slot.top + slot.height / 2 - origin.top };
    });
  }
  return true;
}

// Panel verschoben (ein Fenster fährt ein oder aus): alle Kabel wandern starr mit
function moveRopes(from, to) {
  const r = to.width / from.width;
  if (r === 1 && to.left === from.left && to.top === from.top) return;
  const move = (p, x = 'x', y = 'y') => {
    p[x] = to.left + (p[x] - from.left) * r;
    p[y] = to.top + (p[y] - from.top) * r;
  };
  cableStage.ropes.forEach((rope) => {
    rope.still = false;
    if (rope.slot) move(rope.slot);
    rope.ax = to.left + (rope.ax - from.left) * r;
    if (cableStage.drag && cableStage.drag.rope === rope && rope.jack === null) return; // hängt an der Maus
    move(rope);
    move(rope, 'mx', 'my');
    if (rope.flight) move(rope.flight);
  });
}

// Platz eines losen Kabels in der Leiste
function getRopeRest(rope) {
  const { box, slots } = cableStage;
  return slots[rope.cable] || { x: box.left + box.width * 0.1, y: box.bottom + 50 };
}

/* ----- Kabel: Bewegung ----- */
function stepRope(rope, dt, now) {
  const { jacks, drag, slots } = cableStage;
  if (rope.jack === null) rope.slot = slots[rope.cable] ? { ...slots[rope.cable] } : rope.slot || getRopeRest(rope);
  const held = drag && drag.rope === rope;
  const oldX = rope.x;
  if (rope.reel) { // Stecker liegt in der Rolle, das Kabel läuft hinterher
    Object.assign(rope, rope.slot);
    rope.link = 1 - Math.min(1, (now - rope.reel) / CABLE_REEL_MS) ** 1.6;
  } else if (rope.link < 1) {
    rope.link = Math.max(0, Math.min(1, (now - rope.born) / CABLE_LINK_MS));
  }
  if (rope.flight) {
    stepFlight(rope, now);
  } else if (rope.jack !== null) {
    const jack = jacks[rope.jack];
    const dist = Math.hypot(jack.x - rope.x, jack.y - rope.y);
    if (rope.inside && !held && dist < 1) { // sitzt fest
      rope.x = jack.x;
      rope.y = jack.y;
    } else { // rastet ein; beim Anfassen gibt der Stecker ein wenig nach
      const follow = 1 - Math.exp(-dt * 30);
      rope.x += (jack.x + (held ? (drag.x - jack.x) * 0.15 : 0) - rope.x) * follow;
      rope.y += (jack.y + (held ? (drag.y - jack.y) * 0.15 : 0) - rope.y) * follow;
      if (dist < 2.5) rope.inside = true;
    }
  } else if (held) {
    const follow = 1 - Math.exp(-dt * 34);
    rope.x += (drag.x - rope.x) * follow;
    rope.y += (drag.y - rope.y) * follow;
  }
  if (!rope.flight && !rope.reel) { // aus der Rolle heraus auf volle Größe, mit leichtem Überschwingen
    const t = reduceMotion.matches ? 1 : Math.min(1, (now - rope.born) / 240);
    const grown = 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
    rope.size = Math.max(rope.size === 1 && t >= 1 ? 1 : 0.35, 0.35 + 0.65 * grown);
  }
  const speed = (rope.x - oldX) / dt;
  const lean = rope.jack !== null ? 0 : Math.max(-0.35, Math.min(0.35, speed * 0.0005));
  rope.angle += (lean - rope.angle) * (1 - Math.exp(-dt * 12));
  // Trägheit des Kabels: läuft nach, ohne zu schwingen
  const trail = 1 - Math.exp(-dt * 14);
  rope.mx += (rope.x - rope.mx) * trail;
  rope.my += (rope.y - rope.my) * trail;
  rope.fit += (getPlugFit(rope) - rope.fit) * (1 - Math.exp(-dt * 16));
  // Ende im Schlitz: läuft mit; hängt der Stecker am rechten Rand, schwenkt der Bogen nach links
  const { guide, k } = cableStage;
  rope.ax += (rope.x - rope.ax) * (1 - Math.exp(-dt * 30));
  if (rope.y < guide.bottom || rope.x < guide.right - 235 * k) rope.side = 1;
  else if (rope.x > guide.right - 155 * k) rope.side = -1;
  rope.dir += ((rope.side || 1) - rope.dir) * (1 - Math.exp(-dt * 9));
  // angekommen und ausgeschwungen: ab hier nicht mehr rechnen
  if (rope.jack !== null && rope.inside && !held && rope.x === jacks[rope.jack].x && rope.y === jacks[rope.jack].y
    && Math.abs(rope.mx - rope.x) + Math.abs(rope.my - rope.y) + Math.abs(rope.ax - rope.x) < 0.05
    && Math.abs(rope.angle) + Math.abs(rope.fit - getPlugFit(rope)) < 0.002) {
    Object.assign(rope, { mx: rope.x, my: rope.y, ax: rope.x, angle: 0, fit: getPlugFit(rope) });
    rope.still = true;
  }
}

// Steifes Kabel: kommt gerade aus dem Stecker, hängt in einer einzigen Kurve vor der
// Bürstenleiste und geht von vorn unten in den Schlitz, wo es im Schatten verschwindet
function drawRope(rope) {
  const { k, guide, box } = cableStage;
  const f = (v) => v.toFixed(2);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const scale = k * rope.size * rope.fit;
  const sin = Math.sin(rope.angle);
  const cos = Math.cos(rope.angle);
  const x = rope.x - sin * CABLE_EXIT * scale;
  const y = rope.y + cos * CABLE_EXIT * scale;
  // Breite des Bogens: eingesteckt passend zum Abstand der Anschlüsse, hängend weiter
  const bow = (24 * k * rope.fit + Math.min(140 * k, Math.max(0, y - guide.bottom) * 0.7)) * rope.dir;
  const slot = rope.slot || rope;
  const { link } = rope;
  const ex = slot.x + (clamp(rope.ax + bow, guide.left, guide.right) - slot.x) * link;
  const ey = slot.y + (guide.slot - slot.y) * link;
  const length = Math.hypot(ex - x, ey - y);
  const most = Math.min(60 * k, length * 0.2); // kurz vor dem Schlitz kein Knick
  const bx = clamp((rope.mx - rope.x) * 0.5, -most, most);
  const by = clamp((rope.my - rope.y) * 0.5, -most, most);
  const stiff = Math.max(length * 0.45, 46 * k * link);
  const hang = Math.max(length * 0.25, 41 * k) * link;
  const d = `M${f(x)} ${f(y)}C${f(x - sin * stiff + bx)} ${f(y + cos * stiff + by)} ${f(ex + bx * 0.4)} ${f(ey + hang + by * 0.4)} ${f(ex)} ${f(ey)}`;
  rope.paths.forEach((path) => path.setAttribute('d', d));
  rope.dark.setAttribute('cx', f(ex));
  rope.dark.setAttribute('cy', f(ey));
  rope.dark.setAttribute('r', f(19 * rope.fit * k * link));
  // ein paar Borsten liegen vor dem Kabel, im Raster der Leiste
  const pitch = (box.width * CABLE_BRISTLE) / 100;
  const column = box.left + box.width * 0.032 + (Math.round((ex - box.left - box.width * 0.032) / pitch) + 0.5) * pitch;
  rope.bristles.setAttribute('transform', `translate(${f(column)} ${f(guide.slot)}) scale(${f(pitch)} ${f(k)})`);
  rope.el.style.setProperty('--w', (k * rope.fit).toFixed(3));
  rope.plug.setAttribute('transform', `translate(${f(rope.x)} ${f(rope.y)}) rotate(${(rope.angle * 180 / Math.PI).toFixed(2)}) scale(${scale.toFixed(3)})`);
  rope.el.classList.toggle('is-in', rope.inside);
  rope.el.classList.toggle('is-flying', Boolean(rope.flight || rope.reel));
  rope.el.classList.toggle('is-reel', Boolean(rope.reel));
}

function runCables(now) {
  const stage = cableStage;
  stage.raf = 0;
  if (!isPanelView() || !getPanel()) {
    stopCables();
    return;
  }
  if (!stage.ropes.length) { // startCables läuft beim nächsten Kabel wieder an
    turnCoils();
    return;
  }
  if (measureCableStage()) {
    const passed = Math.min(0.05, Math.max(0, (now - stage.last) / 1000)) + stage.rest;
    const steps = Math.floor(passed / CABLE_STEP);
    stage.rest = passed - steps * CABLE_STEP;
    const moving = stage.ropes.filter((rope) => !rope.still);
    for (let i = 0; i < steps; i++) moving.forEach((rope) => stepRope(rope, CABLE_STEP, now));
    moving.forEach(drawRope);
    landFlights();
    turnCoils();
    markCableTargets();
  }
  stage.last = now;
  // Alles steckt und ist ausgeschwungen: schlafen. Weckt: Anfassen, Flüge, neue
  // Kabel, Größenänderung, verschobenes Panel (wakeCables, checkCablesAsleep)
  if (!stage.drag && stage.ropes.every((rope) => rope.still)) return;
  stage.raf = requestAnimationFrame(runCables);
}

// Schlafende Kabel-Schleife wieder anwerfen (nur in der Patchpanel-Ansicht)
function wakeCables() {
  const stage = cableStage;
  if (stage.raf || !stage.ropes.length || !isPanelView() || patchWrapperEl.parentNode.id === 'cam-stage') return;
  stage.last = performance.now();
  stage.raf = requestAnimationFrame(runCables);
}

// Im Spieltakt, solange die Schleife schläft: Leuchten für eine gewählte Anfrage
// nachziehen. Ob das Panel gewandert ist, muss hier niemand mehr messen: Die
// Kabel sitzen in seinem Element und wandern von selbst mit. Nur ein neuer
// Maßstab weckt sie (fitPatch im ResizeObserver). Das spart eine erzwungene
// Layout-Berechnung in jedem Takt.
function checkCablesAsleep() {
  const stage = cableStage;
  if (stage.raf || !stage.ropes.length || !stage.box || patchWrapperEl.parentNode.id === 'cam-stage') return;
  markCableTargets();
}

// Eingesteckte Kabel aufbauen und die Bewegung starten (Ansicht ist da)
function startCables() {
  const panel = getPanel();
  if (!panel || !isPanelView() || patchWrapperEl.parentNode.id === 'cam-stage') return;
  if (!cableStage.ropes.length) cableStage.box = null; // alte Lage vergessen
  if (!measureCableStage()) return;
  panel.plugs.forEach((id, jack) => { // sitzen gleich fest
    if (!id || cableStage.ropes.some((rope) => rope.jack === jack)) return;
    const { x, y } = cableStage.jacks[jack];
    Object.assign(addRope(id, jack), { x, y, mx: x, my: y, ax: x, inside: true });
  });
  cableLayerEl.classList.add('is-on');
  updatePatchHint();
  if (cableStage.raf) return;
  cableStage.last = performance.now();
  cableStage.raf = requestAnimationFrame(runCables);
}

// Kamerafahrt aus der Ansicht: Kabel bleiben stehen und fliegen mit dem Panel
// (ihre Ebene sitzt in seinem Element), nur die Schleife hält an
function freezeCables() {
  if (cableStage.drag) endCableDrag(false);
  cancelAnimationFrame(cableStage.raf);
  cableStage.raf = 0;
}

// Ansicht verlassen: Kabel weg, lose liegen wieder im Inventar
function stopCables() {
  if (cableStage.drag) endCableDrag(false); // ein Kunde in der Hand kommt zurück an seinen Anschluss
  cancelAnimationFrame(cableStage.raf);
  cableStage.raf = 0;
  cableStage.ropes.forEach((rope) => rope.el.remove());
  cableStage.ropes = [];
  cableLayerEl.classList.remove('is-on');
}

/* ----- Kabel: Maus ----- */
// Darf das Kabel hier hinein? Mit Kunde (am Kabel oder angenommene Anfrage)
// nur, wo der Switch genug Ports hat
function canPlug(jack, rope = null) {
  const panel = getPanel();
  if (!panel || panel.plugs[jack]) return false;
  if (rope && rope.customer) return jack === rope.from || fitsJack(rope.customer, jack);
  const offer = getSelectedOffer();
  return !offer || fitsJack(offer, jack);
}

// Angenommene Anfrage verlangt ein schnelleres Kabel (ein Kunde am Kabel zieht immer mit um)
function isTooSlow(rope) {
  const offer = getSelectedOffer();
  return Boolean(offer) && !rope.customer && !isCableFast(rope.cable, offer);
}

// Zu langsam: Der Stecker springt zurück, Anschluss und LED blinken rot
function rejectCable(rope, jack) {
  playSound('error');
  const offer = getSelectedOffer();
  const cable = getCableProduct(rope.cable);
  showPatchNote(`<span class="patch-error"><b>${cable.cat}</b> (${cable.speed}) ist zu langsam. <b>${offer.name}</b> braucht ${offer.cat < CABLE_PRODUCTS.length - 1 ? 'mindestens ' : ''}<b>${getCatText(offer)}</b> (${CABLE_PRODUCTS[offer.cat].speed}).</span>`);
  const el = patchEl.querySelectorAll('.rack-panel-jacks i')[jack];
  if (!el) return;
  patchEl.querySelectorAll('.is-reject').forEach((i) => i.classList.remove('is-reject'));
  void el.offsetWidth; // Blinken neu starten
  el.classList.add('is-reject');
  clearTimeout(cableStage.rejectTimer);
  cableStage.rejectTimer = setTimeout(() => patchEl.querySelectorAll('.is-reject').forEach((i) => i.classList.remove('is-reject')), 1500);
}

function findFreeJack(x, y, rope) {
  let best = -1;
  let min = CABLE_SNAP * cableStage.k * Math.sqrt(getPanelModel().step / 8);
  cableStage.jacks.forEach((jack, i) => {
    const dist = Math.hypot(jack.x - x, jack.y - y);
    if (dist < min && canPlug(i, rope)) {
      min = dist;
      best = i;
    }
  });
  return best;
}

// Mögliche Anschlüsse leuchten beim Ziehen und bei angenommener Anfrage, der getroffene besonders
function markCableTargets() {
  const { drag } = cableStage;
  const pulling = Boolean(drag && drag.rope.jack === null);
  const near = pulling ? findFreeJack(drag.rope.x, drag.rope.y, drag.rope) : -1;
  const lit = pulling || Boolean(getSelectedOffer());
  const targets = Array.from({ length: getPanelModel().jacks }, (_, i) => lit && canPlug(i, pulling ? drag.rope : null));
  // zu langsames Kabel für die angenommene Anfrage: Anschlüsse leuchten rot
  const slow = pulling && isTooSlow(drag.rope);
  const key = `${targets.join()}:${near}:${slow}`;
  if (cableStage.markKey === key) return;
  cableStage.markKey = key;
  patchEl.classList.toggle('is-slow', slow);
  patchEl.querySelectorAll('.rack-panel-jacks i').forEach((el, i) => {
    el.classList.toggle('is-target', targets[i]);
    el.classList.toggle('is-near', i === near);
  });
}

function grabRope(rope, event) {
  if (event.button !== 0 || cableStage.drag || garageCam.busy) return;
  event.preventDefault();
  const origin = getCableOrigin();
  const x = event.clientX - origin.left;
  const y = event.clientY - origin.top;
  rope.flight = null;
  rope.still = false;
  // Versatz merken: der Stecker springt beim Anfassen nicht zur Maus
  cableStage.drag = { rope, pointer: event.pointerId, dx: rope.x - x, dy: rope.y - y, x: rope.x, y: rope.y, startX: x, startY: y };
  wakeCables();
  cableLayerEl.appendChild(rope.el); // nach vorn
  rope.el.classList.add('is-held');
  document.body.classList.add('cable-drag');
  window.addEventListener('pointermove', moveCable);
  window.addEventListener('pointerup', dropCable);
  window.addEventListener('pointercancel', dropCable);
}

function moveCable(event) {
  const { drag } = cableStage;
  if (!drag || event.pointerId !== drag.pointer) return;
  const origin = getCableOrigin();
  const x = event.clientX - origin.left;
  const y = event.clientY - origin.top;
  drag.x = x + drag.dx;
  drag.y = y + drag.dy;
  if (Math.hypot(x - drag.startX, y - drag.startY) > 6) drag.moved = true;
  if (drag.rope.jack !== null && Math.hypot(x - drag.startX, y - drag.startY) > CABLE_PULL * cableStage.k) unplugRope(drag.rope);
}

function dropCable(event) {
  if (!cableStage.drag || event.pointerId !== cableStage.drag.pointer) return;
  if (event.type === 'pointerup') moveCable(event); // es zählt die Stelle des Loslassens
  endCableDrag(event.type === 'pointerup');
}

function endCableDrag(plugIn) {
  const { drag } = cableStage;
  if (!drag) return;
  cableStage.drag = null;
  window.removeEventListener('pointermove', moveCable);
  window.removeEventListener('pointerup', dropCable);
  window.removeEventListener('pointercancel', dropCable);
  document.body.classList.remove('cable-drag');
  drag.rope.el.classList.remove('is-held');
  const { rope } = drag;
  const tapped = plugIn && !drag.moved;
  if (rope.jack !== null) {
    if (tapped) tapPlugged(rope);
    return;
  }
  if (tapped && !rope.customer) {
    tapRope(rope);
    return;
  }
  let jack = -1;
  let refused = false;
  if (plugIn) { // losgelassen: die Maus zählt, nicht der leicht nachziehende Stecker
    jack = findFreeJack(drag.x, drag.y, rope);
    if (jack < 0) jack = findFreeJack(rope.x, rope.y, rope);
  } else if (rope.customer) {
    jack = rope.from; // abgebrochen: zurück
  }
  if (jack >= 0) {
    refused = !plugRope(rope, jack);
  } else if (rope.customer) { // fallen gelassen
    const { name } = rope.customer;
    rope.customer = null;
    showPatchNote(`<b>${name}</b> ist offline und hat gekündigt.`);
    afterCableChange();
  }
  if (rope.jack === null) sendRopeHome(rope, refused);
}

// Eingestecktes Kabel angetippt: ohne Kunde zurück ins Inventar. Mit Kunde nur
// ein Hinweis, damit niemand aus Versehen gekündigt wird.
function tapPlugged(rope) {
  const customer = getPanel().jacks[rope.jack];
  if (customer) {
    showPatchNote(`Hier hängt <b>${customer.name}</b>. Zum Umstecken oder Trennen zieh das Kabel heraus.`);
    return;
  }
  unplugRope(rope);
  sendRopeHome(rope);
}

function plugRope(rope, jack) {
  const panel = getPanel();
  const { stock } = getPatch() || { stock: {} };
  if (!panel || panel.plugs[jack] || !stock[rope.cable]) return false;
  if (isTooSlow(rope)) {
    rejectCable(rope, jack);
    return false;
  }
  stock[rope.cable]--;
  if (!stock[rope.cable]) delete stock[rope.cable];
  panel.plugs[jack] = rope.cable;
  rope.jack = jack;
  playSound('plug');
  if (rope.customer) {
    panel.jacks[jack] = rope.customer;
    customersView.linkedAt[rope.customer.id] = performance.now();
    rope.customer = null;
  } else if (customersView.selected !== null) {
    connectCustomer(customersView.selected, jack);
  }
  afterCableChange();
  const el = patchEl.querySelectorAll('.rack-panel-jacks i')[jack];
  if (!reduceMotion.matches && el && typeof el.animate === 'function') {
    const color = getCableProduct(rope.cable).color;
    el.animate([{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: `0 0 0 14px transparent, 0 0 26px ${color}`, offset: 0.5 }, { boxShadow: '0 0 0 18px transparent' }], { duration: 520, delay: 90, easing: 'ease-out' });
  }
  return true;
}

function unplugRope(rope) {
  const panel = getPanel();
  if (!panel || rope.jack === null) return;
  playSound('unplug');
  const { stock } = getPatch();
  rope.customer = panel.jacks[rope.jack];
  rope.from = rope.jack;
  panel.jacks[rope.jack] = null;
  panel.plugs[rope.jack] = null;
  stock[rope.cable] = (stock[rope.cable] || 0) + 1;
  rope.jack = null;
  rope.inside = false;
  rope.still = false;
  afterCableChange();
}

function afterCableChange() {
  saveGame();
  renderPanel();
  markCableTargets();
  renderTray();
  renderCustomers();
  updatePatchHint();
}

function initCables() {
  trayEl.addEventListener('pointerdown', grabFromTray);
  trayEl.addEventListener('click', (event) => {
    if (event.target.closest('[data-shop]')) setDockWindow('shop');
  });
  trayEl.addEventListener('keydown', (event) => {
    const item = event.target.closest('[data-cable]');
    if (!item || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    const rope = pullFromTray(item);
    if (!rope) return;
    startCables();
    tapRope(rope);
    renderTray();
  });
  rackPanels.forEach(({ el }, i) => el.addEventListener('click', () => zoomToPanel(i)));
  updateCableTray();
}

/* ---------- Renovierung (Kapitel 2) ----------
 * Fenster "Renovierung": Dinge für die Garage, bezahlt mit Rubys. Gekauftes
 * steht in state.garage.items ({ id: Kaufzeitpunkt }). Neuer Eintrag: Zeile in
 * RENOVATION_ITEMS ergänzen; onBuy läuft einmal direkt nach dem Kauf. */
const FAN_PICTURE = '<svg viewBox="0 0 60 84" aria-hidden="true"><path d="M30 40V76" stroke="#8b9aa6" stroke-width="4"/><path d="M14 80q16-9 32 0z" fill="#56646f"/><circle cx="30" cy="28" r="23" fill="#14202a" stroke="#9fb1be" stroke-width="3"/><g fill="#7dd3fc"><path d="M30 28c-3-9-1-17 6-18 6 1 4 11-6 18z"/><path d="M30 28c9-3 17 0 18 7-2 6-11 3-18-7z"/><path d="M30 28c2 9-1 17-8 17-6-2-3-11 8-17z"/><path d="M30 28c-9 2-17-1-17-8 2-6 11-3 17 8z"/></g><circle cx="30" cy="28" r="4" fill="#dfe9f0"/></svg>';
const AC_PICTURE = '<svg viewBox="0 0 84 52" aria-hidden="true"><rect x="4" y="4" width="76" height="28" rx="5" fill="#e8eff4" stroke="#9fb1be" stroke-width="2"/><path d="M11 11H58M11 16H58" stroke="#c3d0d9" stroke-width="2"/><rect x="10" y="22" width="64" height="5" rx="2" fill="#3c4d5a"/><rect x="63" y="9" width="11" height="7" rx="1.500" fill="#14202a"/><circle cx="68.500" cy="12.500" r="1.600" fill="#34d399"/><g fill="none" stroke="#7dd3fc" stroke-width="2.400" stroke-linecap="round"><path d="M22 37q-5 5 0 10"/><path d="M42 37q-5 5 0 10"/><path d="M62 37q-5 5 0 10"/></g></svg>';
const RENOVATION_ITEMS = [
  {
    id: 'ac', name: 'Klimaanlage', price: AC_PRICE, site: 'cellar',
    text: `Die Hitze bremst nie wieder, dazu dauerhaft ${formatBonus(AC_BONUS)} Produktion. Das Kondenswasser läuft zum alten Rohr. Das hält das bestimmt aus.`,
    ownedText: `Läuft · ${formatBonus(AC_BONUS)} Produktion`,
    picture: AC_PICTURE,
    onBuy: () => {
      updateCellarHeat();
      floatGarageGain(garageEl.querySelector('.garage-frame'), 'Brrr!', 'is-ac');
    },
  },
  {
    id: 'fan', name: 'Standventilator', price: FAN_PRICE, site: 'cellar',
    useless: () => (hasAc() ? 'Mit der Klimaanlage nicht mehr nötig' : ''),
    text: 'Halbiert die Bremse durch die Hitze. Er kühlt nicht, er bewegt die warme Luft nur. Zu dir.',
    ownedText: 'Dreht sich brav im Kreis',
    picture: FAN_PICTURE,
    onBuy: () => {
      updateCellarHeat();
      floatGarageGain(garageEl.querySelector('.garage-frame'), 'Wuuusch!', 'is-fan');
    },
  },
  {
    id: 'cat', name: 'Hauskatze', price: 100,
    text: 'Sitzt am liebsten gemütlich herum, streunt durch deine Basis, kratzt mal am Rack und macht ab und zu Unsinn. Streicheln bringt manchmal ein paar Bits.',
    ownedText: 'Wohnt jetzt bei dir',
    picture: catPicture('sit'),
    onBuy: () => { // kommt von links hereinspaziert
      Object.assign(garageCat, { x: -10, y: 5, next: 'walk' });
      startGarageCat();
      floatGarageGain(garageCat.el, 'Miau!', 'is-cat');
    },
  },
  {
    // Helfer am Monitor (dieter.js): erst nach Byteros Anruf „wegen Personal“
    id: 'dieter', name: 'Dieter', price: DIETER_PRICE, site: 'jungle', offered: isDieterOffered,
    text: `Sitzt seit 1998 in der Halle, keiner weiß, wie er reingekommen ist. Setzt sich an deinen Monitor, behält den Überblick und sagt dir, wenn was klemmt (antippen). Dazu dauerhaft ${formatBonus(DIETER_BONUS)} Bits.`,
    ownedText: `Sitzt am Monitor · ${formatBonus(DIETER_BONUS)} Bits`,
    picture: DIETER_PICTURE,
    onBuy: () => {
      hallUi.stackKey = '';
      updateHall();
      floatGarageGain(garageEl.querySelector('.garage-frame'), 'Servus!', 'is-dieter');
    },
  },
];
const renovationBodyEl = document.getElementById('renovation-body');
const renovationWindowEl = document.getElementById('renovation-window');
const dockRenovationEl = document.getElementById('dock-renovation');
const renovationView = { key: null };

function loadRenovationItems(saved) {
  const items = {};
  RENOVATION_ITEMS.forEach(({ id }) => {
    if (saved && isValidAmount(saved[id]) && saved[id] > 0) items[id] = saved[id];
  });
  return items;
}

function buyRenovation(id) {
  const item = RENOVATION_ITEMS.find((entry) => entry.id === id);
  if (!item || !isChapter2() || !state.garage || state.garage.items[id] || (item.site && !hasReachedSite(item.site)) || (item.offered && !item.offered()) || (item.useless && item.useless())) return false;
  syncRubies();
  if (state.rubies < item.price) return false;
  state.rubies -= item.price;
  playSound('purchase');
  state.garage.items[id] = Date.now();
  saveGame();
  updateUI();
  renderRenovation();
  item.onBuy();
  return true;
}

function renderRenovation() {
  if (!isChapter2() || !state.garage) return;
  const rubies = Math.floor(state.rubies);
  const key = `${getSite()}|${rubies}|${Object.keys(state.garage.items).join()}|${isDieterOffered()}`;
  if (renovationView.key === key) return;
  renovationView.key = key;
  renovationBodyEl.innerHTML = `
    <header class="base-hero">
      <span class="base-hero-icon">${dockRenovationEl.querySelector('svg').outerHTML}</span>
      <span class="base-kicker">${getSiteInfo().yours}</span>
      <h2 class="base-title">Renovierung</h2>
      <p class="base-text">Mach es dir gemütlich. Dein Guthaben: <b>${formatRubies(rubies)}</b></p>
    </header>
    ${RENOVATION_ITEMS.filter((item) => (!item.site || hasReachedSite(item.site)) && (!item.offered || item.offered() || state.garage.items[item.id])).map((item) => {
    const owned = Boolean(state.garage.items[item.id]);
    const missing = item.price - rubies;
    const useless = item.useless ? item.useless() : '';
    return `<article class="reno-item${owned ? ' is-owned' : ''}">
      <span class="reno-pic">${item.picture}</span>
      <div><h3 class="reno-name">${item.name}</h3><p class="reno-text">${item.text}</p></div>
      ${owned
    ? `<span class="reno-owned">✓ ${item.ownedText}</span>`
    : useless ? `<button type="button" class="base-btn" disabled>${useless}</button>`
    : `<button type="button" class="base-btn is-primary" data-reno="${item.id}"${missing > 0 ? ' disabled' : ''}>${missing > 0 ? `${formatRubies(item.price)} · dir fehlen ${formatRubies(missing, false)}` : `Kaufen · ${formatRubies(item.price)}`}</button>`}
    </article>`;
  }).join('')}`;
}

// Im Spieltakt: Knopf ab Kapitel 2, offenes Fenster aktuell halten
function updateRenovation() {
  const visible = isChapter2();
  if (dockRenovationEl.hidden === visible) {
    dockRenovationEl.hidden = !visible;
    if (!visible && openDockWindow === 'renovation') setDockWindow(null);
  }
  if (!renovationWindowEl.hidden) renderRenovation();
}

function initRenovation() {
  renovationBodyEl.addEventListener('click', (event) => {
    const button = event.target.closest('[data-reno]');
    if (button) buyRenovation(button.dataset.reno);
  });
  updateRenovation();
}

/* ---------- Begrüßung über der Garage ----------
 * Überschrift: nach dem Laden oder einer Pause (Tab mindestens
 * GREETING_AWAY_MS verborgen) für GREETING_WELCOME_MS "Willkommen zurück",
 * direkt nach dem Einzug "Willkommen in deiner Garage", sonst nach Tageszeit.
 * Zeile darunter: ein Satz zum Spielstand aus getGreetingLines, wechselt alle
 * GREETING_LINE_MS und sofort, wenn er nicht mehr stimmt. */
const GREETING_AWAY_MS = 5 * 60000;
const GREETING_WELCOME_MS = 60000;
const GREETING_LINE_MS = 30000;
const greetingTitleEl = document.getElementById('garage-greeting-title');
const greetingLineEl = document.getElementById('garage-greeting-line');
const garageGreeting = { welcomeUntil: Date.now() + GREETING_WELCOME_MS, hiddenAt: 0, lineId: null, lineAt: 0 };

function getGreetingTitle(now = Date.now(), hour = new Date(now).getHours()) {
  const movedAt = isInCellar() ? state.garage.cellarAt : state.garage.movedInAt;
  if (now - movedAt < GREETING_WELCOME_MS) return `Willkommen ${getSiteInfo().inYour}, <b>Boss</b>`;
  if (now < garageGreeting.welcomeUntil) return 'Willkommen zurück, <b>Boss</b>';
  if (hour < 5 || hour >= 23) return 'Noch wach, <b>Boss</b>?';
  if (hour < 11) return 'Guten Morgen, <b>Boss</b>';
  if (hour < 18) return 'Guten Tag, <b>Boss</b>';
  return 'Guten Abend, <b>Boss</b>';
}

// Passende Sätze, der wichtigste zuerst: [id, Text]
function getGreetingLines(now = Date.now()) {
  if (!state.rack) return [['empty', 'Hier ist noch Platz für ein Server-Rack.']];
  const count = getRackSwitchCount();
  if (!count) return [['rack', 'Das Rack steht, jetzt fehlt nur noch ein Switch.']];
  const free = getFreeRackSlotCount();
  const running = getEffectiveBitsPerSecond() > 0;
  const switches = `${count} ${count === 1 ? 'Switch' : 'Switches'} ${running ? (count === 1 ? 'läuft' : 'laufen') : 'im Rack'}`;
  const lines = [['switches', `${switches}${getServers().length ? `, dazu ${serversText(getServers().length)}` : ''}, ${isPowerKnownFull() ? 'mehr schafft die Steckdose nicht' : free ? `${free} HE ${free === 1 ? 'ist' : 'sind'} noch frei` : getRackTotal() > 2 ? 'alle drei Racks sind voll' : getRackTotal() > 1 ? 'beide Racks sind voll' : 'das Rack ist voll'}.`]];
  const customers = getOnlineCustomers().length;
  if (customers) lines.push(['customers', `${customers} ${customers === 1 ? 'Kunde surft' : 'Kunden surfen'} gerade über dein Rack.`]);
  if (running && getBoostMultiplier() > 1) lines.push(['boost', 'Ein Boost ist aktiv, das Rack läuft auf Hochtouren.']);
  if (ownsCat()) {
    if (now < garageGreeting.welcomeUntil && now - state.garage.items.cat > GREETING_AWAY_MS) lines.unshift(['guard', 'Deine Katze hat das Rack bewacht.']);
    else if (now - (state.garage.catPetAt || 0) >= CAT_PET_PAUSE_MS) lines.push(['pet', 'Deine Katze möchte gestreichelt werden.']);
  }
  if (isInCellar()) {
    const temp = Math.round(getCellarTemp());
    if (getHeatPercent()) {
      lines.push(['heat', `${temp} Grad. Die Asseln haben Hitzefrei beantragt.`]);
      lines.push(hasRenovation('fan') ? ['fan', 'Der Ventilator gibt alles. Es ist jetzt gleichmäßig zu warm.'] : ['sauna', 'Andere zahlen für so eine Sauna Eintritt.']);
    }
    if (hasAc()) {
      lines.push(['cool', `${temp} Grad. Die Asseln tragen jetzt Schal.`]);
      lines.push(['hose', 'Das Kondenswasser tropft aufs alte Rohr. Da passt wohl zusammen, was nicht zusammengehört.']);
    }
    lines.push(['drip', garageLife.raining ? 'Draußen regnet es. Das Rohr macht begeistert mit.' : 'Das Rohr tropft. Bestimmt nichts Ernstes.']);
    lines.push(['louse', 'Die Asseln haben heute Betriebsversammlung. Du bist eingeladen.']);
  } else if (garageLife.raining) lines.push(['rain', 'Draußen regnet es, hier drin ist es trocken.']);
  return lines;
}

// Text weich austauschen (nur, wenn er sich geändert hat)
function swapGreeting(el, html) {
  if (el.dataset.text === html) return;
  const first = !el.dataset.text;
  el.dataset.text = html;
  const show = () => { el.innerHTML = el.dataset.text; };
  if (reduceMotion.matches || typeof el.animate !== 'function') {
    show();
    return;
  }
  const fadeIn = () => {
    show();
    el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'ease-out' });
  };
  if (first) fadeIn();
  else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in' }).onfinish = fadeIn;
}

function updateGarageGreeting() {
  if (!state.garage) return; // kurz vor dem Neuladen bei einem Szenen-Sprung
  const greeting = garageGreeting;
  const now = Date.now();
  swapGreeting(greetingTitleEl, getGreetingTitle(now));
  const lines = getGreetingLines(now);
  let index = lines.findIndex(([id]) => id === greeting.lineId);
  if (index < 0 || now >= greeting.lineAt) {
    index = (index + 1) % lines.length; // Satz passt nicht mehr: von vorn
    greeting.lineId = lines[index][0];
    greeting.lineAt = now + GREETING_LINE_MS;
  }
  swapGreeting(greetingLineEl, lines[index][1]);
}

function initGarageGreeting() {
  document.addEventListener('visibilitychange', () => {
    const now = Date.now();
    if (document.hidden) {
      garageGreeting.hiddenAt = now;
    } else if (garageGreeting.hiddenAt && now - garageGreeting.hiddenAt >= GREETING_AWAY_MS) {
      garageGreeting.welcomeUntil = now + GREETING_WELCOME_MS;
      garageGreeting.lineId = null;
    }
  });
}

// Im Spieltakt (gameTick)
function updateGarageLife() {
  const life = garageLife;
  const visible = !garageEl.hidden && !garageMove.running && !document.hidden;
  if (!visible) {
    if (life.active) {
      life.active = false;
      stopGarageCat();
    }
    return;
  }
  const now = performance.now();
  if (!life.active) {
    Object.assign(life, { active: true, chart: [], chartAt: 0, skyAt: 0, gainAt: now + 4000, gainFrom: state.stats.totalEarned });
    if (!life.weatherAt) life.weatherAt = now + randomBetween(RAIN_DRY_MS) / 2;
  }
  const rate = getEffectiveBitsPerSecond();
  const boosted = getBoostMultiplier() > 1;
  garageEl.classList.toggle('is-producing', rate > 0 && !reduceMotion.matches);
  garageEl.classList.toggle('is-boosted', boosted);

  // Tempo des Datenflusses: logarithmisch, 1 MBit/s = ruhig, je ×10 deutlich schneller
  if (life.flow) {
    const speed = Math.round(Math.min(4, Math.max(0.4, 0.6 + Math.log10(Math.max(1, rate) / 1e6) * 0.45)) * 20) / 20;
    if (speed !== life.speed) {
      life.speed = speed;
      life.flow.updatePlaybackRate(speed);
    }
  }
  updateGarageMonitor(rate, now);

  if (now >= life.gainAt && !garageCam.busy) {
    const gained = state.stats.totalEarned - life.gainFrom;
    if (gained > 0 && state.rack) floatGarageGain(rackEl, `+${formatBits(gained)}`);
    life.gainFrom = state.stats.totalEarned;
    life.gainAt = now + randomBetween(GAIN_POP_MS);
  }
  if (now >= life.skyAt) {
    life.skyAt = now + 30000;
    updateGarageSky();
  }
  if (now >= life.weatherAt) {
    setGarageRain(!life.raining);
    life.weatherAt = now + randomBetween(life.raining ? RAIN_WET_MS : RAIN_DRY_MS);
  }
  if (ownsCat()) startGarageCat();
  else stopGarageCat();
  updateGarageGreeting();
}

function initGarageLife() {
  document.getElementById('garage-rain-drops').innerHTML = Array.from({ length: 22 }, (_, i) =>
    `<line x1="${78 + i * 5}" y1="78" x2="${77 + i * 5}" y2="${84 + (i % 3) * 2}" style="animation-delay:-${((i * 0.37) % 0.7).toFixed(2)}s"/>`).join('');
  const flowEl = document.getElementById('garage-flow');
  if (typeof flowEl.animate === 'function' && !reduceMotion.matches) {
    // genau eine Strichlänge (2 + 22) je Durchlauf: nahtlos
    garageLife.flow = flowEl.animate([{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], { duration: 900, iterations: Infinity });
  }
  updateGarageSky();
}
/* ---------- Errungenschaften (Kapitel 2) ----------
 * Erst nach dem Verkauf des V3 (state.chapter = 2, startChapter2) – wie der
 * Beginn eines zweiten Kapitels. Die erste ist "Home sweet Home" (beim
 * Verkauf vergeben), die anderen zählen ab dem Start von Kapitel 2
 * (state.achievements.base). Liste und Belohnungen: ACHIEVEMENTS (oben).
 *  - Belohnungen wirken dauerhaft: getAchievementBonus('auto' | 'click' |
 *    'cooldown') – in Produktion, Bits pro Klick und den Gadget-Wartezeiten.
 *  - Freigeschaltet: Banner oben mittig (Warteschlange) + "!" am Knopf.
 *  - Fenster "Errungenschaften" an der Stelle der Upgrade-Spalte (wie die
 *    Aufträge), Knopf mit Pokal in der Knopfleiste (erst ab Kapitel 2).
 */
const ACHIEVEMENT_METRICS = {
  clicks: { get: () => state.stats.clicks, format: (v) => Math.floor(v).toLocaleString('de-DE') },
  earned: { get: () => state.stats.totalEarned, format: (v) => formatBits(v) },
  orders: { get: () => state.orders.completed, format: (v) => Math.floor(v).toLocaleString('de-DE') },
  epicOrders: { get: () => state.orders.completedByTier.epic, format: (v) => Math.floor(v).toLocaleString('de-DE') },
  levels: { get: () => getLevelInfo().level, format: (v) => Math.floor(v).toLocaleString('de-DE') },
  // Ältere Spielstände kennen nur blackoutAt, noch keine Anzahl
  blackouts: { get: () => (state.garage ? Math.max(state.garage.blackouts || 0, state.garage.blackoutAt ? 1 : 0) : 0), format: (v) => String(v) },
};
const ACHIEVEMENT_ICONS = {
  parrot: '<path d="M9 21c-1-3-.5-6 1.5-8.5"/><path d="M13.5 4.5c3 0 5 2 5 5 0 4-3 7.5-7 9.5-1-3-1.5-6 0-9 .7-1.6 1-3.5 2-5.5z"/><path d="M15.5 4.8c1.8-.3 3.4.4 4 1.7-1 .1-2 .5-2.6 1.2"/><circle cx="15.2" cy="7.6" r=".6" fill="currentColor"/>',
  woodlouse: '<path d="M4 15a8 6.5 0 0 1 16 0z"/><path d="M8 9.8 7.4 15M12 8.5V15M16 9.8l.6 5.2M6.5 15l-1 2.6M10 15l-.5 2.6M14 15l.5 2.6M17.5 15l1 2.6M20 13.5l2-2.5"/>',
  home: '<path d="M3.5 11.5 12 4l8.5 7.5"/><path d="M6 10v9.5h12V10"/><path d="M10 19.5v-5h4v5"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3.2h6v1.3M8.8 13l2.3 2.3 4.4-4.6"/>',
  cursor: '<path d="M6 3.5l12 7.2-5.4 1.3 3.2 6-2.6 1.4-3.2-6L6 17.5z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  gem: '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 20.5h7M10 17h4l.5 3.5h-5z"/>',
};

function createAchievementsState() {
  return { unlocked: {}, base: null };
}

// Gespeicherten Stand prüfen: nur bekannte Errungenschaften, Zeitpunkte als Zahl
function loadAchievementsState(saved, chapter) {
  const result = createAchievementsState();
  if (!saved || typeof saved !== 'object') return result;
  const unlocked = saved.unlocked && typeof saved.unlocked === 'object' ? saved.unlocked : {};
  ACHIEVEMENTS.forEach((a) => {
    if (isValidAmount(unlocked[a.id])) result.unlocked[a.id] = unlocked[a.id];
  });
  if (chapter === 2 && saved.base && typeof saved.base === 'object') {
    result.base = {};
    Object.keys(ACHIEVEMENT_METRICS).forEach((metric) => {
      result.base[metric] = isValidAmount(saved.base[metric]) ? saved.base[metric] : 0;
    });
  }
  return result;
}

// Summe der Belohnungen einer Art (0.05 = 5 %); Wartezeit höchstens −50 %
function getAchievementBonus(type) {
  if (!state.achievements) return 0;
  let sum = 0;
  ACHIEVEMENTS.forEach((a) => {
    if (state.achievements.unlocked[a.id] && a.reward && a.reward[type]) sum += a.reward[type];
  });
  return type === 'cooldown' ? Math.min(ACHIEVEMENT_COOLDOWN_MAX, sum) : sum;
}

function isChapter2() {
  return state.chapter === 2;
}

// Zählerstände beim Start von Kapitel 2 (Ziele zählen ab hier)
function snapshotAchievementBase() {
  const base = {};
  Object.entries(ACHIEVEMENT_METRICS).forEach(([metric, info]) => { base[metric] = info.get(); });
  return base;
}

// Fortschritt einer Errungenschaft: { value, amount, ratio } (ohne Ziel: null)
function getAchievementProgress(a) {
  if (!a.goal || !state.achievements.base) return null;
  const metric = ACHIEVEMENT_METRICS[a.goal.metric];
  const value = Math.max(0, metric.get() - (state.achievements.base[a.goal.metric] || 0));
  return { value, amount: a.goal.amount, ratio: Math.min(1, value / a.goal.amount) };
}

// Belohnung als Text: "+5 % Produktion", "Gadgets 10 % schneller bereit"
function getAchievementRewardText(reward) {
  const parts = [];
  const pct = (v) => `${Math.round(v * 100)} %`;
  if (reward.auto) parts.push(`+${pct(reward.auto)} Produktion`);
  if (reward.click) parts.push(`+${pct(reward.click)} Bits pro Klick`);
  if (reward.cooldown) parts.push(`Gadgets ${pct(reward.cooldown)} schneller bereit`);
  return parts.join(' · ');
}

// Kapitel 2 beginnen (beim Verkauf des V3, sellV3ForGarage): Zähler festhalten,
// Garage beziehen. "Home sweet Home" vergibt checkAchievements, sobald das
// Garagentor offen ist. Mehrfacher Aufruf schadet nicht.
function startChapter2() {
  if (!isChapter2()) {
    state.chapter = 2;
    state.achievements.base = snapshotAchievementBase();
  }
  if (!state.achievements.base) state.achievements.base = snapshotAchievementBase();
  if (!state.garage) state.garage = { movedInAt: Date.now(), items: {}, catPetAt: 0, site: 'garage', cellarAt: 0 };
}

function unlockAchievement(id, silent = false) {
  const a = ACHIEVEMENTS.find((item) => item.id === id);
  if (!a || state.achievements.unlocked[id]) return false;
  state.achievements.unlocked[id] = Date.now();
  if (!silent) showAchievementToast(a);
  updateUI(); // Belohnung wirkt sofort (Produktion, Klickwert)
  saveGame();
  return true;
}

// Im Spieltakt: erreichte Ziele freischalten (nur in Kapitel 2)
function checkAchievements() {
  if (!isChapter2() || introRunning) return;
  ACHIEVEMENTS.forEach((a) => {
    if (state.achievements.unlocked[a.id]) return;
    // Story-Errungenschaft: mit dem Einzug am Standort (nach dem Umzugsfilm)
    if (a.story) {
      if (!garageMove.running && (!a.site || hasReachedSite(a.site))) unlockAchievement(a.id);
      return;
    }
    if (a.goal && a.goal.metric === 'blackouts' && garageCam.busy) return; // noch dunkel
    const progress = getAchievementProgress(a);
    if (progress && progress.value >= progress.amount) unlockAchievement(a.id);
  });
}

/* --- Banner "Errungenschaft freigeschaltet" (eins nach dem anderen) ---
 * Gleitet oben rechts herein und wartet, solange der Umzugsfilm läuft oder die
 * Maus darauf liegt. Story-Errungenschaften (story: true, "Home sweet Home")
 * bekommen die große Fassung mit Bild, Funkenregen und mehr Zeit. */
const ACHIEVEMENT_TOAST_MS = 5200;
const ACHIEVEMENT_TOAST_SECRET_MS = 8000; // mit Spruch, braucht Zeit zum Lesen
const ACHIEVEMENT_TOAST_STORY_MS = 10000;
const achievementToast = { queue: [], busy: false };

// Garage im Morgenlicht: das Tor rollt hoch, drinnen ist Licht, aus dem Kamin steigen Herzen
const ACHIEVEMENT_HOME_ART = `<svg class="ach-toast-art" viewBox="0 0 150 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
    <linearGradient id="ach-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2a63"/><stop offset="0.5" stop-color="#b4557a"/><stop offset="0.85" stop-color="#ffb869"/></linearGradient>
    <linearGradient id="ach-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset="1" stop-color="#fbbf24"/></linearGradient>
    <clipPath id="ach-gate"><path d="M48 100h54v42H48z"/></clipPath></defs>
  <path d="M0 0h150v170H0z" fill="url(#ach-sky)"/>
  <g class="ach-art-rays" fill="#ffe9a8" opacity="0.28"><path d="M75 92-70 20v34zM75 92-20-70H14zM75 92 62-90h28zM75 92 136-70h34zM75 92 220 20v34zM75 92-80 110v30zM75 92 230 110v30z"/></g>
  <circle cx="75" cy="92" r="46" fill="#ffe9a8" opacity="0.5"/><circle cx="75" cy="92" r="34" fill="#fff6d6"/>
  <path d="M0 142h150v28H0z" fill="#2a1c2c"/><path d="M48 142h54l26 28H22z" fill="#fbbf24" opacity="0.55"/>
  <path d="M101 52h11v24h-11z" fill="#4a2f3c"/>
  <g class="ach-art-hearts" fill="#ff5a72"><path d="M106 44c-9-7-7-14-3-14 2 0 3 2 3 3 0-1 1-3 3-3 4 0 6 7-3 14z"/><path d="M106 44c-9-7-7-14-3-14 2 0 3 2 3 3 0-1 1-3 3-3 4 0 6 7-3 14z"/></g>
  <path d="M30 88h90v54H30z" fill="#6b4650"/><path d="M20 92 75 50l55 42-5 6-50-38-50 38z" fill="#3a2433"/>
  <path d="M44 96h62v46h-4v-42H48v42h-4z" fill="#d9c7a4"/><path d="M48 100h54v42H48z" fill="url(#ach-light)"/>
  <path d="M80 118h14v24H80z" fill="#5b3a1a"/><path d="M82 122h10M82 127h10M82 132h10" stroke="#34d399" stroke-width="2"/><path d="M54 130h18v12H54z" fill="#a8703c"/>
  <g clip-path="url(#ach-gate)"><path class="ach-art-door" d="M48 100h54v42H48z" fill="#8d867c"/><path class="ach-art-door" d="M48 108h54M48 116h54M48 124h54M48 132h54" stroke="#5d574f" stroke-width="2"/></g>
</svg>`;

// Kellerassel mit Krawatte unter der pendelnden Glühbirne, das Rohr tropft
const ACHIEVEMENT_CELLAR_ART = `<svg class="ach-toast-art" viewBox="0 0 150 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
    <linearGradient id="ach-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2c3a"/><stop offset="1" stop-color="#0b131b"/></linearGradient>
    <radialGradient id="ach-bulb"><stop offset="0" stop-color="rgba(255,236,180,0.75)"/><stop offset="1" stop-color="rgba(255,236,180,0)"/></radialGradient>
    <linearGradient id="ach-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9b9c6"/><stop offset="0.6" stop-color="#66798a"/><stop offset="1" stop-color="#3b4a58"/></linearGradient></defs>
  <path d="M0 0h150v170H0z" fill="url(#ach-wall)"/><path d="M0 46h150M0 92h150M50 0v46M104 46v46M30 92v48" stroke="#0a1219" stroke-width="1.6" opacity="0.7"/>
  <path d="M0 14h150" stroke="#41586a" stroke-width="10"/><path d="M0 11h150" stroke="#7b94a6" stroke-width="2"/><path d="M112 7h9v14h-9z" fill="#52697a"/>
  <path class="ach-art-drip" d="M116.500 24c3 5 4 7 4 9a4 4 0 0 1-8 0c0-2 1-4 4-9z" fill="#7dd3fc"/>
  <g class="ach-art-lamp"><path d="M66 19v28" stroke="#05090d" stroke-width="2"/><path d="M60 46h12l3 8H57z" fill="#33424f"/><circle cx="66" cy="60" r="6.500" fill="#fff1c4"/><circle cx="66" cy="66" r="62" fill="url(#ach-bulb)"/></g>
  <path d="M0 140h150v30H0z" fill="#0a1017"/><ellipse cx="72" cy="143" rx="54" ry="6" fill="rgba(0,0,0,0.5)"/><ellipse cx="118" cy="152" rx="17" ry="3.500" fill="#1f4a63"/>
  <path d="M34 134l-5 11M46 136l-4 11M58 137l-2 11M70 137v11M82 137l2 11M94 135l5 11" stroke="#3b4a58" stroke-width="3.500" stroke-linecap="round"/>
  <path d="M20 138C20 104 42 88 66 88s44 14 46 46q0 4-4 4z" fill="url(#ach-shell)"/><path d="M36 100q-7 18-5 38M50 91q-6 22-4 47M65 88q-3 24-1 50M80 90q3 22 1 48M94 98q5 18 3 40" fill="none" stroke="#2c3945" stroke-width="2.400"/>
  <path d="M30 112q8-15 24-19" fill="none" stroke="#e3edf4" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
  <path d="M98 138q-4-26 10-28t20 12q2 16-12 17z" fill="#7d90a0"/><circle cx="112" cy="120" r="4.600" fill="#fff"/><circle cx="123" cy="121" r="4" fill="#fff"/><circle cx="113.500" cy="121" r="2" fill="#0b131b"/><circle cx="124" cy="122" r="1.800" fill="#0b131b"/><path d="M112 131q6 3 11-1" fill="none" stroke="#26323d" stroke-width="2" stroke-linecap="round"/>
  <path d="M112 111q4-17 17-18M120 111q8-12 20-9" fill="none" stroke="#7d90a0" stroke-width="2.600" stroke-linecap="round"/>
  <path d="M108 137h8l2 4-5 17-7-15z" fill="#e0395a"/><path d="M107 135h10l-2 5h-6z" fill="#ff6b85"/>
</svg>`;
const getStoryArt = (a) => (a.site === 'cellar' ? ACHIEVEMENT_CELLAR_ART : ACHIEVEMENT_HOME_ART);

function showAchievementToast(a) {
  achievementToast.queue.push(a);
  if (!achievementToast.busy) playNextAchievementToast();
}

function playNextAchievementToast() {
  achievementToast.busy = achievementToast.queue.length > 0;
  if (!achievementToast.busy) return;
  if (garageMove.running) { // nicht hinter dem Umzugsfilm verpuffen
    setTimeout(playNextAchievementToast, 400);
    return;
  }
  const a = achievementToast.queue.shift();
  // Nach dem Umzug erst kurz die Garage wirken lassen
  if (a.story) setTimeout(openAchievementToast, 900, a);
  else openAchievementToast(a);
}

// Goldfunken, die vom Banner wegfliegen
function burstAchievementSparks(box, count, delay) {
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('i');
    const size = 3 + Math.random() * 5;
    spark.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;width:${size}px;height:${size}px`;
    box.append(spark);
    const x = (Math.random() - 0.65) * 220;
    const y = (Math.random() - 0.4) * 130;
    spark.animate([
      { opacity: 0, transform: 'scale(0.2)' },
      { opacity: 1, transform: `translate(${x * 0.6}px, ${y * 0.6 - 14}px) rotate(120deg)`, offset: 0.3 },
      { opacity: 0, transform: `translate(${x}px, ${y + 70}px) rotate(320deg) scale(0.4)` },
    ], { duration: 1100 + Math.random() * 1100, delay: delay + Math.random() * 260, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'both' });
  }
}

function openAchievementToast(a) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = a.story ? 'ach-toast is-story' : 'ach-toast';
  el.setAttribute('role', 'status');
  const icon = `<span class="ach-toast-medal" aria-hidden="true"><span class="ach-toast-icon"><svg viewBox="0 0 24 24">${ACHIEVEMENT_ICONS[a.icon] || ACHIEVEMENT_ICONS.trophy}</svg></span></span>`;
  el.innerHTML = `
    <span class="ach-toast-sparks" aria-hidden="true"></span>
    <span class="ach-toast-body">
      ${a.story ? getStoryArt(a) : icon}
      <span class="ach-toast-text">
        <span class="ach-toast-kicker">${a.kicker || (a.story ? 'Meilenstein · Kapitel 2' : a.secret ? 'Geheime Errungenschaft' : 'Errungenschaft freigeschaltet')}</span>
        <span class="ach-toast-name"></span>
        ${a.story ? `<span class="ach-toast-note">${a.note || 'Deine erste eigene Garage.<br>Hier fängt alles an.'}</span>` : ''}
        ${a.secret ? `<span class="ach-toast-quote">${a.text}</span>` : ''}
        <span class="ach-toast-reward"></span>
      </span>
      <span class="ach-toast-sheen" aria-hidden="true"></span>
      <span class="ach-toast-time" aria-hidden="true"></span>
    </span>`;
  el.querySelector('.ach-toast-name').textContent = a.name;
  const rewardEl = el.querySelector('.ach-toast-reward');
  rewardEl.textContent = a.rewardText || getAchievementRewardText(a.reward);
  if (!rewardEl.textContent) rewardEl.remove();
  document.body.appendChild(el);
  playSound(a.secret ? 'achievementSecret' : 'achievement');

  const calm = reduceMotion.matches;
  // Die Leiste unten ist zugleich die Uhr; sie hält an, solange die Maus darauf liegt
  const clock = el.querySelector('.ach-toast-time').animate(
    [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
    { duration: a.story ? ACHIEVEMENT_TOAST_STORY_MS : a.secret ? ACHIEVEMENT_TOAST_SECRET_MS : ACHIEVEMENT_TOAST_MS, fill: 'forwards' },
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clock.cancel();
    el.style.pointerEvents = 'none';
    const out = el.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: calm ? 0 : 1, transform: calm ? 'none' : 'translateX(calc(100% + 40px))' }],
      { duration: calm ? 200 : 420, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
    );
    out.onfinish = () => { el.remove(); playNextAchievementToast(); };
  };
  clock.onfinish = finish;
  el.addEventListener('mouseenter', () => { if (!done) clock.pause(); });
  el.addEventListener('mouseleave', () => { if (!done) clock.play(); });
  el.addEventListener('click', () => {
    if (done) return;
    const dock = a.dock || 'achievements';
    if (!isDockOpen(dock) && !(a.dock && !isGarageOverview())) onDockButton(dock);
    finish();
  });
  if (calm) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
    return;
  }
  el.animate([
    { transform: 'translateX(calc(100% + 40px))', easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    { transform: 'translateX(-14px)', offset: 0.7, easing: 'ease-in-out' },
    { transform: 'none' },
  ], { duration: a.story ? 1100 : 760 });
  const sparks = el.querySelector('.ach-toast-sparks');
  burstAchievementSparks(sparks, a.story ? 44 : 16, 380);
  if (a.story) burstAchievementSparks(sparks, 30, 2100); // noch einmal, wenn das Tor offen ist
}

/* --- Fenster und Knopf --- */
const dockAchievementsEl = document.getElementById('dock-achievements');
const achievementsWindowEl = document.getElementById('achievements-window');
const achListEl = document.getElementById('ach-list');
const achCountEl = document.getElementById('ach-count');
const achBonusEl = document.getElementById('ach-bonus');
const achView = { rows: new Map(), key: null, text: {} };

function buildAchievementRow(a) {
  const li = document.createElement('li');
  li.className = a.story ? 'ach-card is-story' : 'ach-card';
  li.dataset.id = a.id;
  li.innerHTML = `
    ${a.story
    // Bild wie im Banner, nur ohne Bewegung; eigene Verlaufsnamen, beide können zugleich da sein
    ? getStoryArt(a).replace(/ach-(sky|light|gate|wall|bulb|shell)/g, 'ach-card-$1')
    : `<span class="ach-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ACHIEVEMENT_ICONS[a.icon] || ACHIEVEMENT_ICONS.trophy}</svg></span>`}
    <span class="ach-body">
      <span class="ach-name-row"><span class="ach-name"></span><span class="ach-state" role="img" aria-label="Erreicht" title="Erreicht" hidden>✓</span></span>
      <span class="ach-text"></span>
      <span class="ach-progress" hidden><span class="ach-bar"><span class="ach-fill"></span></span><span class="ach-count"></span></span>
      <span class="ach-reward"></span>
    </span>`;
  return {
    li,
    state: li.querySelector('.ach-state'),
    progress: li.querySelector('.ach-progress'),
    fill: li.querySelector('.ach-fill'),
    count: li.querySelector('.ach-count'),
    shown: {},
  };
}

function updateAchievementRow(refs, a) {
  const at = state.achievements.unlocked[a.id];
  const done = Boolean(at);
  if (refs.shown.done !== done) {
    refs.shown.done = done;
    refs.li.classList.toggle('is-done', done);
    refs.state.hidden = !done;
    const hidden = a.secret && !done; // Geheimes nicht verraten
    refs.li.querySelector('.ach-name').textContent = hidden ? '???' : a.name;
    refs.li.querySelector('.ach-text').textContent = hidden ? 'Geheim. Das findest du schon noch heraus.' : a.text;
    refs.li.classList.toggle('is-secret', Boolean(hidden));
    const rewardEl = refs.li.querySelector('.ach-reward');
    rewardEl.textContent = hidden ? '' : getAchievementRewardText(a.reward);
    rewardEl.hidden = !rewardEl.textContent;
  }
  const progress = done || a.secret ? null : getAchievementProgress(a);
  const showBar = Boolean(progress);
  if (refs.progress.hidden === showBar) refs.progress.hidden = !showBar;
  if (progress) {
    const metric = ACHIEVEMENT_METRICS[a.goal.metric];
    const text = `${metric.format(Math.min(progress.value, progress.amount))} / ${metric.format(progress.amount)}`;
    if (refs.shown.count !== text) {
      refs.shown.count = text;
      refs.count.textContent = text;
      refs.fill.style.transform = `scaleX(${progress.ratio})`;
    }
  }
}

function renderAchievements() {
  const count = Object.keys(state.achievements.unlocked).length;
  const countText = `${count} / ${ACHIEVEMENTS.length}`;
  if (achView.text.count !== countText) {
    achView.text.count = countText;
    achCountEl.textContent = countText;
  }
  const bonus = [
    getAchievementBonus('auto') && `+${Math.round(getAchievementBonus('auto') * 100)} % Produktion`,
    getAchievementBonus('click') && `+${Math.round(getAchievementBonus('click') * 100)} % Bits pro Klick`,
    getAchievementBonus('cooldown') && `Gadgets ${Math.round(getAchievementBonus('cooldown') * 100)} % schneller`,
  ].filter(Boolean);
  const bonusText = bonus.join('|');
  if (achView.text.bonus !== bonusText) {
    achView.text.bonus = bonusText;
    achBonusEl.replaceChildren(...(bonus.length ? bonus : ['Noch keine Boni']).map((text) => {
      const chip = document.createElement('span');
      chip.className = 'ach-bonus-chip';
      chip.textContent = text;
      return chip;
    }));
  }
  if (achView.rows.size === 0) {
    ACHIEVEMENTS.forEach((a) => {
      const refs = buildAchievementRow(a);
      achView.rows.set(a.id, refs);
      achListEl.appendChild(refs.li);
    });
  }
  ACHIEVEMENTS.forEach((a) => updateAchievementRow(achView.rows.get(a.id), a));
}

// Im Spieltakt: Knopf ein-/ausblenden, Ziele prüfen, offenes Fenster aktualisieren
function updateAchievements() {
  const visible = isChapter2();
  if (dockAchievementsEl.hidden === visible) {
    dockAchievementsEl.hidden = !visible;
    if (!visible && openDockWindow === 'achievements') setDockWindow(null);
    if (visible && uiReady && !reduceMotion.matches) {
      dockAchievementsEl.animate(
        [{ opacity: 0, transform: 'translateX(10px) scale(0.8)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }
  checkAchievements();
  if (!achievementsWindowEl.hidden) renderAchievements();
}

// Inhalt beim Öffnen von oben nach unten einfliegen lassen
function staggerAchievements() {
  if (!uiReady || reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  const view = achievementsWindowEl.getBoundingClientRect();
  [...achievementsWindowEl.querySelectorAll('.ach-hero, .ach-list > *')]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom)
    .forEach(({ el }, i) => el.animate(
      [{ opacity: 0, translate: '0px 10px' }, {}],
      { duration: 280, delay: 20 + Math.min(i * SHOP_TAB_STAGGER_MS, SHOP_TAB_STAGGER_MAX), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
    ));
}

function initAchievements() {
  // Admin Panel: V3 voll ausbauen, verkaufen (Kapitel 2) bzw. zurücksetzen
  document.getElementById('admin-v3-full').addEventListener('click', () => {
    if (isChapter2()) {
      showAdminMessage('Schon in der Garage – erst „Zurück zu Kapitel 1“.', true);
      return;
    }
    adminMaxOutV3();
    showAdminMessage('SculptNet V3 voll ausgebaut (24 Ports + 4 SFP) – „Basis“ ist da.');
  });
  // Sprung: Kapitel 1, kurz vor dem Verkauf (V3 voll ausgebaut, Basis-Angebot bereit)
  document.getElementById('admin-before-sale').addEventListener('click', () => {
    if (garageMove.running) return;
    if (isChapter2()) {
      state.chapter = 1;
      state.achievements = createAchievementsState();
      state.garage = null;
      state.rack = null;
      achView.text = {};
    }
    baseView.confirm = false;
    baseView.mode = null;
    adminMaxOutV3(); // setzt V3, 24 Ports + 4 SFP, Farbwelt, speichert
    updateAchievements();
    showAdminMessage('Kapitel 1, kurz vor dem Verkauf: V3 voll ausgebaut – „Basis“ öffnen zum Verkaufen.');
  });
  // Phase 3: Rack aufstellen bzw. nächsten Racky V1 einbauen (gratis)
  document.getElementById('admin-rack-gift').addEventListener('click', () => {
    if (!isChapter2() || garageMove.running) {
      showAdminMessage('Erst den V3 verkaufen (Kapitel 2).', true);
      return;
    }
    if (!state.rack) {
      state.rack = createRackState();
      saveGame();
      updateRack();
      showAdminMessage('Server-Rack (3 HE) aufgestellt.');
    } else if (getRackSwitchCount() && !state.rack.patch) {
      installPanel();
      showAdminMessage('Patchpanel eingebaut.');
    } else if (getFreeRackSlot() < 0 && getRackSize() >= RACK6_PRODUCT.he) {
      showAdminMessage('Das Rack ist voll.', true);
    } else if (getFreeRackSlot() < 0) {
      closeModal();
      installRack(RACK6_PRODUCT.he);
    } else if (getRackSize() >= RACK6_PRODUCT.he && getRackSwitchCount() && getPanel().jacks.length < PANEL_MODELS.patch12.jacks) {
      upgradePanel('patch12');
      showAdminMessage('Patchpanel 12 eingebaut.');
    } else if (isInCellar() && getRackSwitchCount() >= getPowerSlots()) {
      showAdminMessage('Mehr als 6 Switches gehen nicht.', true);
    } else if (getRackSwitchCount() >= getPowerSlots()) {
      closeModal();
      playBlackout('racky1'); // beliebig oft ansehen
    } else {
      installRackSwitch('racky1');
      updateUI();
      showAdminMessage('SculptNet Racky V1 eingebaut.');
    }
  });
  document.getElementById('admin-chapter2').addEventListener('click', () => {
    if (isChapter2()) {
      showAdminMessage('Der V3 ist schon verkauft.', true);
      return;
    }
    if (!isV3Complete()) adminMaxOutV3();
    closeModal();
    sellV3ForGarage();
  });
  // Umzugsfilm nur ansehen, der Spielstand bleibt unverändert
  document.getElementById('admin-move-film').addEventListener('click', () => {
    if (garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning) return;
    closeModal();
    setMenuOpen(false);
    garageMove.running = true;
    playMoveFilm(prepareMoveFilm(), {
      onCovered() {},
      done() {
        garageMove.running = false;
        showAchievementToast(ACHIEVEMENTS.find((a) => a.story)); // nur das Banner, zum Ansehen
      },
    });
  });
  // Film vom Umzug in den Keller, ebenfalls ohne den Spielstand zu ändern
  document.getElementById('admin-cellar-film').addEventListener('click', () => {
    if (garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning) return;
    if (!isChapter2() || !getRackSwitchCount()) {
      showAdminMessage('Dafür braucht es ein Rack mit mindestens einem Racky.', true);
      return;
    }
    closeModal();
    setMenuOpen(false);
    garageMove.running = true;
    playCellarFilm({
      onCovered() {},
      done() {
        garageMove.running = false;
        showAchievementToast(ACHIEVEMENTS.find((a) => a.site === 'cellar')); // nur das Banner, zum Ansehen
      },
    });
  });
  // Film vom Umzug in den Dschungel, ebenfalls ohne den Spielstand zu ändern
  document.getElementById('admin-jungle-film').addEventListener('click', () => {
    if (garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning) return;
    if (!isChapter2() || !getRackSwitchCount()) {
      showAdminMessage('Dafür braucht es ein Rack mit mindestens einem Racky.', true);
      return;
    }
    closeModal();
    setMenuOpen(false);
    garageMove.running = true;
    playJungleFilm({
      onCovered() {},
      done() {
        garageMove.running = false;
        showAchievementToast(ACHIEVEMENTS.find((a) => a.site === 'jungle')); // nur das Banner, zum Ansehen
      },
    });
  });
  // Nebenraum in der Halle (halle.js): Licht an und der nächste seltene Moment
  document.getElementById('admin-side-room').addEventListener('click', () => {
    if (getSite() !== 'jungle') {
      showAdminMessage('Erst in die Halle (z. B. Szene „Dschungel: angekommen in der Halle“).', true);
      return;
    }
    if (!isSideRoomLit() && state.baron) Object.assign(state.baron, { call: 5, phase: 'done', node: null, endAt: Date.now() });
    closeModal();
    setMenuOpen(false);
    updateSideRoom();
    // der Reihe nach: Abholer, Bytero, Fensterblick, Telefon
    const order = ['pickup', 'boss', 'watch', 'phone'];
    const name = order[(order.indexOf(sideRoomUi.last) + 1) % order.length];
    if (name === 'pickup') setSideStack(SIDE_STACK_MAX);
    setTimeout(() => playSideRoomMoment(name), 600);
  });
  document.getElementById('admin-ach-all').addEventListener('click', () => {
    if (!isChapter2()) {
      showAdminMessage('Erst den V3 verkaufen (Kapitel 2).', true);
      return;
    }
    ACHIEVEMENTS.forEach((a) => unlockAchievement(a.id, true));
    showAdminMessage('Alle Errungenschaften freigeschaltet.');
    updateAchievements();
  });
  document.getElementById('admin-ach-reset').addEventListener('click', () => {
    state.chapter = 1;
    state.achievements = createAchievementsState();
    state.garage = null;
    state.rack = null;
    achView.text = {};
    if (!SWITCH_ORDER.includes(state.switchModel)) {
      // vom Rack-Switch zurück: V3 ohne Upgrades
      state.switchModel = 'v3';
      UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = 0; });
      state.unlocked = {};
      state.rubyCredited = getSwitchRubyValue();
      applySwitchModel();
    }
    applySwitchTheme(true);
    saveGame();
    updateUI();
    updateAchievements();
    updateBase();
    showAdminMessage('Zurück zu Kapitel 1: SculptNet V3 (ohne Upgrades), Errungenschaften gelöscht.');
  });
  updateAchievements();
}

/* ---------- Website im Shop-Fenster (Pablo Technology) ----------
 * Ein kleiner "Browser": Browser-Leiste mit Testadresse und darunter die
 * Website (index.html, #shop-window). Nichts wird aus dem Internet geladen.
 * Jede Seite ist ein Abschnitt mit data-web-page; Links (data-web-link)
 * wechseln die Seite, die Adressleiste zeigt den passenden Pfad.
 * Neue Seite: Abschnitt in index.html + Eintrag hier. */
const WEB_HOST = 'pablo-technology.at';
const WEB_PAGES = {
  home: { path: '' },
  hardware: { path: '/hardware' },
  racks: { path: '/racks' },
  accessories: { path: '/zubehoer' },
  // Detailansicht: Pfad aus Seite und Produkt (shop.slug)
  product: { path: () => `${WEB_PAGES[getShopGroup(getDetailItem())].path}/${(getDetailItem().shop || {}).slug || ''}` },
  about: { path: '/ueber-uns' },
};
const webViewportEl = document.getElementById('web-viewport');
const webUrlPathEl = document.getElementById('browser-url-path');
let activeWebPage = 'home';

/* Seitenwechsel-Animation (wie die Register im Upgrade-Fenster):
 *  - Navigation: ein Hintergrund-Kasten gleitet zum aktiven Link
 *    (.web-nav-glider; auf der Detailseite ohne aktiven Link blendet er aus).
 *  - Inhalt: Kopf, Überschriften, Produktkacheln und Karten fliegen von oben
 *    nach unten ein ("Produkte fliegen rein"). Nur sichtbare Elemente. */
const WEB_PAGE_ITEMS = '.web-hero, .web-section-head, .web-section > .web-section-title, .product-grid > *, .web-cards > *, .product-back, .product-gallery, .product-info > *';
let webPageAnims = [];
const webNavLinksEl = document.querySelector('.web-nav-links');
const webNavGliderEl = document.createElement('span');
webNavGliderEl.className = 'web-nav-glider no-anim';
webNavGliderEl.setAttribute('aria-hidden', 'true');
webNavLinksEl.prepend(webNavGliderEl);

function placeWebNavGlider(animate = true) {
  const link = webNavLinksEl.querySelector('.web-nav-link[aria-current="page"]');
  const instant = !animate || !uiReady || reduceMotion.matches;
  webNavGliderEl.classList.toggle('no-anim', instant);
  if (instant) void webNavGliderEl.offsetWidth;
  // Detailseite: kein aktiver Link -> Kasten blendet an seiner Stelle aus
  webNavGliderEl.classList.toggle('is-hidden', !link);
  if (!link || link.offsetWidth === 0) return;
  webNavGliderEl.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
  webNavGliderEl.style.width = `${link.offsetWidth}px`;
  webNavGliderEl.style.height = `${link.offsetHeight}px`;
}

function staggerWebPage(name) {
  webPageAnims.forEach((animation) => animation.cancel());
  webPageAnims = [];
  if (!uiReady || reduceMotion.matches || typeof Element.prototype.animate !== 'function'
    || !isDockOpen('shop') || webFrameEl.classList.contains('is-pending')) return;
  const page = webViewportEl.querySelector(`[data-web-page="${name}"]`);
  if (!page) return;
  const view = webViewportEl.getBoundingClientRect();
  webPageAnims = [...page.querySelectorAll(WEB_PAGE_ITEMS)]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom)
    .sort((a, b) => (Math.round(a.rect.top) - Math.round(b.rect.top)) || (a.rect.left - b.rect.left))
    .map(({ el }, i) => el.animate(
      [{ opacity: 0, translate: '0px 12px' }, {}],
      {
        duration: 320,
        delay: 20 + Math.min(i * 40, 360),
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    ));
}

function showWebPage(name) {
  if (!WEB_PAGES[name]) return;
  const changed = name !== activeWebPage;
  activeWebPage = name;
  webViewportEl.querySelectorAll('[data-web-page]').forEach((page) => {
    page.hidden = page.dataset.webPage !== name;
  });
  webViewportEl.querySelectorAll('.web-nav-link').forEach((link) => {
    if (link.dataset.webLink === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const path = WEB_PAGES[name].path;
  webUrlPathEl.textContent = typeof path === 'function' ? path() : path;
  webViewportEl.scrollTop = 0;
  placeWebNavGlider();
  if (changed || name === 'product') staggerWebPage(name); // auch: anderes Produkt geöffnet
}

/* Design der Website: Dark (Standard) oder White. Eigene Einstellung im
 * Browser-Speicher (nicht im Spielstand): bleibt über Schließen/Neuladen. */
const WEB_THEME_KEY = 'bitclicker-web-theme';
const webFrameEl = document.getElementById('web-frame');
const webThemeToggleEl = document.getElementById('web-theme-toggle');

function setWebTheme(theme, save = true) {
  const light = theme === 'light';
  webFrameEl.dataset.theme = light ? 'light' : 'dark';
  webThemeToggleEl.setAttribute('aria-checked', String(light));
  if (!save) return;
  try {
    localStorage.setItem(WEB_THEME_KEY, webFrameEl.dataset.theme);
  } catch (error) { /* Speichern nicht möglich: gilt bis zum Neuladen */ }
}

function loadWebTheme() {
  try {
    return localStorage.getItem(WEB_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch (error) {
    return 'dark';
  }
}

/* Ladeanimation beim Öffnen des Shops (ca. 1,5 s, bei jedem Öffnen).
 * Abläufe im CSS (.web-frame.is-loading …); hier nur Start, Status-Texte,
 * Datenpunkte und das Ende. Erneutes Öffnen startet sie sauber neu. */
const SHOP_LOAD_MS = 1500;
const SHOP_LOAD_MS_REDUCED = 500;
const SHOP_LOAD_STEPS = [
  [0, `Verbinde mit ${WEB_HOST} …`],
  [450, 'Sichere Verbindung hergestellt'],
  [850, 'Lade Inhalte …'],
  [1300, 'Fertig'],
];
const shopWindowEl = document.getElementById('shop-window');
const webLoaderStatusEl = document.getElementById('web-loader-status');
const webLoaderParticlesEl = shopWindowEl.querySelector('.web-loader-particles');
let shopLoadTimers = [];

function buildLoaderParticles() {
  for (let i = 0; i < 18; i++) {
    const dot = document.createElement('i');
    dot.style.left = `${4 + Math.random() * 92}%`;
    dot.style.setProperty('--delay', `${(Math.random() * 0.7).toFixed(2)}s`);
    dot.style.setProperty('--dur', `${(0.8 + Math.random() * 0.7).toFixed(2)}s`);
    dot.style.setProperty('--rise', `${-(120 + Math.random() * 260).toFixed(0)}px`);
    if (Math.random() < 0.35) dot.style.width = dot.style.height = '2px';
    webLoaderParticlesEl.appendChild(dot);
  }
}

// Vom Patchpanel aus geht es gleich zu den Kabeln, sonst auf die Übersicht
let shopStartProduct = false; // nach einem Szenen-Sprung gleich beim Produkt landen (startScene)
const getShopStartPage = () => (shopStartProduct ? 'product' : isPanelView() ? 'accessories' : 'home');

function playShopLoading() {
  shopLoadTimers.forEach(clearTimeout);
  const fast = reduceMotion.matches;
  const total = fast ? SHOP_LOAD_MS_REDUCED : SHOP_LOAD_MS;

  // Neustart der CSS-Abläufe: Klassen weg, Layout übernehmen, wieder dran
  webFrameEl.classList.remove('is-loading', 'is-revealed', 'is-pending');
  shopWindowEl.classList.remove('is-loading');
  void webFrameEl.offsetWidth;
  webFrameEl.classList.add('is-loading');
  shopWindowEl.classList.add('is-loading');
  webFrameEl.setAttribute('aria-busy', 'true');
  webViewportEl.inert = true;
  showWebPage(getShopStartPage()); // jedes Öffnen landet auf der Startseite

  shopLoadTimers = SHOP_LOAD_STEPS
    .filter(([at]) => !fast || at === 0)
    .map(([at, text]) => setTimeout(() => { webLoaderStatusEl.textContent = text; }, at * (total / SHOP_LOAD_MS)));
  shopLoadTimers.push(setTimeout(finishShopLoading, total));
}

/* Portal-Öffnung des Shops (ca. 2,3 s inkl. Ausklingen, bei jedem Öffnen) – wie das
 * Aktivieren eines Hightech-Portals:
 *     0 ms  Energie-Orb fliegt vom Knopf "Shop" zur Fenstermitte
 *   200 ms  er zündet eine Lichtlinie über die ganze Fensterbreite (Lichtblitz)
 *   430 ms  zwei Lichtklingen fahren nach oben/unten und öffnen das Fenster
 *           (clip-path), Funken sprühen
 *   520 ms  die Ladeanimation der Website startet (Mitte)
 *   800 ms  Fenster offen: Zuschnitt endet, Schlagschatten blendet weich ein;
 *           Funken klingen aus (bis ca. 1,2 s); die Lichtklingen an den Rändern
 *           blenden langsam aus (bis SHOP_PORTAL_BLADE_FADE)
 * Alle Effekte liegen in einer bildschirmgroßen Ebene (.shop-portal, schneidet
 * am Bildschirmrand ab) bzw. im Fenster selbst. Schließen: kurzes Zusammen-
 * klappen zur Linie. "Bewegung reduzieren": einfaches Einblenden. */
const SHOP_PORTAL_MS = 2300;
const SHOP_PORTAL_BLADE_FADE = 2250; // Lichtklingen oben/unten: langsam ausgeblendet bis hier
const SHOP_PORTAL_SHADOW_MS = 450; // Schlagschatten blendet nach dem Öffnen ein
const SHOP_PORTAL_LOAD_AT = 520;   // Ladeanimation startet hier
const SHOP_PORTAL_OPEN = [430, 800]; // Fenster öffnet sich (Start, Ende)
const SHOP_PORTAL_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const SHOP_PORTAL_SPARKS = 22;
const shopPortal = { layer: null, anims: [], timers: [] };

function stopShopPortal() {
  shopPortal.anims.forEach((anim) => anim.cancel());
  shopPortal.timers.forEach(clearTimeout);
  shopPortal.anims = [];
  shopPortal.timers = [];
  if (shopPortal.layer) shopPortal.layer.remove();
  shopPortal.layer = null;
  shopWindowEl.classList.remove('is-portal', 'is-collapsing');
}

// Website wartet hinter dem Portal: dunkle Ladefläche, noch ohne Logo
function prepareShopLoading() {
  shopLoadTimers.forEach(clearTimeout);
  webFrameEl.classList.remove('is-loading', 'is-revealed');
  shopWindowEl.classList.remove('is-loading');
  webFrameEl.classList.add('is-pending');
  webFrameEl.setAttribute('aria-busy', 'true');
  webViewportEl.inert = true;
  showWebPage(getShopStartPage());
}

function playShopPortal() {
  stopShopPortal();
  if (reduceMotion.matches || typeof Element.prototype.animate !== 'function') {
    playShopLoading();
    return;
  }
  prepareShopLoading();
  shopWindowEl.classList.add('is-portal'); // ohne Gleiten: das Portal übernimmt
  const win = shopWindowEl.getBoundingClientRect();
  const radius = parseFloat(getComputedStyle(shopWindowEl).borderTopLeftRadius) || 0;
  const cx = win.left + win.width / 2;
  const cy = win.top + win.height / 2;
  const [openAt, openEnd] = SHOP_PORTAL_OPEN;
  const total = SHOP_PORTAL_MS;
  const at = (ms) => ms / total;
  const run = (el, frames, options) => {
    const anim = el.animate(frames, { duration: total, fill: 'both', ...options });
    shopPortal.anims.push(anim);
    return anim;
  };
  const pos = (x, y, extra = '') => `translate(${x}px, ${y}px) ${extra}`;

  // Effekt-Ebene
  const layer = document.createElement('div');
  layer.className = 'shop-portal';
  layer.setAttribute('aria-hidden', 'true');
  const make = (cls, parent = layer) => {
    const el = document.createElement('i');
    el.className = cls;
    parent.appendChild(el);
    return el;
  };
  const orb = make('portal-orb');
  const flash = make('portal-flash');
  const line = make('portal-line');
  const blades = [make('portal-blade'), make('portal-blade')];
  const sparks = Array.from({ length: SHOP_PORTAL_SPARKS }, () => make('portal-spark'));
  document.body.appendChild(layer);
  shopPortal.layer = layer;

  // Fenster öffnet sich von der Linie aus (clip-path). Der Zuschnitt endet,
  // sobald das Fenster offen ist (er würde sonst auch den Schlagschatten
  // abschneiden) ...
  const closed = `inset(50% 0 50% 0 round ${radius}px)`;
  const open = `inset(0 0 0 0 round ${radius}px)`;
  run(shopWindowEl, [
    { clipPath: closed, offset: 0 },
    { clipPath: closed, offset: openAt / openEnd, easing: SHOP_PORTAL_EASE },
    { clipPath: open, offset: 1 },
  ], { duration: openEnd, fill: 'none' });

  // ... und der Schlagschatten blendet danach weich ein: vom selben Schatten
  // in durchsichtig zum echten Schatten (Wert aus dem CSS, endet ohne Sprung)
  const shadow = getComputedStyle(shopWindowEl).boxShadow;
  if (shadow && shadow !== 'none') {
    const clear = shadow.replace(/rgba?\(([^)]+)\)/g, (match, args) => {
      const [r, g, b] = args.split(',').map((part) => part.trim());
      return `rgba(${r}, ${g}, ${b}, 0)`;
    });
    run(shopWindowEl, [
      { boxShadow: clear, offset: 0 },
      { boxShadow: clear, offset: openEnd / (openEnd + SHOP_PORTAL_SHADOW_MS), easing: 'ease-out' },
      { boxShadow: shadow, offset: 1 },
    ], { duration: openEnd + SHOP_PORTAL_SHADOW_MS, fill: 'none' });
  }

  // 1) Orb: vom Knopf "Shop" zur Mitte, dann Lichtblitz
  const button = dockButtons.shop && dockButtons.shop.getBoundingClientRect();
  const hasButton = button && button.width > 0;
  const bx = hasButton ? button.left + button.width / 2 : cx;
  const by = hasButton ? button.top + button.height / 2 : cy;
  run(orb, [
    { transform: pos(bx, by, 'scale(0.3)'), opacity: 0, offset: 0, easing: 'cubic-bezier(0.5, 0, 0.75, 0)' },
    { opacity: 1, offset: at(40) },
    { transform: pos(cx, cy, 'scale(1.3)'), opacity: 1, offset: at(230) },
    { transform: pos(cx, cy, 'scale(4)'), opacity: 0, offset: at(400) },
    { transform: pos(cx, cy, 'scale(4)'), opacity: 0, offset: 1 },
  ]);
  run(flash, [
    { transform: pos(cx, cy, 'scale(0.1)'), opacity: 0, offset: 0 },
    { transform: pos(cx, cy, 'scale(0.1)'), opacity: 0, offset: at(200), easing: 'ease-out' },
    { transform: pos(cx, cy, 'scale(0.6)'), opacity: 0.9, offset: at(300) },
    { transform: pos(cx, cy, 'scale(1)'), opacity: 0, offset: at(700) },
    { transform: pos(cx, cy, 'scale(1)'), opacity: 0, offset: 1 },
  ]);
  flash.style.width = `${win.width}px`;

  // 2) Lichtlinie über die Fensterbreite
  Object.assign(line.style, { left: `${win.left}px`, top: `${cy}px`, width: `${win.width}px` });
  run(line, [
    { transform: 'scaleX(0)', opacity: 0, offset: 0 },
    { transform: 'scaleX(0.02)', opacity: 1, offset: at(200), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    { transform: 'scaleX(1)', opacity: 1, offset: at(openAt) },
    { transform: 'scaleX(1)', opacity: 0, offset: at(560) },
    { transform: 'scaleX(1)', opacity: 0, offset: 1 },
  ]);

  // 3) Lichtklingen: genau an den Kanten der Öffnung (gleicher Verlauf)
  blades.forEach((blade, index) => {
    const edge = index === 0 ? win.top : win.bottom;
    Object.assign(blade.style, { left: `${win.left}px`, width: `${win.width}px` });
    run(blade, [
      { transform: `translateY(${cy}px)`, opacity: 0, offset: 0 },
      { transform: `translateY(${cy}px)`, opacity: 1, offset: at(openAt), easing: SHOP_PORTAL_EASE },
      { transform: `translateY(${edge}px)`, opacity: 1, offset: at(openEnd), easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
      // langsam und weich ausblenden (statt schnell bei 1 s)
      { transform: `translateY(${edge}px)`, opacity: 0, offset: at(SHOP_PORTAL_BLADE_FADE) },
      { transform: `translateY(${edge}px)`, opacity: 0, offset: 1 },
    ]);
  });

  // Funken: sprühen aus der Linie nach oben/unten
  sparks.forEach((spark) => {
    const x = win.left + win.width * (0.08 + Math.random() * 0.84);
    const up = Math.random() < 0.5 ? -1 : 1;
    const dy = up * (60 + Math.random() * Math.min(220, win.height / 2 - 20));
    const dx = (Math.random() - 0.5) * 90;
    const start = openAt + Math.random() * 120;
    const end = Math.min(start + 380 + Math.random() * 300, total);
    if (Math.random() < 0.4) spark.classList.add('is-alt');
    run(spark, [
      { transform: pos(x, cy, 'scale(1)'), opacity: 0, offset: 0 },
      { transform: pos(x, cy, 'scale(1)'), opacity: 0, offset: at(start), easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
      { opacity: 1, offset: at(start + 30) },
      { transform: pos(x + dx, cy + dy, 'scale(0.3)'), opacity: 0, offset: at(end) },
      { transform: pos(x + dx, cy + dy, 'scale(0.3)'), opacity: 0, offset: 1 },
    ]);
  });

  // Rumble: Bildschirm (Spiel, Leisten, Fenster und Portal) bebt mit
  const rumble = buildShopRumble(openAt, total);
  [document.querySelector('.topbar'), document.querySelector('.layout'), dockEl, shopWindowEl, layer]
    .filter(Boolean)
    .forEach((el) => run(el, rumble, { fill: 'none' }));

  shopPortal.timers.push(
    setTimeout(playShopLoading, SHOP_PORTAL_LOAD_AT),
    setTimeout(stopShopPortal, total + 30), // Ende: Effekte weg, Fenster bleibt offen
  );
}

// Rumble-Verlauf (CSS "translate", unabhängig von transform-Animationen):
// leises Vibrieren, während sich die Energie zur Linie sammelt, dann ein
// kräftiger Stoß beim Aufreißen des Portals, der schnell ausklingt
const SHOP_RUMBLE_CHARGE = [220, 2];  // ab ms, Stärke in px (Aufladen bis zum Öffnen)
const SHOP_RUMBLE_HIT = [9, 420];     // Stärke in px, Ausklingen in ms
const SHOP_RUMBLE_STEP = 34;          // ms zwischen zwei Rüttel-Positionen
function buildShopRumble(openAt, total) {
  const frames = [{ translate: '0px 0px', offset: 0 }];
  const add = (ms, strength) => {
    const angle = Math.random() * Math.PI * 2;
    const x = (Math.cos(angle) * strength).toFixed(1);
    const y = (Math.sin(angle) * strength * 0.8).toFixed(1);
    frames.push({ translate: `${x}px ${y}px`, offset: ms / total });
  };
  const [chargeFrom, chargeStrength] = SHOP_RUMBLE_CHARGE;
  frames.push({ translate: '0px 0px', offset: chargeFrom / total });
  for (let ms = chargeFrom + SHOP_RUMBLE_STEP; ms < openAt; ms += SHOP_RUMBLE_STEP) {
    add(ms, chargeStrength * ((ms - chargeFrom) / (openAt - chargeFrom))); // schwillt an
  }
  const [hitStrength, hitLength] = SHOP_RUMBLE_HIT;
  add(openAt, hitStrength * 0.7);
  for (let ms = openAt + SHOP_RUMBLE_STEP; ms < openAt + hitLength; ms += SHOP_RUMBLE_STEP) {
    const t = (ms - openAt) / hitLength;
    add(ms, hitStrength * (1 - t) * (1 - t)); // klingt schnell aus
  }
  frames.push({ translate: '0px 0px', offset: Math.min(1, (openAt + hitLength) / total) });
  if (frames[frames.length - 1].offset < 1) frames.push({ translate: '0px 0px', offset: 1 });
  return frames;
}

// Schließen: Fenster klappt kurz zur Lichtlinie zusammen und blendet aus
function closeShopPortal() {
  stopShopPortal();
  shopLoadTimers.forEach(clearTimeout);
  if (reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  const radius = parseFloat(getComputedStyle(shopWindowEl).borderTopLeftRadius) || 0;
  shopWindowEl.classList.add('is-collapsing');
  const anim = shopWindowEl.animate([
    { clipPath: `inset(0 0 0 0 round ${radius}px)`, filter: 'brightness(1)' },
    { clipPath: `inset(49.6% 0 49.6% 0 round ${radius}px)`, filter: 'brightness(1.8)', offset: 0.8 },
    { clipPath: `inset(49.6% 50% 49.6% 50% round ${radius}px)`, filter: 'brightness(2)' },
  ], { duration: DOCK_WINDOW_MS - 20, easing: 'cubic-bezier(0.7, 0, 0.84, 0)', fill: 'forwards' });
  shopPortal.anims.push(anim);
  shopPortal.timers.push(setTimeout(() => {
    if (!shopWindowEl.classList.contains('is-open')) stopShopPortal();
  }, DOCK_WINDOW_MS + 20));
}

function finishShopLoading() {
  webFrameEl.classList.remove('is-loading');
  shopWindowEl.classList.remove('is-loading');
  webFrameEl.classList.add('is-revealed');
  webFrameEl.removeAttribute('aria-busy');
  webViewportEl.inert = false;
}

function initShopSite() {
  document.getElementById('browser-url-host').textContent = WEB_HOST;
  webViewportEl.addEventListener('click', (event) => {
    const link = event.target.closest('[data-web-link]');
    if (link) showWebPage(link.dataset.webLink);
  });
  webThemeToggleEl.addEventListener('click', () => {
    setWebTheme(webFrameEl.dataset.theme === 'light' ? 'dark' : 'light');
  });
  setWebTheme(loadWebTheme(), false);
  buildLoaderParticles();
  showWebPage(activeWebPage);
  // Kasten der Navigation nachsetzen, sobald die Links Größe bekommen (Fenster öffnet)
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => placeWebNavGlider(false)).observe(webNavLinksEl);
  }
}

/* ---------- Hinweise auf neue Inhalte ("!") ----------
 *
 * Ein kleines, sanft leuchtendes "!" markiert jeden neuen Inhalt einzeln –
 * an der Karte selbst und am Register, in dem er liegt.
 *
 * Funktionsweise (für alle künftigen Inhalte automatisch):
 *  - NEW_CONTENT_SOURCES liefert alle Inhalte, die gerade verfügbar sind:
 *    jeweils ein fester Schlüssel (z. B. "upgrade:cpu") und das Element.
 *    Neue Upgrades/Gadgets/Switch-Modelle sind damit sofort dabei; neue
 *    Inhaltsarten brauchen nur eine weitere Quelle.
 *  - Das Register eines Inhalts wird aus dem DOM bestimmt (das Panel, in dem
 *    das Element liegt). Register selbst sind neu, sobald sie erscheinen.
 *  - "Neu" = verfügbar und noch nicht bestätigt. Das wird jeden Spieltakt aus
 *    dem Zustand abgeleitet – mehrere gleichzeitige Freischaltungen gehen
 *    so nie verloren.
 *  - Bestätigt (state.seen, gespeichert) wird ein Hinweis NUR durch den
 *    Spieler am jeweiligen Element: Maus darüber (Hover), Antippen/Klick
 *    (Touch-Geräte ohne Hover) oder Tastaturfokus. Kein automatisches
 *    Verschwinden. Das "!" blendet dann weich aus – nur an diesem Element.
 *  - Das "!" am Register fasst zusätzlich die neuen Inhalte darin zusammen
 *    (solange man in einem anderen Register ist). Hover/Antippen am Register
 *    bestätigt diesen Sammelhinweis für die aktuellen Inhalte (gespeichert als
 *    "tab:<register>><inhalt>"); die Karten selbst behalten ihr "!". Erst ein
 *    später neu dazukommender Inhalt markiert das Register wieder.
 *  - state.seen === null (neues Spiel oder Spielstand von vor diesem System):
 *    alles, was beim ersten Durchlauf schon da ist, gilt als bestätigt – es
 *    leuchten nur Dinge auf, die ab jetzt neu dazukommen.
 */
const NEW_BADGE_FADE_MS = 350; // weiches Ausblenden nach der Bestätigung
const NEW_CONTENT_SOURCES = [
  () => UPGRADES.filter(isUpgradeVisible)
    .map((upgrade) => ({ key: `upgrade:${upgrade.id}`, el: upgradeElements[upgrade.id].card })),
  () => GADGETS.map((gadget) => ({ key: `gadget:${gadget.id}`, el: gadgetElements[gadget.id].card })),
  // Neuer Switch: "!" an seiner Kachel auf der Shop-Startseite
  () => (isNextSwitchOffered()
    ? [{ key: `offer:${getNextSwitchModel().id}`,
      el: (productTiles.home && productTiles.home[getNextSwitchModel().id] || { el: offerEl }).el, inset: true }]
    : []),
  // Kapitel 2: Rack und Rack-Switch, sobald sie kaufbar sind (einmal je Produkt)
  () => (isChapter2() && productTiles.home
    ? getRackProducts()
      .filter((item) => ['affordable', 'available'].includes(getRackProductStatus(item)) && isInShop(item, 'home') && productTiles.home[item.id])
      .map((item) => ({ key: `offer:${item.id}`, el: productTiles.home[item.id].el, inset: true }))
    : []),
];

const newContent = {
  badges: new Map(),   // Element -> sein "!"
  unseenPerTab: {},    // Register -> Schlüssel der unbestätigten Inhalte darin
};

// Alle gerade verfügbaren Inhalte (Register und Knöpfe zuerst)
function getAvailableContent() {
  const tabs = shopTabEls
    .filter((tab) => !tab.hidden)
    // Gadgets: das "!" am Register verschwindet erst beim Öffnen (nicht schon beim Darüberfahren)
    .map((tab) => ({ key: `tab:${tab.dataset.tab}`, el: tab, isTab: true, openOnly: tab.dataset.tab === 'gadgets' }));
  // Knöpfe der Knopfleiste: "!" bis zum Öffnen ihres Fensters. Der Shop behält
  // den Schlüssel seines früheren Registers ("tab:shop") – schon Gesehenes bleibt gesehen.
  const docks = Object.entries(dockButtons)
    .filter(([, button]) => !button.hidden)
    // Aufträge: eigener Schlüssel seit dem Auftragsbrett – der Knopf war vorher
    // immer da (leeres Fenster) und gilt in älteren Spielständen schon als gesehen
    .map(([name, button]) => ({
      key: name === 'shop' ? 'tab:shop' : name === 'orders' ? 'dock:orderBoard' : `dock:${name}`,
      el: button, isDock: true, dock: name,
    }));
  return tabs.concat(docks, ...NEW_CONTENT_SOURCES.map((source) => source()));
}

// Register (data-tab), in dem ein Element liegt
function getContentTab(el) {
  const panel = el.closest('.shop-panel');
  const tab = panel && shopTabEls.find((button) => button.getAttribute('aria-controls') === panel.id);
  return tab ? tab.dataset.tab : null;
}

// Fenster der Knopfleiste, in dem ein Element liegt ('upgrades', 'shop', …)
function getContentDock(el) {
  if (el.closest('#upgrades-window')) return 'upgrades';
  const win = el.closest('.dock-window');
  return win ? win.id.replace(/-window$/, '') : null;
}

function isContentNew(key) {
  return state.seen !== null && state.seen[key] !== true;
}

// Hinweis bestätigen: gespeichert, das "!" dieses Elements blendet weich aus
function markContentSeen(key) {
  if (!isContentNew(key)) return;
  state.seen[key] = true;
  newContent.badges.forEach((badge, el) => {
    if (el.dataset.newKey === key) hideNewBadge(el, badge, true);
  });
  saveGame(); // sofort, damit es nach dem Neuladen nicht wieder erscheint
}

// "!" an einem Element (wird beim ersten Bedarf angelegt)
function getNewBadge(el, item) {
  let badge = newContent.badges.get(el);
  if (!badge) {
    badge = document.createElement('span');
    badge.className = item.isTab ? 'new-badge is-tab'
      : item.isDock ? 'new-badge is-dock'
        : `new-badge${item.inset ? ' is-inset' : ''}`;
    badge.textContent = '!';
    badge.title = 'Neu';
    badge.setAttribute('aria-hidden', 'true');
    badge.hidden = true;
    el.appendChild(badge);
    newContent.badges.set(el, badge);
    // Bestätigen: Hover (Maus/Stift), Antippen/Klick (Touch) oder Tastaturfokus –
    // jeweils nur für dieses Element
    const confirm = (event) => {
      const key = el.dataset.newKey;
      if (!key || state.seen === null) return;
      // Knöpfe: bestätigt wird erst beim Öffnen ihres Fensters (updateNewContent)
      if (item.isDock) return;
      if (item.openOnly && event.type !== 'click' && event.type !== 'open') return;
      if (item.isTab) {
        // Register: auch den Sammelhinweis für die Inhalte darin bestätigen
        const pending = (newContent.unseenPerTab[el.dataset.tab] || [])
          .filter((itemKey) => isContentNew(`${key}>${itemKey}`));
        if (!isContentNew(key) && pending.length === 0) return;
        pending.forEach((itemKey) => { state.seen[`${key}>${itemKey}`] = true; });
        state.seen[key] = true;
        hideNewBadge(el, newContent.badges.get(el), true);
        saveGame();
      } else {
        markContentSeen(key);
      }
    };
    el.addEventListener('pointerenter', confirm);
    el.addEventListener('pointerdown', confirm);
    el.addEventListener('click', confirm);
    el.addEventListener('focusin', confirm);
    el.confirmNew = confirm; // Register per Pfeiltaste geöffnet (setShopTab)
  }
  return badge;
}

// "!" ausblenden – weich (nach Bestätigung) oder sofort (Inhalt nicht mehr da)
function hideNewBadge(el, badge, fade) {
  el.classList.remove('has-new');
  if (badge.hidden || badge.dataset.leaving) return;
  if (!fade || reduceMotion.matches) {
    badge.hidden = true;
    return;
  }
  badge.dataset.leaving = 'true';
  const animation = badge.animate(
    [{ opacity: 1, scale: '1' }, { opacity: 0, scale: '0.5' }],
    { duration: NEW_BADGE_FADE_MS, easing: 'ease-out', fill: 'forwards' }
  );
  badge.fadeAnimation = animation;
  animation.finished.then(() => {
    if (!badge.dataset.leaving) return; // inzwischen wieder gezeigt
    delete badge.dataset.leaving;
    badge.hidden = true;
    animation.cancel();
  }, () => {});
}

function setNewBadge(el, item, show) {
  if (!show && !newContent.badges.has(el)) return; // nie markiert: nichts anlegen
  const badge = getNewBadge(el, item);
  el.dataset.newKey = item.key;
  if (show) {
    if (badge.dataset.leaving) {
      // während des Ausblendens wieder nötig (z. B. Register mit weiterem Neuen)
      delete badge.dataset.leaving;
      if (badge.fadeAnimation) badge.fadeAnimation.cancel();
    }
    if (badge.hidden) badge.hidden = false;
    el.classList.add('has-new');
  } else {
    hideNewBadge(el, badge, true);
  }
}

// Im Spieltakt: neue Inhalte erkennen und ihre Hinweise zeigen
function updateNewContent() {
  const items = getAvailableContent();

  if (state.seen === null) {
    // Ausgangsstand: alles Vorhandene gilt als bestätigt
    state.seen = {};
    items.forEach((item) => { state.seen[item.key] = true; });
  }

  const unseenPerTab = {};
  const unseenPerDock = {}; // Fenster der Knopfleiste -> unbestätigte Inhalte (auch Register)
  items.forEach((item) => {
    if (item.isDock || !isContentNew(item.key)) return;
    const dock = getContentDock(item.el);
    if (dock) (unseenPerDock[dock] = unseenPerDock[dock] || []).push(item.key);
    if (item.isTab) return;
    const tab = getContentTab(item.el);
    if (tab) (unseenPerTab[tab] = unseenPerTab[tab] || []).push(item.key);
  });
  newContent.unseenPerTab = unseenPerTab;

  const updated = new Set();
  items.forEach((item) => {
    updated.add(item.el);
    if (item.isDock) {
      // Knopf: selbst neu oder Neues im Fenster. Ist das Fenster offen, gilt das
      // als gesehen (die Inhalte selbst behalten ihr eigenes "!").
      const pending = (unseenPerDock[item.dock] || []).filter((key) => isContentNew(`${item.key}>${key}`));
      const unseen = isContentNew(item.key) || pending.length > 0;
      if (unseen && isDockOpen(item.dock)) {
        pending.forEach((key) => { state.seen[`${item.key}>${key}`] = true; });
        state.seen[item.key] = true;
        saveGame();
      }
      setNewBadge(item.el, item, unseen && !isDockOpen(item.dock));
    } else if (item.isTab) {
      const tab = item.el.dataset.tab;
      // Register: selbst neu, oder enthält Neues (solange man nicht dort ist)
      const pending = (unseenPerTab[tab] || []).some((key) => isContentNew(`${item.key}>${key}`));
      const show = isContentNew(item.key) || (tab !== activeShopTab && pending);
      setNewBadge(item.el, item, show);
    } else {
      setNewBadge(item.el, item, isContentNew(item.key));
    }
  });
  // Nicht mehr verfügbare Inhalte (z. B. gekaufter Switch): Hinweis sofort aus
  newContent.badges.forEach((badge, el) => {
    if (!updated.has(el)) hideNewBadge(el, badge, false);
  });
}
/* ---------- Klickkombi (Gadget) ----------
 * Jeder Klick innerhalb von COMBO_TIMEOUT nach dem vorherigen verlängert die
 * Kombi. Alle COMBO_CLICKS_PER_STEP Klicks steigt der Multiplikator um
 * COMBO_STEP, höchstens bis COMBO_MAX. Wird das Zeitfenster überschritten,
 * verfällt die Kombi. Nur clickSwitch() ruft registerComboClick() auf –
 * automatische Produktion kann die Kombi also weder auslösen noch halten.
 */
const COMBO_CLICKS_PER_STEP = 5;
const COMBO_STEP = 0.25;     // 1x -> 1,25x -> 1,5x -> 1,75x -> 2x
const COMBO_MAX = 2;
const COMBO_TIMEOUT = 700;   // ms: längere Pause zwischen zwei Klicks beendet die Kombi
const COMBO_MAX_CLICKS = ((COMBO_MAX - 1) / COMBO_STEP) * COMBO_CLICKS_PER_STEP;

const comboEl = document.getElementById('combo');
const comboMultEl = document.getElementById('combo-mult');
const comboFillEl = document.getElementById('combo-fill');

const combo = {
  clicks: 0,       // Klicks in der laufenden Kombi
  lastClick: -Infinity,
  breakTimer: null,
  hideTimer: null,
  levelUp: false,  // neue Stufe seit der letzten Anzeige (für die Animation)
};

function getComboMultiplier(clicks = combo.clicks) {
  const steps = Math.floor(clicks / COMBO_CLICKS_PER_STEP);
  return Math.min(COMBO_MAX, 1 + steps * COMBO_STEP);
}

// Registriert einen Klick und gibt den Multiplikator für genau diesen Klick zurück
function registerComboClick(now) {
  if (!isComboOn()) return 1;

  if (now - combo.lastClick > COMBO_TIMEOUT) combo.clicks = 0; // Sicherheitsnetz
  const before = getComboMultiplier();
  combo.clicks = Math.min(COMBO_MAX_CLICKS, combo.clicks + 1);
  combo.lastClick = now;

  // Ein einziger Timer prüft den Verfall – er wird nicht bei jedem Klick neu erzeugt
  if (!combo.breakTimer) combo.breakTimer = setTimeout(checkComboTimeout, COMBO_TIMEOUT);

  const multiplier = getComboMultiplier();
  if (multiplier > before) combo.levelUp = true;
  return multiplier; // die Leiste wird gesammelt im nächsten Frame gezeichnet
}

// Prüft, ob seit dem letzten Klick das Zeitfenster abgelaufen ist
function checkComboTimeout() {
  combo.breakTimer = null;
  const remaining = combo.lastClick + COMBO_TIMEOUT - performance.now();
  if (remaining > 0) {
    combo.breakTimer = setTimeout(checkComboTimeout, remaining + 1);
  } else {
    breakCombo();
  }
}

// Kombi-Leiste im Klick-Frame aktualisieren (nur mit Gadget und laufender Kombi)
function renderComboIfActive() {
  renderActivity();
  if (!isComboOn() || combo.clicks === 0) return;
  renderCombo(combo.levelUp);
  combo.levelUp = false;
}

// Kombi verfällt: Leiste läuft sichtbar leer, blendet aus und verschwindet
function breakCombo() {
  combo.clicks = 0;
  combo.lastClick = -Infinity;
  combo.levelUp = false;
  clearTimeout(combo.breakTimer);
  combo.breakTimer = null;
  if (comboEl.hidden) return;

  comboEl.classList.add('is-draining');
  comboFillEl.style.width = '0%';
  clearTimeout(combo.hideTimer);
  combo.hideTimer = setTimeout(() => {
    comboEl.classList.add('is-fading');
    combo.hideTimer = setTimeout(() => {
      comboEl.hidden = true;
      comboEl.classList.remove('is-draining', 'is-fading', 'is-max');
      document.body.classList.remove('combo-active');
    }, 350);
  }, 450);
}

const COMBO_FORMAT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

function renderCombo(levelUp) {
  clearTimeout(combo.hideTimer);
  comboEl.hidden = false;
  comboEl.classList.remove('is-draining', 'is-fading');
  document.body.classList.add('combo-active');

  const multiplier = getComboMultiplier();
  const isMax = multiplier >= COMBO_MAX;
  // Fortschritt zur nächsten Stufe (bei Maximum: voll)
  const progress = isMax ? 1 : (combo.clicks % COMBO_CLICKS_PER_STEP) / COMBO_CLICKS_PER_STEP;

  comboMultEl.textContent = `${COMBO_FORMAT.format(multiplier)}x`;
  comboFillEl.style.width = `${(progress * 100).toFixed(0)}%`;
  comboEl.classList.toggle('is-max', isMax);

  // Neue Stufe: kurzes, dezentes Aufleuchten
  if (levelUp && !reduceMotion.matches) {
    comboMultEl.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.35)', filter: 'brightness(1.6)', offset: 0.35 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'ease-out' }
    );
    comboEl.querySelector('.combo-track').animate(
      [
        { boxShadow: '0 0 0 0 rgba(167, 139, 250, 0)' },
        { boxShadow: '0 0 14px 2px rgba(167, 139, 250, 0.8)', offset: 0.3 },
        { boxShadow: '0 0 0 0 rgba(167, 139, 250, 0)' },
      ],
      { duration: 520, easing: 'ease-out' }
    );
  }
}

/* ---------- Aktivitätsleiste (Kapitel 2) ----------
 * Klicks auf den Rack-Switch füllen die Leiste (registerActivityClick). Je
 * voller, desto mehr produziert das GANZE Rack (getActivityMultiplier, siehe
 * ACTIVITY_BASE / ACTIVITY_COMBO oben). Kurz nach dem letzten Klick beginnt sie
 * zu sinken. Der Stand gilt fürs Rack, nicht für einen Switch: Er bleibt beim
 * Wechseln erhalten, sinkt in der Garagenansicht weiter und wird nicht
 * gespeichert. Ersetzt in Kapitel 2 die Leiste der Klickkombi; das Gadget
 * verstärkt stattdessen diese hier. Aufträge rechnen mit getBitsPerSecond(),
 * also ohne Aktivität.
 */
const activityEl = document.getElementById('activity');
const activityMultEl = document.getElementById('activity-mult');
const activityFillEl = document.getElementById('activity-fill');
const activityLabelEl = document.getElementById('activity-label');
const activityNoteEl = document.getElementById('activity-note');
const activityMonitorEl = document.getElementById('garage-monitor-activity');
const activity = { level: 0, lastClick: 0, at: 0, shown: {} };

// Klickkombi wirkt nur bis zum V3, danach übernimmt die Aktivitätsleiste
const isComboOn = () => hasGadget('clickCombo') && !isChapter2();
const isActivityOn = () => isChapter2() && !isSwitchGone();
const getActivityConfig = () => (hasGadget('clickCombo') ? ACTIVITY_COMBO : ACTIVITY_BASE);

function getActivityMultiplier(level = activity.level) {
  return isActivityOn() ? 1 + level * (getActivityConfig().max - 1) : 1;
}

function registerActivityClick(now = Date.now()) {
  if (!isActivityOn()) return;
  advanceActivity(now);
  activity.level = Math.min(1, activity.level + getActivityConfig().gain);
  activity.lastClick = now;
}

// Stand bis "now" fortschreiben. Gibt den mittleren Stand seit dem letzten
// Spieltakt zurück, damit die Produktion auch nach langen Takten stimmt
// (z. B. im Hintergrund-Tab).
function advanceActivity(now = Date.now()) {
  const { holdMs, drainMs } = getActivityConfig();
  if (!isActivityOn()) {
    activity.level = 0;
    activity.at = now;
    return 0;
  }
  const from = activity.at || now;
  const span = Math.max(0, now - from);
  activity.at = now;
  const before = activity.level;
  if (span === 0 || before === 0) return before;
  const draining = Math.min(span, Math.max(0, now - Math.max(from, activity.lastClick + holdMs)));
  const untilEmpty = Math.min(draining, before * drainMs);
  activity.level = Math.max(0, before - draining / drainMs);
  return (before * (span - draining) + ((before + activity.level) / 2) * untilEmpty) / span;
}

// Leiste unter dem Switch und Balken auf dem Monitor; nur bei Änderung schreiben
function renderActivity() {
  const shown = activity.shown;
  const visible = isActivityOn() && hasFirstPort();
  if (shown.visible !== visible) {
    shown.visible = visible;
    activityEl.hidden = !visible;
    document.body.classList.toggle('activity-on', visible);
  }
  if (!visible) return;
  const width = `${(activity.level * 100).toFixed(1)}%`;
  if (shown.width !== width) {
    shown.width = width;
    activityFillEl.style.width = width;
    activityMonitorEl.style.strokeDasharray = `${(activity.level * 100).toFixed(1)} 200`;
    activityEl.setAttribute('aria-valuenow', String(Math.round(activity.level * 100)));
  }
  const mult = `×${getActivityMultiplier().toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (shown.mult !== mult) activityMultEl.textContent = shown.mult = mult;
  const label = hasGadget('clickCombo') ? 'Aktivität · Kombi' : 'Aktivität';
  if (shown.label !== label) activityLabelEl.textContent = shown.label = label;
  const isMax = activity.level > 0.97;
  if (shown.isMax !== isMax) {
    shown.isMax = isMax;
    activityEl.classList.toggle('is-max', isMax);
  }
  const note = isMax ? 'Volle Leistung – ab und zu ein Klick reicht' : activity.level > 0.02 ? 'Das ganze Rack produziert mehr' : 'Klicke, um das ganze Rack anzutreiben';
  if (shown.note !== note) activityNoteEl.textContent = shown.note = note;
}

/* ---------- Klick-Feedback: schwebende Zahlen ----------
 * Rein optisch – die Bits sind beim Aufruf längst verbucht (registerClick).
 * JEDER Klick bekommt seine eigene Zahl mit seinem eigenen Betrag – es wird
 * nichts zusammengerechnet oder ausgelassen, und es gibt keine feste
 * Obergrenze.
 *  - Die Zahl entsteht genau dort, wo geklickt bzw. getippt wurde (kein
 *    Raster, keine festen Plätze) und steigt von dort nach oben auf.
 *    Schnelle Klicks an derselben Stelle dürfen sich ruhig überlappen.
 *  - Aufsteigen und Ausblenden per WAAPI auf transform/opacity – flüssig,
 *    kein Layout, auch Hunderte Zahlen bleiben performant.
 *  - Farbe: weiß; bei aktiver Klickkombi golden, bei hohen Klick-
 *    Multiplikatoren (Kombi × Klick-Boost) leuchtet das Gold stärker.
 */
const CLICK_TEXT_LIFETIME = 1100; // ms, bis eine Zahl ganz ausgeblendet ist
const CLICK_TEXT_RISE = 64;       // px, so weit steigt eine Zahl vom Klickpunkt auf
const CLICK_TEXT_MAX = 50;        // höchstens so viele Zahlen gleichzeitig (älteste weichen)
const liveClickNumbers = [];       // sichtbare Zahlen, älteste zuerst ({ el, animation })

// Stil der Zahl aus dem aktuellen Klick-Zustand (Kombi und Klick-Boosts)
function getClickTextTone() {
  const comboMultiplier = isComboOn() ? getComboMultiplier() : 1;
  if (comboMultiplier <= 1) return { tone: 'plain', glow: 0 };
  const total = comboMultiplier * getBoostMultiplier(Date.now(), 'click');
  // Leuchtstufe 1 … 3: Kombi aktiv / Kombi-Maximum / zusätzlich Klick-Boost (≥ 5x)
  const glow = total >= 5 ? 3 : total >= COMBO_MAX ? 2 : 1;
  return { tone: 'gold', glow };
}

function formatClickTextAmount(amount) {
  const si = splitSI(amount);
  return `+${si.text}${si.prefix}`;
}

function showClickNumber(x, y, amount, now = performance.now(), tone = getClickTextTone(), age = 0) {
  const el = document.createElement('span');
  el.className = 'click-number';
  el.textContent = formatClickTextAmount(amount);
  el.style.left = `${x}px`; // genau der Klickpunkt
  el.style.top = `${y}px`;
  applyClickTextTone(el, tone);
  effectsEl.appendChild(el);

  const rise = reduceMotion.matches ? 0 : CLICK_TEXT_RISE;
  const remove = () => el.remove();
  const animation = el.animate(
    [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.82)' },
      { opacity: 1, transform: `translate(-50%, calc(-50% - ${rise * 0.12}px)) scale(1)`, offset: 0.1 },
      { opacity: 1, transform: `translate(-50%, calc(-50% - ${rise * 0.6}px)) scale(1)`, offset: 0.6 },
      { opacity: 0, transform: `translate(-50%, calc(-50% - ${rise}px)) scale(0.96)` },
    ],
    { duration: CLICK_TEXT_LIFETIME, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)', fill: 'forwards' }
  );
  if (age > 0) animation.currentTime = age; // ab dem echten Klick-Zeitpunkt
  const entry = { el, animation };
  liveClickNumbers.push(entry);
  const done = () => {
    remove();
    const i = liveClickNumbers.indexOf(entry);
    if (i !== -1) liveClickNumbers.splice(i, 1);
  };
  animation.finished.then(done, done);
  // Obergrenze: die älteste Zahl verschwindet sofort
  while (liveClickNumbers.length > CLICK_TEXT_MAX) {
    const oldest = liveClickNumbers.shift();
    oldest.animation.cancel();
    oldest.el.remove();
  }
}
function applyClickTextTone(el, tone) {
  el.classList.toggle('is-gold', tone.tone === 'gold');
  if (tone.glow > 0) el.dataset.glow = String(tone.glow);
  else delete el.dataset.glow;
}

/* ---------- Klick-Effekte (Cosmetics) ----------
 * Aufbau in drei getrennten Teilen:
 *  1. Daten: CLICK_EFFECTS (oben bei den Einstellungen) – welche Designs es
 *     gibt, aus welchen Ebenen sie bestehen, Farben, Größe, Dauer.
 *  2. Zeichnen: createClickEffect() baut einen Effekt aus den Bausteinen in
 *     CLICK_FX_LAYERS an beliebiger Stelle in einem beliebigen Container und
 *     gibt Element + Animationen zurück. Kennt weder Klicks noch Bits.
 *  3. Verwendung:
 *     - Spiel: playClickEffect() – einziger Aufruf aus der Klick-Rückmeldung
 *       (showClickEffect), zeichnet den aktiven Effekt auf den Switch.
 *     - Vorschau: Register "Cosmetics" (unten) zeichnet in eigene Container
 *       (Vorschaufenster, Kärtchen) und löst nie einen Spielklick aus.
 *
 * Neuer Effekt: Eintrag in CLICK_EFFECTS mit name, description, color,
 * accent, size (px), duration (ms) und layers – fertig, er erscheint
 * automatisch im Register. Neuer Baustein: Funktion in CLICK_FX_LAYERS
 * (fx, layer, ctx) => [Animationen]. Für ganz besondere Effekte darf ein
 * Eintrag statt layers eine eigene render(host, x, y, effect, context)
 * mitbringen, die { el, animations } zurückgibt.
 * Kurzform (ältere Einträge): shape ('circle' | 'square' | 'hexagon' |
 * 'diamond') und particles (Anzahl Funken) statt layers.
 *
 * Freischalten/Wählen: unlockClickEffect(id), setClickEffect(id); die Wahl
 * wird gespeichert (state.cosmetics). Unbekannte oder nicht freigeschaltete
 * Effekte und Fehler beim Zeichnen fallen auf den Standard zurück.
 */
// DEFAULT_CLICK_EFFECT und CLICK_EFFECTS (die Effekt-Liste) stehen oben bei den Einstellungen

// Auf dem Switch bekommt jeder Klick seinen eigenen Effekt – bei sehr schnellem
// Klicken (Autoklicker) gebündelt: höchstens CLICK_VISUALS_PER_FRAME pro Bild und
// CLICK_EFFECT_LIVE_MAX gleichzeitig. Das Vorschaufenster drosselt eigens (MIN_GAP).
const CLICK_EFFECT_MIN_GAP = 55; // ms: Vorschaufenster – höchstens so oft ein neuer Effekt
const CLICK_EFFECT_LIVE_MAX = 15; // Switch: höchstens so viele Effekte gleichzeitig (älteste weichen)
const CLICK_EFFECT_ANIM_MAX = 160; // … und höchstens so viele Animationen darin (teilchenreiche Designs: weniger Effekte)
const liveClickEffects = [];      // sichtbare Effekte auf dem Switch, älteste zuerst
let liveClickEffectAnims = 0;     // Summe ihrer Animationen
const FX_SVG_NS = 'http://www.w3.org/2000/svg';
const FX_EASE = 'cubic-bezier(0.16, 0.84, 0.3, 1)';

function isClickEffectAvailable(id) {
  const effect = typeof id === 'string' && Object.prototype.hasOwnProperty.call(CLICK_EFFECTS, id) ? CLICK_EFFECTS[id] : null;
  if (!effect) return false;
  return effect.free === true || state.cosmetics.unlocked.includes(id);
}

function getActiveClickEffectId() {
  const id = state.cosmetics.clickEffect;
  return isClickEffectAvailable(id) ? id : DEFAULT_CLICK_EFFECT;
}

function getActiveClickEffect() {
  return CLICK_EFFECTS[getActiveClickEffectId()];
}

// Für künftige Cosmetics (Shop, Belohnungen …)
function unlockClickEffect(id) {
  if (!Object.prototype.hasOwnProperty.call(CLICK_EFFECTS, id)) return false;
  if (!state.cosmetics.unlocked.includes(id)) state.cosmetics.unlocked.push(id);
  saveGame();
  return true;
}

function setClickEffect(id) {
  if (!isClickEffectAvailable(id)) return false;
  state.cosmetics.clickEffect = id;
  saveGame();
  return true;
}

/* --- Bausteine (Ebenen) --- */

function fxRgba(hex, alpha) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!match) return hex;
  const n = parseInt(match[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function addFxPart(fx, className, styles) {
  const el = document.createElement('span');
  el.className = `fxl ${className}`;
  if (styles) Object.assign(el.style, styles);
  fx.appendChild(el);
  return el;
}

function addFxSvg(fx, markup, color) {
  const svg = document.createElementNS(FX_SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-50 -50 100 100');
  svg.setAttribute('class', 'fxl fxl-svg');
  svg.innerHTML = markup;
  if (color) svg.style.filter = `drop-shadow(0 0 3px ${color})`;
  fx.appendChild(svg);
  return svg;
}

function fxTiming(ctx, layer, factor = 1, easing = FX_EASE) {
  return { duration: ctx.duration * factor, delay: layer.delay || 0, easing, fill: 'both' };
}

// Position auf einem Kreis um die Mitte (für Teilchen)
function fxAt(angle, distance, extra = '') {
  const dx = (Math.cos(angle) * distance).toFixed(1);
  const dy = (Math.sin(angle) * distance).toFixed(1);
  return `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))${extra}`;
}

const CLICK_FX_LAYERS = {
  // Weicher Lichtschein ohne Kante
  glow(fx, layer, ctx) {
    const color = layer.color || ctx.color;
    const el = addFxPart(fx, 'fxl-round click-fx-glow', {
      background: `radial-gradient(circle closest-side, ${fxRgba(ctx.accent, 0.85)} 0%, ${fxRgba(color, 0.42)} 38%, ${fxRgba(color, 0)} 100%)`,
    });
    const peak = Math.min(1, (layer.opacity || 0.75) * ctx.strength);
    const s = layer.scale || 1;
    const frames = ctx.reduced
      ? [{ opacity: peak * 0.7 }, { opacity: 0 }]
      : [{ opacity: peak, scale: `${0.25 * s}` }, { opacity: peak * 0.45, scale: `${0.75 * s}`, offset: 0.35 }, { opacity: 0, scale: `${s}` }];
    return [el.animate(frames, fxTiming(ctx, layer, 0.85))];
  },

  // Feiner Ring mit weichem Innen- und Außenrand (kein Rahmen)
  ring(fx, layer, ctx) {
    const color = layer.color || ctx.color;
    const accent = layer.accent || ctx.accent;
    const w = layer.width || 0.08;
    const at = (f) => `${Math.max(0, 100 - w * f * 100).toFixed(1)}%`;
    const el = addFxPart(fx, 'fxl-round click-fx-ring', {
      background: `radial-gradient(circle closest-side, ${fxRgba(color, 0)} ${at(2.2)}, ${fxRgba(color, 0.75)} ${at(1.1)}, ${fxRgba(accent, 0.95)} ${at(0.7)}, ${fxRgba(color, 0.6)} ${at(0.35)}, ${fxRgba(color, 0)} 100%)`,
      filter: `drop-shadow(0 0 4px ${fxRgba(color, 0.7)})`,
    });
    const s = layer.scale || 1;
    const peak = layer.opacity || 0.9;
    return [el.animate(
      [{ opacity: 0, scale: `${0.3 * s}` }, { opacity: peak, scale: `${0.45 * s}`, offset: 0.12 }, { opacity: 0, scale: `${s}` }],
      fxTiming(ctx, layer)
    )];
  },

  // Kurzer, greller Kern
  flash(fx, layer, ctx) {
    const el = addFxPart(fx, 'fxl-round', {
      background: `radial-gradient(circle closest-side, #ffffff 0%, ${fxRgba(ctx.accent, 0.9)} 30%, ${fxRgba(ctx.color, 0)} 100%)`,
    });
    const s = layer.scale || 0.6;
    return [el.animate(
      [{ opacity: 1, scale: `${s * 0.3}` }, { opacity: 0.9, scale: `${s}`, offset: 0.3 }, { opacity: 0, scale: `${s * 1.15}` }],
      fxTiming(ctx, layer, 0.4, 'ease-out')
    )];
  },

  // Funken, die nach außen fliegen
  sparks(fx, layer, ctx) {
    const count = ctx.count(layer.count || 8);
    const color = layer.color || ctx.accent;
    const size = Math.max(2, (layer.size || 4) * ctx.scale);
    const reach = (layer.distance || 0.45) * ctx.size;
    const animations = [];
    for (let i = 0; i < count; i++) {
      const el = addFxPart(fx, 'fxl-dot click-fx-spark', {
        width: `${size}px`, height: `${size}px`, background: color, boxShadow: `0 0 ${size * 1.5}px ${ctx.color}`,
      });
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const distance = reach * (0.75 + Math.random() * 0.4);
      animations.push(el.animate(
        [{ opacity: 1, transform: fxAt(angle, 0, ' scale(1)') }, { opacity: 0, transform: fxAt(angle, distance, ' scale(0.3)') }],
        fxTiming(ctx, layer, 0.9, 'cubic-bezier(0.2, 0.7, 0.3, 1)')
      ));
    }
    return animations;
  },

  // Gezackte, flackernde Blitze (bei jedem Klick neu geformt)
  bolts(fx, layer, ctx) {
    const count = ctx.count(layer.count || 6);
    let markup = '';
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const points = [];
      for (let k = 0; k <= 5; k++) {
        const r = 7 + (41 * k / 5) * (0.8 + Math.random() * 0.25);
        const off = k === 0 ? 0 : (Math.random() - 0.5) * 10;
        points.push(`${(Math.cos(angle) * r - Math.sin(angle) * off).toFixed(1)},${(Math.sin(angle) * r + Math.cos(angle) * off).toFixed(1)}`);
      }
      const d = points.join(' ');
      markup += `<polyline points="${d}" fill="none" stroke="${ctx.color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`
        + `<polyline points="${d}" fill="none" stroke="${ctx.accent}" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    const svg = addFxSvg(fx, markup, ctx.color);
    return [svg.animate(
      [
        { opacity: 0, scale: '0.55' },
        { opacity: 1, scale: '0.85', offset: 0.08 },
        { opacity: 0.25, offset: 0.2 },
        { opacity: 1, scale: '0.95', offset: 0.32 },
        { opacity: 0.5, offset: 0.55 },
        { opacity: 0, scale: '1.05' },
      ],
      fxTiming(ctx, layer, 1, 'linear')
    )];
  },

  // Wirbelnde Plasmawelle (rotierender Farbverlauf als Ring)
  plasma(fx, layer, ctx) {
    const c = layer.color || ctx.color;
    const a = ctx.accent;
    const el = addFxPart(fx, 'fxl-round fxl-mask-ring', {
      background: `conic-gradient(from 0deg, ${fxRgba(c, 0)}, ${c} 12%, ${a} 20%, ${fxRgba(c, 0)} 33%, ${c} 45%, ${a} 55%, ${fxRgba(c, 0)} 68%, ${c} 80%, ${a} 88%, ${fxRgba(c, 0)})`,
    });
    return [el.animate(
      [{ opacity: 0, scale: '0.35', rotate: '0deg' }, { opacity: 0.95, scale: '0.6', rotate: '70deg', offset: 0.18 }, { opacity: 0, scale: '1', rotate: '220deg' }],
      fxTiming(ctx, layer, 1, 'cubic-bezier(0.25, 0.7, 0.35, 1)')
    )];
  },

  // Quadratische Pixel, die stufenweise nach außen springen
  pixels(fx, layer, ctx) {
    const count = ctx.count(layer.count || 12);
    const s = layer.scale || 1;
    const px = Math.max(2, Math.round(ctx.size * (s < 1 ? 0.045 : 0.055)));
    const animations = [];
    for (let i = 0; i < count; i++) {
      const color = layer.color || (i % 2 ? ctx.accent : ctx.color);
      const el = addFxPart(fx, 'fxl-dot fxl-pixel', {
        width: `${px}px`, height: `${px}px`, background: color, boxShadow: `0 0 ${px}px ${ctx.color}`,
      });
      const angle = (Math.PI * 2 * i) / count;
      const r0 = ctx.size * 0.1 * s;
      const r1 = ctx.size * 0.48 * s;
      animations.push(el.animate(
        [{ opacity: 1, transform: fxAt(angle, r0) }, { opacity: 1, transform: fxAt(angle, (r0 + r1) / 2), offset: 0.5 }, { opacity: 0, transform: fxAt(angle, r1) }],
        fxTiming(ctx, layer, 1, 'steps(6, end)')
      ));
    }
    return animations;
  },

  // Zielklammern, die sich drehend schließen
  brackets(fx, layer, ctx) {
    const color = layer.color || ctx.color;
    const box = addFxPart(fx, 'fxl-brackets', { color, filter: `drop-shadow(0 0 3px ${color})` });
    box.innerHTML = '<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i>';
    return [box.animate(
      [
        { opacity: 0, transform: 'scale(1.7) rotate(45deg)' },
        { opacity: 1, transform: 'scale(0.62) rotate(0deg)', offset: 0.32 },
        { opacity: 1, transform: 'scale(0.7) rotate(0deg)', offset: 0.7 },
        { opacity: 0, transform: 'scale(0.9) rotate(0deg)' },
      ],
      fxTiming(ctx, layer, 1, 'cubic-bezier(0.2, 0.8, 0.3, 1)')
    )];
  },

  // Scanstrahl, der die Stelle einmal abtastet
  scanline(fx, layer, ctx) {
    const el = addFxPart(fx, 'fxl-scanline', {
      background: `linear-gradient(90deg, ${fxRgba(ctx.color, 0)}, ${ctx.accent}, ${fxRgba(ctx.color, 0)})`,
      boxShadow: `0 0 8px ${ctx.color}`,
    });
    const h = ctx.size * 0.28;
    return [el.animate(
      [
        { opacity: 0, transform: `translateY(${-h}px)` },
        { opacity: 1, transform: `translateY(${-h}px)`, offset: 0.25 },
        { opacity: 1, transform: `translateY(${h}px)`, offset: 0.62 },
        { opacity: 0.8, transform: `translateY(${-h * 0.3}px)`, offset: 0.85 },
        { opacity: 0, transform: `translateY(${-h * 0.3}px)` },
      ],
      fxTiming(ctx, layer, 1, 'ease-in-out')
    )];
  },

  // Vieleck-Umriss (Sechseck, Raute …), wächst und dreht sich
  polygon(fx, layer, ctx) {
    const color = layer.color || ctx.color;
    const sides = layer.sides || 6;
    const rotation = (layer.rotate || 0) - 90;
    const points = Array.from({ length: sides }, (_, i) => {
      const angle = ((rotation + (360 * i) / sides) * Math.PI) / 180;
      return `${(Math.cos(angle) * 46).toFixed(2)},${(Math.sin(angle) * 46).toFixed(2)}`;
    }).join(' ');
    const svg = addFxSvg(fx, `<polygon points="${points}" fill="${fxRgba(color, 0.08)}" stroke="${color}" stroke-width="${layer.width || 2.4}" stroke-linejoin="round"/>`, color);
    const s = layer.scale || 1;
    const spin = layer.spin || 0;
    return [svg.animate(
      [{ opacity: 0, scale: `${0.3 * s}`, rotate: '0deg' }, { opacity: 1, scale: `${0.5 * s}`, rotate: `${spin * 0.3}deg`, offset: 0.15 }, { opacity: 0, scale: `${s}`, rotate: `${spin}deg` }],
      fxTiming(ctx, layer)
    )];
  },

  // Nullen und Einsen fliegen heraus
  glyphs(fx, layer, ctx) {
    const count = ctx.count(layer.count || 8);
    const fontSize = Math.max(7, ctx.size * 0.13);
    const animations = [];
    for (let i = 0; i < count; i++) {
      const el = addFxPart(fx, 'fxl-glyph', {
        color: i % 3 === 0 ? ctx.accent : (layer.color || ctx.color),
        fontSize: `${fontSize.toFixed(1)}px`,
        textShadow: `0 0 6px ${ctx.color}`,
      });
      el.textContent = Math.random() < 0.5 ? '0' : '1';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const distance = ctx.size * (0.32 + Math.random() * 0.18);
      const turn = ((Math.random() - 0.5) * 50).toFixed(0);
      animations.push(el.animate(
        [
          { opacity: 0, transform: fxAt(angle, 0, ' rotate(0deg) scale(0.6)') },
          { opacity: 1, transform: fxAt(angle, distance * 0.35, ' rotate(0deg) scale(1)'), offset: 0.2 },
          { opacity: 0, transform: fxAt(angle, distance, ` rotate(${turn}deg) scale(0.9)`) },
        ],
        fxTiming(ctx, layer, 1, 'cubic-bezier(0.2, 0.7, 0.3, 1)')
      ));
    }
    return animations;
  },

  // Rotierender Radarstrahl
  radar(fx, layer, ctx) {
    const c = layer.color || ctx.color;
    const el = addFxPart(fx, 'fxl-round fxl-mask-disc', {
      background: `conic-gradient(from 0deg, ${fxRgba(c, 0)} 0deg, ${fxRgba(c, 0)} 240deg, ${fxRgba(c, 0.45)} 345deg, ${ctx.accent} 359deg, ${fxRgba(c, 0)} 360deg)`,
    });
    return [el.animate(
      [
        { opacity: 0, rotate: '0deg', scale: '0.6' },
        { opacity: 1, rotate: '90deg', scale: '1', offset: 0.2 },
        { opacity: 1, rotate: '300deg', scale: '1', offset: 0.75 },
        { opacity: 0, rotate: '400deg', scale: '1' },
      ],
      fxTiming(ctx, layer, 1, 'linear')
    )];
  },

  // Ziel-Punkte, die nacheinander aufleuchten
  blips(fx, layer, ctx) {
    const count = ctx.count(layer.count || 3);
    const size = Math.max(3, 5 * ctx.scale);
    const animations = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const el = addFxPart(fx, 'fxl-dot', {
        width: `${size}px`, height: `${size}px`, background: ctx.accent, boxShadow: `0 0 ${size * 1.6}px ${ctx.color}`,
        transform: fxAt(angle, ctx.size * (0.15 + Math.random() * 0.25)),
      });
      const t = 0.22 + i * 0.16;
      animations.push(el.animate(
        [{ opacity: 0, scale: '0.4' }, { opacity: 0, scale: '0.4', offset: t }, { opacity: 1, scale: '1.3', offset: t + 0.06 }, { opacity: 0, scale: '1' }],
        fxTiming(ctx, layer, 1, 'linear')
      ));
    }
    return animations;
  },

  // RGB-Versatz und Störstreifen
  glitch(fx, layer, ctx) {
    const animations = [];
    const ringBackground = (c) => `radial-gradient(circle closest-side, ${fxRgba(c, 0)} 74%, ${fxRgba(c, 0.9)} 84%, ${fxRgba(c, 0)} 94%)`;
    [[ctx.color, 1], [ctx.accent, -1]].forEach(([color, dir]) => {
      const el = addFxPart(fx, 'fxl-round fxl-screen', { background: ringBackground(color) });
      const px = (v) => `${(v * dir * ctx.scale).toFixed(1)}px`;
      animations.push(el.animate(
        [
          { opacity: 0, transform: 'translate(0px, 0px) scale(0.4)' },
          { opacity: 1, transform: `translate(${px(-4)}, 0px) scale(0.6)`, offset: 0.15 },
          { opacity: 0.6, transform: `translate(${px(3)}, ${px(1)}) scale(0.72)`, offset: 0.35 },
          { opacity: 1, transform: `translate(${px(-2)}, ${px(-1)}) scale(0.82)`, offset: 0.55 },
          { opacity: 0, transform: `translate(${px(5)}, 0px) scale(1)` },
        ],
        fxTiming(ctx, layer, 1, 'steps(7, end)')
      ));
    });
    const bars = ctx.count(4);
    for (let i = 0; i < bars; i++) {
      const el = addFxPart(fx, 'fxl-bar', {
        background: i % 2 ? ctx.accent : ctx.color,
        top: `${(20 + Math.random() * 60).toFixed(0)}%`,
        left: `${(Math.random() * 30).toFixed(0)}%`,
        width: `${(40 + Math.random() * 40).toFixed(0)}%`,
        height: `${Math.max(1.5, 3 * ctx.scale)}px`,
      });
      const t = 0.1 + Math.random() * 0.5;
      const shift = ((Math.random() - 0.5) * 16 * ctx.scale).toFixed(1);
      animations.push(el.animate(
        [
          { opacity: 0, transform: 'translateX(0px)' },
          { opacity: 0, transform: 'translateX(0px)', offset: t },
          { opacity: 0.9, transform: `translateX(${shift}px)`, offset: t + 0.05 },
          { opacity: 0, transform: 'translateX(0px)', offset: t + 0.15 },
          { opacity: 0, transform: 'translateX(0px)' },
        ],
        fxTiming(ctx, layer, 1, 'steps(5, end)')
      ));
    }
    return animations;
  },

  // Kristallsplitter, die sich drehend nach außen bewegen
  shards(fx, layer, ctx) {
    const count = ctx.count(layer.count || 8);
    const color = layer.color || ctx.color;
    const animations = [];
    for (let i = 0; i < count; i++) {
      const el = addFxPart(fx, 'fxl-shard', {
        width: `${(ctx.size * 0.06).toFixed(1)}px`,
        height: `${(ctx.size * 0.2).toFixed(1)}px`,
        background: `linear-gradient(${ctx.accent}, ${color})`,
      });
      const angle = (360 * i) / count + Math.random() * 20;
      const near = ctx.size * 0.08;
      const far = ctx.size * (0.42 + Math.random() * 0.12);
      const spin = (Math.random() - 0.5) * 90;
      const place = (d, r) => `translate(-50%, -50%) rotate(${angle.toFixed(0)}deg) translateY(${(-d).toFixed(1)}px) rotate(${r.toFixed(0)}deg)`;
      animations.push(el.animate(
        [{ opacity: 0, transform: place(near, 0) }, { opacity: 1, transform: place(near + (far - near) * 0.3, spin * 0.3), offset: 0.15 }, { opacity: 0, transform: place(far, spin) }],
        fxTiming(ctx, layer, 1, 'cubic-bezier(0.2, 0.7, 0.3, 1)')
      ));
    }
    return animations;
  },
};

// Ebenen eines Effekts (Kurzform shape/particles wird übersetzt)
function getClickEffectLayers(effect) {
  if (Array.isArray(effect.layers) && effect.layers.length > 0) return effect.layers;
  const shape = effect.shape || 'circle';
  const layers = [{ type: 'glow' }];
  if (shape === 'circle') layers.push({ type: 'ring' });
  else layers.push({ type: 'polygon', sides: shape === 'hexagon' ? 6 : 4, rotate: shape === 'square' ? 45 : 0 });
  if (effect.particles > 0) layers.push({ type: 'sparks', count: Math.min(16, effect.particles), color: effect.particleColor });
  return layers;
}

/*
 * Zeichnet einen Effekt an (x, y) in host und gibt { el, animations } zurück.
 * context: id (Effekt-Name), scale (Verkleinerung, z. B. für Kärtchen),
 * comboMultiplier (kräftiger bei Kombi), still (Standbild: voller Effekt auch
 * bei "Bewegung reduzieren").
 */
function createClickEffect(host, x, y, effect, context = {}) {
  if (typeof effect.render === 'function') {
    const result = effect.render(host, x, y, effect, context) || {};
    return { el: result.el || null, animations: Array.isArray(result.animations) ? result.animations : [] };
  }

  const scale = context.scale || 1;
  const size = (effect.size || 92) * scale;
  const fx = document.createElement('span');
  fx.className = 'click-fx';
  fx.dataset.effect = context.id || '';
  fx.dataset.shape = effect.shape || 'circle';
  fx.style.left = `${x}px`;
  fx.style.top = `${y}px`;
  fx.style.setProperty('--fx-size', `${size.toFixed(1)}px`);
  fx.style.setProperty('--fx-color', effect.color);
  fx.style.setProperty('--fx-accent', effect.accent || effect.color);
  host.appendChild(fx);

  const reduced = reduceMotion.matches && !context.still;
  const ctx = {
    size,
    scale,
    reduced,
    duration: reduced ? 260 : (effect.duration || 560),
    color: effect.color,
    accent: effect.accent || effect.color,
    // Während einer Kombi leuchtet der Effekt etwas kräftiger
    strength: 1 + Math.min(0.5, Math.max(0, (context.comboMultiplier || 1) - 1) * 0.5),
    count: (n) => Math.max(1, n),
  };
  // "Bewegung reduzieren": nur ein ruhiges Auf- und Abblenden
  const layers = reduced ? [{ type: 'glow', opacity: 0.6 }] : getClickEffectLayers(effect);

  const animations = [];
  try {
    layers.forEach((layer) => {
      const draw = CLICK_FX_LAYERS[layer.type];
      if (draw) animations.push(...draw(fx, layer, ctx)); // unbekannte Ebenen werden übersprungen
    });
  } catch (error) {
    fx.remove(); // halb gezeichnete Effekte nie stehen lassen
    animations.forEach((animation) => animation.cancel());
    throw error;
  }
  return { el: fx, animations };
}

// Gesamtdauer eines Effekts inkl. verzögerter Ebenen (ms)
function getClickEffectLength(effect) {
  const layers = Array.isArray(effect.layers) ? effect.layers : [];
  const maxDelay = layers.reduce((max, layer) => Math.max(max, layer.delay || 0), 0);
  return (effect.duration || 560) + maxDelay;
}

// Entfernt einen Effekt, sobald alle seine Animationen fertig sind
function disposeClickEffect(result, fallbackMs = 1000) {
  if (!result.el) return;
  if (result.animations.length === 0) {
    setTimeout(() => result.el.remove(), fallbackMs);
    return;
  }
  const remove = () => result.el.remove();
  Promise.all(result.animations.map((animation) => animation.finished)).then(remove, remove);
}

// Effekt auf dem Switch merken; über der Obergrenze verschwindet der älteste sofort
function trackClickEffect(result) {
  if (!result.el) return;
  liveClickEffects.push(result);
  liveClickEffectAnims += result.animations.length;
  const forget = () => {
    const i = liveClickEffects.indexOf(result);
    if (i === -1) return;
    liveClickEffects.splice(i, 1);
    liveClickEffectAnims -= result.animations.length;
  };
  if (result.animations.length === 0) setTimeout(forget, 1000);
  else Promise.all(result.animations.map((animation) => animation.finished)).then(forget, forget);
  while (liveClickEffects.length > 1 && (liveClickEffects.length > CLICK_EFFECT_LIVE_MAX
    || liveClickEffectAnims > CLICK_EFFECT_ANIM_MAX)) {
    const oldest = liveClickEffects.shift();
    liveClickEffectAnims -= oldest.animations.length;
    oldest.animations.forEach((animation) => animation.cancel());
    oldest.el.remove();
  }
}

// Spiel: aktiven Effekt für EINEN Klick auf dem Switch an (x, y) abspielen
// (aus showClickEffect). Jeder Aufruf erzeugt einen eigenen, unabhängigen Effekt.
function playClickEffect(x, y, context) {
  const id = getActiveClickEffectId();
  const effect = CLICK_EFFECTS[id];
  const age = context.age || 0;
  if (age >= getClickEffectLength(effect)) return; // wäre zu diesem Zeitpunkt längst vorbei
  try {
    const result = createClickEffect(effectsEl, x, y, effect, { ...context, id });
    if (age > 0) result.animations.forEach((animation) => { animation.currentTime = age; });
    disposeClickEffect(result, effect.duration);
    trackClickEffect(result);
  } catch (error) {
    // Ein fehlerhafter Cosmetic-Effekt darf das Spiel nie stören: Standard zeigen
    if (id !== DEFAULT_CLICK_EFFECT) {
      const fallback = CLICK_EFFECTS[DEFAULT_CLICK_EFFECT];
      disposeClickEffect(createClickEffect(effectsEl, x, y, fallback, { ...context, id: DEFAULT_CLICK_EFFECT }), fallback.duration);
    }
  }
}

/* ---------- Register "Cosmetics" (Vorschau und Auswahl) ----------
 * Nur Optik: Alles hier zeichnet über createClickEffect() in eigene
 * Container (Vorschaufenster, Kärtchen) – es ruft nie registerClick() auf,
 * verändert also weder Bits, Klicks, Kombi noch Boosts.
 *  - Kärtchen je Design (automatisch aus CLICK_EFFECTS): Standbild des
 *    Effekts; bei Maus darüber spielt es die Animation im Kärtchen.
 *  - Antippen/Klick auf ein Kärtchen = Vorschau: Animation im Kärtchen und
 *    im Vorschaufenster (wiederholt sich, solange das Register offen ist).
 *  - Ins Vorschaufenster klicken: Effekt erscheint an der Mausposition.
 *  - "Verwenden" aktiviert das Design für alle künftigen Switch-Klicks.
 */
const COSMETIC_PREVIEW_INTERVAL = 1600; // ms zwischen zwei automatischen Vorschau-Effekten
const COSMETIC_STAGE_MAX = 6;           // höchstens so viele Effekte im Vorschaufenster
const COSMETIC_SNAPSHOT_AT = 0.4;       // Standbild: Zeitpunkt (Anteil der Dauer)

const cosmeticListEl = document.getElementById('cosmetic-list');
const cosmeticStageEl = document.getElementById('cosmetic-stage');
const cosmeticPreviewNameEl = document.getElementById('cosmetic-preview-name');
const cosmeticPreviewDescEl = document.getElementById('cosmetic-preview-desc');
const cosmeticApplyEl = document.getElementById('cosmetic-apply');

const cosmeticsUi = {
  previewId: null,   // gerade in der Vorschau gezeigtes Design
  cards: {},         // id -> { card, thumb, stateEl, last, playing }
  open: false,       // Register sichtbar?
  loop: null,        // Timer der automatischen Vorschau
  stageLast: -Infinity,
  shownActive: null, // zuletzt angezeigtes aktives Design (für updateUI)
  snapshots: false,  // Standbilder schon gezeichnet?
};

function initCosmetics() {
  Object.keys(CLICK_EFFECTS).forEach((id) => {
    const effect = CLICK_EFFECTS[id];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'cosmetic-card';
    card.dataset.effect = id;
    card.title = effect.description || effect.name;
    card.innerHTML = '<span class="cosmetic-thumb" aria-hidden="true"></span>'
      + '<span class="cosmetic-name"></span><span class="cosmetic-state"></span>';
    card.querySelector('.cosmetic-name').textContent = effect.name;
    card.style.setProperty('--fx-color', effect.color);
    card.addEventListener('click', () => previewCosmetic(id));
    card.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') playCosmeticThumb(id);
    });
    cosmeticListEl.appendChild(card);
    cosmeticsUi.cards[id] = { card, thumb: card.firstElementChild, stateEl: card.lastElementChild, last: -Infinity, playing: 0 };
  });

  // Ausprobieren: Klick ins Vorschaufenster zeigt den Effekt an der Mausposition
  cosmeticStageEl.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rect = cosmeticStageEl.getBoundingClientRect();
    playCosmeticStage(event.clientX - rect.left, event.clientY - rect.top);
    restartCosmeticLoop(); // nicht direkt danach noch automatisch
  });
  cosmeticApplyEl.addEventListener('click', () => applyCosmetic(cosmeticsUi.previewId));

  cosmeticsUi.previewId = getActiveClickEffectId();
  refreshCosmetics();
  document.addEventListener('visibilitychange', restartCosmeticLoop);
}

// Register geöffnet/geschlossen (aus setShopTab)
function setCosmeticsOpen(open) {
  if (cosmeticsUi.open === open) return;
  cosmeticsUi.open = open;
  if (open) {
    cosmeticsUi.previewId = cosmeticsUi.previewId || getActiveClickEffectId();
    refreshCosmetics();
    // Standbilder erst zeichnen, wenn das Register sichtbar ist (Größen bekannt)
    requestAnimationFrame(() => {
      if (!cosmeticsUi.snapshots) {
        cosmeticsUi.snapshots = true;
        Object.keys(cosmeticsUi.cards).forEach(renderCosmeticSnapshot);
      }
      playCosmeticStageCenter();
    });
  } else {
    cosmeticStageEl.querySelectorAll('.click-fx').forEach((el) => el.remove());
  }
  restartCosmeticLoop();
}

function restartCosmeticLoop() {
  clearInterval(cosmeticsUi.loop);
  cosmeticsUi.loop = null;
  if (!cosmeticsUi.open || document.hidden) return;
  cosmeticsUi.loop = setInterval(playCosmeticStageCenter, COSMETIC_PREVIEW_INTERVAL);
}

// Vorschau eines Designs (ohne es zu aktivieren)
function previewCosmetic(id) {
  if (!Object.prototype.hasOwnProperty.call(CLICK_EFFECTS, id)) return;
  cosmeticsUi.previewId = id;
  refreshCosmetics();
  playCosmeticThumb(id, true);
  playCosmeticStageCenter(true);
  restartCosmeticLoop();
}

// Design aktivieren: gilt sofort für alle künftigen Switch-Klicks (gespeichert)
function applyCosmetic(id) {
  if (!setClickEffect(id)) return false;
  cosmeticsUi.previewId = id;
  refreshCosmetics();
  playCosmeticStageCenter(true);
  restartCosmeticLoop();
  return true;
}

// Markierungen: aktives Design, Vorschau, gesperrte Designs, Vorschaufenster-Text
function refreshCosmetics() {
  const activeId = getActiveClickEffectId();
  const previewId = cosmeticsUi.previewId || activeId;
  cosmeticsUi.shownActive = state.cosmetics.clickEffect;
  Object.keys(cosmeticsUi.cards).forEach((id) => {
    const { card, stateEl } = cosmeticsUi.cards[id];
    const active = id === activeId;
    const locked = !isClickEffectAvailable(id);
    card.classList.toggle('is-active', active);
    card.classList.toggle('is-preview', id === previewId);
    card.classList.toggle('is-locked', locked);
    card.setAttribute('aria-pressed', String(id === previewId));
    const text = active ? 'Aktiv' : locked ? 'Gesperrt' : id === previewId ? 'Vorschau' : 'Kostenlos';
    if (stateEl.textContent !== text) stateEl.textContent = text;
    card.setAttribute('aria-label', `${CLICK_EFFECTS[id].name}: ${text}`);
  });

  const effect = CLICK_EFFECTS[previewId];
  cosmeticPreviewNameEl.textContent = effect.name;
  cosmeticPreviewDescEl.textContent = effect.description || '';
  cosmeticStageEl.style.setProperty('--fx-color', effect.color);
  const isActive = previewId === activeId;
  const locked = !isClickEffectAvailable(previewId);
  cosmeticApplyEl.disabled = isActive || locked;
  cosmeticApplyEl.classList.toggle('is-active', isActive);
  cosmeticApplyEl.textContent = isActive ? '✓ Aktiv' : locked ? 'Gesperrt' : 'Verwenden';
}

// Im Spieltakt: Änderungen von außen (Neues Spiel, Laden) übernehmen
function updateCosmetics() {
  if (cosmeticsUi.shownActive === state.cosmetics.clickEffect) return;
  if (!isClickEffectAvailable(cosmeticsUi.previewId)) cosmeticsUi.previewId = null;
  refreshCosmetics();
}

// Standbild im Kärtchen: Effekt gezeichnet und angehalten
function renderCosmeticSnapshot(id) {
  const entry = cosmeticsUi.cards[id];
  const effect = CLICK_EFFECTS[id];
  entry.thumb.querySelectorAll('.click-fx.is-still').forEach((el) => el.remove());
  const box = entry.thumb.clientWidth || 60;
  try {
    const result = createClickEffect(entry.thumb, box / 2, box / 2, effect, {
      id, scale: (box * 1.15) / (effect.size || 92), still: true,
    });
    if (!result.el) return;
    result.el.classList.add('is-still');
    const at = (effect.duration || 560) * (effect.snapshotAt || COSMETIC_SNAPSHOT_AT);
    result.animations.forEach((animation) => {
      animation.pause();
      animation.currentTime = at;
    });
  } catch (error) {
    // Ohne Standbild bleibt das Kärtchen einfach leer
  }
}

// Animation im Kärtchen abspielen (das Standbild blendet so lange aus)
function playCosmeticThumb(id, force = false) {
  const entry = cosmeticsUi.cards[id];
  const now = performance.now();
  if (!entry || (!force && now - entry.last < 400)) return;
  entry.last = now;
  const effect = CLICK_EFFECTS[id];
  const box = entry.thumb.clientWidth || 60;
  let result;
  try {
    result = createClickEffect(entry.thumb, box / 2, box / 2, effect, { id, scale: (box * 1.15) / (effect.size || 92) });
  } catch (error) {
    return;
  }
  if (!result.el) return;
  entry.playing += 1;
  entry.thumb.classList.add('is-playing');
  const done = () => {
    result.el.remove();
    entry.playing -= 1;
    if (entry.playing === 0) entry.thumb.classList.remove('is-playing');
  };
  if (result.animations.length === 0) setTimeout(done, effect.duration || 600);
  else Promise.all(result.animations.map((animation) => animation.finished)).then(done, done);
}

// Effekt im Vorschaufenster an (x, y) – wie auf dem Switch, aber ohne Spielklick
function playCosmeticStage(x, y, force = false) {
  const id = cosmeticsUi.previewId || getActiveClickEffectId();
  const effect = CLICK_EFFECTS[id];
  const now = performance.now();
  if (!effect || (!force && now - cosmeticsUi.stageLast < CLICK_EFFECT_MIN_GAP)) return;
  cosmeticsUi.stageLast = now;
  const existing = cosmeticStageEl.querySelectorAll('.click-fx');
  for (let i = 0; i <= existing.length - COSMETIC_STAGE_MAX; i++) existing[i].remove();
  try {
    // Originalgröße wie auf dem Switch, höchstens so groß wie das Fenster
    const scale = Math.min(1, ((cosmeticStageEl.clientHeight || 150) * 1.05) / (effect.size || 92));
    disposeClickEffect(createClickEffect(cosmeticStageEl, x, y, effect, { id, scale }), effect.duration);
  } catch (error) {
    // Vorschau eines fehlerhaften Effekts: nichts zeigen
  }
}

// Automatische Vorschau: leicht versetzt um die Mitte des Fensters
function playCosmeticStageCenter(force = false) {
  if (!cosmeticsUi.open || document.hidden) return;
  const w = cosmeticStageEl.clientWidth;
  const h = cosmeticStageEl.clientHeight;
  if (!w || !h) return;
  playCosmeticStage(w * (0.5 + (Math.random() - 0.5) * 0.24), h * (0.5 + (Math.random() - 0.5) * 0.2), force === true);
}

// Klick-Rückmeldung für EINEN Klick: eigene Zahl und eigener Effekt.
// Beide laufen ab dem echten Klick-Zeitpunkt (click.time): Kommt der Frame
// verspätet (z. B. Tab im Hintergrund), sind sie entsprechend weiter – und was
// zu diesem Zeitpunkt längst abgelaufen wäre, wird nicht nachträglich gezeigt.
function showClickEffect(click, rect = wrapperEl.getBoundingClientRect()) {
  // Bei Tastatur-Klicks (Enter/Leertaste) gibt es keine Mausposition -> Mitte nehmen
  const x = click.x === null ? rect.width / 2 : click.x - rect.left;
  const y = click.y === null ? rect.height / 2 : click.y - rect.top;
  const now = performance.now();
  const age = Math.max(0, now - (click.time || now));
  if (age < CLICK_TEXT_LIFETIME) {
    showClickNumber(x, y, click.amount, now, click.tone || getClickTextTone(), age);
  }
  playClickEffect(x, y, { comboMultiplier: click.combo || 1, amount: click.amount, age });
}
/* ---------- Hamburger-Menü ---------- */

const menuToggleEl = document.getElementById('menu-toggle');
const menuOverlayEl = document.getElementById('menu-overlay');
const sideMenuEl = document.getElementById('side-menu');

function isMenuOpen() {
  return document.body.classList.contains('menu-open');
}

function setMenuOpen(open) {
  playSound(open ? 'open' : 'close');
  document.body.classList.toggle('menu-open', open);
  menuToggleEl.setAttribute('aria-expanded', String(open));
  menuToggleEl.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
  // Geschlossenes Menü ist für Tastatur und Screenreader nicht erreichbar
  sideMenuEl.inert = !open;
}

/* ---------- Pop-up-Fenster ---------- */

const statsModalEl = document.getElementById('stats-modal');
const statEls = {
  clicks: document.getElementById('stat-clicks'),
  earned: document.getElementById('stat-earned'),
  rate: document.getElementById('stat-rate'),
  upgrades: document.getElementById('stat-upgrades'),
  ports: document.getElementById('stat-ports'),
  playtime: document.getElementById('stat-playtime'),
};

let openModalEl = null;
let focusBeforeModal = null;

function openModal(modal) {
  if (openModalEl) closeModal();

  focusBeforeModal = document.activeElement;
  playSound('open');
  openModalEl = modal;
  modal.inert = false;
  modal.classList.add('open');
  if (modal === statsModalEl) updateStats();
  if (modal === adminModalEl) onAdminOpen();
  modal.querySelector('.modal-close').focus({ preventScroll: true });
}

function closeModal() {
  if (!openModalEl) return;

  playSound('close');
  openModalEl.classList.remove('open');
  openModalEl.inert = true;
  if (openModalEl === accountModalEl) hideResetConfirm();
  if (openModalEl === slotModalEl) {
    stopJackpotFx(true); // Jackpot-Effekt beenden (Strahlen blenden mit dem Pop-up aus)
    clearSlotAutoClose(); // von Hand geschlossen: kein späteres Auto-Schließen
  }
  if (openModalEl === wheelModalEl) onWheelClose();
  openModalEl = null;

  // Fokus dorthin zurück, wo er vor dem Öffnen war
  if (focusBeforeModal && document.contains(focusBeforeModal) && !focusBeforeModal.closest('[inert]')) {
    focusBeforeModal.focus({ preventScroll: true });
  } else {
    menuToggleEl.focus({ preventScroll: true });
  }
}

/* ---------- Anzeigeeinstellungen (Pop-up) ---------- */

const glassToggleEl = document.getElementById('glass-toggle');
const glassSliderEl = document.getElementById('glass-slider');
const glassValueEl = document.getElementById('glass-value');
const glassControlEl = document.getElementById('glass-control');
const glassResetEl = document.getElementById('glass-reset');

// Regler, Schalter und Anzeige auf den aktuellen Stand bringen
function syncDisplayControls() {
  glassToggleEl.checked = glassEnabled;
  glassSliderEl.value = String(glassLevel);
  glassSliderEl.disabled = !glassEnabled;
  glassSliderEl.style.setProperty('--fill', `${((glassLevel - 5) / 95) * 100}%`);
  glassSliderEl.setAttribute('aria-valuetext', glassEnabled ? `${glassLevel} Prozent` : 'Aus');
  glassValueEl.textContent = glassEnabled ? `${glassLevel} %` : 'Aus';
  glassControlEl.classList.toggle('is-off', !glassEnabled);
  glassResetEl.disabled = glassEnabled && glassLevel === GLASS_DEFAULT;
}

// Neue Glas-Stärke sofort sichtbar machen (ohne das langsame Überblenden der Farbwelt)
function applyGlassSetting() {
  const body = document.body;
  body.classList.add('theme-instant');
  applyUiPalette(body.dataset.wallpaper || DEFAULT_WALLPAPER);
  void body.offsetWidth;
  body.classList.remove('theme-instant');
  syncDisplayControls();
  saveDisplaySettings();
}

function initDisplaySettings() {
  syncDisplayControls();
  glassSliderEl.addEventListener('input', () => {
    glassLevel = Number(glassSliderEl.value);
    applyGlassSetting();
  });
  glassToggleEl.addEventListener('change', () => {
    glassEnabled = glassToggleEl.checked;
    applyGlassSetting();
  });
  glassResetEl.addEventListener('click', () => {
    glassLevel = GLASS_DEFAULT;
    glassEnabled = true;
    applyGlassSetting();
    glassSliderEl.focus({ preventScroll: true });
  });
}

/* ---------- Statistik ---------- */

// Sekunden -> "45 s", "3 min 07 s", "2 h 05 min 09 s"
function formatDuration(totalSeconds) {
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');

  if (h > 0) return `${h.toLocaleString('de-DE')} h ${pad(m)} min ${pad(s)} s`;
  if (m > 0) return `${m} min ${pad(s)} s`;
  return `${s} s`;
}

function updateStats() {
  statEls.clicks.textContent = state.stats.clicks.toLocaleString('de-DE');
  statEls.earned.textContent = formatBits(state.stats.totalEarned);
  statEls.rate.textContent = formatRate(getEffectiveBitsPerSecond());
  statEls.upgrades.textContent = getUpgradesBought().toLocaleString('de-DE');
  statEls.ports.textContent = `${getPortCount()} / ${getMaxPorts()}`;
  statEls.playtime.textContent = formatDuration(state.stats.playTime);
}

/* ---------- Kontoeinstellungen: Spielstand löschen ---------- */
/*
 * Hinweis zu Konten: Eine sichere Anmeldung braucht einen Backend-Dienst.
 * Bis einer angebunden ist, bleibt das Konto-Formular gesperrt (siehe index.html).
 * Passwörter werden im Spiel nirgends verarbeitet oder gespeichert.
 */

const accountModalEl = document.getElementById('account-modal');
const resetBtnEl = document.getElementById('reset-btn');
const resetConfirmEl = document.getElementById('reset-confirm');

function showResetConfirm() {
  resetConfirmEl.hidden = false;
  resetBtnEl.hidden = true;
  document.getElementById('reset-cancel').focus({ preventScroll: true });
}

function hideResetConfirm() {
  resetConfirmEl.hidden = true;
  resetBtnEl.hidden = false;
}

// Löscht den Spielstand vollständig und startet ein neues Spiel mit Startanimation
function deleteSaveGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('Spielstand konnte nicht gelöscht werden:', error);
  }

  resetState();
  breakCombo(); // laufende Klickkombi beenden (Gadget ist jetzt nicht mehr gekauft)
  cancelSlotSpin(); // laufenden Slot der WinkeKatze abbrechen (ohne Belohnung)
  cancelWheelSpin(); // laufenden Spin des Energy Wheels abbrechen (ohne Belohnung)
  clearBoosts();    // Produktionsboosts beenden
  applyGadgets(); // Winkekatze ausblenden
  applySwitchModel(); // wieder der SculptNet V1
  // Knopfleiste: große Fenster schließen, Upgrade-Fenster einfahren (neues Spiel
  // startet eingefahren und fährt aus, sobald der erste Port bezahlbar ist)
  setDockWindow(null);
  applyDockState();
  disarmOffer();
  bitsFx.bestTier = 0; // neues Spiel: Größenordnungen dürfen wieder gefeiert werden
  bitsFx.gain = 0;
  updateUI();
  saveGame(); // sofort den leeren Spielstand speichern (inkl. introDone: false)

  closeModal();
  startIntro();
}

/* ---------- Startanimation (Geschenk) ---------- */
/*
 * Ablauf nach dem Klick auf das Geschenk (Zeiten in ms):
 *    0  Geschenk wackelt         350  Lichtstrahlen, Blitz, Partikel
 *  260  Deckel fliegt ab         650  Switch wächst aus dem Geschenk
 * 1250  Switch gleitet an seinen Platz, Hintergrund blendet aus
 * 2300  Oberfläche fliegt nacheinander ein -> danach ist das Spiel bereit
 */

const INTRO_HINT_DELAY = 10000; // Hinweis erscheint nach 10 Sekunden
const INTRO_UI_START = 2300;    // ab hier fliegt die Spieloberfläche ein
const INTRO_PARTICLES = 48;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

const introTemplateEl = document.getElementById('intro-template');
let introRunning = false;

function startIntro() {
  if (introRunning) return; // nie doppelt starten
  introRunning = true;

  setMenuOpen(false);
  window.scrollTo(0, 0);
  document.body.classList.add('intro-active');

  // Startbildschirm frisch aus der Vorlage erzeugen
  const intro = introTemplateEl.content.firstElementChild.cloneNode(true);
  document.body.appendChild(intro);

  const gift = intro.querySelector('.gift');
  const hint = intro.querySelector('.intro-hint');
  const hintTimer = setTimeout(() => hint.classList.add('show'), INTRO_HINT_DELAY);

  // "once" + deaktivierter Button verhindern, dass Mehrfachklicks die Animation mehrfach starten
  gift.addEventListener('click', () => {
    clearTimeout(hintTimer);
    openGift(intro);
  }, { once: true });
}

function openGift(intro) {
  const gift = intro.querySelector('.gift');
  gift.disabled = true;
  intro.classList.add('opening');

  // Bei "Bewegung reduzieren" läuft alles doppelt so schnell und ohne Partikel
  const speed = reduceMotion.matches ? 0.5 : 1;
  const t = (ms) => ms * speed;
  const q = (selector) => intro.querySelector(selector);

  // Lichtquelle = Öffnung des Geschenks
  const boxRect = q('.gift-box').getBoundingClientRect();
  const lightX = boxRect.left + boxRect.width / 2;
  const lightY = boxRect.top + boxRect.height * 0.2;
  intro.style.setProperty('--fx', `${lightX}px`);
  intro.style.setProperty('--fy', `${lightY}px`);

  // Texte verschwinden
  intro.querySelectorAll('.intro-title, .intro-hint').forEach((el) => {
    el.animate(
      [{ opacity: 0, transform: 'translateY(-12px)', filter: 'blur(6px)' }],
      { duration: t(350), easing: 'ease-in', fill: 'forwards' }
    );
  });

  // 1. Geschenk wackelt kurz
  q('.gift-inner').animate(
    [
      { transform: 'rotate(0) scale(1)' },
      { transform: 'rotate(-5deg) scale(0.96)' },
      { transform: 'rotate(5deg) scale(0.96)' },
      { transform: 'rotate(-3deg) scale(1.02)' },
      { transform: 'rotate(0) scale(1)' },
    ],
    { duration: t(320), easing: 'ease-in-out' }
  );

  // 2. Deckel hebt ab und fliegt davon
  q('.gift-lid').animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(-2.5em) rotate(-6deg)', opacity: 1, offset: 0.25 },
      { transform: 'translate(4em, -24em) rotate(-38deg)', opacity: 0 },
    ],
    { duration: t(850), delay: t(260), easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'forwards' }
  );

  // 3. Licht strömt aus dem Karton, der Karton löst sich auf
  q('.gift-light').animate(
    [
      { opacity: 0, transform: 'scale(0.3)' },
      { opacity: 1, transform: 'scale(1.5)', offset: 0.35 },
      { opacity: 0, transform: 'scale(2.4)' },
    ],
    { duration: t(1400), delay: t(280), easing: 'ease-out', fill: 'both' }
  );
  q('.gift-seam').animate([{ opacity: 0 }], { duration: t(200), delay: t(280), fill: 'forwards' });
  [q('.gift-box'), q('.gift-ribbon')].forEach((el) => {
    el.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(1.5em) scale(0.75)' }],
      { duration: t(550), delay: t(650), easing: 'ease-in', fill: 'forwards' }
    );
  });
  [q('.gift-aura'), q('.gift-shadow')].forEach((el) => {
    el.animate([{ opacity: 0 }], { duration: t(600), delay: t(600), fill: 'forwards' });
  });

  // 4. Epische Lichtstrahlen (zwei gegenläufige Ebenen) und Lichtblitz
  intro.querySelectorAll('.intro-rays').forEach((rays, index) => {
    const dir = index === 0 ? 1 : -1;
    rays.animate(
      [
        { opacity: 0, transform: 'scale(0.2) rotate(0deg)' },
        { opacity: 1, transform: `scale(1) rotate(${12 * dir}deg)`, offset: 0.2 },
        { opacity: 1, transform: `scale(1.05) rotate(${30 * dir}deg)`, offset: 0.6 },
        { opacity: 0, transform: `scale(1.15) rotate(${45 * dir}deg)` },
      ],
      { duration: t(2300), delay: t(350), easing: 'ease-out', fill: 'both' }
    );
  });
  q('.intro-flash').animate(
    [{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }],
    { duration: t(900), delay: t(350), easing: 'ease-out', fill: 'both' }
  );

  // 5. Glitzer und Lichtpartikel
  if (!reduceMotion.matches) {
    spawnIntroParticles(q('.intro-particles'), lightX, lightY, t(350));
  }

  // 6. Der erste Switch wächst aus dem Geschenk und gleitet an seinen Platz
  const switchAnimation = revealSwitch(lightX, boxRect.top + boxRect.height / 2, t);

  // 7. Hintergrund blendet aus, bevor die Oberfläche einfliegt
  q('.intro-bg').animate([{ opacity: 0 }], { duration: t(700), delay: t(1600), easing: 'ease-in-out', fill: 'forwards' });

  setTimeout(() => {
    intro.style.pointerEvents = 'none';
    const uiAnimations = revealInterface(speed);
    Promise.all([switchAnimation.finished, ...uiAnimations.map((a) => a.finished)])
      .catch(() => {}) // abgebrochene Animationen sind kein Fehler
      .then(() => finishIntro(intro, switchAnimation));
  }, t(INTRO_UI_START));
}

// Switch erscheint an der Stelle des Geschenks und gleitet dann an seinen Platz
function revealSwitch(fromX, fromY, t) {
  const rect = wrapperEl.getBoundingClientRect();
  const dx = fromX - (rect.left + rect.width / 2);
  const dy = fromY - (rect.top + rect.height / 2);
  const at = (scale) => `translate(${dx}px, ${dy}px) scale(${scale})`;

  document.body.classList.add('intro-switch');

  // Kurz nachdem er sichtbar ist: Funkeln rund um den neuen Switch
  setTimeout(celebrateUpgrade, t(1050));

  return wrapperEl.animate(
    [
      { offset: 0, opacity: 0, transform: at(0.25), filter: 'brightness(3)', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)' },
      { offset: 0.22, opacity: 1, transform: at(1.08), filter: 'brightness(1.8)', easing: 'ease-out' },
      { offset: 0.4, transform: at(1), filter: 'brightness(1.15)' },
      { offset: 0.58, transform: at(1), filter: 'brightness(1)', easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
      { offset: 1, opacity: 1, transform: 'translate(0px, 0px) scale(1)', filter: 'brightness(1)' },
    ],
    { duration: t(1900), delay: t(650), fill: 'both' }
  );
}

// Lichtpartikel, die aus dem Geschenk herausschießen
function spawnIntroParticles(layer, x, y, baseDelay) {
  const reach = Math.min(window.innerWidth, window.innerHeight) * 0.48;

  for (let i = 0; i < INTRO_PARTICLES; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = reach * (0.3 + Math.random() * 0.7);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 30;
    const size = 8 + Math.random() * 12;
    const [color, glow] = SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)];

    const particle = document.createElement('span');
    particle.className = 'sparkle';
    particle.style.left = `${x - size / 2}px`;
    particle.style.top = `${y - size / 2}px`;
    particle.style.setProperty('--size', `${size.toFixed(1)}px`);
    particle.style.setProperty('--color', color);
    particle.style.setProperty('--glow', glow);
    layer.appendChild(particle);

    const animation = particle.animate(
      [
        { transform: 'translate(0, 0) scale(0) rotate(0deg)', opacity: 0 },
        { transform: `translate(${dx * 0.55}px, ${dy * 0.55}px) scale(1) rotate(90deg)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.3) rotate(180deg)`, opacity: 0 },
      ],
      {
        duration: 1000 + Math.random() * 800,
        delay: baseDelay + Math.random() * 250,
        easing: 'cubic-bezier(0.15, 0.75, 0.3, 1)',
        fill: 'backwards',
      }
    );
    animation.onfinish = () => particle.remove();
  }
}

// Spieloberfläche fliegt Schritt für Schritt ins Bild
function revealInterface(speed) {
  // Ab jetzt zeigt das CSS wieder alles; die Animationen starten im selben Moment
  // mit "fill: backwards", sodass jedes Element bis zu seinem Einsatz unsichtbar bleibt
  document.body.classList.remove('intro-active');

  const animations = [];
  const fly = (el, from, delay, duration = 550) => {
    if (!el) return;
    animations.push(el.animate(
      [from, { opacity: 1, transform: 'none' }],
      { duration: duration * speed, delay: delay * speed, easing: EASE_OUT, fill: 'backwards' }
    ));
  };

  fly(document.querySelector('.topbar'), { opacity: 0, transform: 'translateY(-100%)' }, 0, 500);
  fly(document.querySelector('.bits-display'), { opacity: 0, transform: 'translateY(18px) scale(0.94)' }, 120);
  fly(document.querySelector('.hint'), { opacity: 0, transform: 'translateY(8px)' }, 520, 600);
  // Infobox unter dem Switch (enthält nur die schon verfügbaren Einträge)
  fly(infoBarEl, { opacity: 0, transform: 'translateY(18px)' }, 600);
  // Knopfleiste rechts gleitet vom Rand herein
  fly(dockEl, { opacity: 0, transform: 'translate(100%, -50%)' }, 260, 600);
  // Währungsleiste gleitet von links herein (nur wenn schon eine Währung da ist)
  if (!walletEl.hidden) fly(walletEl, { opacity: 0, transform: 'translateX(-24px)' }, 380, 600);
  if (state.shopOpen) {
    fly(document.querySelector('.shop'), { opacity: 0, transform: 'translateX(48px)' }, 200, 600);
    // Kaufmengen, Klassen-Überschriften und Upgrade-Karten nacheinander (in Anzeigereihenfolge)
    // (nur sichtbare Elemente – noch gesperrte Upgrades bleiben verborgen)
    [...document.querySelectorAll('.buy-modes, .category-head, .upgrade')]
      .filter((el) => el.offsetParent !== null)
      .forEach((el, i) => {
        fly(el, { opacity: 0, transform: 'translateX(70px)' }, 320 + i * 80, 600);
      });
  }
  fly(menuToggleEl, { opacity: 0, transform: 'scale(0.5) rotate(-90deg)' }, 650, 500);

  return animations;
}

function finishIntro(intro, switchAnimation) {
  document.body.classList.remove('intro-switch');
  switchAnimation.cancel(); // Endzustand entspricht der normalen Position
  intro.remove();

  state.introDone = true;
  saveGame();
  introRunning = false;
}

function initMenuAndModals() {
  // Menü öffnen/schließen über den Hamburger-Button (wird zum X)
  menuToggleEl.addEventListener('click', () => setMenuOpen(!isMenuOpen()));

  // Klick außerhalb des Menüs schließt es
  menuOverlayEl.addEventListener('click', () => setMenuOpen(false));

  // Admin Panel nur auf dem eigenen Rechner: online verschwindet die Kachel.
  // Das Fenster selbst bleibt im Dokument (kein echter Schutz, siehe README).
  if (!isLocalGame()) sideMenuEl.querySelector('[data-modal="admin-modal"]').remove();

  // Kacheln öffnen ihr Pop-up
  sideMenuEl.querySelectorAll('.menu-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      setMenuOpen(false);
      openModal(document.getElementById(tile.dataset.modal));
    });
  });

  // Schließen über das X oder einen Klick auf den Hintergrund
  document.querySelectorAll('.modal [data-close]').forEach((el) => {
    el.addEventListener('click', closeModal);
  });

  // Escape schließt zuerst das Pop-up, dann das Menü
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (openModalEl) {
      closeModal();
    } else if (isMenuOpen()) {
      setMenuOpen(false);
      menuToggleEl.focus({ preventScroll: true });
    } else if (openDockWindow) {
      // großes Fenster der Knopfleiste (Aufträge / Shop) schließen
      const name = openDockWindow;
      closeDockWindow();
      if (dockButtons[name]) dockButtons[name].focus({ preventScroll: true }); // Schulungen haben keinen Knopf
    }
  });

  initDisplaySettings();
  initSoundSettings(); // ton.js

  // Spielstand löschen mit Sicherheitsabfrage
  resetBtnEl.addEventListener('click', showResetConfirm);
  document.getElementById('reset-cancel').addEventListener('click', () => {
    hideResetConfirm();
    resetBtnEl.focus({ preventScroll: true });
  });
  document.getElementById('reset-confirm-btn').addEventListener('click', deleteSaveGame);

  // Das Konto-Formular ist gesperrt; ein Absenden wird sicherheitshalber verhindert
  document.getElementById('account-form').addEventListener('submit', (event) => {
    event.preventDefault();
  });
}

/* ---------- Automatische Produktion ---------- */

let lastTick = Date.now();

function gameTick() {
  const now = Date.now();
  const previous = lastTick;
  const secondsPassed = (now - previous) / 1000;
  lastTick = now;

  // Zeitbasiert rechnen, damit die Produktion auch dann stimmt,
  // wenn der Browser den Timer (z. B. im Hintergrund-Tab) verlangsamt
  // Während der Startanimation ruht das Spiel noch
  if (!introRunning) {
    // Produktionsboosts (Goldfische) wirken genau für den Teil des Zeitraums,
    // in dem sie aktiv waren – auch wenn einer mitten im Takt beginnt oder endet
    const baseRate = getBitsPerSecond();
    const active = getActivityMultiplier(advanceActivity(now)); // Mittel seit dem letzten Takt
    const produced = baseRate * getBoostedSeconds(previous, now) * active;
    state.bits += produced;
    state.stats.totalEarned += produced;
    gainXp(produced);
    // Was ein Boost zusätzlich bringt, zählt für die Bits-Anzeige als Gewinn
    // (ein großer Jackpot lässt die Zahl pulsieren, normale Produktion nicht)
    noteBitsGain(produced - baseRate * secondsPassed * active);
    state.stats.playTime += secondsPassed;
    updateCustomers(secondsPassed, now); // Kunden am Patchpanel: Rubys und Downloads
    checkBlueMilestones(); // Blue Rubys für erreichte Meilensteine (blueruby.js)
  }

  // Abgelaufene Boosts einzeln entfernen, Countdowns der übrigen aktualisieren
  if (state.boosts.length > 0) updateBoosts(now);

  updateOrders(now); // Auftragsbrett: Fortschritt, Countdowns, Nachschub
  updateGarageLife(); // Datenfluss, Monitor, Himmel und Katze in der Garage
  updateRenovation();
  updateBaron(now); // Telefon: Don Bytero (baron.js)
  updateHall();
  if (isInCellar()) updateCellarHeat();
  updateCustomersUi();
  updateCableTray();
  renderActivity();
  updateBase();         // Basis: Knopf, Garage im Spielbereich
  updateAchievements(); // Kapitel 2: Errungenschaften prüfen

  updateUI();
  updateHeat(); // Überhitzung (nur Optik)
  updateCatTimer(now); // Winkekatze: Countdown bis zum nächsten Spin
  updateWheelButton(now); // Energy Wheel: Countdown am Spin-Button (nur wenn offen)
  updateAdminPanel();  // Bestand im Admin-Panel (nur wenn offen)
  updateNewContent(); // "!"-Hinweise auf neue Inhalte
  updateAnimPause(); // Leistung: Animationen in unsichtbaren Bereichen anhalten
}

// Leistung: Bereiche, die nur ausgeblendet werden (durchsichtig oder unsichtbar,
// aber noch da), halten ihre Animationen an (.anim-paused, leistung.css).
// Geschlossene Pop-ups (.modal) und Teile des Hallenbilds regelt das CSS allein.
const ANIM_PAUSE_EL = ['upgrades-window', 'level-roadmap', 'shelf-panel', 'side-menu']
  .map((id) => document.getElementById(id)).filter(Boolean);
function updateAnimPause() {
  if (typeof Element.prototype.checkVisibility !== 'function') return;
  ANIM_PAUSE_EL.forEach((el) => {
    const hidden = !el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (el.classList.contains('anim-paused') !== hidden) el.classList.toggle('anim-paused', hidden);
  });
}

/* ---------- Klick-Tempo (gemeinsame Grundlage beider Effekte) ---------- */

/*
 * Klicks der letzten Sekunde, gezählt in 10 Fächern à 100 ms. Speicher und
 * Rechenaufwand bleiben gleich – egal ob 2 oder 2.000 Klicks pro Sekunde.
 */
const CLICK_BUCKET_MS = 100;
const CLICK_BUCKETS = 10;    // 10 × 100 ms = 1 Sekunde
const clickBuckets = new Array(CLICK_BUCKETS).fill(0);
let clickBucketIndex = 0;    // laufende Nummer des aktuellen Fachs

function advanceClickBuckets(now) {
  const index = Math.floor(now / CLICK_BUCKET_MS);
  if (index - clickBucketIndex >= CLICK_BUCKETS) {
    clickBuckets.fill(0);
  } else {
    for (let i = clickBucketIndex + 1; i <= index; i++) clickBuckets[i % CLICK_BUCKETS] = 0;
  }
  if (index > clickBucketIndex) clickBucketIndex = index;
}

function recordClickTime(now) {
  advanceClickBuckets(now);
  clickBuckets[clickBucketIndex % CLICK_BUCKETS] += 1;
}

// Klicks pro Sekunde (gleitend über die letzte Sekunde)
function getClicksPerSecond(now = performance.now()) {
  advanceClickBuckets(now);
  let sum = 0;
  for (let i = 0; i < CLICK_BUCKETS; i++) sum += clickBuckets[i];
  return sum;
}

/* ---------- Überhitzung: Logik ----------
 * Rein optischer Zustand – verändert keine Bits, Klicks oder Speicherstände.
 * "Schnell" heißt: mindestens FAST_CPS Klicks pro Sekunde. Erst nach
 * HEAT_DELAY Sekunden durchgehend schnellem Klicken steigt die Hitze, und
 * zwar umso schneller, je höher das Tempo ist. Sonst kühlt der Switch ab –
 * wie echtes Material: heiß zunächst zügig, dann immer langsamer (von voll
 * heiß bis kalt ca. 19 s).
 */
const FAST_CPS = 5;          // ab so vielen Klicks/s gilt das Klicken als schnell
const HEAT_DELAY = 10;       // Sekunden schnelles Klicken, bevor das Glühen beginnt
const HEAT_RISE = 0.028;     // Hitze pro Sekunde bei genau FAST_CPS (bis 1 = glühend)
const HEAT_COOL = 0.07;      // Grundrate der Abkühlung pro Sekunde
const HEAT_COOL_FLOOR = 0.4; // Abkühlung = HEAT_COOL × (0,4 + 0,9 × Hitze): heiß schneller, am Ende sanft
const FAST_TIME_DECAY = 3;   // kurze Tempo-Einbrüche bauen die Vorlaufzeit nur langsam ab

const heat = {
  level: 0,      // 0 … 1
  fastTime: 0,   // Sekunden (nahezu) durchgehend schnelles Klicken
  lastUpdate: performance.now(),
};

// Wird regelmäßig aufgerufen (Spiel-Takt); dt wird aus der echten Zeit berechnet
function updateHeat(now = performance.now()) {
  // Begrenzen, damit ein langer Hintergrund-Tab keine Sprünge verursacht
  const dt = Math.min(1, Math.max(0, (now - heat.lastUpdate) / 1000));
  heat.lastUpdate = now;

  const cps = getClicksPerSecond(now);
  const fast = cps >= FAST_CPS;

  if (fast) {
    heat.fastTime = Math.min(HEAT_DELAY + 60, heat.fastTime + dt);
  } else {
    heat.fastTime = Math.max(0, heat.fastTime - dt * FAST_TIME_DECAY);
  }

  if (fast && heat.fastTime >= HEAT_DELAY) {
    // schnelleres Klicken = schnelleres Aufheizen
    heat.level += dt * HEAT_RISE * (cps / FAST_CPS);
  } else {
    heat.level -= dt * HEAT_COOL * (HEAT_COOL_FLOOR + 0.9 * heat.level);
  }
  heat.level = Math.min(1, Math.max(0, heat.level));

  renderHeat();
  spawnEmbers(dt);
}

/* ---------- Überhitzung: Optik ---------- */

// Farbverlauf der Hitze: Cyan -> Gelb -> Orange -> Rot
const HEAT_COLORS = [
  { at: 0, rgb: [34, 211, 238] },
  { at: 0.35, rgb: [250, 204, 21] },
  { at: 0.7, rgb: [249, 115, 22] },
  { at: 1, rgb: [239, 50, 50] },
];

function getHeatColor(level) {
  for (let i = 1; i < HEAT_COLORS.length; i++) {
    const a = HEAT_COLORS[i - 1];
    const b = HEAT_COLORS[i];
    if (level <= b.at) {
      const t = (level - a.at) / (b.at - a.at);
      return a.rgb.map((c, k) => Math.round(c + (b.rgb[k] - c) * t));
    }
  }
  return HEAT_COLORS[HEAT_COLORS.length - 1].rgb;
}

// Hitze-Werte werden am Switch-Rahmen gesetzt und an alle Ebenen vererbt
// (Glutsaum, Glutnester, Lüftungsschlitze, Hitzeschimmer – siehe style.css)
let lastHeatRender = -1;

function renderHeat() {
  const level = heat.level;
  if (Math.abs(level - lastHeatRender) < 0.002 && !(level === 0 && lastHeatRender !== 0)) return;
  lastHeatRender = level;

  wrapperEl.style.setProperty('--heat', level.toFixed(3));
  wrapperEl.style.setProperty('--heat-rgb', getHeatColor(level).join(', '));
  // Kern der Glutnester ist heißer als die Umgebung (eilt in der Farbe voraus)
  wrapperEl.style.setProperty('--heat-core-rgb', getHeatColor(Math.min(1, level * 1.35 + 0.06)).join(', '));
  wrapperEl.classList.toggle('is-warm', level > 0.02);
  wrapperEl.classList.toggle('is-hot', level > 0.7);
}

// Glutfunken: steigen bei großer Hitze vereinzelt aus den Lüftungsschlitzen
const EMBER_FROM = 0.5;   // ab dieser Hitze
const EMBER_RATE = 12;    // Funken pro Sekunde bei voller Hitze
const EMBER_MAX = 24;     // höchstens so viele gleichzeitig
let emberDebt = 0;

function spawnEmbers(dt) {
  if (heat.level <= EMBER_FROM || reduceMotion.matches || document.hidden) {
    emberDebt = 0;
    return;
  }
  emberDebt += dt * EMBER_RATE * ((heat.level - EMBER_FROM) / (1 - EMBER_FROM));
  while (emberDebt >= 1) {
    emberDebt -= 1;
    if (effectsEl.querySelectorAll('.heat-ember').length < EMBER_MAX) spawnEmber();
  }
}

function spawnEmber() {
  const width = switchEl.offsetWidth;
  const x = 26 + Math.random() * (width - 52);
  const y = switchEl.offsetTop + 9;
  const size = 1.6 + Math.random() * 2.2;
  const ember = document.createElement('span');
  ember.className = 'heat-ember';
  ember.style.left = `${x}px`;
  ember.style.top = `${y}px`;
  ember.style.setProperty('--size', `${size.toFixed(1)}px`);
  ember.style.setProperty('--ember-rgb', getHeatColor(Math.min(1, heat.level * 0.85 + 0.15)).join(', '));
  effectsEl.appendChild(ember);
  const rise = 26 + Math.random() * 30;
  const drift = (Math.random() - 0.5) * 26;
  const animation = ember.animate(
    [
      { opacity: 0, transform: 'translate(-50%, 0) scale(0.6)' },
      { opacity: 1, transform: `translate(calc(-50% + ${drift * 0.3}px), ${-rise * 0.3}px) scale(1)`, offset: 0.2 },
      { opacity: 0.8, transform: `translate(calc(-50% + ${drift * -0.2}px), ${-rise * 0.7}px) scale(0.8)`, offset: 0.65 },
      { opacity: 0, transform: `translate(calc(-50% + ${drift}px), ${-rise}px) scale(0.3)` },
    ],
    { duration: 1100 + Math.random() * 900, easing: 'cubic-bezier(0.3, 0.5, 0.5, 1)' }
  );
  animation.finished.then(() => ember.remove(), () => ember.remove());
}
/* ---------- Matrix-Regen (rein optisch) ----------
 * Eine einzige Canvas statt vieler DOM-Elemente. Die Zeichen leben in einem
 * Array, das hart begrenzt ist; die Zeichenschleife läuft nur, solange
 * Zeichen unterwegs sind.
 */
const MATRIX_MAX = 320;            // höchstens so viele Zeichen gleichzeitig
const MATRIX_PER_CLICK_MAX = 12;   // Obergrenze neuer Zeichen pro Klick
const MATRIX_COLORS = ['34, 211, 238', '52, 211, 153', '165, 243, 252'];

const matrixCanvas = document.getElementById('matrix-rain');
const matrixCtx = matrixCanvas.getContext('2d');
const matrixDrops = [];
let matrixFrame = null;
let matrixLastTime = 0;
let matrixWidth = 0;
let matrixHeight = 0;

function resizeMatrix() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  matrixWidth = window.innerWidth;
  matrixHeight = window.innerHeight;
  matrixCanvas.width = Math.round(matrixWidth * dpr);
  matrixCanvas.height = Math.round(matrixHeight * dpr);
  matrixCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  matrixSprites.clear(); // andere Auflösung: Zeichen neu schreiben
}

const MATRIX_PER_FRAME_MAX = 24;   // Obergrenze neuer Zeichen pro Bildschirm-Frame
const CELLAR_MATRIX_COLORS = ['56, 189, 248', '125, 211, 252', '186, 230, 253'];

// Neue Zeichen: mehr, je schneller geklickt wird ("clicks" = Klicks seit dem letzten Frame)
function spawnMatrixDrops(cps, clicks = 1) {
  if (reduceMotion.matches) return;

  // langsam: 1–2 Zeichen pro Klick, sehr schnell: bis zu 12 pro Klick
  const perClick = Math.min(MATRIX_PER_CLICK_MAX, Math.max(1, Math.round(Math.random() + cps * 0.9)));
  const wanted = Math.min(MATRIX_PER_FRAME_MAX, perClick * clicks);
  const count = Math.min(wanted, MATRIX_MAX - matrixDrops.length);
  // Farben der aktuellen Farbwelt (folgt dem Hintergrund, siehe applySwitchTheme)
  const inBase = document.body.dataset.switchModel === 'garage';
  const theme = (SWITCH_MODELS[inBase ? 'racky1' : document.body.dataset.switchModel] || {}).theme || {};
  const colors = inBase && getShownSite() !== 'garage' ? CELLAR_MATRIX_COLORS : theme.matrixColors || MATRIX_COLORS;
  const alphaFactor = theme.matrixAlpha || 1;

  for (let i = 0; i < count; i++) {
    const depth = Math.random(); // 0 = weit hinten (klein, langsam, blass), 1 = vorne
    const size = 11 + depth * 15;
    matrixDrops.push({
      x: Math.random() * matrixWidth,
      y: -size - Math.random() * 60,
      size,
      speed: 100 + depth * 260 + Math.random() * 60,     // px pro Sekunde
      alpha: (0.07 + depth * 0.2 + Math.random() * 0.05) * alphaFactor, // dezent transparent
      char: Math.random() < 0.5 ? '0' : '1',
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }

  if (!matrixFrame && matrixDrops.length) {
    matrixLastTime = performance.now();
    matrixFrame = requestAnimationFrame(drawMatrix);
  }
}

// Jedes Zeichen wird je Größe und Farbe nur einmal geschrieben und danach als
// fertiges Bild gestempelt: Schrift setzen und Text zeichnen ist in jedem Bild zu teuer
const MATRIX_SPRITES_MAX = 400;
const matrixSprites = new Map();

function getMatrixSprite(char, size, color) {
  const key = `${char}${size}|${color}`;
  let sprite = matrixSprites.get(key);
  if (sprite) return sprite;
  if (matrixSprites.size >= MATRIX_SPRITES_MAX) matrixSprites.clear();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(size * 0.8 * dpr);
  canvas.height = Math.ceil(size * 1.3 * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.font = `${size}px Consolas, "Courier New", monospace`;
  ctx.fillStyle = `rgb(${color})`;
  ctx.fillText(char, 0, size);
  sprite = { canvas, w: canvas.width / dpr, h: canvas.height / dpr, base: size };
  matrixSprites.set(key, sprite);
  return sprite;
}

function stampMatrix(char, size, color, alpha, x, y) {
  const sprite = getMatrixSprite(char, size, color);
  matrixCtx.globalAlpha = alpha;
  matrixCtx.drawImage(sprite.canvas, x, y - sprite.base, sprite.w, sprite.h);
}

function drawMatrix(time) {
  const dt = Math.min(0.05, Math.max(0, (time - matrixLastTime) / 1000));
  matrixLastTime = time;
  matrixCtx.clearRect(0, 0, matrixWidth, matrixHeight);

  for (let i = matrixDrops.length - 1; i >= 0; i--) {
    const d = matrixDrops[i];
    d.y += d.speed * dt;

    // Unten angekommen: entfernen (letztes Element nach vorne holen, ohne Lücken)
    if (d.y - d.size > matrixHeight) {
      matrixDrops[i] = matrixDrops[matrixDrops.length - 1];
      matrixDrops.pop();
      continue;
    }

    // gelegentlich kippt ein Bit – typischer "Datenstrom"-Look
    if (Math.random() < 0.015) d.char = d.char === '0' ? '1' : '0';

    // kurzer, blasser Schweif über dem Zeichen + das Zeichen selbst
    const size = Math.round(d.size);
    stampMatrix(d.char === '0' ? '1' : '0', size, d.color, d.alpha * 0.35, d.x, d.y - d.size * 1.1);
    stampMatrix(d.char, size, d.color, d.alpha, d.x, d.y);
  }
  matrixCtx.globalAlpha = 1;

  matrixFrame = matrixDrops.length ? requestAnimationFrame(drawMatrix) : null;
}

// Klick-Tempo und Matrix-Regen werden über registerClick() / flushClickVisuals() versorgt
function initClickEffects() {
  resizeMatrix();
  window.addEventListener('resize', resizeMatrix);
}

/* ---------- Gadget: Winkekatze (Pop-up "WinkeKatze") ----------
 * Die Katze hat ein Fach im Gadget-Regal (siehe "Gadget-Regal"). Dort läuft
 * ein 3-Minuten-Countdown. Ist er abgelaufen, leuchtet ihr Logo golden; ein
 * Klick auf das Fach öffnet dann das Pop-up "WinkeKatze" mit fünf Walzen.
 * Gespeichert wird der Zeitpunkt, ab dem die Katze wieder bereit ist
 * (state.catReadyAt) – so stimmt der Countdown auch nach dem Neuladen.
 */
const CAT_COOLDOWN = 3 * 60 * 1000; // ms bis zum nächsten Spin (ohne Errungenschaften)
// Wartezeit mit Errungenschafts-Bonus (z. B. "Home sweet Home": 10 % kürzer)
function getCatCooldown() { return CAT_COOLDOWN * (1 - getAchievementBonus('cooldown')); }
const SLOT_REELS = 5;               // fünf Walzen pro Spin
const SLOT_WIN_CHANCE = 0.4;        // je Walze 40 % Katzenpfote, 60 % Stein
const SLOT_FIRST_STOP = 560;        // ms bis die erste Walze stoppt
const SLOT_STOP_GAP = 300;          // ms zwischen zwei Stopps (kurze Pause)
const SLOT_CELL_MS = 34;            // ms pro vorbeilaufendem Symbol (= Drehtempo)
const SLOT_MAX_ZOOM = 1.6;          // Zoom des Pop-ups bei 5 Treffern (falls Platz ist)
// Anteil am Maximal-Zoom je Trefferzahl: jeder weitere Treffer springt stärker
const SLOT_ZOOM_CURVE = [0, 0.1, 0.24, 0.42, 0.66, 1];
const PAW_BOOST_PER_HIT = 5;        // jede Pfote zählt als 5x (3 Pfoten = 15x)
const JACKPOT_MULTIPLIER = 50;      // zusätzlicher Boost bei 5 Pfoten (Dauer 10 s, siehe BOOST_TYPES)
const JACKPOT_FX_MS = 6000;         // so lange läuft der bunte Jackpot-Effekt
const SLOT_JACKPOT_CHANCE = 0.1;    // allgemeine Jackpot-Chance pro Spin (vor den 50/50-Walzen geprüft)
const SLOT_WIN_SHOW_MS = 1700;      // so lange bleibt ein normaler Gewinn sichtbar (ab Stillstand der letzten Walze), dann schließt das Pop-up
const SLOT_JACKPOT_SHOW_MS = 2800;  // Jackpot kurz mit Animation zeigen, dann schließt das Pop-up
const SLOT_SPARKS_MAX = 60;         // höchstens so viele Funken gleichzeitig

const slotModalEl = document.getElementById('slot-modal');
const slotCardEl = slotModalEl.querySelector('.slot-card');
const slotReelsEl = document.getElementById('slot-reels');
const slotHitsEl = document.getElementById('slot-hits');
const slotMultEl = document.getElementById('slot-mult');
const slotFlashEl = document.getElementById('slot-flash');
const slotRaysEl = slotModalEl.querySelector('.jackpot-rays');
const slotCounterEl = document.getElementById('slot-counter');
const slotJackpotEl = document.getElementById('slot-jackpot');
const slotResultEl = document.getElementById('slot-result');
const slotSpinEl = document.getElementById('slot-spin');
const slotFirstEl = document.getElementById('slot-first');

// Symbole (kleine Inline-Grafiken, die Farben kommen aus style.css)
const SLOT_SYMBOLS = {
  paw: {
    name: 'Katzenpfote',
    svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="42" rx="15" ry="13"/><ellipse cx="14" cy="27" rx="6.5" ry="8.5" transform="rotate(-20 14 27)"/><ellipse cx="25" cy="16" rx="6.5" ry="9"/><ellipse cx="39" cy="16" rx="6.5" ry="9"/><ellipse cx="50" cy="27" rx="6.5" ry="8.5" transform="rotate(20 50 27)"/></svg>',
  },
  stone: {
    name: 'Stein',
    svg: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M12 42 L18 22 L34 14 L50 20 L56 38 L46 52 L22 54 Z"/><path class="stone-shade" d="M34 14 L50 20 L56 38 L46 52 L38 34 Z"/><path class="stone-line" d="M24 30 L32 36 M40 26 L44 30" fill="none"/></svg>',
  },
};

const slot = {
  spinning: false,
  forceJackpot: false, // Admin Panel: nächster Spin ist ein Jackpot
  token: 0,       // Nummer des laufenden Spins (alte Animationen erkennen)
  reels: [],      // je Walze: { window, strip, animation }
  hits: 0,
  results: [],    // Ergebnisse des laufenden Spins (für die Anzeige)
  zoom: 1,        // aktuelle Zoomstufe des Pop-ups
  zoomAnimation: null,
  fxTimers: [],   // Timer des Jackpot-Effekts (werden beim Beenden gelöscht)
  closeTimer: null, // automatisches Schließen nach einem Gewinn
  shownButton: '',
};

// Gadget-Hook (beim Laden, nach dem Kauf, nach dem Löschen). Das Fach im
// Gadget-Regal blendet syncShelf() ein und aus.
function applyLuckyCat(owned) {
  if (!owned) return;
  if (state.catFirstBonus === 'none') {
    // Allererstes Freischalten: sofort bereit, und der erste Spin garantiert
    // mindestens eine Pfote (Anspruch wird gespeichert, siehe spinSlot)
    state.catFirstBonus = 'pending';
    state.catReadyAt = Date.now();
  } else if (state.catReadyAt === null) {
    // älterer Spielstand ohne Countdown: Countdown startet bei 03:00
    state.catReadyAt = Date.now() + getCatCooldown();
  }
}

function initLuckyCat() {
  slotSpinEl.addEventListener('click', spinSlot);
  buildSlotReels();
}

// Fünf Walzen anlegen, jede zeigt zu Beginn ein zufälliges Symbol
function buildSlotReels() {
  slotReelsEl.replaceChildren();
  slot.reels = [];
  for (let i = 0; i < SLOT_REELS; i++) {
    const windowEl = document.createElement('div');
    windowEl.className = 'slot-window';
    const strip = document.createElement('div');
    strip.className = 'slot-strip';
    windowEl.appendChild(strip);
    slotReelsEl.appendChild(windowEl);
    const reel = { window: windowEl, strip, animation: null };
    fillReel(reel, [Math.random() < 0.5 ? 'paw' : 'stone']);
    slot.reels.push(reel);
  }
}

// Walze mit Symbolen füllen (das letzte Symbol ist das sichtbare Ergebnis)
function fillReel(reel, symbols) {
  reel.strip.replaceChildren(...symbols.map((key) => {
    const cell = document.createElement('div');
    cell.className = `slot-cell slot-${key}`;
    cell.innerHTML = SLOT_SYMBOLS[key].svg;
    return cell;
  }));
}

function isCatReady(now = Date.now()) {
  return hasGadget('luckyCat') && state.catReadyAt !== null && now >= state.catReadyAt
    && !slot.spinning && !state.catSpin;
}

// Restzeit des Countdowns in ms (0 = bereit). null, solange ein Spin läuft –
// dann gibt es keinen Countdown (er startet erst nach dem Spin neu).
// Ohne Countdown (Katze noch nie freigeschaltet) zählt die volle Wartezeit,
// die beim Freischalten beginnen würde.
function getCatCooldownRemaining(now = Date.now()) {
  if (slot.spinning || state.catSpin) return null;
  if (state.catReadyAt === null) return getCatCooldown();
  return Math.max(0, state.catReadyAt - now);
}

// Admin: Countdown sofort beenden. Setzt nur den gespeicherten Bereit-Zeitpunkt
// auf "jetzt" – Katze, Slot und Speichern arbeiten damit wie gewohnt weiter.
// Funktioniert auch, wenn die Katze (noch) nicht freigeschaltet ist: dann ist
// sie beim Freischalten sofort bereit.
function skipCatCooldown() {
  if (getCatCooldownRemaining() === null) return false; // während eines Spins nicht
  state.catReadyAt = Date.now();
  saveGame();
  updateCatTimer(Date.now());
  return true;
}

// Klick auf das Katzenfach: bereit -> Regal schließen und Slot öffnen,
// sonst nur ein kurzes "noch nicht"-Wackeln des Fachs
function onCatClick() {
  if (isCatReady()) {
    playSound('catMeow');
    closeShelf();
    openSlot();
  } else {
    nudgeShelfSlot('luckyCat');
  }
}

// Status für das Katzenfach im Gadget-Regal (Countdown in Echtzeit)
function getCatShelfStatus(now) {
  if (slot.spinning || state.catSpin) {
    return { label: 'WinkeKatze', value: 'Dreht …', tone: 'busy', progress: null, title: 'WinkeKatze: Slot dreht gerade' };
  }
  if (isCatReady(now)) {
    return { label: 'WinkeKatze', value: 'Bereit!', tone: 'ready', progress: 1, title: 'WinkeKatze bereit – klicken zum Drehen' };
  }
  const remaining = getCatCooldownRemaining(now);
  const ms = remaining === null ? getCatCooldown() : remaining;
  const countdown = formatCountdown(Math.max(0, Math.ceil(ms / 1000)));
  const boosted = state.boosts.some((boost) => (boost.type === 'catPaw' || boost.type === 'catJackpot') && boost.endsAt > now);
  return {
    label: boosted ? 'Boost aktiv · Spin in' : 'Nächster Spin',
    value: countdown,
    tone: boosted ? 'active' : 'idle',
    progress: 1 - ms / getCatCooldown(),
    title: `WinkeKatze: nächster Spin in ${countdown}`,
  };
}

// Im Spieltakt: SPIN-Button im offenen Slot und Status im Gadget-Regal
function updateCatTimer(now) {
  if (openModalEl === slotModalEl && state.catReadyAt !== null) updateSlotButton(now);
  updateShelf(now);
}

// 180 -> "03:00"
function formatCountdown(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// SPIN-Button: während des Spins gesperrt, danach bis zum Ende des Countdowns
// gesperrt (mit Restzeit), sobald die Katze wieder bereit ist: frei
function updateSlotButton(now = Date.now()) {
  let text = 'SPIN';
  let disabled = false;
  if (slot.spinning) {
    text = 'Dreht …';
    disabled = true;
  } else if (!isCatReady(now)) {
    text = `Nächster Spin ${formatCountdown(Math.max(0, Math.ceil((state.catReadyAt - now) / 1000)))}`;
    disabled = true;
  }
  if (text === slot.shownButton && slotSpinEl.disabled === disabled) return;
  slot.shownButton = text;
  slotSpinEl.textContent = text;
  slotSpinEl.disabled = disabled;
  slotSpinEl.classList.toggle('is-waiting', disabled);
}

/* ---------- Slot der WinkeKatze ---------- */

// Pop-up öffnen: normale Zoomstufe, Zähler und Anzeige zurücksetzen
function openSlot() {
  if (slot.spinning) return;
  resetSlotView();
  openModal(slotModalEl);
  onCatSlotOpen(); // Katzenmusik (ton.js)
  slotSpinEl.focus({ preventScroll: true });
}

function resetSlotView() {
  clearSlotAutoClose();
  slot.hits = 0;
  stopJackpotFx();
  setSlotTension(0, false); // Zoom zurück auf den Ausgangswert
  slotModalEl.classList.remove('is-win', 'is-lose', 'is-jackpot', 'is-spinning');
  slotHitsEl.textContent = '0';
  slotMultEl.textContent = '';
  slotResultEl.textContent = '';
  slotJackpotEl.hidden = true;
  slot.reels.forEach((reel) => reel.window.classList.remove('is-hit', 'is-miss'));
  slotFirstEl.hidden = state.catFirstBonus !== 'pending'; // Hinweis auf den Erst-Bonus
  slot.shownButton = '';
  updateSlotButton();
}

// Größter Zoom, bei dem die Karte noch vollständig ins Fenster passt
function getSlotFitZoom() {
  const width = slotCardEl.offsetWidth || 1;   // offsetWidth ignoriert den Zoom
  const height = slotCardEl.offsetHeight || 1;
  // 32 px Rand: Platz für das kurze Jackpot-Rütteln (±6 px)
  return Math.max(1, Math.min((window.innerWidth - 32) / width, (window.innerHeight - 32) / height));
}

// Spannung 0 … 5 Treffer: Zoom und goldenes Leuchten des Pop-ups.
// Jeder Treffer löst einen Zoomsprung aus, der kurz über das Ziel hinaus-
// schießt und dann einrastet; bei 5 Treffern mit langem Höhepunkt.
// Ziel und Höhepunkt bleiben immer innerhalb des Fensters (nichts wird abgeschnitten).
function setSlotTension(hits, animate = true) {
  const fit = getSlotFitZoom();
  const maxZoom = Math.min(SLOT_MAX_ZOOM, fit);
  // Auf 3 Stellen gerundet – genau der Wert, den auch --zoom bekommt: so
  // endet der Zoomsprung exakt auf der Ruhegröße (kein Mini-Sprung am Ende)
  const target = Number((1 + (maxZoom - 1) * SLOT_ZOOM_CURVE[hits]).toFixed(3));
  // Start = die GERADE SICHTBARE Größe. Läuft der Sprung des vorigen Treffers
  // noch (Walzen stoppen alle 300 ms, ein Sprung dauert bis zu 1,1 s), steht
  // die Karte gerade irgendwo zwischen Höhepunkt und Ziel. Früher startete
  // der neue Sprung beim gespeicherten Ziel des vorigen Treffers – die Karte
  // schrumpfte dadurch für einen Frame sichtbar, am stärksten beim 5. Treffer
  // (Jackpot) direkt vor dem großen Zoom.
  const shown = parseFloat(getComputedStyle(slotCardEl).scale);
  const previous = Number.isFinite(shown) ? shown : (slot.zoom || 1);
  slot.zoom = target;

  slotModalEl.style.setProperty('--tension', (hits / SLOT_REELS).toFixed(2));
  slotModalEl.style.setProperty('--zoom', target.toFixed(3));

  if (slot.zoomAnimation) {
    slot.zoomAnimation.cancel();
    slot.zoomAnimation = null;
  }
  if (!animate || reduceMotion.matches || hits === 0) return;

  const isJackpot = hits === SLOT_REELS;
  // Höhepunkt: je mehr Treffer, desto stärker – aber nie größer als das Fenster
  const peak = Math.min(fit, target + (isJackpot ? 0.18 : 0.03 + hits * 0.025));
  const keyframes = isJackpot
    ? [
      { scale: `${previous}` },
      { scale: `${peak}`, offset: 0.3 },
      { scale: `${peak}`, offset: 0.55 },  // kurz auf dem Höhepunkt halten
      { scale: `${target}` },
    ]
    : [
      { scale: `${previous}` },
      { scale: `${peak}`, offset: 0.4 },
      { scale: `${target}` },
    ];
  slot.zoomAnimation = slotCardEl.animate(keyframes, {
    duration: isJackpot ? 1100 : 320 + hits * 60,
    easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
  });
}

function spinSlot() {
  // Nur ein Spin pro Aktivierung; während der Animation gesperrt
  if (slot.spinning || !isCatReady()) return;

  // Alle fünf Ergebnisse stehen sofort fest – jede Walze einzeln mit 50 % –
  // und werden gespeichert. "granted" zählt, wie viele Walzen schon
  // ausgewertet (und ggf. belohnt) wurden: so gibt es keine doppelten
  // Belohnungen, auch nicht nach einem Neuladen mitten im Spin.
  // Zuerst (unsichtbar, vor jeder Animation) die allgemeine Jackpot-Chance:
  // 10 % pro Spin -> alle fünf Walzen zeigen eine Pfote. Sonst normaler Spin
  // mit 50/50 je Walze (dabei kann es wie bisher auch zufällig 5/5 geben).
  const forcedJackpot = slot.forceJackpot || Math.random() < SLOT_JACKPOT_CHANCE; // forceJackpot: Admin Panel
  slot.forceJackpot = false;
  const rolled = [];
  for (let i = 0; i < SLOT_REELS; i++) {
    rolled.push(forcedJackpot || Math.random() < SLOT_WIN_CHANCE ? 'paw' : 'stone');
  }
  // Erster Spin nach dem Freischalten: mindestens eine Pfote (ein regulärer
  // Treffer, belohnt wie jeder andere). Der Anspruch wird im selben Schritt
  // als eingelöst gespeichert – Neuladen oder erneutes Öffnen nutzt ihn nicht noch einmal.
  if (state.catFirstBonus === 'pending') {
    if (!rolled.includes('paw')) rolled[Math.floor(Math.random() * SLOT_REELS)] = 'paw';
    state.catFirstBonus = 'used';
  }
  // Ab hier unveränderlich: Anzeige und Belohnung lesen dieselben Ergebnisse
  const results = Object.freeze(rolled);
  state.catSpin = { results: results.slice(), granted: 0 };
  saveGame();

  resetSlotView();
  slot.results = results;
  slot.spinning = true;
  slot.token += 1;
  slotModalEl.classList.add('is-spinning');
  updateSlotButton();
  updateCatTimer(Date.now());

  // Alle Walzen starten gleichzeitig und stoppen nacheinander. Die Bewegung
  // läuft als Web-Animation (transform) auf der Grafikkarte und blockiert die
  // Klickverarbeitung des Hauptspiels nicht.
  const fast = reduceMotion.matches;
  const token = slot.token;
  slot.reels.forEach((reel, index) => {
    const duration = fast ? 150 + index * 90 : SLOT_FIRST_STOP + index * SLOT_STOP_GAP;
    const current = reel.strip.lastElementChild && reel.strip.lastElementChild.classList.contains('slot-paw') ? 'paw' : 'stone';
    const count = Math.max(4, Math.round(duration / SLOT_CELL_MS));
    const symbols = [current];
    for (let i = 1; i < count - 1; i++) symbols.push((i + index) % 2 === 0 ? 'paw' : 'stone');
    symbols.push(results[index]);
    fillReel(reel, symbols);

    // Höhe eines Symbols exakt messen (offsetHeight: ohne Zoom/transform).
    // Früher: Fensterhöhe ohne Rahmen (4 px kleiner) – die Walze blieb dadurch
    // ein Stück vor dem Ergebnis stehen (z. B. auf einem Stein) und sprang
    // beim Stopp auf das echte Ergebnis.
    const cell = reel.strip.firstElementChild.offsetHeight;
    const distance = (symbols.length - 1) * cell;
    if (reel.animation) reel.animation.cancel();
    reel.animation = reel.strip.animate(
      [
        { transform: 'translateY(0)', easing: 'linear' },
        { transform: `translateY(${-distance * 0.86}px)`, offset: 0.72, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { transform: `translateY(${-distance - cell * 0.12}px)`, offset: 0.92, easing: 'ease-in-out' },
        { transform: `translateY(${-distance}px)` },
      ],
      { duration, fill: 'forwards' }
    );
    reel.animation.finished.then(() => onReelStop(index, token), () => {});
  });
}

// Eine Walze ist stehen geblieben: auswerten, Zähler und Spannung erhöhen
function onReelStop(index, token) {
  if (token !== slot.token || !slot.spinning) return;
  const reel = slot.reels[index];

  // Walze auf dem Ergebnis stehen lassen (ohne laufende Animation)
  if (reel.animation) {
    reel.animation.cancel();
    reel.animation = null;
  }
  // Sichtbar bleibt genau das feststehende Ergebnis dieser Walze
  fillReel(reel, [slot.results[index]]);

  // Nur anzeigen – belohnt wird einmalig am Ende des Spins (grantSpinRewards)
  const hit = slot.results[index] === 'paw';
  reel.window.classList.add(hit ? 'is-hit' : 'is-miss');

  if (hit) {
    slot.hits += 1;
    slotHitsEl.textContent = String(slot.hits);
    slotMultEl.textContent = `= ${slot.hits * PAW_BOOST_PER_HIT}x`;
    setSlotTension(slot.hits);
    if (!reduceMotion.matches) {
      // Die Zähler-Pille leuchtet auf, nur die Zahl springt groß heraus.
      // (Früher wurde die ganze Pille auf 135 % vergrößert – auf schmalen
      // Bildschirmen ragte sie dabei über den Kartenrand.)
      slotCounterEl.animate(
        [{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)', offset: 0.3 }, { filter: 'brightness(1)' }],
        { duration: 420, easing: 'ease-out' }
      );
      slotHitsEl.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.6)', offset: 0.3 }, { transform: 'scale(1)' }],
        { duration: 420, easing: 'ease-out' }
      );
      reel.window.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(1)' }],
        { duration: 360, easing: 'ease-out' }
      );
      spawnSlotSparks(reel.window, 6 + slot.hits * 2);
    }
  }

  onCatReelStop(hit, slot.hits, slot.results.every((r) => r === 'paw')); // Ton (ton.js)
  if (index === SLOT_REELS - 1) finishSpin();
}

// Belohnung eines Spins – genau einmal: ein gemeinsamer Pfotenboost
// (5x je Pfote) und bei fünf Pfoten zusätzlich der 777-Jackpot (50x, 10 s).
// Der Spin wird zuerst als erledigt markiert, dann belohnt – so kann nichts
// doppelt vergeben werden. Danach beginnt der Countdown erneut.
// Gibt { hits, jackpot } zurück.
function grantSpinRewards() {
  const pending = state.catSpin;
  if (!pending) return { hits: 0, jackpot: false };
  // "granted" > 0 gibt es nur bei Spielständen der Vorversion, in der Walzen
  // einzeln belohnt wurden: diese Walzen werden nicht noch einmal gezählt
  const done = pending.granted || 0;
  const hits = pending.results.slice(done).filter((r) => r === 'paw').length;
  const jackpot = done === 0 && pending.results.length === SLOT_REELS
    && pending.results.every((r) => r === 'paw');

  state.catSpin = null;
  state.catReadyAt = Date.now() + getCatCooldown();
  if (hits > 0) activateBoost('catPaw', hits * PAW_BOOST_PER_HIT);
  if (jackpot) activateBoost('catJackpot', JACKPOT_MULTIPLIER);
  saveGame();
  return { hits, jackpot };
}

// Alle Walzen stehen: belohnen, Gesamtergebnis zeigen, Countdown neu starten
function finishSpin() {
  slot.spinning = false;
  slotModalEl.classList.remove('is-spinning');
  const { jackpot } = grantSpinRewards();
  updateCatTimer(Date.now());
  updateSlotButton();

  const hits = slot.hits;
  if (hits === 0) {
    slotModalEl.classList.add('is-lose');
    slotResultEl.textContent = 'Nur Steine – diesmal leider kein Boost.';
    return;
  }

  slotModalEl.classList.add('is-win');
  slotResultEl.textContent = jackpot
    ? `5 Pfoten! Pfotenboost ${hits * PAW_BOOST_PER_HIT}x (30 s) + 777 JACKPOT 50x (10 s)`
    : `${hits} Pfoten-Treffer · Pfotenboost ${hits * PAW_BOOST_PER_HIT}x Bits/s für 30 s`;

  // Der Boost ist jetzt aktiv (grantSpinRewards). Gewinn kurz zeigen, dann
  // schließt sich das Pop-up von selbst – beim Jackpot nach dem Effekt.
  scheduleSlotAutoClose(jackpot ? SLOT_JACKPOT_SHOW_MS : SLOT_WIN_SHOW_MS);

  if (reduceMotion.matches) {
    if (jackpot) slotJackpotEl.hidden = false;
    return;
  }

  // Gewinnanzeige: Ergebnistext springt golden auf. Höchstens 105 %: der
  // Text ist so breit wie die Karte, mehr würde über den Rand ragen.
  slotResultEl.animate(
    [
      { transform: 'scale(0.6)', opacity: 0, filter: 'brightness(2.2)' },
      { transform: 'scale(1.05)', opacity: 1, filter: 'brightness(1.6)', offset: 0.5 },
      { transform: 'scale(1)', opacity: 1, filter: 'brightness(1)' },
    ],
    { duration: 600, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
  );

  // (Der Zoomsprung des letzten Treffers in setSlotTension ist die Gewinnanimation)
  if (jackpot) {
    // 777-Jackpot: Schriftzug, Regenbogen-Effekte, Funkenregen
    slotModalEl.classList.add('is-jackpot');
    slotJackpotEl.hidden = false;
    startJackpotFx();
    slotJackpotEl.animate(
      [
        { transform: 'scale(0.2) rotate(-8deg)', opacity: 0 },
        { transform: 'scale(1.3) rotate(3deg)', opacity: 1, offset: 0.45 },
        { transform: 'scale(1) rotate(0)', opacity: 1 },
      ],
      { duration: 700, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
    );
    // Rütteln über die eigenen Eigenschaften "translate"/"rotate" – nicht über
    // "transform" mit composite: 'add'. Eine additive transform-Animation kann
    // der Browser nicht auf der Grafikkarte rechnen; sie zwang dadurch auch den
    // gleichzeitig laufenden Jackpot-Zoom ("scale") zwischen Grafikkarte und
    // Hauptthread hin und her – bei der Übergabe blitzte die Karte für einen
    // Frame in falscher (kleiner) Größe auf. So laufen Zoom und Rütteln
    // unabhängig voneinander und vollständig auf der Grafikkarte.
    slotCardEl.animate(
      [
        { translate: '0 0', rotate: '0deg' },
        { translate: '-6px 0', rotate: '-0.6deg', offset: 0.2 },
        { translate: '6px 0', rotate: '0.6deg', offset: 0.4 },
        { translate: '-4px 0', rotate: '0deg', offset: 0.6 },
        { translate: '3px 0', rotate: '0deg', offset: 0.8 },
        { translate: '0 0', rotate: '0deg' },
      ],
      { duration: 520, easing: 'ease-out' }
    );
  } else {
    spawnSlotSparks(slotCounterEl, 8 + hits * 4);
  }
}

// Pop-up nach einem Gewinn automatisch schließen. Der Timer gehört zu genau
// diesem Spin (token): wird vorher von Hand geschlossen, neu geöffnet oder
// ein Spin abgebrochen, wird er gelöscht und schließt nichts mehr.
function scheduleSlotAutoClose(delay) {
  clearSlotAutoClose();
  const token = slot.token;
  slot.closeTimer = setTimeout(() => {
    slot.closeTimer = null;
    if (token === slot.token && !slot.spinning && openModalEl === slotModalEl) closeModal();
  }, delay);
}

function clearSlotAutoClose() {
  if (slot.closeTimer !== null) clearTimeout(slot.closeTimer);
  slot.closeTimer = null;
}

// Funken (teils Pfoten-Form) rund um ein Element; begrenzt und selbst aufräumend.
// rainbow = bunte Regenbogen-Funken (Jackpot), sonst golden.
function spawnSlotSparks(anchor, count, rainbow = false, spread = 1) {
  spawnSparks(slotModalEl, anchor, count, {
    color: rainbow ? () => `hsl(${Math.floor(Math.random() * 360)} 100% 65%)` : null,
    spread,
    symbol: SLOT_SYMBOLS.paw.svg,
  });
}

// Gemeinsamer Funkenregen der Gadget-Pop-ups (WinkeKatze, Energy Wheel):
// Funken fliegen von "anchor" aus in alle Richtungen. host = Pop-up, das die
// Funken aufnimmt (höchstens SLOT_SPARKS_MAX gleichzeitig). color: Funktion,
// die je Funke eine Farbe liefert (sonst die Standardfarbe aus style.css);
// symbol: SVG für jeden vierten Funken (z. B. Pfote, Blitz).
function spawnSparks(host, anchor, count, { color = null, spread = 1, symbol = null } = {}) {
  const rect = anchor.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  for (let i = 0; i < count; i++) {
    if (host.querySelectorAll('.slot-spark').length >= SLOT_SPARKS_MAX) break;
    const spark = document.createElement('span');
    const withSymbol = symbol && i % 4 === 0;
    spark.className = withSymbol ? 'slot-spark is-paw' : 'slot-spark';
    if (withSymbol) spark.innerHTML = symbol;
    if (color) spark.style.setProperty('--spark', color());
    spark.style.left = `${x + (Math.random() - 0.5) * rect.width * 0.8}px`;
    spark.style.top = `${y + (Math.random() - 0.5) * rect.height * 0.6}px`;
    host.appendChild(spark);
    const angle = Math.random() * Math.PI * 2;
    const dist = (50 + Math.random() * 110) * spread;
    spark.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist - 30}px) scale(0.3)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }
    ).finished.then(() => spark.remove(), () => spark.remove());
  }
}

/*
 * 777-Jackpot-Effekt: Regenbogen-Strahlen hinter dem Slot, Lichtblitze,
 * goldener Glanz über der Karte, bunte Funken – und die Winkekatze leuchtet
 * in Regenbogenfarben über dem abgedunkelten Hintergrund.
 * Läuft JACKPOT_FX_MS lang und wird danach (oder beim Schließen) vollständig
 * entfernt: Klassen weg, Timer gestoppt, Funken räumen sich selbst ab.
 */
function startJackpotFx() {
  stopJackpotFx();
  slotModalEl.classList.add('is-777');
  shelfEl.classList.add('is-777'); // Katzenlogo am Regal strahlt über dem Hintergrund

  // Lichtblitze (nur opacity – läuft auf der Grafikkarte)
  slotFlashEl.animate(
    [
      { opacity: 0 }, { opacity: 0.9, offset: 0.06 }, { opacity: 0, offset: 0.2 },
      { opacity: 0.6, offset: 0.32 }, { opacity: 0, offset: 0.48 },
      { opacity: 0.4, offset: 0.62 }, { opacity: 0 },
    ],
    { duration: 1400, easing: 'ease-out' }
  );

  // Mehrere Wellen bunter Funken (die Obergrenze gilt weiterhin)
  const waves = [0, 260, 620, 1100, 1700];
  waves.forEach((delay, i) => {
    slot.fxTimers.push(setTimeout(() => {
      spawnSlotSparks(i % 2 === 0 ? slotReelsEl : slotCardEl, 26, true, 1.6);
    }, delay));
  });

  slot.fxTimers.push(setTimeout(stopJackpotFx, JACKPOT_FX_MS));
}

function stopJackpotFx(fade = false) {
  slot.fxTimers.forEach(clearTimeout);
  slot.fxTimers = [];
  // Beim Schließen: Strahlenkranz in seiner aktuellen Drehung sanft ausblenden,
  // statt ihn im selben Frame zu entfernen (Drehung und Deckkraft sprangen sonst)
  if (fade && slotModalEl.classList.contains('is-777') && !reduceMotion.matches) {
    const style = getComputedStyle(slotRaysEl);
    const fadeOut = slotRaysEl.animate(
      [
        { opacity: style.opacity, transform: style.transform },
        { opacity: 0, transform: style.transform },
      ],
      { duration: 160, easing: 'ease-out', fill: 'forwards' }
    );
    fadeOut.finished.then(() => fadeOut.cancel(), () => {});
  } else if (!fade) {
    // sofortiges Ende (z. B. neuer Spin): ein noch laufendes Ausblenden abbrechen
    slotRaysEl.getAnimations().forEach((animation) => {
      if (!(animation instanceof CSSAnimation)) animation.cancel();
    });
  }
  slotModalEl.classList.remove('is-777');
  shelfEl.classList.remove('is-777');
  slotFlashEl.getAnimations().forEach((animation) => animation.cancel());
}

// Winkekatze abschalten (Admin-Panel): laufenden Spin stoppen; Walzen, die noch
// nicht ausgewertet waren, werden fair eingelöst, damit nichts verloren geht
function deactivateLuckyCat() {
  cancelSlotSpin();
  resolvePendingSpin();
}

// Laufenden Spin abbrechen (Spielstand löschen): Animationen stoppen, nichts belohnen
function cancelSlotSpin() {
  slot.token += 1;
  slot.spinning = false;
  slot.reels.forEach((reel) => {
    if (reel.animation) reel.animation.cancel();
    reel.animation = null;
    const last = reel.strip.lastElementChild;
    if (last) reel.strip.replaceChildren(last);
  });
  slotModalEl.querySelectorAll('.slot-spark').forEach((spark) => spark.remove());
  stopJackpotFx();
  if (openModalEl === slotModalEl) closeModal();
}

// Spin, der beim Neuladen (oder Abschalten) noch lief: einmalig belohnen
// und den Countdown neu starten
function resolvePendingSpin() {
  if (state.catSpin) grantSpinRewards();
}

/* ---------- Gadget: Energy Wheel (Glücksrad, Klick-Boost) ----------
 * Fach im Gadget-Regal mit 3-Minuten-Ladezeit (state.wheelReadyAt). Ist das
 * Rad geladen, öffnet ein Klick auf das Fach das Pop-up mit dem Glücksrad.
 *
 * Ablauf eines Spins (so kann nichts verloren gehen oder doppelt zählen):
 *  1. Gewinn sofort zufällig bestimmen (feste Chancen, WHEEL_PRIZES) und
 *     als state.wheelSpin speichern – VOR jeder Animation.
 *  2. Das Rad dreht genau so weit, dass der Zeiger in diesem Segment landet
 *     (berechnet aus dem Ergebnis, nicht umgekehrt).
 *  3. Am Ende einmalig einlösen (grantWheelReward): Klick-Boost über das
 *     gemeinsame Boost-System (BOOST_TYPES.wheelBoost, 30 s), Countdown neu.
 *     Wird während des Drehens neu geladen, löst init den Spin ein.
 * Klick-Boosts wirken nur auf Bits pro Klick (registerClick) und stapeln
 * sich multiplikativ; die automatische Produktion bleibt unberührt.
 */
const WHEEL_COOLDOWN = 3 * 60 * 1000; // ms, bis das Rad wieder geladen ist (ohne Errungenschaften)
function getWheelCooldown() { return WHEEL_COOLDOWN * (1 - getAchievementBonus('cooldown')); }
const WHEEL_SPIN_MS = 9500;           // Dauer der Drehung (langes, spannendes Auslaufen)
const WHEEL_TURNS = 7;                // volle Umdrehungen vor dem Ziel
// Auslaufkurve: Drehwinkel = 1 − (1 − t)^POWER. Am Anfang am schnellsten,
// danach immer langsamer, am Ende kriecht das Rad weich aus (Tempo → 0,
// kein abruptes Bremsen). Größer = längeres, langsameres Finale.
const WHEEL_EASE_POWER = 2.8;
const WHEEL_CURVE_STEPS = 120;        // Stützpunkte der Kurve (Drehung und Zoom)
const WHEEL_ZOOM_MAX = 0.2;           // Pop-up-Zoom am Höhepunkt: bis +20 % (passt sich dem Fenster an)
// Gewinnchancen in ganzen Prozent – zusammen genau 100 (siehe Prüfung unten).
// Reihenfolge = Stufe (1 … 5) für die Stärke der Gewinnanimation.
const WHEEL_PRIZES = [
  { multiplier: 2, chance: 64 },
  { multiplier: 5, chance: 20 },
  { multiplier: 10, chance: 10 },
  { multiplier: 15, chance: 5 },
  { multiplier: 50, chance: 1 },
];
if (WHEEL_PRIZES.reduce((sum, prize) => sum + prize.chance, 0) !== 100) {
  console.error('Energy Wheel: Die Gewinnchancen ergeben nicht 100 %.');
}
// Anordnung auf dem Rad (im Uhrzeigersinn, 2x mittig oben): helle und
// dunkle Segmente wechseln sich ab
const WHEEL_ORDER = [2, 15, 5, 50, 10];
// Segmentgrößen exakt proportional zu den Chancen: 1 % = 3,6°
// (2x 230,4° · 5x 72° · 10x 36° · 15x 18° · 50x 3,6° = 360°).
// from/to/center in Grad im Uhrzeigersinn ab oben, auf dem ungedrehten Rad.
const WHEEL_LAYOUT = (() => {
  const total = WHEEL_PRIZES.reduce((sum, prize) => sum + prize.chance, 0);
  const sizeOf = (multiplier) => (WHEEL_PRIZES.find((prize) => prize.multiplier === multiplier).chance / total) * 360;
  let from = -sizeOf(WHEEL_ORDER[0]) / 2;
  return WHEEL_ORDER.map((multiplier) => {
    const size = sizeOf(multiplier);
    const segment = { multiplier, size, from, to: from + size, center: from + size / 2 };
    from += size;
    return segment;
  });
})();
const WHEEL_SEGMENT_STYLE = {
  2: { fill: '#07140a', text: '#4dff2e' },
  15: { fill: '#2bd60f', text: '#031003' },
  5: { fill: '#0b2a14', text: '#b6ff8a' },
  50: { fill: 'url(#wheel-jackpot-fill)', text: '#020802' },
  10: { fill: '#052226', text: '#5eead4' },
};
const WHEEL_WIN_SHOW_MS = 1900;      // Gewinn kurz zeigen, dann schließt das Pop-up
const WHEEL_JACKPOT_SHOW_MS = 3400;  // 50x: länger, mit Jackpot-Effekt
const WHEEL_BOLT_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6z"/></svg>';

const wheelModalEl = document.getElementById('wheel-modal');
const wheelCardEl = wheelModalEl.querySelector('.wheel-card');
const wheelWrapEl = document.getElementById('wheel-wrap');
const wheelDiscEl = document.getElementById('wheel-disc');
const wheelPointerEl = document.getElementById('wheel-pointer');
const wheelBoltsEl = document.getElementById('wheel-bolts');
const wheelResultEl = document.getElementById('wheel-result');
const wheelSpinEl = document.getElementById('wheel-spin');
const wheelInfoBtnEl = document.getElementById('wheel-info-btn');
const wheelOddsEl = document.getElementById('wheel-odds');
const wheelFlashEl = document.getElementById('wheel-flash');
const wheelJackpotEl = document.getElementById('wheel-jackpot');

const wheel = {
  spinning: false,
  token: 0,          // Nummer des laufenden Spins (alte Animationen erkennen)
  rotation: 0,       // aktuelle Ruhe-Drehung des Rades in Grad (0 … 360)
  animation: null,
  tickFrame: null,   // rAF für das Zeiger-Ticken während der Drehung
  closeTimer: null,
  fxTimers: [],
  shownButton: '',
  zoomAnim: null,    // Pop-up-Zoom während/nach der Drehung
  spinDuration: 0,
};

// Gadget-Hook (Laden, Kauf, Admin): beim allerersten Freischalten ist das
// Rad sofort geladen – wer 1 GBit bezahlt, soll gleich drehen dürfen
function applyEnergyWheel(owned) {
  if (owned && state.wheelReadyAt === null) state.wheelReadyAt = Date.now();
}

function initEnergyWheel() {
  buildWheel();
  wheelSpinEl.addEventListener('click', spinWheel);
  wheelInfoBtnEl.addEventListener('click', () => setWheelOdds(!wheelModalEl.classList.contains('odds-open')));
  // Info-Feld: Klick außerhalb schließt es (wie die "?"-Beschreibungen im Shop)
  document.addEventListener('pointerdown', (event) => {
    if (!wheelModalEl.classList.contains('odds-open')) return;
    if (wheelOddsEl.contains(event.target) || wheelInfoBtnEl.contains(event.target)) return;
    setWheelOdds(false);
  });
  // Neu geladen während das Rad drehte: Gewinn jetzt einlösen
  resolvePendingWheel();
}

// Rad (SVG), Gewinntabelle und Leuchtpunkte am Rand aufbauen
function buildWheel() {
  const radius = 96;
  const point = (deg, r) => {
    const rad = (deg * Math.PI) / 180;
    return `${(r * Math.sin(rad)).toFixed(2)} ${(-r * Math.cos(rad)).toFixed(2)}`;
  };
  // Beschriftung je nach Segmentbreite: breite Segmente quer (das große
  // 2x-Segment dreimal), schmale längs zum Radius, der 3,6° schmale Jackpot
  // mit einer kleinen Plakette, die etwas über seine Ränder ragt
  const label = (segment, look) => {
    const text = `${segment.multiplier}x`;
    if (segment.size >= 30) {
      const big = segment.size > 180;
      const font = big ? 26 : segment.size >= 60 ? 19 : 16;
      const centers = big ? [segment.center - segment.size / 3, segment.center, segment.center + segment.size / 3] : [segment.center];
      return centers.map((center) => `
        <g transform="rotate(${center.toFixed(2)})">
          <text x="0" y="-60" fill="${look.text}" class="wheel-seg-text" style="font-size:${font}px">${text}</text>
          ${center === segment.center ? `<path class="wheel-seg-bolt" d="M1.6 -38 -2.6 -31.6h3L-0.8 -25.6 3.6 -32h-3z" fill="${look.text}"/>` : ''}
        </g>`).join('');
    }
    if (segment.size >= 10) {
      return `
        <g transform="rotate(${segment.center.toFixed(2)}) translate(0 -63) rotate(-90)">
          <text x="0" y="0" fill="${look.text}" class="wheel-seg-text" style="font-size:12px">${text}</text>
        </g>`;
    }
    return `
      <g class="wheel-jackpot-tag" transform="rotate(${segment.center.toFixed(2)}) translate(0 -71) rotate(-90)">
        <rect x="-12" y="-6.5" width="24" height="13" rx="6.5"/>
        <text x="0" y="0.5" class="wheel-seg-text" style="font-size:8.5px">${text}</text>
      </g>`;
  };
  const segments = WHEEL_LAYOUT.map((segment) => {
    const look = WHEEL_SEGMENT_STYLE[segment.multiplier];
    const largeArc = segment.size > 180 ? 1 : 0;
    return `
      <g class="wheel-seg" data-multiplier="${segment.multiplier}" data-size="${segment.size.toFixed(1)}">
        <path d="M0 0 L${point(segment.from, radius)} A${radius} ${radius} 0 ${largeArc} 1 ${point(segment.to, radius)} Z" fill="${look.fill}"/>
      </g>`;
  }).join('');
  // Beschriftungen nach allen Flächen zeichnen (die Jackpot-Plakette ragt
  // über die Nachbarn hinaus und darf nicht von ihnen verdeckt werden)
  const labels = WHEEL_LAYOUT.map((segment) => label(segment, WHEEL_SEGMENT_STYLE[segment.multiplier])).join('');
  const separators = WHEEL_LAYOUT.map((segment) => `<path class="wheel-sep" d="M0 0 L${point(segment.from, radius)}"/>`).join('');
  wheelDiscEl.innerHTML = `
    <svg viewBox="-100 -100 200 200" aria-hidden="true">
      <defs>
        <radialGradient id="wheel-jackpot-fill" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${radius}">
          <stop offset="0.2" stop-color="#39ff14"/>
          <stop offset="0.7" stop-color="#c6ff1a"/>
          <stop offset="1" stop-color="#f7ffb0"/>
        </radialGradient>
      </defs>
      ${segments}
      ${separators}
      ${labels}
      <circle class="wheel-rim" r="${radius}"/>
    </svg>`;

  // Leuchtpunkte rund um das Rad (laufen als Lauflicht, siehe style.css)
  const ring = document.getElementById('wheel-ring');
  ring.replaceChildren(...Array.from({ length: 20 }, (_, i) => {
    const dot = document.createElement('span');
    dot.className = 'wheel-dot';
    dot.style.setProperty('--i', i);
    return dot;
  }));

  // Gewinnchancen (Info-Feld "?")
  const rows = WHEEL_PRIZES.map((prize) => `
    <tr data-multiplier="${prize.multiplier}">
      <td><span class="wheel-odds-chip" style="--chip:${WHEEL_SEGMENT_STYLE[prize.multiplier].fill.startsWith('url') ? '#c6ff1a' : WHEEL_SEGMENT_STYLE[prize.multiplier].fill}"></span><b>${prize.multiplier}x</b> Klick-Boost</td>
      <td class="wheel-odds-chance">${prize.chance} %</td>
      <td class="wheel-odds-time">30 s</td>
    </tr>`).join('');
  wheelOddsEl.querySelector('tbody').innerHTML = rows;

  setWheelRotation(0);
}

function setWheelRotation(deg) {
  wheel.rotation = ((deg % 360) + 360) % 360;
  wheelDiscEl.style.rotate = `${wheel.rotation}deg`;
}

// Segment, auf das der Zeiger (oben) bei einer Drehung zeigt
function getWheelSegmentAt(rotation) {
  return WHEEL_LAYOUT[getWheelSegmentIndexAt(rotation)].multiplier;
}

// Index (in WHEEL_LAYOUT) des Segments unter dem Zeiger
function getWheelSegmentIndexAt(rotation) {
  const underPointer = ((-rotation % 360) + 360) % 360;
  const start = WHEEL_LAYOUT[0].from;
  const offset = (((underPointer - start) % 360) + 360) % 360; // 0 … 360 ab Beginn von Segment 0
  const index = WHEEL_LAYOUT.findIndex((segment) => offset < segment.to - start);
  return index === -1 ? WHEEL_LAYOUT.length - 1 : index;
}

// Fortschritt der Drehung (0 … 1) zum Zeitanteil t (0 … 1): Auslaufkurve
function getWheelSpinProgress(t) {
  return 1 - Math.pow(1 - t, WHEEL_EASE_POWER);
}

// Zoom-Anteil (0 … 1) zum Zeitanteil t: wächst, je langsamer das Rad wird.
// Tempo relativ zum Start = (1 − t)^(POWER − 1); Spannung = (1 − Tempo)².
// Damit beginnt der Zoom sanft, steigt gleichmäßig und erreicht seinen
// Höhepunkt genau beim Stillstand.
function getWheelTension(t) {
  const speed = Math.pow(1 - Math.min(1, Math.max(0, t)), WHEEL_EASE_POWER - 1);
  return (1 - speed) ** 2;
}

// Größter Zoom, bei dem das Pop-up noch ganz ins Fenster passt (nichts wird
// abgeschnitten). Gemessen wird die Layout-Größe ohne das (beim Spin
// zuklappende) Info-Feld – unabhängig von laufenden Transformationen.
function getWheelZoomLimit() {
  const width = wheelCardEl.offsetWidth;
  const height = wheelCardEl.offsetHeight - wheelOddsEl.offsetHeight;
  if (!width || !height) return 0;
  const viewWidth = window.innerWidth;
  const viewHeight = window.innerHeight;
  const margin = 12;
  return Math.max(0, Math.min(WHEEL_ZOOM_MAX, (viewWidth - margin) / width - 1, (viewHeight - margin) / height - 1));
}

function setWheelOdds(open) {
  wheelModalEl.classList.toggle('odds-open', open);
  wheelInfoBtnEl.setAttribute('aria-expanded', String(open));
  wheelOddsEl.setAttribute('aria-hidden', String(!open));
}

function isWheelReady(now = Date.now()) {
  return hasGadget('energyWheel') && state.wheelReadyAt !== null && now >= state.wheelReadyAt
    && !wheel.spinning && !state.wheelSpin;
}

// Restzeit in ms (0 = geladen), null während eines Spins (für das Admin Panel)
function getWheelCooldownRemaining(now = Date.now()) {
  if (wheel.spinning || state.wheelSpin) return null;
  if (state.wheelReadyAt === null) return 0; // beim Kauf sofort geladen
  return Math.max(0, state.wheelReadyAt - now);
}

// Admin: Ladezeit sofort beenden
function skipWheelCooldown() {
  if (getWheelCooldownRemaining() === null) return false;
  state.wheelReadyAt = Date.now();
  saveGame();
  updateWheelButton(Date.now());
  updateShelf(Date.now());
  return true;
}

// Klick auf das Fach im Regal: geladen -> Rad öffnen, sonst kurzes Wackeln
function onWheelClick() {
  if (isWheelReady()) {
    closeShelf();
    openWheel();
  } else {
    nudgeShelfSlot('energyWheel');
  }
}

// Status im Gadget-Regal (Countdown in Echtzeit)
function getWheelShelfStatus(now) {
  if (wheel.spinning || state.wheelSpin) {
    return { label: 'Glücksrad', value: 'Dreht …', tone: 'busy', progress: null, title: 'Energy Wheel dreht gerade' };
  }
  if (isWheelReady(now)) {
    return { label: 'Glücksrad', value: 'Geladen!', tone: 'ready', progress: 1, title: 'Energy Wheel geladen – klicken zum Drehen' };
  }
  const remaining = getWheelCooldownRemaining(now) || 0;
  const countdown = formatCountdown(Math.max(0, Math.ceil(remaining / 1000)));
  const boosted = state.boosts.some((boost) => boost.type === 'wheelBoost' && boost.endsAt > now);
  return {
    label: boosted ? 'Boost aktiv · lädt' : 'Lädt auf',
    value: countdown,
    tone: boosted ? 'active' : 'idle',
    progress: 1 - remaining / getWheelCooldown(),
    title: `Energy Wheel: wieder geladen in ${countdown}`,
  };
}

// Spin-Button: frei, wenn geladen; sonst gesperrt mit Text
function updateWheelButton(now = Date.now()) {
  if (openModalEl !== wheelModalEl) return;
  let text = 'SPIN';
  let disabled = false;
  if (wheel.spinning) {
    text = 'Dreht …';
    disabled = true;
  } else if (!isWheelReady(now)) {
    const remaining = getWheelCooldownRemaining(now) || 0;
    text = `Lädt auf ${formatCountdown(Math.max(0, Math.ceil(remaining / 1000)))}`;
    disabled = true;
  }
  if (text === wheel.shownButton && wheelSpinEl.disabled === disabled) return;
  wheel.shownButton = text;
  wheelSpinEl.textContent = text;
  wheelSpinEl.disabled = disabled;
  wheelSpinEl.classList.toggle('is-waiting', disabled);
}

function openWheel() {
  if (wheel.spinning) return;
  resetWheelView();
  openModal(wheelModalEl);
  updateWheelButton();
  wheelSpinEl.focus({ preventScroll: true });
}

function resetWheelView() {
  clearWheelAutoClose();
  stopWheelFx();
  stopWheelZoom();
  setWheelOdds(false);
  wheelModalEl.classList.remove('is-spinning', 'is-win', 'is-jackpot');
  delete wheelModalEl.dataset.tier;
  wheelModalEl.style.setProperty('--charge', '0');
  wheelModalEl.style.setProperty('--tension', '0');
  wheelResultEl.textContent = 'Drehe für einen Klick-Boost (30 s)';
  wheelJackpotEl.hidden = true;
  wheel.shownButton = '';
}

// Pop-up wird geschlossen (X, Hintergrund, Escape, automatisch)
function onWheelClose() {
  clearWheelAutoClose();
  stopWheelFx();
  stopWheelZoom();
  wheelModalEl.style.setProperty('--tension', '0');
  setWheelOdds(false);
}

// Zufälliger Gewinn nach den festen Chancen (ganze Prozent, Summe 100)
function rollWheelPrize() {
  let roll = Math.floor(Math.random() * 100); // 0 … 99
  for (const prize of WHEEL_PRIZES) {
    if (roll < prize.chance) return prize.multiplier;
    roll -= prize.chance;
  }
  return WHEEL_PRIZES[0].multiplier;
}

function spinWheel() {
  // Nur ein Spin gleichzeitig, und nur wenn das Rad geladen ist
  if (wheel.spinning || !isWheelReady()) return;

  // 1. Ergebnis steht fest, bevor sich irgendetwas bewegt – und wird gespeichert
  const multiplier = rollWheelPrize();
  state.wheelSpin = { multiplier };
  saveGame();

  resetWheelView();
  wheel.spinning = true;
  wheel.token += 1;
  const token = wheel.token;
  wheelModalEl.classList.add('is-spinning');
  wheelResultEl.textContent = 'Energie lädt …';
  updateWheelButton();
  updateShelf(Date.now());

  // 2. Zieldrehung aus dem Ergebnis berechnen: Der Zeiger (oben) soll in
  // diesem Segment landen – zufällig innerhalb des Segments, mit etwas
  // Abstand zu den Kanten (beim schmalen Jackpot entsprechend weniger)
  const segment = WHEEL_LAYOUT.find((entry) => entry.multiplier === multiplier);
  const margin = Math.min(5, segment.size * 0.22);
  const inside = (Math.random() - 0.5) * (segment.size - 2 * margin);
  const target = ((-(segment.center + inside)) % 360 + 360) % 360;
  const start = wheel.rotation;
  const delta = ((target - start) % 360 + 360) % 360;
  const fast = reduceMotion.matches;
  const end = start + delta + (fast ? 360 : WHEEL_TURNS * 360);
  const duration = fast ? 700 : WHEEL_SPIN_MS;

  // Drehung und Zoom aus derselben Kurve, als Stützpunkte mit gleichen
  // Zeitpunkten (offset) – beide Animationen starten im selben Moment und
  // laufen dadurch exakt synchron. Der letzte Stützpunkt ist genau das Ziel.
  const rotateFrames = [];
  const zoomFrames = [];
  const zoom = fast ? 0 : getWheelZoomLimit();
  for (let step = 0; step <= WHEEL_CURVE_STEPS; step += 1) {
    const t = step / WHEEL_CURVE_STEPS;
    const angle = step === WHEEL_CURVE_STEPS ? end : start + (end - start) * getWheelSpinProgress(t);
    rotateFrames.push({ rotate: `${angle.toFixed(3)}deg`, offset: t });
    zoomFrames.push({ scale: `${(1 + zoom * getWheelTension(t)).toFixed(4)}`, offset: t });
  }

  if (wheel.animation) wheel.animation.cancel();
  stopWheelZoom();
  wheel.animation = wheelDiscEl.animate(rotateFrames, { duration, easing: 'linear', fill: 'forwards' });
  if (zoom > 0) {
    wheel.zoomAnim = wheelCardEl.animate(zoomFrames, { duration, easing: 'linear', fill: 'forwards' });
  }
  wheel.spinDuration = duration;
  if (!fast) startWheelTicks(token);
  wheel.animation.finished.then(() => {
    if (token !== wheel.token) return;
    // Exakt auf dem Ziel stehen lassen (ohne laufende Animation)
    setWheelRotation(end);
    wheel.animation.cancel();
    wheel.animation = null;
    finishWheelSpin(token);
  }, () => {});
}

// Während der Drehung: Zeiger tickt bei jedem Segmentwechsel, die Energie
// (Glühen, Blitze) steigt mit dem Tempo des Rades
function startWheelTicks(token) {
  let lastSegment = null;
  let lastAngle = null;
  let lastTime = null;
  const tick = (time) => {
    if (token !== wheel.token || !wheel.spinning) return;
    const angle = parseFloat(getComputedStyle(wheelDiscEl).rotate) || 0;
    // Segmentwechsel = Zeiger klackt
    const segment = getWheelSegmentIndexAt(angle);
    if (lastSegment !== null && segment !== lastSegment) {
      wheelPointerEl.animate(
        [{ rotate: '0deg' }, { rotate: '-14deg', offset: 0.3 }, { rotate: '0deg' }],
        { duration: 140, easing: 'ease-out' }
      );
    }
    if (lastAngle !== null && time > lastTime) {
      const speed = (angle - lastAngle) / (time - lastTime); // Grad pro ms
      wheelModalEl.style.setProperty('--charge', Math.min(1, speed / 0.8).toFixed(2));
    }
    // Spannung fürs Finale (Hintergrund dunkler, Zeiger glüht): gleiche
    // Kurve wie der Zoom, aus der Zeit der laufenden Drehung
    const animation = wheel.animation;
    if (animation && wheel.spinDuration) {
      const t = (Number(animation.currentTime) || 0) / wheel.spinDuration;
      wheelModalEl.style.setProperty('--tension', getWheelTension(t).toFixed(3));
    }
    lastSegment = segment;
    lastAngle = angle;
    lastTime = time;
    wheel.tickFrame = requestAnimationFrame(tick);
  };
  wheel.tickFrame = requestAnimationFrame(tick);
}

// 3. Gewinn einmalig einlösen: Klick-Boost (30 s) und Ladezeit neu starten.
// Gibt den Multiplikator zurück (null, wenn nichts offen war).
function grantWheelReward() {
  const pending = state.wheelSpin;
  if (!pending) return null;
  state.wheelSpin = null; // zuerst als erledigt markieren: nie doppelt
  state.wheelReadyAt = Date.now() + getWheelCooldown();
  activateBoost('wheelBoost', pending.multiplier); // speichert
  return pending.multiplier;
}

function resolvePendingWheel() {
  if (state.wheelSpin) grantWheelReward();
}

function finishWheelSpin(token) {
  if (token !== wheel.token) return;
  wheel.spinning = false;
  cancelAnimationFrame(wheel.tickFrame);
  wheelModalEl.classList.remove('is-spinning');
  wheelModalEl.style.setProperty('--charge', '0');
  wheelModalEl.style.setProperty('--tension', '0');

  const multiplier = grantWheelReward();
  updateWheelButton();
  updateShelf(Date.now());
  if (multiplier === null) {
    relaxWheelZoom(0);
    return;
  }

  const tier = WHEEL_PRIZES.findIndex((prize) => prize.multiplier === multiplier) + 1; // 1 … 5
  const jackpot = multiplier === 50;
  // Nach dem Ergebnis kurz auf dem Höhepunkt bleiben, dann sanft zurück
  // auf Normalgröße (beim Jackpot erst nach dem ersten Effekt-Höhepunkt)
  relaxWheelZoom(jackpot ? 1100 : 280);
  wheelModalEl.classList.add('is-win');
  wheelModalEl.classList.toggle('is-jackpot', jackpot);
  wheelModalEl.dataset.tier = String(tier);
  wheelResultEl.textContent = jackpot
    ? '50x JACKPOT! Bits pro Klick für 30 s'
    : `${multiplier}x Bits pro Klick für 30 s`;
  if (jackpot) wheelJackpotEl.hidden = false;

  // Pop-up schließt danach von selbst (bei 50x später, nach dem Effekt)
  scheduleWheelAutoClose(jackpot ? WHEEL_JACKPOT_SHOW_MS : WHEEL_WIN_SHOW_MS, token);
  if (!reduceMotion.matches) playWheelWin(tier);
}

/*
 * Gewinnanimation – je höher die Stufe, desto spektakulärer:
 *  1 (2x)   Segment leuchtet, Ergebnis springt auf, ein paar Funken
 *  2 (5x)   + kurzer Energiering
 *  3 (10x)  + Blitzschlag rund um das Rad, mehr Funken
 *  4 (15x)  + Lichtblitz, Rad pulsiert, Karte bebt
 *  5 (50x)  Jackpot: Blitzgewitter, mehrere Energieringe, Funkenwellen,
 *           Schriftzug "50x JACKPOT!" und intensives Glühen
 */
function playWheelWin(tier) {
  const greens = () => (Math.random() < 0.7
    ? `hsl(${100 + Math.floor(Math.random() * 30)} 100% ${55 + Math.floor(Math.random() * 20)}%)`
    : `hsl(${180 + Math.floor(Math.random() * 15)} 95% 65%)`);

  // Ergebnistext springt auf
  wheelResultEl.animate(
    [
      { transform: 'scale(0.6)', opacity: 0, filter: 'brightness(2.4)' },
      { transform: `scale(${1 + tier * 0.025})`, opacity: 1, filter: 'brightness(1.7)', offset: 0.5 },
      { transform: 'scale(1)', opacity: 1, filter: 'brightness(1)' },
    ],
    { duration: 600, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
  );
  // Zeiger und Nabe glühen auf
  wheelWrapEl.animate(
    [{ scale: '1' }, { scale: `${1 + tier * 0.012}`, offset: 0.3 }, { scale: '1' }],
    { duration: 520 + tier * 80, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }
  );

  spawnSparks(wheelModalEl, wheelWrapEl, [10, 18, 28, 40, 60][tier - 1], {
    color: greens, spread: 0.8 + tier * 0.25, symbol: WHEEL_BOLT_SVG,
  });
  if (tier >= 2) burstWheelRing(tier >= 4 ? 1.25 : 1);
  if (tier >= 3) strikeWheelBolts(tier >= 5 ? 1 : 0.7);
  if (tier >= 4) {
    wheelFlashEl.animate(
      [{ opacity: 0 }, { opacity: tier >= 5 ? 0.85 : 0.5, offset: 0.12 }, { opacity: 0 }],
      { duration: 700, easing: 'ease-out' }
    );
    // Beben über translate (eigene Eigenschaft: stört keine andere Animation)
    wheelCardEl.animate(
      [
        { translate: '0 0' }, { translate: '-5px 1px', offset: 0.2 }, { translate: '5px -1px', offset: 0.4 },
        { translate: '-3px 0', offset: 0.6 }, { translate: '2px 0', offset: 0.8 }, { translate: '0 0' },
      ],
      { duration: 460, easing: 'ease-out' }
    );
  }
  if (tier >= 5) startWheelJackpotFx(greens);
}

// Energiering, der vom Rad aus nach außen läuft
function burstWheelRing(scale = 1) {
  const ring = document.createElement('span');
  ring.className = 'wheel-burst';
  wheelWrapEl.appendChild(ring);
  ring.animate(
    [{ opacity: 0.9, scale: '0.55' }, { opacity: 0, scale: `${1.45 * scale}` }],
    { duration: 750, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }
  ).finished.then(() => ring.remove(), () => ring.remove());
}

// Blitze rund um das Rad kurz aufzucken lassen (nur opacity: flüssig)
function strikeWheelBolts(strength = 1) {
  [...wheelBoltsEl.querySelectorAll('.wheel-bolt')].forEach((bolt, index) => {
    if (strength < 1 && index % 2 === 1) return; // schwächer: nur jeder zweite
    bolt.animate(
      [
        { opacity: 0 }, { opacity: strength, offset: 0.08 }, { opacity: 0.15, offset: 0.2 },
        { opacity: strength * 0.9, offset: 0.3 }, { opacity: 0 },
      ],
      { duration: 520, delay: index * 45, easing: 'ease-out' }
    );
  });
}

// 50x-Jackpot: Blitzgewitter, Energieringe und Funkenwellen (ca. 2,5 s)
function startWheelJackpotFx(color) {
  wheelJackpotEl.animate(
    [
      { transform: 'scale(0.2) rotate(-8deg)', opacity: 0 },
      { transform: 'scale(1.25) rotate(3deg)', opacity: 1, offset: 0.45 },
      { transform: 'scale(1) rotate(0)', opacity: 1 },
    ],
    { duration: 700, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' }
  );
  [0, 380, 820, 1300, 1850].forEach((delay, i) => {
    wheel.fxTimers.push(setTimeout(() => {
      strikeWheelBolts(1);
      burstWheelRing(1.2 + i * 0.1);
      spawnSparks(wheelModalEl, i % 2 === 0 ? wheelWrapEl : wheelCardEl, 26, { color, spread: 1.6, symbol: WHEEL_BOLT_SVG });
      if (i > 0) {
        wheelFlashEl.animate([{ opacity: 0 }, { opacity: 0.45, offset: 0.15 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
      }
    }, delay));
  });
}

// Zoom vom aktuellen Wert weich zurück auf 1 (ohne Sprung: startet genau
// bei der sichtbaren Größe; bis "delay" bleibt diese stehen)
function relaxWheelZoom(delay) {
  const current = wheel.zoomAnim;
  if (!current) return;
  const from = parseFloat(getComputedStyle(wheelCardEl).scale);
  wheel.zoomAnim = null;
  if (!(from > 1.0005)) {
    current.cancel();
    return;
  }
  const back = wheelCardEl.animate(
    [{ scale: from.toFixed(4) }, { scale: '1' }],
    { duration: 900, delay, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'backwards' }
  );
  wheel.zoomAnim = back;
  // Die alte Zoom-Animation erst entfernen, wenn die neue wirklich läuft –
  // sonst zeigt der Browser einen Frame lang die Normalgröße (Sprung)
  back.ready.then(() => current.cancel(), () => current.cancel());
  back.finished.then(() => {
    if (wheel.zoomAnim === back) wheel.zoomAnim = null;
  }, () => {});
}

// Zoom sofort beenden (Pop-up zu, neuer Spin, Abbruch)
function stopWheelZoom() {
  if (wheel.zoomAnim) wheel.zoomAnim.cancel();
  wheel.zoomAnim = null;
}

function stopWheelFx() {
  wheel.fxTimers.forEach(clearTimeout);
  wheel.fxTimers = [];
  wheelFlashEl.getAnimations().forEach((animation) => animation.cancel());
}

function scheduleWheelAutoClose(delay, token) {
  clearWheelAutoClose();
  wheel.closeTimer = setTimeout(() => {
    wheel.closeTimer = null;
    if (token === wheel.token && !wheel.spinning && openModalEl === wheelModalEl) closeModal();
  }, delay);
}

function clearWheelAutoClose() {
  if (wheel.closeTimer !== null) clearTimeout(wheel.closeTimer);
  wheel.closeTimer = null;
}

// Laufenden Spin abbrechen (Spielstand löschen): Rad bleibt, wo es gerade
// steht, nichts wird belohnt
function cancelWheelSpin() {
  wheel.token += 1;
  cancelAnimationFrame(wheel.tickFrame);
  if (wheel.animation) {
    const angle = parseFloat(getComputedStyle(wheelDiscEl).rotate) || 0;
    wheel.animation.cancel();
    wheel.animation = null;
    setWheelRotation(angle);
  }
  wheel.spinning = false;
  stopWheelZoom();
  wheelModalEl.classList.remove('is-spinning');
  wheelModalEl.style.setProperty('--tension', '0');
  wheelModalEl.querySelectorAll('.slot-spark, .wheel-burst').forEach((el) => el.remove());
  stopWheelFx();
  if (openModalEl === wheelModalEl) closeModal();
}

// Admin-Panel schaltet das Gadget ab: Spin stoppen, offenen Gewinn fair einlösen
function deactivateEnergyWheel() {
  cancelWheelSpin();
  resolvePendingWheel();
}

/* ---------- Boosts (Stacking) ----------
 * Zeitlich begrenzte Multiplikatoren. "target" legt fest, worauf ein Boost
 * wirkt: 'auto' = automatische Produktion (WinkeKatze), 'click' = Bits pro
 * manuellem Klick (Energy Wheel). Mehrere laufen gleichzeitig, jeder mit
 * eigenem Countdown; Boosts desselben Ziels werden miteinander multipliziert.
 * Jeder Boost hat eine eigene Leiste im Stapel unter dem Switch – im selben
 * Design wie die Klickkombi (.meter). Countdown-Text und Leiste rechnen beide
 * mit derselben Endzeit (endsAt), deshalb laufen sie synchron.
 *
 * Neue Boost-Arten (z. B. für künftige Gadgets) hier in BOOST_TYPES ergänzen
 * und in style.css eine Farbe für .boost-meter[data-type="..."] anlegen.
 */
const BOOST_MAX = 8; // Sicherheitsgrenze für gleichzeitig aktive Boosts

const PAW_ICON = '<svg class="meter-icon" viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="42" rx="15" ry="13"/><ellipse cx="14" cy="27" rx="6.5" ry="8.5"/><ellipse cx="25" cy="16" rx="6.5" ry="9"/><ellipse cx="39" cy="16" rx="6.5" ry="9"/><ellipse cx="50" cy="27" rx="6.5" ry="8.5"/></svg>';

// "multiplier" ist der Standardwert; "isValid" prüft gespeicherte Werte beim Laden
const BOOST_TYPES = {
  // Gemeinsamer Pfotenboost eines Spins: 5x je Pfote (1 Pfote = 5x … 5 Pfoten = 25x).
  // Einzelne 5x-Boosts aus älteren Spielständen werden ebenfalls angenommen.
  catPaw: {
    label: 'Pfotenboost',
    target: 'auto',
    multiplier: 5,
    duration: 30, // Sekunden
    color: '#fbbf24',
    icon: PAW_ICON,
    isValid: (m) => Number.isInteger(m) && m >= 5 && m <= 25 && m % 5 === 0,
  },
  // 777-Jackpot bei fünf Pfoten (zusätzlich zum Pfotenboost): 50x für 10 s.
  // Laufende Jackpot-Boosts aus älteren Spielständen (777x / 30 s) werden
  // beim Laden auf 50x und höchstens 10 s Restzeit umgestellt.
  catJackpot: {
    label: '777 Jackpot',
    target: 'auto',
    multiplier: 50,
    duration: 10,
    color: '#f0abfc',
    icon: PAW_ICON,
    isValid: (m) => m === 50,
  },
  // Energy Wheel: Klick-Boost 2x/5x/10x/15x/50x für genau 30 s (siehe WHEEL_PRIZES)
  wheelBoost: {
    label: 'Energy-Boost',
    target: 'click',
    multiplier: 2,
    duration: 30,
    color: '#39ff14',
    icon: '<svg class="meter-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6z"/></svg>',
    isValid: (m) => WHEEL_PRIZES.some((prize) => prize.multiplier === m),
  },
  // Belohnung eines Auftrags (siehe "Aufträge"): 2x bzw. 3x Produktion für 2 Minuten
  orderBoost: {
    label: 'Auftrags-Boost',
    target: 'auto',
    multiplier: 2,
    duration: 120,
    color: '#60a5fa',
    icon: '<svg class="meter-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l3 3V20.5H6z"/><path d="M9 12.5l2.2 2.2 4-4.4" fill="none" stroke="#0b1220" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    isValid: (m) => m === 2 || m === 3 || m === 5,
  },
};

/*
 * Boost-Anzeigen über dem Switch (#boost-area): höchstens drei gleich große
 * nebeneinander, ab dem vierten eine neue Zeile (CSS). Kommt eine Anzeige
 * dazu oder fällt eine weg, gleitet der Bereich weich auf seine neue Höhe
 * (resizeBoostArea) – der Switch darunter springt also nicht.
 */
const boostAreaEl = document.getElementById('boost-area');
const boostListEl = document.getElementById('boost-list');
const boostMeters = new Map(); // Boost-Objekt -> seine Anzeige
let boostAreaAnim = null;

// Änderung an der Boost-Liste ausführen und die Höhe weich nachführen
function resizeBoostArea(change) {
  const before = boostAreaEl.getBoundingClientRect().height;
  change();
  const after = boostAreaEl.getBoundingClientRect().height;
  if (Math.abs(before - after) < 0.5 || reduceMotion.matches || typeof Element.prototype.animate !== 'function') return;
  if (boostAreaAnim) boostAreaAnim.cancel();
  boostAreaAnim = boostAreaEl.animate(
    [{ height: `${before}px`, overflow: 'hidden' }, { height: `${after}px`, overflow: 'hidden' }],
    { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );
}

function activateBoost(type, multiplier) {
  const info = BOOST_TYPES[type];
  if (!info) return;
  if (multiplier === undefined) multiplier = info.multiplier;
  if (!info.isValid(multiplier)) return;
  const now = Date.now();
  // Sicherheitsgrenze: ist der Stapel voll, fällt der am frühesten endende weg
  if (state.boosts.length >= BOOST_MAX) {
    const oldest = state.boosts.reduce((a, b) => (a.endsAt <= b.endsAt ? a : b));
    removeBoost(oldest);
  }
  const boost = {
    type,
    multiplier,
    duration: info.duration,
    startedAt: now,
    endsAt: now + info.duration * 1000,
  };
  state.boosts.push(boost);
  createBoostMeter(boost, true);
  afterBoostChange();
  saveGame();
}

// Im Spieltakt: abgelaufene Boosts sofort entfernen, Countdowns aktualisieren
function updateBoosts(now) {
  const expired = state.boosts.filter((boost) => now >= boost.endsAt);
  expired.forEach(removeBoost);
  state.boosts.forEach((boost) => updateBoostTime(boost, now));
  if (expired.length > 0) {
    afterBoostChange();
    saveGame();
  }
}

function removeBoost(boost) {
  state.boosts = state.boosts.filter((b) => b !== boost);
  hideBoostMeter(boost);
}

// Alle Boosts sofort entfernen (Spielstand löschen)
function clearBoosts() {
  state.boosts = [];
  boostMeters.forEach((meter) => {
    meter.el.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    clearTimeout(meter.hideTimer);
  });
  boostMeters.clear();
  resizeBoostArea(() => boostListEl.replaceChildren());
  afterBoostChange();
}

// Alle Leisten nach dem Neuladen wieder aufbauen
function renderAllBoosts() {
  state.boosts.forEach((boost) => createBoostMeter(boost, false));
  afterBoostChange();
}

// Gemeinsame Nacharbeiten, wenn Boosts dazukommen oder wegfallen
function afterBoostChange() {
  document.body.classList.toggle('boost-active', state.boosts.length > 0);

  // Produktions- bzw. Klickanzeige leuchtet in der Farbe des zuletzt
  // gestarteten Boosts ihres Ziels
  const latestOf = (target) => state.boosts.filter((boost) => getBoostTarget(boost) === target).pop();
  const latestAuto = latestOf('auto');
  const latestClick = latestOf('click');
  if (latestAuto) perSecondEl.style.setProperty('--boost-color', BOOST_TYPES[latestAuto.type].color);
  if (latestClick) perClickEl.style.setProperty('--boost-color', BOOST_TYPES[latestClick.type].color);

  updateUI();
}

function createBoostMeter(boost, isNew) {
  const info = BOOST_TYPES[boost.type];

  const el = document.createElement('div');
  el.className = 'meter boost-meter';
  el.dataset.type = boost.type;
  el.innerHTML = `
    <div class="meter-head">
      <span class="meter-label">${info.icon}<span class="meter-name"></span></span>
      <span class="meter-mult"></span>
    </div>
    <div class="meter-foot">
      <div class="meter-track"><span class="meter-fill"></span></div>
      <span class="meter-time"></span>
    </div>`;
  el.querySelector('.meter-name').textContent = info.label;
  el.title = `${info.label}: ${boost.multiplier}x ${info.target === 'click' ? 'Bits pro Klick' : 'automatische Bits/s'}`;

  const meter = {
    el,
    time: el.querySelector('.meter-time'),
    mult: el.querySelector('.meter-mult'),
    fill: el.querySelector('.meter-fill'),
    track: el.querySelector('.meter-track'),
    shownSeconds: -1,
    hideTimer: null,
  };
  meter.mult.textContent = `${boost.multiplier}x`;
  boostMeters.set(boost, meter);
  resizeBoostArea(() => boostListEl.appendChild(el));
  updateBoostTime(boost, Date.now());

  // Leiste läuft über die Restzeit leer: eine einzige Animation je Boost
  const remaining = Math.max(0, boost.endsAt - Date.now());
  const fraction = remaining / (boost.duration * 1000);
  meter.fill.animate(
    [{ transform: `scaleX(${fraction})` }, { transform: 'scaleX(0)' }],
    { duration: remaining, easing: 'linear', fill: 'forwards' }
  );

  // Erscheinen: wie der Stufen-Aufstieg der Klickkombi (Multiplikator springt,
  // Leiste leuchtet auf) – in der Farbe des Boosts
  if (isNew && !reduceMotion.matches) {
    const glow = getComputedStyle(el).getPropertyValue('--meter-glow').trim();
    el.animate(
      [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 260, easing: 'ease-out' }
    );
    meter.mult.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.35)', filter: 'brightness(1.6)', offset: 0.35 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'ease-out' }
    );
    meter.track.animate(
      [
        { boxShadow: '0 0 0 0 transparent' },
        { boxShadow: `0 0 14px 2px ${glow}`, offset: 0.3 },
        { boxShadow: '0 0 0 0 transparent' },
      ],
      { duration: 520, easing: 'ease-out' }
    );
  }
}

// Countdown "0:14" – nur neu schreiben, wenn sich die Sekunde ändert
function updateBoostTime(boost, now) {
  const meter = boostMeters.get(boost);
  if (!meter) return;
  const seconds = Math.max(0, Math.ceil((boost.endsAt - now) / 1000));
  if (seconds === meter.shownSeconds) return;
  meter.shownSeconds = seconds;
  meter.time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// Abgelaufene Leiste: wie die Klickkombi ausblenden (Leiste ist schon leer), dann entfernen
function hideBoostMeter(boost) {
  const meter = boostMeters.get(boost);
  if (!meter) return;
  boostMeters.delete(boost);
  meter.time.textContent = '0:00';
  if (reduceMotion.matches) {
    meter.el.remove();
    return;
  }
  meter.el.classList.add('is-fading');
  meter.hideTimer = setTimeout(() => {
    meter.el.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    resizeBoostArea(() => meter.el.remove());
  }, 350);
}

// Läuft das Spiel auf dem eigenen Rechner (Datei geöffnet oder lokaler Server)?
function isLocalGame() {
  return location.protocol === 'file:'
    || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

/* ---------- Admin Panel ----------
 * Verwaltung für Bits und Gadgets. Nutzt die vorhandenen Spielfunktionen
 * (state, setGadgetOwned, updateUI, saveGame) – kein eigenes Parallelsystem.
 * Hinzugefügte Bits zählen NICHT als "insgesamt verdient" (Statistik bleibt echt).
 */
const ADMIN_MAX_AMOUNT = 1e30; // Obergrenze pro Eingabe (Schutz vor Unsinn wie 1e999)
const ADMIN_SUFFIXES = { k: 1e3, m: 1e6, g: 1e9, t: 1e12 };

const adminModalEl = document.getElementById('admin-modal');
const adminFormEl = document.getElementById('admin-bits-form');
const adminAmountEl = document.getElementById('admin-amount');
const adminMsgEl = document.getElementById('admin-bits-msg');
const adminBitsNowEl = document.getElementById('admin-bits-now');
const adminGadgetsEl = document.getElementById('admin-gadgets');
const adminSwitches = {}; // Gadget-ID -> { input, status }

/*
 * Betrag aus dem Eingabefeld lesen. Erlaubt: 50000 · 50.000 · 2,5k · 1M · 3 G
 * Gibt eine ganze Zahl > 0 zurück oder null bei ungültiger Eingabe.
 */
function parseAdminAmount(text) {
  let value = String(text).trim().replace(/[\s']/g, '');
  // Optional "Bits" oder "Rubys" am Ende erlauben
  value = value.replace(/(bits?|rubys?)$/i, '');
  if (value === '') return null;

  let factor = 1;
  const suffix = value.slice(-1).toLowerCase();
  if (ADMIN_SUFFIXES[suffix]) {
    factor = ADMIN_SUFFIXES[suffix];
    value = value.slice(0, -1);
  }

  if (value.includes(',')) {
    // Komma = Dezimaltrennzeichen, Punkte = Tausendertrennzeichen
    value = value.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(value)) {
    value = value.replace(/\./g, ''); // 50.000 -> 50000
  }
  if (!/^\d+(\.\d+)?$/.test(value)) return null;

  const amount = Math.round(parseFloat(value) * factor);
  if (!Number.isFinite(amount) || amount <= 0 || amount > ADMIN_MAX_AMOUNT) return null;
  return amount;
}

function showAdminMessage(text, isError = false) {
  adminMsgEl.textContent = text;
  adminMsgEl.classList.toggle('is-error', isError);
}

function adminChangeBits(action) {
  const amount = parseAdminAmount(adminAmountEl.value);
  if (amount === null) {
    showAdminMessage('Bitte eine gültige Zahl größer als 0 eingeben (z. B. 50000, 50.000 oder 2,5k).', true);
    adminAmountEl.focus();
    return;
  }

  if (action === 'add') {
    state.bits += amount;
    noteBitsGain(amount);
    showAdminMessage(`${formatBits(amount)} hinzugefügt.`);
  } else {
    // Nie unter 0: höchstens so viel entfernen, wie vorhanden ist
    const removed = Math.min(amount, state.bits);
    state.bits = Math.max(0, state.bits - removed);
    showAdminMessage(removed < amount
      ? `Nur ${formatBits(removed)} vorhanden – Bestand auf 0 gesetzt.`
      : `${formatBits(removed)} entfernt.`);
  }

  updateUI();
  updateAdminPanel();
  saveGame();
}

// Rubys zum Testen hinzufügen oder entfernen (nie unter 0)
function adminChangeRubies(sign) {
  const inputEl = document.getElementById('admin-rubies-amount');
  const msgEl = document.getElementById('admin-rubies-msg');
  const amount = parseAdminAmount(inputEl.value);
  msgEl.classList.toggle('is-error', amount === null);
  if (amount === null) {
    msgEl.textContent = 'Bitte eine gültige Zahl größer als 0 eingeben (z. B. 50000, 50.000 oder 100k).';
    inputEl.focus();
    return;
  }
  const change = sign > 0 ? amount : Math.min(amount, Math.floor(state.rubies));
  state.rubies += sign * change;
  msgEl.textContent = `${formatRubies(change)} ${sign > 0 ? 'hinzugefügt' : 'entfernt'}.`;
  updateUI();
  updateAdminPanel();
  saveGame();
}

// Liste aller Gadgets mit Schalter (einmalig aufgebaut, danach nur abgeglichen)
function buildAdminGadgets() {
  adminGadgetsEl.replaceChildren();
  GADGETS.forEach((gadget) => {
    const item = document.createElement('li');
    item.className = 'admin-gadget';

    const label = document.createElement('label');
    label.className = 'admin-gadget-label';

    const text = document.createElement('span');
    text.className = 'admin-gadget-text';
    const name = document.createElement('span');
    name.className = 'admin-gadget-name';
    name.textContent = gadget.name;
    const status = document.createElement('span');
    status.className = 'admin-gadget-status';
    text.append(name, status);

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'admin-switch';
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => {
      setGadgetOwned(gadget, input.checked);
      syncAdminGadgets();
    });

    label.append(text, input);

    // Cooldown-Zeile (außerhalb des <label>, damit der Knopf nicht den Schalter umlegt)
    const cooldownRow = document.createElement('div');
    cooldownRow.className = 'admin-cooldown';
    const cooldownText = document.createElement('span');
    cooldownText.className = 'admin-cooldown-text';
    const skipButton = document.createElement('button');
    skipButton.type = 'button';
    skipButton.className = 'btn btn-ghost admin-skip';
    skipButton.textContent = 'Cooldown überspringen';
    skipButton.setAttribute('aria-label', `Cooldown von ${gadget.name} überspringen`);
    skipButton.addEventListener('click', () => {
      if (gadget.cooldown && gadget.cooldown.skip()) {
        showAdminMessage(`Cooldown von ${gadget.name} übersprungen – sofort bereit.`);
      }
      updateAdminCooldowns(true);
    });
    cooldownRow.append(cooldownText, skipButton);
    // WinkeKatze: nächster Spin garantiert 777-Jackpot (nur Admin, wird nicht gespeichert)
    if (gadget.id === 'luckyCat') {
      const jackpotButton = document.createElement('button');
      jackpotButton.type = 'button';
      jackpotButton.className = 'btn btn-ghost admin-skip';
      jackpotButton.textContent = 'Jackpot garantiert';
      jackpotButton.addEventListener('click', () => {
        if (!hasGadget('luckyCat')) {
          showAdminMessage('Erst die WinkeKatze einschalten.');
          return;
        }
        slot.forceJackpot = true;
        skipCatCooldown();
        showAdminMessage('Der nächste Spin der WinkeKatze ist ein 777-Jackpot – sofort bereit.');
        updateAdminCooldowns(true);
      });
      cooldownRow.append(jackpotButton);
    }

    item.append(label, cooldownRow);
    adminGadgetsEl.appendChild(item);
    adminSwitches[gadget.id] = { input, status, gadget, cooldownText, skipButton, shown: '' };
  });
}

// Cooldown-Anzeige und Knopf je Gadget (im Spieltakt, solange das Panel offen ist;
// schreibt nur, wenn sich der Text ändert)
function updateAdminCooldowns(force = false) {
  const now = Date.now();
  Object.values(adminSwitches).forEach((entry) => {
    const { gadget, cooldownText, skipButton } = entry;
    let text;
    let canSkip = false;
    if (!gadget.cooldown) {
      text = 'Kein Cooldown';
    } else {
      const remaining = gadget.cooldown.remaining(now);
      if (remaining === null) {
        text = 'Spin läuft …';
      } else if (remaining <= 0) {
        text = 'Bereit';
      } else {
        text = `Cooldown ${formatCountdown(Math.ceil(remaining / 1000))}`;
        canSkip = true;
      }
    }
    if (!force && text === entry.shown) return;
    entry.shown = text;
    cooldownText.textContent = text;
    cooldownText.classList.toggle('is-ready', text === 'Bereit');
    skipButton.disabled = !canSkip;
  });
}

// Schalter mit dem tatsächlichen Spielstand abgleichen
function syncAdminGadgets() {
  Object.values(adminSwitches).forEach(({ input, status, gadget }) => {
    const owned = hasGadget(gadget.id);
    input.checked = owned;
    input.setAttribute('aria-checked', String(owned));
    status.textContent = owned
      ? 'Freigeschaltet · aktiv'
      : `Nicht freigeschaltet · Preis im Shop ${formatBits(gadget.cost)}`;
    status.classList.toggle('is-on', owned);
  });
}

// Aktuellen Bestand im Panel anzeigen (nur solange es offen ist)
let shownAdminBits = '';
function updateAdminPanel() {
  if (openModalEl !== adminModalEl) return;
  updateAdminCooldowns();
  const rubiesEl = document.getElementById('admin-rubies-now');
  const rubies = formatRubies(state.rubies);
  if (rubiesEl.textContent !== rubies) rubiesEl.textContent = rubies;
  const text = formatBits(state.bits);
  if (text === shownAdminBits) return;
  shownAdminBits = text;
  adminBitsNowEl.textContent = text;
}

function initAdminPanel() {
  initScenes();
  buildAdminGadgets();
  adminFormEl.addEventListener('submit', (event) => {
    event.preventDefault(); // Enter im Eingabefeld = hinzufügen
    adminChangeBits('add');
  });
  document.getElementById('admin-remove').addEventListener('click', () => adminChangeBits('remove'));
  document.getElementById('admin-rubies-form').addEventListener('submit', (event) => {
    event.preventDefault();
    adminChangeRubies(1);
  });
  document.getElementById('admin-rubies-remove').addEventListener('click', () => adminChangeRubies(-1));
}

/* ----- Szenen-Sprung -----
 * Baut den Spielstand kurz vor einer Szene, speichert ihn und lädt die Seite neu
 * (so passt jede Ansicht sicher). Vor dem ersten Sprung wird der eigene Stand
 * unter SCENE_BACKUP_KEY gesichert, weitere Sprünge überschreiben ihn nicht.
 *   model   Kapitel 1: dieser Switch, voll ausgebaut
 *   rackys  Kapitel 2: so viele Rackys mit allen Ports (rackModel, he, panel, fans = Kunden)
 *   vlan    alle Ports in diesem VLAN (Nummer, nur Racky V2); offer: Kundenart der Anfragen
 *   rubies  Guthaben
 *   site    'cellar': schon in den Keller umgezogen; items: schon Gekauftes aus der Renovierung
 *   blue    Blue Rubys (erreichte Meilensteine gelten als belohnt)
 *   open    danach geöffnet: Produkt im Shop, 'base', 'panel', 'vlans', 'serverView'
 *           oder 'luck' (der nächste Klick am Switch findet einen Blue Ruby) */
const SCENE_BACKUP_KEY = 'bitclicker-save-backup';
const SCENE_START_KEY = 'bitclicker-scene';
const ADMIN_SCENES = [
  { label: 'Spielanfang (Intro)', intro: true },
  { label: 'Vor dem V2', model: 'v1', rubies: 5000, open: 'v2' },
  { label: 'Vor dem V3', model: 'v2', rubies: 20000, open: 'v3' },
  { label: 'Vor dem Umzug (Film)', model: 'v3', rubies: 20000, open: 'base' },
  { label: 'Leere Garage', rubies: 30000, open: 'rack3' },
  { label: 'Vor dem 1. Racky', he: 3, rubies: 30000, open: 'racky1' },
  { label: 'Vor dem Patchpanel', he: 3, rackys: 1, rubies: 30000, open: 'patch6' },
  { label: 'Erster Kunde', he: 3, rackys: 1, panel: 'patch6', rubies: 10000, open: 'panel' },
  { label: 'Vor dem 6-HE-Rack', he: 3, rackys: 3, panel: 'patch6', fans: 5, rubies: 100000, open: 'rack6' },
  { label: 'Vor dem Patchpanel 12', he: 6, rackys: 3, panel: 'patch6', fans: 5, rubies: 100000, open: 'patch12' },
  { label: 'Vor dem Stromausfall', he: 6, rackys: 4, panel: 'patch12', fans: 9, rubies: 100000, open: 'racky1' },
  { label: 'Vor dem Umzug in den Keller (Film)', he: 6, rackys: 4, panel: 'patch12', fans: 12, rubies: 250000, open: 'base', blackout: true },
  { label: 'Keller: vor dem 5. Racky', he: 6, rackys: 4, panel: 'patch12', fans: 12, rubies: 300000, open: 'racky1', blackout: true, site: 'cellar' },
  { label: 'Keller: Rack voll', he: 6, rackys: 6, panel: 'patch12', fans: 12, rubies: 300000, open: 'base', blackout: true, site: 'cellar' },
  { label: 'Keller: vor dem Racky V2', he: 6, rackys: 6, panel: 'patch12', fans: 12, rubies: 300000, open: 'racky2', blackout: true, site: 'cellar' },
  { label: 'Keller: VLANs einteilen', he: 6, rackys: 6, rackModel: 'racky2', panel: 'patch12', fans: 12, rubies: 300000, open: 'vlans', blackout: true, site: 'cellar' },
  { label: 'Keller: Großkunden', he: 6, rackys: 6, rackModel: 'racky2', vlan: 2, offer: 'corp', panel: 'patch12', fans: 6, rubies: 300000, open: 'panel', blackout: true, site: 'cellar' },
  { label: 'Keller: vor dem zweiten Rack', he: 6, rackys: 6, rackModel: 'racky2', panel: 'patch12', fans: 12, rubies: 900000, open: 'rack6', blackout: true, site: 'cellar' },
  { label: 'Keller: vor dem ersten Server', he: 12, rackys: 6, rackModel: 'racky2', panel: 'patch12', fans: 12, rubies: 900000, open: 'server', blackout: true, site: 'cellar' },
  { label: 'Keller: vor dem zweiten Patchpanel', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', fans: 12, rubies: 900000, open: 'patch12', blackout: true, site: 'cellar' },
  { label: 'Keller: Server ausbauen und umbauen', he: 12, rackys: 6, servers: 1, bits: 5e17, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 17, rubies: 900000, open: 'base', blackout: true, site: 'cellar' },
  { label: 'Keller: 2 Server an Racky V1', he: 12, rackys: 6, servers: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 900000, open: 'base', blackout: true, site: 'cellar' },
  { label: 'Keller: es wird heiß (Ventilator kaufen)', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 600000, open: 'renovation', blackout: true, site: 'cellar' },
  { label: 'Keller: Klimaanlage kaufen', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 900000, items: ['fan'], open: 'renovation', blackout: true, site: 'cellar' },
  { label: 'Keller: Don Bytero ruft an (Rack 2 steht)', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 900000, items: ['fan', 'ac'], open: 'phone', blackout: true, site: 'cellar' },
  { label: 'Keller: voll, Bytero ruft zum zweiten Mal an', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 900000, items: ['fan', 'ac'], baron: 'called', open: 'phone', blackout: true, site: 'cellar' },
  { label: 'Keller: Deal mit Bytero (Anzahlung)', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 900000, items: ['fan', 'ac'], baron: 'offer', open: 'jungle', blackout: true, site: 'cellar' },
  { label: 'Keller: Hubschrauber wartet (Einsteigen)', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 300000, items: ['fan', 'ac'], baron: 'ready', open: 'base', blackout: true, site: 'cellar' },
  { label: 'Dschungel: angekommen in der Halle', he: 12, rackys: 6, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 300000, items: ['fan', 'ac'], baron: 'ready', open: 'view', blackout: true, site: 'jungle' },
  { label: 'Dschungel: zwei Hochracks, dritter Platz frei', he: 36, places: [0, 1, 4, 5], rackys: 6, more: 4, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 6000000, items: ['fan', 'ac', 'cat'], baron: 'crew', open: 'view', blackout: true, site: 'jungle' },
  { label: 'Halle: Lüftereinschub, staubig (wegwischen)', he: 36, places: [0, 1, 4, 5], rackys: 6, more: 4, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, devices: [{ type: 'fan', at: 28, dust: 0.85 }], rubies: 6000000, items: ['fan', 'ac', 'cat'], baron: 'crew', open: 'view', blackout: true, site: 'jungle' },
  { label: 'Halle: NAS mit kaputter Platte (tauschen)', he: 36, places: [0, 1, 4, 5], rackys: 6, more: 4, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, devices: [{ type: 'fan', at: 28, dust: 0.3 }, { type: 'nas', at: 30, bad: 2 }], rubies: 6000000, items: ['fan', 'ac', 'cat'], baron: 'crew', open: 'view', blackout: true, site: 'jungle' },
  { label: 'Halle: USV mit leerem Akku (tauschen)', he: 36, places: [0, 1, 4, 5], rackys: 6, more: 4, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, oc: 10, devices: [{ type: 'ups', at: 32, dead: true }], rubies: 6000000, items: ['fan', 'ac', 'cat'], baron: 'crew', open: 'view', blackout: true, site: 'jungle' },
  { label: 'Halle: vor dem Racky V3', he: 36, places: [0, 1, 4, 5], rackys: 6, more: 4, servers: 2, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 6000000, items: ['fan', 'ac', 'cat'], baron: 'crew', open: 'racky3', blackout: true, site: 'jungle' },
  { label: 'Keller: beide Racks voll', he: 12, rackys: 6, servers: 2, serverLevel: 15, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 24, rubies: 2000000, open: 'panel2', blackout: true, site: 'cellar' },
  { label: 'Keller: Serveransicht (Durchbruch bereit)', he: 12, rackys: 6, servers: 2, serverLevel: 4, bits: 5e17, blue: 6, rackModel: 'racky2', vlan: 2, panel: 'patch12', panels: 2, fans: 17, rubies: 900000, open: 'serverView', blackout: true, site: 'cellar' },
  { label: 'Garage: Glücksklick beim nächsten Klick', he: 3, rackys: 1, panel: 'patch6', rubies: 10000, open: 'luck' },
  { label: 'Keller: nur noch Racky V2', he: 6, rackys: 6, rackModel: 'racky2', panel: 'patch12', fans: 12, rubies: 300000, open: 'base', blackout: true, site: 'cellar' },
];

const hasSceneBackup = () => localStorage.getItem(SCENE_BACKUP_KEY) !== null;

// Switch der Szene im Spielstand: alle Ports, dazu mittlere Upgrades
function setSceneSwitch(modelId, oc = 0) {
  state.switchModel = modelId;
  UPGRADES.forEach((upgrade) => {
    state.owned[upgrade.id] = 0;
    state.unlocked[upgrade.id] = true;
  });
  state.owned.firstPort = 1;
  state.owned.extraPort = getUpgradeStat(UPGRADES.find((u) => u.id === 'extraPort'), 'maxLevel');
  state.owned.portSpeed = 20;
  state.owned.port = 20;
  state.owned.sfp = SWITCH_MODELS[modelId].sfpSlots || 0;
  if (oc) Object.assign(state.owned, { cpu: oc, cooling: oc, firmware: Math.ceil(oc / 2) }); // Übertaktung (z. B. für die USV-Szene)
  state.rubyCredited = getSwitchRubyValue(); // nichts nachträglich gutschreiben
  state.switchEarnedBase = state.stats.totalEarned;
}

function buildSceneRack({ oc = 0, he, places = null, rackys = 0, more = 0, servers = 0, serverLevel = 0, rackModel = 'racky1', vlan = 0, offer = null, panel, panels = 1, fans = 0, devices = [] }) {
  state.rack = createRackState(he);
  if (places) { // Stellplätze mit Lücke (Halle: Hochrack = unten + oben, racks.js HALL_COLUMNS)
    state.rack.places = places;
    state.rack.units = Array((Math.max(...places) + 1) * RACK_HE).fill(null);
  }
  for (let i = 0; i < servers; i++) { // links und rechts neben den Switches
    state.rack.servers.push({ at: RACK_HE + i * SERVER_HE, tier: i, lv: SERVER_LEVELS, cpu: serverLevel, ram: serverLevel, ssd: serverLevel });
  }
  // neue Hardware (geraete.js): dust 0 = sauber, 1 = Filter ganz zu
  state.rack.devices = devices.map(({ type, at, dust = 0, bad = -1, dead = false }) => {
    const device = createDevice(type, at);
    if (type === 'fan') device.cleanAt = Date.now() - dust * FAN_DUST_MS;
    if (type === 'ups' && dead) { // USV (usv.js): Akku leer, zwei neue im Fach
      device.battery.born = Date.now() - device.battery.life;
      state.rack.batteries = 2;
    }
    if (type === 'nas' && bad >= 0) {
      device.disks[bad].dead = true;
      state.rack.disks = { blue: 2, ssd: 1 }; // ein paar Platten im Fach zum Ausprobieren
    }
    return device;
  });
  state.rack.startGiven = rackys > 0;
  // more: weitere Switches in der oberen Hälfte des ersten Hochracks (Halle, Platz 4)
  const slots = [...Array(rackys).keys(), ...Array.from({ length: more }, (_, k) => 4 * RACK_HE + k)];
  slots.forEach((i, n) => {
    state.rack.units[i] = createRackUnit(rackModel);
    if (vlan) state.rack.units[i].vlans.fill(vlan);
    state.rack.units[i].boughtAt += n; // Reihenfolge der Preisstufen
    state.rack.main = i;
    setSceneSwitch(rackModel, oc);
    saveMainIntoUnit();
  });
  if (rackys) {
    state.rack.main = 0;
    state.owned = { ...state.rack.units[0].owned };
  }
  if (!panel) return;
  const patch = createPatchState(panel);
  while (patch.panels.length < panels) patch.panels.push(createPanel(panel, patch.panels.length));
  state.rack.patch = patch;
  const now = Date.now();
  const first = patch.panels[0].jacks.length;
  for (let i = 0; i < fans; i++) { // ein Rack nach dem anderen
    const target = patch.panels[Math.floor(i / first)];
    const jack = i % first;
    const customer = createOffer(patch, now);
    customer.online = 900;
    customer.progress = (jack * 7) % CUSTOMER_PAY_S;
    target.jacks[jack] = customer;
    target.plugs[jack] = CABLE_PRODUCTS[customer.cat].id;
  }
  for (let i = 0; i < CUSTOMER_OFFERS; i++) patch.offers.push(createOffer(patch, now, offer));
  patch.nextOfferAt = now + randomBetween(CUSTOMER_NEXT_MS);
  CABLE_PRODUCTS.forEach(({ id }) => { patch.stock[id] = 2; });
}

function jumpToScene(scene) {
  saveGame();
  try {
    if (!hasSceneBackup()) localStorage.setItem(SCENE_BACKUP_KEY, localStorage.getItem(SAVE_KEY));
    if (scene.intro) {
      localStorage.removeItem(SAVE_KEY);
    } else {
      state.introDone = true;
      state.rubiesRevealed = true;
      state.rubies = scene.rubies;
      state.bits = 0;
      clearOrdersForNewSwitch();
      if (scene.model) {
        state.chapter = 1;
        state.achievements = createAchievementsState();
        state.garage = null;
        state.rack = null;
        setSceneSwitch(scene.model);
      } else {
        startChapter2();
        state.garage.site = scene.site || 'garage';
        state.garage.cellarAt = scene.site ? Date.now() : 0;
        state.garage.jungleAt = scene.site === 'jungle' ? Date.now() : 0;
        delete state.achievements.unlocked.cellarWoodlouse;
        delete state.achievements.unlocked.noQuestions;
        ACHIEVEMENTS.filter((a) => a.story && (!a.site || SITE_ORDER.indexOf(a.site) <= SITE_ORDER.indexOf(scene.site || 'garage'))).forEach((a) => { state.achievements.unlocked[a.id] = state.achievements.unlocked[a.id] || Date.now(); });
        state.garage.blackoutAt = scene.blackout ? Date.now() : 0;
        state.garage.blackouts = scene.blackout ? 1 : 0;
        ['fan', 'ac', 'dieter'].forEach((id) => { delete state.garage.items[id]; }); // nichts aus der vorigen Szene
        (scene.items || []).forEach((id) => { state.garage.items[id] = Date.now(); });
        delete state.achievements.unlocked.unteachable;
        delete state.achievements.unlocked.proAtWork; // Banner soll wieder kommen
        if (scene.blackout) state.achievements.unlocked.proAtWork = Date.now();
        state.rack = null;
        state.baron = scene.baron ? createSceneBaron(scene.baron) : null; // sonst klingelt es neu, sobald Rack 3 steht
        state.bits = scene.bits || (scene.rackys ? 5e9 : 0);
        if (!scene.rackys) { // Garage ohne Switch
          state.switchModel = 'v3';
          UPGRADES.forEach((upgrade) => { state.owned[upgrade.id] = 0; });
          state.unlocked = {};
        }
        if (scene.he) buildSceneRack(scene);
      }
      // Blue Rubys: Menge der Szene, erreichte Meilensteine gelten als schon belohnt
      state.blueRubies = scene.blue || 0;
      state.blue = createBlueState();
      state.blue.found = state.blueRubies > 0; // Zeile in der Währungsleiste bleibt nach dem Ausgeben
      if (!scene.intro && !scene.model) markBlueMilestonesDone();
      saveGame();
      sessionStorage.setItem(SCENE_START_KEY, scene.open);
    }
  } catch (error) {
    console.warn('Szenen-Sprung fehlgeschlagen:', error);
    return;
  }
  saveLocked = true;
  location.reload();
}

// Eigenen Spielstand von vor dem ersten Sprung zurückholen
function restoreSceneBackup() {
  if (!hasSceneBackup()) return;
  saveLocked = true;
  localStorage.setItem(SAVE_KEY, localStorage.getItem(SCENE_BACKUP_KEY));
  localStorage.removeItem(SCENE_BACKUP_KEY);
  location.reload();
}

// Nach dem Neuladen: Garage von außen zeigen und das passende Fenster öffnen
function startScene() {
  const open = sessionStorage.getItem(SCENE_START_KEY);
  if (!open) return;
  sessionStorage.removeItem(SCENE_START_KEY);
  if (isChapter2()) {
    garageCam.view = 'rack';
    updateBase();
  }
  setTimeout(() => {
    if (open === 'panel') zoomToPanel();
    else if (open === 'serverView') zoomToServer(getSortedServers()[0].at);
    else if (open === 'luck') { // nächster Klick am Switch findet einen Blue Ruby
      state.blue.luckClicks = BLUE_LUCK.pity;
      state.blue.luckAt = 0;
      zoomToUnit(state.rack.main);
    }
    else if (open === 'renovation') setDockWindow('renovation');
    else if (open === 'phone') {
      updateBaron();
      setDockWindow('phone');
    }
    else if (open === 'jungle') openJungleDeal();
    else if (open === 'panel2') zoomToPanel(1);
    else if (open === 'panel3') zoomToPanel(2);
    else if (open === 'vlans') {
      garageCam.view = 'switch';
      updateBase();
      setDockWindow('vlans');
    }
    else if (open === 'base') setDockWindow('base');
    else if (open === 'view') setDockWindow(null); // nur die Szene ansehen
    else {
      shopStartProduct = true; // bis der Shop fertig geladen hat
      setDockWindow('shop');
      openProduct(open);
      setTimeout(() => { shopStartProduct = false; }, 5000);
    }
  }, 600);
}

function initScenes() {
  const listEl = document.getElementById('admin-scenes');
  ADMIN_SCENES.forEach((scene) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-ghost';
    button.textContent = scene.label;
    button.addEventListener('click', () => jumpToScene(scene));
    listEl.appendChild(button);
  });
  document.getElementById('admin-scene-back').addEventListener('click', restoreSceneBackup);
}

// Beim Öffnen: Anzeige und Schalter auf den aktuellen Stand bringen
function onAdminOpen() {
  document.getElementById('admin-scene-back').hidden = !hasSceneBackup();
  shownAdminBits = '';
  showAdminMessage('');
  document.getElementById('admin-rubies-msg').textContent = '';
  syncAdminGadgets();
  updateAdminCooldowns(true);
  updateAdminPanel();
}

/* ---------- Spiel starten ---------- */

/* ---------- Tutorial (Erststart + Kontext-Hinweise) ----------
 *
 * Kleine Glas-Boxen (ui-glass, passen sich der Farbwelt an) mit Pfeil, die
 * auf ein Element zeigen. Immer höchstens eine Box. Ergänzt die "!"-Hinweise.
 *
 * Modular: Ein Schritt/Hinweis ist ein Eintrag in TUTORIAL_STEPS (Erststart,
 * in dieser Reihenfolge) bzw. TUTORIAL_HINTS (im Spielverlauf):
 *   id       fester Schlüssel (gespeichert)
 *   target   () => Element, auf das gezeigt wird
 *   ready    () => true, sobald der Schritt passt (Funktion freigeschaltet,
 *            Element sichtbar). Bis dahin wartet er still.
 *   done     () => true, wenn der Spieler die Aktion selbst ausgeführt hat
 *            (optional) – dann geht es automatisch weiter
 *   place    bevorzugte Seite der Box: 'right' | 'left' | 'top' | 'bottom'
 *   title, text, button
 * Die Erststart-Schritte kommen streng der Reihe nach: der erste offene wartet,
 * bis er passt. Erst nach dem Erststart (erledigt oder übersprungen) erscheinen
 * Hinweise – jeweils der erste passende. Ein verdecktes Ziel (z. B.
 * unter einem Fenster) blendet die Box aus, bis es wieder zu sehen ist.
 *
 * Gespeichert in state.tutorial:
 *   steps    erledigte Erststart-Schritte { click: true, … }
 *   skipped  Erststart übersprungen/geschlossen -> erscheint nie wieder
 *   hints    erledigte Hinweise; null = Ausgangsstand (älterer Spielstand:
 *            schon Freigeschaltetes gilt als erledigt)
 *   hintsOff "Keine Tipps mehr" -> keine Kontext-Hinweise mehr
 * Neues Spiel (resetState): alles von vorn. Ältere Spielstände ohne Tutorial:
 * Erststart gilt als erledigt.
 */
const TUTORIAL_STEPS = [
  {
    id: 'click',
    target: () => switchEl,
    ready: () => true,
    done: () => state.stats.clicks >= 5,
    place: 'bottom',
    title: 'Klick dich los',
    text: 'Jeder Klick auf den Switch bringt dir Bits.',
    button: 'Verstanden',
  },
  {
    id: 'firstUpgrade',
    target: () => upgradeElements.firstPort && upgradeElements.firstPort.card,
    ready: () => state.owned.firstPort === 0 && isUpgradeVisible(UPGRADES.find((u) => u.id === 'firstPort')),
    done: () => state.owned.firstPort > 0,
    place: 'left',
    title: 'Dein erstes Upgrade',
    text: 'Kaufe „Der erste Port“: Damit überträgt dein Switch ab jetzt selbst Bits.',
    button: 'Weiter',
  },
  {
    id: 'production',
    target: () => productionPanelEl,
    ready: () => state.owned.firstPort > 0,
    place: 'top',
    title: 'Automatische Produktion',
    text: 'Deine Ports arbeiten von allein. Hier siehst du, wie viele Bits pro Sekunde entstehen.',
    button: 'Verstanden',
  },
  {
    id: 'ports',
    target: () => upgradeElements.extraPort && upgradeElements.extraPort.card,
    ready: () => isUpgradeVisible(UPGRADES.find((u) => u.id === 'extraPort')),
    done: () => state.owned.extraPort > 0,
    place: 'left',
    title: 'Mehr Ports',
    text: 'Jeder zusätzliche Port erhöht die Leistung deines ganzen Netzwerks.',
    button: 'Verstanden',
  },
  // Rubys (zwei Schritte): erst, wenn sie sichtbar werden (Port 5 am V1).
  // Neue IDs statt "rubies", damit Spielstände mit dem alten, zu früh
  // gezeigten Schritt die Erklärung noch einmal bekommen.
  {
    id: 'rubyIntro',
    target: () => rubyPanelEl,
    ready: () => areRubiesShown(),
    place: 'right',
    title: 'Rubys – deine zweite Währung',
    text: 'Rubys bekommst du nicht durch Klicks oder Produktion, sondern für den Ausbau deines Switches – jedes Upgrade und jeder neue Port bringt welche – und als Belohnung für jeden Level-Aufstieg. Alles landet hier in einer Zahl. Heb sie gut auf: Du wirst sie noch brauchen.',
    button: 'Weiter',
  },
  {
    id: 'rubyGain',
    target: () => findRubyGainTarget(),
    ready: () => areRubiesShown(),
    place: 'bottom',
    title: 'Rubys bei Upgrades',
    text: () => {
      const pill = findRubyGainTarget();
      const amount = pill ? getRubyPillAmount(pill) : 0;
      const example = amount > 0 ? ` – dieser hier ${formatRubies(amount).replace(/^/, '+')}` : '';
      return `Jedes Upgrade zeigt neben seinem Namen, wie viele Rubys dir der Kauf bringt${example}. Große Ausbauschritte wie neue Ports bringen besonders viele.`;
    },
    button: 'Verstanden',
  },
  {
    id: 'shop',
    target: () => dockShopEl,
    ready: () => true,
    done: () => isDockOpen('shop'),
    place: 'left',
    title: 'Der Shop',
    text: 'Hier findest du neue Hardware für dein Netzwerk – später auch neue Switch-Modelle.',
    button: 'Verstanden',
  },
];

const TUTORIAL_HINTS = [
  {
    id: 'gadgets',
    target: () => document.getElementById('tab-gadgets'),
    ready: () => isGadgetTabUnlocked(),
    done: () => activeShopTab === 'gadgets' && isDockOpen('upgrades'),
    place: 'bottom',
    title: 'Neu: Gadgets',
    text: 'Besondere Einmal-Anschaffungen mit dauerhafter Wirkung. Was sie tun, zeigt sich nach dem Kauf.',
    button: 'Verstanden',
  },
  {
    id: 'portUpgrades',
    target: () => upgradeElements.portSpeed && upgradeElements.portSpeed.card,
    ready: () => isUpgradeVisible(UPGRADES.find((u) => u.id === 'portSpeed')),
    done: () => state.owned.portSpeed > 0,
    place: 'left',
    title: 'Switch-Upgrades',
    text: 'Port-Upgrades machen jeden Port schneller – auch alle, die noch dazukommen.',
    button: 'Verstanden',
  },
  {
    id: 'energyWheel',
    target: () => shelfHandleEl,
    ready: () => hasGadget('energyWheel'),
    place: 'right',
    title: 'Energie-Rad',
    text: 'Es wohnt jetzt in deinem Gadget-Regal. Ist es geladen, dreh es für einen Produktions-Boost.',
    button: 'Verstanden',
  },
  {
    id: 'orders',
    target: () => dockOrdersEl,
    ready: () => isOrdersUnlocked() && !dockOrdersEl.hidden,
    done: () => isDockOpen('orders'),
    place: 'left',
    title: 'Neu: Aufträge',
    text: 'Kunden schicken dir jetzt Aufträge – Einfach, Selten und Episch – mit Belohnungen wie Bits, XP, Rubys oder Boosts. Klick einen an und nimm ihn an!',
    button: 'Verstanden',
  },
  {
    id: 'newSwitch',
    target: () => dockShopEl,
    ready: () => isNextSwitchOffered(),
    done: () => isDockOpen('shop'),
    place: 'left',
    title: 'Neuer Switch im Shop',
    text: 'Ein neues Modell ist verfügbar. Schau es dir im Shop an.',
    button: 'Verstanden',
  },
  {
    id: 'cosmetics',
    target: () => document.getElementById('tab-cosmetics'),
    // erst, wenn das Netzwerk läuft und der Spieler eine Weile dabei ist
    ready: () => state.owned.firstPort > 0 && state.stats.playTime >= 180,
    done: () => activeShopTab === 'cosmetics' && isDockOpen('upgrades'),
    place: 'bottom',
    title: 'Cosmetics',
    text: 'Gestalte deinen Klick-Effekt – rein optisch und kostenlos.',
    button: 'Verstanden',
  },
];

const TUTORIAL_CHECK_MS = 300;
const tutorial = {
  box: null, ring: null, titleEl: null, textEl: null, stepEl: null,
  nextBtn: null, skipBtn: null, offBtn: null, arrow: null,
  current: null,  // { kind: 'step' | 'hint', item }
  frame: 0,
};

// Zahl aus einem Ruby-Zuwachs "+1.250" -> 1250
function getRubyPillAmount(pill) {
  return Number(pill.textContent.replace(/[^\d]/g, '')) || 0;
}

// Ruby-Zuwachs ("◆ +50") einer sichtbaren Upgrade-Karte, der größte zuerst.
// Einmal gewählt, bleibt es dieselbe Karte, solange sie zu sehen ist.
function findRubyGainTarget() {
  const prev = findRubyGainTarget.last;
  if (prev && !prev.hidden && isTutorialTargetVisible(prev)) return prev;
  const pills = Object.values(upgradeElements)
    .map((refs) => refs && refs.ruby)
    .filter((pill) => pill && !pill.hidden && pill.textContent.trim() !== '' && isTutorialTargetVisible(pill))
    .sort((a, b) => getRubyPillAmount(b) - getRubyPillAmount(a));
  findRubyGainTarget.last = pills[0] || null;
  return findRubyGainTarget.last;
}

// Tutorial-Fortschritt eines neuen Spiels (auch nach "Spielstand löschen")
function createTutorialState() {
  return { steps: {}, skipped: false, hints: {}, hintsOff: false, upgradesShown: false };
}

/*
 * Neues Spiel: Das Upgrade-Fenster startet eingefahren. Sobald "Der erste
 * Port" bezahlbar ist, fährt es einmalig von selbst aus – Tutorial-Schritt 2
 * zeigt dann auf die Karte. (upgradesShown im Spielstand: nur einmal)
 */
function autoOpenUpgradesForFirstPort() {
  const t = state.tutorial;
  if (t.upgradesShown || state.owned.firstPort > 0) return;
  const firstPort = UPGRADES.find((u) => u.id === 'firstPort');
  if (state.bits < getBulkCost(firstPort, 1)) return;
  t.upgradesShown = true;
  if (!state.shopOpen && openDockWindow === null) {
    setShopTab('upgrades');
    setUpgradesOpen(true); // speichert auch
  } else {
    saveGame();
  }
}

// Ist das Element wirklich zu sehen (im Bild und nicht verdeckt)?
function isTutorialTargetVisible(el) {
  if (!el || !el.isConnected || el.closest('[hidden], [inert]')) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return false;
  if (rect.bottom < 0 || rect.right < 0 || rect.top > innerHeight || rect.left > innerWidth) return false;
  const x = Math.min(Math.max(rect.left + rect.width / 2, 1), innerWidth - 1);
  const y = Math.min(Math.max(rect.top + Math.min(rect.height / 2, 24), 1), innerHeight - 1);
  const hit = document.elementFromPoint(x, y);
  return !!hit && (el === hit || el.contains(hit) || hit.closest('.tutorial-box') !== null);
}

function isTutorialBlocked() {
  return !uiReady || introRunning || garageMove.running || !state.introDone || openModalEl !== null || switchSwapRunning
    || document.body.classList.contains('menu-open') || camBlockerEl !== null;
}

// Erststart: der erste offene Schritt, falls er gerade passt (sonst null).
// Der Reihe nach: Er wartet, bis seine Funktion freigeschaltet und sein
// Element zu sehen ist – solange kommt kein späterer Schritt.
function findTutorialStep() {
  const t = state.tutorial;
  if (t.skipped) return null;
  for (const step of TUTORIAL_STEPS) {
    if (t.steps[step.id]) continue;
    if (step.done && step.done()) { t.steps[step.id] = true; saveGame(); continue; }
    if (step.ready() && isTutorialTargetVisible(step.target())) return { kind: 'step', item: step };
    return null;
  }
  return null;
}

// Hinweise (Gadgets, Cosmetics, …): unabhängig vom Erststart-Tutorial –
// jeder erscheint, sobald seine Funktion freigeschaltet ist
function findTutorialHint() {
  const t = state.tutorial;
  if (t.hintsOff || t.hints === null) return null;
  for (const hint of TUTORIAL_HINTS) {
    if (t.hints[hint.id] || !hint.ready()) continue;
    if (hint.done && hint.done()) { t.hints[hint.id] = true; saveGame(); continue; }
    if (isTutorialTargetVisible(hint.target())) return { kind: 'hint', item: hint };
  }
  return null;
}

// Nächste Box (oder null). Immer nur eine: Die gerade gezeigte bleibt, bis
// sie erledigt ist; sonst hat der Erststart-Schritt Vorrang vor Hinweisen.
function findTutorialItem() {
  const current = tutorial.current;
  if (current && isTutorialEntryOpen(current)) return current;
  return findTutorialStep() || findTutorialHint();
}

// Gilt die gezeigte Box noch? (nicht erledigt, Funktion da, Element zu sehen)
function isTutorialEntryOpen(entry) {
  const t = state.tutorial;
  const { item } = entry;
  if (entry.kind === 'step' ? (t.skipped || t.steps[item.id]) : (t.hintsOff || !t.hints || t.hints[item.id])) return false;
  if (item.done && item.done()) return false;
  return item.ready() && isTutorialTargetVisible(item.target());
}

function buildTutorialBox() {
  const box = document.createElement('div');
  box.className = 'tutorial-box ui-glass';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-live', 'polite');
  box.setAttribute('aria-labelledby', 'tutorial-title');
  box.hidden = true;
  box.innerHTML = `
    <span class="tutorial-arrow" aria-hidden="true"></span>
    <div class="tutorial-head">
      <span class="tutorial-step"></span>
      <button class="tutorial-close" type="button" aria-label="Tutorial schließen">&times;</button>
    </div>
    <p id="tutorial-title" class="tutorial-title"></p>
    <p class="tutorial-text"></p>
    <div class="tutorial-actions">
      <button class="tutorial-skip" type="button">Überspringen</button>
      <button class="tutorial-next" type="button">Weiter</button>
    </div>`;
  document.body.appendChild(box);
  const ring = document.createElement('div');
  ring.className = 'tutorial-ring';
  ring.hidden = true;
  document.body.appendChild(ring);

  Object.assign(tutorial, {
    box, ring,
    arrow: box.querySelector('.tutorial-arrow'),
    stepEl: box.querySelector('.tutorial-step'),
    titleEl: box.querySelector('.tutorial-title'),
    textEl: box.querySelector('.tutorial-text'),
    nextBtn: box.querySelector('.tutorial-next'),
    skipBtn: box.querySelector('.tutorial-skip'),
    closeBtn: box.querySelector('.tutorial-close'),
  });

  // Weiter/Verstanden: diesen Schritt abhaken
  tutorial.nextBtn.addEventListener('click', () => finishTutorialItem());
  // Überspringen: Erststart komplett beenden bzw. bei Hinweisen "Keine Tipps mehr"
  tutorial.skipBtn.addEventListener('click', () => {
    if (!tutorial.current) return;
    if (tutorial.current.kind === 'step') state.tutorial.skipped = true;
    else state.tutorial.hintsOff = true;
    hideTutorialBox();
    saveGame();
  });
  // ×: Erststart schließen (wie Überspringen) bzw. diesen Hinweis abhaken
  tutorial.closeBtn.addEventListener('click', () => {
    if (!tutorial.current) return;
    if (tutorial.current.kind === 'step') {
      state.tutorial.skipped = true;
      hideTutorialBox();
      saveGame();
    } else {
      finishTutorialItem();
    }
  });
}

function finishTutorialItem() {
  const current = tutorial.current;
  if (!current) return;
  if (current.kind === 'step') state.tutorial.steps[current.item.id] = true;
  else state.tutorial.hints[current.item.id] = true;
  hideTutorialBox();
  saveGame();
  updateTutorial();
}

function showTutorialBox(entry) {
  const { box } = tutorial;
  const changed = !tutorial.current || tutorial.current.item !== entry.item;
  tutorial.current = entry;
  if (changed) {
    const { item } = entry;
    const isStep = entry.kind === 'step';
    const number = TUTORIAL_STEPS.indexOf(item) + 1;
    tutorial.stepEl.textContent = isStep ? `Tutorial ${number}/${TUTORIAL_STEPS.length}` : 'Tipp';
    tutorial.titleEl.textContent = item.title;
    tutorial.textEl.textContent = typeof item.text === 'function' ? item.text() : item.text;
    tutorial.nextBtn.textContent = item.button || 'Verstanden';
    tutorial.skipBtn.textContent = isStep ? 'Überspringen' : 'Keine Tipps mehr';
    tutorial.closeBtn.setAttribute('aria-label', isStep ? 'Tutorial schließen' : 'Tipp schließen');
    box.classList.toggle('is-hint', !isStep);
    box.hidden = false;
    tutorial.ring.hidden = false;
    box.classList.remove('is-in');
    void box.offsetWidth;
    box.classList.add('is-in');
    playSound('tutorial');
  }
  if (!tutorial.frame) tutorial.frame = requestAnimationFrame(positionTutorialBox);
}

function hideTutorialBox() {
  tutorial.current = null;
  if (tutorial.box) {
    tutorial.box.hidden = true;
    tutorial.ring.hidden = true;
  }
  cancelAnimationFrame(tutorial.frame);
  tutorial.frame = 0;
}

// Box neben das Ziel setzen (bevorzugte Seite, sonst die mit dem meisten Platz),
// Pfeil auf das Ziel, Leuchtring um das Ziel – jedes Bild neu (folgt Bewegungen)
function positionTutorialBox() {
  tutorial.frame = 0;
  const entry = tutorial.current;
  if (!entry) return;
  const target = entry.item.target();
  if (!target || !target.isConnected) return;
  const rect = target.getBoundingClientRect();
  const { box, ring, arrow } = tutorial;
  const gap = 14;
  const margin = 10;
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const space = {
    right: innerWidth - rect.right - gap - margin,
    left: rect.left - gap - margin,
    bottom: innerHeight - rect.bottom - gap - margin,
    top: rect.top - gap - margin,
  };
  const fits = (side) => (side === 'left' || side === 'right' ? space[side] >= w : space[side] >= h);
  const sides = [entry.item.place || 'right', 'right', 'left', 'bottom', 'top'];
  const side = sides.find(fits) || Object.keys(space).sort((a, b) => space[b] - space[a])[0];

  const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
  let x;
  let y;
  if (side === 'right' || side === 'left') {
    x = side === 'right' ? rect.right + gap : rect.left - gap - w;
    y = clamp(rect.top + rect.height / 2 - h / 2, margin, innerHeight - h - margin);
  } else {
    x = clamp(rect.left + rect.width / 2 - w / 2, margin, innerWidth - w - margin);
    y = side === 'bottom' ? rect.bottom + gap : rect.top - gap - h;
  }
  box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  box.dataset.side = side;
  // Pfeil zeigt auf die Mitte des Ziels (innerhalb der Box-Kante)
  if (side === 'right' || side === 'left') {
    arrow.style.top = `${clamp(rect.top + rect.height / 2 - y, 16, h - 16)}px`;
    arrow.style.left = '';
  } else {
    arrow.style.left = `${clamp(rect.left + rect.width / 2 - x, 16, w - 16)}px`;
    arrow.style.top = '';
  }
  const pad = 6;
  ring.style.transform = `translate(${Math.round(rect.left - pad)}px, ${Math.round(rect.top - pad)}px)`;
  ring.style.width = `${Math.round(rect.width + pad * 2)}px`;
  ring.style.height = `${Math.round(rect.height + pad * 2)}px`;
  ring.style.borderRadius = `${Math.min(parseFloat(getComputedStyle(target).borderTopLeftRadius) + pad || 12, 999)}px`;

  tutorial.frame = requestAnimationFrame(positionTutorialBox);
}

// Regelmäßig: passenden Schritt suchen, anzeigen oder ausblenden
function updateTutorial() {
  if (!tutorial.box) return;
  if (isTutorialBlocked()) {
    if (tutorial.current) hideTutorialBox();
    return;
  }
  // Ausgangsstand für ältere Spielstände: schon Freigeschaltetes gilt als erledigt
  if (state.tutorial.hints === null) {
    state.tutorial.hints = {};
    TUTORIAL_HINTS.forEach((hint) => { if (hint.ready()) state.tutorial.hints[hint.id] = true; });
    saveGame();
  }
  autoOpenUpgradesForFirstPort();
  const current = tutorial.current;
  // Aktion selbst ausgeführt -> automatisch abhaken und weiter
  if (current && current.item.done && current.item.done()) {
    finishTutorialItem();
    return;
  }
  const entry = findTutorialItem();
  if (!entry) {
    if (current) hideTutorialBox();
    return;
  }
  showTutorialBox(entry);
}

function initTutorial() {
  buildTutorialBox();
  setInterval(updateTutorial, TUTORIAL_CHECK_MS);
  window.addEventListener('resize', () => {
    if (tutorial.current && !tutorial.frame) tutorial.frame = requestAnimationFrame(positionTutorialBox);
  });
}

function init() {
  // Zeitpunkt des letzten Speicherns lesen, bevor init neu speichert (Startbildschirm)
  let startupSavedAt = 0;
  try { startupSavedAt = (JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') || {}).savedAt || 0; } catch (error) { /* egal */ }
  loadGame();
  if (upsRefundDue) { state.rubies += upsRefundDue; upsRefundDue = 0; saveGame(); } // verlorene USV (usv.js)
  if (isChapter2()) garageCam.view = 'rack'; // immer in der Gesamtansicht des Standorts starten, nicht am Switch
  buildPorts();
  buildSfpSlots();
  applySwitchModel();              // V1 oder V2: Gehäuse, Name, Anzahl Steckplätze
  buildUpgrades();
  buildGadgets();
  initShopTabs();
  initShop();                      // Fenster "Shop": Kauf des SculptNet V2
  initCosmetics();                 // Register "Cosmetics": Klick-Effekte wählen
  initDock();                      // Knopfleiste rechts: Upgrades / Aufträge / Shop
  initOrders();                    // Fenster "Aufträge": Auftragsbrett
  initBase();                      // Basis: V3 verkaufen, Garage (Knopf ab vollem V3)
  initRack();                      // Rack in der Garage: Einschübe, Haupt-Switch wählen
  initAchievements();              // Kapitel 2: Errungenschaften (Knopf erst ab Kapitel 2)
  initShopSite();                 // Website im Shop-Fenster (Seiten + Adressleiste)
  initShopInfo(); // "?"-Beschreibungen: schließen bei Klick außerhalb / Escape
  initLuckyCat();
  buildShelf();                    // Gadget-Regal: ein Fach je Gadget (noch alle verborgen)
  applyGadgets();                  // gekaufte Gadgets sichtbar machen (Fächer im Regal)
  renderAllBoosts();               // laufende Boosts nach dem Neuladen weiter anzeigen
  resolvePendingSpin();            // Spin, der beim Neuladen noch lief, einlösen
  initEnergyWheel();               // Glücksrad aufbauen, Spin beim Neuladen einlösen
  updateUI(); // erster Aufbau: Freischaltungen ohne Animation (auch für ältere Spielstände)
  updateNewContent(); // "!"-Hinweise (ältere Spielstände: Vorhandenes gilt als gesehen)
  uiReady = true;

  // Spielstand direkt im aktuellen Format speichern (wandelt alte Spielstände um)
  saveGame();

  // Klick-Eingabe (siehe registerClick): Pointer für Maus/Touch/Stift, click für Tastatur
  wrapperEl.addEventListener('pointerdown', onSwitchPointerDown);
  wrapperEl.addEventListener('pointerup', onSwitchPointerUp);
  wrapperEl.addEventListener('pointercancel', onSwitchPointerCancel);
  wrapperEl.addEventListener('lostpointercapture', onSwitchPointerCancel);
  switchEl.addEventListener('click', clickSwitch);
  initClickEffects(); // Überhitzung + Matrix-Regen (nur Optik)
  initMenuAndModals();
  initAdminPanel();
  initTutorial();                  // Tutorialboxen (Erststart + Hinweise im Spielverlauf)
  initLevelRoadmap();              // Level im Header: Roadmap beim Darüberfahren

  // Startbildschirm (startbild.js) bei jedem echten Laden; nach einem Sprung
  // im Admin Panel direkt ins Spiel. Neuer Spielstand: danach das Geschenk.
  if (sessionStorage.getItem(SCENE_START_KEY)) {
    if (!state.introDone) startIntro();
  } else {
    openStartup({
      hasGame: state.introDone,
      site: getSiteInfo().title,
      rate: formatRate(getEffectiveBitsPerSecond()),
      savedAt: startupSavedAt,
    }, {
      onContinue() {},
      onFirstStart: startIntro,
      onNewGame: deleteSaveGame,
    });
  }
  startScene(); // nach einem Sprung im Admin Panel

  setInterval(gameTick, TICK_INTERVAL);
  setInterval(saveGame, SAVE_INTERVAL);

  // Zusätzlich speichern, wenn der Tab verlassen oder geschlossen wird
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveGame();
  });
  window.addEventListener('beforeunload', saveGame);
}

init();
