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
