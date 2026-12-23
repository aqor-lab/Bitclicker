/* =========================================================
 * Crew: aus dem Spiel genommen (2026-12-23)
 *
 *  - Keine Crew mehr in der Halle: kein Bonus, keine Fehlerchen, keine
 *    Crashkurse. Kevin und Bytino sind ganz weg.
 *  - Dieter ist seit 2026-12-23 zurück, als Helfer am Monitor: dieter.js.
 *    Zeichnung und Sprüche bleiben hier, falls er später
 *    wiederkommt (Idee: Er flieht im Finale mit).
 *  - Alte Spielstände: Gebuchte Crashkurse gibt es in Rubys zurück
 *    (getCrewRefund, einmalig beim Laden; state.crew wird nicht mehr gespeichert).
 * ========================================================= */

// Was Dieter so sagt (für später)
const DIETER_LINES = [
  'Rack hat gewackelt. Hab’s festgeklebt. Jetzt wackelt der Boden.',
  'Aus dem Lüftungsschlitz kam Wind. Hab ihn zugeklebt. Ruhe jetzt.',
  'Seit 1998 hält hier alles mit Klebeband. Ich auch.',
  'Ein Kabel hat gefunkt. Hab’s zugeklebt. Jetzt funkt das Klebeband.',
  'Der Server war zu laut. Hab ein Kissen draufgelegt. Jetzt ist er leise. Und warm.',
  'Hab die Kochplatte an die Steckdosenleiste vom Rack gehängt. Gulasch braucht auch Strom.',
  'Ein Kunde hat angerufen. Hab gesagt, wir sind eine Bananenfabrik. Er hat aufgelegt.',
  'Früher war hier eine Bananenfabrik. Die Bananen waren auch nicht legal.',
];

/* ---------- Dieter (Nullpunkt Mitte unten) ---------- */
const CREW_ART = {
  // Dieter: Aussteiger, Fischerhut, grauer Bart, Hawaiihemd, Socken in Sandalen, Klebeband
  dieter: `<svg viewBox="0 0 80 200" aria-hidden="true">
    <path d="M28 150h8v38h-8zM44 150h8v38h-8z" fill="#d6a37a"/>
    <path d="M27 166h10v22H27zM43 166h10v22H43z" fill="#f1f2f4"/><path d="M27 170h10M43 170h10" stroke="#cbd5e1" stroke-width="1.500"/>
    <path d="M22 187h17v6q0 4-4 4H24q-3 0-3-3zM41 187h17v7q0 3-3 3H45q-4 0-4-4z" fill="#7c4a1e"/><path d="M26 189h11M43 189h11" stroke="#4a2a0e" stroke-width="2.400"/>
    <path d="M21 116h38l4 38H44l-4-18-4 18H17z" fill="#c8b07a"/><path d="M40 118v18" stroke="#a8915e" stroke-width="1.500"/>
    <path d="M14 76q0-16 26-16t26 16l3 46H11z" fill="#0f766e"/>
    <g fill="#f472b6"><circle cx="22" cy="86" r="4"/><circle cx="56" cy="100" r="4.500"/><circle cx="30" cy="112" r="3.500"/><circle cx="60" cy="78" r="3"/></g>
    <g fill="#fde047"><circle cx="22" cy="86" r="1.500"/><circle cx="56" cy="100" r="1.600"/><circle cx="30" cy="112" r="1.300"/></g>
    <g fill="#14b8a6" opacity="0.8"><path d="M44 84q6-6 10 0-5 4-10 0z"/><path d="M14 104q6-6 10 0-5 4-10 0z"/></g>
    <g class="crew-arm is-l"><path d="M14 76l-6 20h10l4-14z" fill="#0f766e"/><path d="M9 95l-3 26h7l4-25z" fill="#d6a37a"/><circle cx="9" cy="122" r="4.500" fill="#d6a37a"/></g>
    <g class="crew-arm is-r"><path d="M66 76l6 20H62l-4-14z" fill="#0f766e"/><path d="M71 95l3 26h-7l-4-25z" fill="#d6a37a"/><circle cx="71" cy="122" r="4.500" fill="#d6a37a"/>
      <circle cx="73" cy="128" r="7.500" fill="none" stroke="#a8b1bd" stroke-width="5"/><circle cx="73" cy="128" r="7.500" fill="none" stroke="#e5e7eb" stroke-width="1.500"/><path d="M78 133l4 12" stroke="#cfd5dc" stroke-width="4"/></g>
    <circle cx="40" cy="40" r="15" fill="#d6a37a"/>
    <path d="M25 42q1 26 15 34 14-8 15-34-4 8-15 8t-15-8z" fill="#d4d4d8"/><path d="M31 48q9-5 18 0-9 3-18 0z" fill="#e4e4e7"/>
    <circle cx="34" cy="38" r="4.200" fill="none" stroke="#3f3f46" stroke-width="1.500"/><circle cx="46" cy="38" r="4.200" fill="none" stroke="#3f3f46" stroke-width="1.500"/><path d="M38 38h4" stroke="#3f3f46" stroke-width="1.300"/>
    <circle cx="34" cy="38" r="1.300" fill="#1f2937"/><circle cx="46" cy="38" r="1.300" fill="#1f2937"/>
    <path d="M22 30q0-17 18-17t18 17z" fill="#8a7a4f"/><path d="M16 31q24-6 48 0-3 4-24 4t-24-4z" fill="#a08e5c"/><path d="M23 26h34" stroke="#6b5e3b" stroke-width="2"/></svg>`,
};

// Preise der früheren Crashkurse (nur noch für die Rückerstattung)
const CREW_TRAIN_PRICES = [50000, 120000, 250000];

// Alte Spielstände: Crashkurse (Dieter, Kevin, Bytino) kommen als Rubys zurück
function getCrewRefund(saved) {
  if (!saved || typeof saved !== 'object' || !saved.skill || typeof saved.skill !== 'object') return 0;
  return Object.values(saved.skill).reduce((sum, value) => {
    const level = Number.isInteger(value) ? Math.max(0, Math.min(3, value)) : 0;
    return sum + CREW_TRAIN_PRICES.slice(0, level).reduce((a, b) => a + b, 0);
  }, 0);
}
