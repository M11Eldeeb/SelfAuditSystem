// QC hints: a first sort of the claimed part names (claims batches spelling) so the officer starts from the parts a
// quality controller would not notice without looking for them. Only a suggestion - the officer still ticks what shows.

/** Seen or felt at once (lamps, steering, glass and seals of doors, trim, screens, switches, mirrors...). */
const EASY = /STRG|HEADLAMP|\bLAMP|WEATHERSTRIP|MIRROR|\bCLIP|PANEL|\bTRIM|SEAT|CUSHION|RADIO|STEREO|DISPLAY|\bNAV|CLUSTER|SWITCH|\bKEY\b|CAMERA|PARK DIST|STRUT-HOOD|WDO|SUN RF|SUNSHADE|HANDLE|\bHDL\b|\bLOCK\b|HORN|KNOB|WASHER|WIPER|GLASS|BUMPER|GRILLE|EMBLEM|MOLDING|BLOWER|RESISTOR|ANTENNA|SPEAKER|HDLNG|L\/GATE|E\/GATE|TIRE PRESS|F\/TNK FIL|PEDAL|SEAT KIT|ROOF|SPOILER|FENDER|HOOD\b|AIR BAG|AIRBAG|BELT|WSWA|W\/S|HDLP|S\/D\b|SUNVISOR|WINDSHIELD/;

/** Hidden: under the car or the engine cover - mounts, bushings, bearings, seals, hoses, valves, sensors, pumps, leaks. */
const HIDDEN = /MOUNT|BUSH|LINK|STAB|BEARING|\bSEAL|GASKET|HOSE|PIPE|DUCT|VALVE|\bSOL\b|SOLENOID|SENSOR|PUMP|THERMOSTAT|SEPARATOR|CANISTER|PURGE|EVAP EMIS|TURBO|INCLR|CHRG AIR|LWR CONT|WHL DRV|DRV HALF|PROPSHAFT|AXLE|DIFF|DAMPENER|DAMPER|FLYWHEEL|SURGE|THROT|MANIFOLD|HARNESS|COIL ASM-IGN|INJ|EGR|CR\/SHF|CM\/SHF|MODULATOR|M\/CYL|ACTR CYL|CLU ACTR|BOOT|JOINT|TIE ROD|SPRING|SHOCK|ABSORBER|STRUT ASM|KNU|HUB|OIL COOLER|CLR\b|EXPN|BREATHER|PCV|O-RING|CLAMP|SUSP|ENG MT|COOLER|EXH|CONVERTER|TRFER|CLG|RAD\b|RADIATOR|CONDENSER/;

/** Hidden even though the name looks like an easy one (an oil pressure switch is a sensor of the engine). */
const HIDDEN_FIRST = /OIL PRESS|ENG MT/;

export type HintKind = "hidden" | "easy" | "other";

export function hintKind(part: string): HintKind {
  const p = part.toUpperCase();
  if (HIDDEN_FIRST.test(p)) return "hidden";
  if (EASY.test(p)) return "easy";
  if (HIDDEN.test(p)) return "hidden";
  return "other";
}

/**
 * Safety: a failure can cause loss of control, braking or steering, a fire, or an injury - brakes and ABS, steering,
 * suspension and wheel ends, drive shafts, fuel leaks, airbags and seat belts, tyres, parking brake.
 */
const SAFETY =
  /BRK|BRAKE|P\/B\b|P\/B |BOOS|M\/CYL|ABS|MODULATOR|CALIPER|ROTOR|DISC|\bPAD|STRG|STEER|P\/S\b|P\/S |TIE ROD|RACK|LWR CONT|UPR CONT|CONT ARM|BALL JOINT|KNU|\bHUB|WHL BRG|BEARING ASM-RR WHL|BEARING-RR WHL|BEARING ASM-WHL|BEARING - HUB|STAB|SUSP|STRUT ASM|STRUT-FRT|STRUT-RR|SHOCK|ABSORBER|SPRING|WHL DRV|DRV HALF|DRV SHAF|PROPSHAFT|AXLE|FUEL|F\/PMP|F\/TNK F\/PMP|INJ|HIGH PRESS|AIR BAG|AIRBAG|SRS|INFL|BELT|PRETEN|TIRE|TYRE|WHEEL ASM|ELEC PARK BRK|EPB|PARK BRK|WHL SPD|ENG MT|MOUNT-ENG|MOUNT ASM-ENG|MOUNT ASM-TRANS|MOUNT-TRANS/;

/** Named like a safety part but not one (a heated steering wheel switch, a steering column switch coil, a fuel filler flap). */
const NOT_SAFETY = /SWITCH|\bSW\b|COL SW|ICE\b|F\/TNK FIL|SEAT KIT|KNOB|L\/GATE|E\/GATE|HOOD|LVL/;

export const isSafety = (part: string): boolean => {
  const p = part.toUpperCase();
  if (/PARK BRK|EPB/.test(p)) return true; // the electric parking brake switch too
  return SAFETY.test(p) && !NOT_SAFETY.test(p);
};
