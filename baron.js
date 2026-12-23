/* =========================================================
 * Don Bytero: Telefon im Aktionsmenü und Deal für die Dschungelhalle
 * (geladen vor script.js, daher greifen nur Funktionen auf dessen Werte zu)
 *
 *  - Anruf 1: Steht im Keller das zweite Rack, klingelt das Telefon (Knopf
 *    „Telefon“). Ab dann bleibt der Knopf für immer da.
 *  - Anruf 2: Ist der Keller voll (isCellarFull: alle HE der zwei Racks
 *    belegt, zwei Patchpanels), macht er sein Angebot. Danach steht im
 *    Fenster „Basis“ der Deal (Kapitelabschluss 'jungle' in kapitel.js):
 *    Umzug JUNGLE_TOTAL, davon zahlst du ein Viertel (JUNGLE_PRICE), den Rest
 *    legt Bytero aus (Schulden, JUNGLE_LOAN).
 *  - Nach der Anzahlung kein Anruf mehr: Der Umzugsfilm startet sofort
 *    (payJungleDeposit → moveToJungle). Die Anrufe 3 und 4 gibt es nur
 *    noch in älteren Spielständen.
 *  - Anruf 5: in der Halle, BARON_ROOM_CALL_MS nach der Ankunft. Bytero warnt
 *    vor dem Nebenraum, danach geht dort das Licht an (halle.js, isSideRoomLit).
 *  - Anrufe 6 bis 10: Bytero hat ein Teil bezahlt (Schulden, siehe unten).
 *  - state.baron: call (1 bis 10), phase 'ring' → 'call' → 'done', log = alles
 *    Gesagte ({ w: 'b' Bytero, 'p' Spieler, 's' Hinweis, 'm' Mailbox, t }),
 *    from = Beginn des aktuellen Anrufs im log, node/shown = Stelle im
 *    Gespräch, deposit = Zeitpunkt der Anzahlung.
 *  - Ablehnen geht nicht wirklich: Er ruft sofort wieder an. Wer nicht
 *    abhebt, bekommt nach BARON_MAILBOX_MS eine Sprachnachricht.
 *  - Das Gespräch läuft nur weiter, solange das Fenster offen ist. Die
 *    Antworten sind nur Schein, alle Wege führen zum selben Ende.
 * ========================================================= */
const BARON_RACKS = 2;             // so viele Racks im Keller, dann klingelt es
const BARON_RING_MS = 6000;        // Abstand der Klingeltöne
const BARON_RINGS = 3;             // so oft klingelt es am Stück
const BARON_MAILBOX_MS = 90000;    // so lange nicht abgehoben: Sprachnachricht
const BARON_NEXT_CALL_MS = 15000;  // Pause zwischen zwei Anrufen
const BARON_LOG_MAX = 200;
const BARON_STARTS = { 1: 'start', 2: 'deal', 3: 'ready', 4: 'ready', 5: 'crew', 6: 'paySwitch', 7: 'payServer', 8: 'payNas', 9: 'payFan', 10: 'payUps', 11: 'staff' };
const BARON_PANELS = 2;            // Patchpanels, damit der Keller als voll gilt
const BARON_ROOM_CALL_MS = 60000;  // so lange nach der Ankunft in der Halle: Anruf 5 (Nebenraum, halle.js)

// Alle Gespräche. say = Byteros Sätze nacheinander, dann choices
// (Antworten des Spielers, next = nächster Abschnitt) oder end.
const BARON_CALL = {
  // ----- Anruf 1: erster Kontakt (Rack 2 steht) -----
  start: {
    say: [
      'Hallo. Hier spricht der Don Bytero.',
      'Du kennst mich nicht. Ich kenne dich. Das ist normal so.',
    ],
    choices: [
      { text: 'Wer ist da?', next: 'who' },
      { text: 'Woher haben Sie meine Nummer?', next: 'number' },
      { text: 'Kein Interesse.', next: 'nope' },
    ],
  },
  who: {
    say: [
      'Ein Freund. Ein sehr großzügiger Freund. Mit sehr großen Freunden.',
      'Ich bin Geschäftsmann. Import, Export. Hauptsächlich Import. Von Export.',
    ],
    choices: [
      { text: 'Und was wollen Sie von mir?', next: 'pitch' },
      { text: 'Das klingt illegal.', next: 'legal' },
    ],
  },
  number: {
    say: [
      'Steht auf dein Router. Unten. Mit Aufkleber. Sehr unsicher, mein Freund.',
      'Ich habe auch dein WLAN-Passwort gesehen. Bei mir ist Passwort „Passwort“. Mit großem P. Niemand erwartet.',
    ],
    choices: [
      { text: 'Und was wollen Sie von mir?', next: 'pitch' },
      { text: 'Das klingt illegal.', next: 'legal' },
    ],
  },
  nope: {
    say: [
      'Interessant. Dein Keller hat übrigens nur eine Tür.',
      'Ich frage nochmal. Freundlich. Mit Lächeln. Du siehst Lächeln nicht, aber es ist da.',
    ],
    choices: [
      { text: 'Na gut. Ich höre zu.', next: 'pitch' },
      { text: 'Ich höre sehr gerne zu.', next: 'pitch' },
    ],
  },
  legal: {
    say: [
      'Ist alles legal. Fast legal. Legal-ähnlich.',
      'Mein Anwalt sagt, solange niemand fragt, ist kein Problem. Mein Anwalt ist auch mein Cousin. Er hat Diplom. Ich habe selbst gedruckt.',
    ],
    choices: [
      { text: 'Okay … was wollen Sie?', next: 'pitch' },
    ],
  },
  pitch: {
    say: [
      'Ich habe Daten. Sehr viele Daten. Über Gewürze.',
      'Oregano. Paprika. Weißes Mehl. Sehr viel weißes Mehl. Ich bin großer Bäcker.',
      'Mein Neffe sagt, ich brauche „Cloud“. Ich habe Fenster aufgemacht. Ist nur Regen.',
      'Du hast Racks. Du hast Ahnung. Ich habe Geld. In Koffer. In Matratze. In andere Matratze.',
    ],
    choices: [
      { text: 'Was genau soll ich tun?', next: 'offer' },
      { text: 'Wie viel Geld?', next: 'money' },
    ],
  },
  money: {
    say: [
      'So viel, dass ich habe vergessen die Zahl. Ich habe Taschenrechner gekauft. Er hat auch aufgegeben.',
    ],
    choices: [
      { text: 'Was genau soll ich tun?', next: 'offer' },
    ],
  },
  offer: {
    say: [
      'Ich habe eine Halle. Weit weg. Viel Platz, viel Strom, keine Nachbarn. Fast keine.',
      'Ist grün dort. Sehr grün. Und warm. Du brauchst keine Jacke. Und keine Fragen.',
      'Dein Keller ist bald voll. Ich sehe das. Ich sehe alles. Mit Brille noch mehr.',
      'Wenn kein Platz mehr, ich rufe wieder an. Dann wir machen Geschäft.',
    ],
    choices: [
      { text: 'Und wenn ich Nein sage?', next: 'threat' },
      { text: 'Ich überlege es mir.', next: 'bye' },
    ],
  },
  threat: {
    say: [
      'Dann ich bin traurig. Wenn ich traurig bin, mein Cousin ist auch traurig.',
      'Er ist sehr groß, mein Cousin. Er weint mit Fäusten.',
    ],
    choices: [
      { text: 'Ich überlege es mir.', next: 'bye' },
    ],
  },
  bye: {
    say: [
      'Gut. Du stellst keine Fragen, ich stelle keine Fragen. Wir sind Freunde. Wie Pferd und Kutsche.',
      'Ciao. Oder wie man bei euch sagt: Tschüssikowski.',
      'PS: Diese Gespräch hat nie stattgefunden. Bitte nicht speichern.',
    ],
    end: true,
  },

  // ----- Anruf 2: das Angebot (Keller voll) -----
  deal: {
    say: [
      'Ich bin es wieder. Dein Freund. Der Don.',
      'Ich habe gehört, dein Keller ist voll. Mein Herz blutet. Meistens blutet anderes.',
      'Also, mein Angebot: Du kommst mit deine Racks in meine Halle. Im Dschungel. Ist sehr schön. Hat sogar Papagei.',
    ],
    choices: [
      { text: 'Und was kostet mich das?', next: 'cost' },
      { text: 'Dschungel? Ernsthaft?', next: 'jungle' },
    ],
  },
  jungle: {
    say: [
      'Ja. Viel Grün, viel Platz, keine Polizei. Fast keine. Einer. Er ist mein Cousin.',
      'Strom kommt aus Generator. Generator kommt aus Lastwagen. Lastwagen kommt aus … fragen wir nicht.',
      'Und Papagei kann schon drei Wörter. Zwei davon darf ich nicht sagen am Telefon.',
    ],
    choices: [
      { text: 'Und was kostet mich das?', next: 'cost' },
    ],
  },
  cost: {
    say: [
      'Umzug kostet {total}. Für Transport, Halle und Undercover. Du zahlst nur ein Viertel: {price}.',
      'Undercover ist teuer. Wir brauchen Sonnenbrillen. Viele Sonnenbrillen. Auch für Nacht.',
      'Den Rest lege ich aus. Du zahlst zurück. Irgendwann. Irgendwie. Ich schreibe alles in mein Telefon. Ich habe gelernt Taschenrechner-App.',
    ],
    choices: [
      { text: 'Und wenn ich nicht zurückzahlen kann?', next: 'interest' },
      { text: 'Klingt fair.', next: 'fair' },
    ],
  },
  interest: {
    say: [
      'Zinsen sind wie Familie. Werden immer mehr und gehen nie weg.',
      'Aber keine Sorge. Ich bin geduldiger Mann. Meistens.',
    ],
    choices: [
      { text: 'Na gut. Deal.', next: 'close' },
      { text: 'Ich muss darüber schlafen.', next: 'close' },
    ],
  },
  fair: {
    say: [
      'Ist sehr fair. Ich bin bekannt für Fairness. Und für andere Sachen. Aber auch für Fairness.',
    ],
    choices: [
      { text: 'Na gut. Deal.', next: 'close' },
    ],
  },
  close: {
    say: [
      'Wunderbar! Du zahlst Anzahlung, dann kommen die Jungs. Um drei Uhr nachts. Mit Hubschrauber.',
      'Mach dir keine Sorgen wegen der Nachbarn. Die schlafen. Dafür sorgen wir.',
      'Alles steht in dein Fenster „Basis“. Ich habe selbst geschrieben. Mit Hilfe von Neffe. Er kann Buchstaben.',
    ],
    end: true,
  },

  // Frühere Anrufe 3 und 4 (nur noch in älteren Spielständen, die gerade dort stehen)
  ready: {
    say: [
      'Gute Nachricht! Hubschrauber fliegt wieder.',
      'Mein Cousin hat ihn getrocknet. Mit Föhn. Hat drei Stunden gedauert. Föhn ist jetzt kaputt.',
      'Die Jungs sind schon unterwegs. Sonnenbrillen haben sie auch. Ist Nacht, aber Sonnenbrille ist Sonnenbrille.',
      'Steig ein, wenn du bereit bist.',
    ],
    choices: [
      { text: 'Ist das sicher?', next: 'safe' },
      { text: 'Bin bereit.', next: 'go' },
    ],
  },
  safe: {
    say: [
      'Sicher? Natürlich! Wir haben zwei Sicherheitsgurte. Einer ist für dich. Einer ist für die Racks.',
      'Die Racks sind mir wichtiger. Nicht persönlich nehmen.',
    ],
    end: true,
  },
  go: {
    say: [
      'Gut! Wir sehen uns im Dschungel.',
      'Ah, und da ist ein Papagei in der Halle. Er ist nicht von mir. Er hat aber mein Name gelernt. Keine Ahnung, wie.',
    ],
    end: true,
  },

  // ----- Anruf 5: in der Halle, Bytero warnt vor dem Nebenraum (halle.js) -----
  crew: {
    say: [
      'Hallo! Bist du gut gelandet? Der Pilot sagt ja. Der Pilot sagt immer ja. Auch einmal, als wir nicht gelandet sind.',
      'Hör zu. Links in der Halle ist ein Fenster. Dahinter ist Nebenraum.',
      'Nebenan arbeitet meine Mann. Du nix klopfen, nix fragen, nix Fenster gucken.',
    ],
    choices: [
      { text: 'Was macht er da?', next: 'pack' },
      { text: 'Wer ist das?', next: 'whoRoom' },
      { text: 'Okay. Nix gucken.', next: 'deal5' },
    ],
  },
  pack: {
    say: [
      'Er packt Urlaubsfotos ein. Sehr viele Urlaubsfotos. Ich war oft im Urlaub.',
      'Steht auch drauf. URLAUBSFOTOS. Mit Stempel. Ist offiziell.',
    ],
    choices: [
      { text: 'Wer ist das?', next: 'whoRoom' },
      { text: 'Okay. Nix gucken.', next: 'deal5' },
    ],
  },
  whoRoom: { // eigener Name: "who" gehört zu Anruf 1
    say: [
      'Name? Er hat keine Name. Hatte mal eine. Hat er verloren. In Panama.',
      'Er ist sehr ruhig. Er macht nur Licht an und Licht aus. Wenn er Licht aus macht, du hast nix gesehen.',
    ],
    choices: [
      { text: 'Was macht er da?', next: 'pack' },
      { text: 'Okay. Nix gucken.', next: 'deal5' },
    ],
  },
  deal5: {
    say: [
      'Gut. Du bist kluge Mann. Oder kluge Frau. Ich gucke auch nicht so genau.',
      'Ich sage ihm, er kann Licht anmachen. Ciao!',
    ],
    end: true,
  },

  // ----- Anrufe 6 bis 10: Bytero hat ein Teil bezahlt (je Bauart einmal, BYTERO_PAYS) -----
  paySwitch: {
    say: [
      'Ich habe gehört, du hast neue Switch. Von mein Geld. Sehr schöne Switch.',
      'Hat viele Löcher. Wie mein Alibi. Aber funktioniert trotzdem.',
      'Ich schreibe auf. Ich habe kleine Buch. Ist nicht mehr so klein.',
    ],
    choices: [
      { text: 'Danke, Don.', next: 'paySwitchEnd' },
      { text: 'Wann muss ich zurückzahlen?', next: 'paySwitchEnd' },
    ],
  },
  paySwitchEnd: {
    say: [
      'Zurückzahlen? Haha. Du bist lustig. Ich mag lustige Leute. Sie leben meistens länger.',
      'Steck Kabel rein. Kunden zahlen, du zahlst, alle sind glücklich. Ciao!',
    ],
    end: true,
  },
  payServer: {
    say: [
      'Server ist wie Familie. Man füttert, er wird dick, er arbeitet.',
      'Wie mein Cousin. Nur Cousin arbeitet nicht. Und isst mehr.',
      'Ich habe bezahlt. Bar. Verkäufer hat Geld gezählt und geweint. Vor Freude, glaube ich.',
    ],
    choices: [
      { text: 'Warum hat er geweint?', next: 'payServerEnd' },
      { text: 'Läuft schon, danke.', next: 'payServerEnd' },
    ],
  },
  payServerEnd: {
    say: [
      'Geldscheine waren ein bisschen nass. Lange Geschichte. Mit Boot.',
      'Steht alles auf deine Rechnung. Mit Liebe. Und mit Zinsen, aber die rechne ich später. Ciao!',
    ],
    end: true,
  },
  payNas: {
    say: [
      'Du hast Festplattenschrank gekauft! Mit mein Geld! Sehr gut!',
      'Da kommen jetzt Urlaubsfotos drauf. Viele Urlaubsfotos. Bitte nicht angucken. Sind privat. Und Beweis.',
    ],
    choices: [
      { text: 'Beweis wofür?', next: 'payNasEnd' },
      { text: 'Ich gucke nicht.', next: 'payNasEnd' },
    ],
  },
  payNasEnd: {
    say: [
      'Beweis, dass ich schöne Urlaub hatte. Was dachtest du denn?',
      'Und mach Sicherheitskopie. Wenn Fotos weg sind, du bist auch weg. Nur Spaß. Meistens. Ciao!',
    ],
    end: true,
  },
  payFan: {
    say: [
      'Ich habe gehört, du brauchst Wind. Ich kenne Wind. Wind schuldet mir auch Geld.',
      'Lüfter ist gut. Wenn Polizei kommt, du machst ihn an und alle Papiere fliegen weg.',
    ],
    choices: [
      { text: 'So funktioniert das nicht.', next: 'payFanEnd' },
      { text: 'Gute Idee, Don.', next: 'payFanEnd' },
    ],
  },
  payFanEnd: {
    say: [
      'Bei mir funktioniert alles so. Ich habe auch Papagei trainiert für Notfall. Er schreit „Ich war im Kino“.',
      'Ist aufgeschrieben. Steht in kleine Buch, unter W wie Wind. Ciao!',
    ],
    end: true,
  },
  payUps: {
    say: [
      'Batterie-Kiste! Du hast Batterie-Kiste von mir!',
      'Strom weg, Akku da. Wie bei mir: Polizei da, ich weg. Gleiches Prinzip.',
      'Mein Neffe sagt, mit USV Switches laufen schneller. Ich habe auch so eine für mein Auto. Auto ist jetzt im Fluss.',
    ],
    choices: [
      { text: 'Was ist passiert?', next: 'payUpsEnd' },
      { text: 'Danke für die USV.', next: 'payUpsEnd' },
    ],
  },
  payUpsEnd: {
    say: [
      'Nix passiert. Auto wollte schwimmen. Ich respektiere Entscheidung.',
      'Akku musst du selbst tauschen. Ich bezahle nur einmal. Ich bin großzügig, nicht verrückt. Ciao!',
    ],
    end: true,
  },

  // ----- Anruf 11: „wegen Personal“, sobald das erste Hochrack steht (dieter.js) -----
  staff: {
    say: [
      'Ich bin es. Wegen Personal. Du hast jetzt große Schrank. Große Schrank braucht Mann, der guckt.',
      'Ich habe Mann für dich. Deutscher. Dieter. Sitzt seit 1998 in meine Halle.',
      'Ich weiß nicht, wie er reingekommen ist. Er geht auch nicht mehr raus. Ich habe gefragt. Er hat Kaffee gekocht.',
    ],
    choices: [
      { text: 'Was kann er?', next: 'staffSkill' },
      { text: 'Was kostet er?', next: 'staffPrice' },
    ],
  },
  staffSkill: {
    say: [
      'Er guckt auf Bildschirm und sagt, was kaputt ist. Er hat immer recht. Das ist sehr nervig.',
      'Und er macht Bits schneller. Ich weiß nicht wie. Ich glaube, er redet mit den Kabeln.',
    ],
    choices: [
      { text: 'Was kostet er?', next: 'staffPrice' },
    ],
  },
  staffPrice: {
    say: [
      'Billig. Sehr billig. Fast geschenkt. Bitte nimm ihn. Er isst meine Bratwurst.',
      'Steht in dein Fenster „Renovierung“. Ich habe ihn unter Möbel eingetragen. Er hat sich nicht beschwert. Ciao!',
    ],
    end: true,
  },
};

const BARON_MAILBOXES = {
  1: 'Warum du nicht abhebst? Ich bin beleidigt. Wenn ich beleidigt bin, mein Cousin ist auch beleidigt. Ruf zurück. Ist nett gemeint.',
  2: 'Ich bin es. Der Don. Dein Keller ist voll, ich sehe das durch … egal. Ruf zurück. Ich habe Angebot. Sehr gutes. Fast legal.',
  3: 'Hallo? Geld ist da, Hubschrauber ist da, du bist nicht da. Die Jungs warten vor deinem Haus. Nachbarn gucken schon. Ruf zurück, bevor sie Fotos machen.',
  4: 'Hubschrauber ist da. Steht vor deinem Haus. Nachbarn gucken schon. Komm raus, bevor sie Fotos machen. Ist nicht gut für Undercover.',
  5: 'Ich bin es. Wegen Nebenraum. Ist wichtig. Du nix klopfen, nix fragen. Ruf zurück, dann erkläre ich, was du nicht weißt.',
  6: 'Ich bin es. Wegen Switch. Hat mein Geld gekostet. Ich wollte nur sagen: Ich weiß das. Ruf zurück.',
  7: 'Server ist bezahlt. Bar. Ein bisschen nass. Ruf zurück, dann erzähle ich von Boot.',
  8: 'Hallo? Wegen Festplattenschrank. Ist wichtig. Sind meine Urlaubsfotos. Ruf zurück, bevor jemand guckt.',
  9: 'Ich habe dir Wind gekauft. Du hebst nicht ab. Ich bin ein bisschen beleidigt. Wind auch.',
  10: 'Batterie-Kiste ist bezahlt. Du rufst nicht an. Mein Auto hat auch nicht angerufen. Jetzt ist es im Fluss. Nur so Info.',
  11: 'Ich bin es. Wegen Personal. Ich habe Mann für dich. Er heißt Dieter. Er ist schon da. Er war immer schon da. Ruf zurück.',
};
const BARON_DECLINED = [ // Untertitel beim Klingeln, nach jedem Ablehnen schärfer
  'ruft an …',
  'ruft sofort wieder an …',
  'Verbindung schlecht? Er ruft nochmal an …',
  'hat sehr viel Zeit. Ruft wieder an …',
];
const BARON_AVATAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="baron-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e3a2f"/><stop offset="1" stop-color="#0b1612"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#baron-bg)"/><path d="M10 64c2-13 11-19 22-19s20 6 22 19z" fill="#14181d"/><path d="M26 45l6 9 6-9z" fill="#e5e7eb"/><path d="M30.5 47h3l1 9h-5z" fill="#b91c1c"/><ellipse cx="32" cy="30" rx="12.5" ry="14" fill="#c08a5b"/><path d="M19 27c0-10 6-14 13-14s13 4 13 14c-2-5-6-7-13-7s-11 2-13 7z" fill="#111"/><rect x="20" y="25.5" width="10.5" height="6" rx="2.5" fill="#0a0a0a"/><rect x="33.5" y="25.5" width="10.5" height="6" rx="2.5" fill="#0a0a0a"/><path d="M30.5 27.5h3" stroke="#0a0a0a" stroke-width="1.6"/><path d="M22 27l3-1" stroke="#9ca3af" stroke-width="0.9" stroke-linecap="round"/><path d="M24 37c3 2.4 13 2.4 16 0" stroke="#3b2414" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M28 39q4 2.3 8 0" stroke="#7c2d12" stroke-width="1.2" fill="none"/><rect x="33.6" y="38.6" width="2" height="1.8" rx="0.4" fill="#fbbf24"/></svg>';
const BARON_PHONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5h2.6l1.6 4.4-2.1 1.4a11 11 0 0 0 6 6l1.4-2.1 4.4 1.6v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/></svg>';

const baronUi = { key: null, timer: null, typing: false, rings: 0, ringAt: 0, seen: 0 }; // seen: so viele Einträge standen schon im Bild

function loadBaronState(saved) {
  if (!saved || typeof saved !== 'object' || !['ring', 'call', 'done'].includes(saved.phase)) return null;
  const node = typeof saved.node === 'string' && BARON_CALL[saved.node] ? saved.node : null;
  const log = Array.isArray(saved.log)
    ? saved.log.filter((e) => e && ['b', 'p', 's', 'm'].includes(e.w) && typeof e.t === 'string').slice(-BARON_LOG_MAX).map(({ w, t }) => ({ w, t }))
    : [];
  return {
    call: BARON_STARTS[saved.call] ? saved.call : 1, // ältere Stände: erster Anruf
    phase: saved.phase === 'call' && !node ? 'done' : saved.phase,
    at: isValidAmount(saved.at) ? saved.at : Date.now(),
    callAt: isValidAmount(saved.callAt) ? saved.callAt : 0,
    endAt: isValidAmount(saved.endAt) ? saved.endAt : 0,
    node,
    shown: Number.isInteger(saved.shown) && saved.shown >= 0 && node ? Math.min(saved.shown, BARON_CALL[node].say.length) : 0,
    declines: Number.isInteger(saved.declines) && saved.declines > 0 ? Math.min(saved.declines, 99) : 0,
    mailbox: saved.mailbox === true,
    known: saved.known === true,
    deposit: isValidAmount(saved.deposit) ? saved.deposit : 0,
    from: Number.isInteger(saved.from) && saved.from >= 0 ? Math.min(saved.from, log.length) : 0,
    log,
    debt: loadBaronDebt(saved),
    owed: BYTERO_PAYS[saved.owed] ? saved.owed : '', // bezahlt, liegt noch im Inventar
    calls: Array.isArray(saved.calls) ? saved.calls.filter((id) => BYTERO_PAYS[id]).slice(0, 5) : [], // Anrufe, die noch kommen
    callsAt: isValidAmount(saved.callsAt) ? saved.callsAt : 0,
    staff: saved.staff === true, // Anruf 11 kam: Dieter steht in der Renovierung (dieter.js)
  };
}

/* ----- Schulden bei Bytero -----
 * Den Umzug in die Halle zahlt man nur zu einem Viertel (JUNGLE_PRICE), den Rest
 * (JUNGLE_LOAN) legt Bytero aus. In der Halle darf er danach je Bauart genau ein
 * Teil bezahlen (Shop: Knopf „Bytero zahlt“), der Preis kommt auf die Schulden.
 * Zurückzahlen geht nicht. Nach jedem solchen Kauf ruft er an (Anrufe 6 bis 10),
 * sobald das Teil eingebaut ist. Von ihm bezahlte Teile tragen bytero: true und
 * bringen beim Verkauf nichts (bearbeiten.js). Alles steht im Telefon. */
const BYTERO_PAYS = {
  switch: { name: 'Switch', call: 6 },
  server: { name: 'Server', call: 7 },
  nas: { name: 'NAS', call: 8 },
  fan: { name: 'Lüftereinschub', call: 9 },
  ups: { name: 'USV', call: 10 },
};
const BYTERO_CALL_DELAY_MS = 4000; // so lange nach dem Einbau klingelt es

function loadBaronDebt(saved) {
  const debt = {};
  const raw = saved.debt && typeof saved.debt === 'object' ? saved.debt : {};
  ['move', ...Object.keys(BYTERO_PAYS)].forEach((id) => { if (isValidAmount(raw[id]) && raw[id] > 0) debt[id] = Math.floor(raw[id]); });
  if (!debt.move && isValidAmount(saved.deposit) && saved.deposit > 0) debt.move = JUNGLE_LOAN; // schon umgezogen
  return debt;
}

const getByteroDebt = () => (getBaron() ? Object.values(state.baron.debt).reduce((sum, value) => sum + value, 0) : 0);

// Zu welcher Bauart gehört das Produkt (null: zahlt Bytero nicht)
function getByteroKind(item) {
  if (!item) return null;
  if (item.rack) return 'switch';
  if (item.serverItem) return 'server';
  return item.deviceItem && BYTERO_PAYS[item.id] ? item.id : null;
}

// Bauart schon von Bytero bezahlt?
const hasByteroPaid = (kind) => Boolean(getBaron() && state.baron.debt[kind]);

// Darf Bytero das gerade bezahlen? Nur in der Halle, erst nach dem Anruf über
// den Nebenraum, je Bauart einmal, und nur, wenn es sonst am Geld scheitern würde
// oder kaufbar wäre (nicht gesperrt, nicht voll, nichts im Inventar)
function canByteroPay(item) {
  const kind = getByteroKind(item);
  const baron = getBaron();
  if (!kind || !baron || getSite() !== 'jungle' || baron.call < 5 || hasByteroPaid(kind)) return false;
  if (garageMove.running || rackFx.busy) return false;
  if (item.rack && getRackSwitchCount() >= getPowerSlots()) return false;
  return ['affordable', 'available'].includes(getRackProductStatus(item));
}

// Bytero zahlt: Preis auf die Schulden, das Teil kommt ins Inventar und wird
// gleich aufgestellt (buyRackProduct ohne Abbuchung)
function buyWithBytero(item) {
  if (!canByteroPay(item)) return false;
  const kind = getByteroKind(item);
  const price = getItemPrice(item);
  if (!buyRackProduct(item.id, true)) return false;
  state.baron.debt[kind] = price;
  state.baron.owed = kind;
  addBaronLog('s', `Bytero zahlt: ${BYTERO_PAYS[kind].name} · ${formatRubies(price)} auf deine Schulden`);
  baronUi.key = null;
  saveGame();
  return true;
}

// Beim Einbau aus dem Inventar (racks.js finishPlacing): Teil markieren, Anruf vormerken
function markByteroItem(kind, id, target) {
  const baron = getBaron();
  const pay = baron && baron.owed && baron.owed === getByteroKind(getShopItem(id)) ? baron.owed : '';
  if (!pay) return;
  const item = kind === 'switch' ? state.rack.units[target]
    : kind === 'device' ? getDeviceAt(target)
    : kind === 'server' ? getServerAt(target) : null;
  if (!item) return;
  item.bytero = true;
  baron.owed = '';
  baron.calls.push(pay);
  baron.callsAt = Date.now() + BYTERO_CALL_DELAY_MS;
  saveGame();
}

// Schuldenzähler oben im Telefon, darunter aufgeklappt die Posten
function getByteroDebtHtml() {
  const debt = state.baron.debt;
  const total = getByteroDebt();
  if (!total) return '';
  const rows = [['move', 'Umzug in die Halle'], ...Object.entries(BYTERO_PAYS).map(([id, pay]) => [id, pay.name])]
    .filter(([id]) => debt[id])
    .map(([id, name]) => `<li><span>${name}</span><b>${formatRubies(debt[id])}</b></li>`).join('');
  const open = Object.keys(BYTERO_PAYS).filter((id) => !debt[id]).map((id) => BYTERO_PAYS[id].name);
  return `<details class="baron-debt"${baronUi.debtOpen ? ' open' : ''}>
      <summary><span>Du schuldest Don Bytero</span><b>${formatRubies(total)}</b></summary>
      <ul>${rows}</ul>
      <p>${open.length ? `Er zahlt dir noch je ein Teil: ${open.join(', ')}. Im Shop: „Bytero zahlt“.` : 'Mehr zahlt er nicht. Er ist großzügig, nicht verrückt.'} Zurückzahlen? Er lacht nur.</p>
    </details>`;
}

const getBaron = () => (isChapter2() ? state.baron : null);
const isBaronRinging = () => Boolean(getBaron()) && state.baron.phase === 'ring';
const isBaronWindowOpen = () => openDockWindow === 'phone';
const getBaronText = (text) => text.replace('{price}', formatRubies(JUNGLE_PRICE)).replace('{total}', formatRubies(JUNGLE_TOTAL));

// Keller voll: beide Racks, keine HE mehr frei, zwei Patchpanels
function isCellarFull() {
  const patch = getPatch();
  return isChapter2() && getSite() === 'cellar' && getRackTotal() >= BARON_RACKS && getFreeRackSlotCount() === 0
    && Boolean(patch) && patch.panels.length >= BARON_PANELS;
}

// Angebot (Anruf 2) gehört, Anzahlung noch offen?
const hasJungleOffer = () => Boolean(getBaron()) && state.baron.call >= 2 && !(state.baron.call === 2 && state.baron.phase !== 'done');
const isJunglePaid = () => Boolean(getBaron()) && state.baron.deposit > 0;
const canPayJungle = () => hasJungleOffer() && !isJunglePaid() && isCellarFull() && state.rubies >= JUNGLE_PRICE;

function addBaronLog(w, t) {
  state.baron.log.push({ w, t });
  if (state.baron.log.length > BARON_LOG_MAX) {
    state.baron.log.shift();
    state.baron.from = Math.max(0, state.baron.from - 1);
  }
}

// Neuer Anruf: Telefon klingelt (Knopf wackelt, Klingelton)
function ringBaron(call, now = Date.now()) {
  Object.assign(state.baron, { call, phase: 'ring', at: now, callAt: 0, node: null, shown: 0, declines: 0, mailbox: false, from: state.baron.log.length });
  baronUi.rings = 0;
  baronUi.ringAt = 0;
  baronUi.key = null;
  saveGame();
}

// Anruf 1 ab Rack 2, Anruf 2, sobald der Keller voll ist, Anruf 5 (Nebenraum)
// eine Weile nach der Ankunft in der Halle. Erst danach geht nebenan das Licht an
function checkBaronCall(now) {
  if (!isChapter2()) return;
  if (getSite() === 'jungle') {
    const baron = state.baron;
    if (baron && baron.call >= 3 && baron.call < 5 && baron.phase === 'done' && !garageMove.running
      && now - Math.max(state.garage.jungleAt, baron.endAt) >= BARON_ROOM_CALL_MS) ringBaron(5, now);
    // Bytero hat etwas bezahlt: kurz nach dem Einbau ruft er an (einer nach dem anderen)
    else if (baron && baron.calls.length && baron.phase === 'done' && !garageMove.running && now >= Math.max(baron.callsAt, baron.endAt + BARON_NEXT_CALL_MS)) {
      ringBaron(BYTERO_PAYS[baron.calls.shift()].call, now);
    }
    // Erstes Hochrack steht: Anruf „wegen Personal“, danach gibt es Dieter (dieter.js)
    else if (baron && !baron.staff && baron.call >= 5 && baron.phase === 'done' && !garageMove.running
      && getHallTallCount() >= 1 && now - baron.endAt >= BARON_NEXT_CALL_MS) {
      baron.staff = true;
      ringBaron(11, now);
    }
    return;
  }
  if (getSite() !== 'cellar') return;
  if (!state.baron) {
    if (getRackTotal() < BARON_RACKS) return;
    state.baron = loadBaronState({ phase: 'ring', log: [] });
    ringBaron(1, now);
    return;
  }
  if (state.baron.call === 1 && state.baron.phase === 'done' && now - state.baron.endAt >= BARON_NEXT_CALL_MS && isCellarFull()) ringBaron(2, now);
}

function answerBaron() {
  if (!isBaronRinging()) return;
  playSound('open');
  Object.assign(state.baron, { phase: 'call', callAt: Date.now(), node: BARON_STARTS[state.baron.call], shown: 0 });
  addBaronLog('s', 'Anruf angenommen');
  saveGame();
  renderBaron();
  continueBaron(700);
}

// Ablehnen: Er ruft sofort wieder an. Beim zweiten Mal spricht er auf die Mailbox.
function declineBaron() {
  if (!isBaronRinging()) return;
  playSound('close');
  state.baron.declines += 1;
  if (state.baron.declines === 2) leaveBaronMailbox();
  baronUi.rings = 0;
  baronUi.ringAt = Date.now() + 1200; // kurze Pause, dann klingelt es wieder
  saveGame();
  renderBaron();
}

function leaveBaronMailbox() {
  if (state.baron.mailbox) return;
  state.baron.mailbox = true;
  addBaronLog('m', BARON_MAILBOXES[state.baron.call]);
}

function chooseBaron(index) {
  const node = state.baron && state.baron.phase === 'call' ? BARON_CALL[state.baron.node] : null;
  if (!node || !node.choices || state.baron.shown < node.say.length || baronUi.typing) return;
  const choice = node.choices[index];
  if (!choice) return;
  playSound('tap');
  addBaronLog('p', choice.text);
  state.baron.node = choice.next;
  state.baron.shown = 0;
  saveGame();
  renderBaron();
  continueBaron(600);
}

// Nächsten Satz von Bytero zeigen (erst "tippt", dann steht er da).
// Läuft nur, solange das Fenster offen ist; danach geht es dort weiter.
function continueBaron(wait = 0) {
  clearTimeout(baronUi.timer);
  baronUi.timer = setTimeout(() => {
    const baron = state.baron;
    if (!baron || baron.phase !== 'call' || !isBaronWindowOpen()) return;
    const node = BARON_CALL[baron.node];
    if (baron.shown >= node.say.length) {
      if (node.end) endBaronCall();
      return;
    }
    const text = getBaronText(node.say[baron.shown]);
    baronUi.typing = true;
    renderBaron();
    baronUi.timer = setTimeout(() => {
      baronUi.typing = false;
      if (!isBaronWindowOpen() || state.baron.phase !== 'call') { renderBaron(); return; }
      addBaronLog('b', text);
      baron.known = true; // ab dem ersten Satz hat er sich vorgestellt
      baron.shown += 1;
      playSound('tap');
      saveGame();
      renderBaron();
      continueBaron(450);
    }, Math.min(2600, 700 + text.length * 22));
  }, wait);
}

function endBaronCall() {
  const minutes = getBaronCallTime();
  Object.assign(state.baron, { phase: 'done', node: null, endAt: Date.now() });
  addBaronLog('s', `Anruf beendet · ${minutes}`);
  playSound('close');
  saveGame();
  renderBaron();
  if ((state.baron.call >= 2) && typeof renderBase === 'function') renderBase(); // Deal bzw. Einsteigen steht jetzt in der Basis
}

function getBaronCallTime(baron = state.baron) {
  const s = Math.max(0, Math.floor((Date.now() - baron.callAt) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function getBaronStatus() {
  const baron = state.baron;
  if (baron.phase === 'ring') return BARON_DECLINED[Math.min(baron.declines, BARON_DECLINED.length - 1)];
  if (baron.phase === 'call') return `Anruf läuft · ${getBaronCallTime()}`;
  if (baron.call === 1) return 'Meldet sich, wenn dein Keller voll ist';
  if (baron.call === 2 && !isJunglePaid()) return 'Wartet auf deine Anzahlung';
  return getSite() === 'cellar' ? 'Hubschrauber wartet vor dem Haus' : 'Irgendwo. Sagt er nicht.';
}

// Hubschrauber ist da (Anruf 3 nach der Anzahlung vorbei), du bist noch im Keller
const canFlyToJungle = () => Boolean(getBaron()) && getSite() === 'cellar' && isJunglePaid() && state.baron.call >= 3 && state.baron.phase === 'done';

// Hinweis unter einem beendeten Anruf (mit Knopf zum Deal nach Anruf 2)
function getBaronEndHtml() {
  const baron = state.baron;
  if (baron.phase !== 'done') return '';
  if (baron.call === 1) return '<p class="baron-end">Er ruft wieder an, wenn im Keller kein Platz mehr ist.</p>';
  if (baron.call === 2 && !isJunglePaid()) {
    return `<div class="baron-end"><p>Das Angebot steht im Fenster „Basis“: ${formatRubies(JUNGLE_PRICE)} Anzahlung, den Rest streckt Bytero vor.</p>
      <button type="button" class="base-btn is-primary is-wide" data-baron="deal">Zum Angebot</button></div>`;
  }
  if (canFlyToJungle()) {
    return `<div class="baron-end"><p>Der Hubschrauber wartet. Racks, Kunden, Kabel, Bits und Rubys fliegen mit.</p>
      <button type="button" class="base-btn is-primary is-wide" data-baron="fly">Einsteigen</button></div>`;
  }
  if (getSite() === 'jungle' && baron.call === 11) return hasDieter() ? '<p class="baron-end">Dieter sitzt am Monitor. Bytero ist erleichtert. Hörbar.</p>' : `<div class="baron-end"><p>Dieter steht im Fenster „Renovierung“: ${formatRubies(DIETER_PRICE)}.</p><button type="button" class="base-btn is-primary is-wide" data-baron="reno">Zur Renovierung</button></div>`;
  if (getSite() === 'jungle' && baron.call >= 6) return '<p class="baron-end">Steht alles in seinem kleinen Buch. Das Buch ist nicht mehr klein.</p>';
  if (getSite() === 'jungle' && baron.call >= 5) return '<p class="baron-end">Nebenan brennt jetzt Licht. Nix klopfen, nix fragen, nix gucken.</p>';
  if (getSite() === 'jungle') return '<p class="baron-end">Willkommen im Dschungel. Bytero meldet sich bestimmt gleich wieder.</p>';
  return '<p class="baron-end">Willkommen im Dschungel. Bytero meldet sich. Leider.</p>';
}

// Nur Einträge ab fresh (seit dem letzten Bild neu) ploppen auf, der Rest steht still
function getBaronLogHtml(fresh, start) {
  return state.baron.log.slice(start).map(({ w, t }, k) => {
    const pop = start + k >= fresh ? ' is-new' : '';
    if (w === 's') return `<p class="baron-note${pop}">${t}</p>`;
    if (w === 'm') {
      return `<div class="baron-msg is-mailbox${pop}"><span class="baron-mail-head">${BARON_PHONE_ICON}Mailbox · 0:14</span>„${t}“</div>`;
    }
    return `<div class="baron-msg ${w === 'p' ? 'is-player' : 'is-baron'}${pop}">${t}</div>`;
  }).join('');
}

function renderBaron() {
  const baron = getBaron();
  if (!baron) return;
  const node = baron.phase === 'call' ? BARON_CALL[baron.node] : null;
  const choices = node && node.choices && baron.shown >= node.say.length && !baronUi.typing ? node.choices : [];
  const key = `${baron.call}|${baron.phase}|${baron.log.length}|${baron.declines}|${baronUi.typing}|${choices.length}|${baron.known}|${baron.deposit}|${getByteroDebt()}|${hasDieter()}`;
  if (baronUi.key === key) return;
  baronUi.key = key;
  const name = baron.known ? 'Don Bytero' : 'Unbekannte Nummer';
  const ringing = baron.phase === 'ring';
  const start = ringing ? baron.from : 0; // beim Klingeln nur, was zu diesem Anruf gehört (Mailbox)
  baronBodyEl.innerHTML = `
    <header class="baron-head${ringing ? ' is-ringing' : ''}">
      <span class="baron-avatar">${baron.known ? BARON_AVATAR : '<span class="baron-unknown">?</span>'}</span>
      <div><h2 class="baron-name">${name}</h2>
      <p class="baron-status" id="baron-status">${getBaronStatus()}</p>
      ${getByteroDebt() && !ringing ? `<p class="baron-debt-line">Du schuldest ihm <b>${formatRubies(getByteroDebt())}</b></p>` : ''}</div>
    </header>
    ${baron.log.length > start ? `<div class="baron-log">${getBaronLogHtml(baronUi.seen, start)}${baronUi.typing ? '<div class="baron-msg is-baron is-typing"><i></i><i></i><i></i></div>' : ''}</div>` : ''}
    ${ringing ? `<div class="baron-call-btns">
      <button type="button" class="baron-round is-decline" data-baron="decline" aria-label="Ablehnen">${BARON_PHONE_ICON}<span>Ablehnen</span></button>
      <button type="button" class="baron-round is-answer" data-baron="answer" aria-label="Abheben">${BARON_PHONE_ICON}<span>Abheben</span></button>
    </div>` : ''}
    ${choices.length ? `<div class="baron-choices">${choices.map((c, i) => `<button type="button" class="baron-choice" data-baron-choice="${i}">${c.text}</button>`).join('')}</div>` : ''}
    ${getBaronEndHtml()}
    ${ringing ? '' : getByteroDebtHtml()}`;
  baronUi.seen = baron.log.length;
  const win = document.getElementById('phone-window');
  requestAnimationFrame(() => { win.scrollTop = ringing ? 0 : win.scrollHeight; });
}

// Im Spieltakt: Knopf, Klingeln, Mailbox, Uhr im Fenster
function updateBaron(now = Date.now()) {
  checkBaronCall(now);
  const baron = getBaron();
  const visible = Boolean(baron);
  if (dockPhoneEl.hidden === visible) {
    dockPhoneEl.hidden = !visible;
    if (!visible && isBaronWindowOpen()) setDockWindow(null);
  }
  if (!baron) return;
  const ringing = baron.phase === 'ring';
  dockPhoneEl.classList.toggle('is-ringing', ringing);
  phoneBadgeEl.hidden = !(ringing || (baron.phase === 'call' && !isBaronWindowOpen()));
  if (ringing) {
    if (!baron.mailbox && now - baron.at > BARON_MAILBOX_MS && !isBaronWindowOpen()) {
      leaveBaronMailbox();
      baronUi.rings = 0;
      saveGame();
    }
    if (baronUi.rings < BARON_RINGS && now >= baronUi.ringAt) {
      playSound('phoneRing');
      baronUi.rings += 1;
      baronUi.ringAt = now + BARON_RING_MS;
    }
  }
  if (isBaronWindowOpen()) {
    renderBaron();
    const statusEl = document.getElementById('baron-status');
    if (statusEl) statusEl.textContent = getBaronStatus();
  }
}

function openBaron() {
  baronUi.key = null;
  baronUi.seen = state.baron ? state.baron.log.length : 0; // beim Öffnen ploppt nichts Altes auf
  renderBaron();
  if (state.baron && state.baron.phase === 'call' && !baronUi.typing) continueBaron(500);
}

/* ----- Deal im Fenster "Basis" ----- */

// Abschnitt "Nächster Standort" (erst nach dem Angebot in Anruf 2)
function getJungleHtml() {
  if (getSite() !== 'cellar' || !hasJungleOffer()) return '';
  if (canFlyToJungle()) {
    return `
      <section class="base-cellar base-jungle is-ready" aria-label="Nächster Standort">
        <span class="base-next-kicker">Nächster Standort</span>
        <b>Lagerhalle im Dschungel</b>
        <p>Der Hubschrauber steht vor dem Haus. Die Jungs tragen Sonnenbrillen, obwohl es Nacht ist. Es fliegt alles mit: Racks, Kunden, Kabel, Bits und Rubys.</p>
        <button type="button" class="base-btn is-primary is-wide" data-base="fly">Einsteigen</button>
      </section>`;
  }
  if (isJunglePaid()) {
    return `
      <section class="base-cellar base-jungle" aria-label="Nächster Standort">
        <span class="base-next-kicker">Nächster Standort</span>
        <b>Lagerhalle im Dschungel</b>
        <p>Anzahlung ist bezahlt, Bytero streckt den Rest vor. Geh ans Telefon, er will dir sagen, dass es losgeht.</p>
        <button type="button" class="base-btn is-wide" disabled>Erst das Telefon</button>
      </section>`;
  }
  const checks = [
    [isCellarFull(), `Keller voll: beide Racks, alle HE belegt, ${BARON_PANELS} Patchpanels`],
    [true, 'Mit Don Bytero gesprochen'],
    [state.rubies >= JUNGLE_PRICE, `${formatRubies(JUNGLE_PRICE)} Anzahlung gespart`],
  ];
  const ready = canPayJungle();
  return `
      <section class="base-cellar base-jungle${ready ? ' is-ready' : ''}" aria-label="Nächster Standort">
        <span class="base-next-kicker">Nächster Standort</span>
        <b>Lagerhalle im Dschungel</b>
        <p>Viel Platz, viel Strom und Lianen bis ins Rack. Bytero streckt die Halle vor, du zahlst nur die Anzahlung für Transport und Tarnung. Racks, Kunden und Kabel fliegen mit.</p>
        <ul>${checks.map(([done, text]) => `<li class="${done ? 'is-done' : ''}">${text}</li>`).join('')}</ul>
        <button type="button" class="base-btn is-primary is-wide" data-base="jungle"${ready ? '' : ' disabled'}>${ready ? `Deal annehmen · ${formatRubies(JUNGLE_PRICE)}` : 'Noch nicht so weit'}</button>
      </section>`;
}

// "Nächster Schritt" in der Basis, sobald es um den Deal geht
function getJungleNextStep() {
  if (canFlyToJungle()) return { title: 'Der Hubschrauber ist da', text: 'Oben in diesem Fenster: Einsteigen. Die Nachbarn gucken schon.' };
  if (getSite() !== 'cellar' || !isCellarFull()) return null;
  if (isJunglePaid()) return { title: 'Geh ans Telefon', text: 'Die Anzahlung ist bei Bytero. Er ruft an, um dir zu sagen, dass es losgeht.' };
  if (!hasJungleOffer()) return { title: 'Der Keller ist voll', text: 'Kein Platz mehr, kein Strom mehr übrig. Irgendwer wird das schon gemerkt haben. Behalt dein Telefon im Auge.' };
  return state.rubies >= JUNGLE_PRICE
    ? { title: 'Bytero wartet', text: 'Das Geld für die Anzahlung hast du. Oben in diesem Fenster steht der Deal.' }
    : { title: 'Spar auf die Anzahlung', text: `Bytero will ${formatRubies(JUNGLE_PRICE)} für Transport und Tarnung. Dir fehlen noch ${formatRubies(JUNGLE_PRICE - Math.floor(state.rubies), false)}.` };
}

// Anzahlung bezahlen (Ende des Kapitelabschlusses 'jungle'): Kein Gespräch mehr
// danach, der Hubschrauber startet sofort (moveToJungle, Umzugsfilm). Läuft noch
// eine Animation, wird gar nichts bezahlt (kapitel.js zeigt dann wieder das Angebot)
function payJungleDeposit() {
  syncRubies();
  if (!canPayJungle() || garageMove.running || garageCam.busy || rackFx.busy || switchSwapRunning || introRunning) return false;
  const now = Date.now();
  state.rubies -= JUNGLE_PRICE;
  Object.assign(state.baron, { deposit: now, call: 3, phase: 'done', node: null, endAt: now });
  state.baron.debt.move = JUNGLE_LOAN; // den Rest legt Bytero aus
  addBaronLog('s', `Dein Viertel bezahlt · ${formatRubies(JUNGLE_LOAN)} legt Bytero aus · Der Hubschrauber startet`);
  baseView.jungleConfirm = false;
  playSound('purchase');
  updateUI();
  return moveToJungle();
}

// Admin Panel: Spielstand mit schon geführten Gesprächen. 'called' = Anruf 1,
// 'offer' = Anruf 2, 'paid' = alter Anruf 3 klingelt, 'ready' = Anzahlung bezahlt, Hubschrauber wartet,
// 'landed' = in der Halle angekommen (Anruf 5 folgt), 'crew' = Anruf 5 vorbei (Licht nebenan an)
function createSceneBaron(stage) {
  const baron = loadBaronState({ phase: 'done', known: true, log: [{ w: 's', t: 'Frühere Gespräche übersprungen (Admin-Szene)' }] });
  const now = Date.now();
  baron.call = { called: 1, offer: 2, paid: 3, ready: 3, landed: 3, crew: 5 }[stage] || 1;
  baron.endAt = now - BARON_NEXT_CALL_MS + 3000; // nächster Anruf nach 3 s
  if (baron.call >= 3) Object.assign(baron, { deposit: now - 60000, debt: { move: JUNGLE_LOAN } });
  if (stage === 'landed') baron.endAt = now - BARON_ROOM_CALL_MS + 3000; // Anruf 5 klingelt gleich
  if (stage === 'paid') Object.assign(baron, { phase: 'ring', at: now, from: baron.log.length }); // Anruf 3 klingelt gerade
  return baron;
}

// Einsteigen: aus dem Telefon oder der Basis (Umzug in script.js, moveToJungle)
function flyToJungle() {
  if (!canFlyToJungle()) return false;
  return moveToJungle();
}

let baronBodyEl;
let dockPhoneEl;
let phoneBadgeEl;
function initBaron() {
  baronBodyEl = document.getElementById('phone-body');
  dockPhoneEl = document.getElementById('dock-phone');
  phoneBadgeEl = document.getElementById('phone-badge');
  initByteroOffer();
  baronBodyEl.addEventListener('toggle', (event) => { // Schuldenliste bleibt beim Neuzeichnen auf bzw. zu
    if (event.target.classList.contains('baron-debt')) baronUi.debtOpen = event.target.open;
  }, true);
  baronBodyEl.addEventListener('click', (event) => {
    const action = event.target.closest('[data-baron]');
    if (action) {
      const what = action.dataset.baron;
      if (what === 'answer') answerBaron();
      else if (what === 'decline') declineBaron();
      else if (what === 'deal') openJungleDeal();
      else if (what === 'fly') flyToJungle();
      else if (what === 'reno') setDockWindow('renovation');
      return;
    }
    const choice = event.target.closest('[data-baron-choice]');
    if (choice) chooseBaron(Number(choice.dataset.baronChoice));
  });
  updateBaron();
}

// Vom Telefon direkt zum Deal (Kapitelabschluss im Fenster "Basis")
function openJungleDeal() {
  baseView.jungleConfirm = canPayJungle();
  setDockWindow('base');
  renderBase();
  baseWindowEl.scrollTop = 0;
}

/* ----- Shop: Knopf „Bytero zahlt“ (Detailansicht, aus updateProductDetail) -----
 * Wie der Kaufknopf: erster Klick macht scharf, zweiter Klick lässt Bytero zahlen. */
const byteroArm = { id: null, timer: 0 };

function renderByteroOffer(item) {
  const btn = document.getElementById('offer-bytero');
  const note = document.getElementById('offer-bytero-note');
  const kind = getByteroKind(item);
  const show = canByteroPay(item);
  if (byteroArm.id && (!show || byteroArm.id !== item.id)) disarmBytero();
  if (btn.hidden === show) btn.hidden = !show;
  const paid = kind && getSite() === 'jungle' && hasByteroPaid(kind);
  const text = show
    ? `Einmal je Bauart: Bytero übernimmt ${formatRubies(getItemPrice(item))}, das kommt auf deine Schulden. Verkaufen bringt bei diesem Teil später nichts.`
    : paid ? `Einen ${BYTERO_PAYS[kind].name} hat Bytero schon bezahlt. Mehr gibt es davon nicht.` : '';
  if (note.textContent !== text) note.textContent = text;
  if (note.hidden !== !text) note.hidden = !text;
  if (!show) return;
  const label = byteroArm.id ? `Wirklich? Bytero zahlt · ${formatRubies(getItemPrice(item))}` : 'Bytero zahlt';
  if (btn.textContent !== label) btn.textContent = label;
}

function disarmBytero() {
  clearTimeout(byteroArm.timer);
  byteroArm.id = null;
  document.getElementById('offer-bytero').classList.remove('is-armed');
}

function initByteroOffer() {
  const btn = document.getElementById('offer-bytero');
  btn.addEventListener('click', () => {
    const item = getDetailItem();
    if (!canByteroPay(item)) { updateShop(); return; }
    if (byteroArm.id !== item.id) {
      byteroArm.id = item.id;
      btn.classList.remove('is-armed');
      void btn.offsetWidth; // Balken von vorn
      btn.classList.add('is-armed');
      btn.style.setProperty('--arm-ms', `${OFFER_ARM_MS}ms`);
      clearTimeout(byteroArm.timer);
      byteroArm.timer = setTimeout(() => { disarmBytero(); renderByteroOffer(getDetailItem()); }, OFFER_ARM_MS);
      playSound('tap');
      renderByteroOffer(item);
      return;
    }
    disarmBytero();
    if (buyWithBytero(item)) setDockWindow(null); // Fenster zu, damit man das Aufstellen sieht
    updateShop();
  });
}
